import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Layers, Sparkles, Terminal } from "lucide-react";
import { cn } from "@/lib/utils";

export interface HeroSaasMotionProps {
  badge?: string;
  headline?: string;
  activeTab?: number;
}

const TABS = [
  {
    id: 0,
    label: "Edge Runtime",
    latency: "14ms",
    snippet: "export const runtime = 'edge';\n// Zero cold start active",
  },
  {
    id: 1,
    label: "Live Preview",
    latency: "4ms",
    snippet: "<SandboxView slug=\"hero-saas-motion\" />\n// JIT Tailwind + ESM ready",
  },
];

export default function HeroSaasMotion({
  badge = "Arquitetura v2.4 disponível",
  headline = "Construa interfaces vibrantes em escala desktop real",
  activeTab,
}: HeroSaasMotionProps) {
  const [selectedTab, setSelectedTab] = useState(0);
  const currentTab = activeTab ?? selectedTab;
  const activeItem = TABS[currentTab % TABS.length];

  return (
    <section className="w-full max-w-5xl mx-auto p-8">
      <div className="grid grid-cols-1 md:grid-cols-[1.2fr_0.8fr] gap-8 items-center rounded-3xl border border-fuchsia-500/30 bg-fuchsia-950/60 dark:bg-fuchsia-950/60 p-8 shadow-2xl">
        <div className="space-y-5 text-left">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-400/15 border border-cyan-400/30 text-cyan-300 text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{badge}</span>
          </div>

          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-cyan-400 via-fuchsia-400 to-amber-300 bg-clip-text text-transparent">
            {headline}
          </h1>

          <p className="text-sm text-zinc-200 dark:text-zinc-300 leading-relaxed">
            Seção hero responsiva em duas colunas com classes JIT dinâmicas, transições via
            Framer Motion e utilitário compartilhado cn().
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {TABS.map((tab, idx) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedTab(idx)}
                className={cn(
                  "px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2",
                  currentTab % TABS.length === idx
                    ? "bg-cyan-400 text-zinc-950 shadow-lg shadow-cyan-400/25"
                    : "bg-white/10 text-zinc-200 hover:bg-white/20"
                )}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-white/15 bg-zinc-950/90 p-5 text-zinc-100 space-y-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="flex items-center gap-1.5 font-mono">
              <Terminal className="w-3.5 h-3.5 text-fuchsia-400" />
              {activeItem.label}
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono">
              {activeItem.latency}
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.pre
              key={activeItem.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="p-3.5 rounded-xl bg-black/50 border border-white/10 text-xs font-mono text-cyan-200 overflow-x-auto"
            >
              <code>{activeItem.snippet}</code>
            </motion.pre>
          </AnimatePresence>

          <div className="flex items-center justify-between text-xs text-amber-300 font-medium pt-1">
            <span>Pronto para produção</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </div>
      </div>
    </section>
  );
}
