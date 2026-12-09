import React, { useEffect, useMemo, useState } from "react";
import { Check, Lock, Plus, Search, Tag, Trash2, X } from "lucide-react";
import type { TagFacet } from "../lib/catalog-filters";
import { tagKey } from "../lib/tags";

export interface TagsModalProps {
  open: boolean;
  optimizedMode: boolean;
  tagFacets: TagFacet[];
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  onCreateTag: (name: string) => Promise<void>;
  onRequestDeleteTag: (tag: string) => void;
  onClose: () => void;
}

export function TagsModal({
  open,
  optimizedMode,
  tagFacets,
  selectedTags,
  onToggleTag,
  onCreateTag,
  onRequestDeleteTag,
  onClose,
}: TagsModalProps) {
  const [newTagName, setNewTagName] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  const facetByKey = useMemo(() => {
    const map = new Map<string, TagFacet>();
    for (const f of tagFacets) {
      map.set(tagKey(f.tag), f);
    }
    return map;
  }, [tagFacets]);

  const selectedKeys = useMemo(
    () => new Set(selectedTags.map(tagKey)),
    [selectedTags]
  );

  const selectedList = useMemo(() => {
    return selectedTags.map((tag) => {
      const facet = facetByKey.get(tagKey(tag));
      return {
        tag: facet?.tag ?? tag,
        count: facet?.count ?? 0,
        locked: facet?.locked ?? false,
      };
    });
  }, [selectedTags, facetByKey]);

  const availableList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tagFacets
      .filter((f) => !selectedKeys.has(tagKey(f.tag)))
      .filter((f) => (!q ? true : f.tag.toLowerCase().includes(q)))
      .sort((a, b) =>
        a.tag.localeCompare(b.tag, "pt-BR", { sensitivity: "base" })
      );
  }, [tagFacets, selectedKeys, searchTerm]);

  if (!open) return null;

  const handleCreate = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed || isAdding) return;
    setErrorMsg(null);

    const existing = facetByKey.get(tagKey(trimmed));
    if (existing) {
      if (!selectedKeys.has(tagKey(existing.tag))) {
        onToggleTag(existing.tag);
      }
      setNewTagName("");
      return;
    }

    setIsAdding(true);
    try {
      await onCreateTag(trimmed);
      setNewTagName("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao criar tag.");
    } finally {
      setIsAdding(false);
    }
  };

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
        aria-label="Filtrar e gerenciar tags"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg max-h-[85vh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl flex flex-col overflow-hidden ${
          optimizedMode ? "" : "animate-vault-modal"
        }`}
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-bold">Filtrar & Gerenciar Tags</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de tags"
            className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 overflow-y-auto flex-1">
          {/* Create new tag */}
          <div className="flex gap-2">
            <input
              type="text"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCreate();
                }
              }}
              placeholder="Nova tag..."
              className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
            <button
              type="button"
              disabled={isAdding || !newTagName.trim()}
              onClick={() => void handleCreate()}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar</span>
            </button>
          </div>

          {errorMsg && (
            <p className="text-xs text-red-500 dark:text-red-400">{errorMsg}</p>
          )}

          {/* Quick search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar tag..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>

          {/* Selected section */}
          <div className="space-y-2 pt-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Selecionadas ({selectedList.length})
            </p>
            {selectedList.length === 0 ? (
              <p className="text-xs text-zinc-400">Nenhuma tag selecionada.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {selectedList.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => onToggleTag(item.tag)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>#{item.tag}</span>
                    <span className="opacity-75 text-[10px]">{item.count}</span>
                    <X className="w-3 h-3 opacity-80" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-zinc-200 dark:border-zinc-800 my-3" />

          {/* Available section */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Disponíveis ({availableList.length})
            </p>
            {availableList.length === 0 ? (
              <p className="text-xs text-zinc-400">Nenhuma tag disponível para o filtro.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {availableList.map((facet) => (
                  <div
                    key={facet.tag}
                    className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTag(facet.tag)}
                      className="px-2.5 py-1 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>#{facet.tag}</span>
                      <span className="text-[10px] text-zinc-400">{facet.count}</span>
                      {facet.locked && (
                        <span
                          title="Tag automática de Stack & Dependências (não excluível)"
                          className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400"
                        >
                          <Lock className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </button>
                    {!facet.locked && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestDeleteTag(facet.tag);
                        }}
                        aria-label={`Excluir tag ${facet.tag}`}
                        title={`Excluir tag ${facet.tag}`}
                        className="px-1.5 py-1 border-l border-zinc-200 dark:border-zinc-800 text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
