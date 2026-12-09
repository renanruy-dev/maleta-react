import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Folder,
  FolderKanban,
  Minus,
  Plus,
  Search,
  Tag,
  X,
} from "lucide-react";
import type { ComponentRecord, SearchResultItem, TaxonomyStore } from "../shared/types";
import {
  buildProjectTree,
  isReservedStackAlias,
  normalizeProjectPath,
  tagKey,
} from "../lib/tags";

export type BulkAssignModalState =
  | { kind: "link-existing"; projectPath: string }
  | { kind: "projects"; slugs: string[] }
  | { kind: "tags"; slugs: string[] };

export interface BulkAssignModalProps {
  state: BulkAssignModalState | null;
  optimizedMode: boolean;
  allItems: SearchResultItem[];
  taxonomies: TaxonomyStore;
  onApplied: (result: { taxonomies: TaxonomyStore; items: SearchResultItem[] }) => void;
  onClose: () => void;
}

export function BulkAssignModal({
  state,
  optimizedMode,
  allItems,
  taxonomies,
  onApplied,
  onClose,
}: BulkAssignModalProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [inlineInput, setInlineInput] = useState("");
  const [localAddedOptions, setLocalAddedOptions] = useState<string[]>([]);
  const [checkedSlugs, setCheckedSlugs] = useState<Set<string>>(new Set());
  const [changes, setChanges] = useState<Record<string, "add" | "remove">>({});
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedRecords = useMemo<ComponentRecord[]>(() => {
    if (!state || state.kind === "link-existing") return [];
    const set = new Set(state.slugs);
    return allItems
      .map((i) => i.component)
      .filter((c) => set.has(c.meta.slug));
  }, [state, allItems]);

  useEffect(() => {
    if (!state) return;
    setSearchTerm("");
    setInlineInput("");
    setLocalAddedOptions([]);
    setChanges({});
    setErrorMsg(null);

    if (state.kind === "link-existing") {
      const initial = new Set<string>();
      for (const { component } of allItems) {
        if (component.meta.collections.includes(state.projectPath)) {
          initial.add(component.meta.slug);
        }
      }
      setCheckedSlugs(initial);
    }
  }, [state, allItems]);

  useEffect(() => {
    if (!state) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [state, onClose]);

  const projectTree = useMemo(
    () =>
      buildProjectTree([
        ...(Array.isArray(taxonomies?.projects) ? taxonomies.projects : []),
        ...localAddedOptions,
      ]),
    [taxonomies?.projects, localAddedOptions]
  );

  const userTags = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of [
      ...(Array.isArray(taxonomies?.tags) ? taxonomies.tags : []),
      ...localAddedOptions,
    ]) {
      const trimmed = t.trim();
      if (!trimmed || isReservedStackAlias(trimmed)) continue;
      if (!map.has(tagKey(trimmed))) {
        map.set(tagKey(trimmed), trimmed);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, "pt-BR", { sensitivity: "base" })
    );
  }, [taxonomies.tags, localAddedOptions]);

  if (!state) return null;

  const getInitialStateForProject = (path: string): "all" | "some" | "none" => {
    if (selectedRecords.length === 0) return "none";
    const count = selectedRecords.filter((c) =>
      c.meta.collections.includes(path)
    ).length;
    if (count === selectedRecords.length) return "all";
    if (count > 0) return "some";
    return "none";
  };

  const getInitialStateForTag = (tag: string): "all" | "some" | "none" => {
    if (selectedRecords.length === 0) return "none";
    const k = tagKey(tag);
    const count = selectedRecords.filter((c) =>
      c.meta.tags.some((t) => tagKey(t) === k)
    ).length;
    if (count === selectedRecords.length) return "all";
    if (count > 0) return "some";
    return "none";
  };

  const toggleOverride = (key: string, initial: "all" | "some" | "none") => {
    setChanges((prev) => {
      const current = prev[key];
      const next = { ...prev };
      if (current === "add") {
        next[key] = "remove";
      } else if (current === "remove") {
        if (initial === "none") {
          delete next[key];
        } else {
          next[key] = "add";
        }
      } else {
        next[key] = initial === "all" ? "remove" : "add";
      }
      return next;
    });
  };

  const handleAddInlineProject = () => {
    const norm = normalizeProjectPath(inlineInput);
    if (!norm) {
      setErrorMsg("Informe um projeto (ex.: MeuApp) ou Projeto/Subpasta.");
      return;
    }
    setErrorMsg(null);
    setLocalAddedOptions((prev) => [...prev, norm]);
    setChanges((prev) => ({ ...prev, [norm]: "add" }));
    setInlineInput("");
  };

  const handleAddInlineTag = () => {
    const trimmed = inlineInput.trim();
    if (!trimmed) return;
    if (isReservedStackAlias(trimmed)) {
      setErrorMsg("Tags de Stack são automáticas pelo código.");
      return;
    }
    setErrorMsg(null);
    setLocalAddedOptions((prev) => [...prev, trimmed]);
    setChanges((prev) => ({ ...prev, [trimmed]: "add" }));
    setInlineInput("");
  };

  const handleSave = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (state.kind === "link-existing") {
        const slugsToAdd: string[] = [];
        const slugsToRemove: string[] = [];
        for (const { component } of allItems) {
          const slug = component.meta.slug;
          const had = component.meta.collections.includes(state.projectPath);
          const has = checkedSlugs.has(slug);
          if (!had && has) slugsToAdd.push(slug);
          if (had && !has) slugsToRemove.push(slug);
        }

        let latestResult: { taxonomies: TaxonomyStore; items: SearchResultItem[] } | null =
          null;

        if (slugsToAdd.length > 0) {
          const res = await fetch("/api/components/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slugs: slugsToAdd,
              addProjects: [state.projectPath],
            }),
          });
          if (!res.ok) throw new Error("Falha ao vincular componentes.");
          latestResult = (await res.json()) as {
            taxonomies: TaxonomyStore;
            items: SearchResultItem[];
          };
        }

        if (slugsToRemove.length > 0) {
          const res = await fetch("/api/components/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slugs: slugsToRemove,
              removeProjects: [state.projectPath],
            }),
          });
          if (!res.ok) throw new Error("Falha ao desvincular componentes.");
          latestResult = (await res.json()) as {
            taxonomies: TaxonomyStore;
            items: SearchResultItem[];
          };
        }

        if (latestResult) {
          onApplied(latestResult);
        }
        onClose();
        return;
      }

      const adds = Object.entries(changes)
        .filter(([, action]) => action === "add")
        .map(([k]) => k);
      const removes = Object.entries(changes)
        .filter(([, action]) => action === "remove")
        .map(([k]) => k);

      if (adds.length === 0 && removes.length === 0) {
        onClose();
        return;
      }

      const payload =
        state.kind === "projects"
          ? {
              slugs: state.slugs,
              addProjects: adds,
              removeProjects: removes,
            }
          : {
              slugs: state.slugs,
              addTags: adds,
              removeTags: removes,
            };

      const res = await fetch("/api/components/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || "Erro ao aplicar alterações em lote.");
      }
      const result = (await res.json()) as {
        taxonomies: TaxonomyStore;
        items: SearchResultItem[];
      };
      onApplied(result);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao salvar alterações.");
    } finally {
      setIsSaving(false);
    }
  };

  const renderCheckIndicator = (
    effective: "add" | "remove" | "all" | "some" | "none"
  ) => {
    if (effective === "add" || effective === "all") {
      return (
        <span className="w-4 h-4 rounded bg-indigo-600 text-white flex items-center justify-center shrink-0">
          <Check className="w-3 h-3" />
        </span>
      );
    }
    if (effective === "some") {
      return (
        <span className="w-4 h-4 rounded bg-indigo-500/30 border border-indigo-500 text-indigo-400 flex items-center justify-center shrink-0">
          <Minus className="w-3 h-3" />
        </span>
      );
    }
    return (
      <span className="w-4 h-4 rounded border border-zinc-300 dark:border-zinc-700 shrink-0" />
    );
  };

  const title =
    state.kind === "link-existing"
      ? `Vincular componentes em ${state.projectPath.replace("/", " / ")}`
      : state.kind === "projects"
        ? `Vincular ${state.slugs.length} componente(s) a Projetos`
        : `Atribuir Tags a ${state.slugs.length} componente(s)`;

  const filteredComponents = allItems.filter(({ component }) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      component.meta.name.toLowerCase().includes(q) ||
      component.meta.slug.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 ${
        optimizedMode ? "" : "animate-vault-backdrop"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[85vh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl flex flex-col overflow-hidden ${
          optimizedMode ? "" : "animate-vault-modal"
        }`}
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {state.kind === "tags" ? (
              <Tag className="w-4 h-4 text-indigo-500 shrink-0" />
            ) : (
              <FolderKanban className="w-4 h-4 text-indigo-500 shrink-0" />
            )}
            <h3 className="text-sm font-bold truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 overflow-y-auto flex-1">
          {errorMsg && (
            <div className="p-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-500 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {state.kind === "link-existing" && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar componente existente..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
              <div className="space-y-1.5">
                {filteredComponents.map(({ component }) => {
                  const isChecked = checkedSlugs.has(component.meta.slug);
                  return (
                    <button
                      key={component.meta.slug}
                      type="button"
                      onClick={() => {
                        setCheckedSlugs((prev) => {
                          const next = new Set(prev);
                          if (next.has(component.meta.slug)) {
                            next.delete(component.meta.slug);
                          } else {
                            next.add(component.meta.slug);
                          }
                          return next;
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {renderCheckIndicator(isChecked ? "all" : "none")}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">
                            {component.meta.name}
                          </p>
                          <p className="text-[10px] text-zinc-400 font-mono truncate">
                            {component.meta.slug}
                          </p>
                        </div>
                      </div>
                      {component.meta.collections.length > 0 && (
                        <span className="text-[10px] text-zinc-400 truncate max-w-[140px]">
                          {component.meta.collections.join(", ")}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {state.kind === "projects" && (
            <>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inlineInput}
                  onChange={(e) => setInlineInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddInlineProject();
                    }
                  }}
                  placeholder="Novo projeto ou Projeto/Subpasta..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="button"
                  onClick={handleAddInlineProject}
                  className="px-3 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Criar
                </button>
              </div>

              <div className="space-y-2">
                {projectTree.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-4 text-center">
                    Nenhum projeto cadastrado. Crie um acima.
                  </p>
                ) : (
                  projectTree.map((node) => {
                    const rootInit = getInitialStateForProject(node.path);
                    const rootEff = changes[node.path] ?? rootInit;
                    return (
                      <div key={node.path} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => toggleOverride(node.path, rootInit)}
                          className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-2.5 text-xs font-medium text-left cursor-pointer"
                        >
                          {renderCheckIndicator(rootEff)}
                          <FolderKanban className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{node.name}</span>
                        </button>

                        {node.subfolders.length > 0 && (
                          <div className="ml-5 pl-2.5 border-l border-zinc-200 dark:border-zinc-800 space-y-1">
                            {node.subfolders.map((sub) => {
                              const subInit = getInitialStateForProject(sub.path);
                              const subEff = changes[sub.path] ?? subInit;
                              return (
                                <button
                                  key={sub.path}
                                  type="button"
                                  onClick={() => toggleOverride(sub.path, subInit)}
                                  className="w-full px-3 py-1.5 rounded-lg border border-zinc-200/70 dark:border-zinc-800/70 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-2.5 text-xs text-left cursor-pointer"
                                >
                                  {renderCheckIndicator(subEff)}
                                  <Folder className="w-3.5 h-3.5 text-zinc-400" />
                                  <span>{sub.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {state.kind === "tags" && (
            <>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inlineInput}
                  onChange={(e) => setInlineInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddInlineTag();
                    }
                  }}
                  placeholder="Nova tag..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="button"
                  onClick={handleAddInlineTag}
                  className="px-3 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Criar
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {userTags.map((tag) => {
                  const init = getInitialStateForTag(tag);
                  const eff = changes[tag] ?? init;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleOverride(tag, init)}
                      className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-2 text-xs text-left cursor-pointer"
                    >
                      {renderCheckIndicator(eff)}
                      <span className="truncate">#{tag}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white cursor-pointer"
          >
            {isSaving ? "Aplicando..." : "Aplicar alterações"}
          </button>
        </div>
      </div>
    </div>
  );
}
