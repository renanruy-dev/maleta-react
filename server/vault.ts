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

export type TaxonomyKind = "category" | "collection";

export type TaxonomyUpdateInput =
  | { action: "add"; kind: TaxonomyKind; name: string }
  | { action: "rename"; kind: TaxonomyKind; from: string; to: string }
  | { action: "remove"; kind: TaxonomyKind; name: string }
  | { categories?: string[]; collections?: string[] };

export interface VaultStorage {
  listComponents(): ComponentRecord[];
  getComponent(slug: string): ComponentRecord | null;
  saveComponent(input: SaveComponentInput): ComponentRecord;
  saveThumbnail(slug: string, webpBuffer: Buffer): ComponentRecord | null;
  toggleFavorite(slug: string, favorite?: boolean): ComponentRecord | null;
  deleteComponent(slug: string): boolean;
  searchComponents(query: string): SearchResultItem[];
  getTaxonomies(): TaxonomyStore;
  updateTaxonomies(input: TaxonomyUpdateInput): TaxonomyStore;
}

export class VaultValidationError extends Error {}

const CODE_EXTENSIONS = new Set([".tsx", ".ts", ".jsx", ".js", ".css"]);
const RESERVED_FILE_NAMES = new Set(["meta.json", "prompt.md", "thumbnail.webp"]);

function normalizeStringList(items?: string[]): string[] {
  if (!items) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function sanitizeInputFiles(files: Record<string, string>): Record<string, string> {
  const safeFiles: Record<string, string> = {};
  for (const [rawName, content] of Object.entries(files)) {
    const safeName = path.basename(rawName).trim();
    if (!safeName) {
      throw new VaultValidationError("Nome de arquivo vazio não é permitido.");
    }
    if (RESERVED_FILE_NAMES.has(safeName.toLowerCase())) {
      throw new VaultValidationError(
        `O nome "${safeName}" é reservado para metadados do componente.`
      );
    }
    const ext = path.extname(safeName).toLowerCase();
    if (!CODE_EXTENSIONS.has(ext)) {
      throw new VaultValidationError(
        `Extensão não suportada em "${safeName}". Use .tsx, .ts, .jsx, .js, .css ou .module.css.`
      );
    }
    safeFiles[safeName] = typeof content === "string" ? content : String(content ?? "");
  }

  if (Object.keys(safeFiles).length === 0) {
    throw new VaultValidationError("O componente precisa ter pelo menos um arquivo de código.");
  }

  return safeFiles;
}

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
    const safeFiles = sanitizeInputFiles(input.files);
    const requestedSlug = input.slug ? path.basename(input.slug).trim() : undefined;
    const isUpdate = Boolean(
      requestedSlug && fs.existsSync(path.join(libraryDir, requestedSlug))
    );
    const slug = isUpdate
      ? (requestedSlug as string)
      : resolveUniqueSlug(slugify(requestedSlug || input.name));

    const dir = path.join(libraryDir, slug);
    fs.mkdirSync(dir, { recursive: true });

    const existing = isUpdate ? readComponentFolder(slug) : null;
    const nowIso = new Date().toISOString();
    const analysis = analyzeComponentFiles(safeFiles);

    for (const [safeName, content] of Object.entries(safeFiles)) {
      fs.writeFileSync(path.join(dir, safeName), content, "utf-8");
    }

    if (isUpdate) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        if (RESERVED_FILE_NAMES.has(entry.name.toLowerCase())) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (CODE_EXTENSIONS.has(ext) && !(entry.name in safeFiles)) {
          fs.unlinkSync(path.join(dir, entry.name));
        }
      }
    }

    const promptText = input.prompt ?? existing?.prompt ?? "";
    fs.writeFileSync(path.join(dir, "prompt.md"), promptText, "utf-8");

    const resolvedEntryFile =
      input.entryFile && input.entryFile in safeFiles
        ? input.entryFile
        : existing?.meta.entryFile && existing.meta.entryFile in safeFiles
          ? existing.meta.entryFile
          : detectEntryFile(safeFiles);

    let resolvedPreviewFile: string | undefined;
    if (input.previewFile && input.previewFile in safeFiles) {
      resolvedPreviewFile = input.previewFile;
    } else if ("Preview.tsx" in safeFiles) {
      resolvedPreviewFile = "Preview.tsx";
    } else if ("Preview.jsx" in safeFiles) {
      resolvedPreviewFile = "Preview.jsx";
    } else if (
      input.previewFile === undefined &&
      existing?.meta.previewFile &&
      existing.meta.previewFile in safeFiles
    ) {
      resolvedPreviewFile = existing.meta.previewFile;
    }

    const meta: ComponentMeta = {
      slug,
      name: input.name.trim() || humanizeSlug(slug),
      description: input.description ?? existing?.meta.description ?? "",
      category: input.category?.trim() || existing?.meta.category || "Geral",
      tags:
        input.tags !== undefined
          ? normalizeStringList(input.tags)
          : existing?.meta.tags ?? [],
      collections:
        input.collections !== undefined
          ? normalizeStringList(input.collections)
          : existing?.meta.collections ?? [],
      favorite: input.favorite ?? existing?.meta.favorite ?? false,
      entryFile: resolvedEntryFile,
      previewFile: resolvedPreviewFile,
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

  function toggleFavorite(slug: string, favorite?: boolean): ComponentRecord | null {
    const safeSlug = path.basename(slug);
    const existing = readComponentFolder(safeSlug);
    if (!existing) return null;

    const nextFavorite =
      typeof favorite === "boolean" ? favorite : !existing.meta.favorite;
    const updatedMeta: ComponentMeta = {
      ...existing.meta,
      favorite: nextFavorite,
      updatedAt: new Date().toISOString(),
    };

    fs.writeFileSync(
      path.join(libraryDir, safeSlug, "meta.json"),
      JSON.stringify(updatedMeta, null, 2) + "\n",
      "utf-8"
    );
    logger.info(
      "VAULT:favorite",
      `Favorito atualizado em ${safeSlug}: ${nextFavorite ? "sim" : "nao"}`
    );

    return readComponentFolder(safeSlug);
  }

  function saveThumbnail(slug: string, webpBuffer: Buffer): ComponentRecord | null {
    const safeSlug = path.basename(slug);
    const dir = path.join(libraryDir, safeSlug);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      return null;
    }

    const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
    if (webpBuffer.length > MAX_THUMBNAIL_BYTES) {
      throw new VaultValidationError("Imagem excede o limite de 5MB.");
    }

    const isRiff =
      webpBuffer.length >= 12 &&
      webpBuffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      webpBuffer.subarray(8, 12).toString("ascii") === "WEBP";
    if (!isRiff) {
      throw new VaultValidationError("Imagem inválida: esperado formato WebP.");
    }

    fs.writeFileSync(path.join(dir, "thumbnail.webp"), webpBuffer);

    const metaPath = path.join(dir, "meta.json");
    if (fs.existsSync(metaPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as Record<
          string,
          unknown
        >;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          parsed.updatedAt = new Date().toISOString();
          fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        }
      } catch {
        // Preserve corrupted meta.json untouched
      }
    }

    logger.info("VAULT:thumbnail", `Capa WebP salva para ${safeSlug}`);
    return readComponentFolder(safeSlug);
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

  function writeTaxonomiesFile(store: TaxonomyStore): void {
    const taxPath = path.join(libraryDir, "_taxonomies.json");
    const payload: TaxonomyStore = {
      categories: normalizeStringList(store.categories).sort(),
      collections: normalizeStringList(store.collections).sort(),
    };
    fs.writeFileSync(taxPath, JSON.stringify(payload, null, 2) + "\n", "utf-8");
  }

  function updateValidComponentMetas(
    mutator: (meta: ComponentMeta) => boolean
  ): void {
    if (!fs.existsSync(libraryDir)) return;
    const dirs = fs
      .readdirSync(libraryDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith("."));

    for (const dirEntry of dirs) {
      const metaPath = path.join(libraryDir, dirEntry.name, "meta.json");
      if (!fs.existsSync(metaPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as ComponentMeta;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        if (mutator(parsed)) {
          parsed.updatedAt = new Date().toISOString();
          fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        }
      } catch {
        // Never overwrite corrupted meta.json files
      }
    }
  }

  function updateTaxonomies(input: TaxonomyUpdateInput): TaxonomyStore {
    const current = getTaxonomies();

    if ("action" in input) {
      if (input.action === "add") {
        const name = input.name.trim();
        if (!name) {
          throw new VaultValidationError("Informe um nome válido para a taxonomia.");
        }
        if (input.kind === "category") {
          current.categories = normalizeStringList([...current.categories, name]);
        } else {
          current.collections = normalizeStringList([...current.collections, name]);
        }
        writeTaxonomiesFile(current);
        logger.info("VAULT:taxonomies", `Taxonomia adicionada (${input.kind}): ${name}`);
        return getTaxonomies();
      }

      if (input.action === "rename") {
        const from = input.from.trim();
        const to = input.to.trim();
        if (!from || !to) {
          throw new VaultValidationError(
            "Informe os nomes atual e novo para renomear a taxonomia."
          );
        }
        if (from !== to) {
          if (input.kind === "category") {
            current.categories = normalizeStringList(
              current.categories.map((c) => (c === from ? to : c))
            );
            if (!current.categories.includes(to)) {
              current.categories.push(to);
            }
            updateValidComponentMetas((meta) => {
              if (meta.category !== from) return false;
              meta.category = to;
              return true;
            });
          } else {
            current.collections = normalizeStringList(
              current.collections.map((c) => (c === from ? to : c))
            );
            if (!current.collections.includes(to)) {
              current.collections.push(to);
            }
            updateValidComponentMetas((meta) => {
              if (!Array.isArray(meta.collections) || !meta.collections.includes(from)) {
                return false;
              }
              meta.collections = normalizeStringList(
                meta.collections.map((col) => (col === from ? to : col))
              );
              return true;
            });
          }
          writeTaxonomiesFile(current);
          logger.info(
            "VAULT:taxonomies",
            `Taxonomia renomeada (${input.kind}): ${from} -> ${to}`
          );
        }
        return getTaxonomies();
      }

      if (input.action === "remove") {
        const name = input.name.trim();
        if (!name) {
          throw new VaultValidationError("Informe o nome da taxonomia a remover.");
        }
        if (input.kind === "category") {
          current.categories = current.categories.filter((c) => c !== name);
          updateValidComponentMetas((meta) => {
            if (meta.category !== name) return false;
            meta.category = "Geral";
            return true;
          });
        } else {
          current.collections = current.collections.filter((c) => c !== name);
          updateValidComponentMetas((meta) => {
            if (!Array.isArray(meta.collections) || !meta.collections.includes(name)) {
              return false;
            }
            meta.collections = meta.collections.filter((col) => col !== name);
            return true;
          });
        }
        writeTaxonomiesFile(current);
        logger.info("VAULT:taxonomies", `Taxonomia removida (${input.kind}): ${name}`);
        return getTaxonomies();
      }
    }

    const nextStore: TaxonomyStore = {
      categories:
        input.categories !== undefined
          ? normalizeStringList(input.categories)
          : current.categories,
      collections:
        input.collections !== undefined
          ? normalizeStringList(input.collections)
          : current.collections,
    };
    writeTaxonomiesFile(nextStore);
    logger.info("VAULT:taxonomies", "Arquivo _taxonomies.json atualizado");
    return getTaxonomies();
  }

  return {
    listComponents,
    getComponent: readComponentFolder,
    saveComponent,
    saveThumbnail,
    toggleFavorite,
    deleteComponent,
    searchComponents,
    getTaxonomies,
    updateTaxonomies,
  };
}
