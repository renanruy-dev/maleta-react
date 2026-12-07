export type StylingKind = "tailwind" | "css" | "css-modules";

export type PreviewBackground = "dark" | "light";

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
  categories: string[];
  collections: string[];
}
