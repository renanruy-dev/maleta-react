import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Code2,
  Copy,
  FolderKanban,
  FolderMinus,
  FolderPlus,
  Laptop,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Star,
  Tablet,
  Trash2,
  X,
} from "lucide-react";
import type {
  CatalogSortBy,
  ComponentRecord,
  PreviewBackground,
  SearchResultItem,
  TaxonomyStore,
  TrashSummary,
  VaultSettings,
} from "./shared/types";
import {
  computeCatalogFacets,
  filterAndSortCatalog,
} from "./lib/catalog-filters";
import { buildInstallCommand, convertTsxToJsx } from "./lib/code-tools";
import { saveZipWithPicker } from "./lib/save-zip";
import {
  getEffectiveComponentTags,
  normalizeProjectPath,
  tagKey,
} from "./lib/tags";
import {
  AUTO_CAPTURE_DONE_MSG,
  AUTODEMO_READY_MSG,
  CAPTURE_REQUEST_MSG,
  CAPTURE_RESULT_MSG,
  THUMBNAIL_LAYOUT_VERSION,
  type AutoCaptureDoneMessage,
  type AutoDemoReadyMessage,
  type CaptureResultMessage,
} from "./lib/thumbnail";
import {
  BulkAssignModal,
  type BulkAssignModalState,
} from "./ui/BulkAssignModal";
import { CodeViewer, formatAllFilesForCopy } from "./ui/CodeViewer";
import { ComponentEditorModal } from "./ui/ComponentEditorModal";
import {
  DeleteConfirmModal,
  type DeleteConfirmTarget,
} from "./ui/DeleteConfirmModal";
import { FilterBar } from "./ui/FilterBar";
import { PropsAndDemoTab } from "./ui/PropsAndDemoTab";
import { ScaledIframePreview } from "./ui/ScaledIframePreview";
import { SettingsModal } from "./ui/SettingsModal";
import { Sidebar } from "./ui/Sidebar";
import { TagsModal } from "./ui/TagsModal";
import { UndoToastStack } from "./ui/UndoToastStack";

type ViewportSize = "desktop" | "tablet" | "mobile";
type CodeFormat = "tsx" | "jsx";
type ModalTab = "code" | "prompt" | "props";
type BootPhase = "loading" | "fading" | "done";

const INITIAL_SETTINGS: VaultSettings = {
  theme: (() => {
    const saved = localStorage.getItem("vault-theme");
    if (saved === "light" || saved === "system" || saved === "dark") return saved;
    return "dark";
  })(),
  defaultSortBy: "recent",
  defaultTag: null,
  defaultPreviewBg: "dark",
  optimizedMode: false,
};

function normalizeClientTaxonomies(raw: unknown): TaxonomyStore {
  const obj = (raw && typeof raw === "object" ? raw : {}) as {
    tags?: unknown;
    projects?: unknown;
    categories?: unknown;
    collections?: unknown;
    seededDefaultTags?: unknown;
  };
  const rawTags = Array.isArray(obj.tags)
    ? obj.tags
    : Array.isArray(obj.categories)
      ? obj.categories
      : [];
  const rawProjects = Array.isArray(obj.projects)
    ? obj.projects
    : Array.isArray(obj.collections)
      ? obj.collections
      : [];
  return {
    tags: rawTags.map((t) => String(t)),
    projects: rawProjects.map((p) => String(p)),
    seededDefaultTags: typeof obj.seededDefaultTags === "boolean" ? obj.seededDefaultTags : true,
  };
}

export function App() {
  const [bootPhase, setBootPhase] = useState<BootPhase>("loading");
  const bootInitializedRef = useRef(false);

  const [settings, setSettings] = useState<VaultSettings>(INITIAL_SETTINGS);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchResultItem[]>([]);
  const [taxonomies, setTaxonomies] = useState<TaxonomyStore>({
    tags: [],
    projects: [],
    seededDefaultTags: true,
  });

  const [selectedProjectPath, setSelectedProjectPath] = useState<string | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<CatalogSortBy>("recent");
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(new Set());

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const [readyAutoDemo, setReadyAutoDemo] = useState<{
    slug: string;
    fitScale: number;
  } | null>(null);
  const hoveredSlugRef = useRef<string | null>(null);
  hoveredSlugRef.current = hoveredSlug;
  const hoverTimerRef = useRef<number | null>(null);

  const [activeComponent, setActiveComponent] = useState<ComponentRecord | null>(null);
  const [viewport, setViewport] = useState<ViewportSize>("desktop");
  const [previewBg, setPreviewBg] = useState<PreviewBackground>("dark");
  const [iframeKey, setIframeKey] = useState(0);
  const [modalTab, setModalTab] = useState<ModalTab>("code");
  const [selectedFile, setSelectedFile] = useState<string>("Component.tsx");
  const [codeFormat, setCodeFormat] = useState<CodeFormat>("tsx");
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);

  const [showTagsModal, setShowTagsModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [bulkAssignState, setBulkAssignState] = useState<BulkAssignModalState | null>(
    null
  );
  const [errorLogs, setErrorLogs] = useState<string[]>([]);
  const [serverStopped, setServerStopped] = useState(false);

  const [editorState, setEditorState] = useState<{
    mode: "create" | "edit";
    component?: ComponentRecord;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmTarget | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [undoItems, setUndoItems] = useState<TrashSummary[]>([]);

  const modalIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [captureQueue, setCaptureQueue] = useState<
    Array<{ slug: string; bg: PreviewBackground; nonce: number }>
  >([]);
  const attemptedAutoThumbRef = useRef<Set<string>>(new Set());
  const pendingManualCaptureIdRef = useRef<string | null>(null);
  const [captureStatus, setCaptureStatus] = useState<"idle" | "capturing" | "saved">("idle");

  const enqueueThumbnailCapture = useCallback(
    (slug: string, bg: PreviewBackground) => {
      attemptedAutoThumbRef.current.add(slug);
      setCaptureQueue((prev) => {
        if (prev.some((job) => job.slug === slug)) return prev;
        return [...prev, { slug, bg, nonce: Date.now() }];
      });
    },
    []
  );

  // Sync theme class on <html>
  useEffect(() => {
    localStorage.setItem("vault-theme", settings.theme);
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const applyTheme = () => {
      const isDark =
        settings.theme === "dark" ||
        (settings.theme === "system" && media.matches);
      document.documentElement.classList.toggle("dark", isDark);
    };

    applyTheme();
    if (settings.theme === "system") {
      media.addEventListener("change", applyTheme);
      return () => media.removeEventListener("change", applyTheme);
    }
  }, [settings.theme]);

  const fetchCatalog = useCallback(
    async (searchQuery: string) => {
      const res = await fetch(`/api/components?q=${encodeURIComponent(searchQuery)}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        items: SearchResultItem[];
        taxonomies: TaxonomyStore;
        settings?: VaultSettings;
      };
      setItems(Array.isArray(data.items) ? data.items : []);
      setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
      if (data.settings) {
        setSettings(data.settings);
        if (!bootInitializedRef.current) {
          bootInitializedRef.current = true;
          setSortBy(data.settings.defaultSortBy);
          if (data.settings.defaultTag) {
            setSelectedTags([data.settings.defaultTag]);
          }
        }
      }

      setActiveComponent((prev) => {
        if (!prev) return null;
        const updated = data.items.find(
          (item) => item.component.meta.slug === prev.meta.slug
        );
        return updated ? updated.component : null;
      });

      for (const { component } of data.items) {
        const needsBgRecapture =
          component.hasThumbnail &&
          (component.meta.capturedPreviewBg
            ? component.meta.capturedPreviewBg !== component.meta.defaultPreviewBg
            : component.meta.defaultPreviewBg !== "dark");
        const needsVersionRecapture =
          component.hasThumbnail &&
          (component.meta.thumbnailVersion ?? 1) < THUMBNAIL_LAYOUT_VERSION;
        if (
          (!component.hasThumbnail || needsBgRecapture || needsVersionRecapture) &&
          !attemptedAutoThumbRef.current.has(component.meta.slug)
        ) {
          enqueueThumbnailCapture(component.meta.slug, component.meta.defaultPreviewBg);
        }
      }
    },
    [enqueueThumbnailCapture]
  );

  // Initial load + 1.5s splash fade-out
  useEffect(() => {
    let active = true;
    let fadeTimer: number | null = null;

    void fetchCatalog("").finally(() => {
      if (!active) return;
      setBootPhase("fading");
      fadeTimer = window.setTimeout(() => {
        if (active) setBootPhase("done");
      }, 1500);
    });

    return () => {
      active = false;
      if (fadeTimer) window.clearTimeout(fadeTimer);
    };
  }, [fetchCatalog]);

  useEffect(() => {
    if (!bootInitializedRef.current && query === "") return;
    void fetchCatalog(query);
  }, [query, fetchCatalog]);

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = () => {
      void fetchCatalog(query);
    };
    return () => source.close();
  }, [query, fetchCatalog]);

  // Listen for automatic and manual thumbnail capture results from same-origin sandbox iframes
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | AutoCaptureDoneMessage
        | AutoDemoReadyMessage
        | CaptureResultMessage
        | null;
      if (!data || typeof data !== "object") return;

      if (data.type === AUTODEMO_READY_MSG) {
        if (data.slug === hoveredSlugRef.current) {
          const nextScale =
            typeof data.fitScale === "number" &&
            Number.isFinite(data.fitScale) &&
            data.fitScale > 0
              ? data.fitScale
              : 1;
          setReadyAutoDemo({ slug: data.slug, fitScale: nextScale });
        }
        return;
      }

      if (data.type === AUTO_CAPTURE_DONE_MSG) {
        setCaptureQueue((prev) =>
          prev.filter((job, idx) => !(idx === 0 && job.slug === data.slug))
        );
        if (data.ok) {
          setItems((prev) =>
            prev.map((item) =>
              item.component.meta.slug === data.slug
                ? {
                    ...item,
                    component: {
                      ...item.component,
                      hasThumbnail: true,
                      meta: {
                        ...item.component.meta,
                        thumbnailUpdatedAt:
                          data.thumbnailUpdatedAt ??
                          data.updatedAt ??
                          item.component.meta.thumbnailUpdatedAt,
                        thumbnailVersion:
                          data.thumbnailVersion ?? item.component.meta.thumbnailVersion,
                        capturedPreviewBg:
                          data.capturedPreviewBg ?? item.component.meta.capturedPreviewBg,
                      },
                    },
                  }
                : item
            )
          );
          void fetchCatalog(query);
        }
        return;
      }

      if (
        data.type === CAPTURE_RESULT_MSG &&
        pendingManualCaptureIdRef.current === data.requestId
      ) {
        pendingManualCaptureIdRef.current = null;
        if (data.ok) {
          const nextThumbAt = data.thumbnailUpdatedAt ?? data.updatedAt;
          setItems((prev) =>
            prev.map((item) =>
              item.component.meta.slug === data.slug
                ? {
                    ...item,
                    component: {
                      ...item.component,
                      hasThumbnail: true,
                      meta: {
                        ...item.component.meta,
                        thumbnailUpdatedAt:
                          nextThumbAt ?? item.component.meta.thumbnailUpdatedAt,
                        capturedPreviewBg:
                          data.capturedPreviewBg ?? item.component.meta.capturedPreviewBg,
                      },
                    },
                  }
                : item
            )
          );
          setActiveComponent((prev) =>
            prev && prev.meta.slug === data.slug
              ? {
                  ...prev,
                  hasThumbnail: true,
                  meta: {
                    ...prev.meta,
                    thumbnailUpdatedAt: nextThumbAt ?? prev.meta.thumbnailUpdatedAt,
                    capturedPreviewBg:
                      data.capturedPreviewBg ?? prev.meta.capturedPreviewBg,
                  },
                }
              : prev
          );
          setCaptureStatus("saved");
          window.setTimeout(() => setCaptureStatus("idle"), 2000);
          void fetchCatalog(query);
        } else {
          setCaptureStatus("idle");
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [fetchCatalog, query]);

  const activeCaptureJob = captureQueue[0] ?? null;
  useEffect(() => {
    if (!activeCaptureJob) return;
    const timer = window.setTimeout(() => {
      setCaptureQueue((prev) =>
        prev.filter((job) => job.nonce !== activeCaptureJob.nonce)
      );
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [activeCaptureJob]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "Escape") {
        if (deleteTarget) {
          setDeleteTarget(null);
          return;
        }
        if (bulkAssignState) {
          setBulkAssignState(null);
          return;
        }
        if (showTagsModal) {
          setShowTagsModal(false);
          return;
        }
        if (showSettingsModal) {
          setShowSettingsModal(false);
          return;
        }
        if (editorState) {
          setEditorState(null);
          return;
        }
        if (selectionMode) {
          setSelectionMode(false);
          setSelectedSlugs(new Set());
          return;
        }
        setActiveComponent(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    deleteTarget,
    bulkAssignState,
    showTagsModal,
    showSettingsModal,
    editorState,
    selectionMode,
  ]);

  const facets = useMemo(
    () => computeCatalogFacets(items, taxonomies),
    [items, taxonomies]
  );

  const canonicalUserTagMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of Array.isArray(taxonomies?.tags) ? taxonomies.tags : []) {
      map.set(tagKey(t), t);
    }
    return map;
  }, [taxonomies?.tags]);

  const filteredItems = useMemo(
    () =>
      filterAndSortCatalog(items, {
        onlyFavorites,
        projectPath: selectedProjectPath,
        selectedTags,
        sortBy,
      }),
    [items, onlyFavorites, selectedProjectPath, selectedTags, sortBy]
  );

  const openComponentModal = (record: ComponentRecord) => {
    setActiveComponent(record);
    setPreviewBg(record.meta.defaultPreviewBg);
    setViewport("desktop");
    setModalTab("code");
    setCodeFormat("tsx");
    setSelectedFile(record.meta.entryFile);
  };

  const handleCardMouseEnter = (slug: string) => {
    if (selectionMode) return;
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      setReadyAutoDemo((prev) => (prev?.slug === slug ? prev : null));
      setHoveredSlug(slug);
    }, 180);
  };

  const handleCardMouseLeave = () => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    setHoveredSlug(null);
    setReadyAutoDemo(null);
  };

  const copyText = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedTarget(key);
    window.setTimeout(() => setCopiedTarget(null), 1800);
  };

  const displayedCode = useMemo(() => {
    if (!activeComponent) return "";
    const raw = activeComponent.files[selectedFile] ?? "";
    const isTsFile = selectedFile.endsWith(".tsx") || selectedFile.endsWith(".ts");
    if (codeFormat === "jsx" && isTsFile) {
      try {
        return convertTsxToJsx(raw);
      } catch {
        return raw;
      }
    }
    return raw;
  }, [activeComponent, selectedFile, codeFormat]);

  const refreshLogs = useCallback(async () => {
    try {
      const res = await fetch("/api/logs/errors");
      if (res.ok) {
        const data = (await res.json()) as { lines: string[] };
        setErrorLogs(data.lines);
      }
    } catch {
      // Server might already be stopped
    }
  }, []);

  const handleUpdateSettings = async (
    partial: Partial<VaultSettings> & { applyPreviewBgToAll?: boolean }
  ) => {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(partial),
    });
    if (!res.ok) return;
    const updated = (await res.json()) as VaultSettings;
    setSettings(updated);
    if (partial.defaultSortBy !== undefined) {
      setSortBy(updated.defaultSortBy);
    }
    if (partial.defaultPreviewBg !== undefined) {
      setCaptureQueue([]);
      attemptedAutoThumbRef.current.clear();
      await fetchCatalog(query);
    }
  };

  const handleShutdownServer = async () => {
    const res = await fetch("/api/shutdown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true }),
    });
    if (res.ok) {
      setServerStopped(true);
    }
  };

  const handlePropsDemoSaved = async (updated: ComponentRecord) => {
    setActiveComponent(updated);
    setItems((prev) =>
      prev.map((item) =>
        item.component.meta.slug === updated.meta.slug
          ? { ...item, component: updated }
          : item
      )
    );
    setSelectedFile((prevFile) =>
      prevFile in updated.files ? prevFile : updated.meta.entryFile
    );
    setIframeKey((k) => k + 1);
    await fetchCatalog(query);
  };


  const toggleFavorite = async (slug: string) => {
    const res = await fetch(`/api/components/${encodeURIComponent(slug)}/favorite`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!res.ok) return;
    const updated = (await res.json()) as ComponentRecord;
    setItems((prev) =>
      prev.map((item) =>
        item.component.meta.slug === slug ? { ...item, component: updated } : item
      )
    );
    setActiveComponent((prev) =>
      prev && prev.meta.slug === slug ? updated : prev
    );
  };

  const handleEditorSaved = async (saved: ComponentRecord) => {
    setEditorState(null);
    await fetchCatalog(query);
    enqueueThumbnailCapture(saved.meta.slug, saved.meta.defaultPreviewBg);
    setActiveComponent((prev) => {
      if (!prev || prev.meta.slug !== saved.meta.slug) return prev;
      return saved;
    });
    setSelectedFile((prevFile) =>
      prevFile in saved.files ? prevFile : saved.meta.entryFile
    );
    setPreviewBg(saved.meta.defaultPreviewBg);
    setIframeKey((k) => k + 1);
  };

  const handleCaptureModalThumbnail = () => {
    if (!activeComponent || captureStatus === "capturing") return;
    const targetWindow = modalIframeRef.current?.contentWindow;
    if (!targetWindow) return;

    const requestId = `cap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    pendingManualCaptureIdRef.current = requestId;
    setCaptureStatus("capturing");

    targetWindow.postMessage(
      { type: CAPTURE_REQUEST_MSG, requestId },
      window.location.origin
    );

    window.setTimeout(() => {
      if (pendingManualCaptureIdRef.current === requestId) {
        pendingManualCaptureIdRef.current = null;
        setCaptureStatus("idle");
      }
    }, 10000);
  };

  const handleAddProjectPath = async (projectPath: string) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", kind: "project", name: projectPath }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { taxonomies: unknown };
    setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
    await fetchCatalog(query);
  };


  const handleRenameProjectPath = async (from: string, to: string) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "rename", kind: "project", from, to }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { taxonomies: unknown };
    setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
    if (selectedProjectPath === from) {
      setSelectedProjectPath(to);
    } else if (
      selectedProjectPath &&
      !from.includes("/") &&
      selectedProjectPath.startsWith(`${from}/`)
    ) {
      setSelectedProjectPath(`${to}/${selectedProjectPath.slice(from.length + 1)}`);
    }
    await fetchCatalog(query);
  };


  const handleReorderProjects = async (orderedProjects: string[]) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projects: orderedProjects }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { taxonomies: unknown };
    setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
  };

  const handleMoveSubfolder = async (
    from: string,
    to: string,
    orderedProjects: string[]
  ) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "move",
        kind: "project",
        from,
        to,
        orderedProjects,
      }),
    });
    const data = (await res.json()) as { taxonomies?: unknown; error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Falha ao mover subpasta.");
    }
    if (data.taxonomies) {
      setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
    }
    if (selectedProjectPath === from) {
      setSelectedProjectPath(to);
    }
    await fetchCatalog(query);
  };

  const handleCreateTag = async (name: string) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", kind: "tag", name }),
    });
    const data = (await res.json()) as { taxonomies?: unknown; error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Erro ao criar tag.");
    }
    if (data.taxonomies) {
      setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
    }
    setSelectedTags((prev) =>
      prev.some((t) => tagKey(t) === tagKey(name)) ? prev : [...prev, name.trim()]
    );
    await fetchCatalog(query);
  };


  const handleToggleTagFilter = (tag: string) => {
    const k = tagKey(tag);
    setSelectedTags((prev) =>
      prev.some((t) => tagKey(t) === k)
        ? prev.filter((t) => tagKey(t) !== k)
        : [...prev, tag]
    );
  };

  const handleRequestDeleteProject = (projectPath: string) => {
    setDeleteTarget({
      kind: "project",
      name: projectPath,
      linkedCount: facets.projectCounts[projectPath] ?? 0,
    });
  };

  const handleRequestDeleteSubfolder = (subfolderPath: string) => {
    setDeleteTarget({
      kind: "subfolder",
      name: subfolderPath,
      linkedCount: facets.projectCounts[subfolderPath] ?? 0,
    });
  };

  const handleRequestDeleteTag = (tag: string) => {
    const k = tagKey(tag);
    const facet = facets.tagFacets.find((f) => tagKey(f.tag) === k);
    setDeleteTarget({
      kind: "tag",
      name: tag,
      linkedCount: facet?.count ?? 0,
    });
  };

  const handleConfirmDelete = async (deleteLinkedComponents: boolean) => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      const payload =
        deleteTarget.kind === "components"
          ? { kind: "components", slugs: deleteTarget.slugs }
          : {
              kind: deleteTarget.kind,
              name: deleteTarget.name,
              deleteLinkedComponents,
            };

      const res = await fetch("/api/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return;

      const data = (await res.json()) as {
        trash: TrashSummary;
        taxonomies: TaxonomyStore;
        settings: VaultSettings;
        items: SearchResultItem[];
      };

      setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
      if (data.settings) setSettings(data.settings);
      setUndoItems((prev) => [...prev, data.trash]);

      if (deleteTarget.kind === "components") {
        const deletedSet = new Set(deleteTarget.slugs);
        setActiveComponent((prev) =>
          prev && deletedSet.has(prev.meta.slug) ? null : prev
        );
        setSelectedSlugs((prev) => {
          const next = new Set(prev);
          for (const s of deletedSet) next.delete(s);
          return next;
        });
        setSelectionMode(false);
      } else if (deleteTarget.kind === "project") {
        if (
          selectedProjectPath &&
          (selectedProjectPath === deleteTarget.name ||
            selectedProjectPath.startsWith(`${deleteTarget.name}/`))
        ) {
          setSelectedProjectPath(null);
        }
      } else if (deleteTarget.kind === "subfolder") {
        if (selectedProjectPath === deleteTarget.name) {
          setSelectedProjectPath(null);
        }
      } else if (deleteTarget.kind === "tag") {
        const deletedKey = tagKey(deleteTarget.name);
        setSelectedTags((prev) => prev.filter((t) => tagKey(t) !== deletedKey));
      }

      setDeleteTarget(null);
      await fetchCatalog(query);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleUndoTrash = async (trashId: string) => {
    setUndoItems((prev) => prev.filter((item) => item.trashId !== trashId));
    const res = await fetch(`/api/trash/${encodeURIComponent(trashId)}/restore`, {
      method: "POST",
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      taxonomies: TaxonomyStore;
      settings: VaultSettings;
    };
    setTaxonomies(normalizeClientTaxonomies(data.taxonomies));
    if (data.settings) setSettings(data.settings);
    await fetchCatalog(query);
  };


  const handleExpireTrash = (trashId: string) => {
    setUndoItems((prev) => prev.filter((item) => item.trashId !== trashId));
    void fetch(`/api/trash/${encodeURIComponent(trashId)}`, {
      method: "DELETE",
    });
  };

  const handleUnlinkFromCurrentProject = async (slug: string) => {
    if (!selectedProjectPath) return;
    const res = await fetch("/api/components/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slugs: [slug],
        removeProjects: [selectedProjectPath],
      }),
    });
    if (!res.ok) return;
    await fetchCatalog(query);
  };


  const handleBulkExport = async () => {
    const slugs = Array.from(selectedSlugs);
    if (slugs.length === 0) return;
    const res = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slugs }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const dateStr = new Date().toISOString().slice(0, 10);
    await saveZipWithPicker(blob, `vault-export-${dateStr}.zip`);
  };

  const resetAllFilters = () => {
    setQuery("");
    setOnlyFavorites(false);
    setSelectedProjectPath(null);
    setSelectedTags([]);
  };

  const viewportWidthClass =
    viewport === "mobile"
      ? "w-[375px] max-w-full"
      : viewport === "tablet"
        ? "w-[768px] max-w-full"
        : "w-full";

  const viewTitle = selectedProjectPath
    ? selectedProjectPath.replace("/", " / ")
    : onlyFavorites
      ? "Favoritos"
      : "Todos os componentes";

  const viewTransitionKey = `${selectedProjectPath ?? "__root__"}:${onlyFavorites ? "fav" : "all"}`;
  const optimized = settings.optimizedMode;

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 flex flex-col transition-colors">
      {/* Initial Boot Splash Screen (1.5s fade-out, always active) */}
      {bootPhase !== "done" && (
        <div
          aria-hidden={bootPhase === "fading"}
          className={`fixed inset-0 z-[100] bg-zinc-50 dark:bg-zinc-950 flex flex-col items-center justify-center gap-4 transition-opacity duration-[1500ms] ease-out ${
            bootPhase === "fading" ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
        >
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500 dark:text-indigo-400 shadow-lg">
            <Layers className="w-7 h-7 animate-pulse" />
          </div>
          <div className="text-center space-y-1">
            <p className="text-base font-bold tracking-tight">Maleta React</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Carregando biblioteca local...
            </p>
          </div>
        </div>
      )}

      {/* Top Header */}
      <header className="sticky top-0 z-30 h-16 border-b border-zinc-200 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-950/90 backdrop-blur px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500 dark:text-indigo-400">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight">Maleta React</h1>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Biblioteca local de componentes & prompts
            </p>
          </div>
        </div>

        {/* Global Search (Ctrl+K) */}
        <div className="flex-1 max-w-xl relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome, tag, código (.tsx/.css) ou prompt..."
            className="w-full pl-10 pr-20 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-900/80 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpar busca"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-700 bg-white/70 dark:bg-zinc-800/80 text-[10px] font-mono text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
              Ctrl+K
            </kbd>
          )}
        </div>

        {/* Top Actions */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title="Configurações, importação, backup e logs"
            className="px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Configurações</span>
          </button>

          <button
            type="button"
            onClick={() => setEditorState({ mode: "create" })}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Componente</span>
          </button>
        </div>
      </header>

      {/* Body Layout */}
      <div className="flex-1 flex">
        <Sidebar
          totalCount={items.length}
          favoritesCount={items.filter((i) => i.component.meta.favorite).length}
          taxonomies={taxonomies}
          projectCounts={facets.projectCounts}
          onlyFavorites={onlyFavorites}
          selectedProjectPath={selectedProjectPath}
          onResetAll={resetAllFilters}
          onToggleFavorites={() => setOnlyFavorites((v) => !v)}
          onSelectProjectPath={(projPath) =>
            setSelectedProjectPath((prev) => (prev === projPath ? null : projPath))
          }
          onAddProjectPath={handleAddProjectPath}
          onRenameProjectPath={handleRenameProjectPath}
          onReorderProjects={handleReorderProjects}
          onMoveSubfolder={handleMoveSubfolder}
          onRequestDeleteProject={handleRequestDeleteProject}
          onRequestDeleteSubfolder={handleRequestDeleteSubfolder}
        />

        {/* Main Component Card Grid */}
        <main className="flex-1 p-6">
          <div key={viewTransitionKey} className={optimized ? "" : "animate-vault-view"}>
            <FilterBar
              title={viewTitle}
              filteredCount={filteredItems.length}
              query={query}
              onlyFavorites={onlyFavorites}
              selectedProjectPath={selectedProjectPath}
              selectedTags={selectedTags}
              sortBy={sortBy}
              selectionMode={selectionMode}
              selectedCount={selectedSlugs.size}
              onOpenTagsModal={() => setShowTagsModal(true)}
              onRemoveTag={handleToggleTagFilter}
              onChangeSort={setSortBy}
              onClearProject={() => setSelectedProjectPath(null)}
              onClearFavorites={() => setOnlyFavorites(false)}
              onClearAllFilters={resetAllFilters}
              onOpenLinkExistingToProject={() => {
                if (selectedProjectPath) {
                  setBulkAssignState({
                    kind: "link-existing",
                    projectPath: selectedProjectPath,
                  });
                }
              }}
              onToggleSelectionMode={() => {
                setSelectionMode((prev) => {
                  if (prev) setSelectedSlugs(new Set());
                  return !prev;
                });
              }}
              onSelectVisible={() =>
                setSelectedSlugs(
                  new Set(filteredItems.map((item) => item.component.meta.slug))
                )
              }
              onClearSelection={() => setSelectedSlugs(new Set())}
              onBulkAssignProjects={() =>
                setBulkAssignState({
                  kind: "projects",
                  slugs: Array.from(selectedSlugs),
                })
              }
              onBulkAssignTags={() =>
                setBulkAssignState({
                  kind: "tags",
                  slugs: Array.from(selectedSlugs),
                })
              }
              onBulkExport={() => void handleBulkExport()}
              onBulkDelete={() => {
                const slugs = Array.from(selectedSlugs);
                if (slugs.length === 0) return;
                setDeleteTarget({
                  kind: "components",
                  slugs,
                  label:
                    slugs.length === 1
                      ? items.find((i) => i.component.meta.slug === slugs[0])?.component
                          .meta.name ?? slugs[0]
                      : `${slugs.length} componentes`,
                });
              }}
            />

            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-12 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                  {selectedProjectPath
                    ? `Nenhum componente vinculado a "${selectedProjectPath.replace("/", " / ")}" ainda.`
                    : "Nenhum componente encontrado para os filtros aplicados."}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {selectedProjectPath && (
                    <button
                      type="button"
                      onClick={() =>
                        setBulkAssignState({
                          kind: "link-existing",
                          projectPath: selectedProjectPath,
                        })
                      }
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>Vincular componentes existentes</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      selectedProjectPath
                        ? "border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        : "bg-indigo-600 hover:bg-indigo-500 text-white"
                    }`}
                  >
                    Limpar filtros
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {filteredItems.map(({ component, matchedIn }) => {
                  const { meta } = component;
                  const isSelectedCard =
                    selectionMode && selectedSlugs.has(meta.slug);
                  const isHovered = !selectionMode && hoveredSlug === meta.slug;
                  const showLiveAutoDemo = isHovered && !meta.staticHoverOnly;
                  const effectiveTags = getEffectiveComponentTags(
                    meta,
                    canonicalUserTagMap
                  );
                  const visibleTags = effectiveTags.slice(0, 4);
                  const extraTagsCount = Math.max(
                    0,
                    effectiveTags.length - visibleTags.length
                  );

                  return (
                    <div
                      key={meta.slug}
                      onMouseEnter={() => handleCardMouseEnter(meta.slug)}
                      onMouseLeave={handleCardMouseLeave}
                      onClick={(e) => {
                        if (selectionMode) {
                          setSelectedSlugs((prev) => {
                            const next = new Set(prev);
                            if (next.has(meta.slug)) {
                              next.delete(meta.slug);
                            } else {
                              next.add(meta.slug);
                            }
                            return next;
                          });
                          return;
                        }
                        if ((e.target as HTMLElement).closest("button")) return;
                        openComponentModal(component);
                      }}
                      className={`group relative rounded-2xl border bg-white dark:bg-zinc-900/70 overflow-hidden transition-all duration-200 cursor-pointer ${
                        isSelectedCard
                          ? "border-indigo-500 ring-2 ring-indigo-500/30 shadow-lg"
                          : isHovered
                            ? "scale-[1.03] z-20 shadow-2xl border-indigo-500/50"
                            : "border-zinc-200 dark:border-zinc-800 shadow-sm"
                      }`}
                    >
                      {/* Selection Checkbox Badge */}
                      {selectionMode && (
                        <div className="absolute top-3 left-3 z-20">
                          <span
                            className={`w-6 h-6 rounded-lg border flex items-center justify-center shadow ${
                              isSelectedCard
                                ? "bg-indigo-600 border-indigo-500 text-white"
                                : "bg-white/90 dark:bg-zinc-900/90 border-zinc-300 dark:border-zinc-700"
                            }`}
                          >
                            {isSelectedCard && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </div>
                      )}

                      {/* Card Preview Box */}
                      <div
                        className={`aspect-[16/10] relative overflow-hidden flex items-center justify-center ${
                          meta.defaultPreviewBg === "light"
                            ? "bg-white text-zinc-900"
                            : "bg-zinc-950 text-zinc-100"
                        }`}
                      >
                        {component.hasThumbnail ? (
                          <img
                            src={`/api/thumbnails/${meta.slug}?v=${encodeURIComponent(
                              meta.thumbnailUpdatedAt ?? meta.updatedAt
                            )}`}
                            alt={meta.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="text-center p-4">
                            <Sparkles className="w-6 h-6 mx-auto mb-2 text-indigo-400 opacity-80" />
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              {activeCaptureJob?.slug === meta.slug
                                ? "Gerando capa..."
                                : "Passe o mouse para ver o Auto-Demo"}
                            </p>
                          </div>
                        )}

                        {showLiveAutoDemo && (
                          <div
                            className={`absolute inset-0 transition-opacity duration-200 pointer-events-none ${
                              readyAutoDemo?.slug === meta.slug ? "opacity-100" : "opacity-0"
                            }`}
                          >
                            <ScaledIframePreview
                              title={`AutoDemo ${meta.name}`}
                              src={`/sandbox/${meta.slug}?mode=autodemo&bg=${meta.defaultPreviewBg}`}
                              contentScale={
                                readyAutoDemo?.slug === meta.slug
                                  ? readyAutoDemo.fitScale
                                  : 1
                              }
                            />
                          </div>
                        )}

                        {/* Expanded Hover Action Overlay */}
                        {isHovered && (
                          <div className="absolute inset-x-0 bottom-0 z-10 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-end gap-2">
                            {selectedProjectPath && (
                              <button
                                type="button"
                                title={`Remover deste ${selectedProjectPath.includes("/") ? "subpasta" : "projeto"}`}
                                aria-label={`Remover ${meta.name} de ${selectedProjectPath}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleUnlinkFromCurrentProject(meta.slug);
                                }}
                                className="p-2 rounded-lg bg-zinc-800/90 hover:bg-amber-600 text-zinc-200 hover:text-white cursor-pointer"
                              >
                                <FolderMinus className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Vincular ou remover de projetos e subpastas"
                              aria-label={`Projetos de ${meta.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setBulkAssignState({
                                  kind: "projects",
                                  slugs: [meta.slug],
                                });
                              }}
                              className="p-2 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                            >
                              <FolderKanban className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Editar componente direto sem abrir preview"
                              aria-label={`Editar ${meta.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditorState({ mode: "edit", component });
                              }}
                              className="p-2 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openComponentModal(component);
                              }}
                              className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow cursor-pointer"
                            >
                              Abrir
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Card Footer */}
                      <div className="p-4 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold truncate">{meta.name}</h3>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleFavorite(meta.slug);
                              }}
                              aria-label={
                                meta.favorite
                                  ? `Remover ${meta.name} dos favoritos`
                                  : `Favoritar ${meta.name}`
                              }
                              title={
                                meta.favorite
                                  ? "Remover dos favoritos"
                                  : "Adicionar aos favoritos"
                              }
                              className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 transition-colors ${
                                  meta.favorite
                                    ? "text-amber-400 fill-amber-400"
                                    : "text-zinc-400 hover:text-amber-400"
                                }`}
                              />
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            {visibleTags.map((tag) => (
                              <span
                                key={tag.label}
                                className={`text-[10px] px-1.5 py-0.5 rounded ${
                                  tag.locked
                                    ? "bg-indigo-500/10 text-indigo-500 dark:text-indigo-300"
                                    : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                                }`}
                              >
                                {tag.locked ? tag.label : `#${tag.label}`}
                              </span>
                            ))}
                            {extraTagsCount > 0 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                                +{extraTagsCount}
                              </span>
                            )}
                            {meta.staticHoverOnly && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-500/15 text-zinc-500 dark:text-zinc-400">
                                Estático
                              </span>
                            )}
                            {component.metaWarning && (
                              <span
                                title={component.metaWarning}
                                className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                meta.json inválido
                              </span>
                            )}
                            {query && matchedIn.includes("code") && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                                no código
                              </span>
                            )}
                            {query && matchedIn.includes("prompt") && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400">
                                no prompt
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Large Component Modal */}
      {activeComponent && (
        <div
          className={`fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 ${
            optimized ? "" : "animate-vault-backdrop"
          }`}
          onClick={() => setActiveComponent(null)}
        >
          <div
            className={`w-full max-w-[1440px] h-[90vh] max-h-[92vh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl flex flex-col overflow-hidden ${
              optimized ? "" : "animate-vault-modal"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="shrink-0 px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-bold">{activeComponent.meta.name}</h2>
                  {getEffectiveComponentTags(
                    activeComponent.meta,
                    canonicalUserTagMap
                  ).map((tag) => (
                    <span
                      key={tag.label}
                      className={`text-[11px] px-2 py-0.5 rounded-full ${
                        tag.locked
                          ? "bg-indigo-500/15 text-indigo-500 dark:text-indigo-300"
                          : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                      }`}
                    >
                      {tag.locked ? tag.label : `#${tag.label}`}
                    </span>
                  ))}
                </div>
                {activeComponent.meta.description && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {activeComponent.meta.description}
                  </p>
                )}
                {activeComponent.metaWarning && (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                    <AlertTriangle className="w-3 h-3" />
                    <span>{activeComponent.metaWarning}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void toggleFavorite(activeComponent.meta.slug)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                    activeComponent.meta.favorite
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-500 dark:text-amber-300"
                      : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                  }`}
                >
                  <Star
                    className={`w-3.5 h-3.5 ${
                      activeComponent.meta.favorite ? "fill-amber-400 text-amber-400" : ""
                    }`}
                  />
                  <span>{activeComponent.meta.favorite ? "Favorito" : "Favoritar"}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBulkAssignState({
                      kind: "projects",
                      slugs: [activeComponent.meta.slug],
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderKanban className="w-3.5 h-3.5" />
                  <span>Projetos</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditorState({ mode: "edit", component: activeComponent })
                  }
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      kind: "components",
                      slugs: [activeComponent.meta.slug],
                      label: activeComponent.meta.name,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Excluir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveComponent(null)}
                  aria-label="Fechar modal"
                  className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Two-Column Body: Preview on Left, Details/Code on Right */}
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {/* Left Column: Interactive Preview Stage */}
              <div className="lg:w-[54%] xl:w-[56%] flex flex-col min-h-[320px] lg:min-h-0 min-w-0 bg-zinc-100/80 dark:bg-zinc-900/40 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800">
                {/* Interactive Preview Stage Toolbar */}
                <div className="shrink-0 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900/70 flex items-center justify-between flex-wrap gap-2">
              {/* Viewport Controls */}
              <div className="flex items-center gap-1 bg-zinc-200/70 dark:bg-zinc-800 p-1 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setViewport("desktop")}
                  className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer ${
                    viewport === "desktop"
                      ? "bg-white dark:bg-zinc-950 shadow font-medium"
                      : "opacity-70"
                  }`}
                >
                  <Laptop className="w-3.5 h-3.5" /> Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setViewport("tablet")}
                  className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer ${
                    viewport === "tablet"
                      ? "bg-white dark:bg-zinc-950 shadow font-medium"
                      : "opacity-70"
                  }`}
                >
                  <Tablet className="w-3.5 h-3.5" /> Tablet
                </button>
                <button
                  type="button"
                  onClick={() => setViewport("mobile")}
                  className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer ${
                    viewport === "mobile"
                      ? "bg-white dark:bg-zinc-950 shadow font-medium"
                      : "opacity-70"
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" /> Mobile
                </button>
              </div>

              {/* Background Switch */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-zinc-200/70 dark:bg-zinc-800 p-1 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setPreviewBg("light")}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      previewBg === "light"
                        ? "bg-white text-zinc-900 shadow font-medium"
                        : "opacity-70"
                    }`}
                  >
                    Fundo Branco
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewBg("dark")}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      previewBg === "dark"
                        ? "bg-zinc-950 text-white shadow font-medium"
                        : "opacity-70"
                    }`}
                  >
                    Fundo Escuro
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIframeKey((k) => k + 1)}
                  title="Recarregar componente"
                  className="p-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleCaptureModalThumbnail}
                  disabled={captureStatus === "capturing"}
                  title="Fotografar o palco visível atual como capa do card"
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                    captureStatus === "saved"
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-500 dark:text-emerald-300"
                      : "border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  } disabled:opacity-60`}
                >
                  {captureStatus === "saved" ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Capa salva!</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-3.5 h-3.5" />
                      <span>
                        {captureStatus === "capturing" ? "Capturando..." : "Capturar Capa"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

                {/* Live Component Stage */}
                <div className="flex-1 min-h-0 p-4 flex items-stretch overflow-auto">
                  <div
                    className={`${viewportWidthClass} mx-auto h-full min-h-[280px] shrink-0 rounded-xl overflow-hidden border border-zinc-300/90 dark:border-zinc-800 shadow-sm transition-colors`}
                  >
                    <iframe
                      ref={modalIframeRef}
                      key={`${activeComponent.meta.slug}-${previewBg}-${iframeKey}`}
                      title={`Preview ${activeComponent.meta.name}`}
                      src={`/sandbox/${activeComponent.meta.slug}?mode=interactive&bg=${previewBg}`}
                      className="w-full h-full border-0"
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Tabs & Content */}
              <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-zinc-950">
                <div className="shrink-0 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setModalTab("code")}
                      className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                        modalTab === "code"
                          ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                          : "opacity-70 hover:opacity-100"
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" /> Código
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalTab("prompt")}
                      className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                        modalTab === "prompt"
                          ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                          : "opacity-70 hover:opacity-100"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Prompt
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalTab("props")}
                      className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                        modalTab === "props"
                          ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                          : "opacity-70 hover:opacity-100"
                      }`}
                    >
                      Props & Auto-Demo
                    </button>
                  </div>

                  {activeComponent.meta.dependencies.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          "deps",
                          buildInstallCommand(activeComponent.meta.dependencies)
                        )
                      }
                      className="text-xs px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 font-mono hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer max-w-full truncate"
                    >
                      {copiedTarget === "deps"
                        ? "Comando copiado!"
                        : buildInstallCommand(activeComponent.meta.dependencies)}
                    </button>
                  )}
                </div>

                {/* Tab Content */}
                <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-5">
                {modalTab === "code" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {Object.keys(activeComponent.files).map((fileName) => (
                          <button
                            key={fileName}
                            type="button"
                            onClick={() => setSelectedFile(fileName)}
                            className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer ${
                              selectedFile === fileName
                                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-semibold"
                                : "bg-zinc-100 dark:bg-zinc-900 text-zinc-500"
                            }`}
                          >
                            {fileName}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        {(selectedFile.endsWith(".tsx") ||
                          selectedFile.endsWith(".ts")) && (
                          <div className="flex items-center bg-zinc-200/70 dark:bg-zinc-800 p-0.5 rounded-lg text-xs font-mono">
                            <button
                              type="button"
                              onClick={() => setCodeFormat("tsx")}
                              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                                codeFormat === "tsx"
                                  ? "bg-indigo-600 text-white font-semibold"
                                  : "opacity-70"
                              }`}
                            >
                              TSX
                            </button>
                            <button
                              type="button"
                              onClick={() => setCodeFormat("jsx")}
                              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                                codeFormat === "jsx"
                                  ? "bg-indigo-600 text-white font-semibold"
                                  : "opacity-70"
                              }`}
                            >
                              JSX
                            </button>
                          </div>
                        )}

                        {Object.keys(activeComponent.files).length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              copyText(
                                "all-files",
                                formatAllFilesForCopy(activeComponent.files, codeFormat)
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedTarget === "all-files" ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-500" /> Todos
                                copiados!
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" /> Copiar Todos os Arquivos
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => copyText("code", displayedCode)}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedTarget === "code" ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Copiado!
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copiar Código (
                              {codeFormat.toUpperCase()})
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <CodeViewer code={displayedCode} fileName={selectedFile} />
                  </div>
                )}

                {modalTab === "prompt" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        Prompt descritivo salvo em <code>prompt.md</code>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText("prompt", activeComponent.prompt)
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedTarget === "prompt" ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Prompt Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copiar Prompt
                          </>
                        )}
                      </button>
                    </div>
                    <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 text-sm whitespace-pre-wrap">
                      {activeComponent.prompt || "Nenhum prompt cadastrado ainda."}
                    </div>
                  </div>
                )}

                {modalTab === "props" && (
                  <PropsAndDemoTab
                    component={activeComponent}
                    onSaved={(updated) => void handlePropsDemoSaved(updated)}
                  />
                )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tags Modal */}
      <TagsModal
        open={showTagsModal}
        optimizedMode={optimized}
        tagFacets={facets.tagFacets}
        selectedTags={selectedTags}
        onToggleTag={handleToggleTagFilter}
        onCreateTag={handleCreateTag}
        onRequestDeleteTag={handleRequestDeleteTag}
        onClose={() => setShowTagsModal(false)}
      />

      {/* Settings Modal */}
      <SettingsModal
        open={showSettingsModal}
        settings={settings}
        tagFacets={facets.tagFacets}
        errorLogs={errorLogs}
        serverStopped={serverStopped}
        onRefreshLogs={refreshLogs}
        onUpdateSettings={handleUpdateSettings}
        onImportSuccess={(result) => {
          setTaxonomies(normalizeClientTaxonomies(result.taxonomies));
          void fetchCatalog(query);
        }}
        onShutdownServer={handleShutdownServer}
        onClose={() => setShowSettingsModal(false)}
      />

      {/* Bulk Assign / Link Existing Modal */}
      <BulkAssignModal
        state={bulkAssignState}
        optimizedMode={optimized}
        allItems={items}
        taxonomies={taxonomies}
        onApplied={(result) => {
          setTaxonomies(normalizeClientTaxonomies(result.taxonomies));
          void fetchCatalog(query);
        }}
        onClose={() => setBulkAssignState(null)}
      />

      {/* Create / Edit Multi-File Component Modal */}
      {editorState && (
        <ComponentEditorModal
          mode={editorState.mode}
          initialComponent={editorState.component}
          availableTags={taxonomies.tags}
          availableProjects={taxonomies.projects}
          defaultPreviewBgSetting={settings.defaultPreviewBg}
          optimizedMode={optimized}
          onClose={() => setEditorState(null)}
          onSaved={(saved) => void handleEditorSaved(saved)}
        />
      )}

      {/* Unified Delete Confirmation Modal */}
      <DeleteConfirmModal
        target={deleteTarget}
        isSubmitting={isDeleting}
        optimizedMode={optimized}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={(deleteLinked) => void handleConfirmDelete(deleteLinked)}
      />

      {/* Undo Toast Stack (10s window) */}
      <UndoToastStack
        items={undoItems}
        onUndo={(id) => void handleUndoTrash(id)}
        onExpire={handleExpireTrash}
      />

      {/* Hidden Background Thumbnail Capture Iframe */}
      {activeCaptureJob && (
        <iframe
          key={`${activeCaptureJob.slug}-${activeCaptureJob.nonce}`}
          title={`Thumbnail Capture ${activeCaptureJob.slug}`}
          src={`/sandbox/${activeCaptureJob.slug}?mode=capture&bg=${activeCaptureJob.bg}&t=${activeCaptureJob.nonce}`}
          aria-hidden="true"
          tabIndex={-1}
          className="fixed -left-[9999px] top-0 w-[1280px] h-[800px] opacity-0 pointer-events-none border-0"
        />
      )}
    </div>
  );
}
