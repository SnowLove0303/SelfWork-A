# Tasks: Docs Format Toolbar & AI Write-Document Fix (`2026-12-19-docs-toolbar-and-ai-write-fix`)

> Single-focus lock: only one task may be `[-]` at a time. Awaiting Gate 2 approval before starting T1. Baseline HEAD `b0ecff7`.

- [x] **T1** `[ISSUE-01]`: Set `DOC_FORMAT_TOOLBAR_POLICY.defaultOpen = true` in `src/components/docs/editor/docEditorPolicies.ts` and add clear `工具栏` label to `doc-format-toolbar-toggle` in `src/components/docs/editor/DocEditorControlsBar.tsx`. Verify: `pnpm exec tsc --noEmit`.
- [x] **T2** `[ISSUE-02]`: Add `DOCS_AI_BLOCK_TYPE_ALIASES` and expanded arg/op aliases in `src/components/docs/ai/docsAiPolicies.ts`, and implement L3 ACL normalization for top-level `markdown`/`blocks` and `insert_blocks.blocks[]` in `src/services/docsAiEditProposal.ts`. Verify: `pnpm exec tsc --noEmit`.
- [x] **T3** `[ISSUE-01/ISSUE-02]`: Add unit tests in `scripts/test-docs-ai-harness.mjs` & `scripts/test-docs-editor-upgrade.mjs`, plus CDP E2E assertions in `scripts/verify-docs-ai.mjs` / `scripts/verify-docs-editor.mjs`; run `pnpm check`, `pnpm build`, `verify:docs:ai`, `verify:geometry`, and independent `/ortho-audit`; write `closure-report.md` and validate OpenSpec `--strict` exit 0.
