import React from "react";
import {
  ArrowUpDown,
  CheckSquare,
  Download,
  FolderKanban,
  FolderPlus,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { CatalogSortBy } from "../shared/types";

export interface FilterBarProps {
  title: string;
  filteredCount: number;
  query: string;
  onlyFavorites: boolean;
  selectedProjectPath: string | null;
  selectedTags: string[];
  sortBy: CatalogSortBy;
  selectionMode: boolean;
  selectedCount: number;
  onOpenTagsModal: () => void;
  onRemoveTag: (tag: string) => void;
  onChangeSort: (sortBy: CatalogSortBy) => void;
  onClearProject: () => void;
  onClearFavorites: () => void;
  onClearAllFilters: () => void;
  onOpenLinkExistingToProject: () => void;
  onToggleSelectionMode: () => void;
  onSelectVisible: () => void;
  onClearSelection: () => void;
  onBulkAssignProjects: () => void;
  onBulkAssignTags: () => void;
  onBulkExport: () => void;
  onBulkDelete: () => void;
}

export function FilterBar({
  title,
  filteredCount,
  query,
  onlyFavorites,
  selectedProjectPath,
  selectedTags,
  sortBy,
  selectionMode,
  selectedCount,
  onOpenTagsModal,
  onRemoveTag,
  onChangeSort,
  onClearProject,
  onClearFavorites,
  onClearAllFilters,
  onOpenLinkExistingToProject,
  onToggleSelectionMode,
  onSelectVisible,
  onClearSelection,
  onBulkAssignProjects,
  onBulkAssignTags,
  onBulkExport,
  onBulkDelete,
}: FilterBarProps) {
  const hasAnyFilter = Boolean(
    query.trim() || onlyFavorites || selectedProjectPath || selectedTags.length > 0
  );

  return (
    <div className="mb-6 space-y-3">
      {/* Title + Actions + Sort Row */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-xl font-bold">
            {title}
            <span className="ml-2 text-sm font-normal text-zinc-400">
              {filteredCount}
            </span>
          </h2>

          {selectedProjectPath && (
            <button
              type="button"
              onClick={onOpenLinkExistingToProject}
              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25 flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Vincular existentes</span>
            </button>
          )}

          {hasAnyFilter && (
            <button
              type="button"
              onClick={onClearAllFilters}
              className="px-2.5 py-1 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Limpar filtros</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onToggleSelectionMode}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer transition-colors ${
              selectionMode
                ? "bg-indigo-600 text-white border-indigo-500 shadow-sm"
                : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{selectionMode ? "Cancelar seleção" : "Selecionar"}</span>
          </button>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400" />
            <select
              aria-label="Ordenar componentes"
              value={sortBy}
              onChange={(e) => onChangeSort(e.target.value as CatalogSortBy)}
              className="px-3 py-1.5 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 cursor-pointer"
            >
              <option value="recent">Recentes</option>
              <option value="name">Nome A–Z</option>
              <option value="favorites">Favoritos primeiro</option>
            </select>
          </div>
        </div>
      </div>

      {/* Tags Button + Selected Filter Pills Only */}
      <div className="flex items-center gap-2 flex-wrap text-xs">
        <button
          type="button"
          onClick={onOpenTagsModal}
          className={`px-3 py-1 rounded-full border font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
            selectedTags.length > 0
              ? "bg-indigo-600 text-white border-indigo-500"
              : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-indigo-500/50 text-zinc-700 dark:text-zinc-200"
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          <span>Tags</span>
          {selectedTags.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-bold">
              {selectedTags.length}
            </span>
          )}
        </button>

        {onlyFavorites && (
          <button
            type="button"
            onClick={onClearFavorites}
            className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1 cursor-pointer"
          >
            <span>Favoritos</span>
            <X className="w-3 h-3" />
          </button>
        )}

        {selectedProjectPath && (
          <button
            type="button"
            onClick={onClearProject}
            className="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 flex items-center gap-1 cursor-pointer"
          >
            <FolderKanban className="w-3 h-3" />
            <span>Projeto: {selectedProjectPath.replace("/", " / ")}</span>
            <X className="w-3 h-3" />
          </button>
        )}

        {selectedTags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => onRemoveTag(tag)}
            className="px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30 flex items-center gap-1 cursor-pointer hover:bg-purple-500/25"
          >
            <span>#{tag}</span>
            <X className="w-3 h-3" />
          </button>
        ))}
      </div>

      {/* Batch Selection Toolbar */}
      {selectionMode && (
        <div className="p-3 rounded-xl border border-indigo-500/40 bg-indigo-500/10 flex items-center justify-between gap-3 flex-wrap text-xs">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-indigo-600 dark:text-indigo-300">
              {selectedCount}{" "}
              {selectedCount === 1 ? "selecionado" : "selecionados"}
            </span>
            <button
              type="button"
              onClick={onSelectVisible}
              className="px-2.5 py-1 rounded-lg border border-indigo-500/30 hover:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 cursor-pointer"
            >
              Selecionar visíveis
            </button>
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={onClearSelection}
                className="px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Limpar
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onBulkAssignProjects}
              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-45 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <FolderKanban className="w-3.5 h-3.5" />
              <span>Vincular a Projeto</span>
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onBulkAssignTags}
              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-45 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Atribuir Tags</span>
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onBulkExport}
              className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-45 font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar (.zip)</span>
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={onBulkDelete}
              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-45 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
