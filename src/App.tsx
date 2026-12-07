import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Code2,
  Copy,
  FileTerminal,
  Laptop,
  Layers,
  Moon,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Tablet,
  Trash2,
  X,
} from "lucide-react";
import type {
  ComponentRecord,
  PreviewBackground,
  SearchResultItem,
  TaxonomyStore,
} from "./shared/types";
import {
  computeCatalogFacets,
  filterAndSortCatalog,
  type CatalogSortBy,
} from "./lib/catalog-filters";
import { buildInstallCommand, convertTsxToJsx } from "./lib/code-tools";
import {
  AUTO_CAPTURE_DONE_MSG,
  CAPTURE_REQUEST_MSG,
  CAPTURE_RESULT_MSG,
  type AutoCaptureDoneMessage,
  type CaptureResultMessage,
} from "./lib/thumbnail";
import { CodeViewer, formatAllFilesForCopy } from "./ui/CodeViewer";
import { ComponentEditorModal } from "./ui/ComponentEditorModal";
import { FilterBar } from "./ui/FilterBar";
import { PropsAndDemoTab } from "./ui/PropsAndDemoTab";
import { ScaledIframePreview } from "./ui/ScaledIframePreview";
import { Sidebar, type TaxonomyKind } from "./ui/Sidebar";

type ViewportSize = "desktop" | "tablet" | "mobile";
type CodeFormat = "tsx" | "jsx";
type ModalTab = "code" | "prompt" | "props";

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("vault-theme");
    return saved === "light" ? "light" : "dark";
  });

  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SearchResultItem[]>([]);
  const [taxonomies, setTaxonomies] = useState<TaxonomyStore>({
    categories: [],
    collections: [],
  });
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [selectedStack, setSelectedStack] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<CatalogSortBy>("recent");
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const [activeComponent, setActiveComponent] = useState<ComponentRecord | null>(null);
  const [viewport, setViewport] = useState<ViewportSize>("desktop");
  const [previewBg, setPreviewBg] = useState<PreviewBackground>("dark");
  const [iframeKey, setIframeKey] = useState(0);
  const [modalTab, setModalTab] = useState<ModalTab>("code");
  const [selectedFile, setSelectedFile] = useState<string>("Component.tsx");
  const [codeFormat, setCodeFormat] = useState<CodeFormat>("tsx");
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);

  const [showLogsModal, setShowLogsModal] = useState(false);
  const [errorLogs, setErrorLogs] = useState<string[]>([]);
  const [confirmingShutdown, setConfirmingShutdown] = useState(false);
  const [serverStopped, setServerStopped] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);
  const [editorState, setEditorState] = useState<{
    mode: "create" | "edit";
    component?: ComponentRecord;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ComponentRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    localStorage.setItem("vault-theme", theme);
  }, [theme]);

  const fetchCatalog = useCallback(async (searchQuery: string) => {
    const res = await fetch(`/api/components?q=${encodeURIComponent(searchQuery)}`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      items: SearchResultItem[];
      taxonomies: TaxonomyStore;
    };
    setItems(data.items);
    setTaxonomies(data.taxonomies);
    setActiveComponent((prev) => {
      if (!prev) return null;
      const updated = data.items.find(
        (item) => item.component.meta.slug === prev.meta.slug
      );
      return updated ? updated.component : null;
    });

    for (const { component } of data.items) {
      if (
        !component.hasThumbnail &&
        !attemptedAutoThumbRef.current.has(component.meta.slug)
      ) {
        enqueueThumbnailCapture(component.meta.slug, component.meta.defaultPreviewBg);
      }
    }
  }, [enqueueThumbnailCapture]);

  useEffect(() => {
    fetchCatalog(query);
  }, [query, fetchCatalog]);

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.onmessage = () => {
      fetchCatalog(query);
    };
    return () => source.close();
  }, [query, fetchCatalog]);

  // Listen for automatic and manual thumbnail capture results from same-origin sandbox iframes
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | AutoCaptureDoneMessage
        | CaptureResultMessage
        | null;
      if (!data || typeof data !== "object") return;

      if (data.type === AUTO_CAPTURE_DONE_MSG) {
        setCaptureQueue((prev) => prev.filter((job, idx) => !(idx === 0 && job.slug === data.slug)));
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
                        updatedAt: data.updatedAt ?? item.component.meta.updatedAt,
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
          const nextUpdatedAt = data.updatedAt;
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
                        updatedAt: nextUpdatedAt ?? item.component.meta.updatedAt,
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
                    updatedAt: nextUpdatedAt ?? prev.meta.updatedAt,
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

  // Safety timeout for background auto-capture queue so a broken iframe never stalls subsequent captures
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
        if (editorState) {
          setEditorState(null);
          return;
        }
        if (showLogsModal) {
          setShowLogsModal(false);
          return;
        }
        setActiveComponent(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteTarget, editorState, showLogsModal]);

  const facets = useMemo(() => computeCatalogFacets(items), [items]);

  const filteredItems = useMemo(
    () =>
      filterAndSortCatalog(items, {
        onlyFavorites,
        category: selectedCategory,
        collection: selectedCollection,
        stack: selectedStack,
        tag: selectedTag,
        sortBy,
      }),
    [
      items,
      onlyFavorites,
      selectedCategory,
      selectedCollection,
      selectedStack,
      selectedTag,
      sortBy,
    ]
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
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      setHoveredSlug(slug);
    }, 180);
  };

  const handleCardMouseLeave = () => {
    if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
    setHoveredSlug(null);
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

  const openLogs = async () => {
    setConfirmingShutdown(false);
    try {
      const res = await fetch("/api/logs/errors");
      if (res.ok) {
        const data = (await res.json()) as { lines: string[] };
        setErrorLogs(data.lines);
      }
    } catch {
      // Server might already be stopped
    }
    setShowLogsModal(true);
  };

  const handleConfirmShutdown = async () => {
    setIsShuttingDown(true);
    try {
      const res = await fetch("/api/shutdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      if (res.ok) {
        setServerStopped(true);
        setConfirmingShutdown(false);
      }
    } finally {
      setIsShuttingDown(false);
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

  const confirmDeleteComponent = async () => {
    if (!deleteTarget) return;
    const slug = deleteTarget.meta.slug;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/components/${encodeURIComponent(slug)}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setDeleteTarget(null);
      setActiveComponent((prev) => (prev?.meta.slug === slug ? null : prev));
      await fetchCatalog(query);
    } finally {
      setIsDeleting(false);
    }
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

  const handleAddTaxonomy = async (kind: TaxonomyKind, name: string) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", kind, name }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { taxonomies: TaxonomyStore };
    setTaxonomies(data.taxonomies);
    await fetchCatalog(query);
  };

  const handleRenameTaxonomy = async (
    kind: TaxonomyKind,
    from: string,
    to: string
  ) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "rename", kind, from, to }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { taxonomies: TaxonomyStore };
    setTaxonomies(data.taxonomies);
    if (kind === "category" && selectedCategory === from) {
      setSelectedCategory(to);
    }
    if (kind === "collection" && selectedCollection === from) {
      setSelectedCollection(to);
    }
    await fetchCatalog(query);
  };

  const handleRemoveTaxonomy = async (kind: TaxonomyKind, name: string) => {
    const res = await fetch("/api/taxonomies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "remove", kind, name }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { taxonomies: TaxonomyStore };
    setTaxonomies(data.taxonomies);
    if (kind === "category" && selectedCategory === name) {
      setSelectedCategory(null);
    }
    if (kind === "collection" && selectedCollection === name) {
      setSelectedCollection(null);
    }
    await fetchCatalog(query);
  };

  const resetAllFilters = () => {
    setQuery("");
    setOnlyFavorites(false);
    setSelectedCategory(null);
    setSelectedCollection(null);
    setSelectedStack(null);
    setSelectedTag(null);
  };

  const viewportWidthClass =
    viewport === "mobile"
      ? "w-[375px]"
      : viewport === "tablet"
        ? "w-[768px]"
        : "w-full";

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 flex flex-col transition-colors">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-16 border-b border-zinc-200 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-950/90 backdrop-blur px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500 dark:text-indigo-400">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight">React Component Vault</h1>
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

        {/* Top Actions (Logs, Dark/Light Switch, New Component stub) */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={openLogs}
            title="Ver logs de erro datados (logs/error.log)"
            className="px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center gap-1.5 cursor-pointer"
          >
            <FileTerminal className="w-3.5 h-3.5" />
            <span>Logs / Status</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
            title="Alternar entre modo escuro e modo claro"
            className="px-3 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center gap-1.5 cursor-pointer"
          >
            {theme === "dark" ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Modo Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-600" />
                <span>Modo Escuro</span>
              </>
            )}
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
          categoryCounts={facets.categoryCounts}
          collectionCounts={facets.collectionCounts}
          stackOptions={facets.stackOptions}
          onlyFavorites={onlyFavorites}
          selectedCategory={selectedCategory}
          selectedCollection={selectedCollection}
          selectedStack={selectedStack}
          onResetAll={resetAllFilters}
          onToggleFavorites={() => setOnlyFavorites((v) => !v)}
          onSelectCategory={(cat) =>
            setSelectedCategory((prev) => (prev === cat ? null : cat))
          }
          onSelectCollection={(col) =>
            setSelectedCollection((prev) => (prev === col ? null : col))
          }
          onSelectStack={(st) =>
            setSelectedStack((prev) => (prev === st ? null : st))
          }
          onAddTaxonomy={handleAddTaxonomy}
          onRenameTaxonomy={handleRenameTaxonomy}
          onRemoveTaxonomy={handleRemoveTaxonomy}
        />

        {/* Main Component Card Grid */}
        <main className="flex-1 p-6">
          <FilterBar
            title={
              selectedCategory ??
              selectedCollection ??
              (onlyFavorites ? "Favoritos" : "Todos os componentes")
            }
            filteredCount={filteredItems.length}
            query={query}
            onlyFavorites={onlyFavorites}
            selectedCategory={selectedCategory}
            selectedCollection={selectedCollection}
            selectedStack={selectedStack}
            selectedTag={selectedTag}
            sortBy={sortBy}
            tagOptions={facets.tagOptions}
            onSelectTag={(tag) =>
              setSelectedTag((prev) => (prev === tag ? null : tag))
            }
            onChangeSort={setSortBy}
            onClearCategory={() => setSelectedCategory(null)}
            onClearCollection={() => setSelectedCollection(null)}
            onClearStack={() => setSelectedStack(null)}
            onClearTag={() => setSelectedTag(null)}
            onClearFavorites={() => setOnlyFavorites(false)}
            onClearAllFilters={resetAllFilters}
          />

          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 p-12 text-center space-y-3">
              <p className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
                Nenhum componente encontrado para os filtros aplicados.
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredItems.map(({ component, matchedIn }) => {
              const { meta } = component;
              const isHovered = hoveredSlug === meta.slug;
              const showLiveAutoDemo = isHovered && !meta.staticHoverOnly;

              return (
                <div
                  key={meta.slug}
                  onMouseEnter={() => handleCardMouseEnter(meta.slug)}
                  onMouseLeave={handleCardMouseLeave}
                  className={`group relative rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden transition-all duration-200 ${
                    isHovered
                      ? "scale-[1.03] z-20 shadow-2xl border-indigo-500/50"
                      : "shadow-sm"
                  }`}
                >
                  {/* Card Preview Box */}
                  <div className="aspect-[16/10] bg-zinc-100 dark:bg-zinc-950 relative overflow-hidden flex items-center justify-center">
                    {showLiveAutoDemo ? (
                      <ScaledIframePreview
                        title={`AutoDemo ${meta.name}`}
                        src={`/sandbox/${meta.slug}?mode=autodemo&bg=${meta.defaultPreviewBg}`}
                      />
                    ) : component.hasThumbnail ? (
                      <img
                        src={`/api/thumbnails/${meta.slug}?v=${encodeURIComponent(meta.updatedAt)}`}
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

                    {/* Expanded Hover Action Overlay */}
                    {isHovered && (
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-end gap-2">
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
                          onClick={() => openComponentModal(component)}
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
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                          {meta.category}
                        </span>
                        {meta.styling.map((st) => (
                          <span
                            key={st}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-500 dark:text-indigo-300"
                          >
                            {st}
                          </span>
                        ))}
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
        </main>
      </div>

      {/* Large Component Modal */}
      {activeComponent && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6"
          onClick={() => setActiveComponent(null)}
        >
          <div
            className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-lg font-bold">{activeComponent.meta.name}</h2>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-500 dark:text-indigo-300">
                    {activeComponent.meta.category}
                  </span>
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
                    setEditorState({ mode: "edit", component: activeComponent })
                  }
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(activeComponent)}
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

            {/* Interactive Preview Stage Toolbar */}
            <div className="px-6 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex items-center justify-between flex-wrap gap-3">
              {/* Viewport Controls (Resource 1) */}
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

              {/* Background Switch: Only Branco or Escuro */}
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
            <div className="bg-zinc-100 dark:bg-zinc-900/40 p-4 flex justify-center border-b border-zinc-200 dark:border-zinc-800">
              <div
                className={`${viewportWidthClass} h-64 rounded-xl overflow-hidden border border-zinc-300 dark:border-zinc-800 transition-all duration-200`}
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

            {/* Bottom Tabs: Code (with TSX | JSX Switch), Prompt, Props */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              <div className="px-6 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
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
                    className="text-xs px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 font-mono hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
                  >
                    {copiedTarget === "deps"
                      ? "Comando copiado!"
                      : buildInstallCommand(activeComponent.meta.dependencies)}
                  </button>
                )}
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-auto p-6">
                {modalTab === "code" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      {/* Multi-file tabs */}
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

                      {/* TSX | JSX Switch + Copy Code Button */}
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
      )}

      {/* Timestamped Error Logs & Server Status Modal */}
      {showLogsModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6"
          onClick={() => setShowLogsModal(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold">
                  Logs & Status do Servidor (<code>logs/error.log</code>)
                </h3>
                <div className="mt-1 flex items-center gap-2 text-xs">
                  <span
                    className={`inline-block w-2 h-2 rounded-full ${
                      serverStopped ? "bg-zinc-400" : "bg-emerald-500"
                    }`}
                  />
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {serverStopped
                      ? "Servidor local encerrado."
                      : "Servidor local ativo em http://localhost:5177"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowLogsModal(false)}
                aria-label="Fechar logs"
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-zinc-900 text-zinc-200 text-xs font-mono max-h-80 overflow-auto">
              {errorLogs.length > 0
                ? errorLogs.join("\n")
                : "Nenhum erro registrado até o momento."}
            </pre>

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Quando iniciado pelo atalho da Área de Trabalho, o servidor roda em
                segundo plano sem janela visível.
              </span>

              {serverStopped ? (
                <span className="text-xs font-semibold text-amber-500">
                  Processo encerrado com segurança.
                </span>
              ) : confirmingShutdown ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isShuttingDown}
                    onClick={() => setConfirmingShutdown(false)}
                    className="px-3 py-1.5 rounded-lg text-xs border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isShuttingDown}
                    onClick={() => void handleConfirmShutdown()}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>
                      {isShuttingDown ? "Encerrando..." : "Confirmar Encerramento"}
                    </span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingShutdown(true)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-red-500/30 text-red-500 hover:bg-red-500/10 flex items-center gap-1.5 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>Encerrar Servidor</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Multi-File Component Modal */}
      {editorState && (
        <ComponentEditorModal
          mode={editorState.mode}
          initialComponent={editorState.component}
          availableCategories={taxonomies.categories}
          availableCollections={taxonomies.collections}
          onClose={() => setEditorState(null)}
          onSaved={(saved) => void handleEditorSaved(saved)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-6"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-red-500 flex items-center gap-2">
                <Trash2 className="w-4 h-4" /> Excluir Componente
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Tem certeza que deseja excluir{" "}
                <strong>{deleteTarget.meta.name}</strong>? Todos os arquivos em{" "}
                <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 text-xs">
                  library/{deleteTarget.meta.slug}/
                </code>{" "}
                serão removidos permanentemente do disco.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void confirmDeleteComponent()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white cursor-pointer"
              >
                {isDeleting ? "Excluindo..." : "Confirmar Exclusão"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Background Thumbnail Capture Iframe (max 1 at a time) */}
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
