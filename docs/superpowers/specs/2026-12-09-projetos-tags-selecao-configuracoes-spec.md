# Handoff: Projetos com Subpastas, Tags Unificadas, Exclusão com Desfazer (10s), Seleção em Lote, Exportar/Importar/Backup (.zip), Estética e Configurações | Executor: modelo executor

> **Instrução ao modelo executor:** Siga estritamente o escopo, os contratos e as decisões fechadas abaixo. Não escolha arquiteturas alternativas nem adicione recursos fora do escopo. Se encontrar contradição concreta entre esta spec e o código atual no disco, **pare imediatamente**, mostre a evidência (arquivo e trecho) e peça esclarecimento; não redesenhe a solução por conta própria.

## Objetivo

Evoluir o **React Component Vault** para suportar:
1. **Projetos e Subpastas (`Projetos`):** componentes únicos no disco (`library/<slug>/`) vinculados por referência a um ou mais projetos e/ou subpastas (`"Projeto"` e `"Projeto/Subpasta"`), editáveis em um só lugar e desvinculáveis sem apagar o componente do sistema.
2. **Tags Unificadas (Categorias + Tags + Stack & Dependências):** remover Categorias e Stack da `Sidebar`; exibir na `FilterBar` apenas um botão `Tags` + chips das tags selecionadas; abrir modal de `Tags` (selecionadas no topo, divisória simples, não selecionadas abaixo) com filtro multi-tag, criação e exclusão de tags de usuário (tags padrão iniciais excluíveis: `Botões`, `Cards`, `Hero`, `Inputs`, `Navbar`, `Sidebar`; tags de Stack & Dependências padrão e não excluíveis).
3. **Exclusão real com Confirmação, Checkbox de Vinculados e Desfazer de 10s:** modal de confirmação antes de apagar componentes, projetos, subpastas ou tags (com checkbox `"Deseja apagar os componentes vinculados?"` desmarcado por padrão para projetos/subpastas/tags), staging imediato em disco (`library/_trash/<trashId>/`) e barra inferior de aviso por 10 segundos com botão `Desfazer` antes do expurgo definitivo.
4. **Modo `Selecionar` (Lote):** selecionar 1+ cards para vincular/desvincular de projetos/subpastas, atribuir/remover tags, exportar pacote `.zip` ou excluir com confirmação + undo de 10s.
5. **Modal de `Configurações` (com abas) + Logs & Servidor + Backup/Importação `.zip`:** remover botões de Tema e Logs da navbar superior e adicionar botão `Configurações` com 3 abas (`Geral`, `Importar & Backup`, `Logs & Servidor`), persistindo preferências em `library/_settings.json` (tema `dark | light | system`, ordenação padrão, tag padrão, fundo padrão de preview, modo otimizado), backup completo `.zip` e exportação `.zip` com escolha de local para salvar, importação `.zip`, botão `Copiar logs` e confirmação em modal próprio ao clicar em `Encerrar Servidor`.
6. **Estética e Transições:** tela inicial de carregamento com fade-out de `1500ms` ao concluir a carga inicial (sempre ativa), e transições suaves ao abrir projetos/subpastas e modais (desativadas quando `Deixar sistema otimizado` estiver ativo).

---

## Base Confirmada no Repositório

- `src/shared/types.ts` — `ComponentMeta`, `ComponentRecord`, `SearchResultItem`, `TaxonomyStore` (`{ categories, collections }`), `PreviewBackground`, `StylingKind`.
- `server/vault.ts` — `createVaultStorage(libraryDir, logger)`, `VaultStorage`, `VaultValidationError`, `saveComponent`, `deleteComponent`, `getTaxonomies`, `updateTaxonomies`. Pastas iniciadas por `_` ou `.` em `library/` já são ignoradas por `listComponents` (`server/vault.ts:228`) e `updateValidComponentMetas` (`server/vault.ts:499`).
- `server/api-handler.ts` — `handleApiRequest(ctx)` roteando `/api/*`.
- `server/vite-vault-plugin.ts` — middleware HTTP/SSE em `library/`, leitura de corpo binário/JSON (`MAX_RAW_BODY_BYTES = 6MB`) e `chokidar.watch(libraryDir)`.
- `src/lib/code-tools.ts::analyzeComponentFiles` — extrai `dependencies: string[]` e `styling: StylingKind[]` (`"tailwind" | "css" | "css-modules"`).
- `src/lib/catalog-filters.ts` — `computeCatalogFacets`, `filterAndSortCatalog`, `CatalogSortBy`.
- `src/App.tsx` — shell principal, header superior (atualmente com botões `Logs / Status`, `Modo Claro/Escuro` e `Novo Componente`), grid de cards, modal de preview do componente, modal de logs e modal de confirmação de exclusão simples.
- `src/ui/Sidebar.tsx` — sidebar atual com `Biblioteca`, `Categorias`, `Coleções / Projetos` e `Stack & Dependências`.
- `src/ui/FilterBar.tsx` — título, ordenação, pills de filtros ativos e linha horizontal com todas as tags.
- `src/ui/ComponentEditorModal.tsx` — criação/edição multi-arquivo (atualmente possui `<select>` de Categoria separado, Tags e Coleções).
- `index.html` e `src/index.css` — `<html lang="pt-BR" class="dark">` e `@custom-variant dark (&:where(.dark, .dark *));`.
- Runtime confirmado: Node `v22.14.0` com `node:zlib` incluindo `deflateRawSync`, `inflateRawSync` e `crc32` nativos (zero dependências externas novas).

---

## Decisões Fechadas

- **D1. Identidade única de componente e vínculo multi-projeto/subpasta:** Cada componente existe uma única vez em `library/<slug>/`. Os vínculos ficam em `meta.collections: string[]` contendo caminhos canônicos de 1 ou 2 níveis: `"Projeto"` (raiz) ou `"Projeto/Subpasta"` (1 nível de subpasta). Nomes individuais de projeto ou subpasta não podem conter `/`, `\` ou ser vazios (validar com trim e rejeitar `/` no input individual com `VaultValidationError`). Um componente pode conter simultaneamente múltiplos caminhos (ex.: `["Design System", "Design System/Auth", "Landing/Hero"]`). Editar o componente altera `library/<slug>/` e reflete automaticamente em todos os projetos/subpastas vinculados.
- **D2. Semântica de filtro e contagem em `Projetos`:**
  - Selecionar o projeto raiz `"P"` na `Sidebar` exibe todo componente cujo `meta.collections` contenha `"P"` **ou** qualquer `"P/*"`. A contagem exibida na linha de `"P"` é o total de componentes distintos que casam com `"P"` ou `"P/*"`.
  - Selecionar a subpasta `"P/S"` exibe todo componente cujo `meta.collections` contenha `"P/S"`.
  - Sempre que `"P/S"` existir em `_taxonomies.json`, o pai `"P"` também deve existir na lista `projects` de `_taxonomies.json`.
  - Desvincular componente sem apagá-lo: remover da subpasta `"P/S"` retira apenas `"P/S"` de `meta.collections`; remover do projeto `"P"` retira `"P"` e todos os `"P/*"` de `meta.collections`.
- **D3. Modelo unificado de Tags (Usuário vs Stack/Dependências):**
  - **Tags de Stack (bloqueadas, `locked: true`, não excluíveis):** sempre existem as 3 tags base de estilo com labels canônicos `"Tailwind"` (mapeada de `styling: "tailwind"`), `"CSS"` (`"css"`) e `"CSS Modules"` (`"css-modules"`), além de 1 tag para cada pacote presente em `meta.dependencies` de qualquer componente da biblioteca (ex.: `"framer-motion"`, `"lucide-react"`). Um componente possui essas tags automaticamente a partir de `meta.styling` e `meta.dependencies` calculados por `analyzeComponentFiles`.
  - **Tags de Usuário (excluíveis, `locked: false`):** armazenadas em `library/_taxonomies.json` no campo `tags: string[]` e atribuídas aos componentes em `meta.tags: string[]`.
  - **Comparação e deduplicação case-insensitive:** chave canônica `tagKey(v) = v.trim().toLowerCase()`. Se uma entrada em `meta.tags` tiver `tagKey` igual a uma tag de Stack (`"tailwind"`, `"css"`, `"css-modules"`, `"css modules"` ou nome de dependência do componente/catálogo), ela é tratada como a respectiva tag de Stack e limpa de `meta.tags` ao salvar/migrar para nunca duplicar `#Tailwind` e `#tailwind`. Se `meta.tags` tiver `"hero"` e `_taxonomies.json` tiver `"Hero"`, usa-se o label canônico registrado em `_taxonomies.json` (`"Hero"`).
  - **Seed única de tags padrão:** `DEFAULT_USER_TAGS = ["Botões", "Cards", "Hero", "Inputs", "Navbar", "Sidebar"]`. Na migração inicial de `_taxonomies.json` (quando `seededDefaultTags !== true`), mesclar `DEFAULT_USER_TAGS` + antigas `categories` (exceto `"Geral"`) + tags de usuário existentes nos componentes, gravar `seededDefaultTags: true` em `_taxonomies.json`, e migrar `meta.category` (quando diferente de `""` e `"Geral"`) para dentro de `meta.tags` de cada `meta.json` válido. Como `seededDefaultTags` fica `true`, qualquer tag padrão excluída depois pelo usuário **não volta** ao reiniciar.
  - **Compatibilidade `meta.category`:** manter o campo `category: string` em `ComponentMeta` preenchido automaticamente com a primeira tag de usuário do componente ou `"Geral"` ao salvar, mas **remover** qualquer seletor/exibição de Categoria da `Sidebar`, `FilterBar`, cards e `ComponentEditorModal`.
- **D4. Filtro de Tags e Modal de Tags (`TagsModal`):**
  - Na `FilterBar`: remover a listagem horizontal de todas as tags. Renderizar o botão `Tags` (ícone `Tag`, badge com `selectedTags.length` quando `> 0`) e, ao lado dele, **apenas** os chips das tags presentes em `selectedTags: string[]` (cada um com `×` para desmarcar) + pill do projeto/subpasta ativo e favoritos quando aplicável.
  - Filtragem multi-tag usa lógica **AND**: o componente passa no filtro se o conjunto de suas tags efetivas (usuário + stack, comparadas por `tagKey`) contiver **todas** as tags de `selectedTags`.
  - Estrutura do `TagsModal`:
    1. Cabeçalho `"Filtrar & Gerenciar Tags"` com botão fechar (`X`).
    2. Linha de criação de nova tag de usuário: `<input placeholder="Nova tag..." />` + botão `"Adicionar"` (`PUT /api/taxonomies` `{ action: "add", kind: "tag", name }`). Se tentar criar uma tag cujo `tagKey` já existe, apenas seleciona/foca sem duplicar.
    3. Campo opcional de filtro rápido por texto dentro do modal (`"Buscar tag..."`).
    4. **Bloco superior — `"Selecionadas"`:** chips simples das tags em `selectedTags`; clicar no chip desmarca a tag. Se vazio, exibir texto discreto `"Nenhuma tag selecionada."`.
    5. **Divisória simples:** `<div className="border-t border-zinc-200 dark:border-zinc-800 my-3" />`.
    6. **Bloco inferior — `"Disponíveis"`:** todas as demais tags do sistema (usuário + stack) não selecionadas, ordenadas alfabeticamente (`pt-BR`), mostrando nome e contagem de componentes. Clicar na tag adiciona a `selectedTags`. Tags com `locked: false` exibem um botão discreto `Trash2` para excluir a tag do sistema (acionando o fluxo D5); tags com `locked: true` exibem indicador sutil `auto` / cadeado e **não** possuem botão de excluir.
- **D5. Exclusão real + Confirmação + Checkbox de vinculados + Desfazer de 10s (`library/_trash/`):**
  - Toda exclusão passa primeiro por um **Modal de Confirmação (`DeleteConfirmModal`)**:
    - Exclusão de **1 ou N componentes**: exibe nome (ou quantidade) e botões `Cancelar` / `Excluir`.
    - Exclusão de **Projeto**, **Subpasta** ou **Tag de usuário**: exibe o nome, quantos componentes estão vinculados, e um checkbox **desmarcado por padrão**: `"Deseja apagar os componentes vinculados?"` (se houver 0 vinculados, o checkbox ainda aparece desabilitado ou desmarcado com `(0 componentes)` — manter visível com contagem `(N componentes)` para consistência).
  - Ao confirmar no modal, o frontend chama `POST /api/trash` imediatamente (não esperar 10s apenas em memória no navegador):
    - O backend cria `library/_trash/<trashId>/manifest.json`, salva snapshot exato do `_taxonomies.json` anterior e dos `meta.json` que serão alterados, move as pastas `library/<slug>/` apagadas (quando exclusão de componente, ou quando `deleteLinkedComponents === true`) para `library/_trash/<trashId>/components/<slug>/`, e atualiza imediatamente `_taxonomies.json` e os `meta.json` remanescentes no disco.
    - O servidor agenda `setTimeout(..., 12_000)` (`unref()`) para expurgar definitivamente `library/_trash/<trashId>/` via `fs.rmSync(..., { recursive: true, force: true })` e também executa limpeza no boot (`purgeExpiredTrash`) para qualquer item em `_trash` com `expiresAt <= Date.now()`. Assim, mesmo se o navegador fechar antes dos 10s, o item já saiu do catálogo e é apagado definitivamente do disco.
  - Na interface, aparece na parte inferior (`fixed bottom-5 left-1/2 -translate-x-1/2 z-[80]`) um aviso descrevendo o que foi apagado (ex.: `'Componente "Hero SaaS" apagado.'`, `'Projeto "SaaS" apagado (2 componentes desvinculados).'`, `'Tag "Hero" e 2 componentes vinculados apagados.'`), barra regressiva de **10 segundos** e botão **`Desfazer`**.
  - Se o usuário clicar em `Desfazer` dentro dos 10s: chama `POST /api/trash/:trashId/restore`, que move as pastas de volta para `library/<slug>/`, restaura os `meta.json` e `_taxonomies.json` do snapshot, remove a pasta do `trashId` e recarrega o catálogo.
  - Se não clicar em 10s: o aviso some exatamente aos `10_000ms` e dispara `DELETE /api/trash/:trashId` para expurgo imediato no disco. Suportar pilha de até 3 avisos simultâneos independentes (cada um com seu próprio `trashId` e timer de 10s).
- **D6. Modo `Selecionar` (Ações em Lote):**
  - Botão `Selecionar` na `FilterBar` alterna `selectionMode: boolean` (quando ativo, muda rótulo para `Cancelar seleção` e limpa `selectedSlugs` ao sair).
  - Com `selectionMode === true`, clicar em qualquer card alterna o `slug` em `selectedSlugs` (sem abrir o modal de preview), exibindo checkbox marcado/desmarcado no canto superior esquerdo do card e borda `border-indigo-500 ring-2 ring-indigo-500/30` nos selecionados.
  - Exibir barra de ações em lote com contador (`"N selecionado(s)"`, botão `"Selecionar visíveis"` / `"Limpar seleção"`) e 4 ações (habilitadas quando `selectedSlugs.size > 0`):
    1. **`Vincular a Projeto`**: abre modal/popover listando todos os Projetos e Subpastas para adicionar ou remover vínculos nos componentes selecionados (`POST /api/components/bulk`).
    2. **`Atribuir Tags`**: abre modal/popover listando tags de usuário (com criação inline de nova tag) para adicionar ou remover tags nos selecionados (`POST /api/components/bulk`).
    3. **`Exportar (.zip)`**: chama `POST /api/export` com `{ slugs }` e salva o `.zip` pedindo local ao usuário (D8).
    4. **`Excluir`**: abre `DeleteConfirmModal` para os `slugs` selecionados -> `POST /api/trash` + aviso de 10s com `Desfazer`, saindo do modo de seleção após confirmar.
- **D7. Modal de `Configurações` (`SettingsModal`) e persistência em `library/_settings.json`:**
  - Remover da navbar superior (`src/App.tsx`) os botões `Logs / Status` e `Modo Claro / Modo Escuro`. Adicionar no lugar o botão `Configurações` (ícone `Settings`).
  - Persistir configurações em `library/_settings.json` via `GET /api/settings` e `PUT /api/settings`:
    - `theme`: `"dark" | "light" | "system"` (default `"dark"`). Espelhar em `localStorage.setItem("vault-theme", theme)` e aplicar classe `.dark` em `document.documentElement` (ouvindo `matchMedia("(prefers-color-scheme: dark)")` quando `"system"`). Adicionar script inline no `<head>` do `index.html` para aplicar `.dark` antes do primeiro paint.
    - `defaultSortBy`: `"recent" | "name" | "favorites"` (default `"recent"`). Inicializa `sortBy` no boot; alterar na aba `Geral` atualiza `sortBy` atual imediatamente.
    - `defaultTag`: `string | null` (default `null`). Inicializa `selectedTags` no boot com `[defaultTag]` se a tag existir; se uma tag for excluída do sistema e for igual a `defaultTag`, o backend limpa `defaultTag = null` em `_settings.json`.
    - `defaultPreviewBg`: `"dark" | "light"` (default `"dark"`). Usado como valor inicial de `defaultPreviewBg` ao abrir `ComponentEditorModal` em `mode="create"`.
    - `optimizedMode`: `boolean` (default `false`). Rótulo na UI: `"Deixar sistema otimizado"` com descrição informando que desativa animações suaves de navegação e modais (mantendo apenas o fade-out inicial de carregamento).
  - Abas do `SettingsModal`:
    1. **`Geral`**: controles de `Tema`, `Ordenação padrão`, `Tag padrão`, `Fundo padrão do preview` e switch `Deixar sistema otimizado`. Salva automaticamente a cada alteração via `PUT /api/settings` com indicador `"Salvo"`.
    2. **`Importar & Backup`**: upload/importação de arquivo `.zip` (com escolha `"Criar cópia se já existir"` `rename` padrão vs `"Sobrescrever existentes"` `overwrite`) e botão ativo **`Criar backup`** que gera `.zip` completo da biblioteca e pede onde salvar (D8).
    3. **`Logs & Servidor`**: status da porta `5177`, listagem de `logs/error.log`, botão **`Copiar logs`** (`navigator.clipboard.writeText(errorLogs.join("\n"))` com feedback `"Logs copiados!"` por 1.8s) e botão **`Encerrar Servidor`**. Clicar em `Encerrar Servidor` **abre um modal separado de confirmação** (`z-[70]`, sobreposto ao modal de Configurações) com botões `Cancelar` e `Confirmar Encerramento` (`POST /api/shutdown` `{ confirm: true }`).
- **D8. Formato `.zip` unificado (Backup / Exportar / Importar) e escolha de local para salvar:**
  - Implementar `server/zip.ts` usando exclusivamente `node:zlib` (`deflateRawSync`, `inflateRawSync`, `crc32`) — contrato completo abaixo.
  - Estrutura do `.zip`:
    - `vault-package.json`: `{ "format": "react-component-vault", "version": 1, "kind": "backup" | "export", "exportedAt": "<ISO>", "slugs": [...] }`.
    - `components/<slug>/<arquivo>`: todos os arquivos da pasta `library/<slug>/` (arquivos de código, `meta.json`, `prompt.md` e `thumbnail.webp` se existir).
    - `_taxonomies.json`: no `"backup"`, cópia integral; no `"export"`, subconjunto de `tags` (de usuário) e `projects` referenciados pelos componentes exportados (incluindo pais `"P"` de `"P/S"`).
    - `_settings.json`: incluído quando `kind === "backup"` e existir no disco.
  - Importação (`POST /api/import` com corpo binário `application/zip` e query `?conflict=rename|overwrite`, default `rename`):
    - Extrai o `.zip`, valida extensões seguras (`CODE_EXTENSIONS` + `meta.json`, `prompt.md`, `thumbnail.webp`), mescla `tags` e `projects` de `_taxonomies.json` aditivamente, e grava cada componente de `components/<slug>/` (ou `<slug>/` na raiz caso o `.zip` venha sem prefixo `components/`).
    - Em `conflict=rename`, se `slug` já existir em `library/`, gera novo slug único via `resolveUniqueSlug` e atualiza `meta.slug` no `meta.json` importado. Em `conflict=overwrite`, substitui a pasta `library/<slug>/`.
  - Escolha de onde salvar no navegador (`src/lib/save-zip.ts`):
    - Se `typeof window.showSaveFilePicker === "function"`, abrir diálogo nativo do sistema operacional (`showSaveFilePicker({ suggestedName, types: [{ description: "Arquivo ZIP", accept: { "application/zip": [".zip"] } }] })`) **antes** ou logo ao receber o `Blob`, gravando no `FileSystemWritableFileStream`. Se o usuário cancelar o diálogo (`err.name === "AbortError"`), abortar silenciosamente sem erro.
    - Fallback apenas quando `showSaveFilePicker` não existir no navegador (ex.: Firefox): disparar `<a download={suggestedName}>`.
- **D9. Estética e Animações Controladas por `optimizedMode`:**
  - **Tela de carregamento inicial (`BootSplash` em `src/App.tsx`):** renderizada apenas na rota principal (`App`, nunca em `/sandbox/*`). Permanece visível (`opacity-100`) até `Promise.all([primeiro fetchCatalog, GET /api/settings])` concluir; em seguida ativa fade-out CSS de **1.5 segundos** (`transition-opacity duration-[1500ms] ease-out opacity-0 pointer-events-none`) e desmonta após `1500ms`. **Sempre ativa**, inclusive quando `optimizedMode === true`.
  - **Transição de Projeto / Subpasta / Visão:** quando `optimizedMode === false`, envolver a área de conteúdo do catálogo com chave da visão ativa (`selectedProject ?? (onlyFavorites ? "__fav__" : "__all__")`) aplicando classe CSS `@keyframes vaultFadeSlideIn` (`opacity: 0 -> 1`, `transform: translateY(6px) -> translateY(0)`, `220ms cubic-bezier(0.16, 1, 0.3, 1)`). Quando `optimizedMode === true`, não aplicar a classe de animação.
  - **Transição de abertura de modais:** quando `optimizedMode === false`, aplicar `@keyframes vaultBackdropIn` (`180ms ease-out`) no overlay e `@keyframes vaultModalIn` (`opacity: 0 -> 1`, `transform: scale(0.96) translateY(6px) -> scale(1) translateY(0)`, `200ms cubic-bezier(0.16, 1, 0.3, 1)`) na caixa de todos os modais. Quando `optimizedMode === true`, renderizar sem classes de animação.

---

## Contratos e Algoritmos Exatos

### 1. Novos tipos em `src/shared/types.ts`

```ts
export type StylingKind = "tailwind" | "css" | "css-modules";
export type PreviewBackground = "dark" | "light";
export type ThemePreference = "dark" | "light" | "system";
export type CatalogSortBy = "recent" | "name" | "favorites";

export interface ComponentMeta {
  slug: string;
  name: string;
  description: string;
  category: string; // Mantido por compatibilidade (sincronizado com tags[0] ?? "Geral")
  tags: string[];   // Tags de usuário (sem duplicar tags de stack)
  collections: string[]; // Caminhos de projetos/subpastas: "Projeto" ou "Projeto/Subpasta"
  favorite: boolean;
  entryFile: string;
  previewFile?: string;
  staticHoverOnly: boolean;
  defaultPreviewBg: PreviewBackground;
  defaultProps: Record<string, unknown>;
  dependencies: string[];
  styling: StylingKind[];
  createdAt: string;
  updatedAt: string;
}

export interface TaxonomyStore {
  tags: string[];
  projects: string[];
  seededDefaultTags?: boolean;
}

export interface VaultSettings {
  theme: ThemePreference;
  defaultSortBy: CatalogSortBy;
  defaultTag: string | null;
  defaultPreviewBg: PreviewBackground;
  optimizedMode: boolean;
}

export type TrashTargetKind = "components" | "project" | "subfolder" | "tag";

export interface TrashSummary {
  trashId: string;
  kind: TrashTargetKind;
  label: string;
  deletedComponentsCount: number;
  unlinkedComponentsCount: number;
  expiresAt: number;
}
```

### 2. Utilitário compartilhado de Tags e Projetos (`src/lib/tags.ts`)

- `DEFAULT_USER_TAGS = ["Botões", "Cards", "Hero", "Inputs", "Navbar", "Sidebar"] as const`.
- `BUILT_IN_STACK_TAGS = [{ key: "tailwind", label: "Tailwind" }, { key: "css", label: "CSS" }, { key: "css-modules", label: "CSS Modules" }] as const`.
- `tagKey(value: string): string` -> `value.trim().toLowerCase()`.
- `stylingToTagLabel(st: StylingKind): string` -> `"tailwind" -> "Tailwind"`, `"css" -> "CSS"`, `"css-modules" -> "CSS Modules"`.
- `isReservedStackAlias(raw: string, knownDepsLower?: ReadonlySet<string>): boolean` -> retorna `true` se `tagKey(raw)` for `"tailwind"`, `"css"`, `"css-modules"`, `"css modules"` ou pertencer a `knownDepsLower`.
- `getEffectiveComponentTags(meta: ComponentMeta, canonicalUserTagMap?: ReadonlyMap<string, string>): Array<{ label: string; locked: boolean }>`:
  - Adiciona tags de `meta.styling` via `stylingToTagLabel` (`locked: true`), depois `meta.dependencies` (`locked: true`), depois `meta.tags` que não colidam por `tagKey` com as já adicionadas (`locked: false`, usando `canonicalUserTagMap.get(tagKey(t)) ?? t`).
- `normalizeProjectPath(raw: string): string`:
  - Divide por `/`, faz `trim()` em cada parte, remove vazios. Se `parts.length === 0 || parts.length > 2`, lança erro / retorna `""`. Retorna `parts.join("/")`.
- `buildProjectTree(projects: string[]): Array<{ name: string; path: string; subfolders: Array<{ name: string; path: string }> }>`:
  - Agrupa `"P"` e `"P/S"` garantindo que todo `"P/S"` gere o nó pai `"P"`, ordenado com `localeCompare("pt-BR", { sensitivity: "base" })`.

### 3. Utilitário ZIP nativo sem dependências (`server/zip.ts`)

Implementar exatamente com `node:zlib`:

```ts
import zlib from "node:zlib";
import { VaultValidationError } from "./vault";

const MAX_UNCOMPRESSED_ENTRY_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;

export function createZipArchive(entries: Record<string, Buffer | string>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  const names = Object.keys(entries).sort();

  for (const rawName of names) {
    const normalizedName = rawName.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!normalizedName || normalizedName.includes("..")) continue;
    const nameBuf = Buffer.from(normalizedName, "utf-8");
    const rawBuf = Buffer.isBuffer(entries[rawName])
      ? (entries[rawName] as Buffer)
      : Buffer.from(String(entries[rawName]), "utf-8");

    const crc = zlib.crc32(rawBuf) >>> 0;
    const useDeflate = rawBuf.length > 0;
    const compBuf = useDeflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = useDeflate ? 8 : 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x0021, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x0021, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(localOffset, 42);

    centralParts.push(centralHeader, nameBuf);
    localOffset += localHeader.length + nameBuf.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const entryCount = centralParts.length / 2;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entryCount, 8);
  eocd.writeUInt16LE(entryCount, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function extractZipArchive(zipBuf: Buffer): Record<string, Buffer> {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22) {
    throw new VaultValidationError("Arquivo ZIP inválido ou vazio.");
  }
  const minSearch = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minSearch; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new VaultValidationError("Cabeçalho EOCD do arquivo ZIP não encontrado.");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const out: Record<string, Buffer> = {};
  let pos = cdOffset;
  let totalBytes = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (pos + 46 > zipBuf.length || zipBuf.readUInt32LE(pos) !== 0x02014b50) {
      throw new VaultValidationError("Diretório central do ZIP corrompido.");
    }
    const method = zipBuf.readUInt16LE(pos + 10);
    const expectedCrc = zipBuf.readUInt32LE(pos + 16) >>> 0;
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const uncompSize = zipBuf.readUInt32LE(pos + 24);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localOffset = zipBuf.readUInt32LE(pos + 42);

    const rawName = zipBuf
      .subarray(pos + 46, pos + 46 + nameLen)
      .toString("utf-8")
      .replace(/\\/g, "/");
    pos += 46 + nameLen + extraLen + commentLen;

    if (!rawName || rawName.endsWith("/")) continue;
    const cleanName = rawName.replace(/^\/+/, "");
    if (cleanName.split("/").some((seg) => seg === "..")) {
      throw new VaultValidationError(`Caminho inseguro no ZIP: ${rawName}`);
    }
    if (uncompSize > MAX_UNCOMPRESSED_ENTRY_BYTES) {
      throw new VaultValidationError(`Arquivo excede limite permitido no ZIP: ${cleanName}`);
    }
    totalBytes += uncompSize;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new VaultValidationError("Conteúdo descompactado excede o limite de segurança.");
    }

    if (localOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new VaultValidationError("Cabeçalho local do ZIP corrompido.");
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compSlice = zipBuf.subarray(dataStart, dataStart + compSize);

    let rawData: Buffer;
    if (method === 0) {
      rawData = Buffer.from(compSlice);
    } else if (method === 8) {
      rawData = zlib.inflateRawSync(compSlice, {
        maxOutputLength: MAX_UNCOMPRESSED_ENTRY_BYTES,
      });
    } else {
      throw new VaultValidationError(`Método de compressão ZIP não suportado (${method}).`);
    }

    if (rawData.length !== uncompSize || (zlib.crc32(rawData) >>> 0) !== expectedCrc) {
      throw new VaultValidationError(`Falha de integridade CRC32 em ${cleanName}.`);
    }
    out[cleanName] = rawData;
  }

  return out;
}
```

### 4. Contratos de Rotas HTTP em `server/api-handler.ts`

Estender `ApiResponsePayload` para `{ status: number; body?: unknown; rawBody?: Buffer; headers?: Record<string, string> }`:

- `GET /api/components?q=...` -> `{ items: SearchResultItem[], taxonomies: TaxonomyStore, settings: VaultSettings }`.
- `PUT /api/taxonomies` -> aceita:
  - `{ action: "add", kind: "tag" | "project", name: string }` (para `"project"`, `name` pode ser `"Projeto"` ou `"Projeto/Subpasta"` — garante inclusão de `"Projeto"` também; para `"tag"`, rejeita com `400` se `isReservedStackAlias(name)`).
  - `{ action: "rename", kind: "tag" | "project", from: string, to: string }` (renomear `"Projeto"` renomeia `"Projeto"` e prefixo `"Projeto/"` em `_taxonomies.json` e em `meta.collections` de todos os componentes; renomear `"tag"` atualiza `_taxonomies.json`, `meta.tags` e `_settings.json.defaultTag` se coincidir).
  - `{ action: "remove", kind: "tag" | "project", name: string, deleteLinkedComponents?: boolean }` (atalho direto sem lixeira para testes/API direta; na UI, exclusões usam `POST /api/trash`).
- `POST /api/components/bulk` -> `{ slugs: string[], addProjects?: string[], removeProjects?: string[], addTags?: string[], removeTags?: string[] }`:
  - Atualiza apenas `meta.json` (`collections`, `tags`, `category`, `updatedAt`) dos `slugs` válidos informados e registra em `_taxonomies.json` eventuais projetos/tags novos adicionados. Retorna `{ updatedCount: number, taxonomies: TaxonomyStore, items: SearchResultItem[] }`.
- `POST /api/trash` -> body discriminado:
  - `{ kind: "components", slugs: string[] }`
  - `{ kind: "project", name: string, deleteLinkedComponents: boolean }`
  - `{ kind: "subfolder", name: string, deleteLinkedComponents: boolean }` (`name` no formato `"Projeto/Subpasta"`)
  - `{ kind: "tag", name: string, deleteLinkedComponents: boolean }` (rejeita `400` se for tag de stack bloqueada)
  - Retorna `200` com `{ trash: TrashSummary, taxonomies: TaxonomyStore, settings: VaultSettings, items: SearchResultItem[] }`.
- `POST /api/trash/:trashId/restore` -> restaura snapshot completo em disco e retorna `200` com `{ restored: true, taxonomies: TaxonomyStore, settings: VaultSettings, items: SearchResultItem[] }` (`404` se já expurgado).
- `DELETE /api/trash/:trashId` -> expurga `library/_trash/<trashId>` imediatamente e retorna `200` `{ purged: true }`.
- `GET /api/settings` -> retorna `VaultSettings` (com defaults caso `library/_settings.json` não exista).
- `PUT /api/settings` -> mescla campos parciais validados em `library/_settings.json` e retorna `VaultSettings`.
- `GET /api/backup` -> retorna `status: 200`, `rawBody: Buffer` (`.zip` completo) e `headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="vault-backup.zip"' }`.
- `POST /api/export` -> `{ slugs: string[] }` -> valida `slugs.length > 0` e retorna `status: 200`, `rawBody: Buffer` (`.zip` dos componentes selecionados) e `headers: { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="vault-export.zip"' }`.
- `POST /api/import?conflict=rename|overwrite` -> recebe `Buffer` binário (`application/zip` ou `application/octet-stream`), extrai e importa componentes + taxonomias, retornando `200` `{ importedSlugs: string[], taxonomies: TaxonomyStore, items: SearchResultItem[] }`.

---

## Alterações por Arquivo

- **`src/shared/types.ts`** — Atualizar `TaxonomyStore` para `{ tags: string[]; projects: string[]; seededDefaultTags?: boolean }` e adicionar `ThemePreference`, `CatalogSortBy`, `VaultSettings`, `TrashTargetKind` e `TrashSummary`.
- **`src/lib/tags.ts` (criar)** — Implementar `DEFAULT_USER_TAGS`, `BUILT_IN_STACK_TAGS`, `tagKey`, `stylingToTagLabel`, `isReservedStackAlias`, `getEffectiveComponentTags`, `normalizeProjectPath` e `buildProjectTree`.
- **`src/lib/catalog-filters.ts`** —
  - Atualizar `CatalogFilterState` para `{ onlyFavorites: boolean; projectPath: string | null; selectedTags: string[]; sortBy: CatalogSortBy }`.
  - Em `computeCatalogFacets(items, taxonomies)`:
    - `projectCounts: Record<string, number>`: para cada `"P"` raiz, contar componentes cujo `meta.collections` tenha `"P"` ou `"P/*"`; para cada `"P/S"`, contar componentes com `"P/S"`.
    - `tagFacets: Array<{ tag: string; count: number; locked: boolean }>`: unir `BUILT_IN_STACK_TAGS`, todas as `dependencies` detectadas nos componentes (`locked: true`) e todas as `taxonomies.tags` + `meta.tags` de usuário (`locked: false`), deduplicadas por `tagKey`, com contagem exata de componentes que possuem cada tag efetiva.
  - Em `filterAndSortCatalog`:
    - Se `projectPath` não tem `/`, aceitar componentes com `c === projectPath || c.startsWith(projectPath + "/")`. Se `projectPath` tem `/`, aceitar `meta.collections.includes(projectPath)`.
    - Se `selectedTags.length > 0`, exigir que todas as tags selecionadas estejam presentes nas tags efetivas do componente (comparação por `tagKey`).
- **`src/lib/save-zip.ts` (criar)** — Implementar `saveZipWithPicker(blob: Blob, suggestedName: string): Promise<boolean>` usando `window.showSaveFilePicker` quando disponível (tratando `AbortError` como `false` sem erro) e fallback `<a download>` quando a API não existir.
- **`server/zip.ts` (criar)** — Implementar `createZipArchive` e `extractZipArchive` conforme contrato acima.
- **`server/vault.ts`** —
  - Adicionar migração idempotente `ensureMigrated()` na inicialização de `createVaultStorage`: converte `_taxonomies.json` legado (`categories`/`collections`) para `{ tags, projects, seededDefaultTags: true }`, popula `DEFAULT_USER_TAGS` apenas na primeira vez, migra `meta.category` (exceto `"Geral"`) para `meta.tags` nos `meta.json` válidos, remove duplicatas de stack (`tailwind`, `css`, `css-modules`) de `meta.tags` e garante pais `"P"` para qualquer `"P/S"`.
  - Implementar `getSettings()`, `updateSettings(partial)` lendo/gravando `library/_settings.json`.
  - Implementar `bulkUpdateComponents(input)` para vincular/desvincular projetos/subpastas e tags em lote sem reescrever arquivos `.tsx`/`.css` nem apagar `thumbnail.webp`.
  - Implementar sistema de lixeira atômica em `library/_trash/`: `stageDelete(input)`, `restoreTrash(trashId)`, `purgeTrash(trashId)` e `purgeExpiredTrash()` (chamado no boot e por timer de `12_000ms` com `.unref()`). Garantir que `meta.json` corrompidos nunca sejam sobrescritos em operações de taxonomia, mas possam ser excluídos normalmente se o próprio componente corrompido for alvo de exclusão.
  - Implementar `createBackupZip()`, `createExportZip(slugs)` e `importZip(zipBuffer, conflictMode)`.
- **`server/api-handler.ts`** — Adicionar rotas `/api/components/bulk`, `/api/trash`, `/api/trash/:id/restore`, `DELETE /api/trash/:id`, `/api/settings`, `/api/backup`, `/api/export`, `/api/import` e atualizar `/api/components` e `/api/taxonomies`.
- **`server/vite-vault-plugin.ts`** —
  - Aumentar `MAX_RAW_BODY_BYTES` para `50 * 1024 * 1024` (50MB).
  - Ler corpo binário (`readRawBody`) também quando `contentType.startsWith("application/zip")` ou `url.startsWith("/api/import")`.
  - Suportar `response.rawBody` + `response.headers` na escrita do `ServerResponse`.
  - Ignorar `_trash` e `_settings.json` no `chokidar.watch(libraryDir, { ignored: /(^|[\/\\])_trash([\/\\]|$)/, ... })` para que o expurgo em background não cause recarregamentos espúrios.
- **`index.html` e `src/index.css`** —
  - Em `index.html`: adicionar `<script>` síncrono curto no `<head>` lendo `localStorage.getItem("vault-theme")` (`"light"`, `"dark"` ou `"system"` via `matchMedia`) para ajustar `document.documentElement.classList` antes da renderização.
  - Em `src/index.css`: declarar `@keyframes vaultFadeSlideIn`, `@keyframes vaultBackdropIn`, `@keyframes vaultModalIn` e `@keyframes vaultCountdown` (para a barra de 10s do Undo).
- **`src/ui/Sidebar.tsx`** —
  - Remover completamente as seções `Categorias` e `Stack & Dependências`.
  - Renomear `Coleções / Projetos` para **`Projetos`**.
  - Renderizar árvore de Projetos (`buildProjectTree`): cada Projeto possui botão expandir/recolher (se tiver subpastas), clique para filtrar pelo projeto, contagem total, e ações no hover: `+` (criar subpasta dentro deste projeto), `Pencil` (renomear projeto) e `Trash2` (chamar callback `onRequestDeleteProject(projectPath)` que abre o modal de confirmação com checkbox). Cada Subpasta aparece indentada com linha guia lateral (`border-l`), clique para filtrar por `"Projeto/Subpasta"`, contagem própria e ações `Pencil` (renomear subpasta) e `Trash2` (`onRequestDeleteSubfolder(subfolderPath)`).
- **`src/ui/FilterBar.tsx`** —
  - Remover a linha antiga que listava todas as tags soltas.
  - Exibir: título da visão atual (ex.: `Todos os componentes`, `Favoritos`, `Projeto: X` ou `X / Subpasta`), contador, botão **`Tags`** (abre `TagsModal`), chips **somente das tags selecionadas** (`selectedTags`) com `×` para remover individualmente, pill do projeto/subpasta selecionado (se houver), botão **`+ Vincular existentes`** quando um projeto/subpasta estiver selecionado, botão **`Selecionar`** (alterna modo de seleção em lote) e seletor de ordenação.
  - Quando `selectionMode === true`, exibir barra destacada com contagem de selecionados, botões `Selecionar visíveis` / `Limpar`, e botões de ação: `Vincular a Projeto`, `Atribuir Tags`, `Exportar (.zip)` e `Excluir`.
- **`src/ui/TagsModal.tsx` (criar)** — Modal de filtro e gestão de tags conforme D4 (input para criar nova tag, busca opcional, seção `Selecionadas` no topo, divisória simples `<hr>`, seção `Disponíveis` abaixo com tags de usuário excluíveis via `onRequestDeleteTag` e tags de stack bloqueadas sem lixeira).
- **`src/ui/BulkAssignModal.tsx` (criar)** — Modal compacto reutilizável para:
  - Modo `"projects"`: marcar/desmarcar projetos e subpastas para 1 ou N componentes (usado tanto pelo botão `Vincular a Projeto` do modo `Selecionar` quanto pelo botão `+ Vincular existentes` dentro de um projeto/subpasta).
  - Modo `"tags"`: marcar/desmarcar tags de usuário (e criar nova tag inline) para os componentes selecionados.
- **`src/ui/DeleteConfirmModal.tsx` (criar)** — Modal unificado de confirmação de exclusão conforme D5 (para componente único, múltiplos componentes selecionados, projeto, subpasta ou tag), exibindo o checkbox `"Deseja apagar os componentes vinculados?"` (desmarcado por padrão) quando o alvo for projeto, subpasta ou tag.
- **`src/ui/UndoToastStack.tsx` (criar)** — Barra fixa inferior (`z-[80]`) exibindo os avisos de exclusão ativos com texto descritivo do que foi apagado, barra visual regressiva de 10 segundos, botão **`Desfazer`** e auto-remoção exata em `10_000ms`.
- **`src/ui/SettingsModal.tsx` (criar)** — Modal de Configurações com as 3 abas (`Geral`, `Importar & Backup`, `Logs & Servidor`) conforme D7 e D8, incluindo o botão `Copiar logs` e abrindo um **modal sobreposto de confirmação (`z-[70]`)** ao clicar em `Encerrar Servidor`.
- **`src/ui/ComponentEditorModal.tsx`** —
  - Remover o campo `<select>` de `Categoria`.
  - Na seção `Tags`: exibir chips sugeridos das tags de usuário cadastradas + input para adicionar/criar tags (ignorando/avisando se digitar nome reservado de stack como `tailwind`, que já é detectado automaticamente do código).
  - Substituir a seção plana `Coleções` por **`Projetos e Subpastas`**, exibindo cada Projeto e suas Subpastas para seleção múltipla, além de input rápido para criar `"Novo Projeto"` ou `"Projeto/Subpasta"`.
  - Receber `defaultPreviewBgSetting: PreviewBackground` para inicializar `defaultPreviewBg` quando `mode === "create"`.
- **`src/App.tsx`** —
  - Integrar `BootSplash` com fade-out de `1500ms` após carga inicial.
  - Remover botões de Tema e Logs do header superior e adicionar botão `Configurações`.
  - Gerenciar estados `settings`, `selectedProjectPath`, `selectedTags`, `selectionMode`, `selectedSlugs`, `undoItems`, modais (`TagsModal`, `SettingsModal`, `DeleteConfirmModal`, `BulkAssignModal`) e animações condicionais a `!settings.optimizedMode`.
  - Nos cards: exibir tags efetivas (compactadas, até 4 + `+N`), checkbox de seleção quando `selectionMode === true`, e no hover (quando `selectionMode === false` e `selectedProjectPath !== null`) adicionar botão rápido de desvincular do projeto/subpasta atual sem apagar o componente (`FolderMinus`, título `"Remover deste projeto/subpasta"`).
- **`tests/`** —
  - Atualizar `tests/taxonomies.test.ts` para o novo contrato de `TaxonomyStore` (`tags` + `projects` com subpastas `"Projeto/Subpasta"`), seed única de tags padrão (garantindo que tag padrão excluída não reaparece), bloqueio de exclusão de tags de stack e filtro multi-tag + projeto/subpasta.
  - Criar `tests/trash-bulk-settings-zip.test.ts` cobrindo:
    1. Exclusão via `/api/trash` de componente, projeto, subpasta e tag com `deleteLinkedComponents: false` (desvincula e preserva componentes) e `deleteLinkedComponents: true` (apaga componentes vinculados), restauração via `/api/trash/:id/restore` e expurgo definitivo via `DELETE /api/trash/:id`.
    2. Operações em lote via `POST /api/components/bulk` (adicionar/remover múltiplos projetos/subpastas e tags em múltiplos componentes; editar um componente reflete em todos os projetos vinculados).
    3. Persistência de `/api/settings` (`theme`, `defaultSortBy`, `defaultTag` limpo automaticamente se a tag for excluída, `defaultPreviewBg`, `optimizedMode`).
    4. Roundtrip binário `.zip` de `GET /api/backup`, `POST /api/export` e `POST /api/import?conflict=rename` e `conflict=overwrite` em instância limpa de `createVaultStorage` (simulando outra máquina), preservando arquivos multi-arquivo, `prompt.md`, `thumbnail.webp`, projetos/subpastas e tags.

---

## Execução

1. **Tipos e utilitários puros (`src/shared/types.ts`, `src/lib/tags.ts`, `src/lib/catalog-filters.ts`, `server/zip.ts`):** criar contratos, normalização de tags/projetos, filtros hierárquicos/multi-tag e compactador/extrator `.zip` nativo. Pronto quando `tsc --noEmit` validar esses módulos sem erros.
2. **Armazenamento, migração, lixeira, settings e API (`server/vault.ts`, `server/api-handler.ts`, `server/vite-vault-plugin.ts`):** implementar migração de `_taxonomies.json`, `_settings.json`, staging em `_trash` com restore/purge, bulk update e rotas de backup/export/import `.zip`. Pronto quando todos os testes em `tests/` (incluindo `tests/taxonomies.test.ts` atualizado e `tests/trash-bulk-settings-zip.test.ts`) passarem.
3. **Utilitário de download `.zip`, tema sem flash e animações CSS (`src/lib/save-zip.ts`, `index.html`, `src/index.css`):** adicionar helper `showSaveFilePicker`, script de boot de tema no `index.html` e keyframes em `src/index.css`. Pronto quando os estilos compilarem sem avisos no Vite.
4. **Componentes de interface (`Sidebar.tsx`, `FilterBar.tsx`, `TagsModal.tsx`, `BulkAssignModal.tsx`, `DeleteConfirmModal.tsx`, `UndoToastStack.tsx`, `SettingsModal.tsx`, `ComponentEditorModal.tsx`):** implementar árvore de `Projetos` com subpastas, modal de `Tags` com selecionadas acima da divisória, seleção em lote, confirmação com checkbox + undo de 10s, editor sem campo separado de categoria e modal de `Configurações` com as 3 abas e confirmação própria para `Encerrar Servidor`. Pronto quando todos os componentes compilarem tipados.
5. **Integração no `src/App.tsx` e validação final:** conectar `BootSplash` (fade-out 1.5s), estados globais, `optimizedMode`, desvinculação rápida no card e modais; rodar `npm test` e `npm run build`. Pronto quando ambos terminarem com código de saída `0`.

---

## Casos de Borda Obrigatórios

- **Tag padrão excluída não reaparece:** excluir `"Sidebar"` ou `"Hero"` não pode recriá-la no próximo boot (`seededDefaultTags: true` persiste em `library/_taxonomies.json`).
- **Tag de Stack nunca é excluída nem duplicada:** tentar remover `"Tailwind"`, `"CSS"`, `"CSS Modules"` ou qualquer dependência via API retorna `400`; componentes antigos com `"tailwind"` minúsculo em `meta.tags` exibem apenas uma tag `"Tailwind"` bloqueada.
- **Exclusão de projeto pai com subpastas:** excluir `"Projeto A"` remove `"Projeto A"` e todas as subpastas `"Projeto A/*"`. Se o checkbox `"Deseja apagar os componentes vinculados?"` estiver desmarcado, os componentes perdem apenas os vínculos `"Projeto A"` e `"Projeto A/*"` e continuam existindo (inclusive em `"Projeto B"` se também estivessem lá). Clicar em `Desfazer` em até 10s restaura o projeto, todas as suas subpastas e os vínculos (ou pastas de componentes) originais.
- **Fechamento da aba durante os 10s do Undo:** como `POST /api/trash` já move/atualiza os arquivos imediatamente em disco e agenda expurgo no servidor + limpeza de expirados no boot, fechar o navegador durante a contagem garante que o item continue apagado ao reabrir.
- **Cancelamento do diálogo "Salvar como":** se o usuário fechar/cancelar `showSaveFilePicker` ao criar backup ou exportar selecionados, nenhum erro é exibido na UI.
- **`meta.json` corrompido:** componentes com `metaWarning` continuam preservados intactos durante renomeação/remoção de projetos ou tags, mas podem ser apagados se selecionados explicitamente para exclusão de componente.

---

## Aceite

- Na `Sidebar`, existem apenas `Biblioteca` (`Todos os componentes`, `Favoritos`) e `Projetos` (com criação, seleção, renomeação e exclusão de projetos e subpastas). `Categorias` e `Stack & Dependências` não aparecem na `Sidebar`.
- Um componente vinculado a 2 projetos/subpastas aparece em ambos; editar seu código/nome reflete nos dois; removê-lo de um projeto/subpasta mantém o componente no sistema e no outro projeto.
- Na `FilterBar`, apenas tags selecionadas aparecem ao lado do botão `Tags`; o modal de `Tags` lista selecionadas no topo, divisória simples e não selecionadas abaixo, permite criar tags, excluir tags de usuário (incluindo as 6 padrão) e bloqueia exclusão de tags de Stack & Dependências.
- Excluir componente, seleção em lote, projeto, subpasta ou tag abre confirmação (com checkbox `"Deseja apagar os componentes vinculados?"` para projeto/subpasta/tag), exibe aviso inferior com botão `Desfazer` por 10s que restaura tudo se clicado e apaga definitivamente do disco após 10s.
- Botão `Selecionar` permite selecionar múltiplos cards para vincular a projetos/subpastas, atribuir tags, exportar `.zip` ou excluir.
- Navbar superior não tem mais botões de Tema nem de Logs; o modal `Configurações` controla Tema (`Escuro`, `Claro`, `Sistema`), ordenação e tag padrão, fundo padrão do preview, `Deixar sistema otimizado`, importação `.zip` (compatível com pacotes exportados em outra máquina), `Criar backup` `.zip` pedindo local para salvar, e aba `Logs & Servidor` com botão `Copiar logs` e modal dedicado de confirmação para `Encerrar Servidor`.
- Ao iniciar, a tela de carregamento faz fade-out suave de `1.5s`; transições suaves de projetos/subpastas e modais funcionam no modo normal e ficam desativadas com `Deixar sistema otimizado` (exceto o fade-out inicial de `1.5s`).
- Comandos verificados passando sem erros:
  - `npm test`
  - `npm run build`

---

## Pare se

- Algum arquivo base citado em `Base Confirmada no Repositório` não existir ou tiver contrato incompatível com o descrito acima.
- `process.versions.node` no ambiente de execução não suportar `zlib.crc32` (requer Node `>= 20.15` / `22.x`).

## Relato Final Esperado do Executor

Ao concluir, o modelo executor deve informar de forma curta:
1. Lista de arquivos criados e alterados.
2. Saída resumida de `npm test` e `npm run build`.
3. Qualquer limitação residual observada (ex.: fallback de download `.zip` em navegadores sem `showSaveFilePicker`).
