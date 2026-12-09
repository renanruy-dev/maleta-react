import React, { useEffect, useRef } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import type { TrashSummary } from "../shared/types";

export interface UndoToastStackProps {
  items: TrashSummary[];
  onUndo: (trashId: string) => void;
  onExpire: (trashId: string) => void;
}

function formatTrashMessage(item: TrashSummary): string {
  if (item.kind === "components") {
    return `Excluído: ${item.label}.`;
  }
  const suffix =
    item.deletedComponentsCount > 0
      ? `${item.deletedComponentsCount} componente(s) apagado(s)`
      : `${item.unlinkedComponentsCount} componente(s) desvinculado(s)`;

  if (item.kind === "project") {
    return `Projeto "${item.label}" apagado (${suffix}).`;
  }
  if (item.kind === "subfolder") {
    return `Subpasta "${item.label.replace("/", " / ")}" apagada (${suffix}).`;
  }
  return `Tag "#${item.label}" apagada (${suffix}).`;
}

export function UndoToastStack({
  items,
  onUndo,
  onExpire,
}: UndoToastStackProps) {
  const timersRef = useRef<Map<string, number>>(new Map());
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    const activeIds = new Set(items.map((i) => i.trashId));

    for (const [id, timerId] of timersRef.current.entries()) {
      if (!activeIds.has(id)) {
        window.clearTimeout(timerId);
        timersRef.current.delete(id);
      }
    }

    for (const item of items) {
      if (!timersRef.current.has(item.trashId)) {
        const remaining = Math.max(0, item.expiresAt - Date.now());
        const timerId = window.setTimeout(() => {
          timersRef.current.delete(item.trashId);
          onExpireRef.current(item.trashId);
        }, remaining || 10_000);
        timersRef.current.set(item.trashId, timerId);
      }
    }
  }, [items]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timerId of timers.values()) {
        window.clearTimeout(timerId);
      }
      timers.clear();
    };
  }, []);

  if (items.length === 0) return null;

  const visible = items.slice(-3);

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[80] w-full max-w-lg px-4 flex flex-col gap-2 pointer-events-none">
      {visible.map((item) => (
        <div
          key={item.trashId}
          role="status"
          aria-live="polite"
          className="pointer-events-auto relative overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-2xl"
        >
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Trash2 className="w-4 h-4 text-red-500 shrink-0" />
              <p className="text-xs font-medium truncate">
                {formatTrashMessage(item)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUndo(item.trashId)}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Desfazer</span>
            </button>
          </div>
          <div className="h-1 w-full bg-zinc-200 dark:bg-zinc-800">
            <div className="h-full bg-indigo-500 animate-vault-countdown" />
          </div>
        </div>
      ))}
    </div>
  );
}
