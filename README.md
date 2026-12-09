# Maleta React

**Maleta React** é um catálogo **local-first** de componentes React próprios, com armazenamento aberto em sistema de arquivos (`library/<slug>/`), preview interativo em `<iframe>`, conversão automática **TSX ↔ JSX**, organização por projetos hierárquicos e gestão de prompts.

> Tudo roda localmente na porta `5177`, sem banco de dados externo: cada componente vive em sua própria pasta no disco com sincronização em tempo real.

---

## Principais Recursos

- **Cofre local em arquivos (`library/<slug>/`)**: cada componente possui `Component.tsx`, `Preview.tsx`, `meta.json`, `prompt.md`, arquivos `.css` / `.module.css` opcionais e capa `thumbnail.webp`.
- **Preview em Sandbox isolado (`/sandbox/:slug`)**: bundler em runtime com suporte a múltiplos arquivos relativos, CSS Modules, Tailwind CSS v4, dependências via `esm.sh`, Auto-Demo no hover do card e palco interativo em modal (viewports e fundo claro/escuro).
- **Código TSX | JSX + Syntax Highlighting**: conversão automática de `TSX` para `JSX` via `sucrase` e análise automática de dependências npm e tipo de estilização.
- **Editor Multi-Arquivo e Props & Auto-Demo**: criação, edição e limpeza automática de arquivos órfãos pela interface web, além de aba dedicada para inspecionar e testar o `Preview.tsx`.
- **Capturas de Thumbnail em WebP**: geração automática e manual (`Capturar Capa`) da prévia visual do componente.
- **Projetos Hierárquicos e Tags Unificadas**:
  - Organização em projetos e subpastas (`Projeto/Subpasta`), com vínculo múltiplo sem duplicar arquivos no disco.
  - Tags unificadas (tags personalizadas + tags automáticas de stack/dependências) com filtro multi-tag e busca global (`Ctrl+K`).
- **Seleção em Lote e Lixeira com Desfazer (10s)**: ações em massa para vincular projetos, atribuir tags, exportar `.zip` ou excluir com recuperação rápida em `library/_trash/`.
- **Backup e Portabilidade (`.zip`)**: exportação, backup completo e importação de pacotes `.zip` usando `node:zlib` nativo.
- **Configurações, Tema e PWA**: tema `dark` / `light` / `system`, ordenação padrão, modo otimizado, visualização/cópia de logs datados (`logs/`) e suporte instalável como PWA.
- **Inicialização Silenciosa no Windows (`launcher/`)**: scripts `.vbs` / `.ps1` para abrir o servidor em segundo plano e criar atalho na Área de Trabalho.

---

## Stack Principal

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide React, Framer Motion
- **Sandbox & Code Tools:** `sucrase`, `@tailwindcss/browser`, `modern-screenshot`
- **Backend Local (Plugin Vite):** Node.js (`node:zlib` para `.zip`, `chokidar` + SSE em `/api/events`, API REST em `/api/*`)
- **Testes:** Vitest

---

## Como Rodar

### Pré-requisitos
- Node.js instalado (recomendado v20+)

### Instalação e Execução

```bash
# 1. Instalar dependências
npm install

# 2. Rodar em desenvolvimento (http://localhost:5177)
npm run dev
```

### Outros Comandos

```bash
# Executar suíte de testes automatizados
npm test

# Rodar testes em modo watch
npm run test:watch

# Validar tipagem TypeScript e gerar build de produção
npm run build
```

---

## Estrutura do Repositório

```text
├── library/        # Cofre local dos componentes (<slug>/) e metadados (_taxonomies.json)
├── server/         # API REST local, storage em disco, logger, SSE e empacotamento ZIP
├── src/            # Interface do catálogo, filtros, modais, code-tools e sandbox isolado
├── launcher/       # Inicialização silenciosa no Windows e criação de atalho (.lnk)
├── public/         # Ícones e manifesto PWA (manifest.webmanifest)
├── tests/          # Testes automatizados (API, Vault, Sandbox, Tags, Backup ZIP, Logs)
└── docs/           # Especificações arquiteturais e planos de implementação
```

---

## Documentação Interna

- [Design Spec Inicial (v1)](docs/superpowers/specs/2026-12-07-react-component-vault-design.md)
- [Spec de Projetos, Tags, Lixeira, Lote, ZIP e Configurações](docs/superpowers/specs/2026-12-09-projetos-tags-selecao-configuracoes-spec.md)
