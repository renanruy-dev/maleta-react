import React, { useEffect, useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";

export type DeleteConfirmTarget =
  | { kind: "components"; slugs: string[]; label: string }
  | { kind: "project"; name: string; linkedCount: number }
  | { kind: "subfolder"; name: string; linkedCount: number }
  | { kind: "tag"; name: string; linkedCount: number };

export interface DeleteConfirmModalProps {
  target: DeleteConfirmTarget | null;
  isSubmitting: boolean;
  optimizedMode: boolean;
  onCancel: () => void;
  onConfirm: (deleteLinkedComponents: boolean) => void;
}

export function DeleteConfirmModal({
  target,
  isSubmitting,
  optimizedMode,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  const [deleteLinked, setDeleteLinked] = useState(false);

  useEffect(() => {
    setDeleteLinked(false);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [target, onCancel]);

  if (!target) return null;

  const isTaxonomy =
    target.kind === "project" ||
    target.kind === "subfolder" ||
    target.kind === "tag";

  const title =
    target.kind === "components"
      ? target.slugs.length > 1
        ? `Excluir ${target.slugs.length} Componentes`
        : "Excluir Componente"
      : target.kind === "project"
        ? "Excluir Projeto"
        : target.kind === "subfolder"
          ? "Excluir Subpasta"
          : "Excluir Tag";

  return (
    <div
      className={`fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-6 ${
        optimizedMode ? "" : "animate-vault-backdrop"
      }`}
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4 shadow-2xl ${
          optimizedMode ? "" : "animate-vault-modal"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-bold text-red-500 flex items-center gap-2">
            <Trash2 className="w-4 h-4" />
            <span>{title}</span>
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar confirmação"
            className="p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          {target.kind === "components" ? (
            <>
              Tem certeza que deseja excluir{" "}
              <strong>{target.label}</strong>? Você terá 10 segundos para
              desfazer antes da remoção definitiva do disco.
            </>
          ) : target.kind === "project" ? (
            <>
              Tem certeza que deseja excluir o projeto{" "}
              <strong>{target.name}</strong> (incluindo suas subpastas)?
            </>
          ) : target.kind === "subfolder" ? (
            <>
              Tem certeza que deseja excluir a subpasta{" "}
              <strong>{target.name.replace("/", " / ")}</strong>?
            </>
          ) : (
            <>
              Tem certeza que deseja excluir a tag{" "}
              <strong>#{target.name}</strong>?
            </>
          )}
        </p>

        {isTaxonomy && (
          <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={deleteLinked}
                onChange={(e) => setDeleteLinked(e.target.checked)}
                className="mt-0.5 rounded border-zinc-400 text-red-600 focus:ring-red-500"
              />
              <span className="font-medium text-zinc-800 dark:text-zinc-200">
                Deseja apagar os componentes vinculados?{" "}
                <span className="text-zinc-500 font-normal">
                  ({target.linkedCount}{" "}
                  {target.linkedCount === 1 ? "componente" : "componentes"})
                </span>
              </span>
            </label>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>
                {deleteLinked
                  ? "Os componentes vinculados também serão apagados (com opção de desfazer em 10s)."
                  : "Se desmarcado, os componentes permanecem no sistema e serão apenas desvinculados."}
              </span>
            </p>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onConfirm(deleteLinked)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white cursor-pointer"
          >
            {isSubmitting ? "Excluindo..." : "Confirmar Exclusão"}
          </button>
        </div>
      </div>
    </div>
  );
}
