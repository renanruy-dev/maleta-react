export interface CssModuleTransformResult {
  css: string;
  classes: Record<string, string>;
}

const PRESERVED_BLOCK_AT_RULES = new Set([
  "@keyframes",
  "@-webkit-keyframes",
  "@-moz-keyframes",
  "@-o-keyframes",
  "@font-face",
  "@property",
  "@counter-style",
  "@page",
]);

const GROUP_AT_RULES = new Set([
  "@media",
  "@supports",
  "@container",
  "@layer",
  "@document",
  "@scope",
]);

export function isCssModuleFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(".module.css");
}

export function isPlainCssFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".css") && !lower.endsWith(".module.css");
}

const TAILWIND_DIRECTIVE_RE =
  /(?:^|\s)@(?:theme|custom-variant|utility|variant|apply|source|plugin|import\s+["']tailwindcss)\b/m;

/** Returns true when a plain CSS stylesheet uses Tailwind v4 directives such as @theme. */
export function isTailwindCssBlock(css: string): boolean {
  return TAILWIND_DIRECTIVE_RE.test(css);
}

/** Strips browser-unsupported @plugin/@import directives while keeping Tailwind CSS compilation intact. */
export function prepareTailwindCssForBrowser(css: string): string {
  return css
    .replace(/^\s*@plugin\s+[^;]+;\s*$/gm, "/* plugin directive skipped in browser sandbox */")
    .replace(/^\s*@import\s+["']([^"']+)["']\s*;\s*$/gm, (full, target: string) => {
      if (target === "tailwindcss" || target.startsWith("tailwindcss/")) {
        return full;
      }
      return `/* stylesheet import "${target}" skipped in browser sandbox */`;
    });
}

export function hashScope(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return unsigned.toString(36).padStart(6, "0").slice(0, 6);
}

function sanitizeBaseName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "module";
  const withoutExt = base.replace(/\.module\.css$/i, "");
  const clean = withoutExt.replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return clean || "module";
}

function findMatchingBrace(css: string, openBraceIdx: number): number {
  let depth = 0;
  let i = openBraceIdx;

  while (i < css.length) {
    const ch = css[i];
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end === -1) return css.length;
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(css, i);
      continue;
    }
    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }

  return css.length;
}

function skipString(css: string, startIdx: number): number {
  const quote = css[startIdx];
  let i = startIdx + 1;
  while (i < css.length) {
    if (css[i] === "\\") {
      i += 2;
      continue;
    }
    if (css[i] === quote) {
      return i + 1;
    }
    i += 1;
  }
  return css.length;
}

function findBalancedParenEnd(text: string, openParenIdx: number): number {
  let depth = 0;
  let i = openParenIdx;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      i = skipString(text, i);
      continue;
    }
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return text.length - 1;
}

function isIdentStart(ch: string): boolean {
  return /[a-zA-Z_-]/.test(ch);
}

function isIdentChar(ch: string): boolean {
  return /[a-zA-Z0-9_-]/.test(ch);
}

function scopeSelector(
  selector: string,
  baseName: string,
  hash: string,
  classes: Record<string, string>,
  globalMode = false
): string {
  let out = "";
  let i = 0;

  while (i < selector.length) {
    const ch = selector[i];

    // Preserve comments inside selectors
    if (ch === "/" && selector[i + 1] === "*") {
      const end = selector.indexOf("*/", i + 2);
      if (end === -1) {
        out += selector.slice(i);
        break;
      }
      out += selector.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Preserve strings inside attribute selectors
    if (ch === '"' || ch === "'") {
      const next = skipString(selector, i);
      out += selector.slice(i, next);
      i = next;
      continue;
    }

    // Preserve attribute selectors [...] completely
    if (ch === "[") {
      let j = i + 1;
      while (j < selector.length) {
        if (selector[j] === '"' || selector[j] === "'") {
          j = skipString(selector, j);
          continue;
        }
        if (selector[j] === "]") {
          j += 1;
          break;
        }
        j += 1;
      }
      out += selector.slice(i, j);
      i = j;
      continue;
    }

    // Handle :global(...) and :local(...)
    if (selector.startsWith(":global(", i)) {
      const closeIdx = findBalancedParenEnd(selector, i + ":global".length);
      const inner = selector.slice(i + ":global(".length, closeIdx);
      out += scopeSelector(inner, baseName, hash, classes, true);
      i = closeIdx + 1;
      continue;
    }

    if (selector.startsWith(":local(", i)) {
      const closeIdx = findBalancedParenEnd(selector, i + ":local".length);
      const inner = selector.slice(i + ":local(".length, closeIdx);
      out += scopeSelector(inner, baseName, hash, classes, false);
      i = closeIdx + 1;
      continue;
    }

    // Handle :global bare toggle
    if (selector.startsWith(":global", i) && !isIdentChar(selector[i + 7] ?? "")) {
      globalMode = true;
      i += 7;
      continue;
    }

    if (selector.startsWith(":local", i) && !isIdentChar(selector[i + 6] ?? "")) {
      globalMode = false;
      i += 6;
      continue;
    }

    // Scope .className when not in global mode
    if (ch === "." && i + 1 < selector.length && isIdentStart(selector[i + 1])) {
      let j = i + 2;
      while (j < selector.length && isIdentChar(selector[j])) {
        j += 1;
      }
      const className = selector.slice(i + 1, j);
      if (globalMode) {
        out += `.${className}`;
      } else {
        const scoped = `${baseName}_${className}__${hash}`;
        classes[className] = scoped;
        out += `.${scoped}`;
      }
      i = j;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function hasNestedBlocks(body: string): boolean {
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "/" && body[i + 1] === "*") {
      const end = body.indexOf("*/", i + 2);
      if (end === -1) return false;
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(body, i);
      continue;
    }
    if (ch === "{") return true;
    i += 1;
  }
  return false;
}

function transformStyleBody(
  body: string,
  baseName: string,
  hash: string,
  classes: Record<string, string>
): string {
  if (!hasNestedBlocks(body)) {
    return body;
  }

  let out = "";
  let i = 0;

  while (i < body.length) {
    const ch = body[i];
    if (ch === "/" && body[i + 1] === "*") {
      const end = body.indexOf("*/", i + 2);
      if (end === -1) {
        out += body.slice(i);
        break;
      }
      out += body.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const next = skipString(body, i);
      out += body.slice(i, next);
      i = next;
      continue;
    }

    if (/\s/.test(ch)) {
      out += ch;
      i += 1;
      continue;
    }

    // Read until ; or { (declaration vs nested rule)
    let j = i;
    let foundDelim = "";
    while (j < body.length) {
      const cur = body[j];
      if (cur === "/" && body[j + 1] === "*") {
        const end = body.indexOf("*/", j + 2);
        j = end === -1 ? body.length : end + 2;
        continue;
      }
      if (cur === '"' || cur === "'") {
        j = skipString(body, j);
        continue;
      }
      if (cur === ";" || cur === "{") {
        foundDelim = cur;
        break;
      }
      j += 1;
    }

    if (!foundDelim) {
      out += body.slice(i);
      break;
    }

    if (foundDelim === ";") {
      out += body.slice(i, j + 1);
      i = j + 1;
      continue;
    }

    const nestedPrelude = body.slice(i, j);
    const closeIdx = findMatchingBrace(body, j);
    const nestedInner = body.slice(j + 1, closeIdx);
    const trimmedPrelude = nestedPrelude.trim();

    if (trimmedPrelude.startsWith("@")) {
      const atName = /^(@[a-zA-Z-]+)/.exec(trimmedPrelude)?.[1].toLowerCase() ?? "";
      if (PRESERVED_BLOCK_AT_RULES.has(atName)) {
        out += `${nestedPrelude}{${nestedInner}}`;
      } else {
        out += `${nestedPrelude}{${transformCssBlock(nestedInner, baseName, hash, classes)}}`;
      }
    } else {
      const scopedSel = scopeSelector(nestedPrelude, baseName, hash, classes);
      const transformedInner = transformStyleBody(nestedInner, baseName, hash, classes);
      out += `${scopedSel}{${transformedInner}}`;
    }

    i = closeIdx < body.length ? closeIdx + 1 : body.length;
  }

  return out;
}

function transformCssBlock(
  css: string,
  baseName: string,
  hash: string,
  classes: Record<string, string>
): string {
  let out = "";
  let i = 0;

  while (i < css.length) {
    const ch = css[i];

    if (/\s/.test(ch)) {
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      if (end === -1) {
        out += css.slice(i);
        break;
      }
      out += css.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Scan prelude until '{' or ';'
    let j = i;
    let delim = "";
    while (j < css.length) {
      const cur = css[j];
      if (cur === "/" && css[j + 1] === "*") {
        const end = css.indexOf("*/", j + 2);
        j = end === -1 ? css.length : end + 2;
        continue;
      }
      if (cur === '"' || cur === "'") {
        j = skipString(css, j);
        continue;
      }
      if (cur === "{" || cur === ";") {
        delim = cur;
        break;
      }
      j += 1;
    }

    if (!delim) {
      out += css.slice(i);
      break;
    }

    if (delim === ";") {
      // Statement at-rule such as @import or @charset
      out += css.slice(i, j + 1);
      i = j + 1;
      continue;
    }

    const prelude = css.slice(i, j);
    const closeIdx = findMatchingBrace(css, j);
    const body = css.slice(j + 1, closeIdx);
    const trimmedPrelude = prelude.trim();

    if (trimmedPrelude.startsWith("@")) {
      const atName = /^(@[a-zA-Z-]+)/.exec(trimmedPrelude)?.[1].toLowerCase() ?? "";
      if (PRESERVED_BLOCK_AT_RULES.has(atName)) {
        out += `${prelude}{${body}}`;
      } else if (GROUP_AT_RULES.has(atName)) {
        out += `${prelude}{${transformCssBlock(body, baseName, hash, classes)}}`;
      } else {
        // Other at-rule with block (e.g. @layer without name or custom): recurse safely
        out += `${prelude}{${transformCssBlock(body, baseName, hash, classes)}}`;
      }
    } else {
      const scopedSel = scopeSelector(prelude, baseName, hash, classes);
      const transformedBody = transformStyleBody(body, baseName, hash, classes);
      out += `${scopedSel}{${transformedBody}}`;
    }

    i = closeIdx < css.length ? closeIdx + 1 : css.length;
  }

  return out;
}

export function transformCssModule(
  css: string,
  fileName: string,
  scopeId?: string
): CssModuleTransformResult {
  const classes: Record<string, string> = {};
  const baseName = sanitizeBaseName(fileName);
  const hash = hashScope(scopeId ? `${fileName}:${scopeId}` : `${fileName}:${css}`);
  const transformedCss = transformCssBlock(css, baseName, hash, classes);
  return { css: transformedCss, classes };
}
