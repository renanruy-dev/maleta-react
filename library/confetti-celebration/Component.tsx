import React, { useState } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import confetti from "canvas-confetti";
import { PartyPopper } from "lucide-react";

const pillVariants = cva(
  "inline-flex items-center gap-2 rounded-full font-semibold transition-all cursor-pointer select-none border",
  {
    variants: {
      intent: {
        celebrate:
          "bg-amber-500/20 text-amber-300 border-amber-400/40 hover:bg-amber-500/30 shadow-lg shadow-amber-500/15",
        subtle:
          "bg-emerald-500/15 text-emerald-300 border-emerald-400/30 hover:bg-emerald-500/25",
      },
      size: {
        md: "px-5 py-2.5 text-sm",
        lg: "px-6 py-3 text-base",
      },
    },
    defaultVariants: {
      intent: "celebrate",
      size: "md",
    },
  }
);

export interface ConfettiCelebrationProps
  extends VariantProps<typeof pillVariants> {
  label?: string;
  externalTriggers?: number;
}

export default function ConfettiCelebration({
  label = "Disparar Celebração",
  intent = "celebrate",
  size = "md",
  externalTriggers = 0,
}: ConfettiCelebrationProps) {
  const [clicks, setClicks] = useState(0);

  const fire = () => {
    setClicks((c) => c + 1);
    try {
      confetti({
        particleCount: 36,
        spread: 60,
        origin: { y: 0.65 },
      });
    } catch {
      // Ignore canvas errors in headless environments
    }
  };

  return (
    <div className="flex flex-col items-center gap-3 p-6 text-center">
      <button
        type="button"
        onClick={fire}
        className={pillVariants({ intent, size })}
      >
        <PartyPopper className="w-4 h-4" />
        <span>{label}</span>
      </button>
      <span className="text-xs font-mono opacity-75">
        Disparos: {clicks + externalTriggers}
      </span>
    </div>
  );
}
