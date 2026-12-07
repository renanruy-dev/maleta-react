# Roadmap de Implementação por Etapas — React Component Vault

- **Data:** 2026-12-07
- **Especificação de Referência:** [`../specs/2026-12-07-react-component-vault-design.md`](../specs/2026-12-07-react-component-vault-design.md)
- **Base Atual Publicada:** Commit `8396055` (`main`)

---

## O que já está concluído na Base (`v0.1.0`)

- [x] **Configuração & Higiene:** Projeto Vite + React 19 + TypeScript + Tailwind CSS v4 + Vitest na porta fixa `5177` e `.gitignore` seguro.
- [x] **Logger Datado (`server/logger.ts`):** Gravação com `[YYYY-MM-DD HH:mm:ss]` em `logs/error.log` e `logs/server-YYYY-MM-DD.log` (retenção de 14 dias).
- [x] **Ferramentas de Código (`src/lib/code-tools.ts`):** Conversão automática `TSX → JSX` via `sucrase` e detecção estática de dependências `npm` + estilos (`tailwind`, `css`, `css-modules`).
- [x] **Vault Storage (`server/vault.ts`):** CRUD em disco (`library/<slug>/`), auto-hidratação de pastas criadas pelo VS Code, resiliência a `meta.json` inválido e busca global (metadados + código + `prompt.md`).
- [x] **API Local & Watcher (`server/api-handler.ts`, `server/vite-vault-plugin.ts`):** Rotas `/api/health`, `/api/components`, `/api/thumbnails/:slug`, `/api/logs/*` e Server-Sent Events (`/api/events` via `chokidar`).
- [x] **Shell Inicial & Launcher (`src/App.tsx`, `src/sandbox/SandboxView.tsx`, `launcher/`):** Tema Dark padrão com botão Claro/Escuro fixo no topo, sidebar inicial, grade de cards, modal base com viewports (`Desktop / Tablet / Mobile`), fundo (`Branco / Escuro`), switch `TSX | JSX` e atalho na Área de Trabalho com terminal oculto.

---

## Etapa 1 — Motor Dinâmico do Sandbox (Multi-Arquivo, Multi-Estilo e Escala Real)

**Objetivo:** Permitir que qualquer componente criado ou colado em tempo real (com um ou vários arquivos, Tailwind, CSS puro, CSS Modules ou bibliotecas externas) compile e rode isolado dentro do `<iframe>` sem reiniciar o servidor.

### Entregáveis
- [ ] Transpilador runtime multi-arquivo com `Sucrase`, resolvendo imports relativos entre arquivos da mesma pasta (`./SubComponent`, `./useHook`, `./data`).
- [ ] Motor Tailwind CSS JIT ativo dentro do `iframe` (suportando qualquer classe utilitária adicionada dinamicamente).
- [ ] Injeção isolada de arquivos `.css` puros e escopo automático de classes para `.module.css` (`import styles from './Card.module.css'`).
- [ ] Resolução híbrida de dependências:
  - Pacotes locais pré-mapeados funcionando **offline** (`react`, `react-dom`, `lucide-react`, `framer-motion`, `clsx`, `tailwind-merge` e utilitário virtual `@/lib/utils` exportando `cn`).
  - Fallback automático via Import Map (`https://esm.sh/<pkg>?external=react,react-dom`) para pacotes npm externos adicionais.
- [ ] Escala proporcional `1280×800` com `transform: scale(...)` no `iframe` do card em hover (`mode=autodemo`), evitando que layouts desktop quebrem para mobile dentro da miniatura do card.

### Arquivos Principais
- `src/sandbox/runtime-bundler.ts` (novo)
- `src/sandbox/css-modules.ts` (novo)
- `src/sandbox/SandboxView.tsx`
- `src/ui/ScaledIframePreview.tsx` (novo)
- `tests/runtime-bundler.test.ts` (novo)

### Critérios de Verificação
- Testes unitários validando resolução de grafo multi-arquivo, transformação de `.module.css` e reescrita de imports externos.
- Renderização ao vivo de 3 componentes distintos (Tailwind + `framer-motion`, CSS Modules multi-arquivo e componente com pacote externo).

---

## Etapa 2 — Criação, Edição Multi-Arquivo e Exclusão pela Interface

**Objetivo:** Habilitar o fluxo completo de cadastro, edição e remoção de componentes diretamente pelo navegador, sincronizado com os arquivos reais em `library/<slug>/`.

### Entregáveis
- [ ] Modal/Drawer completo para **`+ Novo Componente`** e **`Editar Componente`** (acessível pelo topo, de dentro do modal de inspeção e pelo ícone de lápis no card — permitindo corrigir código quebrado sem montar o preview antes).
- [ ] Campos completos de metadados: Nome, Descrição, Categoria (selecionar ou criar nova), Tags em chips, Coleções, Fundo padrão (`Escuro` / `Branco`) e checkbox **"Componente pesado (usar apenas preview estático no hover)"** (`staticHoverOnly`).
- [ ] Gerenciador de múltiplos arquivos por abas: adicionar novo arquivo (`.tsx`, `.ts`, `.css`, `.module.css`, `Preview.tsx`), editar conteúdo, renomear, excluir arquivos auxiliares órfãos em disco e definir o `entryFile`.
- [ ] Campo dedicado para edição do `prompt.md`.
- [ ] Ação rápida de **Favoritar / Desfavoritar** (`PATCH`/`POST`) no card e no modal, e botão **Excluir Componente** com diálogo de confirmação.

### Arquivos Principais
- `src/ui/ComponentEditorModal.tsx` (novo)
- `server/vault.ts` e `server/api-handler.ts` (suporte a limpeza de arquivos removidos na edição e toggle rápido de favorito)
- `src/App.tsx`
- `tests/vault.test.ts` e `tests/api.test.ts`

### Critérios de Verificação
- Criar um componente multi-arquivo pela UI e confirmar gravação exata em `library/<slug>/`.
- Editar, remover um arquivo auxiliar e excluir um componente verificando reflexo imediato no disco e via SSE.

---

## Etapa 3 — Captura Automática e Manual de Capas (`thumbnail.webp`)

**Objetivo:** Gerar e atualizar automaticamente a imagem estática `thumbnail.webp` dos cards em proporção desktop (`1280×800`), mantendo o carregamento da grade instantâneo mesmo com centenas de itens.

### Entregáveis
- [ ] Endpoint `POST /api/components/:slug/thumbnail` recebendo a imagem WebP (base64/binário) e gravando `library/<slug>/thumbnail.webp`.
- [ ] Utilitário de captura (`modern-screenshot` / `domToWebp`) acoplado ao palco `same-origin` do `/sandbox`.
- [ ] Captura automática em background logo após criar/editar um componente (ou na primeira visualização de um componente criado via VS Code que ainda não possua `thumbnail.webp`).
- [ ] Botão **`Capturar Capa`** na barra do palco dentro do Modal Grande para fotografar manualmente o estado visível atual + cache-busting (`?v=updatedAt`) nos cards.

### Arquivos Principais
- `src/lib/thumbnail.ts` (novo)
- `server/api-handler.ts` e `server/vault.ts`
- `src/sandbox/SandboxView.tsx` e `src/App.tsx`
- `tests/thumbnail-api.test.ts` (novo)

### Critérios de Verificação
- Salvar componente novo e confirmar geração física de `library/<slug>/thumbnail.webp` e exibição imediata no card em repouso.

---

## Etapa 4 — Catalogação Avançada, Filtros Combinados e Taxonomias

**Objetivo:** Completar todas as ferramentas de organização, filtragem cruzada e busca rápida da barra lateral e do cabeçalho.

### Entregáveis
- [ ] Gerenciamento de **Categorias** e **Coleções / Pastas de Projeto** pela Sidebar: criar categorias/coleções vazias em `library/_taxonomies.json`, renomear (atualizando os componentes vinculados) e remover.
- [ ] Seção de filtro por **Stack & Dependências** na Sidebar (`Tailwind`, `CSS`, `CSS Modules`, `framer-motion`, `lucide-react`, etc.) com contadores.
- [ ] Barra de filtro rápido por **Tags** (chips clicáveis) e seletor de **Ordenação** (`Recentes`, `Nome A–Z`, `Favoritos primeiro`).
- [ ] Atalho de teclado global `Ctrl+K` para focar a busca instantaneamente.
- [ ] Exibição de badge de diagnóstico no card quando `metaWarning` existir (ex.: `meta.json` corrompido manualmente no editor externo).

### Arquivos Principais
- `server/vault.ts` e `server/api-handler.ts` (rotas `PUT /api/taxonomies`)
- `src/ui/Sidebar.tsx` (extração modular da sidebar)
- `src/ui/FilterBar.tsx` (novo)
- `tests/taxonomies.test.ts` (novo)

### Critérios de Verificação
- Testes unitários de CRUD/renomeação de taxonomias e combinação de filtros (Categoria + Coleção + Stack + Tag + Busca textual).

---

## Etapa 5 — Aba Interativa de `Props & Auto-Demo`, Syntax Highlight e Acabamento PWA

**Objetivo:** Finalizar a experiência avançada de teste/cópia dentro do modal e o acabamento de aplicativo local silencioso.

### Entregáveis
- [ ] **Aba `Props & Auto-Demo` interativa no Modal:** editor prático para alterar `defaultProps` e editar/salvar o `Preview.tsx` diretamente no modal, recarregando o palco ao vivo na hora.
- [ ] **Syntax Highlighting** real na aba de Código (compatível com modo Claro e Escuro) + botão **`Copiar Todos os Arquivos`** formatado com separadores quando o componente possuir múltiplos arquivos.
- [ ] **Suporte PWA:** `public/manifest.webmanifest` + ícones do app para instalação em janela dedicada no Chrome/Edge (*"Instalar aplicativo"*).
- [ ] **Controle do Servidor Oculto:** botão dentro do modal de `Logs / Status` (`POST /api/shutdown` com confirmação) permitindo encerrar o processo em segundo plano sem abrir o Gerenciador de Tarefas.

### Arquivos Principais
- `src/ui/PropsAndDemoTab.tsx` (novo)
- `src/ui/CodeViewer.tsx` (novo)
- `public/manifest.webmanifest` (novo)
- `server/api-handler.ts` e `server/vite-vault-plugin.ts`

### Critérios de Verificação
- Alterar `defaultProps`/`Preview.tsx` no modal e validar atualização imediata do palco e do `AutoDemo` no card.
- Build final (`npm test` + `npm run build`) 100% verde e teste ponta a ponta pelo atalho oculto.
