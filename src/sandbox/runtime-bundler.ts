import type React from "react";
import { transform } from "sucrase";
import { isCssModuleFile, isPlainCssFile, transformCssModule } from "./css-modules";

const CLASSNAME_UTILS_ALIASES = [
  "@/lib/utils",
  "@/utils/cn",
  "@/utils/cx",
  "@/lib/cn",
  "@/lib/cx",
  "~/lib/utils",
  "~/utils/cn",
  "~/utils/cx",
  "~/lib/cn",
  "~/lib/cx",
] as const;

export const LOCAL_PACKAGE_NAMES = new Set([
  "react",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react-dom",
  "react-dom/client",
  "lucide-react",
  "framer-motion",
  "clsx",
  "tailwind-merge",
  ...CLASSNAME_UTILS_ALIASES,
]);

const JS_RESERVED_WORDS = new Set([
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "let",
  "new",
  "null",
  "return",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
]);

const FILE_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js", ".css", ".module.css"];
const INDEX_CANDIDATES = ["/index.tsx", "/index.ts", "/index.jsx", "/index.js"];

export interface StyleSheetBlock {
  fileName: string;
  css: string;
  isModule: boolean;
}

export interface BundleGraphInput {
  files: Record<string, string>;
  entryFile: string;
  resolveVirtualFileUrl?: (fileName: string, compiledCode: string) => string;
  resolveLocalPackageUrl?: (specifier: string) => string;
}

export interface BundleGraphResult {
  entryFile: string;
  modules: Record<string, string>;
  moduleUrls: Record<string, string>;
  styles: StyleSheetBlock[];
  localPackages: string[];
  externalPackages: Record<string, string>;
  importMap: { imports: Record<string, string> };
}

export interface ComponentRuntimeResult {
  Component: React.ComponentType<Record<string, unknown>>;
  styles: StyleSheetBlock[];
  externalPackages: Record<string, string>;
  cleanup: () => void;
}

export function isLocalPackage(specifier: string): boolean {
  return LOCAL_PACKAGE_NAMES.has(specifier);
}

export function buildExternalImportUrl(specifier: string): string {
  if (
    specifier.startsWith("http://") ||
    specifier.startsWith("https://") ||
    specifier.startsWith("blob:") ||
    specifier.startsWith("data:")
  ) {
    return specifier;
  }
  return `https://esm.sh/${specifier}?external=react,react-dom`;
}

function isValidJsIdentifier(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) && !JS_RESERVED_WORDS.has(name);
}

function normalizePosixPath(rawPath: string): string {
  const parts = rawPath.replace(/\\/g, "/").split("/");
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (stack.length > 0 && stack[stack.length - 1] !== "..") {
        stack.pop();
      } else {
        stack.push("..");
      }
      continue;
    }
    stack.push(part);
  }
  return stack.join("/");
}

function dirnamePosix(filePath: string): string {
  const normalized = normalizePosixPath(filePath);
  const idx = normalized.lastIndexOf("/");
  return idx === -1 ? "" : normalized.slice(0, idx);
}

function normalizeFileMap(files: Record<string, string>): {
  normalizedFiles: Record<string, string>;
  originalKeyMap: Record<string, string>;
} {
  const normalizedFiles: Record<string, string> = {};
  const originalKeyMap: Record<string, string> = {};
  for (const [key, content] of Object.entries(files)) {
    const clean = normalizePosixPath(key);
    normalizedFiles[clean] = content;
    originalKeyMap[clean] = key;
  }
  return { normalizedFiles, originalKeyMap };
}

export function resolveRelativeFile(
  fromFile: string,
  specifier: string,
  files: Record<string, string>
): string {
  const cleanSpec = specifier.split("?")[0].split("#")[0];
  const baseDir = dirnamePosix(fromFile);
  const joined = normalizePosixPath(baseDir ? `${baseDir}/${cleanSpec}` : cleanSpec);

  const { normalizedFiles, originalKeyMap } = normalizeFileMap(files);

  if (joined in normalizedFiles) {
    return originalKeyMap[joined];
  }

  for (const ext of FILE_EXTENSIONS) {
    const candidate = `${joined}${ext}`;
    if (candidate in normalizedFiles) {
      return originalKeyMap[candidate];
    }
  }

  for (const idxSuffix of INDEX_CANDIDATES) {
    const candidate = `${joined}${idxSuffix}`;
    if (candidate in normalizedFiles) {
      return originalKeyMap[candidate];
    }
  }

  throw new Error(
    `Arquivo relativo não encontrado: "${specifier}" (importado em ${fromFile})`
  );
}

function skipStringLiteral(code: string, startIdx: number): number {
  const quote = code[startIdx];
  let i = startIdx + 1;
  while (i < code.length) {
    if (code[i] === "\\") {
      i += 2;
      continue;
    }
    if (code[i] === quote) {
      return i + 1;
    }
    i += 1;
  }
  return code.length;
}

function skipTemplateLiteral(code: string, startIdx: number): number {
  let i = startIdx + 1;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "`") {
      return i + 1;
    }
    if (ch === "$" && code[i + 1] === "{") {
      i = skipBalancedBraces(code, i + 1);
      continue;
    }
    i += 1;
  }
  return code.length;
}

function skipBalancedBraces(code: string, openBraceIdx: number): number {
  let depth = 0;
  let i = openBraceIdx;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "/" && code[i + 1] === "/") {
      const nl = code.indexOf("\n", i + 2);
      i = nl === -1 ? code.length : nl + 1;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipStringLiteral(code, i);
      continue;
    }
    if (ch === "`") {
      i = skipTemplateLiteral(code, i);
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return code.length;
}

function skipWhitespaceAndComments(code: string, startIdx: number): number {
  let i = startIdx;
  while (i < code.length) {
    const ch = code[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "/" && code[i + 1] === "/") {
      const nl = code.indexOf("\n", i + 2);
      i = nl === -1 ? code.length : nl + 1;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
      continue;
    }
    break;
  }
  return i;
}

function isWordBoundaryBefore(code: string, idx: number): boolean {
  if (idx === 0) return true;
  return !/[A-Za-z0-9_$]/.test(code[idx - 1]);
}

function readKeyword(code: string, idx: number, keyword: string): boolean {
  if (!code.startsWith(keyword, idx)) return false;
  if (!isWordBoundaryBefore(code, idx)) return false;
  const after = code[idx + keyword.length] ?? "";
  return !/[A-Za-z0-9_$]/.test(after);
}

function findStatementImportExportFrom(
  code: string,
  keywordStart: number,
  keywordLen: number
): { specStart: number; specEnd: number; quote: string } | null {
  let i = skipWhitespaceAndComments(code, keywordStart + keywordLen);
  if (i >= code.length) return null;

  // Bare side-effect import: import "spec"
  if (keywordLen === 6 && (code[i] === '"' || code[i] === "'")) {
    const quote = code[i];
    const end = skipStringLiteral(code, i);
    return { specStart: i + 1, specEnd: end - 1, quote };
  }

  // Scan clause until 'from' followed by string literal, or ';' / statement boundary
  while (i < code.length) {
    const ch = code[i];
    if (ch === "/" && code[i + 1] === "/") {
      const nl = code.indexOf("\n", i + 2);
      i = nl === -1 ? code.length : nl + 1;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipStringLiteral(code, i);
      continue;
    }
    if (ch === "`") {
      i = skipTemplateLiteral(code, i);
      continue;
    }
    if (ch === ";") {
      return null;
    }
    if (ch === "{") {
      i = skipBalancedBraces(code, i);
      continue;
    }
    if (readKeyword(code, i, "from")) {
      const afterFrom = skipWhitespaceAndComments(code, i + 4);
      if (code[afterFrom] === '"' || code[afterFrom] === "'") {
        const quote = code[afterFrom];
        const end = skipStringLiteral(code, afterFrom);
        return { specStart: afterFrom + 1, specEnd: end - 1, quote };
      }
    }
    // Stop at keywords that cannot appear inside an import/export-from header
    if (
      readKeyword(code, i, "function") ||
      readKeyword(code, i, "class") ||
      readKeyword(code, i, "const") ||
      readKeyword(code, i, "let") ||
      readKeyword(code, i, "var") ||
      readKeyword(code, i, "default")
    ) {
      return null;
    }
    i += 1;
  }

  return null;
}

export function rewriteModuleSpecifiers(
  code: string,
  rewrite: (specifier: string) => string
): string {
  let out = "";
  let lastWritten = 0;
  let i = 0;

  while (i < code.length) {
    const ch = code[i];

    if (ch === "/" && code[i + 1] === "/") {
      const nl = code.indexOf("\n", i + 2);
      i = nl === -1 ? code.length : nl + 1;
      continue;
    }

    if (ch === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      i = skipStringLiteral(code, i);
      continue;
    }

    if (ch === "`") {
      i = skipTemplateLiteral(code, i);
      continue;
    }

    // Dynamic import("specifier")
    if (readKeyword(code, i, "import")) {
      const afterImport = skipWhitespaceAndComments(code, i + 6);
      if (code[afterImport] === "(") {
        const argStart = skipWhitespaceAndComments(code, afterImport + 1);
        if (code[argStart] === '"' || code[argStart] === "'") {
          const argEnd = skipStringLiteral(code, argStart);
          const afterArg = skipWhitespaceAndComments(code, argEnd);
          if (code[afterArg] === ")" || code[afterArg] === ",") {
            const rawSpec = code.slice(argStart + 1, argEnd - 1);
            const replaced = rewrite(rawSpec);
            out += code.slice(lastWritten, argStart + 1) + replaced;
            lastWritten = argEnd - 1;
            i = argEnd;
            continue;
          }
        }
        i = afterImport + 1;
        continue;
      }

      // Skip import.meta
      if (code[afterImport] === ".") {
        i = afterImport + 1;
        continue;
      }

      const found = findStatementImportExportFrom(code, i, 6);
      if (found) {
        const rawSpec = code.slice(found.specStart, found.specEnd);
        const replaced = rewrite(rawSpec);
        out += code.slice(lastWritten, found.specStart) + replaced;
        lastWritten = found.specEnd;
        i = found.specEnd + 1;
        continue;
      }
    }

    if (readKeyword(code, i, "export")) {
      const found = findStatementImportExportFrom(code, i, 6);
      if (found) {
        const rawSpec = code.slice(found.specStart, found.specEnd);
        const replaced = rewrite(rawSpec);
        out += code.slice(lastWritten, found.specStart) + replaced;
        lastWritten = found.specEnd;
        i = found.specEnd + 1;
        continue;
      }
    }

    i += 1;
  }

  out += code.slice(lastWritten);
  return out;
}

export function transpileSourceFile(fileName: string, source: string): string {
  const lower = fileName.toLowerCase();
  try {
    if (lower.endsWith(".tsx")) {
      return transform(source, {
        transforms: ["typescript", "jsx"],
        jsxRuntime: "automatic",
        production: true,
        filePath: fileName,
      }).code;
    }
    if (lower.endsWith(".ts")) {
      return transform(source, {
        transforms: ["typescript"],
        filePath: fileName,
      }).code;
    }
    if (lower.endsWith(".jsx")) {
      return transform(source, {
        transforms: ["jsx"],
        jsxRuntime: "automatic",
        production: true,
        filePath: fileName,
      }).code;
    }
    return source;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Erro de sintaxe em ${fileName}: ${message}`);
  }
}

function buildCssModuleExportsCode(classes: Record<string, string>): string {
  const lines = [`const classes = ${JSON.stringify(classes, null, 2)};`, "export default classes;"];
  for (const [key, scopedName] of Object.entries(classes)) {
    if (isValidJsIdentifier(key)) {
      lines.push(`export const ${key} = ${JSON.stringify(scopedName)};`);
    }
  }
  return lines.join("\n") + "\n";
}

export function bundleComponentGraph(input: BundleGraphInput): BundleGraphResult {
  const { files, entryFile } = input;
  const resolveVirtualFileUrl =
    input.resolveVirtualFileUrl ?? ((fileName: string) => `vault:///${fileName}`);
  const resolveLocalPackageUrl =
    input.resolveLocalPackageUrl ?? ((specifier: string) => specifier);

  if (!(entryFile in files)) {
    throw new Error(`Arquivo de entrada não encontrado: "${entryFile}"`);
  }

  const modules: Record<string, string> = {};
  const moduleUrls: Record<string, string> = {};
  const styles: StyleSheetBlock[] = [];
  const collectedStyleFiles = new Set<string>();
  const localPackageSet = new Set<string>();
  const externalPackages: Record<string, string> = {};

  const visiting = new Set<string>();
  const visitStack: string[] = [];
  const visited = new Set<string>();

  function visit(fileName: string): string {
    if (visited.has(fileName)) {
      return moduleUrls[fileName];
    }
    if (visiting.has(fileName)) {
      const cycleStart = visitStack.indexOf(fileName);
      const cyclePath = [...visitStack.slice(cycleStart), fileName].join(" -> ");
      throw new Error(`Importação circular detectada: ${cyclePath}`);
    }

    visiting.add(fileName);
    visitStack.push(fileName);

    const source = files[fileName];
    let compiledCode: string;

    if (isCssModuleFile(fileName)) {
      const result = transformCssModule(source, fileName);
      if (!collectedStyleFiles.has(fileName)) {
        collectedStyleFiles.add(fileName);
        styles.push({ fileName, css: result.css, isModule: true });
      }
      compiledCode = buildCssModuleExportsCode(result.classes);
    } else if (isPlainCssFile(fileName)) {
      if (!collectedStyleFiles.has(fileName)) {
        collectedStyleFiles.add(fileName);
        styles.push({ fileName, css: source, isModule: false });
      }
      compiledCode = "export {};\n";
    } else {
      const transpiled = transpileSourceFile(fileName, source);
      compiledCode = rewriteModuleSpecifiers(transpiled, (specifier) => {
        if (specifier.startsWith("./") || specifier.startsWith("../")) {
          const targetFile = resolveRelativeFile(fileName, specifier, files);
          return visit(targetFile);
        }

        if (isLocalPackage(specifier)) {
          localPackageSet.add(specifier);
          return resolveLocalPackageUrl(specifier);
        }

        const externalUrl = buildExternalImportUrl(specifier);
        externalPackages[specifier] = externalUrl;
        return externalUrl;
      });
    }

    visitStack.pop();
    visiting.delete(fileName);

    modules[fileName] = compiledCode;
    const url = resolveVirtualFileUrl(fileName, compiledCode);
    moduleUrls[fileName] = url;
    visited.add(fileName);
    return url;
  }

  visit(entryFile);

  // Also inject any standalone plain .css files in the component folder not explicitly imported
  for (const [fileName, content] of Object.entries(files)) {
    if (isPlainCssFile(fileName) && !collectedStyleFiles.has(fileName)) {
      collectedStyleFiles.add(fileName);
      styles.push({ fileName, css: content, isModule: false });
    }
  }

  return {
    entryFile,
    modules,
    moduleUrls,
    styles,
    localPackages: Array.from(localPackageSet).sort(),
    externalPackages,
    importMap: {
      imports: { ...externalPackages },
    },
  };
}

// ============================================================================
// Browser Runtime Executor
// ============================================================================

const SHIM_CACHE_KEY = "__VAULT_LOCAL_SHIMS__";
const MODULE_REGISTRY_KEY = "__VAULT_MODULES__";

interface VaultWindow extends Window {
  [MODULE_REGISTRY_KEY]?: Record<string, unknown>;
  [SHIM_CACHE_KEY]?: Record<string, string>;
}

const injectedImportMapKeys = new Set<string>();

async function ensureLocalModuleShims(): Promise<Record<string, string>> {
  const win = window as VaultWindow;
  if (win[SHIM_CACHE_KEY]) {
    return win[SHIM_CACHE_KEY]!;
  }

  const [
    reactMod,
    jsxRuntimeMod,
    reactDomMod,
    reactDomClientMod,
    lucideMod,
    framerMotionMod,
    clsxMod,
    tailwindMergeMod,
    utilsMod,
  ] = await Promise.all([
    import("react"),
    import("react/jsx-runtime"),
    import("react-dom"),
    import("react-dom/client"),
    import("lucide-react"),
    import("framer-motion"),
    import("clsx"),
    import("tailwind-merge"),
    import("../lib/utils"),
  ]);

  const jsxRuntimeResolved = {
    ...jsxRuntimeMod,
    jsxDEV:
      (jsxRuntimeMod as Record<string, unknown>).jsxDEV ??
      (jsxRuntimeMod as Record<string, unknown>).jsx,
  };

  const classnameUtilsMod = {
    ...utilsMod,
    cn: utilsMod.sandboxCn ?? utilsMod.cn,
    cx: utilsMod.sandboxCn ?? utilsMod.cn,
    sortCx: utilsMod.sortCx ?? (<T>(classes: T): T => classes),
  };

  const registry: Record<string, unknown> = {
    react: reactMod,
    "react/jsx-runtime": jsxRuntimeResolved,
    "react/jsx-dev-runtime": jsxRuntimeResolved,
    "react-dom": reactDomMod,
    "react-dom/client": reactDomClientMod,
    "lucide-react": lucideMod,
    "framer-motion": framerMotionMod,
    clsx: clsxMod,
    "tailwind-merge": tailwindMergeMod,
  };

  for (const alias of CLASSNAME_UTILS_ALIASES) {
    registry[alias] = classnameUtilsMod;
  }

  win[MODULE_REGISTRY_KEY] = registry;

  const shims: Record<string, string> = {};
  for (const [pkgName, modObj] of Object.entries(registry)) {
    const rec = modObj as Record<string, unknown>;
    const defaultVal =
      "default" in rec && rec.default !== undefined ? rec.default : rec;

    const exportNames = new Set<string>();
    for (const key of Object.keys(rec)) {
      if (key !== "default" && key !== "__esModule" && isValidJsIdentifier(key)) {
        exportNames.add(key);
      }
    }
    if (defaultVal && (typeof defaultVal === "object" || typeof defaultVal === "function")) {
      for (const key of Object.keys(defaultVal as Record<string, unknown>)) {
        if (key !== "default" && key !== "__esModule" && isValidJsIdentifier(key)) {
          exportNames.add(key);
        }
      }
    }

    const lines: string[] = [
      `const __mod = window[${JSON.stringify(MODULE_REGISTRY_KEY)}][${JSON.stringify(pkgName)}];`,
      `const __default = (__mod && "default" in __mod && __mod.default !== undefined) ? __mod.default : __mod;`,
      `export default __default;`,
    ];

    for (const name of exportNames) {
      lines.push(
        `export const ${name} = (__mod && ${JSON.stringify(name)} in __mod) ? __mod[${JSON.stringify(name)}] : (__default && typeof __default === "object" ? __default[${JSON.stringify(name)}] : undefined);`
      );
    }

    const blob = new Blob([lines.join("\n")], { type: "text/javascript" });
    shims[pkgName] = URL.createObjectURL(blob);
  }

  win[SHIM_CACHE_KEY] = shims;
  return shims;
}

function injectImportMapEntries(entries: Record<string, string>): void {
  if (typeof document === "undefined") return;

  const pending: Record<string, string> = {};
  for (const [key, val] of Object.entries(entries)) {
    if (!injectedImportMapKeys.has(key)) {
      pending[key] = val;
      injectedImportMapKeys.add(key);
    }
  }

  if (Object.keys(pending).length === 0) return;

  try {
    const script = document.createElement("script");
    script.type = "importmap";
    script.dataset.vaultImportmap = "true";
    script.textContent = JSON.stringify({ imports: pending });
    document.head.appendChild(script);
  } catch {
    // Some browsers disallow adding importmaps after module resolution starts;
    // direct rewritten URLs in bundleComponentGraph continue working regardless.
  }
}

function extractReactComponent(
  mod: Record<string, unknown>,
  entryFile: string
): React.ComponentType<Record<string, unknown>> {
  const isReactExport = (val: unknown): boolean => {
    if (typeof val === "function") return true;
    if (typeof val === "object" && val !== null && "$$typeof" in val) return true;
    return false;
  };

  if (isReactExport(mod.default)) {
    return mod.default as React.ComponentType<Record<string, unknown>>;
  }

  for (const [name, val] of Object.entries(mod)) {
    if (name === "default") continue;
    if (/^[A-Z]/.test(name) && isReactExport(val)) {
      return val as React.ComponentType<Record<string, unknown>>;
    }
  }

  for (const [name, val] of Object.entries(mod)) {
    if (name !== "default" && isReactExport(val)) {
      return val as React.ComponentType<Record<string, unknown>>;
    }
  }

  throw new Error(
    `Nenhum componente React válido foi exportado em "${entryFile}". Use "export default function MeuComponente() { ... }" ou export nomeado com inicial maiúscula.`
  );
}

export async function loadComponentRuntime(
  files: Record<string, string>,
  entryFile: string
): Promise<ComponentRuntimeResult> {
  const shims = await ensureLocalModuleShims();
  const createdBlobUrls: string[] = [];

  try {
    const bundled = bundleComponentGraph({
      files,
      entryFile,
      resolveLocalPackageUrl: (specifier) => shims[specifier] ?? specifier,
      resolveVirtualFileUrl: (_fileName, compiledCode) => {
        const blob = new Blob([compiledCode], { type: "text/javascript" });
        const url = URL.createObjectURL(blob);
        createdBlobUrls.push(url);
        return url;
      },
    });

    injectImportMapEntries({
      ...shims,
      ...bundled.importMap.imports,
    });

    const entryUrl = bundled.moduleUrls[entryFile];
    const mod = (await import(/* @vite-ignore */ entryUrl)) as Record<string, unknown>;
    const Component = extractReactComponent(mod, entryFile);

    return {
      Component,
      styles: bundled.styles,
      externalPackages: bundled.externalPackages,
      cleanup: () => {
        for (const url of createdBlobUrls) {
          URL.revokeObjectURL(url);
        }
      },
    };
  } catch (err) {
    for (const url of createdBlobUrls) {
      URL.revokeObjectURL(url);
    }
    throw err;
  }
}
