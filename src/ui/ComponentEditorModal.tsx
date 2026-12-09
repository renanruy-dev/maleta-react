import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  FileCode2,
  FilePlus2,
  Folder,
  FolderKanban,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { ComponentRecord, PreviewBackground } from "../shared/types";
import {
  buildProjectTree,
  isReservedStackAlias,
  normalizeProjectPath,
  tagKey,
} from "../lib/tags";

export interface ComponentEditorModalProps {
  mode: "create" | "edit";
  initialComponent?: ComponentRecord | null;
  availableTags: string[];
  availableProjects: string[];
  defaultPreviewBgSetting: PreviewBackground;
  optimizedMode: boolean;
  onClose: () => void;
  onSaved: (saved: ComponentRecord) => void;
}

const VALID_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js", ".css", ".module.css"];
const RESERVED_FILES = new Set(["meta.json", "prompt.md", "thumbnail.webp"]);

const DEFAULT_COMPONENT_CODE = `import React from "react";

export interface CustomComponentProps {
  title?: string;
}

export default function CustomComponent({
  title = "Novo Componente",
}: CustomComponentProps) {
  return (
    <div className="p-6 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 text-center">
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="text-xs opacity-75 mt-1">Edite o código em Component.tsx</p>
    </div>
  );
}
`;

const QUICK_FILE_PRESETS: Array<{ name: string; template: string }> = [
  {
    name: "Preview.tsx",
    template: `import React from "react";
import Component from "./Component";

export interface PreviewProps {
  isAutoDemo?: boolean;
  customProps?: Record<string, unknown>;
}

export default function Preview({ isAutoDemo, customProps }: PreviewProps) {
  return (
    <div className="p-6 flex items-center justify-center">
      <Component {...customProps} data-autodemo={isAutoDemo} />
    </div>
  );
}
`,
  },
  {
    name: "styles.css",
    template: `.custom-wrapper {
  padding: 16px;
  border-radius: 12px;
}
`,
  },
  {
    name: "Card.module.css",
    template: `.card {
  padding: 20px;
  border-radius: 16px;
}
`,
  },
  {
    name: "useHook.ts",
    template: `import { useState } from "react";

export function useToggle(initial = false) {
  const [active, setActive] = useState(initial);
  return { active, toggle: () => setActive((v) => !v) };
}
`,
  },
  {
    name: "data.ts",
    template: `export interface ItemData {
  id: string;
  label: string;
}

export const ITEMS: ItemData[] = [
  { id: "1", label: "Exemplo 1" },
];
`,
  },
];

function slugifyClient(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "component"
  );
}

function isValidCodeFileName(fileName: string): string | null {
  const trimmed = fileName.trim();
  if (!trimmed) return "Informe o nome do arquivo.";
  if (trimmed.includes("/") || trimmed.includes("\\")) {
    return "Use apenas o nome do arquivo (sem subpastas).";
  }
  const lower = trimmed.toLowerCase();
  if (RESERVED_FILES.has(lower)) {
    return `"${trimmed}" é um arquivo reservado do sistema.`;
  }
  if (!VALID_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return "Extensão inválida. Use .tsx, .ts, .jsx, .js, .css ou .module.css.";
  }
  return null;
}

function createTemplateForFile(fileName: string): string {
  const preset = QUICK_FILE_PRESETS.find((p) => p.name === fileName);
  if (preset) return preset.template;

  const lower = fileName.toLowerCase();
  if (lower.endsWith(".module.css")) {
    return `.root {\n  display: flex;\n  align-items: center;\n}\n`;
  }
  if (lower.endsWith(".css")) {
    return `/* Estilos para ${fileName} */\n`;
  }
  if (lower.endsWith(".tsx") || lower.endsWith(".jsx")) {
    const base = fileName.replace(/\.(tsx|jsx)$/i, "").replace(/[^A-Za-z0-9]/g, "") || "SubComponent";
    return `import React from "react";\n\nexport function ${base}() {\n  return <div className="p-2 text-xs">${base}</div>;\n}\n`;
  }
  return `export const helperValue = true;\n`;
}

function isEntryCandidate(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return (
    (lower.endsWith(".tsx") || lower.endsWith(".jsx")) &&
    lower !== "preview.tsx" &&
    lower !== "preview.jsx"
  );
}

function pickNextEntryFile(files: Record<string, string>): string {
  const keys = Object.keys(files);
  if (keys.includes("Component.tsx")) return "Component.tsx";
  const candidate = keys.find(isEntryCandidate);
  return candidate ?? keys[0] ?? "Component.tsx";
}

export function ComponentEditorModal({
  mode,
  initialComponent,
  availableTags,
  availableProjects,
  defaultPreviewBgSetting,
  optimizedMode,
  onClose,
  onSaved,
}: ComponentEditorModalProps) {
  const isEdit = mode === "edit" && Boolean(initialComponent);

  const initialFiles = useMemo<Record<string, string>>(() => {
    if (isEdit && initialComponent && Object.keys(initialComponent.files).length > 0) {
      return { ...initialComponent.files };
    }
    return { "Component.tsx": DEFAULT_COMPONENT_CODE };
  }, [isEdit, initialComponent]);

  const [name, setName] = useState(
    isEdit && initialComponent ? initialComponent.meta.name : ""
  );
  const [description, setDescription] = useState(
    isEdit && initialComponent ? initialComponent.meta.description : ""
  );

  const [tags, setTags] = useState<string[]>(
    isEdit && initialComponent ? [...initialComponent.meta.tags] : []
  );
  const [tagInput, setTagInput] = useState("");
  const [tagHint, setTagHint] = useState<string | null>(null);

  const [projects, setProjects] = useState<string[]>(
    isEdit && initialComponent ? [...initialComponent.meta.collections] : []
  );
  const [projectInput, setProjectInput] = useState("");

  const [defaultPreviewBg, setDefaultPreviewBg] = useState<PreviewBackground>(
    isEdit && initialComponent
      ? initialComponent.meta.defaultPreviewBg
      : defaultPreviewBgSetting
  );
  const [staticHoverOnly, setStaticHoverOnly] = useState<boolean>(
    isEdit && initialComponent ? initialComponent.meta.staticHoverOnly : false
  );

  const [files, setFiles] = useState<Record<string, string>>(initialFiles);
  const [entryFile, setEntryFile] = useState<string>(() => {
    if (isEdit && initialComponent && initialComponent.meta.entryFile in initialFiles) {
      return initialComponent.meta.entryFile;
    }
    return pickNextEntryFile(initialFiles);
  });
  const [activeFile, setActiveFile] = useState<string>(() => {
    if (isEdit && initialComponent && initialComponent.meta.entryFile in initialFiles) {
      return initialComponent.meta.entryFile;
    }
    return Object.keys(initialFiles)[0] ?? "Component.tsx";
  });

  const [prompt, setPrompt] = useState<string>(
    isEdit && initialComponent ? initialComponent.prompt : ""
  );

  const [showAddFileBar, setShowAddFileBar] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [isRenamingFile, setIsRenamingFile] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const allTagOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of [
      ...(Array.isArray(availableTags) ? availableTags : []),
      ...tags,
    ]) {
      const trimmed = t.trim();
      if (!trimmed || isReservedStackAlias(trimmed)) continue;
      const k = tagKey(trimmed);
      if (!map.has(k)) map.set(k, trimmed);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.localeCompare(b, "pt-BR", { sensitivity: "base" })
    );
  }, [availableTags, tags]);

  const projectTree = useMemo(
    () =>
      buildProjectTree([
        ...(Array.isArray(availableProjects) ? availableProjects : []),
        ...projects,
      ]),
    [availableProjects, projects]
  );

  const previewSlug =
    isEdit && initialComponent
      ? initialComponent.meta.slug
      : slugifyClient(name || "novo-componente");

  const fileNames = Object.keys(files);

  const toggleTag = (tag: string) => {
    const k = tagKey(tag);
    setTags((prev) =>
      prev.some((t) => tagKey(t) === k)
        ? prev.filter((t) => tagKey(t) !== k)
        : [...prev, tag]
    );
  };

  const addTag = () => {
    const cleaned = tagInput.trim().replace(/^,+|,+$/g, "");
    if (!cleaned) return;
    setTagHint(null);
    if (isReservedStackAlias(cleaned)) {
      setTagHint("Tags de Stack são detectadas automaticamente pelo código.");
      setTagInput("");
      return;
    }
    const existingOpt = allTagOptions.find((t) => tagKey(t) === tagKey(cleaned));
    const targetLabel = existingOpt ?? cleaned;
    if (!tags.some((t) => tagKey(t) === tagKey(targetLabel))) {
      setTags((prev) => [...prev, targetLabel]);
    }
    setTagInput("");
  };

  const toggleProjectPath = (path: string) => {
    setProjects((prev) =>
      prev.includes(path) ? prev.filter((item) => item !== path) : [...prev, path]
    );
  };

  const addNewProject = () => {
    const norm = normalizeProjectPath(projectInput);
    if (!norm) return;
    if (!projects.includes(norm)) {
      setProjects((prev) => [...prev, norm]);
    }
    setProjectInput("");
  };

  const handleCreateFile = (targetName: string) => {
    const trimmed = targetName.trim();
    const validationErr = isValidCodeFileName(trimmed);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    if (trimmed in files) {
      setActiveFile(trimmed);
      setShowAddFileBar(false);
      setNewFileName("");
      setErrorMsg(null);
      return;
    }

    setFiles((prev) => ({
      ...prev,
      [trimmed]: createTemplateForFile(trimmed),
    }));
    setActiveFile(trimmed);
    setShowAddFileBar(false);
    setNewFileName("");
    setErrorMsg(null);
  };

  const handleConfirmRename = () => {
    const trimmed = renameValue.trim();
    if (trimmed === activeFile) {
      setIsRenamingFile(false);
      return;
    }
    const validationErr = isValidCodeFileName(trimmed);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    if (trimmed in files) {
      setErrorMsg(`Já existe um arquivo chamado "${trimmed}".`);
      return;
    }

    setFiles((prev) => {
      const next: Record<string, string> = {};
      for (const [key, val] of Object.entries(prev)) {
        next[key === activeFile ? trimmed : key] = val;
      }
      return next;
    });
    if (entryFile === activeFile) {
      setEntryFile(trimmed);
    }
    setActiveFile(trimmed);
    setIsRenamingFile(false);
    setErrorMsg(null);
  };

  const handleRemoveFile = (fileToRemove: string) => {
    if (fileNames.length <= 1) return;
    const nextFiles = { ...files };
    delete nextFiles[fileToRemove];
    setFiles(nextFiles);

    if (entryFile === fileToRemove) {
      setEntryFile(pickNextEntryFile(nextFiles));
    }
    if (activeFile === fileToRemove) {
      setActiveFile(Object.keys(nextFiles)[0]);
    }
    setIsRenamingFile(false);
  };

  const handleCodeKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const current = files[activeFile] ?? "";
      const updated = current.slice(0, start) + "  " + current.slice(end);
      setFiles((prev) => ({ ...prev, [activeFile]: updated }));
      requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  };

  const handleSave = async () => {
    setErrorMsg(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg("Informe o nome do componente.");
      return;
    }

    if (Object.keys(files).length === 0) {
      setErrorMsg("Adicione pelo menos um arquivo de código.");
      return;
    }

    const resolvedPreviewFile =
      "Preview.tsx" in files
        ? "Preview.tsx"
        : "Preview.jsx" in files
          ? "Preview.jsx"
          : "";

    setIsSaving(true);
    try {
      const endpoint =
        isEdit && initialComponent
          ? `/api/components/${encodeURIComponent(initialComponent.meta.slug)}`
          : "/api/components";
      const method = isEdit && initialComponent ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: isEdit && initialComponent ? initialComponent.meta.slug : undefined,
          name: trimmedName,
          description: description.trim(),
          tags,
          collections: projects,
          favorite: isEdit && initialComponent ? initialComponent.meta.favorite : false,
          entryFile,
          previewFile: resolvedPreviewFile,
          staticHoverOnly,
          defaultPreviewBg,
          defaultProps:
            isEdit && initialComponent ? initialComponent.meta.defaultProps : {},
          prompt,
          files,
        }),
      });

      const data = (await res.json()) as ComponentRecord & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || `Falha ao salvar (${res.status})`);
        return;
      }

      onSaved(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro ao salvar componente.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 md:p-6 ${
        optimizedMode ? "" : "animate-vault-backdrop"
      }`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-6xl max-h-[92vh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden ${
          optimizedMode ? "" : "animate-vault-modal"
        }`}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500 dark:text-indigo-400 shrink-0">
              <FileCode2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-bold">
                  {isEdit ? "Editar Componente" : "Novo Componente"}
                </h2>
                <span className="text-xs px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono text-zinc-500 dark:text-zinc-400 truncate">
                  library/{previewSlug}/
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Os arquivos são gravados diretamente no disco e refletem em todos os projetos vinculados.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar editor"
            className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[340px_1fr] overflow-hidden">
          {/* Left Metadata Column */}
          <div className="border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800 p-5 overflow-y-auto space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Nome do Componente *
              </label>
              <input
                type="text"
                autoFocus={!isEdit}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Hero SaaS Gradient"
                className="w-full px-3 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Descrição</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Resumo curto de onde e como usar este componente..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-y"
              />
            </div>

            {/* Unified Tags */}
            <div>
              <label className="block text-xs font-semibold mb-1.5">Tags</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {allTagOptions.map((tag) => {
                  const selected = tags.some((t) => tagKey(t) === tagKey(tag));
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition-colors ${
                        selected
                          ? "bg-indigo-600 text-white border-indigo-500 font-medium"
                          : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      #{tag}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="Nova tag e Enter..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
                <button
                  type="button"
                  onClick={addTag}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {tagHint && (
                <p className="text-[11px] text-amber-500 mt-1">{tagHint}</p>
              )}
            </div>

            {/* Projects & Subfolders */}
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Projetos e Subpastas
              </label>
              <div className="space-y-1.5 mb-2 max-h-40 overflow-y-auto pr-1">
                {projectTree.map((node) => {
                  const selectedRoot = projects.includes(node.path);
                  return (
                    <div key={node.path} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => toggleProjectPath(node.path)}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] border flex items-center gap-1.5 text-left cursor-pointer transition-colors ${
                          selectedRoot
                            ? "bg-indigo-600 text-white border-indigo-500 font-medium"
                            : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                        }`}
                      >
                        <FolderKanban className="w-3 h-3 shrink-0" />
                        <span className="truncate">{node.name}</span>
                      </button>

                      {node.subfolders.length > 0 && (
                        <div className="ml-3 pl-2 border-l border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-1">
                          {node.subfolders.map((sub) => {
                            const selectedSub = projects.includes(sub.path);
                            return (
                              <button
                                key={sub.path}
                                type="button"
                                onClick={() => toggleProjectPath(sub.path)}
                                className={`px-2 py-1 rounded-md text-[11px] border flex items-center gap-1 cursor-pointer transition-colors ${
                                  selectedSub
                                    ? "bg-indigo-600 text-white border-indigo-500 font-medium"
                                    : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400"
                                }`}
                              >
                                <Folder className="w-2.5 h-2.5 shrink-0" />
                                <span>{sub.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={projectInput}
                  onChange={(e) => setProjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addNewProject();
                    }
                  }}
                  placeholder="Novo projeto ou Projeto/Subpasta..."
                  className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
                <button
                  type="button"
                  onClick={addNewProject}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Default Preview Background */}
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                Fundo Padrão do Preview
              </label>
              <div className="grid grid-cols-2 gap-1.5 bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs">
                <button
                  type="button"
                  onClick={() => setDefaultPreviewBg("dark")}
                  className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                    defaultPreviewBg === "dark"
                      ? "bg-zinc-950 text-white shadow"
                      : "text-zinc-500"
                  }`}
                >
                  Fundo Escuro
                </button>
                <button
                  type="button"
                  onClick={() => setDefaultPreviewBg("light")}
                  className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                    defaultPreviewBg === "light"
                      ? "bg-white text-zinc-900 shadow"
                      : "text-zinc-500"
                  }`}
                >
                  Fundo Branco
                </button>
              </div>
            </div>

            {/* Static Hover Only */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 cursor-pointer">
              <input
                type="checkbox"
                checked={staticHoverOnly}
                onChange={(e) => setStaticHoverOnly(e.target.checked)}
                className="mt-0.5 rounded border-zinc-400 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs leading-snug text-zinc-700 dark:text-zinc-300">
                Componente pesado (usar apenas preview estático no hover)
              </span>
            </label>
          </div>

          {/* Right Multi-File Code & Prompt Column */}
          <div className="flex flex-col min-h-0 overflow-hidden p-5 gap-3">
            {/* File Tabs Bar */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {fileNames.map((fileName) => {
                  const isEntry = fileName === entryFile;
                  const isPreview =
                    fileName.toLowerCase() === "preview.tsx" ||
                    fileName.toLowerCase() === "preview.jsx";
                  return (
                    <button
                      key={fileName}
                      type="button"
                      onClick={() => {
                        setActiveFile(fileName);
                        setIsRenamingFile(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 cursor-pointer border ${
                        activeFile === fileName
                          ? "bg-indigo-600 text-white border-indigo-500 font-semibold"
                          : "bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                      }`}
                    >
                      <span>{fileName}</span>
                      {isEntry && (
                        <span
                          title="Arquivo principal (entryFile)"
                          className={`text-[10px] px-1 rounded ${
                            activeFile === fileName
                              ? "bg-white/20 text-white"
                              : "bg-indigo-500/15 text-indigo-500 dark:text-indigo-300"
                          }`}
                        >
                          Principal
                        </span>
                      )}
                      {isPreview && (
                        <span
                          className={`text-[10px] px-1 rounded ${
                            activeFile === fileName
                              ? "bg-white/20 text-white"
                              : "bg-emerald-500/15 text-emerald-500 dark:text-emerald-300"
                          }`}
                        >
                          Demo
                        </span>
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowAddFileBar((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-500 text-zinc-600 dark:text-zinc-300 flex items-center gap-1 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" /> + Arquivo
                </button>
              </div>
            </div>

            {/* Add File Inline Bar */}
            {showAddFileBar && (
              <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleCreateFile(newFileName);
                      }
                    }}
                    placeholder="Ex.: Card.module.css, useHook.ts, Preview.tsx..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs font-mono rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => handleCreateFile(newFileName)}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Criar Arquivo
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="text-zinc-400">Modelos rápidos:</span>
                  {QUICK_FILE_PRESETS.filter((p) => !(p.name in files)).map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => handleCreateFile(preset.name)}
                      className="px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 hover:bg-indigo-500/20 text-zinc-700 dark:text-zinc-300 font-mono cursor-pointer"
                    >
                      + {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Active File Actions Bar */}
            <div className="flex items-center justify-between gap-2 text-xs bg-zinc-100/70 dark:bg-zinc-900/60 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 flex-wrap">
              {isRenamingFile ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleConfirmRename();
                      } else if (e.key === "Escape") {
                        setIsRenamingFile(false);
                      }
                    }}
                    className="px-2 py-1 text-xs font-mono rounded-lg border border-indigo-500/50 bg-white dark:bg-zinc-950 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmRename}
                    aria-label="Confirmar renomeação de arquivo"
                    className="p-1 rounded bg-indigo-600 text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRenamingFile(false)}
                    aria-label="Cancelar"
                    className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold">{activeFile}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameValue(activeFile);
                      setIsRenamingFile(true);
                    }}
                    className="px-2 py-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" /> Renomear
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                {isEntryCandidate(activeFile) && activeFile !== entryFile && (
                  <button
                    type="button"
                    onClick={() => setEntryFile(activeFile)}
                    className="px-2.5 py-1 rounded-lg border border-indigo-500/30 text-indigo-500 dark:text-indigo-300 hover:bg-indigo-500/10 flex items-center gap-1 cursor-pointer"
                  >
                    <Star className="w-3 h-3" /> Definir como Principal
                  </button>
                )}

                {fileNames.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveFile(activeFile)}
                    className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Remover Arquivo
                  </button>
                )}
              </div>
            </div>

            {/* Code Editor Textarea */}
            <div className="flex-1 min-h-[220px] flex flex-col">
              <textarea
                value={files[activeFile] ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setFiles((prev) => ({ ...prev, [activeFile]: val }));
                }}
                onKeyDown={handleCodeKeyDown}
                spellCheck={false}
                aria-label={`Código de ${activeFile}`}
                className="flex-1 w-full p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-zinc-100 font-mono text-xs leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              />
            </div>

            {/* Prompt.md */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold mb-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <span>Prompt descritivo (prompt.md)</span>
              </label>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Descreva o prompt original ou instruções para reutilizar este componente com IA..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-y"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-red-500 dark:text-red-300 text-xs">
                {errorMsg}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-3 bg-zinc-50/70 dark:bg-zinc-900/40">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white shadow cursor-pointer"
          >
            {isSaving
              ? "Salvando..."
              : isEdit
                ? "Salvar Alterações"
                : "Criar Componente"}
          </button>
        </div>
      </div>
    </div>
  );
}
