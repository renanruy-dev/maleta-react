import { transform } from "sucrase";
import type { StylingKind } from "../shared/types";

export function convertTsxToJsx(tsxCode: string): string {
  const raw = transform(tsxCode, {
    transforms: ["typescript", "jsx"],
    jsxRuntime: "preserve",
    disableESTransforms: true,
  }).code;

  return raw
    .split(/\r?\n/)
    .map((line) => {
      const indentMatch = /^(\s*)/.exec(line);
      const indent = indentMatch ? indentMatch[1] : "";
      const rest = line.slice(indent.length);
      if (!rest.trim()) return "";
      const cleaned = rest
        .replace(/\s+\)/g, ")")
        .replace(/\(\s+/g, "(")
        .replace(/\s+,/g, ",")
        .replace(/\s+\{/g, " {")
        .replace(/\s{2,}/g, " ")
        .trimEnd();
      return indent + cleaned;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .concat("\n");
}

const IGNORED_BASE_PACKAGES = new Set(["react", "react-dom"]);

function normalizePackageName(specifier: string): string | null {
  if (
    specifier.startsWith(".") ||
    specifier.startsWith("/") ||
    specifier.startsWith("@/") ||
    specifier.startsWith("~/") ||
    specifier.startsWith("node:")
  ) {
    return null;
  }
  if (specifier.startsWith("@")) {
    const parts = specifier.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split("/")[0];
}

export function analyzeComponentFiles(files: Record<string, string>): {
  dependencies: string[];
  styling: StylingKind[];
} {
  const deps = new Set<string>();
  const stylingSet = new Set<StylingKind>();

  const importRegex =
    /(?:import\s+(?:[\w*\s{},]+?\s+from\s+)?|export\s+[\w*\s{},]+?\s+from\s+|import\s*\(\s*)["']([^"']+)["']/g;
  const tailwindHintRegex =
    /\bclassName\s*=\s*(?:["'`][^"'`]*\b(?:flex|grid|p-\d|px-\d|py-\d|m-\d|bg-|text-|rounded|border|shadow|hover:|dark:|backdrop-blur|inline-flex|items-center|justify-center)|\{cn\()/;

  for (const [fileName, content] of Object.entries(files)) {
    if (fileName.endsWith(".module.css")) {
      stylingSet.add("css-modules");
      continue;
    }
    if (fileName.endsWith(".css")) {
      stylingSet.add("css");
      continue;
    }

    if (tailwindHintRegex.test(content)) {
      stylingSet.add("tailwind");
    }

    let match: RegExpExecArray | null;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(content)) !== null) {
      const spec = match[1];
      if (spec.endsWith(".module.css")) {
        stylingSet.add("css-modules");
        continue;
      }
      if (spec.endsWith(".css")) {
        stylingSet.add("css");
        continue;
      }
      const pkg = normalizePackageName(spec);
      if (pkg && !IGNORED_BASE_PACKAGES.has(pkg)) {
        deps.add(pkg);
      }
    }
  }

  const orderedStyling: StylingKind[] = (
    ["tailwind", "css", "css-modules"] as const
  ).filter((kind) => stylingSet.has(kind));

  return {
    dependencies: Array.from(deps).sort(),
    styling: orderedStyling,
  };
}

export function buildInstallCommand(dependencies: string[]): string {
  if (dependencies.length === 0) return "";
  return `npm install ${dependencies.join(" ")}`;
}
