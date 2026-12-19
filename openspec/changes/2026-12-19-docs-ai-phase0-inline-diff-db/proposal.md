# Proposal: Docs AI Phase 0 — Inline `/ai`, Wide Diff Drawer & DB Autofill (`2026-12-19-docs-ai-phase0-inline-diff-db`)

## Why
1. **Inline `/ai` currently jumps to the narrow right sidebar (`REQ-P0-INLINE-AI`)**: Users want Notion-style inline `/ai` prompt & streaming preview right at the cursor inside ProseMirror without polluting Undo until accepted.
2. **Long AI proposals are cramped in a 372px sidebar (`REQ-P0-WIDE-DIFF`)**: Reviewing multi-block diffs (`>= 3` blocks or tables) requires a wide side-by-side Before/After drawer with per-block selective apply.
3. **TableDatabaseView lacks AI Autofill (`REQ-P0-DB-AUTOFILL`)**: Users cannot query structured multi-dimensional tables from Docs AI or batch-fill a column using AI.

## What Changes
- **L2 Pure Engines (`src/utils/docsAiProposalDiffEngine.ts` or in `src/services/docsAiEditProposal.ts`)**: Pure deterministic `applySelectedProposalDiff(...)` helper to apply a chosen subset of `DocsAiDiffEntry` items onto base `DocBlock[]`, plus pure DB autofill prompt/row-patch builder.
- **L3 Tools (`src/services/docsAiTools.ts`, `src/services/docsAiToolExecutors.ts`)**: Add `query_database` and `autofill_database_column` tools for structured `DbCollection` access.
- **L4 Inline ProseMirror `/ai` (`src/components/docs/editor/MilkdownDocSurface.tsx`, `MilkdownFloatingUi.tsx`, `BlockEditor.tsx`, `DocsView.tsx`)**: Add ProseMirror `Decoration.widget` inline streaming preview plugin + anchored inline AI prompt/action bar (`Accept / Discard / Try Again / Continue in Panel`).
- **L4 Wide Diff Drawer (`src/components/docs/ai/DocsAiWideDiffDrawer.tsx`, `DocsAiProposalCard.tsx`, `DocsAiMessageList.tsx`, `DocsAiPanel.tsx`)**: Wide side-by-side Before/After modal with per-entry checkboxes and selective apply.
- **L4 TableDatabaseView AI Autofill (`src/components/docs/database/TableDatabaseView.tsx`)**: Column header `AI 自动填充` action with prompt popover, streaming batch generation, preview, and confirmed save.
- **Verification**: Add unit tests (`scripts/test-docs-ai-harness.mjs`) and CDP E2E assertions (`scripts/verify-docs-ai.mjs`); run `pnpm check`, `pnpm build`, `verify:docs:ai`, `verify:docs:editor`, `verify:geometry`, and independent `/ortho-audit`.

## Impact
- **Strictly isolated to Docs & Docs AI modules**. Zero changes to MindMap, Compare, Tasks, Launcher, SQLite schema, or Rust backend.
