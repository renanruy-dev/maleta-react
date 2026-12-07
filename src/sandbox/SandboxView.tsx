import React, { useEffect, useState } from "react";
import type { ComponentRecord, PreviewBackground } from "../shared/types";

interface SandboxErrorBoundaryProps {
  slug: string;
  children: React.ReactNode;
}

interface SandboxErrorBoundaryState {
  error: Error | null;
}

class SandboxErrorBoundary extends React.Component<
  SandboxErrorBoundaryProps,
  SandboxErrorBoundaryState
> {
  state: SandboxErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): SandboxErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    fetch("/api/logs/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: `SANDBOX:${this.props.slug}`,
        message: error.message,
        details: error.stack,
      }),
    }).catch(() => undefined);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="p-4 m-4 rounded-xl border border-red-500/40 bg-red-950/60 text-red-200 text-xs font-mono">
          <div className="font-semibold mb-1">Erro no Sandbox ({this.props.slug})</div>
          <div>{this.state.error.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Vite dynamic discovery of local library components for the foundation runtime
const libraryModules = import.meta.glob("/library/**/*.tsx");

export function SandboxView({ slug }: { slug: string }) {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode") === "autodemo" ? "autodemo" : "interactive";
  const bg = (params.get("bg") as PreviewBackground) || "dark";

  const [record, setRecord] = useState<ComponentRecord | null>(null);
  const [LoadedComp, setLoadedComp] = useState<React.ComponentType<Record<string, unknown>> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/components/${slug}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(async (data: ComponentRecord) => {
        if (!active) return;
        setRecord(data);

        const targetFile = data.meta.previewFile || data.meta.entryFile;
        const moduleKey = `/library/${slug}/${targetFile}`;
        const loader = libraryModules[moduleKey];

        if (!loader) {
          setLoadError(
            `Módulo base ${moduleKey} aguardando compilador dinâmico (próxima etapa do runtime multi-arquivo).`
          );
          return;
        }

        const mod = (await loader()) as { default?: React.ComponentType<Record<string, unknown>> };
        if (active && mod.default) {
          setLoadedComp(() => mod.default!);
        }
      })
      .catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const isDark = bg === "dark";

  return (
    <div
      className={`${isDark ? "dark bg-zinc-950 text-zinc-100" : "bg-white text-zinc-900"} min-h-screen w-full flex items-center justify-center ${
        mode === "autodemo" ? "pointer-events-none select-none" : ""
      }`}
    >
      <SandboxErrorBoundary slug={slug}>
        {loadError ? (
          <div className="p-4 text-xs opacity-75 font-mono text-center">{loadError}</div>
        ) : LoadedComp && record ? (
          <LoadedComp
            isAutoDemo={mode === "autodemo"}
            customProps={record.meta.defaultProps}
            {...(record.meta.previewFile ? {} : record.meta.defaultProps)}
          />
        ) : (
          <div className="text-xs opacity-50">Carregando preview...</div>
        )}
      </SandboxErrorBoundary>
    </div>
  );
}
