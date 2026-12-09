import React, { useCallback, useEffect, useRef, useState } from "react";
import tailwindBrowserUrl from "@tailwindcss/browser?url";
import type { ComponentRecord, PreviewBackground } from "../shared/types";
import {
  AUTO_CAPTURE_DONE_MSG,
  CAPTURE_HEIGHT,
  CAPTURE_REQUEST_MSG,
  CAPTURE_RESULT_MSG,
  CAPTURE_WIDTH,
  THUMBNAIL_LAYOUT_VERSION,
  captureElementToWebp,
  uploadThumbnail,
} from "../lib/thumbnail";
import { loadComponentRuntime } from "./runtime-bundler";

function isTransparentBox(el: HTMLElement): boolean {
  const style = window.getComputedStyle(el);
  const bg = style.backgroundColor;
  const hasBg = Boolean(bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)");
  const hasBgImage = Boolean(style.backgroundImage && style.backgroundImage !== "none");
  const hasBorder =
    parseFloat(style.borderTopWidth) > 0 ||
    parseFloat(style.borderRightWidth) > 0 ||
    parseFloat(style.borderBottomWidth) > 0 ||
    parseFloat(style.borderLeftWidth) > 0;
  const hasShadow = Boolean(style.boxShadow && style.boxShadow !== "none");
  return !hasBg && !hasBgImage && !hasBorder && !hasShadow;
}

function findVisualTargetElement(container: HTMLElement): HTMLElement {
  let current: HTMLElement = container;
  while (current.children.length === 1) {
    const onlyChild = current.children[0];
    if (!(onlyChild instanceof HTMLElement)) break;
    const hasDirectText = Array.from(current.childNodes).some(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent?.trim().length ?? 0) > 0
    );
    if (hasDirectText) break;
    if (current !== container && !isTransparentBox(current)) break;
    current = onlyChild;
  }
  return current;
}

type SandboxMode = "interactive" | "autodemo" | "capture";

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
  onRuntimeError?: (error: Error) => void;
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
    this.props.onRuntimeError?.(error);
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
  const rawMode = params.get("mode");
  const mode: SandboxMode =
    rawMode === "autodemo"
      ? "autodemo"
      : rawMode === "capture"
        ? "capture"
        : "interactive";
  const bg = (params.get("bg") as PreviewBackground) || "dark";
  const isDark = bg === "dark";

  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageContentRef = useRef<HTMLDivElement | null>(null);
  const autoCapturedRef = useRef(false);
  const fitScaleRef = useRef(1);
  const [fitScale, setFitScale] = useState(1);

  const [record, setRecord] = useState<ComponentRecord | null>(null);
  const [LoadedComp, setLoadedComp] =
    useState<React.ComponentType<Record<string, unknown>> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const recomputeFitScale = useCallback(() => {
    if (mode !== "capture" && mode !== "autodemo") return;
    const contentEl = stageContentRef.current;
    if (!contentEl) return;

    const targetEl = findVisualTargetElement(contentEl);
    const rect = targetEl.getBoundingClientRect();
    const prevScale = fitScaleRef.current || 1;
    const naturalW = rect.width / prevScale;
    const naturalH = rect.height / prevScale;
    if (naturalW <= 0 || naturalH <= 0) return;

    const targetW = CAPTURE_WIDTH * 0.8;
    const targetH = CAPTURE_HEIGHT * 0.76;
    const rawScale = Math.min(targetW / naturalW, targetH / naturalH);
    const clamped = Math.min(3.0, Math.max(0.5, rawScale));
    const rounded = Math.round(clamped * 1000) / 1000;

    if (Math.abs(rounded - fitScaleRef.current) > 0.01) {
      fitScaleRef.current = rounded;
      setFitScale(rounded);
    }
  }, [mode]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    document.body.style.backgroundColor = isDark ? "#09090b" : "#ffffff";
    document.body.style.color = isDark ? "#f4f4f5" : "#18181b";

    if (mode === "autodemo" || mode === "capture") {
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

    autoCapturedRef.current = false;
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
        if (mode === "capture" && window.parent !== window) {
          window.parent.postMessage(
            {
              type: AUTO_CAPTURE_DONE_MSG,
              slug,
              ok: false,
              error: message,
            },
            window.location.origin
          );
        }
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
  }, [slug, mode]);

  // Keep dynamic fit-scale synchronized in card/autodemo modes as styles & fonts settle
  useEffect(() => {
    if ((mode !== "capture" && mode !== "autodemo") || !LoadedComp) {
      fitScaleRef.current = 1;
      setFitScale(1);
      return;
    }

    recomputeFitScale();
    const t1 = window.setTimeout(recomputeFitScale, 80);
    const t2 = window.setTimeout(recomputeFitScale, 300);

    let resizeObs: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && stageContentRef.current) {
      resizeObs = new ResizeObserver(() => recomputeFitScale());
      resizeObs.observe(stageContentRef.current);
    }

    const styleObs = new MutationObserver(() => {
      requestAnimationFrame(() => recomputeFitScale());
    });
    styleObs.observe(document.head, { childList: true, subtree: true });

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      resizeObs?.disconnect();
      styleObs.disconnect();
    };
  }, [mode, LoadedComp, recomputeFitScale]);

  // Manual capture listener via same-origin postMessage from Modal stage
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as { type?: string; requestId?: string } | null;
      if (!payload || payload.type !== CAPTURE_REQUEST_MSG || !payload.requestId) return;

      const replyTarget = event.source as Window | null;
      try {
        const el = stageRef.current;
        if (!el) {
          throw new Error("Palco de preview não disponível para captura.");
        }
        const width = el.clientWidth || window.innerWidth || CAPTURE_WIDTH;
        const height = el.clientHeight || window.innerHeight || CAPTURE_HEIGHT;
        const dataUrl = await captureElementToWebp(el, {
          width,
          height,
          backgroundColor: isDark ? "#09090b" : "#ffffff",
        });
        const capturedBg: PreviewBackground = isDark ? "dark" : "light";
        const uploaded = await uploadThumbnail(slug, dataUrl, capturedBg);
        replyTarget?.postMessage(
          {
            type: CAPTURE_RESULT_MSG,
            requestId: payload.requestId,
            ok: true,
            slug,
            updatedAt: uploaded.updatedAt,
            thumbnailUpdatedAt: uploaded.thumbnailUpdatedAt,
            capturedPreviewBg: capturedBg,
          },
          window.location.origin
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        reportClientErrorOnce(`SANDBOX:capture:${slug}`, message);
        replyTarget?.postMessage(
          {
            type: CAPTURE_RESULT_MSG,
            requestId: payload.requestId,
            ok: false,
            slug,
            error: message,
          },
          window.location.origin
        );
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [slug, isDark]);

  // Automatic background capture when mounted in ?mode=capture
  useEffect(() => {
    if (mode !== "capture" || !LoadedComp || !record || autoCapturedRef.current) {
      return;
    }
    autoCapturedRef.current = true;
    let cancelled = false;

    const runAutoCapture = async () => {
      try {
        if ("fonts" in document) {
          await document.fonts.ready.catch(() => undefined);
        }
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
        await new Promise<void>((resolve) => window.setTimeout(resolve, 450));
        recomputeFitScale();
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );

        if (cancelled) return;
        const el = stageRef.current;
        if (!el) {
          throw new Error("Palco oculto não disponível para captura automática.");
        }

        const dataUrl = await captureElementToWebp(el, {
          width: CAPTURE_WIDTH,
          height: CAPTURE_HEIGHT,
          backgroundColor: isDark ? "#09090b" : "#ffffff",
        });
        const capturedBg: PreviewBackground = isDark ? "dark" : "light";
        const uploaded = await uploadThumbnail(slug, dataUrl, capturedBg);
        if (!cancelled && window.parent !== window) {
          window.parent.postMessage(
            {
              type: AUTO_CAPTURE_DONE_MSG,
              slug,
              ok: true,
              updatedAt: uploaded.updatedAt,
              thumbnailUpdatedAt: uploaded.thumbnailUpdatedAt,
              thumbnailVersion: THUMBNAIL_LAYOUT_VERSION,
              capturedPreviewBg: capturedBg,
            },
            window.location.origin
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        reportClientErrorOnce(`SANDBOX:auto-capture:${slug}`, message);
        if (!cancelled && window.parent !== window) {
          window.parent.postMessage(
            {
              type: AUTO_CAPTURE_DONE_MSG,
              slug,
              ok: false,
              error: message,
            },
            window.location.origin
          );
        }
      }
    };

    void runAutoCapture();
    return () => {
      cancelled = true;
    };
  }, [mode, LoadedComp, record, slug, isDark, recomputeFitScale]);

  const stageClass =
    mode === "capture"
      ? `${isDark ? "dark bg-zinc-950 text-zinc-100" : "bg-white text-zinc-900"} w-[1280px] h-[800px] overflow-hidden flex items-center justify-center pointer-events-none select-none`
      : `${isDark ? "dark bg-zinc-950 text-zinc-100" : "bg-white text-zinc-900"} min-h-screen w-full flex items-center justify-center ${
          mode === "autodemo" ? "pointer-events-none select-none overflow-hidden" : ""
        }`;

  return (
    <div ref={stageRef} className={stageClass}>
      <SandboxErrorBoundary
        key={`${slug}-${record?.meta.updatedAt ?? "init"}`}
        slug={slug}
        onRuntimeError={(err) => {
          if (mode === "capture" && window.parent !== window) {
            window.parent.postMessage(
              {
                type: AUTO_CAPTURE_DONE_MSG,
                slug,
                ok: false,
                error: err.message,
              },
              window.location.origin
            );
          }
        }}
      >
        {loadError ? (
          <div className="p-4 m-4 max-w-xl rounded-xl border border-red-500/40 bg-red-950/60 text-red-200 text-xs font-mono">
            <div className="font-semibold mb-1">Erro ao compilar componente ({slug})</div>
            <div className="whitespace-pre-wrap break-words">{loadError}</div>
          </div>
        ) : LoadedComp && record ? (
          <div
            ref={stageContentRef}
            className="w-full flex items-center justify-center"
            style={
              mode === "capture" || mode === "autodemo"
                ? {
                    transform: `scale(${fitScale})`,
                    transformOrigin: "center center",
                  }
                : undefined
            }
          >
            {record.meta.previewFile ? (
              <LoadedComp
                isAutoDemo={mode === "autodemo"}
                customProps={record.meta.defaultProps}
              />
            ) : (
              <LoadedComp {...record.meta.defaultProps} />
            )}
          </div>
        ) : (
          <div className="text-xs opacity-50">Carregando preview...</div>
        )}
      </SandboxErrorBoundary>
    </div>
  );
}
