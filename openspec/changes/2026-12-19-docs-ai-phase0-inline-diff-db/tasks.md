# Tasks: Docs AI Phase 0 (`2026-12-19-docs-ai-phase0-inline-diff-db`)

> Single-focus lock: only one task may be `[-]` at a time. Awaiting Gate 2 approval before starting T1. Baseline HEAD `044cc5f`.

- [x] **T1** [REQ-P0-WIDE-DIFF/DB-AUTOFILL]: Add pure `applySelectedDiffEntries` in `src/services/docsAiEditProposal.ts` and `query_database` / `autofill_database_column` tool support in `src/services/docsAiTools.ts` & `src/services/docsAiToolExecutors.ts`. Verify: `pnpm exec tsc --noEmit`.
- [x] **T2** [REQ-P0-WIDE-DIFF]: Create `src/components/docs/ai/DocsAiWideDiffDrawer.tsx` and wire selective apply into `DocsAiProposalCard.tsx`, `DocsAiMessageList.tsx`, `useDocsAiProposalActions.ts`, and `DocsAiPanel.tsx`. Verify: `pnpm exec tsc --noEmit`.
- [x] **T3** [REQ-P0-INLINE-AI]: Implement ProseMirror `Decoration.widget` inline `/ai` streaming preview plugin and anchored prompt/Accept/Discard/Retry bar in `MilkdownDocSurface.tsx`, `MilkdownFloatingUi.tsx`, `BlockEditor.tsx`, and `DocsView.tsx` (zero Undo pollution during stream). Verify: `pnpm exec tsc --noEmit`.
- [x] **T4** [REQ-P0-DB-AUTOFILL]: Add column-header `AI 自动填充` workflow (prompt, batch AI generation, preview, confirm write-back) in `src/components/docs/database/TableDatabaseView.tsx`. Verify: `pnpm check && pnpm build`.
- [x] **T5** [REQ-P0-INLINE-AI/WIDE-DIFF/DB-AUTOFILL]: Add unit tests in `scripts/test-docs-ai-harness.mjs` and CDP E2E assertions in `scripts/verify-docs-ai.mjs`; run `pnpm check`, `pnpm build`, `verify:docs:ai`, `verify:docs:editor`, `verify:geometry`, and independent `/ortho-audit`; write `closure-report.md` and validate OpenSpec `--strict` exit 0.
