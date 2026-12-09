import type {
  CatalogSortBy,
  SearchResultItem,
  TaxonomyStore,
} from "../shared/types";
import {
  BUILT_IN_STACK_TAGS,
  getEffectiveComponentTags,
  getProjectRoot,
  isReservedStackAlias,
  normalizeProjectPath,
  tagKey,
} from "./tags";

export type { CatalogSortBy };

export interface CatalogFilterState {
  onlyFavorites: boolean;
  projectPath: string | null;
  selectedTags: string[];
  sortBy: CatalogSortBy;
}

export interface TagFacet {
  tag: string;
  count: number;
  locked: boolean;
}

export interface CatalogFacets {
  projectCounts: Record<string, number>;
  tagFacets: TagFacet[];
}

export function computeCatalogFacets(
  items: SearchResultItem[],
  taxonomies?: TaxonomyStore
): CatalogFacets {
  const projectCounts: Record<string, number> = {};
  for (const rawProj of taxonomies?.projects ?? []) {
    const norm = normalizeProjectPath(rawProj);
    if (!norm) continue;
    if (!(norm in projectCounts)) projectCounts[norm] = 0;
    const root = getProjectRoot(norm);
    if (!(root in projectCounts)) projectCounts[root] = 0;
  }

  const canonicalUserTagMap = new Map<string, string>();
  for (const t of taxonomies?.tags ?? []) {
    const trimmed = t.trim();
    if (!trimmed) continue;
    const key = tagKey(trimmed);
    if (!canonicalUserTagMap.has(key)) {
      canonicalUserTagMap.set(key, trimmed);
    }
  }

  const tagMap = new Map<string, TagFacet>();
  const ensureTagFacet = (label: string, locked: boolean) => {
    const key = tagKey(label);
    if (!key) return;
    const existing = tagMap.get(key);
    if (!existing) {
      tagMap.set(key, { tag: label, count: 0, locked });
    } else if (locked && !existing.locked) {
      existing.locked = true;
      existing.tag = label;
    }
  };

  for (const builtIn of BUILT_IN_STACK_TAGS) {
    ensureTagFacet(builtIn.label, true);
  }

  const knownDepsLower = new Set<string>();
  for (const { component } of items) {
    for (const dep of component.meta.dependencies) {
      const trimmed = dep.trim();
      if (trimmed) {
        knownDepsLower.add(tagKey(trimmed));
        ensureTagFacet(trimmed, true);
      }
    }
  }

  for (const t of taxonomies?.tags ?? []) {
    const trimmed = t.trim();
    if (!trimmed || isReservedStackAlias(trimmed, knownDepsLower)) continue;
    ensureTagFacet(trimmed, false);
  }

  for (const { component } of items) {
    const { meta } = component;

    const countedPathsForComponent = new Set<string>();
    for (const rawCol of meta.collections) {
      const norm = normalizeProjectPath(rawCol);
      if (!norm) continue;
      if (!countedPathsForComponent.has(norm)) {
        countedPathsForComponent.add(norm);
        projectCounts[norm] = (projectCounts[norm] ?? 0) + 1;
      }
      const root = getProjectRoot(norm);
      if (!countedPathsForComponent.has(root)) {
        countedPathsForComponent.add(root);
        projectCounts[root] = (projectCounts[root] ?? 0) + 1;
      }
    }

    const effective = getEffectiveComponentTags(meta, canonicalUserTagMap);
    const countedTagsForComponent = new Set<string>();
    for (const et of effective) {
      const key = tagKey(et.label);
      if (countedTagsForComponent.has(key)) continue;
      countedTagsForComponent.add(key);
      ensureTagFacet(et.label, et.locked);
      const entry = tagMap.get(key)!;
      entry.count += 1;
    }
  }

  const tagFacets = Array.from(tagMap.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.tag.localeCompare(b.tag, "pt-BR", { sensitivity: "base" });
  });

  return {
    projectCounts,
    tagFacets,
  };
}

export function filterAndSortCatalog(
  items: SearchResultItem[],
  filters: CatalogFilterState
): SearchResultItem[] {
  const selectedTagKeys = filters.selectedTags.map(tagKey).filter(Boolean);
  const normalizedProjectFilter = filters.projectPath
    ? normalizeProjectPath(filters.projectPath)
    : null;

  const filtered = items.filter(({ component }) => {
    const { meta } = component;
    if (filters.onlyFavorites && !meta.favorite) return false;

    if (normalizedProjectFilter) {
      const isSubfolder = normalizedProjectFilter.includes("/");
      const matchesProject = meta.collections.some((rawCol) => {
        const col = normalizeProjectPath(rawCol);
        if (!col) return false;
        if (isSubfolder) {
          return col === normalizedProjectFilter;
        }
        return col === normalizedProjectFilter || col.startsWith(`${normalizedProjectFilter}/`);
      });
      if (!matchesProject) return false;
    }

    if (selectedTagKeys.length > 0) {
      const componentTagKeys = new Set(
        getEffectiveComponentTags(meta).map((t) => tagKey(t.label))
      );
      for (const reqKey of selectedTagKeys) {
        if (!componentTagKeys.has(reqKey)) return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    const metaA = a.component.meta;
    const metaB = b.component.meta;

    if (filters.sortBy === "favorites") {
      if (metaA.favorite !== metaB.favorite) {
        return metaA.favorite ? -1 : 1;
      }
      const timeDiff =
        Date.parse(metaB.updatedAt || "0") - Date.parse(metaA.updatedAt || "0");
      if (timeDiff !== 0) return timeDiff;
      return metaA.name.localeCompare(metaB.name, "pt-BR", { sensitivity: "base" });
    }

    if (filters.sortBy === "name") {
      return metaA.name.localeCompare(metaB.name, "pt-BR", { sensitivity: "base" });
    }

    const timeDiff =
      Date.parse(metaB.updatedAt || "0") - Date.parse(metaA.updatedAt || "0");
    if (timeDiff !== 0) return timeDiff;
    return metaA.name.localeCompare(metaB.name, "pt-BR", { sensitivity: "base" });
  });

  return sorted;
}
