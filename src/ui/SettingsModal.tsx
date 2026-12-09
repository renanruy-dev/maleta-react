import React, { useEffect, useState } from "react";
import {
  Archive,
  Check,
  Copy,
  FileTerminal,
  Laptop,
  Moon,
  Power,
  Settings,
  Sliders,
  Sun,
  Upload,
  X,
} from "lucide-react";
import type {
  CatalogSortBy,
  SearchResultItem,
  TaxonomyStore,
  ThemePreference,
  VaultSettings,
} from "../shared/types";
import type { TagFacet } from "../lib/catalog-filters";
import { saveZipWithPicker } from "../lib/save-zip";

type SettingsTab = "general" | "import-backup" | "logs-server";

export interface SettingsModalProps {
  open: boolean;
  settings: VaultSettings;
  tagFacets: TagFacet[];
  errorLogs: string[];
  serverStopped: boolean;
  onRefreshLogs: () => Promise<void>;
  onUpdateSettings: (
    partial: Partial<VaultSettings> & { applyPreviewBgToAll?: boolean }
  ) => Promise<void>;
  onImportSuccess: (result: {
    importedSlugs: string[];
    taxonomies: TaxonomyStore;
    items: SearchResultItem[];
  }) => void;
  onShutdownServer: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  open,
  settings,
  tagFacets,
  errorLogs,
  serverStopped,
  onRefreshLogs,
  onUpdateSettings,
  onImportSuccess,
  onShutdownServer,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [savedFeedback, setSavedFeedback] = useState(false);

  const [selectedZipFile, setSelectedZipFile] = useState<File | null>(null);
  const [conflictMode, setConflictMode] = useState<"rename" | "overwrite">("rename");
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);

  const [copiedLogs, setCopiedLogs] = useState(false);
  const [showShutdownConfirmModal, setShowShutdownConfirmModal] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);

  useEffect(() => {
    if (!open) return;
    setImportStatus(null);
    setBackupFeedback(null);
    setShowShutdownConfirmModal(false);
    void onRefreshLogs();
  }, [open, onRefreshLogs]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (showShutdownConfirmModal) {
          setShowShutdownConfirmModal(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, showShutdownConfirmModal, onClose]);

  if (!open) return null;

  const optimized = settings.optimizedMode;

  const handleSettingChange = async (
    partial: Partial<VaultSettings> & { applyPreviewBgToAll?: boolean }
  ) => {
    await onUpdateSettings(partial);
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 1400);
  };

  const handleCreateBackup = async () => {
    if (isBackingUp) return;
    setIsBackingUp(true);
    setBackupFeedback(null);
    try {
      const res = await fetch("/api/backup");
      if (!res.ok) throw new Error("Falha ao gerar arquivo de backup.");
      const blob = await res.blob();
      const dateStr = new Date().toISOString().slice(0, 10);
      const saved = await saveZipWithPicker(blob, `vault-backup-${dateStr}.zip`);
      if (saved) {
        setBackupFeedback("Backup salvo com sucesso!");
      }
    } catch (err) {
      setBackupFeedback(
        err instanceof Error ? err.message : "Erro ao criar backup."
      );
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleImportZip = async () => {
    if (!selectedZipFile || isImporting) return;
    setIsImporting(true);
    setImportStatus(null);
    try {
      const buf = await selectedZipFile.arrayBuffer();
      const res = await fetch(`/api/import?conflict=${conflictMode}`, {
        method: "POST",
        headers: { "Content-Type": "application/zip" },
        body: buf,
      });
      const data = (await res.json()) as {
        importedSlugs?: string[];
        taxonomies?: TaxonomyStore;
        items?: SearchResultItem[];
        error?: string;
      };
      if (!res.ok || !data.importedSlugs || !data.taxonomies || !data.items) {
        throw new Error(data.error || "Falha ao importar pacote ZIP.");
      }
      onImportSuccess({
        importedSlugs: data.importedSlugs,
        taxonomies: data.taxonomies,
        items: data.items,
      });
      setImportStatus({
        kind: "ok",
        text: `${data.importedSlugs.length} componente(s) importado(s) com sucesso!`,
      });
      setSelectedZipFile(null);
    } catch (err) {
      setImportStatus({
        kind: "error",
        text: err instanceof Error ? err.message : "Erro na importação.",
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleCopyLogs = async () => {
    const text =
      errorLogs.length > 0
        ? errorLogs.join("\n")
        : "Nenhum erro registrado até o momento.";
    await navigator.clipboard.writeText(text);
    setCopiedLogs(true);
    window.setTimeout(() => setCopiedLogs(false), 1800);
  };

  const handleConfirmShutdown = async () => {
    setIsShuttingDown(true);
    try {
      await onShutdownServer();
      setShowShutdownConfirmModal(false);
    } finally {
      setIsShuttingDown(false);
    }
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 md:p-6 ${
          optimized ? "" : "animate-vault-backdrop"
        }`}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Configurações"
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-3xl max-h-[88vh] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-2xl flex flex-col overflow-hidden ${
            optimized ? "" : "animate-vault-modal"
          }`}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500">
                <Settings className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold">Configurações</h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Preferências do catálogo, importação, backup e servidor local
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {savedFeedback && (
                <span className="text-xs font-medium text-emerald-500 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> Salvo
                </span>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar configurações"
                className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="px-6 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex items-center gap-2 text-xs font-medium flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab("general")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                activeTab === "general"
                  ? "bg-indigo-600 text-white font-semibold"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
              }`}
            >
              <Sliders className="w-3.5 h-3.5" /> Geral
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("import-backup")}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                activeTab === "import-backup"
                  ? "bg-indigo-600 text-white font-semibold"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
              }`}
            >
              <Archive className="w-3.5 h-3.5" /> Importar & Backup
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("logs-server");
                void onRefreshLogs();
              }}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer ${
                activeTab === "logs-server"
                  ? "bg-indigo-600 text-white font-semibold"
                  : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
              }`}
            >
              <FileTerminal className="w-3.5 h-3.5" /> Logs & Servidor
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {activeTab === "general" && (
              <div className="space-y-5">
                {/* Theme */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold">
                    Tema da Interface
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: "dark", label: "Escuro", Icon: Moon },
                        { key: "light", label: "Claro", Icon: Sun },
                        { key: "system", label: "Sistema", Icon: Laptop },
                      ] as const
                    ).map(({ key, label, Icon }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          void handleSettingChange({ theme: key as ThemePreference })
                        }
                        className={`px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                          settings.theme === key
                            ? "border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-semibold"
                            : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Default Sort + Default Tag */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold">
                      Ordenação padrão
                    </label>
                    <select
                      value={settings.defaultSortBy}
                      onChange={(e) =>
                        void handleSettingChange({
                          defaultSortBy: e.target.value as CatalogSortBy,
                        })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                    >
                      <option value="recent">Recentes</option>
                      <option value="name">Nome A–Z</option>
                      <option value="favorites">Favoritos primeiro</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold">
                      Tag padrão ao iniciar
                    </label>
                    <select
                      value={settings.defaultTag ?? ""}
                      onChange={(e) =>
                        void handleSettingChange({
                          defaultTag: e.target.value || null,
                        })
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                    >
                      <option value="">Nenhuma (mostrar tudo)</option>
                      {tagFacets
                        .slice()
                        .sort((a, b) =>
                          a.tag.localeCompare(b.tag, "pt-BR", { sensitivity: "base" })
                        )
                        .map((f) => (
                          <option key={f.tag} value={f.tag}>
                            #{f.tag}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Default Preview Background */}
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs font-semibold">
                      Fundo padrão do preview
                    </label>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Aplica nos cards, ao abrir componentes e como padrão ao criar novos.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 max-w-xs">
                    <button
                      type="button"
                      onClick={() =>
                        void handleSettingChange({
                          defaultPreviewBg: "dark",
                          applyPreviewBgToAll: true,
                        })
                      }
                      className={`py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                        settings.defaultPreviewBg === "dark"
                          ? "border-indigo-500 bg-zinc-950 text-white"
                          : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                      }`}
                    >
                      Fundo Escuro
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleSettingChange({
                          defaultPreviewBg: "light",
                          applyPreviewBgToAll: true,
                        })
                      }
                      className={`py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                        settings.defaultPreviewBg === "light"
                          ? "border-indigo-500 bg-white text-zinc-900 shadow-sm"
                          : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                      }`}
                    >
                      Fundo Branco
                    </button>
                  </div>
                </div>

                {/* Optimized Mode */}
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold">
                      Deixar sistema otimizado
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Desativa animações suaves de transição em projetos/subpastas e modais (mantém a tela inicial de carregamento).
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.optimizedMode}
                    aria-label="Deixar sistema otimizado"
                    onClick={() =>
                      void handleSettingChange({
                        optimizedMode: !settings.optimizedMode,
                      })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                      settings.optimizedMode
                        ? "bg-indigo-600"
                        : "bg-zinc-300 dark:bg-zinc-700"
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transform transition-transform ${
                        settings.optimizedMode ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {activeTab === "import-backup" && (
              <div className="space-y-6">
                {/* Import */}
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Upload className="w-4 h-4 text-indigo-500" />
                      <span>Importar Componentes (.zip)</span>
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Importe pacotes exportados pelo botão Selecionar ou arquivos de backup criados em outra máquina.
                    </p>
                  </div>

                  <div className="flex items-center gap-3 flex-wrap">
                    <input
                      type="file"
                      accept=".zip,application/zip"
                      onChange={(e) => {
                        setSelectedZipFile(e.target.files?.[0] ?? null);
                        setImportStatus(null);
                      }}
                      className="text-xs file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-zinc-200 dark:file:bg-zinc-800 file:text-xs file:font-medium cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center gap-4 text-xs flex-wrap">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="import-conflict"
                        checked={conflictMode === "rename"}
                        onChange={() => setConflictMode("rename")}
                      />
                      <span>Criar cópia se já existir</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="import-conflict"
                        checked={conflictMode === "overwrite"}
                        onChange={() => setConflictMode("overwrite")}
                      />
                      <span>Sobrescrever existentes</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={!selectedZipFile || isImporting}
                      onClick={() => void handleImportZip()}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {isImporting ? "Importando..." : "Importar arquivo .zip"}
                      </span>
                    </button>
                    {importStatus && (
                      <span
                        className={`text-xs font-medium ${
                          importStatus.kind === "ok"
                            ? "text-emerald-500"
                            : "text-red-500"
                        }`}
                      >
                        {importStatus.text}
                      </span>
                    )}
                  </div>
                </div>

                {/* Backup */}
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 space-y-3">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Archive className="w-4 h-4 text-emerald-500" />
                      <span>Backup Completo da Biblioteca</span>
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Gera um pacote <code>.zip</code> com todos os componentes, capas, prompts, projetos, tags e configurações, pedindo para você escolher onde salvar.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isBackingUp}
                      onClick={() => void handleCreateBackup()}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>{isBackingUp ? "Gerando backup..." : "Criar backup"}</span>
                    </button>
                    {backupFeedback && (
                      <span className="text-xs font-medium text-emerald-500">
                        {backupFeedback}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "logs-server" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${
                        serverStopped ? "bg-zinc-400" : "bg-emerald-500"
                      }`}
                    />
                    <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                      {serverStopped
                        ? "Servidor local encerrado."
                        : "Servidor local ativo em http://localhost:5177"}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyLogs()}
                    className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedLogs ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Logs copiados!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar logs</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="p-4 rounded-xl bg-zinc-900 text-zinc-200 text-xs font-mono max-h-72 overflow-auto">
                  {errorLogs.length > 0
                    ? errorLogs.join("\n")
                    : "Nenhum erro registrado até o momento."}
                </pre>

                <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    Quando iniciado pelo atalho da Área de Trabalho, o servidor roda em segundo plano sem janela visível.
                  </span>

                  {serverStopped ? (
                    <span className="text-xs font-semibold text-amber-500">
                      Processo encerrado com segurança.
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowShutdownConfirmModal(true)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-red-500/30 text-red-500 hover:bg-red-500/10 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>Encerrar Servidor</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Shutdown Confirmation Modal */}
      {showShutdownConfirmModal && (
        <div
          className={`fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-6 ${
            optimized ? "" : "animate-vault-backdrop"
          }`}
          onClick={() => setShowShutdownConfirmModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirmar encerramento do servidor"
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 space-y-4 shadow-2xl ${
              optimized ? "" : "animate-vault-modal"
            }`}
          >
            <h3 className="text-base font-bold text-red-500 flex items-center gap-2">
              <Power className="w-4 h-4" />
              <span>Encerrar Servidor</span>
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              Tem certeza que deseja encerrar o servidor local na porta{" "}
              <code>5177</code>? Para usar o catálogo novamente, será necessário abrir o atalho outra vez.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isShuttingDown}
                onClick={() => setShowShutdownConfirmModal(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isShuttingDown}
                onClick={() => void handleConfirmShutdown()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                <span>
                  {isShuttingDown ? "Encerrando..." : "Confirmar Encerramento"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
