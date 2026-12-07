import React from "react";
import { ArrowUpDown, Tag, X } from "lucide-react";
import {
  getStackLabel,
  type CatalogSortBy,
  type TagFacet,
} from "../lib/catalog-filters";

export interface FilterBarProps {
  title: string;
  filteredCount: number;
  query: string;
  onlyFavorites: boolean;
  selectedCategory: string | null;
  selectedCollection: string | null;
  selectedStack: string | null;
  selectedTag: string | null;
  sortBy: CatalogSortBy;
  tagOptions: TagFacet[];
  onSelectTag: (tag: string) => void;
  onChangeSort: (sortBy: CatalogSortBy) => void;
  onClearCategory: () => void;
  onClearCollection: () => void;
  onClearStack: () => void;
  onClearTag: () => void;
  onClearFavorites: () => void;
  onClearAllFilters: () => void;
}

export function FilterBar({
  title,
  filteredCount,
  query,
  onlyFavorites,
  selectedCategory,
  selectedCollection,
  selectedStack,
  selectedTag,
  sortBy,
  tagOptions,
  onSelectTag,
  onChangeSort,
  onClearCategory,
  onClearCollection,
  onClearStack,
  onClearTag,
  onClearFavorites,
  onClearAllFilters,
}: FilterBarProps) {
  const hasAnyFilter = Boolean(
    query.trim() ||
      onlyFavorites ||
      selectedCategory ||
      selectedCollection ||
      selectedStack ||
      selectedTag
  );

  return (
    <div className="mb-6 space-y-3">
      {/* Title + Sort + Clear Row */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <h2 className="text-xl font-bold">
            {title}
            <span className="ml-2 text-sm font-normal text-zinc-400">
              {filteredCount}
            </span>
          </h2>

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

      {/* Active Combined Filter Pills */}
      {(onlyFavorites ||
        selectedCategory ||
        selectedCollection ||
        selectedStack ||
        selectedTag) && (
        <div className="flex items-center gap-1.5 flex-wrap text-xs">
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
          {selectedCategory && (
            <button
              type="button"
              onClick={onClearCategory}
              className="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 flex items-center gap-1 cursor-pointer"
            >
              <span>Categoria: {selectedCategory}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {selectedCollection && (
            <button
              type="button"
              onClick={onClearCollection}
              className="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 flex items-center gap-1 cursor-pointer"
            >
              <span>Coleção: {selectedCollection}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {selectedStack && (
            <button
              type="button"
              onClick={onClearStack}
              className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1 cursor-pointer"
            >
              <span>Stack: {getStackLabel(selectedStack)}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {selectedTag && (
            <button
              type="button"
              onClick={onClearTag}
              className="px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30 flex items-center gap-1 cursor-pointer"
            >
              <span>Tag: #{selectedTag}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Quick Tag Filter Chips */}
      {tagOptions.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 mr-1">
            <Tag className="w-3 h-3" /> Tags:
          </span>
          {tagOptions.map(({ tag, count }) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectTag(tag)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white border-indigo-500"
                    : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 text-zinc-600 dark:text-zinc-400 hover:border-indigo-500/50"
                }`}
              >
                #{tag} <span className="opacity-65 ml-0.5">{count}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
