import React, { useMemo } from "react";
import { convertTsxToJsx } from "../lib/code-tools";

export type CodeLanguage = "tsx" | "css" | "json";
export type TokenKind =
  | "plain"
  | "comment"
  | "string"
  | "keyword"
  | "number"
  | "type"
  | "tag"
  | "property"
  | "atrule";

export interface CodeToken {
  kind: TokenKind;
  value: string;
}

const TS_KEYWORDS = new Set([
  "import",
  "export",
  "from",
  "default",
  "const",
  "let",
  "var",
  "function",
  "return",
  "interface",
  "type",
  "extends",
  "implements",
  "if",
  "else",
  "for",
  "while",
  "do",
  "switch",
  "case",
  "break",
  "continue",
  "async",
  "await",
  "new",
  "typeof",
  "keyof",
  "as",
  "in",
  "of",
  "try",
  "catch",
  "finally",
  "throw",
  "true",
  "false",
  "null",
  "undefined",
  "void",
]);

const TOKEN_CLASSES: Record<TokenKind, string> = {
  plain: "text-zinc-800 dark:text-zinc-100",
  comment: "text-zinc-400 dark:text-zinc-500 italic",
  string: "text-emerald-700 dark:text-emerald-300",
  keyword: "text-indigo-600 dark:text-indigo-400 font-medium",
  number: "text-amber-600 dark:text-amber-300",
  type: "text-cyan-700 dark:text-cyan-300",
  tag: "text-fuchsia-600 dark:text-fuchsia-400",
  property: "text-sky-700 dark:text-sky-300",
  atrule: "text-purple-600 dark:text-purple-400 font-medium",
};

export function detectCodeLanguage(fileName: string): CodeLanguage {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".css")) return "css";
  if (lower.endsWith(".json")) return "json";
  return "tsx";
}

export function formatAllFilesForCopy(
  files: Record<string, string>,
  codeFormat: "tsx" | "jsx"
): string {
  const entries = Object.entries(files);
  return entries
    .map(([fileName, raw]) => {
      const lower = fileName.toLowerCase();
      const isTsFile = lower.endsWith(".tsx") || lower.endsWith(".ts");
      let displayName = fileName;
      let content = raw;

      if (codeFormat === "jsx" && isTsFile) {
        try {
          content = convertTsxToJsx(raw);
          displayName = lower.endsWith(".tsx")
            ? fileName.replace(/\.tsx$/i, ".jsx")
            : fileName.replace(/\.ts$/i, ".js");
        } catch {
          content = raw;
        }
      }

      const normalized = content.endsWith("\n") ? content : `${content}\n`;
      return [
        "// ============================================================================",
        `// Arquivo: ${displayName}`,
        "// ============================================================================",
        normalized,
      ].join("\n");
    })
    .join("\n");
}

function pushTextTokens(lines: CodeToken[][], kind: TokenKind, text: string): void {
  const parts = text.split("\n");
  for (let i = 0; i < parts.length; i += 1) {
    if (i > 0) {
      lines.push([]);
    }
    if (parts[i].length > 0) {
      lines[lines.length - 1].push({ kind, value: parts[i] });
    }
  }
}

function readQuoted(code: string, startIdx: number): number {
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

function tokenizeTsx(code: string): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  let i = 0;

  while (i < code.length) {
    const ch = code[i];

    if (ch === "\n") {
      lines.push([]);
      i += 1;
      continue;
    }

    // Line comment
    if (ch === "/" && code[i + 1] === "/") {
      const nl = code.indexOf("\n", i + 2);
      const end = nl === -1 ? code.length : nl;
      pushTextTokens(lines, "comment", code.slice(i, end));
      i = end;
      continue;
    }

    // Block comment
    if (ch === "/" && code[i + 1] === "*") {
      const endIdx = code.indexOf("*/", i + 2);
      const end = endIdx === -1 ? code.length : endIdx + 2;
      pushTextTokens(lines, "comment", code.slice(i, end));
      i = end;
      continue;
    }

    // Strings and template literals
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = readQuoted(code, i);
      pushTextTokens(lines, "string", code.slice(i, end));
      i = end;
      continue;
    }

    // JSX tags (<Tag or </Tag or <> / </>)
    if (ch === "<") {
      const jsxMatch = /^<\/?([A-Za-z][A-Za-z0-9_.]*)?/.exec(code.slice(i));
      if (jsxMatch && (jsxMatch[1] || code[i + 1] === ">" || code[i + 1] === "/")) {
        const tagToken = jsxMatch[0];
        pushTextTokens(lines, "tag", tagToken);
        i += tagToken.length;
        continue;
      }
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(code[i - 1]))) {
      const numMatch = /^(?:0x[0-9a-fA-F]+|[0-9]+(?:\.[0-9]+)?)/.exec(code.slice(i));
      if (numMatch) {
        pushTextTokens(lines, "number", numMatch[0]);
        i += numMatch[0].length;
        continue;
      }
    }

    // Identifiers & keywords
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_$]/.test(code[j])) {
        j += 1;
      }
      const word = code.slice(i, j);
      if (TS_KEYWORDS.has(word)) {
        pushTextTokens(lines, "keyword", word);
      } else if (/^[A-Z]/.test(word)) {
        pushTextTokens(lines, "type", word);
      } else {
        pushTextTokens(lines, "plain", word);
      }
      i = j;
      continue;
    }

    pushTextTokens(lines, "plain", ch);
    i += 1;
  }

  return lines;
}

function tokenizeCss(code: string): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  let i = 0;

  while (i < code.length) {
    const ch = code[i];

    if (ch === "\n") {
      lines.push([]);
      i += 1;
      continue;
    }

    if (ch === "/" && code[i + 1] === "*") {
      const endIdx = code.indexOf("*/", i + 2);
      const end = endIdx === -1 ? code.length : endIdx + 2;
      pushTextTokens(lines, "comment", code.slice(i, end));
      i = end;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const end = readQuoted(code, i);
      pushTextTokens(lines, "string", code.slice(i, end));
      i = end;
      continue;
    }

    if (ch === "@") {
      const atMatch = /^@[a-zA-Z-]+/.exec(code.slice(i));
      if (atMatch) {
        pushTextTokens(lines, "atrule", atMatch[0]);
        i += atMatch[0].length;
        continue;
      }
    }

    if (ch === "." || ch === "#") {
      const selMatch = /^[.#][a-zA-Z0-9_-]+/.exec(code.slice(i));
      if (selMatch) {
        const isHex =
          ch === "#" &&
          /^#(?:[0-9a-fA-F]{3,8})$/.test(selMatch[0]) &&
          i > 0 &&
          /[:\s(,]/.test(code[i - 1]);
        pushTextTokens(lines, isHex ? "number" : "tag", selMatch[0]);
        i += selMatch[0].length;
        continue;
      }
    }

    if (/[0-9]/.test(ch)) {
      const numMatch = /^[0-9]+(?:\.[0-9]+)?(?:px|rem|em|%|vh|vw|ms|s|deg)?/.exec(
        code.slice(i)
      );
      if (numMatch) {
        pushTextTokens(lines, "number", numMatch[0]);
        i += numMatch[0].length;
        continue;
      }
    }

    if (/[a-zA-Z_-]/.test(ch)) {
      const propMatch = /^[a-zA-Z_-][a-zA-Z0-9_-]*(?=\s*:)/.exec(code.slice(i));
      if (propMatch) {
        pushTextTokens(lines, "property", propMatch[0]);
        i += propMatch[0].length;
        continue;
      }
    }

    pushTextTokens(lines, "plain", ch);
    i += 1;
  }

  return lines;
}

function tokenizeJson(code: string): CodeToken[][] {
  const lines: CodeToken[][] = [[]];
  let i = 0;

  while (i < code.length) {
    const ch = code[i];

    if (ch === "\n") {
      lines.push([]);
      i += 1;
      continue;
    }

    if (ch === '"') {
      const end = readQuoted(code, i);
      const after = code.slice(end).trimStart();
      const kind: TokenKind = after.startsWith(":") ? "property" : "string";
      pushTextTokens(lines, kind, code.slice(i, end));
      i = end;
      continue;
    }

    if (/[0-9-]/.test(ch)) {
      const numMatch = /^-?[0-9]+(?:\.[0-9]+)?/.exec(code.slice(i));
      if (numMatch) {
        pushTextTokens(lines, "number", numMatch[0]);
        i += numMatch[0].length;
        continue;
      }
    }

    if (/[a-z]/.test(ch)) {
      const kwMatch = /^(?:true|false|null)\b/.exec(code.slice(i));
      if (kwMatch) {
        pushTextTokens(lines, "keyword", kwMatch[0]);
        i += kwMatch[0].length;
        continue;
      }
    }

    pushTextTokens(lines, "plain", ch);
    i += 1;
  }

  return lines;
}

export function tokenizeCode(code: string, language: CodeLanguage): CodeToken[][] {
  const normalized = code.replace(/\r\n/g, "\n");
  if (language === "css") return tokenizeCss(normalized);
  if (language === "json") return tokenizeJson(normalized);
  return tokenizeTsx(normalized);
}

export interface CodeViewerProps {
  code: string;
  fileName: string;
}

export function CodeViewer({ code, fileName }: CodeViewerProps) {
  const language = detectCodeLanguage(fileName);
  const tokenizedLines = useMemo(
    () => tokenizeCode(code, language),
    [code, language]
  );

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 overflow-x-auto text-xs font-mono leading-relaxed">
      <div className="p-4 min-w-max">
        {tokenizedLines.map((tokens, lineIdx) => (
          <div key={lineIdx} className="flex">
            <span
              aria-hidden="true"
              className="w-10 pr-4 text-right text-[11px] text-zinc-400 dark:text-zinc-600 select-none shrink-0"
            >
              {lineIdx + 1}
            </span>
            <span className="whitespace-pre">
              {tokens.length === 0
                ? "\u200B"
                : tokens.map((tok, tokIdx) => (
                    <span key={tokIdx} className={TOKEN_CLASSES[tok.kind]}>
                      {tok.value}
                    </span>
                  ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
