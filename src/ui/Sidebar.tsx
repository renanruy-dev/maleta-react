import React, { useState } from "react";
import {
  Check,
  FolderKanban,
  Package,
  Pencil,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { TaxonomyStore } from "../shared/types";
import type { StackFacet } from "../lib/catalog-filters";

export type TaxonomyKind = "category" | "collection";

export interface SidebarProps {
  totalCount: number;
  favoritesCount: number;
  taxonomies: TaxonomyStore;
  categoryCounts: Record<string, number>;
  collectionCounts: Record<string, number>;
  stackOptions: StackFacet[];
  onlyFavorites: boolean;
  selectedCategory: string | null;
  selectedCollection: string | null;
  selectedStack: string | null;
  onResetAll: () => void;
  onToggleFavorites: () => void;
  onSelectCategory: (category: string) => void;
  onSelectCollection: (collection: string) => void;
  onSelectStack: (stackKey: string) => void;
  onAddTaxonomy: (kind: TaxonomyKind, name: string) => Promise<void>;
  onRenameTaxonomy: (kind: TaxonomyKind, from: string, to: string) => Promise<void>;
  onRemoveTaxonomy: (kind: TaxonomyKind, name: string) => Promise<void>;
}

export function Sidebar({
  totalCount,
  favoritesCount,
  taxonomies,
  categoryCounts,
  collectionCounts,
  stackOptions,
  onlyFavorites,
  selectedCategory,
  selectedCollection,
  selectedStack,
  onResetAll,
  onToggleFavorites,
  onSelectCategory,
  onSelectCollection,
  onSelectStack,
  onAddTaxonomy,
  onRenameTaxonomy,
  onRemoveTaxonomy,
}: SidebarProps) {
  const [addingKind, setAddingKind] = useState<TaxonomyKind | null>(null);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{
    kind: TaxonomyKind;
    from: string;
    to: string;
  } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<{
    kind: TaxonomyKind;
    name: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const submitAdd = async () => {
    const trimmed = newName.trim();
    if (!addingKind || !trimmed || isBusy) return;
    setIsBusy(true);
    try {
      await onAddTaxonomy(addingKind, trimmed);
      setNewName("");
      setAddingKind(null);
    } finally {
      setIsBusy(false);
    }
  };

  const submitRename = async () => {
    if (!editing || !editing.to.trim() || isBusy) return;
    setIsBusy(true);
    try {
      await onRenameTaxonomy(editing.kind, editing.from, editing.to.trim());
      setEditing(null);
    } finally {
      setIsBusy(false);
    }
  };

  const submitRemove = async (kind: TaxonomyKind, name: string) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await onRemoveTaxonomy(kind, name);
      setConfirmRemove(null);
    } finally {
      setIsBusy(false);
    }
  };

  const renderTaxonomySection = (
    kind: TaxonomyKind,
    title: string,
    itemsList: string[],
    selectedValue: string | null,
    counts: Record<string, number>,
    onSelect: (name: string) => void
  ) => (
    <div className="space-y-1">
      <div className="px-2.5 flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          {title}
        </p>
        <button
          type="button"
          onClick={() => {
            setAddingKind((prev) => (prev === kind ? null : kind));
            setNewName("");
            setEditing(null);
            setConfirmRemove(null);
          }}
          aria-label={kind === "category" ? "Nova categoria" : "Nova coleção"}
          title={kind === "category" ? "Criar categoria" : "Criar coleção"}
          className="p-1 rounded-md text-zinc-400 hover:text-indigo-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {addingKind === kind && (
        <div className="px-2 py-1.5 flex items-center gap-1">
          <input
            type="text"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitAdd();
              } else if (e.key === "Escape") {
                setAddingKind(null);
                setNewName("");
              }
            }}
            placeholder={kind === "category" ? "Nome da categoria..." : "Nome da coleção..."}
            className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg border border-indigo-500/50 bg-white dark:bg-zinc-900 focus:outline-none"
          />
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void submitAdd()}
            aria-label={
              kind === "category" ? "Salvar nova categoria" : "Salvar nova coleção"
            }
            className="p-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
          >
            <Check className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingKind(null);
              setNewName("");
            }}
            aria-label="Cancelar"
            className="p-1 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {itemsList.map((name) => {
        const isEditing = editing?.kind === kind && editing.from === name;
        const isConfirmingRemove =
          confirmRemove?.kind === kind && confirmRemove.name === name;
        const isSelected = selectedValue === name;

        if (isEditing) {
          return (
            <div key={name} className="px-2 py-1 flex items-center gap-1">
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
                aria-label={`Novo nome para ${name}`}
                className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg border border-indigo-500/50 bg-white dark:bg-zinc-900 focus:outline-none"
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void submitRename()}
                aria-label={`Confirmar renomeação de ${name}`}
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
          );
        }

        if (isConfirmingRemove) {
          return (
            <div
              key={name}
              className="px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center justify-between gap-2 text-xs"
            >
              <span className="truncate text-red-500 dark:text-red-300 font-medium">
                Remover "{name}"?
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void submitRemove(kind, name)}
                  aria-label={`Confirmar remoção de ${name}`}
                  className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer"
                >
                  Sim
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRemove(null)}
                  className="px-1.5 py-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Não
                </button>
              </div>
            </div>
          );
        }

        return (
          <div
            key={name}
            className={`group flex items-center justify-between rounded-lg pr-1.5 ${
              isSelected
                ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
            }`}
          >
            <button
              type="button"
              onClick={() => onSelect(name)}
              className="flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 text-sm text-left cursor-pointer"
            >
              {kind === "collection" && (
                <FolderKanban className="w-3.5 h-3.5 opacity-70 shrink-0" />
              )}
              <span className="truncate">{name}</span>
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 mr-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditing({ kind, from: name, to: name });
                    setConfirmRemove(null);
                  }}
                  aria-label={`Renomear ${name}`}
                  title={`Renomear ${name}`}
                  className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmRemove({ kind, name });
                    setEditing(null);
                  }}
                  aria-label={`Remover ${name}`}
                  title={`Remover ${name}`}
                  className="p-1 rounded hover:bg-red-500/15 text-zinc-500 hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <span className="text-xs opacity-60 px-1.5">{counts[name] ?? 0}</span>
            </div>
          </div>
        );
      })}
    </div>
  );

  const isAllSelected =
    !onlyFavorites && !selectedCategory && !selectedCollection && !selectedStack;

  return (
    <aside className="w-64 shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 p-4 space-y-6 overflow-y-auto">
      {/* Library quick views */}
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

      {renderTaxonomySection(
        "category",
        "Categorias",
        taxonomies.categories,
        selectedCategory,
        categoryCounts,
        onSelectCategory
      )}

      {renderTaxonomySection(
        "collection",
        "Coleções / Projetos",
        taxonomies.collections,
        selectedCollection,
        collectionCounts,
        onSelectCollection
      )}

      {/* Stack & Dependencies */}
      {stackOptions.length > 0 && (
        <div className="space-y-1">
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Stack & Dependências
          </p>
          {stackOptions.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectStack(item.key)}
              className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-sm cursor-pointer ${
                selectedStack === item.key
                  ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Package className="w-3.5 h-3.5 opacity-60 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              <span className="text-xs opacity-60 shrink-0">{item.count}</span>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}
