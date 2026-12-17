# Tasks: Docs AI Automation

> Single-focus lock: only one task may be `[-]` at a time. Gate 2 approved under `/goal` authorization; baseline tag `rollback-baseline-docs-ai-20261217` / branch `rollback/docs-ai-baseline`.

## 1. Rust Gateway (L3)
- [x] **T1** Add `reqwest` (0.13) + windows-sys `Win32_Security_Cryptography` feature to `src-tauri/Cargo.toml`; verify offline `cargo check` compiles.
- [x] **T2** Implement `src-tauri/src/ai_gateway.rs`: config get/save (non-secret in `app_settings`, DPAPI key file outside repo), model list, connectivity test, streaming chat via Tauri `Channel`, cancellation registry, SSE/tool-call accumulator, error classification + secret redaction; unit tests.
- [x] **T3** Register `ai_gateway` module and commands in `src-tauri/src/lib.rs`; `cargo test --manifest-path src-tauri/Cargo.toml` exit 0.

## 2. L1 Catalog + L2 Pure Engines + Types
- [x] **T4** Create `src/types/docsAi.ts` and L1 `src/components/docs/ai/docsAiCatalog.ts` (provider preset, prompts, tool schemas, policies, labels, quick actions).
- [x] **T5** Implement `src/utils/docInlineHtmlEngine.ts` + `docMarkdownBlockEngine.ts`.
- [x] **T6** Implement `src/utils/docSearchEngine.ts` + `docContentLocator.ts`.
- [x] **T7** Implement `src/utils/docEditEngine.ts` + `src/utils/docsAiAgentEngine.ts`.
- [x] **T8** Write `scripts/test-docs-ai-engines.mjs` covering positive/heterogeneous/negative cases; run `node scripts/test-docs-ai-engines.mjs`.

## 3. L3 Services
- [x] **T9** Implement `src/services/docsAiGateway.ts` (Tauri invoke/Channel, cancellation, normalized errors, test-only preview hook) and `src/services/docsAiStore.ts` (bounded sessions + audit, clearable).
- [x] **T10** Add `removeComment` to `src/services/docComments.ts`; implement `src/services/docsAiTools.ts` (tool execution, proposal registry, apply/reject/undo, create doc, template expansion, comments, navigation/scope checks, auto-apply policy).

## 4. L4 UI & Docs Integration
- [x] **T11** Implement `src/components/docs/ai/DocsAiPanel.tsx` (chat, streaming, stop/retry, steps, candidate cards, proposal cards, quick actions, session history, config prompt) + selection/`/ai` entry handling.
- [x] **T12** Implement `src/components/settings/AiSettingsSection.tsx`; update `settingsCatalog.ts`, `SettingsModal.tsx`; update `scripts/test-settings-catalog.mjs`; run `node scripts/test-settings-catalog.mjs`.
- [x] **T13** Integrate `DocsView` (AI toggle, `Alt+A`, `aiBridgeRef`, host bridge, panel mount) and `BlockEditor` (`aiBridgeRef`, `onRequestAiAction`, selection capture, snapshot apply/restore).
- [x] **T14** Integrate `BlockItem` (selection capture, FloatingFormatToolbar AI button, `/ai` slash + Enter handling), `FloatingFormatToolbar.tsx`, `SlashMenu.tsx`, `BlockContextMenu.tsx`, `DocEditorContextMenu.tsx`.
- [x] **T15** Run `pnpm check` (tsc + unit + static guards) and `pnpm build`.

## 5. Verification & Audit
- [x] **T16** Add `scripts/verify-docs-ai.mjs` CDP E2E (no-key, configure mock, inline quick action & context menu preview/cancel/apply/undo, `/ai` structured blocks, doc candidate selection, content ambiguity, table cell edit, create-doc confirm/cancel, stop/retry, session history) and `package.json` scripts; run `node scripts/verify-docs-ai.mjs`.
- [x] **T17** Run regression gates: `pnpm check`, `cargo test --manifest-path src-tauri/Cargo.toml`, `pnpm build`, `pnpm run verify:docs`, `pnpm run verify:geometry`.
- [x] **T18** Independent `/ortho-audit` review of L2/L3 diff; fix findings, re-run affected commands.
- [x] **T19** Archive OpenSpec change to `openspec/changes/archive/`, update `openspec/specs/`, run `openspec validate`; commit with rollback baseline preserved.
