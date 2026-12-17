# Change: In-App LLM Automation for the Docs Module (`docs-ai-automation`)

- **Status**: Gate 2 specification awaiting implementation under `/goal` authorization (Gate 1 confirmed by user).
- **Gate 1 archive**: `openspec/raw-requirements/REQ-20261217-docs-ai-automation.md`
- **Rollback baseline**: git tag `rollback-baseline-docs-ai-20261217`, branch `rollback/docs-ai-baseline` at untouched HEAD `658efe2`.
- **Scope**: Docs module only (`DocsView`, block editor, document tables, templates, history, comments, export). Out of scope: Mindmap, Tasks, Launcher, Compare, meeting transcription, external connectors (extension points reserved only).

## Why

The user has an OpenCode Go API key (OpenAI-compatible `https://opencode.ai/zen/go/v1`, raw model IDs from `GET /models`) and wants in-app LLM automation modeled on Notion AI rather than relying on an external MCP client. The first delivery focuses on the Docs module and must deliver three capabilities:

1. Continuous interactive AI inside Docs (multi-turn, streamed, stoppable, clarifying, preview/confirm/undo).
2. Ability to locate the intended document in the local document library and edit it.
3. Ability to locate specific content (selection/block, heading path, quote, list item, table cell) and invoke controlled editing tools.

Today Docs already has a mature local-first block editor, snapshot history, comments, templates, backlinks, global search and table/database support, but no LLM provider gateway, no secure local key storage, no document/content resolver tool layer, no structured edit proposal engine and no interactive AI panel.

## What Changes

- **New Rust L3 gateway** `src-tauri/src/ai_gateway.rs`: OpenCode Go/default OpenAI-compatible chat completions streaming, model listing, connectivity test, cancellation, normalized/redacted errors, DPAPI-protected API key storage outside the repository, non-secret config in existing SQLite `app_settings`.
- **New L1 declarative AI policy/catalog** (`src/components/docs/ai/docsAiCatalog.ts`): provider preset, quick actions/prompts, tool JSON schemas, reason-code labels, risk labels, shortcuts. Zero business literals in L2.
- **New L2 pure engines** (`src/utils/`): inline HTML range engine, markdown→DocBlock engine, document search/ranking engine, content anchor locator, atomic document edit/proposal engine (risk, diff, signature, undo), generic agent tool-calling loop with injected model/tool dependencies, auto-apply policy.
- **New L3 services** (`src/services/`): `docsAiGateway.ts` (Tauri IPC + test-only preview hook), `docsAiTools.ts` (tool execution + proposal registry + apply/reject/undo/create), `docsAiStore.ts` (local sessions + audit log, bounded/clearable).
- **New L4 UI** (`src/components/docs/ai/`): `DocsAiPanel.tsx` (multi-turn streamed chat with tool-step timeline, document/content candidate cards, edit/create proposal preview cards with apply/reject/undo, quick actions, stop/retry, session history), selection/`/ai`/context-menu quick entry, and `AiSettingsSection.tsx` in Settings.
- **Docs integrations** (minimal, non-regressive): `DocsView` AI toggle + panel mount + `Alt+A` shortcut; `BlockEditor` exposes an imperative `aiBridgeRef` (read/apply/restore/focus/selection) and forwards AI requests; `BlockItem` emits selection context and supports Floating toolbar AI button, `/ai` slash entry, context-menu AI entries; `SettingsModal`/`settingsCatalog` add the `ai` section; `docComments` gains `removeComment` for atomic undo; `package.json` adds new unit/CDP scripts.
- **No changes** to Mindmap, Tasks, Launcher, Compare behaviors or existing docs persistence contracts.

## Impact

- Affected specs: `docs-ai-assistant` (this change).
- Affected code: `src-tauri/Cargo.toml`, `src-tauri/src/ai_gateway.rs` (new), `src-tauri/src/lib.rs`, `src/types/docsAi.ts` (new), `src/utils/docInlineHtmlEngine.ts` (new), `src/utils/docMarkdownBlockEngine.ts` (new), `src/utils/docSearchEngine.ts` (new), `src/utils/docContentLocator.ts` (new), `src/utils/docEditEngine.ts` (new), `src/utils/docsAiAgentEngine.ts` (new), `src/services/docsAiGateway.ts` (new), `src/services/docsAiTools.ts` (new), `src/services/docsAiStore.ts` (new), `src/services/docComments.ts`, `src/components/docs/ai/docsAiCatalog.ts` (new), `src/components/docs/ai/DocsAiPanel.tsx` (new), `src/components/settings/AiSettingsSection.tsx` (new), `src/components/settings/settingsCatalog.ts`, `src/components/settings/SettingsModal.tsx`, `src/components/DocsView.tsx`, `src/components/docs/editor/BlockEditor.tsx`, `src/components/docs/editor/BlockItem.tsx`, `src/components/docs/editor/FloatingFormatToolbar.tsx`, `src/components/docs/editor/SlashMenu.tsx`, `src/components/docs/editor/DocEditorContextMenu.tsx`, `scripts/test-settings-catalog.mjs`, `scripts/test-docs-ai-engines.mjs` (new), `scripts/verify-docs-ai.mjs` (new), `package.json`.
- Preserved Commitments (保持现状清单):
  1. Existing Docs block editing, slash commands, drag/reorder, cross-selection, find/replace, table editing, templates, snapshots history, comments, backlinks, TOC, export, batch import/trash, global search remain unchanged in behavior.
  2. Existing storage keys and SQLite schema (`CURRENT_DB_SCHEMA_VERSION = 2`) remain untouched; AI config uses `app_settings` key-value, sessions/audit use dedicated localStorage keys.
  3. When no API key is configured, Docs opens/edits exactly as before and the AI panel only shows a compact configure prompt on demand.
  4. API keys never appear in repository files, localStorage, console logs, error strings, frontend state after save, or exports.
  5. Mindmap/Tasks/Launcher/Compare modules are untouched.
  6. `pnpm check`, `cargo test`, `pnpm build`, `verify:docs`, `verify:geometry` remain green.
