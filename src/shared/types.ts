export type StylingKind = "tailwind" | "css" | "css-modules";

export type PreviewBackground = "dark" | "light";

export type ThemePreference = "dark" | "light" | "system";

export type CatalogSortBy = "recent" | "name" | "favorites";

export interface ComponentMeta {
  slug: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  collections: string[];
  favorite: boolean;
  entryFile: string;
  previewFile?: string;
  staticHoverOnly: boolean;
  defaultPreviewBg: PreviewBackground;
  capturedPreviewBg?: PreviewBackground;
  thumbnailUpdatedAt?: string;
  thumbnailVersion?: number;
  defaultProps: Record<string, unknown>;
  dependencies: string[];
  styling: StylingKind[];
  createdAt: string;
  updatedAt: string;
}

export interface ComponentRecord {
  meta: ComponentMeta;
  prompt: string;
  files: Record<string, string>;
  hasThumbnail: boolean;
  metaWarning?: string;
}

export interface SearchResultItem {
  component: ComponentRecord;
  matchedIn: Array<"meta" | "code" | "prompt">;
}

export interface TaxonomyStore {
  tags: string[];
  projects: string[];
  seededDefaultTags?: boolean;
}

export interface VaultSettings {
  theme: ThemePreference;
  defaultSortBy: CatalogSortBy;
  defaultTag: string | null;
  defaultPreviewBg: PreviewBackground;
  optimizedMode: boolean;
}

export type TrashTargetKind = "components" | "project" | "subfolder" | "tag";

export interface TrashSummary {
  trashId: string;
  kind: TrashTargetKind;
  label: string;
  deletedComponentsCount: number;
  unlinkedComponentsCount: number;
  expiresAt: number;
}
