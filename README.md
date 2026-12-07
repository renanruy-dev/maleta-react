# React Component Vault

Catálogo **local-first** de componentes React próprios, com armazenamento bidirecional em arquivos (`library/<slug>/`), preview dinâmico em `<iframe>` (Auto-Demo no hover do card + palco interativo em modal), switch automático **`TSX | JSX`**, gestão de prompts (`prompt.md`) e inicialização silenciosa no Windows com logs datados (`logs/`).

## Especificação Arquitetural

A documentação completa das decisões de design, contratos de dados e fluxos da interface está em:
- [`docs/superpowers/specs/2026-12-07-react-component-vault-design.md`](docs/superpowers/specs/2026-12-07-react-component-vault-design.md)

## Estrutura da Base Atual

- `library/<slug>/`: Cofre aberto de componentes (`Component.tsx`, `Preview.tsx`, `meta.json`, `prompt.md`, arquivos `.css`/`.module.css` auxiliares e `thumbnail.webp`).
- `server/`:
  - `logger.ts`: Logger com data e hora local (`[YYYY-MM-DD HH:mm:ss]`) gravando em `logs/error.log` e `logs/server-YYYY-MM-DD.log`.
  - `vault.ts`: CRUD em sistema de arquivos, auto-hidratação de pastas criadas via VS Code e busca global (metadados + código + prompt).
  - `api-handler.ts` & `vite-vault-plugin.ts`: API REST local (`/api/*`) + sincronização em tempo real via Server-Sent Events (`/api/events` com `chokidar`).
- `src/`:
  - `lib/code-tools.ts`: Conversor `TSX → JSX` via `sucrase` e analisador automático de dependências npm e estilização (`tailwind`, `css`, `css-modules`).
  - `sandbox/SandboxView.tsx`: Rota isolada `/sandbox/:slug` com `SandboxErrorBoundary` e modos `autodemo` / `interactive`.
  - `App.tsx`: Shell do catálogo (Dark Mode por padrão + botão fixo Claro/Escuro no topo, sidebar de categorias/coleções/favoritos, busca global, grade de cards com hover e modal com viewports, fundo Branco/Escuro e switch `TSX | JSX`).
- `launcher/`:
  - `start-hidden.vbs` & `launch.ps1`: Inicialização com 2 cliques e terminal 100% oculto na porta `5177`, registrando eventuais falhas em `logs/error.log`.
  - `create-shortcut.ps1`: Gera o atalho `React Component Vault.lnk` na Área de Trabalho.
- `tests/`: Suíte automatizada com `Vitest` cobrindo Logger, Code Tools, Vault Storage e API local.

## Comandos

```bash
# Rodar em desenvolvimento (http://localhost:5177)
npm run dev

# Executar suíte de testes automatizados
npm test

# Validar tipagem TypeScript e gerar build de produção
npm run build
```

## Próximas Etapas Planejadas (Roadmap sobre a Base)

1. Transpilador multi-arquivo completo em runtime no `/sandbox` (resolução dinâmica de imports relativos `.css`/`.module.css` e fallback `esm.sh`).
2. Formulário/Drawer completo de `+ Novo Componente` e `Editar Componente` pela interface web.
3. Captura automática de `thumbnail.webp` ao salvar/editar componentes.
4. Editor interativo de `Props & Auto-Demo` (`Preview.tsx`) direto na aba do modal.
