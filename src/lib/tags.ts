import type { ComponentMeta, StylingKind } from "../shared/types";

export const DEFAULT_USER_TAGS = [
  "Botões",
  "Cards",
  "Hero",
  "Inputs",
  "Navbar",
  "Sidebar",
] as const;

export const BUILT_IN_STACK_TAGS: ReadonlyArray<{ key: StylingKind; label: string }> = [
  { key: "tailwind", label: "Tailwind" },
  { key: "css", label: "CSS" },
  { key: "css-modules", label: "CSS Modules" },
];

export interface EffectiveTag {
  label: string;
  locked: boolean;
}

export interface ProjectSubfolderNode {
  name: string;
  path: string;
}

export interface ProjectTreeNode {
  name: string;
  path: string;
  subfolders: ProjectSubfolderNode[];
}

export function tagKey(value: string): string {
  return value.trim().toLowerCase();
}

export function stylingToTagLabel(st: StylingKind): string {
  switch (st) {
    case "tailwind":
      return "Tailwind";
    case "css":
      return "CSS";
    case "css-modules":
      return "CSS Modules";
  }
}

export function isReservedStackAlias(
  raw: string,
  knownDepsLower?: ReadonlySet<string>
): boolean {
  const key = tagKey(raw);
  if (!key) return false;
  if (
    key === "tailwind" ||
    key === "css" ||
    key === "css-modules" ||
    key === "css modules"
  ) {
    return true;
  }
  return Boolean(knownDepsLower?.has(key));
}

export function getEffectiveComponentTags(
  meta: Pick<ComponentMeta, "styling" | "dependencies" | "tags">,
  canonicalUserTagMap?: ReadonlyMap<string, string>
): EffectiveTag[] {
  const result: EffectiveTag[] = [];
  const seen = new Set<string>();

  for (const st of meta.styling) {
    const label = stylingToTagLabel(st);
    const key = tagKey(label);
    if (!seen.has(key)) {
      seen.add(key);
      result.push({ label, locked: true });
    }
  }

  for (const dep of meta.dependencies) {
    const trimmed = dep.trim();
    const key = tagKey(trimmed);
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push({ label: trimmed, locked: true });
    }
  }

  const knownDepsLower = new Set(meta.dependencies.map((d) => tagKey(d)));

  for (const rawTag of meta.tags) {
    const trimmed = rawTag.trim();
    if (!trimmed) continue;
    const key = tagKey(trimmed);
    if (seen.has(key)) continue;
    if (isReservedStackAlias(trimmed, knownDepsLower)) continue;
    seen.add(key);
    const label = canonicalUserTagMap?.get(key) ?? trimmed;
    result.push({ label, locked: false });
  }

  return result;
}

export function normalizeProjectPath(raw: string): string {
  const cleaned = raw.replace(/\\/g, "/");
  const parts = cleaned
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.length > 2) {
    return "";
  }
  return parts.join("/");
}

export function getProjectRoot(projectPath: string): string {
  const idx = projectPath.indexOf("/");
  return idx === -1 ? projectPath : projectPath.slice(0, idx);
}

export function buildProjectTree(projects?: string[] | null): ProjectTreeNode[] {
  const map = new Map<string, Set<string>>();

  for (const raw of Array.isArray(projects) ? projects : []) {
    const normalized = normalizeProjectPath(raw);
    if (!normalized) continue;
    const parts = normalized.split("/");
    const root = parts[0];
    if (!map.has(root)) {
      map.set(root, new Set());
    }
    if (parts.length === 2) {
      map.get(root)!.add(parts[1]);
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR", { sensitivity: "base" }))
    .map(([root, subs]) => ({
      name: root,
      path: root,
      subfolders: Array.from(subs)
        .sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }))
        .map((sub) => ({
          name: sub,
          path: `${root}/${sub}`,
        })),
    }));
}
