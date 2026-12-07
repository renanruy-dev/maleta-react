# React Component Vault — Especificação de Design Arquitetural

- **Data:** 2026-12-07
- **Status:** Aguardando revisão do usuário
- **Escopo:** Catálogo local-first de componentes React próprios com armazenamento bidirecional em arquivos, preview dinâmico (auto-demo no hover + sandbox interativo em modal), conversão TSX/JSX, gestão de prompts e inicialização silenciosa no Windows com logs datados.

---

## 1. Visão Geral e Objetivos

O **React Component Vault** é uma aplicação web local (`localhost`) projetada para armazenar, catalogar, buscar, pré-visualizar e reutilizar componentes React autorais sem depender de serviços em nuvem, Docker ou bancos de dados binários fechados.

### Objetivos Principais
1. **Armazenamento Local e Bidirecional:** Todos os componentes residem em pastas e arquivos reais dentro de `library/<slug>/`, podendo ser criados/editados tanto pela interface web quanto diretamente pelo VS Code ou Antigravity.
2. **Suporte Multi-Estilo e Multi-Arquivo:** Aceitar no mesmo catálogo componentes de arquivo único ou múltiplos arquivos usando **Tailwind CSS**, **CSS puro**, **CSS Modules** e bibliotecas externas do ecossistema React (`lucide-react`, `framer-motion`, utilitários estilo `shadcn/ui`, etc.).
3. **Extração TSX ↔ JSX sem Duplicação:** Manter apenas um código-fonte em `.tsx` e disponibilizar um switch `TSX | JSX` na visualização/cópia que extrai automaticamente o código JavaScript limpo quando necessário.
4. **Experiência Visual Fluida (Card vs. Modal):**
   - Cards leves com capa estática em repouso.
   - Expansão suave no hover reproduzindo um **auto-demo** dinâmico do componente (ou mantendo apenas a capa estática para componentes marcados como pesados).
   - Modal amplo com o componente 100% interativo, controles de viewport (`Desktop / Tablet / Mobile`), fundo do preview (`Branco / Escuro`), ajuste de Props/`Preview.tsx`, cópia de código e cópia do prompt descritivo.
5. **Execução Silenciosa e Observável no Windows:** Abrir com dois cliques em atalho na Área de Trabalho com terminal oculto, gravando logs de execução e erros com data e hora na pasta `logs/`.

### Não-Objetivos (Fora de Escopo)
- Autenticação multiusuário, banco de dados externo (Supabase/Postgres) ou publicação em nuvem.
- Conversão automática entre Tailwind CSS e CSS puro.
- Editor de código completo lado a lado em tempo real dentro do modal de visualização (a edição completa ocorre no fluxo dedicado de Criar/Editar ou no editor de código externo; o modal foca em inspeção, props/`Preview.tsx` e cópia).
- Gravação headless de vídeo via Playwright/FFmpeg ou fundo quadriculado no preview.

---

## 2. Arquitetura do Sistema

A aplicação roda em um único processo Node local na porta dedicada **`5177`** (evitando conflito com a porta `5173` usada por projetos Vite comuns do usuário), servindo tanto a interface React do catálogo quanto a API local de arquivos e a rota isolada de sandbox.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Navegador / PWA (http://localhost:5177)              │
│                                                                         │
│  ┌───────────────────────────────┐   ┌───────────────────────────────┐  │
│  │       Catalog UI Shell        │   │   Sandbox Iframe (/sandbox)   │  │
│  │ - Tema Dark (padrão) / Light  │   │ - Isolamento total de CSS     │  │
│  │ - Sidebar (Categ/Coleç/Stack) │   │ - Tailwind JIT + CSS Modules  │  │
│  │ - Busca Global (Meta+Código)  │◄─►│ - Transpilador Sucrase        │  │
│  │ - Cards (Capa + Hover Demo)   │   │ - Mode: autodemo | interactive│  │
│  │ - Modal Grande + Switch TSX   │   │ - SandboxErrorBoundary        │  │
│  └──────────────┬────────────────┘   └──────────────┬────────────────┘  │
└─────────────────┼───────────────────────────────────┼───────────────────┘
                  │ REST (/api/*) + SSE (/api/events) │
┌─────────────────▼───────────────────────────────────▼───────────────────┐
│                     Servidor Local Node + Vite (Porta 5177)             │
│                                                                         │
│  ┌────────────────────┐  ┌────────────────────┐  ┌───────────────────┐  │
│  │   Vault Storage    │  │   Chokidar Watcher │  │ Timestamp Logger  │  │
│  │ CRUD em library/*  │  │ Sync VS Code ➔ UI  │  │   logs/*.log      │  │
│  └─────────┬──────────┘  └─────────┬──────────┘  └─────────┬─────────┘  │
└────────────┼───────────────────────┼───────────────────────┼────────────┘
             ▼                       ▼                       ▼
      pasta library/          pasta library/           pasta logs/
```

### Unidades Isoladas e Responsabilidades

1. **`server/logger.ts` (Timestamped Logger)**
   - Registra eventos e erros com carimbo `[YYYY-MM-DD HH:mm:ss]` (horário local).
   - Grava erros consolidados em `logs/error.log` e histórico diário em `logs/server-YYYY-MM-DD.log` (mantendo retenção automática dos últimos 14 dias).
2. **`server/vault.ts` (Vault Storage & Auto-Hydration)**
   - Gerencia leitura, criação, edição e exclusão das pastas em `library/<slug>/`.
   - **Auto-hidratação:** Se o usuário criar uma pasta manualmente no VS Code contendo apenas um arquivo `.tsx` (sem `meta.json`), o serviço gera `meta.json` com valores padrão derivados do nome da pasta/arquivo, extrai dependências dos `import`s e disponibiliza o item imediatamente na UI.
3. **`server/watcher.ts` (Bidirectional File Watcher)**
   - Monitora `library/` via `chokidar` (ignorando escritas originadas pela própria API por hash/timestamp curto para evitar loop) e transmite eventos Server-Sent Events (`GET /api/events`) para atualizar a interface aberta sem recarregar a página.
4. **`src/lib/code-tools/` (Code Transformer & Dependency Analyzer)**
   - **Conversor `TSX → JSX`:** Usa `sucrase` (`transforms: ['typescript']`, mantendo JSX intacto) para remover tipagens, interfaces e generics de qualquer arquivo `.tsx`/`.ts` sob demanda, entregando código `.jsx`/`.js` limpo.
   - **Detector de Stack e Dependências:** Faz parsing dos `import`s de todos os arquivos do componente, classifica a estilização (`tailwind`, `css`, `css-modules`) e lista pacotes npm externos (ignorando relativos `./` e `react`/`react-dom`) para filtros e para o botão `Copiar npm install`.
5. **`src/sandbox/` (Isolated Component Runtime — rota `/sandbox/:slug`)**
   - Página dedicada renderizada apenas dentro de `<iframe>` (`same-origin`).
   - Compila em runtime os múltiplos arquivos do componente, resolve imports relativos entre eles (`./SubComponent`, `./hooks`, `./styles.css`, `./Button.module.css`), injeta `@/lib/utils` (`cn`) por padrão, serve bibliotecas comuns localmente (`react`, `react-dom`, `lucide-react`, `framer-motion`, `clsx`, `tailwind-merge`) para funcionamento offline e resolve pacotes extras via Import Map (`https://esm.sh/<pacote>?external=react,react-dom`).
   - Protegido por `SandboxErrorBoundary`: erros de sintaxe ou execução exibem diagnóstico amigável dentro do frame e enviam o erro ao logger sem afetar o catálogo.
6. **`src/lib/thumbnail.ts` (Thumbnail Capturer)**
   - Captura o container renderizado dentro do `iframe` na resolução base `1280×800` utilizando `modern-screenshot` (`domToWebp`) e envia para `POST /api/components/:slug/thumbnail`, salvando `thumbnail.webp` no disco.
7. **`src/ui/` (Catalog UI Shell)**
   - Interface completa do catálogo com gerenciamento de tema (Dark padrão / Light), filtros combináveis, grade responsiva de cards, modal de inspeção e formulário/drawer de criação e edição de componentes.

---

## 3. Estrutura de Arquivos e Contrato de Dados

### Limpeza Inicial do Repositório
Na etapa de implementação, os artefatos temporários do teste anterior com Ladle (`@ladle/react`, `src/components/ActionButton*`, `start-ladle.bat` e o atalho `Ladle - React Library.lnk` na Área de Trabalho) serão removidos e substituídos pela estrutura definitiva abaixo.

### Estrutura na Raiz do Projeto
```text
React components libraly/
├── launcher/
│   ├── start-hidden.vbs         # Entrada invisível chamada pelo atalho .lnk
│   ├── launch.ps1               # Sobe servidor oculto (se não ativo) e abre navegador
│   └── create-shortcut.ps1      # Cria/atualiza atalho na Área de Trabalho
├── library/                     # Cofre aberto dos componentes do usuário
│   ├── _taxonomies.json         # Categorias e coleções vazias cadastradas pelo usuário
│   └── <component-slug>/
│       ├── meta.json            # Metadados de catalogação e configuração de preview
│       ├── prompt.md            # Prompt descritivo salvo para criar o componente
│       ├── thumbnail.webp       # Capa estática gerada para o card
│       ├── Component.tsx        # Arquivo principal (configurável em entryFile)
│       ├── Preview.tsx          # (Opcional) Props de exemplo + lógica de AutoDemo
│       └── ...                  # (Opcional) Outros arquivos (.tsx, .ts, .css, .module.css)
├── logs/
│   ├── error.log                # Erros consolidados com data, hora, origem e stack
│   └── server-YYYY-MM-DD.log    # Log operacional diário do servidor
├── server/                      # Backend local acoplado ao Vite / Express
├── src/                         # Código-fonte da interface do catálogo e do /sandbox
└── package.json
```

### Schema de `library/<slug>/meta.json`
```json
{
  "slug": "hero-saas-dark",
  "name": "Hero SaaS Dark",
  "description": "Seção hero escura com badge animado, título em destaque e dois botões de ação.",
  "category": "Hero",
  "tags": ["dark", "animado", "landing-page"],
  "collections": ["Site Institucional", "Templates SaaS"],
  "favorite": false,
  "entryFile": "Component.tsx",
  "previewFile": "Preview.tsx",
  "staticHoverOnly": false,
  "defaultPreviewBg": "dark",
  "defaultProps": {},
  "dependencies": ["lucide-react", "framer-motion"],
  "styling": ["tailwind"],
  "createdAt": "2026-12-07T13:00:00.000Z",
  "updatedAt": "2026-12-07T13:00:00.000Z"
}
```

### Convenção do `Preview.tsx` (Props & Auto-Demo)
Quando um componente exige props obrigatórias ou quando o usuário deseja que ele execute uma animação demonstrativa ao passar o mouse no card:
- O arquivo `Preview.tsx` recebe `{ isAutoDemo: boolean, customProps: Record<string, unknown> }`.
- Quando `isAutoDemo === true` (card em hover), o `Preview.tsx` pode executar ciclos automáticos simples (ex.: alternar abas, abrir/fechar um estado ou animar entrada a cada intervalo) sem depender de interação manual.
- Se o componente não tiver `Preview.tsx`, o runtime monta diretamente o componente exportado por `entryFile` passando `defaultProps` (se definidos).

---

## 4. Especificação da Interface e Fluxos de Uso

### 4.1 Tema e Cabeçalho Superior
- **Tema Padrão:** Inicia em **Dark Mode** na primeira execução, persistindo a escolha do usuário em `localStorage`.
- **Barra Superior Fixa:**
  - Campo de **Busca Global** (atalho `Ctrl+K`): pesquisa em tempo real no nome, descrição, categoria, tags, coleções, **conteúdo de todos os arquivos de código** e **conteúdo do `prompt.md`** (exibindo um badge sutil no card quando o termo foi encontrado dentro do código ou do prompt).
  - Botão **Alternar Modo Claro / Escuro** sempre visível no topo.
  - Indicador discreto de **Status / Logs** (permite visualizar os últimos registros de `logs/error.log` e encerrar o servidor em segundo plano caso desejado).
  - Botão primário **`+ Novo Componente`**.

### 4.2 Menu Lateral de Catalogação (Sidebar)
Inspirado na lógica funcional de diretórios de componentes, mas com identidade visual própria e limpa:
1. **Visões Rápidas:** `Todos os Componentes` (contador total) e `Favoritos` (contador).
2. **Categorias (com contador):** Lista de categorias criadas livremente (ex.: `Hero`, `Pricing`, `Navbar`, `Cards`, `Botões`, `Inputs`, `Footer`), com botão `+` para adicionar/renomear categoria.
3. **Coleções / Pastas de Projeto:** Permite agrupar componentes transversais para um projeto específico (ex.: `Cliente X`, `Dashboard Financeiro`) — um componente tem uma categoria principal e pode estar em zero ou mais coleções.
4. **Filtro por Stack / Dependências:** Chips/itens gerados a partir das tecnologias presentes (`Tailwind`, `CSS`, `CSS Modules`, `framer-motion`, `lucide-react`, etc.) + filtro combinado por **Tags** na área superior da grade.

### 4.3 Grade de Cards e Preview Dinâmico no Hover
- **Card em Repouso:**
  - Moldura em proporção `16:10` exibindo `thumbnail.webp` (ou fallback visual limpo caso a capa ainda não tenha sido gerada).
  - Rodapé compacto com **Nome do componente**, **Categoria**, ícone de **Favorito** e badges resumidos da stack (`TW`, `CSS`, ícones/siglas de libs principais) + badge discreto `Estático` caso `staticHoverOnly` esteja ativo.
- **Card em Hover (Debounce de `180ms`):**
  - O card expande suavemente (`scale` sutil com elevação visual e sombra).
  - **Componentes normais (`staticHoverOnly: false`):** Monta `<iframe src="/sandbox/:slug?mode=autodemo&bg=...">` escalado proporcionalmente a partir de `1280×800` via `transform: scale(...)` e com `pointer-events: none` no documento interno, reproduzindo a animação/auto-demo do componente sem roubar cliques ou scroll. Ao retirar o mouse, o `iframe` é desmontado imediatamente (no máximo **1** `iframe` de hover ativo por vez em toda a página).
  - **Componentes pesados (`staticHoverOnly: true`):** Apenas expande o card mantendo a imagem estática `thumbnail.webp`, evitando qualquer travamento.
  - No rodapé/overlay do card expandido aparece em destaque o botão **`Abrir`** (acompanhado de um botão secundário discreto de ícone **`Editar`**, permitindo abrir o formulário de edição direto sem montar o preview caso um código colado contenha loop/erro pesado).

### 4.4 Modal Grande do Componente
Aberto ao clicar em **`Abrir`** (fecha com `Esc`, botão `X` ou clique fora, preservando busca e scroll da grade):

1. **Cabeçalho do Modal:**
   - Nome, categoria, tags, coleções, botão **Favoritar**, botão **Editar Componente** (abre modal/tela de edição dos arquivos e metadados) e botão **Excluir** (com confirmação).
2. **Palco de Preview Interativo (`<iframe>` com `mode=interactive`):**
   - Componente 100% clicável e testável pelo usuário.
   - **Barra de controles do palco:**
     - **Tamanho de Tela:** `Desktop (100%)` | `Tablet (768px)` | `Mobile (375px)` (redimensiona a largura real do `iframe` para acionar media queries reais).
     - **Fundo do Preview:** Switch **Branco** (`#ffffff`) | **Escuro** (`#09090b`, ativando também a classe `.dark` no `iframe`). *(Sem opção quadriculada).*
     - **Recarregar Preview** (reinicia animações/estados) e **Capturar Capa** (regenera `thumbnail.webp` a partir do estado visível atual).
3. **Seções / Abas de Conteúdo do Modal:**
   - **Descrição & Detalhes:** Descrição de uso, coleções vinculadas, dependências externas detectadas e botão rápido **`Copiar npm install ...`** (exibido quando houver pacotes externos).
   - **Código:**
     - Abas para navegar entre os arquivos do componente quando houver múltiplos arquivos (`Component.tsx`, `styles.css`, `useHook.ts`, etc.).
     - **Botão Switch `TSX | JSX`:** Disponível para arquivos TypeScript (`.tsx`/`.ts`), alternando instantaneamente tanto a visualização formatada com syntax highlight quanto o conteúdo copiado.
     - Botão **`Copiar Código`** (copia o arquivo atual na modalidade `TSX` ou `JSX` selecionada) e, caso existam múltiplos arquivos, botão secundário **`Copiar Todos os Arquivos`**.
   - **Prompt:**
     - Exibe o texto salvo em `prompt.md` + botão destacado **`Copiar Prompt`**.
   - **Props & Auto-Demo (`Preview.tsx`):**
     - Permite editar valores de `defaultProps` (JSON/formulário chave-valor rápido) e editar/salvar o arquivo `Preview.tsx` para configurar props obrigatórias ou ajustar o comportamento do `AutoDemo` exibido no hover do card, atualizando o palco imediatamente ao salvar.

### 4.5 Fluxo de Criação e Edição de Componente (`+ Novo Componente` / `Editar`)
- Formulário limpo contendo:
  - **Metadados:** Nome (gera `slug` automaticamente na criação), Descrição, Categoria (selecionar existente ou digitar nova), Tags, Coleções, Fundo padrão do preview (`Escuro` ou `Branco`) e checkbox **"Componente pesado (usar apenas preview estático no hover do card)"**.
  - **Gerenciador de Arquivos do Componente:** Abas de arquivos começando com `Component.tsx`, botão `+ Adicionar arquivo` (ex.: `styles.css`, `Card.module.css`, `data.ts`, `Preview.tsx`), renomear/remover arquivo auxiliar e definir qual é o arquivo principal (`entryFile`).
  - **Campo de Prompt (`prompt.md`):** Área de texto dedicada para colar ou escrever o prompt de criação do componente.
- **Ao Salvar:** Grava todos os arquivos em `library/<slug>/`, renderiza o componente em um container oculto/modal para capturar automaticamente a primeira `thumbnail.webp` (caso ainda não exista ou o código tenha mudado) e exibe o componente atualizado.

---

## 5. Inicialização Oculta (2 Cliques) e Logs de Erro

1. **Atalho na Área de Trabalho (`React Component Vault.lnk`):**
   - Aponta para `wscript.exe "c:\Users\Windows\Desktop\React components libraly\launcher\start-hidden.vbs"`.
   - O `.vbs` invoca `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File launcher\launch.ps1`, garantindo que **nenhuma janela de terminal fique aberta ou visível**.
2. **Idempotência e Tratamento de Falha de Boot (`launch.ps1`):**
   - Testa `http://localhost:5177/api/health`.
   - Se o servidor já estiver ativo, apenas abre `http://localhost:5177` no navegador padrão do Windows.
   - Se não estiver ativo, inicia o servidor Node em background redirecionando saídas não tratadas para `logs/`, aguarda `/api/health` responder (até 15 segundos) e abre o navegador.
   - Caso o servidor falhe ao subir, grava o erro completo com data e hora em `logs/error.log` e exibe um alerta nativo do Windows informando o caminho do arquivo de log para diagnóstico imediato.
3. **Formato Padronizado dos Logs (`logs/error.log` e `logs/server-YYYY-MM-DD.log`):**
   ```text
   [2026-12-07 10:58:14] [ERROR] [SANDBOX:hero-saas-dark] SyntaxError: Unexpected token (Component.tsx:18:4)
   [2026-12-07 11:02:03] [ERROR] [VAULT:watcher] Falha ao ler meta.json em library/card-broken/meta.json: Unexpected end of JSON input
   ```
   - Erros dentro do `iframe` de componentes também são reportados silenciosamente via `POST /api/logs/client-error` (com deduplicação para não inundar o arquivo) para que o usuário tenha histórico datado tanto de falhas do sistema quanto de componentes quebrados.

---

## 6. Tratamento de Erros e Casos de Borda

- **Componente quebrado ou com import inexistente:** Isolado pelo `SandboxErrorBoundary` dentro do `iframe`; nunca derruba o catálogo e exibe mensagem clara indicando linha/arquivo ou pacote ausente.
- **Loop infinito acidental em código colado:** Como o preview roda em `iframe` que é desmontado ao fechar o modal ou sair do hover (e o hover possui opção `staticHoverOnly`), o usuário consegue marcar o item como `staticHoverOnly` ou abrir "Editar Componente" direto sem precisar montar o preview se necessário.
- **`meta.json` editado manualmente com JSON inválido no VS Code:** O `VaultStorage` captura o erro de parse, registra em `logs/error.log` com data/hora, preserva o arquivo original sem sobrescrevê-lo e carrega metadados de fallback em memória com aviso visual no card para o usuário corrigir.
- **Conflito de nomes (`slug`):** Ao criar pela UI um componente com nome já existente, sugere/aplica sufixo incremental (`hero-saas-2`).

---

## 7. Estratégia de Testes e Verificação

1. **Testes Automatizados (`Vitest`):**
   - `code-tools.test.ts`: conversão fiel `TSX → JSX` (interfaces, `type`, `as const`, generics `<T,>()`, props tipadas) e extração precisa de pacotes npm e arquivos CSS/CSS Modules.
   - `vault.test.ts`: CRUD completo em diretório temporário, auto-hidratação de pasta criada manualmente só com `.tsx`, resiliência a `meta.json` malformado e busca global (metadados + código + `prompt.md`).
   - `logger.test.ts`: escrita formatada com data/hora em `error.log` e arquivo diário.
2. **Validação End-to-End Local:**
   - Inicialização via script do launcher verificando `/api/health`, criação de logs em `logs/` e abertura no navegador.
   - Teste real com 3 componentes de stacks distintas: (1) Tailwind + `lucide-react` + `framer-motion` com `AutoDemo`, (2) Multi-arquivo com CSS Modules (`.module.css`), e (3) Componente marcado como `staticHoverOnly`.
   - Verificação visual do switch Dark/Light do catálogo, switch `TSX | JSX`, viewports `Desktop / Tablet / Mobile`, fundos `Branco / Escuro` e geração de `thumbnail.webp`.
