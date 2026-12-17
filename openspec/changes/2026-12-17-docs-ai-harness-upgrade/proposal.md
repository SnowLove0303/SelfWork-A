# Change: Docs AI Harness Upgrade (`docs-ai-harness-upgrade`)

- **Status**: Gate 2 specification awaiting implementation under `/goal` authorization (Gate 1 decision defaults Q-UPG-01..10 approved by `/goal 执行`).
- **Gate 1 record**: `openspec/raw-requirements/REQ-20261217-docs-ai-harness-upgrade.md` (verbatim inputs, RTM `REQ-UPG-01..11`, issues `[ISSUE-01..17]`, verifiers `V-01..14`).
- **Baseline / rollback**: HEAD `90cbe38`, tag `rollback-baseline-docs-ai-20261217` (at `658efe2`).
- **Scope**: Docs module, Docs AI services/engines/UI and AI Settings section only. No changes to Mindmap, Tasks, Launcher or Compare. SQLite changes are additive only (schema v2 → v3).

## Why

The in-app Docs AI assistant was verified mostly through a frontend mock hook, while real provider usage fails or degrades:
- Transport/protocol defects: chunk-boundary UTF-8 corruption, drop-prone 120 ms `resp.chunk()` polling, no retry/backoff on 429/5xx/network errors, non-stream tool arguments only accepted as strings, no context-overflow recognition, strict provider parameter compatibility.
- Harness gaps versus DeepSeek Harness (DSH): no token/context budget telemetry, no tool-result pruning, no summary compaction or `/compact`, no overflow recovery, no resumable runtime history across restart, no model retry policy.
- Interaction gap versus Notion AI: plain-text answers (`whitespace-pre-wrap`), no rich Markdown/table/code/math rendering, no citations, no collapsible tool/reasoning groups, no per-message copy/retry, no inline selection preview/accept/discard/try-again.
- Tool/context gap: small docs not auto-included, minimal document/content retrieval provenance, strict argument validation with generic errors, no per-operation repair hints, proposals only in an in-memory map, and stored `autoApplyLowRisk: true` can silently write before confirmation.
- Maintainability: `ai_gateway.rs` (~58 KB), `DocsAiPanel.tsx` (~71 KB) and `docsAiTools.ts` (~40 KB, near limit) mix transport, protocol, persistence, policy and UI state, contravening the >50 KB anti-monolith rule.

## Decisions (Gate 1 Q-UPG-01..10)

| ID | Decision |
| :--- | :--- |
| Q-UPG-01 | **A** — DSH-class reliable harness + rich text/steps/citations/context telemetry & compaction + Notion inline selection AI & `/ai` + upgraded doc/content locator and edit tools. Defer refreshable summary block, table Autofill, web search, memory, multi-agent. |
| Q-UPG-02 | **A** — OpenCode Go primary (`https://opencode.ai/zen/go/v1`, target `muse-ember-1.1`) + generic OpenAI-compatible endpoint with capability detection/degradation. |
| Q-UPG-03 | **A** — Preview-confirm default; low-risk auto-apply requires explicit manual opt-in. One-time migration resets legacy stored `autoApplyLowRisk: true` to `false`; explicit saves persist opt-in. Destructive/批量 operations always require confirmation. |
| Q-UPG-04 | **A** — Side panel primary + inline editor selection preview/accept + `/ai` + `Alt+A`; no separate right canvas. |
| Q-UPG-05 | **A** — Additive SQLite v3 tables for proposals, decisions and resumable session runtime state, with localStorage fallback/mirror for browser/E2E and legacy data compatibility. |
| Q-UPG-06 | **A** — Local heading-aware retrieval chunks, clickable citations, small-document auto context. |
| Q-UPG-07 | **A** — Local docs + edit tools + configurable L1 skills/custom instruction templates only. No web search/fetch, memory, or multi-agent. |
| Q-UPG-08 | **B** — Markdown (GFM tables/code/lists/links) + KaTeX math; Mermaid optional/deferred. |
| Q-UPG-09 | **A** — After all tests pass: build NSIS, overwrite-install `F:\App Location\SelfWork\玄枢.exe` and installed copy, commit and push `origin/main`. |
| Q-UPG-10 | **Yes** — Strict scope isolation; preserve existing SQLite data (additive tables/keys only). |

## What Changes

- **Rust gateway split & reliability (L3/L0)**: replace `src-tauri/src/ai_gateway.rs` with cohesive `src-tauri/src/ai_gateway/` modules (`mod.rs` commands/registry, `protocol.rs` incremental UTF-8/SSE/tool-call accumulator/error classifier/retry/degrade decisions, `credentials.rs` DPAPI/config migration, `transport.rs` retry/backoff/degradation streaming, `persistence.rs` SQLite v3 store). Incremental UTF-8 decoder, cancellation-safe pinned chunk future, bounded retry/backoff for 429/408/5xx/network/timeout before output, structured `context_overflow` classification, provider capability degradation (`tools`/`tool_choice`/`temperature`/`max_tokens`/stream), object/legacy tool argument normalization, usage/finishReason propagation, local mock HTTP integration tests.
- **SQLite v3 additive migration**: `docs_ai_proposals` and `docs_ai_state` tables; Tauri commands `ai_store_load/put/delete/clear` with bounded payloads, kind whitelist and stored-key leak rejection. Config migration marker `docs_ai_policy_v2_migrated` resets legacy auto-apply once.
- **New/extended L1 policies** (`docsAiCatalog.ts` + `docsAiPolicies.ts`): context budget/prune/compact policy, retry policy, error-action hints, tool argument alias/coercion tables, tool metadata/tiers, skill/custom instruction templates, model hints, citation protocol, system prompt updates.
- **New/extended L2 pure engines**: `docsAiContextEngine.ts` (token estimation, telemetry, tool-result pruning, compaction, overflow detection, history pair sanitizer), `docsAiArgsEngine.ts` (generic alias/coercion/repair with injected tables), `docsAiCitationEngine.ts` (citation extraction/validation), `docRetrievalEngine.ts` (heading-aware chunks/ranking), extended `docSearchEngine.ts`/`docEditEngine.ts`/`docsAiAgentEngine.ts` (retry, context preparation/compaction/overflow recovery, usage/finishReason).
- **L3 services split**: `docsAiToolExecutors.ts`, `docsAiEditProposal.ts`, `docsAiProposalStore.ts`, `docsAiPersistence.ts`, with `docsAiTools.ts` as a compatibility barrel; `docsAiGateway.ts` and `docsAiStore.ts` extended for usage/retry, runtime history persistence and migration.
- **L4 UI split & upgrades**: `DocsAiPanel.tsx` container + `useDocsAiConversation.ts`, `DocsAiMarkdown.tsx`, `DocsAiMessageList.tsx`, `DocsAiProposalCard.tsx`, `DocsAiComposer.tsx`, `DocsAiErrorCard.tsx`, `DocsAiContextBar.tsx`, `DocsAiInlineReview.tsx`; rich sanitized Markdown/KaTeX/code, citations with click-to-navigate, collapsible tool/reasoning groups, per-message copy/retry/regenerate, error action cards, context telemetry + `/compact`, inline selection preview/accept/discard/try-again/undo, preflight no-key/no-model notices; `DocsView` robust block navigation; `AiSettingsSection` custom instructions/template hints/clear auto-apply opt-in.
- **Tests & delivery**: extend unit suites (`scripts/test-docs-ai-harness.mjs`), keep existing `test-docs-ai-engines.mjs` / `test-docs-ai-tools-and-capacity.mjs` green, Rust local mock HTTP tests, extended CDP E2E `verify-docs-ai.mjs`, independent OrthoAudit, NSIS build/install/push.

## Impact

- Affected specs: `openspec/specs/docs-ai-assistant/spec.md` (delta in `specs/docs-ai-assistant/spec.md`).
- Affected code: `src-tauri/src/ai_gateway/*`, `src-tauri/src/db_migrations.rs`, `src-tauri/src/lib.rs`; `src/types/docsAi.ts`; `src/components/docs/ai/*`; `src/utils/docsAiContextEngine.ts`, `docsAiArgsEngine.ts`, `docsAiCitationEngine.ts`, `docRetrievalEngine.ts`, `docsAiAgentEngine.ts`, `docSearchEngine.ts`, `docEditEngine.ts`; `src/services/docsAi*.ts`, `src/services/docComments.ts` (existing additive only); `src/components/DocsView.tsx`, `src/components/settings/AiSettingsSection.tsx`; tests/scripts/package.json.
- **Preserved Commitments**:
  1. Existing Docs editing/search/table/templates/history/comments/backlinks/export behaviors and all existing tests remain green.
  2. Existing SQLite schema/data (v2) is preserved; only new tables/indexes and new `app_settings` keys are added (v3). Existing AI sessions/audit localStorage keys stay compatible.
  3. Mindmap, Tasks, Launcher and Compare code/behaviors are untouched.
  4. Human confirmation remains default for edits; rejection/cancel/failure never mutates document blocks.
  5. API Key remains DPAPI-protected only; never returned to frontend or written to localStorage, SQLite plaintext, proposals, sessions, logs, errors, exports or repository. Provider error bodies are redacted.
  6. All existing `data-testid` contracts used by E2E remain functional; new test hooks are additive.
  7. `pnpm check`, `cargo test --manifest-path src-tauri/Cargo.toml`, `pnpm build`, `verify:docs`, `verify:docs:ai`, `verify:geometry` remain green.
  8. No new external network tools; only configured model provider is contacted. Mermaid/refreshable summary/table database Autofill/web search/memory/multi-agent remain extension points.
