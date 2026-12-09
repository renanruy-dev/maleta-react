import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  CatalogSortBy,
  ComponentMeta,
  ComponentRecord,
  PreviewBackground,
  SearchResultItem,
  TaxonomyStore,
  ThemePreference,
  TrashSummary,
  TrashTargetKind,
  VaultSettings,
} from "../src/shared/types";
import { analyzeComponentFiles } from "../src/lib/code-tools";
import { THUMBNAIL_LAYOUT_VERSION } from "../src/lib/thumbnail";
import {
  DEFAULT_USER_TAGS,
  getProjectRoot,
  isReservedStackAlias,
  normalizeProjectPath,
  tagKey,
} from "../src/lib/tags";
import { VaultValidationError } from "./errors";
import type { VaultLogger } from "./logger";
import { createZipArchive, extractZipArchive } from "./zip";

export { VaultValidationError };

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

export type TaxonomyKind = "tag" | "project";

export type TaxonomyUpdateInput =
  | { action: "add"; kind: TaxonomyKind; name: string }
  | { action: "rename"; kind: TaxonomyKind; from: string; to: string }
  | {
      action: "move";
      kind: "project";
      from: string;
      to: string;
      orderedProjects?: string[];
    }
  | {
      action: "remove";
      kind: TaxonomyKind;
      name: string;
      deleteLinkedComponents?: boolean;
    }
  | { tags?: string[]; projects?: string[]; seededDefaultTags?: boolean };

export interface BulkUpdateInput {
  slugs: string[];
  addProjects?: string[];
  removeProjects?: string[];
  addTags?: string[];
  removeTags?: string[];
}

export type StageDeleteInput =
  | { kind: "components"; slugs: string[] }
  | { kind: "project"; name: string; deleteLinkedComponents: boolean }
  | { kind: "subfolder"; name: string; deleteLinkedComponents: boolean }
  | { kind: "tag"; name: string; deleteLinkedComponents: boolean };

export interface ImportZipResult {
  importedSlugs: string[];
  taxonomies: TaxonomyStore;
  items: SearchResultItem[];
}

export interface StageDeleteResult {
  trash: TrashSummary;
  taxonomies: TaxonomyStore;
  settings: VaultSettings;
  items: SearchResultItem[];
}

export interface RestoreTrashResult {
  restored: boolean;
  taxonomies: TaxonomyStore;
  settings: VaultSettings;
  items: SearchResultItem[];
}

export interface VaultStorage {
  listComponents(): ComponentRecord[];
  getComponent(slug: string): ComponentRecord | null;
  saveComponent(input: SaveComponentInput): ComponentRecord;
  saveThumbnail(
    slug: string,
    webpBuffer: Buffer,
    capturedBg?: PreviewBackground
  ): ComponentRecord | null;
  toggleFavorite(slug: string, favorite?: boolean): ComponentRecord | null;
  deleteComponent(slug: string): boolean;
  searchComponents(query: string): SearchResultItem[];
  getTaxonomies(): TaxonomyStore;
  updateTaxonomies(input: TaxonomyUpdateInput): TaxonomyStore;
  bulkUpdateComponents(input: BulkUpdateInput): {
    updatedCount: number;
    taxonomies: TaxonomyStore;
    items: SearchResultItem[];
  };
  stageDelete(input: StageDeleteInput): StageDeleteResult;
  restoreTrash(trashId: string): RestoreTrashResult | null;
  purgeTrash(trashId: string): boolean;
  getSettings(): VaultSettings;
  updateSettings(
    partial: Partial<VaultSettings> & { applyPreviewBgToAll?: boolean }
  ): VaultSettings;
  createBackupZip(): Buffer;
  createExportZip(slugs: string[]): Buffer;
  importZip(zipBuffer: Buffer, conflictMode?: "rename" | "overwrite"): ImportZipResult;
}

interface TrashManifest {
  trashId: string;
  kind: TrashTargetKind;
  label: string;
  deletedComponentsCount: number;
  unlinkedComponentsCount: number;
  expiresAt: number;
  serverPurgeAt: number;
  previousTaxonomies: TaxonomyStore;
  previousSettings: VaultSettings;
  movedSlugs: string[];
  modifiedMetas: Array<{ slug: string; previousMetaRaw: string }>;
}

const CODE_EXTENSIONS = new Set([".tsx", ".ts", ".jsx", ".js", ".css"]);
const RESERVED_FILE_NAMES = new Set(["meta.json", "prompt.md", "thumbnail.webp"]);
const VALID_THEMES = new Set<ThemePreference>(["dark", "light", "system"]);
const VALID_SORTS = new Set<CatalogSortBy>(["recent", "name", "favorites"]);
const VALID_PREVIEW_BGS = new Set<PreviewBackground>(["dark", "light"]);

const DEFAULT_SETTINGS: VaultSettings = {
  theme: "dark",
  defaultSortBy: "recent",
  defaultTag: null,
  defaultPreviewBg: "dark",
  optimizedMode: false,
};

function normalizeStringList(items?: string[]): string[] {
  if (!items) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = tagKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function normalizeProjectList(items?: string[]): string[] {
  if (!items) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const norm = normalizeProjectPath(item);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    result.push(norm);
  }
  return result;
}

function ensureParentProjects(projects: string[]): string[] {
  const set = new Set<string>();
  for (const raw of projects) {
    const norm = normalizeProjectPath(raw);
    if (!norm) continue;
    set.add(getProjectRoot(norm));
    set.add(norm);
  }
  return Array.from(set);
}

function validateProjectSegmentInput(raw: string, allowSlash: boolean): string {
  if (raw.includes("\\")) {
    throw new VaultValidationError("O nome do projeto ou subpasta não pode conter '\\'.");
  }
  const parts = raw
    .split("/")
    .map((p) => p.trim());
  if (parts.some((p) => !p)) {
    throw new VaultValidationError("Informe um nome válido para o projeto ou subpasta.");
  }
  if (!allowSlash && parts.length > 1) {
    throw new VaultValidationError("O nome individual não pode conter '/'.");
  }
  if (parts.length > 2) {
    throw new VaultValidationError("Apenas 1 nível de subpasta é suportado (Projeto/Subpasta).");
  }
  return parts.join("/");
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
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "component"
  );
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

function moveDirectory(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.cpSync(src, dest, { recursive: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
}

export function createVaultStorage(
  libraryDir: string,
  logger: VaultLogger
): VaultStorage {
  fs.mkdirSync(libraryDir, { recursive: true });
  const taxPath = path.join(libraryDir, "_taxonomies.json");
  const settingsPath = path.join(libraryDir, "_settings.json");
  const trashRootDir = path.join(libraryDir, "_trash");
  const purgeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function listComponentDirs(): string[] {
    if (!fs.existsSync(libraryDir)) return [];
    return fs
      .readdirSync(libraryDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("_") && !d.name.startsWith("."))
      .map((d) => d.name)
      .sort();
  }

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
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        collections: Array.isArray(parsed.collections) ? parsed.collections : [],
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
    const dirs = listComponentDirs();
    const items: ComponentRecord[] = [];
    for (const slug of dirs) {
      const rec = readComponentFolder(slug);
      if (rec) items.push(rec);
    }
    return items;
  }

  function getKnownDependencyKeys(items?: ComponentRecord[]): Set<string> {
    const deps = new Set<string>();
    for (const item of items ?? listComponents()) {
      for (const dep of item.meta.dependencies) {
        const key = tagKey(dep);
        if (key) deps.add(key);
      }
    }
    return deps;
  }

  function readTaxonomiesRaw(): Partial<TaxonomyStore> & {
    categories?: string[];
    collections?: string[];
  } {
    if (!fs.existsSync(taxPath)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(taxPath, "utf-8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Partial<TaxonomyStore> & {
          categories?: string[];
          collections?: string[];
        };
      }
    } catch (err) {
      logger.error("VAULT:taxonomies", "Erro ao ler _taxonomies.json", String(err));
    }
    return {};
  }

  function writeTaxonomiesFile(store: TaxonomyStore): void {
    const knownDeps = getKnownDependencyKeys();
    const filteredTags = normalizeStringList(store.tags).filter(
      (t) => !isReservedStackAlias(t, knownDeps)
    );
    const payload: TaxonomyStore = {
      tags: filteredTags.sort((a, b) =>
        a.localeCompare(b, "pt-BR", { sensitivity: "base" })
      ),
      projects: ensureParentProjects(store.projects),
      seededDefaultTags: store.seededDefaultTags ?? true,
    };
    fs.writeFileSync(taxPath, JSON.stringify(payload, null, 2) + "\n", "utf-8");
  }

  function ensureMigrated(): void {
    const raw = readTaxonomiesRaw();
    const hasLegacyKeys =
      Array.isArray(raw.categories) || Array.isArray(raw.collections);
    const needsMigration =
      !fs.existsSync(taxPath) || raw.seededDefaultTags !== true || hasLegacyKeys;

    if (!needsMigration) return;

    const components = listComponents();
    const knownDeps = getKnownDependencyKeys(components);
    const tagMap = new Map<string, string>();
    const addTagCandidate = (candidate: string) => {
      const trimmed = candidate.trim();
      if (!trimmed || trimmed === "Geral") return;
      if (isReservedStackAlias(trimmed, knownDeps)) return;
      const key = tagKey(trimmed);
      if (!tagMap.has(key)) {
        tagMap.set(key, trimmed);
      }
    };

    if (raw.seededDefaultTags !== true) {
      for (const def of DEFAULT_USER_TAGS) {
        addTagCandidate(def);
      }
    }
    for (const cat of raw.categories ?? []) {
      addTagCandidate(cat);
    }
    for (const t of raw.tags ?? []) {
      addTagCandidate(t);
    }

    const projectSet = new Set<string>();
    for (const col of raw.collections ?? []) {
      const norm = normalizeProjectPath(col);
      if (norm) {
        projectSet.add(getProjectRoot(norm));
        projectSet.add(norm);
      }
    }
    for (const proj of raw.projects ?? []) {
      const norm = normalizeProjectPath(proj);
      if (norm) {
        projectSet.add(getProjectRoot(norm));
        projectSet.add(norm);
      }
    }

    // Also register tags/categories from valid components and migrate meta.category -> meta.tags
    for (const comp of components) {
      if (comp.metaWarning) continue;
      const metaPath = path.join(libraryDir, comp.meta.slug, "meta.json");
      if (!fs.existsSync(metaPath)) continue;

      const compDepsLower = new Set(comp.meta.dependencies.map((d) => tagKey(d)));
      const nextTagsRaw: string[] = [...comp.meta.tags];
      if (
        comp.meta.category &&
        comp.meta.category.trim() &&
        comp.meta.category.trim() !== "Geral"
      ) {
        nextTagsRaw.push(comp.meta.category.trim());
      }

      for (const t of nextTagsRaw) {
        addTagCandidate(t);
      }

      const cleanedTags: string[] = [];
      const seenCompTags = new Set<string>();
      for (const t of nextTagsRaw) {
        const trimmed = t.trim();
        if (!trimmed) continue;
        if (isReservedStackAlias(trimmed, compDepsLower) || isReservedStackAlias(trimmed, knownDeps)) {
          continue;
        }
        const key = tagKey(trimmed);
        if (seenCompTags.has(key)) continue;
        seenCompTags.add(key);
        cleanedTags.push(tagMap.get(key) ?? trimmed);
      }

      const cleanedProjects = normalizeProjectList(comp.meta.collections);
      for (const p of cleanedProjects) {
        projectSet.add(getProjectRoot(p));
        projectSet.add(p);
      }

      const nextCategory = cleanedTags[0] || "Geral";
      const tagsChanged =
        JSON.stringify(cleanedTags) !== JSON.stringify(comp.meta.tags);
      const projectsChanged =
        JSON.stringify(cleanedProjects) !== JSON.stringify(comp.meta.collections);
      const categoryChanged = nextCategory !== comp.meta.category;

      if (tagsChanged || projectsChanged || categoryChanged) {
        try {
          const parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as ComponentMeta;
          parsed.tags = cleanedTags;
          parsed.collections = cleanedProjects;
          parsed.category = nextCategory;
          fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        } catch {
          // Never overwrite broken meta.json
        }
      }
    }

    writeTaxonomiesFile({
      tags: Array.from(tagMap.values()),
      projects: Array.from(projectSet),
      seededDefaultTags: true,
    });
  }

  function purgeExpiredTrash(): void {
    if (!fs.existsSync(trashRootDir)) return;
    const now = Date.now();
    for (const entry of fs.readdirSync(trashRootDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const itemDir = path.join(trashRootDir, entry.name);
      const manifestPath = path.join(itemDir, "manifest.json");
      let shouldRemove = false;
      if (!fs.existsSync(manifestPath)) {
        shouldRemove = true;
      } else {
        try {
          const manifest = JSON.parse(
            fs.readFileSync(manifestPath, "utf-8")
          ) as Partial<TrashManifest>;
          if (typeof manifest.serverPurgeAt !== "number" || manifest.serverPurgeAt <= now) {
            shouldRemove = true;
          }
        } catch {
          shouldRemove = true;
        }
      }
      if (shouldRemove) {
        fs.rmSync(itemDir, { recursive: true, force: true });
      }
    }
  }

  ensureMigrated();
  purgeExpiredTrash();

  function resolveUniqueSlug(baseSlug: string): string {
    let candidate = baseSlug;
    let suffix = 2;
    while (fs.existsSync(path.join(libraryDir, candidate))) {
      candidate = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  function getSettings(): VaultSettings {
    if (!fs.existsSync(settingsPath)) {
      return { ...DEFAULT_SETTINGS };
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(settingsPath, "utf-8")
      ) as Partial<VaultSettings>;
      return {
        theme: parsed.theme && VALID_THEMES.has(parsed.theme)
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
        defaultSortBy: parsed.defaultSortBy && VALID_SORTS.has(parsed.defaultSortBy)
          ? parsed.defaultSortBy
          : DEFAULT_SETTINGS.defaultSortBy,
        defaultTag:
          typeof parsed.defaultTag === "string" && parsed.defaultTag.trim()
            ? parsed.defaultTag.trim()
            : null,
        defaultPreviewBg:
          parsed.defaultPreviewBg && VALID_PREVIEW_BGS.has(parsed.defaultPreviewBg)
            ? parsed.defaultPreviewBg
            : DEFAULT_SETTINGS.defaultPreviewBg,
        optimizedMode:
          typeof parsed.optimizedMode === "boolean"
            ? parsed.optimizedMode
            : DEFAULT_SETTINGS.optimizedMode,
      };
    } catch (err) {
      logger.error("VAULT:settings", "Erro ao ler _settings.json", String(err));
      return { ...DEFAULT_SETTINGS };
    }
  }

  function updateSettings(
    partial: Partial<VaultSettings> & { applyPreviewBgToAll?: boolean }
  ): VaultSettings {
    const current = getSettings();
    const next: VaultSettings = {
      theme:
        partial.theme !== undefined
          ? VALID_THEMES.has(partial.theme)
            ? partial.theme
            : (() => {
                throw new VaultValidationError("Tema inválido.");
              })()
          : current.theme,
      defaultSortBy:
        partial.defaultSortBy !== undefined
          ? VALID_SORTS.has(partial.defaultSortBy)
            ? partial.defaultSortBy
            : (() => {
                throw new VaultValidationError("Ordenação padrão inválida.");
              })()
          : current.defaultSortBy,
      defaultTag:
        partial.defaultTag !== undefined
          ? typeof partial.defaultTag === "string" && partial.defaultTag.trim()
            ? partial.defaultTag.trim()
            : null
          : current.defaultTag,
      defaultPreviewBg:
        partial.defaultPreviewBg !== undefined
          ? VALID_PREVIEW_BGS.has(partial.defaultPreviewBg)
            ? partial.defaultPreviewBg
            : (() => {
                throw new VaultValidationError("Fundo padrão de preview inválido.");
              })()
          : current.defaultPreviewBg,
      optimizedMode:
        partial.optimizedMode !== undefined
          ? Boolean(partial.optimizedMode)
          : current.optimizedMode,
    };

    fs.writeFileSync(settingsPath, JSON.stringify(next, null, 2) + "\n", "utf-8");

    if (
      partial.defaultPreviewBg !== undefined &&
      (partial.applyPreviewBgToAll || partial.defaultPreviewBg !== current.defaultPreviewBg)
    ) {
      updateValidComponentMetas(
        (meta) => {
          if (meta.defaultPreviewBg === next.defaultPreviewBg) return false;
          meta.defaultPreviewBg = next.defaultPreviewBg;
          return true;
        },
        { touchUpdatedAt: false }
      );
    }

    logger.info("VAULT:settings", "Configurações atualizadas");
    return next;
  }

  function getTaxonomies(): TaxonomyStore {
    ensureMigrated();
    const raw = readTaxonomiesRaw();
    const components = listComponents();
    const knownDeps = getKnownDependencyKeys(components);

    const tagMap = new Map<string, string>();
    for (const t of raw.tags ?? []) {
      const trimmed = t.trim();
      if (!trimmed || isReservedStackAlias(trimmed, knownDeps)) continue;
      const key = tagKey(trimmed);
      if (!tagMap.has(key)) tagMap.set(key, trimmed);
    }

    const projectSet = new Set<string>(ensureParentProjects(raw.projects ?? []));

    for (const item of components) {
      const compDeps = new Set(item.meta.dependencies.map((d) => tagKey(d)));
      for (const t of item.meta.tags) {
        const trimmed = t.trim();
        if (
          !trimmed ||
          isReservedStackAlias(trimmed, compDeps) ||
          isReservedStackAlias(trimmed, knownDeps)
        ) {
          continue;
        }
        const key = tagKey(trimmed);
        if (!tagMap.has(key)) tagMap.set(key, trimmed);
      }
      for (const col of item.meta.collections) {
        const norm = normalizeProjectPath(col);
        if (norm) {
          projectSet.add(getProjectRoot(norm));
          projectSet.add(norm);
        }
      }
    }

    return {
      tags: Array.from(tagMap.values()).sort((a, b) =>
        a.localeCompare(b, "pt-BR", { sensitivity: "base" })
      ),
      projects: Array.from(projectSet),
      seededDefaultTags: raw.seededDefaultTags ?? true,
    };
  }

  function updateValidComponentMetas(
    mutator: (meta: ComponentMeta) => boolean,
    options?: { touchUpdatedAt?: boolean }
  ): void {
    const touchUpdatedAt = options?.touchUpdatedAt ?? true;
    for (const slug of listComponentDirs()) {
      const metaPath = path.join(libraryDir, slug, "meta.json");
      if (!fs.existsSync(metaPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as ComponentMeta;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        if (mutator(parsed)) {
          if (touchUpdatedAt) {
            parsed.updatedAt = new Date().toISOString();
          }
          fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        }
      } catch {
        // Never overwrite corrupted meta.json files
      }
    }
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

    const currentTax = getTaxonomies();
    const canonicalTagMap = new Map<string, string>();
    for (const t of currentTax.tags) {
      canonicalTagMap.set(tagKey(t), t);
    }
    const compDepsLower = new Set(analysis.dependencies.map((d) => tagKey(d)));

    const rawTags =
      input.tags !== undefined ? input.tags : existing?.meta.tags ?? [];
    const normalizedTags: string[] = [];
    const seenTags = new Set<string>();
    for (const rawTag of rawTags) {
      const trimmed = rawTag.trim();
      if (!trimmed || isReservedStackAlias(trimmed, compDepsLower)) continue;
      const key = tagKey(trimmed);
      if (seenTags.has(key)) continue;
      seenTags.add(key);
      normalizedTags.push(canonicalTagMap.get(key) ?? trimmed);
    }

    const normalizedCollections =
      input.collections !== undefined
        ? normalizeProjectList(input.collections)
        : normalizeProjectList(existing?.meta.collections ?? []);

    const meta: ComponentMeta = {
      slug,
      name: input.name.trim() || humanizeSlug(slug),
      description: input.description ?? existing?.meta.description ?? "",
      category:
        input.category?.trim() ||
        normalizedTags[0] ||
        (input.tags === undefined ? existing?.meta.category : undefined) ||
        "Geral",
      tags: normalizedTags,
      collections: normalizedCollections,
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

  function saveThumbnail(
    slug: string,
    webpBuffer: Buffer,
    capturedBg?: PreviewBackground
  ): ComponentRecord | null {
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
          parsed.thumbnailUpdatedAt = new Date().toISOString();
          parsed.thumbnailVersion = THUMBNAIL_LAYOUT_VERSION;
          if (capturedBg === "dark" || capturedBg === "light") {
            parsed.capturedPreviewBg = capturedBg;
          }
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
        ...component.meta.styling,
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

  function updateTaxonomies(input: TaxonomyUpdateInput): TaxonomyStore {
    const current = getTaxonomies();
    const knownDeps = getKnownDependencyKeys();

    if ("action" in input) {
      if (input.action === "add") {
        const rawName = input.name.trim();
        if (!rawName) {
          throw new VaultValidationError("Informe um nome válido.");
        }

        if (input.kind === "tag") {
          if (isReservedStackAlias(rawName, knownDeps)) {
            throw new VaultValidationError(
              `"${rawName}" é uma tag de Stack & Dependências gerenciada automaticamente pelo sistema.`
            );
          }
          const exists = current.tags.some((t) => tagKey(t) === tagKey(rawName));
          if (!exists) {
            current.tags = normalizeStringList([...current.tags, rawName]);
            writeTaxonomiesFile(current);
            logger.info("VAULT:taxonomies", `Tag adicionada: ${rawName}`);
          }
          return getTaxonomies();
        }

        const projectPath = validateProjectSegmentInput(rawName, true);
        current.projects = ensureParentProjects([...current.projects, projectPath]);
        writeTaxonomiesFile(current);
        logger.info("VAULT:taxonomies", `Projeto/subpasta adicionado: ${projectPath}`);
        return getTaxonomies();
      }

      if (input.action === "rename") {
        const fromRaw = input.from.trim();
        const toRaw = input.to.trim();
        if (!fromRaw || !toRaw) {
          throw new VaultValidationError(
            "Informe os nomes atual e novo para renomear."
          );
        }

        if (input.kind === "tag") {
          if (isReservedStackAlias(fromRaw, knownDeps) || isReservedStackAlias(toRaw, knownDeps)) {
            throw new VaultValidationError(
              "Tags de Stack & Dependências não podem ser renomeadas."
            );
          }
          const fromKey = tagKey(fromRaw);
          if (fromRaw !== toRaw) {
            const withoutFrom = current.tags.filter((t) => tagKey(t) !== fromKey);
            current.tags = normalizeStringList([...withoutFrom, toRaw]);
            updateValidComponentMetas((meta) => {
              const tags = Array.isArray(meta.tags) ? meta.tags : [];
              if (!tags.some((t) => tagKey(t) === fromKey)) return false;
              meta.tags = normalizeStringList(
                tags.map((t) => (tagKey(t) === fromKey ? toRaw : t))
              );
              meta.category = meta.tags[0] || "Geral";
              return true;
            });
            writeTaxonomiesFile(current);
            const settings = getSettings();
            if (settings.defaultTag && tagKey(settings.defaultTag) === fromKey) {
              updateSettings({ defaultTag: toRaw });
            }
            logger.info("VAULT:taxonomies", `Tag renomeada: ${fromRaw} -> ${toRaw}`);
          }
          return getTaxonomies();
        }

        // Rename project or subfolder
        const fromPath = validateProjectSegmentInput(fromRaw, true);
        const isSubfolder = fromPath.includes("/");
        const toPath = isSubfolder
          ? toRaw.includes("/")
            ? validateProjectSegmentInput(toRaw, true)
            : `${getProjectRoot(fromPath)}/${validateProjectSegmentInput(toRaw, false)}`
          : validateProjectSegmentInput(toRaw, false);

        if (isSubfolder && !toPath.includes("/")) {
          throw new VaultValidationError("O novo caminho da subpasta deve manter o projeto pai.");
        }

        if (fromPath !== toPath) {
          const mapPath = (p: string): string => {
            if (isSubfolder) {
              return p === fromPath ? toPath : p;
            }
            if (p === fromPath) return toPath;
            if (p.startsWith(`${fromPath}/`)) {
              return `${toPath}/${p.slice(fromPath.length + 1)}`;
            }
            return p;
          };

          current.projects = ensureParentProjects(current.projects.map(mapPath));
          if (!current.projects.includes(toPath)) {
            current.projects = ensureParentProjects([...current.projects, toPath]);
          }
          updateValidComponentMetas((meta) => {
            if (!Array.isArray(meta.collections)) return false;
            let changed = false;
            const mapped = meta.collections.map((col) => {
              const norm = normalizeProjectPath(col);
              const next = mapPath(norm);
              if (next !== col) changed = true;
              return next;
            });
            if (!changed) return false;
            meta.collections = normalizeProjectList(mapped);
            return true;
          });
          writeTaxonomiesFile(current);
          logger.info("VAULT:taxonomies", `Projeto renomeado: ${fromPath} -> ${toPath}`);
        }
        return getTaxonomies();
      }

      if (input.action === "move") {
        const fromPath = validateProjectSegmentInput(input.from, true);
        const toPath = validateProjectSegmentInput(input.to, true);
        if (!fromPath.includes("/") || !toPath.includes("/")) {
          throw new VaultValidationError(
            "A movimentação entre projetos requer caminhos Projeto/Subpasta."
          );
        }
        if (fromPath !== toPath && current.projects.includes(toPath)) {
          throw new VaultValidationError(`Já existe uma subpasta "${toPath}".`);
        }

        if (fromPath !== toPath) {
          updateValidComponentMetas((meta) => {
            if (!Array.isArray(meta.collections)) return false;
            let changed = false;
            const mapped = meta.collections.map((col) => {
              const norm = normalizeProjectPath(col);
              if (norm === fromPath) {
                changed = true;
                return toPath;
              }
              return col;
            });
            if (!changed) return false;
            meta.collections = normalizeProjectList(mapped);
            return true;
          });
        }

        const mappedCurrent = current.projects.map((p) => (p === fromPath ? toPath : p));
        const ordered = Array.isArray(input.orderedProjects)
          ? ensureParentProjects([...input.orderedProjects, ...mappedCurrent])
          : ensureParentProjects(mappedCurrent);
        current.projects = ordered;
        writeTaxonomiesFile(current);
        logger.info("VAULT:taxonomies", `Subpasta movida: ${fromPath} -> ${toPath}`);
        return getTaxonomies();
      }

      if (input.action === "remove") {
        const nameRaw = input.name.trim();
        if (!nameRaw) {
          throw new VaultValidationError("Informe o nome a remover.");
        }
        const deleteLinked = Boolean(input.deleteLinkedComponents);

        if (input.kind === "tag") {
          if (isReservedStackAlias(nameRaw, knownDeps)) {
            throw new VaultValidationError(
              "Tags de Stack & Dependências são padrão do sistema e não podem ser excluídas."
            );
          }
          const targetKey = tagKey(nameRaw);
          current.tags = current.tags.filter((t) => tagKey(t) !== targetKey);
          if (deleteLinked) {
            for (const comp of listComponents()) {
              if (comp.metaWarning) continue;
              if (comp.meta.tags.some((t) => tagKey(t) === targetKey)) {
                deleteComponent(comp.meta.slug);
              }
            }
          } else {
            updateValidComponentMetas((meta) => {
              const tags = Array.isArray(meta.tags) ? meta.tags : [];
              if (!tags.some((t) => tagKey(t) === targetKey)) return false;
              meta.tags = tags.filter((t) => tagKey(t) !== targetKey);
              meta.category = meta.tags[0] || "Geral";
              return true;
            });
          }
          writeTaxonomiesFile(current);
          const settings = getSettings();
          if (settings.defaultTag && tagKey(settings.defaultTag) === targetKey) {
            updateSettings({ defaultTag: null });
          }
          logger.info("VAULT:taxonomies", `Tag removida: ${nameRaw}`);
          return getTaxonomies();
        }

        const targetPath = validateProjectSegmentInput(nameRaw, true);
        const isSubfolder = targetPath.includes("/");
        const matchesTarget = (p: string) =>
          isSubfolder ? p === targetPath : p === targetPath || p.startsWith(`${targetPath}/`);

        current.projects = current.projects.filter((p) => !matchesTarget(p));
        if (deleteLinked) {
          for (const comp of listComponents()) {
            if (comp.metaWarning) continue;
            if (comp.meta.collections.some((c) => matchesTarget(normalizeProjectPath(c)))) {
              deleteComponent(comp.meta.slug);
            }
          }
        } else {
          updateValidComponentMetas((meta) => {
            if (!Array.isArray(meta.collections)) return false;
            const next = meta.collections.filter(
              (c) => !matchesTarget(normalizeProjectPath(c))
            );
            if (next.length === meta.collections.length) return false;
            meta.collections = next;
            return true;
          });
        }
        writeTaxonomiesFile(current);
        logger.info("VAULT:taxonomies", `Projeto removido: ${targetPath}`);
        return getTaxonomies();
      }
    }

    const nextStore: TaxonomyStore = {
      tags:
        input.tags !== undefined
          ? normalizeStringList(input.tags).filter(
              (t) => !isReservedStackAlias(t, knownDeps)
            )
          : current.tags,
      projects:
        input.projects !== undefined
          ? ensureParentProjects([...input.projects, ...current.projects])
          : current.projects,
      seededDefaultTags: input.seededDefaultTags ?? true,
    };
    writeTaxonomiesFile(nextStore);
    logger.info("VAULT:taxonomies", "Arquivo _taxonomies.json atualizado");
    return getTaxonomies();
  }

  function bulkUpdateComponents(input: BulkUpdateInput): {
    updatedCount: number;
    taxonomies: TaxonomyStore;
    items: SearchResultItem[];
  } {
    const slugSet = new Set(
      (input.slugs ?? []).map((s) => path.basename(s).trim()).filter(Boolean)
    );
    if (slugSet.size === 0) {
      throw new VaultValidationError("Selecione pelo menos um componente.");
    }

    const knownDeps = getKnownDependencyKeys();
    const addProjects = (input.addProjects ?? [])
      .map((p) => validateProjectSegmentInput(p, true))
      .filter(Boolean);
    const removeProjects = new Set(
      (input.removeProjects ?? []).map((p) => normalizeProjectPath(p)).filter(Boolean)
    );
    const addTags = (input.addTags ?? [])
      .map((t) => t.trim())
      .filter((t) => t && !isReservedStackAlias(t, knownDeps));
    const removeTagKeys = new Set(
      (input.removeTags ?? []).map(tagKey).filter(Boolean)
    );

    const currentTax = getTaxonomies();
    const canonicalTagMap = new Map<string, string>();
    for (const t of currentTax.tags) {
      canonicalTagMap.set(tagKey(t), t);
    }
    for (const t of addTags) {
      if (!canonicalTagMap.has(tagKey(t))) {
        canonicalTagMap.set(tagKey(t), t);
      }
    }

    let updatedCount = 0;
    const nowIso = new Date().toISOString();

    for (const slug of slugSet) {
      const metaPath = path.join(libraryDir, slug, "meta.json");
      if (!fs.existsSync(metaPath)) continue;
      let parsed: ComponentMeta;
      try {
        parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as ComponentMeta;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      } catch {
        continue;
      }

      const existingCols = normalizeProjectList(
        Array.isArray(parsed.collections) ? parsed.collections : []
      );
      const nextColSet = new Set<string>(existingCols);
      for (const rem of removeProjects) {
        if (!rem.includes("/")) {
          for (const c of Array.from(nextColSet)) {
            if (c === rem || c.startsWith(`${rem}/`)) {
              nextColSet.delete(c);
            }
          }
        } else {
          nextColSet.delete(rem);
        }
      }
      for (const addP of addProjects) {
        nextColSet.add(addP);
      }
      const nextCollections = Array.from(nextColSet);

      const existingTags = Array.isArray(parsed.tags) ? parsed.tags : [];
      const nextTagMap = new Map<string, string>();
      for (const t of existingTags) {
        const trimmed = t.trim();
        if (!trimmed) continue;
        const k = tagKey(trimmed);
        if (removeTagKeys.has(k) || isReservedStackAlias(trimmed, knownDeps)) continue;
        nextTagMap.set(k, canonicalTagMap.get(k) ?? trimmed);
      }
      for (const t of addTags) {
        const k = tagKey(t);
        if (!removeTagKeys.has(k)) {
          nextTagMap.set(k, canonicalTagMap.get(k) ?? t);
        }
      }
      const nextTags = Array.from(nextTagMap.values());
      const nextCategory = nextTags[0] || "Geral";

      const changed =
        JSON.stringify(nextCollections) !== JSON.stringify(existingCols) ||
        JSON.stringify(nextTags) !== JSON.stringify(existingTags) ||
        nextCategory !== parsed.category;

      if (changed) {
        parsed.collections = nextCollections;
        parsed.tags = nextTags;
        parsed.category = nextCategory;
        parsed.updatedAt = nowIso;
        fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        updatedCount += 1;
      }
    }

    if (addProjects.length > 0 || addTags.length > 0) {
      writeTaxonomiesFile({
        tags: [...currentTax.tags, ...addTags],
        projects: [...currentTax.projects, ...addProjects],
        seededDefaultTags: true,
      });
    }

    logger.info("VAULT:bulk", `Atualização em lote aplicada a ${updatedCount} componente(s)`);
    return {
      updatedCount,
      taxonomies: getTaxonomies(),
      items: searchComponents(""),
    };
  }

  function scheduleTrashAutoPurge(trashId: string, delayMs = 15_000): void {
    const existing = purgeTimers.get(trashId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      purgeTimers.delete(trashId);
      const itemDir = path.join(trashRootDir, trashId);
      if (fs.existsSync(itemDir)) {
        fs.rmSync(itemDir, { recursive: true, force: true });
        logger.info("VAULT:trash", `Item expirado expurgado definitivamente: ${trashId}`);
      }
    }, delayMs);
    timer.unref();
    purgeTimers.set(trashId, timer);
  }

  function stageDelete(input: StageDeleteInput): StageDeleteResult {
    const trashId = `trash-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const itemTrashDir = path.join(trashRootDir, trashId);
    const trashComponentsDir = path.join(itemTrashDir, "components");
    fs.mkdirSync(trashComponentsDir, { recursive: true });

    const previousTaxonomies = getTaxonomies();
    const previousSettings = getSettings();
    const knownDeps = getKnownDependencyKeys();
    const movedSlugs: string[] = [];
    const modifiedMetas: Array<{ slug: string; previousMetaRaw: string }> = [];

    let label = "";

    const moveCompToTrash = (slug: string) => {
      const src = path.join(libraryDir, slug);
      if (!fs.existsSync(src)) return;
      moveDirectory(src, path.join(trashComponentsDir, slug));
      movedSlugs.push(slug);
    };

    if (input.kind === "components") {
      const uniqueSlugs = Array.from(
        new Set(input.slugs.map((s) => path.basename(s).trim()).filter(Boolean))
      ).filter((slug) => fs.existsSync(path.join(libraryDir, slug)));

      if (uniqueSlugs.length === 0) {
        fs.rmSync(itemTrashDir, { recursive: true, force: true });
        throw new VaultValidationError("Nenhum componente encontrado para exclusão.");
      }

      if (uniqueSlugs.length === 1) {
        const rec = readComponentFolder(uniqueSlugs[0]);
        label = rec?.meta.name ?? uniqueSlugs[0];
      } else {
        label = `${uniqueSlugs.length} componentes`;
      }

      for (const slug of uniqueSlugs) {
        moveCompToTrash(slug);
      }
    } else if (input.kind === "project") {
      const target = validateProjectSegmentInput(input.name, false);
      label = target;
      const matches = (c: string) => c === target || c.startsWith(`${target}/`);

      for (const slug of listComponentDirs()) {
        const metaPath = path.join(libraryDir, slug, "meta.json");
        if (!fs.existsSync(metaPath)) continue;
        let parsed: ComponentMeta;
        let rawMeta: string;
        try {
          rawMeta = fs.readFileSync(metaPath, "utf-8");
          parsed = JSON.parse(rawMeta) as ComponentMeta;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        } catch {
          continue;
        }
        const cols = Array.isArray(parsed.collections) ? parsed.collections : [];
        const isLinked = cols.some((c) => matches(normalizeProjectPath(c)));
        if (!isLinked) continue;

        if (input.deleteLinkedComponents) {
          moveCompToTrash(slug);
        } else {
          modifiedMetas.push({ slug, previousMetaRaw: rawMeta });
          parsed.collections = cols.filter((c) => !matches(normalizeProjectPath(c)));
          parsed.updatedAt = new Date().toISOString();
          fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        }
      }

      writeTaxonomiesFile({
        ...previousTaxonomies,
        projects: previousTaxonomies.projects.filter((p) => !matches(p)),
      });
    } else if (input.kind === "subfolder") {
      const target = validateProjectSegmentInput(input.name, true);
      if (!target.includes("/")) {
        fs.rmSync(itemTrashDir, { recursive: true, force: true });
        throw new VaultValidationError("Informe o caminho da subpasta no formato Projeto/Subpasta.");
      }
      label = target;

      for (const slug of listComponentDirs()) {
        const metaPath = path.join(libraryDir, slug, "meta.json");
        if (!fs.existsSync(metaPath)) continue;
        let parsed: ComponentMeta;
        let rawMeta: string;
        try {
          rawMeta = fs.readFileSync(metaPath, "utf-8");
          parsed = JSON.parse(rawMeta) as ComponentMeta;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        } catch {
          continue;
        }
        const cols = Array.isArray(parsed.collections) ? parsed.collections : [];
        const isLinked = cols.some((c) => normalizeProjectPath(c) === target);
        if (!isLinked) continue;

        if (input.deleteLinkedComponents) {
          moveCompToTrash(slug);
        } else {
          modifiedMetas.push({ slug, previousMetaRaw: rawMeta });
          parsed.collections = cols.filter((c) => normalizeProjectPath(c) !== target);
          parsed.updatedAt = new Date().toISOString();
          fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        }
      }

      writeTaxonomiesFile({
        ...previousTaxonomies,
        projects: previousTaxonomies.projects.filter((p) => p !== target),
      });
    } else if (input.kind === "tag") {
      const targetName = input.name.trim();
      if (!targetName) {
        fs.rmSync(itemTrashDir, { recursive: true, force: true });
        throw new VaultValidationError("Informe o nome da tag a excluir.");
      }
      if (isReservedStackAlias(targetName, knownDeps)) {
        fs.rmSync(itemTrashDir, { recursive: true, force: true });
        throw new VaultValidationError(
          "Tags de Stack & Dependências são padrão do sistema e não podem ser excluídas."
        );
      }
      label = targetName;
      const targetKey = tagKey(targetName);

      for (const slug of listComponentDirs()) {
        const metaPath = path.join(libraryDir, slug, "meta.json");
        if (!fs.existsSync(metaPath)) continue;
        let parsed: ComponentMeta;
        let rawMeta: string;
        try {
          rawMeta = fs.readFileSync(metaPath, "utf-8");
          parsed = JSON.parse(rawMeta) as ComponentMeta;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        } catch {
          continue;
        }
        const tags = Array.isArray(parsed.tags) ? parsed.tags : [];
        const hasInTags = tags.some((t) => tagKey(t) === targetKey);
        const hasInCat =
          typeof parsed.category === "string" &&
          tagKey(parsed.category) === targetKey;
        if (!hasInTags && !hasInCat) continue;

        if (input.deleteLinkedComponents) {
          moveCompToTrash(slug);
        } else {
          modifiedMetas.push({ slug, previousMetaRaw: rawMeta });
          parsed.tags = tags.filter((t) => tagKey(t) !== targetKey);
          parsed.category = parsed.tags[0] || "Geral";
          parsed.updatedAt = new Date().toISOString();
          fs.writeFileSync(metaPath, JSON.stringify(parsed, null, 2) + "\n", "utf-8");
        }
      }

      writeTaxonomiesFile({
        ...previousTaxonomies,
        tags: previousTaxonomies.tags.filter((t) => tagKey(t) !== targetKey),
      });

      if (previousSettings.defaultTag && tagKey(previousSettings.defaultTag) === targetKey) {
        updateSettings({ defaultTag: null });
      }
    }

    const now = Date.now();
    const manifest: TrashManifest = {
      trashId,
      kind: input.kind,
      label,
      deletedComponentsCount: movedSlugs.length,
      unlinkedComponentsCount: modifiedMetas.length,
      expiresAt: now + 10_000,
      serverPurgeAt: now + 15_000,
      previousTaxonomies,
      previousSettings,
      movedSlugs,
      modifiedMetas,
    };

    fs.writeFileSync(
      path.join(itemTrashDir, "manifest.json"),
      JSON.stringify(manifest, null, 2) + "\n",
      "utf-8"
    );
    scheduleTrashAutoPurge(trashId, 15_000);
    logger.info(
      "VAULT:trash",
      `Exclusão movida para lixeira (${input.kind}): ${label} [${trashId}]`
    );

    return {
      trash: {
        trashId: manifest.trashId,
        kind: manifest.kind,
        label: manifest.label,
        deletedComponentsCount: manifest.deletedComponentsCount,
        unlinkedComponentsCount: manifest.unlinkedComponentsCount,
        expiresAt: manifest.expiresAt,
      },
      taxonomies: getTaxonomies(),
      settings: getSettings(),
      items: searchComponents(""),
    };
  }

  function restoreTrash(trashId: string): RestoreTrashResult | null {
    const safeId = path.basename(trashId);
    const itemTrashDir = path.join(trashRootDir, safeId);
    const manifestPath = path.join(itemTrashDir, "manifest.json");
    if (!fs.existsSync(manifestPath)) {
      return null;
    }

    const existingTimer = purgeTimers.get(safeId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      purgeTimers.delete(safeId);
    }

    const manifest = JSON.parse(
      fs.readFileSync(manifestPath, "utf-8")
    ) as TrashManifest;

    for (const slug of manifest.movedSlugs) {
      const src = path.join(itemTrashDir, "components", slug);
      const dest = path.join(libraryDir, slug);
      if (fs.existsSync(src) && !fs.existsSync(dest)) {
        moveDirectory(src, dest);
      }
    }

    for (const entry of manifest.modifiedMetas) {
      const metaPath = path.join(libraryDir, entry.slug, "meta.json");
      if (fs.existsSync(path.join(libraryDir, entry.slug))) {
        fs.writeFileSync(metaPath, entry.previousMetaRaw, "utf-8");
      }
    }

    writeTaxonomiesFile(manifest.previousTaxonomies);
    fs.writeFileSync(
      settingsPath,
      JSON.stringify(manifest.previousSettings, null, 2) + "\n",
      "utf-8"
    );
    fs.rmSync(itemTrashDir, { recursive: true, force: true });
    logger.info("VAULT:trash", `Exclusão desfeita (${manifest.kind}): ${manifest.label}`);

    return {
      restored: true,
      taxonomies: getTaxonomies(),
      settings: getSettings(),
      items: searchComponents(""),
    };
  }

  function purgeTrash(trashId: string): boolean {
    const safeId = path.basename(trashId);
    const existingTimer = purgeTimers.get(safeId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      purgeTimers.delete(safeId);
    }
    const itemTrashDir = path.join(trashRootDir, safeId);
    if (!fs.existsSync(itemTrashDir)) return false;
    fs.rmSync(itemTrashDir, { recursive: true, force: true });
    logger.info("VAULT:trash", `Item expurgado definitivamente: ${safeId}`);
    return true;
  }

  function buildComponentZipEntries(targetSlugs: string[]): {
    entries: Record<string, Buffer | string>;
    includedSlugs: string[];
  } {
    const entries: Record<string, Buffer | string> = {};
    const includedSlugs: string[] = [];

    for (const rawSlug of targetSlugs) {
      const slug = path.basename(rawSlug).trim();
      const compDir = path.join(libraryDir, slug);
      if (!fs.existsSync(compDir) || !fs.statSync(compDir).isDirectory()) continue;

      let hasFiles = false;
      for (const fileEntry of fs.readdirSync(compDir, { withFileTypes: true })) {
        if (!fileEntry.isFile()) continue;
        const lower = fileEntry.name.toLowerCase();
        const ext = path.extname(lower);
        if (CODE_EXTENSIONS.has(ext) || RESERVED_FILE_NAMES.has(lower)) {
          entries[`components/${slug}/${fileEntry.name}`] = fs.readFileSync(
            path.join(compDir, fileEntry.name)
          );
          hasFiles = true;
        }
      }
      if (hasFiles) {
        includedSlugs.push(slug);
      }
    }

    return { entries, includedSlugs };
  }

  function createBackupZip(): Buffer {
    const slugs = listComponentDirs();
    const { entries, includedSlugs } = buildComponentZipEntries(slugs);
    const taxonomies = getTaxonomies();
    const settings = getSettings();

    entries["_taxonomies.json"] = JSON.stringify(taxonomies, null, 2) + "\n";
    entries["_settings.json"] = JSON.stringify(settings, null, 2) + "\n";
    entries["vault-package.json"] =
      JSON.stringify(
        {
          format: "react-component-vault",
          version: 1,
          kind: "backup",
          exportedAt: new Date().toISOString(),
          slugs: includedSlugs,
        },
        null,
        2
      ) + "\n";

    logger.info("VAULT:backup", `Backup ZIP criado com ${includedSlugs.length} componente(s)`);
    return createZipArchive(entries);
  }

  function createExportZip(slugs: string[]): Buffer {
    const unique = Array.from(
      new Set(slugs.map((s) => path.basename(s).trim()).filter(Boolean))
    );
    if (unique.length === 0) {
      throw new VaultValidationError("Selecione pelo menos um componente para exportar.");
    }

    const { entries, includedSlugs } = buildComponentZipEntries(unique);
    if (includedSlugs.length === 0) {
      throw new VaultValidationError("Nenhum componente válido encontrado para exportar.");
    }

    const tagSet = new Map<string, string>();
    const projectSet = new Set<string>();
    const knownDeps = getKnownDependencyKeys();

    for (const slug of includedSlugs) {
      const rec = readComponentFolder(slug);
      if (!rec) continue;
      for (const t of rec.meta.tags) {
        if (!isReservedStackAlias(t, knownDeps)) {
          tagSet.set(tagKey(t), t);
        }
      }
      for (const p of rec.meta.collections) {
        const norm = normalizeProjectPath(p);
        if (norm) {
          projectSet.add(getProjectRoot(norm));
          projectSet.add(norm);
        }
      }
    }

    const exportTax: TaxonomyStore = {
      tags: Array.from(tagSet.values()).sort((a, b) =>
        a.localeCompare(b, "pt-BR", { sensitivity: "base" })
      ),
      projects: Array.from(projectSet).sort((a, b) =>
        a.localeCompare(b, "pt-BR", { sensitivity: "base" })
      ),
      seededDefaultTags: true,
    };

    entries["_taxonomies.json"] = JSON.stringify(exportTax, null, 2) + "\n";
    entries["vault-package.json"] =
      JSON.stringify(
        {
          format: "react-component-vault",
          version: 1,
          kind: "export",
          exportedAt: new Date().toISOString(),
          slugs: includedSlugs,
        },
        null,
        2
      ) + "\n";

    logger.info("VAULT:export", `Pacote ZIP exportado com ${includedSlugs.length} componente(s)`);
    return createZipArchive(entries);
  }

  function importZip(
    zipBuffer: Buffer,
    conflictMode: "rename" | "overwrite" = "rename"
  ): ImportZipResult {
    const archiveEntries = extractZipArchive(zipBuffer);
    const currentTax = getTaxonomies();
    const knownDeps = getKnownDependencyKeys();

    const mergedTagMap = new Map<string, string>();
    for (const t of currentTax.tags) {
      mergedTagMap.set(tagKey(t), t);
    }
    const mergedProjectSet = new Set<string>(currentTax.projects);

    if (archiveEntries["_taxonomies.json"]) {
      try {
        const pkgTax = JSON.parse(
          archiveEntries["_taxonomies.json"].toString("utf-8")
        ) as Partial<TaxonomyStore> & { categories?: string[]; collections?: string[] };
        for (const t of [...(pkgTax.tags ?? []), ...(pkgTax.categories ?? [])]) {
          const trimmed = String(t).trim();
          if (trimmed && trimmed !== "Geral" && !isReservedStackAlias(trimmed, knownDeps)) {
            if (!mergedTagMap.has(tagKey(trimmed))) {
              mergedTagMap.set(tagKey(trimmed), trimmed);
            }
          }
        }
        for (const p of [...(pkgTax.projects ?? []), ...(pkgTax.collections ?? [])]) {
          const norm = normalizeProjectPath(String(p));
          if (norm) {
            mergedProjectSet.add(getProjectRoot(norm));
            mergedProjectSet.add(norm);
          }
        }
      } catch {
        // Ignore invalid _taxonomies.json in zip
      }
    }

    const grouped = new Map<string, Record<string, Buffer>>();
    for (const [rawEntryPath, buf] of Object.entries(archiveEntries)) {
      const normalized = rawEntryPath.replace(/\\/g, "/").replace(/^\/+/, "");
      const parts = normalized.split("/").filter(Boolean);
      if (parts.length < 2) continue;

      let rawSlug: string;
      let fileName: string;
      if (parts[0] === "components" && parts.length >= 3) {
        rawSlug = parts[1];
        fileName = path.basename(parts[parts.length - 1]);
      } else if (!parts[0].startsWith("_") && !parts[0].startsWith(".")) {
        rawSlug = parts[0];
        fileName = path.basename(parts[parts.length - 1]);
      } else {
        continue;
      }

      if (!rawSlug || rawSlug.startsWith("_") || rawSlug.startsWith(".")) continue;
      const lowerFile = fileName.toLowerCase();
      const ext = path.extname(lowerFile);
      if (!CODE_EXTENSIONS.has(ext) && !RESERVED_FILE_NAMES.has(lowerFile)) {
        continue;
      }

      if (!grouped.has(rawSlug)) grouped.set(rawSlug, {});
      grouped.get(rawSlug)![fileName] = buf;
    }

    const importedSlugs: string[] = [];
    const nowIso = new Date().toISOString();

    for (const [rawSlug, filesMap] of grouped.entries()) {
      const hasCode = Object.keys(filesMap).some((fn) =>
        CODE_EXTENSIONS.has(path.extname(fn).toLowerCase())
      );
      if (!hasCode) continue;

      const baseSlug = slugify(rawSlug);
      const existingDir = path.join(libraryDir, baseSlug);
      let targetSlug = baseSlug;

      if (fs.existsSync(existingDir)) {
        if (conflictMode === "overwrite") {
          fs.rmSync(existingDir, { recursive: true, force: true });
          targetSlug = baseSlug;
        } else {
          targetSlug = resolveUniqueSlug(baseSlug);
        }
      }

      const targetDir = path.join(libraryDir, targetSlug);
      fs.mkdirSync(targetDir, { recursive: true });

      for (const [fileName, buf] of Object.entries(filesMap)) {
        if (fileName.toLowerCase() === "meta.json") continue;
        fs.writeFileSync(path.join(targetDir, fileName), buf);
      }

      if (filesMap["meta.json"]) {
        try {
          const parsed = JSON.parse(
            filesMap["meta.json"].toString("utf-8")
          ) as Partial<ComponentMeta>;
          const rawImportedTags = Array.isArray(parsed.tags) ? [...parsed.tags] : [];
          if (
            typeof parsed.category === "string" &&
            parsed.category.trim() &&
            parsed.category.trim() !== "Geral"
          ) {
            rawImportedTags.push(parsed.category.trim());
          }
          const cleanedTags: string[] = [];
          const seenT = new Set<string>();
          for (const t of rawImportedTags) {
            const trimmed = String(t).trim();
            if (!trimmed || isReservedStackAlias(trimmed, knownDeps)) continue;
            const k = tagKey(trimmed);
            if (seenT.has(k)) continue;
            seenT.add(k);
            const canonical = mergedTagMap.get(k) ?? trimmed;
            mergedTagMap.set(k, canonical);
            cleanedTags.push(canonical);
          }

          const cleanedCollections = normalizeProjectList(
            Array.isArray(parsed.collections) ? parsed.collections : []
          );
          for (const col of cleanedCollections) {
            mergedProjectSet.add(getProjectRoot(col));
            mergedProjectSet.add(col);
          }

          const updatedMeta = {
            ...parsed,
            slug: targetSlug,
            tags: cleanedTags,
            category: cleanedTags[0] || "Geral",
            collections: cleanedCollections,
            updatedAt: nowIso,
          };
          fs.writeFileSync(
            path.join(targetDir, "meta.json"),
            JSON.stringify(updatedMeta, null, 2) + "\n",
            "utf-8"
          );
        } catch {
          // If meta.json in zip is invalid, write raw and let readComponentFolder handle warning
          fs.writeFileSync(path.join(targetDir, "meta.json"), filesMap["meta.json"]);
        }
      } else {
        readComponentFolder(targetSlug);
      }

      importedSlugs.push(targetSlug);
    }

    if (importedSlugs.length === 0) {
      throw new VaultValidationError(
        "Nenhum componente válido encontrado no arquivo ZIP."
      );
    }

    writeTaxonomiesFile({
      tags: Array.from(mergedTagMap.values()),
      projects: Array.from(mergedProjectSet),
      seededDefaultTags: true,
    });

    logger.info("VAULT:import", `Importados ${importedSlugs.length} componente(s) de arquivo ZIP`);

    return {
      importedSlugs,
      taxonomies: getTaxonomies(),
      items: searchComponents(""),
    };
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
    bulkUpdateComponents,
    stageDelete,
    restoreTrash,
    purgeTrash,
    getSettings,
    updateSettings,
    createBackupZip,
    createExportZip,
    importZip,
  };
}
