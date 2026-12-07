import React, { useState } from "react";
import { Sparkles } from "lucide-react";

export interface ActionButtonProps {
  label?: string;
  variant?: "primary" | "secondary";
  externalClicks?: number;
}

export default function ActionButton({
  label = "Testar Componente",
  variant = "primary",
  externalClicks,
}: ActionButtonProps) {
  const [clicks, setClicks] = useState<number>(0);
  const count = externalClicks ?? clicks;

  const styles =
    variant === "primary"
      ? "bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-500/25 border border-indigo-400/30"
      : "bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-700";

  return (
    <button
      type="button"
      onClick={() => setClicks((prev) => prev + 1)}
      className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-95 cursor-pointer ${styles}`}
    >
      <Sparkles className="w-4 h-4" />
      <span>{label}</span>
      {count > 0 && (
        <span className="px-2 py-0.5 text-xs rounded-full bg-black/25 font-mono">
          {count}
        </span>
      )}
    </button>
  );
}
