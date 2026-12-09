import React, { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderKanban,
  FolderPlus,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { TaxonomyStore } from "../shared/types";
import { buildProjectTree } from "../lib/tags";

export interface SidebarProps {
  totalCount: number;
  favoritesCount: number;
  taxonomies: TaxonomyStore;
  projectCounts: Record<string, number>;
  onlyFavorites: boolean;
  selectedProjectPath: string | null;
  onResetAll: () => void;
  onToggleFavorites: () => void;
  onSelectProjectPath: (projectPath: string) => void;
  onAddProjectPath: (projectPath: string) => Promise<void>;
  onRenameProjectPath: (from: string, to: string) => Promise<void>;
  onRequestDeleteProject: (projectPath: string) => void;
  onRequestDeleteSubfolder: (subfolderPath: string) => void;
}

export function Sidebar({
  totalCount,
  favoritesCount,
  taxonomies,
  projectCounts,
  onlyFavorites,
  selectedProjectPath,
  onResetAll,
  onToggleFavorites,
  onSelectProjectPath,
  onAddProjectPath,
  onRenameProjectPath,
  onRequestDeleteProject,
  onRequestDeleteSubfolder,
}: SidebarProps) {
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [addingSubfolderFor, setAddingSubfolderFor] = useState<string | null>(null);
  const [newSubfolderName, setNewSubfolderName] = useState("");
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<{
    from: string;
    to: string;
    isSubfolder: boolean;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const projectTree = useMemo(
    () => buildProjectTree(taxonomies.projects),
    [taxonomies.projects]
  );

  const submitAddProject = async () => {
    const trimmed = newProjectName.trim().replace(/[\\/]/g, "");
    if (!trimmed || isBusy) return;
    setIsBusy(true);
    try {
      await onAddProjectPath(trimmed);
      setNewProjectName("");
      setAddingProject(false);
    } finally {
      setIsBusy(false);
    }
  };

  const submitAddSubfolder = async () => {
    const trimmed = newSubfolderName.trim().replace(/[\\/]/g, "");
    if (!addingSubfolderFor || !trimmed || isBusy) return;
    setIsBusy(true);
    try {
      await onAddProjectPath(`${addingSubfolderFor}/${trimmed}`);
      setCollapsedProjects((prev) => ({ ...prev, [addingSubfolderFor]: false }));
      setNewSubfolderName("");
      setAddingSubfolderFor(null);
    } finally {
      setIsBusy(false);
    }
  };

  const submitRename = async () => {
    if (!editing || isBusy) return;
    const trimmed = editing.to.trim().replace(/[\\/]/g, "");
    if (!trimmed) return;

    const targetPath = editing.isSubfolder
      ? `${editing.from.split("/")[0]}/${trimmed}`
      : trimmed;

    setIsBusy(true);
    try {
      await onRenameProjectPath(editing.from, targetPath);
      setEditing(null);
    } finally {
      setIsBusy(false);
    }
  };

  const toggleCollapse = (projectPath: string) => {
    setCollapsedProjects((prev) => ({
      ...prev,
      [projectPath]: !prev[projectPath],
    }));
  };

  const isAllSelected = !onlyFavorites && !selectedProjectPath;

  return (
    <aside className="w-64 shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 p-4 space-y-6 overflow-y-auto">
      {/* Biblioteca */}
      <div className="space-y-1">
        <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Biblioteca
        </p>
        <button
          type="button"
          onClick={onResetAll}
          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm cursor-pointer ${
            isAllSelected
              ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium"
              : "hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
          }`}
        >
          <span>Todos os componentes</span>
          <span className="text-xs opacity-70">{totalCount}</span>
        </button>
        <button
          type="button"
          onClick={onToggleFavorites}
          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm cursor-pointer ${
            onlyFavorites
              ? "bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium"
              : "hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
          }`}
        >
          <span className="flex items-center gap-2">
            <Star className="w-3.5 h-3.5" /> Favoritos
          </span>
          <span className="text-xs opacity-70">{favoritesCount}</span>
        </button>
      </div>

      {/* Projetos (com subpastas) */}
      <div className="space-y-1">
        <div className="px-2.5 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Projetos
          </p>
          <button
            type="button"
            onClick={() => {
              setAddingProject((prev) => !prev);
              setNewProjectName("");
              setAddingSubfolderFor(null);
              setEditing(null);
            }}
            aria-label="Novo projeto"
            title="Criar projeto"
            className="p-1 rounded-md text-zinc-400 hover:text-indigo-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {addingProject && (
          <div className="px-2 py-1.5 flex items-center gap-1">
            <input
              type="text"
              autoFocus
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void submitAddProject();
                } else if (e.key === "Escape") {
                  setAddingProject(false);
                  setNewProjectName("");
                }
              }}
              placeholder="Nome do projeto..."
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg border border-indigo-500/50 bg-white dark:bg-zinc-900 focus:outline-none"
            />
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void submitAddProject()}
              aria-label="Salvar novo projeto"
              className="p-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
            >
              <Check className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingProject(false);
                setNewProjectName("");
              }}
              aria-label="Cancelar"
              className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {projectTree.length === 0 && !addingProject && (
          <p className="px-3 py-2 text-xs text-zinc-400">Nenhum projeto criado.</p>
        )}

        {projectTree.map((node) => {
          const isEditingRoot = editing?.from === node.path && !editing.isSubfolder;
          const isSelectedRoot = selectedProjectPath === node.path;
          const hasSubfolders = node.subfolders.length > 0;
          const isCollapsed = Boolean(collapsedProjects[node.path]);

          return (
            <div key={node.path} className="space-y-0.5">
              {isEditingRoot ? (
                <div className="px-2 py-1 flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={editing.to}
                    onChange={(e) =>
                      setEditing((prev) => (prev ? { ...prev, to: e.target.value } : null))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void submitRename();
                      } else if (e.key === "Escape") {
                        setEditing(null);
                      }
                    }}
                    aria-label={`Novo nome para ${node.name}`}
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg border border-indigo-500/50 bg-white dark:bg-zinc-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void submitRename()}
                    aria-label={`Confirmar renomeação de ${node.name}`}
                    className="p-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    aria-label="Cancelar renomeação"
                    className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div
                  className={`group flex items-center justify-between rounded-lg pr-1.5 ${
                    isSelectedRoot
                      ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  <div className="flex-1 min-w-0 flex items-center">
                    {hasSubfolders ? (
                      <button
                        type="button"
                        onClick={() => toggleCollapse(node.path)}
                        aria-label={isCollapsed ? `Expandir ${node.name}` : `Recolher ${node.name}`}
                        className="p-1.5 pl-2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    ) : (
                      <span className="w-6 shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectProjectPath(node.path)}
                      className="flex-1 min-w-0 flex items-center gap-2 py-1.5 pr-1 text-sm text-left cursor-pointer"
                    >
                      <FolderKanban className="w-3.5 h-3.5 opacity-75 shrink-0" />
                      <span className="truncate">{node.name}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 mr-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setAddingSubfolderFor((prev) =>
                            prev === node.path ? null : node.path
                          );
                          setNewSubfolderName("");
                          setEditing(null);
                        }}
                        aria-label={`Nova subpasta em ${node.name}`}
                        title={`Nova subpasta em ${node.name}`}
                        className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 hover:text-indigo-500 cursor-pointer"
                      >
                        <FolderPlus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditing({
                            from: node.path,
                            to: node.name,
                            isSubfolder: false,
                          });
                          setAddingSubfolderFor(null);
                        }}
                        aria-label={`Renomear ${node.name}`}
                        title={`Renomear ${node.name}`}
                        className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestDeleteProject(node.path);
                        }}
                        aria-label={`Excluir projeto ${node.name}`}
                        title={`Excluir projeto ${node.name}`}
                        className="p-1 rounded hover:bg-red-500/15 text-zinc-500 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-xs opacity-60 px-1.5">
                      {projectCounts[node.path] ?? 0}
                    </span>
                  </div>
                </div>
              )}

              {/* Inline add subfolder */}
              {addingSubfolderFor === node.path && (
                <div className="ml-5 pl-2 border-l border-zinc-200 dark:border-zinc-800 py-1 flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={newSubfolderName}
                    onChange={(e) => setNewSubfolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void submitAddSubfolder();
                      } else if (e.key === "Escape") {
                        setAddingSubfolderFor(null);
                        setNewSubfolderName("");
                      }
                    }}
                    placeholder="Nome da subpasta..."
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg border border-indigo-500/50 bg-white dark:bg-zinc-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void submitAddSubfolder()}
                    aria-label="Salvar nova subpasta"
                    className="p-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingSubfolderFor(null);
                      setNewSubfolderName("");
                    }}
                    aria-label="Cancelar subpasta"
                    className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* Subfolders */}
              {hasSubfolders && !isCollapsed && (
                <div className="ml-4 pl-2.5 border-l border-zinc-200 dark:border-zinc-800 space-y-0.5">
                  {node.subfolders.map((sub) => {
                    const isEditingSub =
                      editing?.from === sub.path && editing.isSubfolder;
                    const isSelectedSub = selectedProjectPath === sub.path;

                    if (isEditingSub) {
                      return (
                        <div key={sub.path} className="py-1 flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={editing.to}
                            onChange={(e) =>
                              setEditing((prev) =>
                                prev ? { ...prev, to: e.target.value } : null
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void submitRename();
                              } else if (e.key === "Escape") {
                                setEditing(null);
                              }
                            }}
                            aria-label={`Novo nome para ${sub.name}`}
                            className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg border border-indigo-500/50 bg-white dark:bg-zinc-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void submitRename()}
                            aria-label={`Confirmar renomeação de ${sub.name}`}
                            className="p-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing(null)}
                            aria-label="Cancelar"
                            className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={sub.path}
                        className={`group/sub flex items-center justify-between rounded-lg pr-1.5 ${
                          isSelectedSub
                            ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium"
                            : "hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectProjectPath(sub.path)}
                          className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1 text-xs text-left cursor-pointer"
                        >
                          <Folder className="w-3 h-3 opacity-70 shrink-0" />
                          <span className="truncate">{sub.name}</span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <div className="hidden group-hover/sub:flex group-focus-within/sub:flex items-center gap-0.5 mr-0.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditing({
                                  from: sub.path,
                                  to: sub.name,
                                  isSubfolder: true,
                                });
                              }}
                              aria-label={`Renomear ${sub.name}`}
                              title={`Renomear ${sub.name}`}
                              className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestDeleteSubfolder(sub.path);
                              }}
                              aria-label={`Excluir subpasta ${sub.name}`}
                              title={`Excluir subpasta ${sub.name}`}
                              className="p-1 rounded hover:bg-red-500/15 text-zinc-500 hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <span className="text-[11px] opacity-60 px-1.5">
                            {projectCounts[sub.path] ?? 0}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
