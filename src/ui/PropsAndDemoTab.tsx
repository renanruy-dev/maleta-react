import React, { useEffect, useState } from "react";
import { Check, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import type { ComponentRecord } from "../shared/types";

export interface PropsAndDemoTabProps {
  component: ComponentRecord;
  onSaved: (updated: ComponentRecord) => void;
}

type PropValueKind = "string" | "number" | "boolean";

function buildPreviewTemplate(entryFile: string): string {
  const importPath = "./" + entryFile.replace(/\.(tsx|jsx|ts|js)$/i, "");
  return `import React from "react";
import Component from "${importPath}";

export interface PreviewProps {
  isAutoDemo?: boolean;
  customProps?: Record<string, unknown>;
}

export default function Preview({ isAutoDemo = false, customProps }: PreviewProps) {
  return (
    <div className="p-6 flex items-center justify-center">
      <Component {...customProps} data-autodemo={isAutoDemo} />
    </div>
  );
}
`;
}

export function PropsAndDemoTab({ component, onSaved }: PropsAndDemoTabProps) {
  const initialPreviewName = component.meta.previewFile && component.meta.previewFile in component.files
    ? component.meta.previewFile
    : "Preview.tsx" in component.files
      ? "Preview.tsx"
      : "Preview.jsx" in component.files
        ? "Preview.jsx"
        : null;

  const [propsObj, setPropsObj] = useState<Record<string, unknown>>(
    component.meta.defaultProps ?? {}
  );
  const [propsJsonText, setPropsJsonText] = useState<string>(() =>
    JSON.stringify(component.meta.defaultProps ?? {}, null, 2)
  );
  const [jsonError, setJsonError] = useState<string | null>(null);

  const [newPropKey, setNewPropKey] = useState("");
  const [newPropType, setNewPropType] = useState<PropValueKind>("string");
  const [newPropVal, setNewPropVal] = useState("");

  const [previewFileName, setPreviewFileName] = useState<string | null>(
    initialPreviewName
  );
  const [previewCode, setPreviewCode] = useState<string>(
    initialPreviewName ? component.files[initialPreviewName] ?? "" : ""
  );

  const [isSaving, setIsSaving] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saved">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const pName =
      component.meta.previewFile && component.meta.previewFile in component.files
        ? component.meta.previewFile
        : "Preview.tsx" in component.files
          ? "Preview.tsx"
          : "Preview.jsx" in component.files
            ? "Preview.jsx"
            : null;
    const nextProps = component.meta.defaultProps ?? {};
    setPropsObj(nextProps);
    setPropsJsonText(JSON.stringify(nextProps, null, 2));
    setJsonError(null);
    setPreviewFileName(pName);
    setPreviewCode(pName ? component.files[pName] ?? "" : "");
    setErrorMsg(null);
  }, [component]);

  const syncProps = (next: Record<string, unknown>) => {
    setPropsObj(next);
    setPropsJsonText(JSON.stringify(next, null, 2));
    setJsonError(null);
  };

  const handleJsonChange = (text: string) => {
    setPropsJsonText(text);
    try {
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setJsonError("defaultProps deve ser um objeto JSON válido.");
        return;
      }
      setPropsObj(parsed as Record<string, unknown>);
      setJsonError(null);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "JSON inválido");
    }
  };

  const handleAddProp = () => {
    const key = newPropKey.trim();
    if (!key) return;
    let parsedVal: unknown = newPropVal;
    if (newPropType === "number") {
      const num = Number(newPropVal);
      parsedVal = Number.isFinite(num) ? num : 0;
    } else if (newPropType === "boolean") {
      parsedVal = newPropVal === "true";
    }
    syncProps({ ...propsObj, [key]: parsedVal });
    setNewPropKey("");
    setNewPropVal("");
  };

  const handleCreatePreview = () => {
    setPreviewFileName("Preview.tsx");
    setPreviewCode(buildPreviewTemplate(component.meta.entryFile));
  };

  const handleRemovePreview = () => {
    setPreviewFileName(null);
    setPreviewCode("");
  };

  const handlePreviewKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const updated = previewCode.slice(0, start) + "  " + previewCode.slice(end);
      setPreviewCode(updated);
      requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  };

  const handleSave = async () => {
    if (jsonError) {
      setErrorMsg(`Corrija o JSON de defaultProps antes de salvar: ${jsonError}`);
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      const nextFiles = { ...component.files };
      if (previewFileName) {
        nextFiles[previewFileName] = previewCode;
      } else {
        delete nextFiles["Preview.tsx"];
        delete nextFiles["Preview.jsx"];
      }

      const res = await fetch(
        `/api/components/${encodeURIComponent(component.meta.slug)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: component.meta.name,
            description: component.meta.description,
            category: component.meta.category,
            tags: component.meta.tags,
            collections: component.meta.collections,
            favorite: component.meta.favorite,
            entryFile: component.meta.entryFile,
            previewFile: previewFileName ?? "",
            staticHoverOnly: component.meta.staticHoverOnly,
            defaultPreviewBg: component.meta.defaultPreviewBg,
            defaultProps: propsObj,
            prompt: component.prompt,
            files: nextFiles,
          }),
        }
      );

      const data = (await res.json()) as ComponentRecord & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || `Falha ao salvar (${res.status})`);
        return;
      }

      setSaveState("saved");
      window.setTimeout(() => setSaveState("idle"), 2000);
      onSaved(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao salvar alterações.");
    } finally {
      setIsSaving(false);
    }
  };

  const propEntries = Object.entries(propsObj);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Ajuste <code>defaultProps</code> e o arquivo <code>Preview.tsx</code> para testar
          variações no palco e personalizar o <code>AutoDemo</code> do card.
        </p>

        <button
          type="button"
          disabled={isSaving || Boolean(jsonError)}
          onClick={() => void handleSave()}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
            saveState === "saved"
              ? "bg-emerald-600 text-white"
              : "bg-indigo-600 hover:bg-indigo-500 text-white"
          }`}
        >
          {saveState === "saved" ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Salvo e palco recarregado!</span>
            </>
          ) : (
            <>
              <RefreshCw className={`w-3.5 h-3.5 ${isSaving ? "animate-spin" : ""}`} />
              <span>{isSaving ? "Salvando..." : "Salvar & Recarregar Palco"}</span>
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 dark:text-red-300 text-xs">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left: defaultProps Editor */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              defaultProps
            </h4>
            <span className="text-[11px] text-zinc-400">
              {propEntries.length} {propEntries.length === 1 ? "prop" : "props"}
            </span>
          </div>

          {propEntries.length > 0 && (
            <div className="space-y-2">
              {propEntries.map(([key, val]) => (
                <div
                  key={key}
                  className="flex items-center gap-2 text-xs bg-white dark:bg-zinc-950 p-2 rounded-lg border border-zinc-200 dark:border-zinc-800"
                >
                  <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-300 min-w-24 truncate">
                    {key}
                  </span>

                  {typeof val === "boolean" ? (
                    <label className="flex items-center gap-2 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={val}
                        onChange={(e) =>
                          syncProps({ ...propsObj, [key]: e.target.checked })
                        }
                      />
                      <span>{val ? "true" : "false"}</span>
                    </label>
                  ) : typeof val === "number" ? (
                    <input
                      type="number"
                      aria-label={`Valor de ${key}`}
                      value={val}
                      onChange={(e) =>
                        syncProps({ ...propsObj, [key]: Number(e.target.value) })
                      }
                      className="flex-1 min-w-0 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 font-mono"
                    />
                  ) : typeof val === "string" ? (
                    <input
                      type="text"
                      aria-label={`Valor de ${key}`}
                      value={val}
                      onChange={(e) =>
                        syncProps({ ...propsObj, [key]: e.target.value })
                      }
                      className="flex-1 min-w-0 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900"
                    />
                  ) : (
                    <span className="flex-1 truncate font-mono opacity-75">
                      {JSON.stringify(val)}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...propsObj };
                      delete next[key];
                      syncProps(next);
                    }}
                    aria-label={`Remover prop ${key}`}
                    className="p-1 rounded text-zinc-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Add new prop row */}
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <input
              type="text"
              value={newPropKey}
              onChange={(e) => setNewPropKey(e.target.value)}
              placeholder="Nome da prop"
              className="w-28 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
            />
            <select
              aria-label="Tipo da nova prop"
              value={newPropType}
              onChange={(e) => setNewPropType(e.target.value as PropValueKind)}
              className="px-2 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
            >
              <option value="string">texto</option>
              <option value="number">número</option>
              <option value="boolean">boolean</option>
            </select>
            {newPropType === "boolean" ? (
              <select
                value={newPropVal === "true" ? "true" : "false"}
                onChange={(e) => setNewPropVal(e.target.value)}
                className="flex-1 min-w-20 px-2 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : (
              <input
                type={newPropType === "number" ? "number" : "text"}
                value={newPropVal}
                onChange={(e) => setNewPropVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddProp();
                  }
                }}
                placeholder="Valor"
                className="flex-1 min-w-24 px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950"
              />
            )}
            <button
              type="button"
              onClick={handleAddProp}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Prop
            </button>
          </div>

          {/* Raw JSON editor */}
          <div>
            <label className="block text-[11px] font-medium text-zinc-500 mb-1">
              JSON (<code>meta.json → defaultProps</code>)
            </label>
            <textarea
              rows={5}
              value={propsJsonText}
              onChange={(e) => handleJsonChange(e.target.value)}
              spellCheck={false}
              aria-label="JSON de defaultProps"
              className="w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            {jsonError && (
              <p className="text-[11px] text-red-500 mt-1">{jsonError}</p>
            )}
          </div>
        </div>

        {/* Right: Preview.tsx Editor */}
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              <span>{previewFileName ?? "Preview.tsx (Auto-Demo)"}</span>
            </h4>
            {previewFileName && (
              <button
                type="button"
                onClick={handleRemovePreview}
                className="text-[11px] px-2 py-1 rounded-md border border-red-500/30 text-red-500 hover:bg-red-500/10 cursor-pointer"
              >
                Remover {previewFileName}
              </button>
            )}
          </div>

          {previewFileName ? (
            <textarea
              rows={12}
              value={previewCode}
              onChange={(e) => setPreviewCode(e.target.value)}
              onKeyDown={handlePreviewKeyDown}
              spellCheck={false}
              aria-label={`Código de ${previewFileName}`}
              className="flex-1 min-h-[240px] w-full p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-zinc-100 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          ) : (
            <div className="flex-1 min-h-[240px] rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-6 flex flex-col items-center justify-center text-center gap-3">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
                Este componente ainda não possui <code>Preview.tsx</code>. Crie um
                wrapper para definir props de exemplo ou animações de Auto-Demo no hover
                do card.
              </p>
              <button
                type="button"
                onClick={handleCreatePreview}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Criar Preview.tsx (Auto-Demo)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
