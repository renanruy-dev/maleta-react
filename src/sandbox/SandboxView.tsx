import React, { useEffect, useState } from "react";
import tailwindBrowserUrl from "@tailwindcss/browser?url";
import type { ComponentRecord, PreviewBackground } from "../shared/types";
import { loadComponentRuntime } from "./runtime-bundler";

const reportedClientErrors = new Set<string>();

function reportClientErrorOnce(source: string, message: string, details?: string): void {
  const key = `${source}::${message}`;
  if (reportedClientErrors.has(key)) return;
  reportedClientErrors.add(key);

  fetch("/api/logs/client-error", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source, message, details }),
  }).catch(() => undefined);
}

let tailwindRuntimePromise: Promise<void> | null = null;

function ensureTailwindRuntime(): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();

  if (!document.querySelector('style[data-vault-tw-config="true"]')) {
    const configStyle = document.createElement("style");
    configStyle.setAttribute("type", "text/tailwindcss");
    configStyle.dataset.vaultTwConfig = "true";
    configStyle.textContent = "@custom-variant dark (&:where(.dark, .dark *));";
    document.head.appendChild(configStyle);
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[data-vault-tw-runtime="true"]'
  );
  if (existingScript) {
    return tailwindRuntimePromise ?? Promise.resolve();
  }

  tailwindRuntimePromise = new Promise<void>((resolve) => {
    const script = document.createElement("script");
    script.src = tailwindBrowserUrl;
    script.dataset.vaultTwRuntime = "true";
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });

  return tailwindRuntimePromise;
}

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
    reportClientErrorOnce(`SANDBOX:${this.props.slug}`, error.message, error.stack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="p-4 m-4 max-w-xl rounded-xl border border-red-500/40 bg-red-950/60 text-red-200 text-xs font-mono">
          <div className="font-semibold mb-1">Erro no Sandbox ({this.props.slug})</div>
          <div className="whitespace-pre-wrap break-words">{this.state.error.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function SandboxView({ slug }: { slug: string }) {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode") === "autodemo" ? "autodemo" : "interactive";
  const bg = (params.get("bg") as PreviewBackground) || "dark";
  const isDark = bg === "dark";

  const [record, setRecord] = useState<ComponentRecord | null>(null);
  const [LoadedComp, setLoadedComp] =
    useState<React.ComponentType<Record<string, unknown>> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    document.body.style.backgroundColor = isDark ? "#09090b" : "#ffffff";
    document.body.style.color = isDark ? "#f4f4f5" : "#18181b";

    if (mode === "autodemo") {
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    } else {
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    }
  }, [isDark, mode]);

  useEffect(() => {
    let active = true;
    let runtimeCleanup: (() => void) | null = null;
    const injectedStyles: HTMLStyleElement[] = [];

    setLoadError(null);
    setLoadedComp(null);

    fetch(`/api/components/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(async (data: ComponentRecord) => {
        if (!active) return;
        setRecord(data);

        const targetFile = data.meta.previewFile || data.meta.entryFile;
        const [, runtime] = await Promise.all([
          ensureTailwindRuntime(),
          loadComponentRuntime(data.files, targetFile),
        ]);

        if (!active) {
          runtime.cleanup();
          return;
        }

        runtimeCleanup = runtime.cleanup;

        for (const block of runtime.styles) {
          const styleEl = document.createElement("style");
          styleEl.dataset.vaultComponentStyle = block.fileName;
          styleEl.textContent = block.css;
          document.head.appendChild(styleEl);
          injectedStyles.push(styleEl);
        }

        setLoadedComp(() => runtime.Component);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : String(err);
        const stack = err instanceof Error ? err.stack : undefined;
        setLoadError(message);
        reportClientErrorOnce(`SANDBOX:${slug}`, message, stack);
      });

    return () => {
      active = false;
      if (runtimeCleanup) {
        runtimeCleanup();
      }
      for (const el of injectedStyles) {
        el.remove();
      }
    };
  }, [slug]);

  return (
    <div
      className={`${isDark ? "dark bg-zinc-950 text-zinc-100" : "bg-white text-zinc-900"} min-h-screen w-full flex items-center justify-center ${
        mode === "autodemo" ? "pointer-events-none select-none overflow-hidden" : ""
      }`}
    >
      <SandboxErrorBoundary
        key={`${slug}-${record?.meta.updatedAt ?? "init"}`}
        slug={slug}
      >
        {loadError ? (
          <div className="p-4 m-4 max-w-xl rounded-xl border border-red-500/40 bg-red-950/60 text-red-200 text-xs font-mono">
            <div className="font-semibold mb-1">Erro ao compilar componente ({slug})</div>
            <div className="whitespace-pre-wrap break-words">{loadError}</div>
          </div>
        ) : LoadedComp && record ? (
          record.meta.previewFile ? (
            <LoadedComp
              isAutoDemo={mode === "autodemo"}
              customProps={record.meta.defaultProps}
            />
          ) : (
            <LoadedComp {...record.meta.defaultProps} />
          )
        ) : (
          <div className="text-xs opacity-50">Carregando preview...</div>
        )}
      </SandboxErrorBoundary>
    </div>
  );
}
