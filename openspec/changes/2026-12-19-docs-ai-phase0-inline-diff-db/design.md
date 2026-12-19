# Design: Docs AI Phase 0 (Inline `/ai`, Wide Diff Drawer & DB Autofill)

## 1. L0–L4 Architecture

- **L2 Pure Engines (`src/services/docsAiEditProposal.ts`)**:
  - `applySelectedDiffEntries(baseBlocks, proposal, selectedBlockIds)`: deterministically applies only the checked `DocsAiDiffEntry` items (`add` / `modify` / `delete`) onto `baseBlocks` without touching unchecked entries.
- **L3 Services / Tools (`src/services/docsAiTools.ts`, `src/services/docsAiToolExecutors.ts`)**:
  - `query_database`: reads `DbCollection` schema + rows (read-only).
  - `autofill_database_column` helper / `streamInlineDocAi` service bridge reusing existing `streamAiChat` in `docsAiGateway.ts`.
- **L4 UI**:
  - `MilkdownDocSurface.tsx` + `MilkdownFloatingUi.tsx`: `inlineAiDecorationPlugin` (`PluginKey` + `Decoration.widget` rendered at `anchorPos`) + anchored `InlineAiPromptBar` (`Prompt -> Streaming -> Ready [Accept/Discard/Try Again/Continue in Panel]`).
  - `DocsAiWideDiffDrawer.tsx` + `DocsAiProposalCard.tsx` + `DocsAiPanel.tsx`: wide `Dialog` (`max-w-4xl`) with Before/After columns + checkboxes + `onApplySelected`.
  - `TableDatabaseView.tsx`: column menu `AI 自动填充` popover with prompt, batch generation using `streamAiChat`, preview list, and save.
