import fs from "node:fs";
import path from "node:path";
import type {
  ComponentMeta,
  ComponentRecord,
  PreviewBackground,
  SearchResultItem,
  TaxonomyStore,
} from "../src/shared/types";
import { analyzeComponentFiles } from "../src/lib/code-tools";
import type { VaultLogger } from "./logger";

export interface SaveComponentInput {
  slug?: string;
  name: string;
  description?: string;
  category?: string;
  tags?: string[];
  collections?: string[];
  favorite?: boolean;
  entryFile?: string;
  previewFile?: string;
  staticHoverOnly?: boolean;
  defaultPreviewBg?: PreviewBackground;
  defaultProps?: Record<string, unknown>;
  prompt?: string;
  files: Record<string, string>;
}

export interface VaultStorage {
  listComponents(): ComponentRecord[];
  getComponent(slug: string): ComponentRecord | null;
  saveComponent(input: SaveComponentInput): ComponentRecord;
  deleteComponent(slug: string): boolean;
  searchComponents(query: string): SearchResultItem[];
  getTaxonomies(): TaxonomyStore;
}

const CODE_EXTENSIONS = new Set([".tsx", ".ts", ".jsx", ".js", ".css"]);

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "component";
}

function humanizeSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function detectEntryFile(files: Record<string, string>): string {
  if ("Component.tsx" in files) return "Component.tsx";
  if ("Component.jsx" in files) return "Component.jsx";
  const candidates = Object.keys(files).filter(
    (f) =>
      (f.endsWith(".tsx") || f.endsWith(".jsx")) &&
      f !== "Preview.tsx" &&
      f !== "Preview.jsx"
  );
  return candidates[0] ?? Object.keys(files)[0] ?? "Component.tsx";
}

export function createVaultStorage(
  libraryDir: string,
  logger: VaultLogger
): VaultStorage {
  fs.mkdirSync(libraryDir, { recursive: true });

  function readComponentFolder(slug: string): ComponentRecord | null {
    const dir = path.join(libraryDir, slug);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      return null;
    }

    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: Record<string, string> = {};

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (CODE_EXTENSIONS.has(ext)) {
        files[entry.name] = fs.readFileSync(path.join(dir, entry.name), "utf-8");
      }
    }

    const metaPath = path.join(dir, "meta.json");
    const promptPath = path.join(dir, "prompt.md");
    const thumbPath = path.join(dir, "thumbnail.webp");

    const prompt = fs.existsSync(promptPath)
      ? fs.readFileSync(promptPath, "utf-8")
      : "";
    const hasThumbnail = fs.existsSync(thumbPath);
    const analysis = analyzeComponentFiles(files);
    const nowIso = new Date().toISOString();

    const fallbackMeta: ComponentMeta = {
      slug,
      name: humanizeSlug(slug),
      description: "",
      category: "Geral",
      tags: [],
      collections: [],
      favorite: false,
      entryFile: detectEntryFile(files),
      previewFile: "Preview.tsx" in files ? "Preview.tsx" : undefined,
      staticHoverOnly: false,
      defaultPreviewBg: "dark",
      defaultProps: {},
      dependencies: analysis.dependencies,
      styling: analysis.styling,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (!fs.existsSync(metaPath)) {
      if (Object.keys(files).length === 0) {
        return null;
      }
      fs.writeFileSync(metaPath, JSON.stringify(fallbackMeta, null, 2) + "\n", "utf-8");
      logger.info("VAULT:hydrate", `meta.json gerado automaticamente para ${slug}`);
      return {
        meta: fallbackMeta,
        prompt,
        files,
        hasThumbnail,
      };
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as Partial<ComponentMeta>;
      const merged: ComponentMeta = {
        ...fallbackMeta,
        ...parsed,
        slug,
        dependencies: analysis.dependencies,
        styling: analysis.styling,
      };
      return {
        meta: merged,
        prompt,
        files,
        hasThumbnail,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.error(
        "VAULT:meta",
        `Falha ao ler meta.json em library/${slug}/meta.json`,
        errMsg
      );
      return {
        meta: fallbackMeta,
        prompt,
        files,
        hasThumbnail,
        metaWarning: `meta.json inválido (${errMsg})`,
      };
    }
  }

  function listComponents(): ComponentRecord[] {
    if (!fs.existsSync(libraryDir)) return [];
    const dirs = fs
      .readdirSync(libraryDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith("."))
      .map((d) => d.name)
      .sort();

    const items: ComponentRecord[] = [];
    for (const slug of dirs) {
      const rec = readComponentFolder(slug);
      if (rec) items.push(rec);
    }
    return items;
  }

  function resolveUniqueSlug(baseSlug: string): string {
    let candidate = baseSlug;
    let suffix = 2;
    while (fs.existsSync(path.join(libraryDir, candidate))) {
      candidate = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  function saveComponent(input: SaveComponentInput): ComponentRecord {
    const isUpdate = Boolean(input.slug && fs.existsSync(path.join(libraryDir, input.slug)));
    const slug = isUpdate
      ? (input.slug as string)
      : resolveUniqueSlug(slugify(input.slug ?? input.name));

    const dir = path.join(libraryDir, slug);
    fs.mkdirSync(dir, { recursive: true });

    const existing = isUpdate ? readComponentFolder(slug) : null;
    const nowIso = new Date().toISOString();
    const analysis = analyzeComponentFiles(input.files);

    for (const [fileName, content] of Object.entries(input.files)) {
      const safeName = path.basename(fileName);
      fs.writeFileSync(path.join(dir, safeName), content, "utf-8");
    }

    const promptText = input.prompt ?? existing?.prompt ?? "";
    fs.writeFileSync(path.join(dir, "prompt.md"), promptText, "utf-8");

    const meta: ComponentMeta = {
      slug,
      name: input.name.trim() || humanizeSlug(slug),
      description: input.description ?? existing?.meta.description ?? "",
      category: input.category?.trim() || existing?.meta.category || "Geral",
      tags: input.tags ?? existing?.meta.tags ?? [],
      collections: input.collections ?? existing?.meta.collections ?? [],
      favorite: input.favorite ?? existing?.meta.favorite ?? false,
      entryFile: input.entryFile ?? existing?.meta.entryFile ?? detectEntryFile(input.files),
      previewFile:
        input.previewFile ??
        ("Preview.tsx" in input.files ? "Preview.tsx" : existing?.meta.previewFile),
      staticHoverOnly: input.staticHoverOnly ?? existing?.meta.staticHoverOnly ?? false,
      defaultPreviewBg: input.defaultPreviewBg ?? existing?.meta.defaultPreviewBg ?? "dark",
      defaultProps: input.defaultProps ?? existing?.meta.defaultProps ?? {},
      dependencies: analysis.dependencies,
      styling: analysis.styling,
      createdAt: existing?.meta.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n", "utf-8");
    logger.info("VAULT:save", `Componente salvo: ${slug}`);

    return readComponentFolder(slug) as ComponentRecord;
  }

  function deleteComponent(slug: string): boolean {
    const safeSlug = path.basename(slug);
    const dir = path.join(libraryDir, safeSlug);
    if (!fs.existsSync(dir)) return false;
    fs.rmSync(dir, { recursive: true, force: true });
    logger.info("VAULT:delete", `Componente removido: ${safeSlug}`);
    return true;
  }

  function searchComponents(query: string): SearchResultItem[] {
    const all = listComponents();
    const q = query.trim().toLowerCase();
    if (!q) {
      return all.map((component) => ({ component, matchedIn: ["meta"] }));
    }

    const results: SearchResultItem[] = [];
    for (const component of all) {
      const matchedIn: Array<"meta" | "code" | "prompt"> = [];
      const metaHaystack = [
        component.meta.name,
        component.meta.slug,
        component.meta.description,
        component.meta.category,
        ...component.meta.tags,
        ...component.meta.collections,
        ...component.meta.dependencies,
      ]
        .join(" ")
        .toLowerCase();

      if (metaHaystack.includes(q)) {
        matchedIn.push("meta");
      }

      const codeHit = Object.values(component.files).some((code) =>
        code.toLowerCase().includes(q)
      );
      if (codeHit) {
        matchedIn.push("code");
      }

      if (component.prompt.toLowerCase().includes(q)) {
        matchedIn.push("prompt");
      }

      if (matchedIn.length > 0) {
        results.push({ component, matchedIn });
      }
    }
    return results;
  }

  function getTaxonomies(): TaxonomyStore {
    const taxPath = path.join(libraryDir, "_taxonomies.json");
    let base: TaxonomyStore = { categories: [], collections: [] };
    if (fs.existsSync(taxPath)) {
      try {
        base = JSON.parse(fs.readFileSync(taxPath, "utf-8")) as TaxonomyStore;
      } catch (err) {
        logger.error("VAULT:taxonomies", "Erro ao ler _taxonomies.json", String(err));
      }
    }

    const categories = new Set<string>(base.categories ?? []);
    const collections = new Set<string>(base.collections ?? []);
    for (const item of listComponents()) {
      if (item.meta.category) categories.add(item.meta.category);
      for (const col of item.meta.collections) collections.add(col);
    }

    return {
      categories: Array.from(categories).sort(),
      collections: Array.from(collections).sort(),
    };
  }

  return {
    listComponents,
    getComponent: readComponentFolder,
    saveComponent,
    deleteComponent,
    searchComponents,
    getTaxonomies,
  };
}
