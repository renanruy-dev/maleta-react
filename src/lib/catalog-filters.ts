import type { SearchResultItem, StylingKind } from "../shared/types";

export type CatalogSortBy = "recent" | "name" | "favorites";

export interface CatalogFilterState {
  onlyFavorites: boolean;
  category: string | null;
  collection: string | null;
  stack: string | null;
  tag: string | null;
  sortBy: CatalogSortBy;
}

export interface StackFacet {
  key: string;
  label: string;
  kind: "styling" | "dependency";
  count: number;
}

export interface TagFacet {
  tag: string;
  count: number;
}

export interface CatalogFacets {
  categoryCounts: Record<string, number>;
  collectionCounts: Record<string, number>;
  stackOptions: StackFacet[];
  tagOptions: TagFacet[];
}

const STYLING_ORDER: StylingKind[] = ["tailwind", "css", "css-modules"];

export function getStackLabel(key: string): string {
  switch (key) {
    case "tailwind":
      return "Tailwind";
    case "css":
      return "CSS";
    case "css-modules":
      return "CSS Modules";
    default:
      return key;
  }
}

export function computeCatalogFacets(items: SearchResultItem[]): CatalogFacets {
  const categoryCounts: Record<string, number> = {};
  const collectionCounts: Record<string, number> = {};
  const stylingCounts = new Map<StylingKind, number>();
  const dependencyCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();

  for (const { component } of items) {
    const { meta } = component;
    if (meta.category) {
      categoryCounts[meta.category] = (categoryCounts[meta.category] ?? 0) + 1;
    }

    for (const col of meta.collections) {
      collectionCounts[col] = (collectionCounts[col] ?? 0) + 1;
    }

    for (const st of meta.styling) {
      stylingCounts.set(st, (stylingCounts.get(st) ?? 0) + 1);
    }

    for (const dep of meta.dependencies) {
      dependencyCounts.set(dep, (dependencyCounts.get(dep) ?? 0) + 1);
    }

    for (const tag of meta.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }

  const stackOptions: StackFacet[] = [];
  for (const st of STYLING_ORDER) {
    const count = stylingCounts.get(st);
    if (count) {
      stackOptions.push({
        key: st,
        label: getStackLabel(st),
        kind: "styling",
        count,
      });
    }
  }

  const sortedDeps = Array.from(dependencyCounts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0], "pt-BR", { sensitivity: "base" });
  });
  for (const [dep, count] of sortedDeps) {
    stackOptions.push({
      key: dep,
      label: dep,
      kind: "dependency",
      count,
    });
  }

  const tagOptions: TagFacet[] = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag, "pt-BR", { sensitivity: "base" });
    });

  return {
    categoryCounts,
    collectionCounts,
    stackOptions,
    tagOptions,
  };
}

export function filterAndSortCatalog(
  items: SearchResultItem[],
  filters: CatalogFilterState
): SearchResultItem[] {
  const filtered = items.filter(({ component }) => {
    const { meta } = component;
    if (filters.onlyFavorites && !meta.favorite) return false;
    if (filters.category && meta.category !== filters.category) return false;
    if (filters.collection && !meta.collections.includes(filters.collection)) {
      return false;
    }
    if (filters.stack) {
      const hasStyling = (meta.styling as string[]).includes(filters.stack);
      const hasDep = meta.dependencies.includes(filters.stack);
      if (!hasStyling && !hasDep) return false;
    }
    if (filters.tag && !meta.tags.includes(filters.tag)) {
      return false;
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

    // "recent"
    const timeDiff =
      Date.parse(metaB.updatedAt || "0") - Date.parse(metaA.updatedAt || "0");
    if (timeDiff !== 0) return timeDiff;
    return metaA.name.localeCompare(metaB.name, "pt-BR", { sensitivity: "base" });
  });

  return sorted;
}
