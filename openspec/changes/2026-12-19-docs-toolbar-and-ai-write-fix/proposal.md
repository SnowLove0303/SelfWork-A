# Proposal: Docs Format Toolbar Visibility & AI Write-Document Reliability

## Why
1. **`[ISSUE-01]` Format Toolbar Visibility**: `DOC_FORMAT_TOOLBAR_POLICY.defaultOpen` is `false` and `doc-format-toolbar-toggle` renders only a tiny unlabeled `<Type />` icon, so users entering a document cannot see or easily discover the formatting toolbar.
2. **`[ISSUE-02]` AI Long-Document Write Failure (`OPERATION_INVALID`)**: Models asked to write a structured guide into an empty or active document frequently invoke `propose_doc_edits` with standard aliases (`type` instead of `blockType`, `paragraph`/`heading_1`/`bullet_list`/`code_block` instead of `p`/`h1`/`bullet`/`code`, `text` instead of `content`/`markdown`, or top-level `markdown`/`blocks` without `operations`), triggering `OPERATION_INVALID` (`block_invalid` / `op_required` / `operations_required`) instead of producing a confirmation proposal card.

## What Changes
- **L1 Policy & UI (`[ISSUE-01]`)**:
  - Set `DOC_FORMAT_TOOLBAR_POLICY.defaultOpen` to `true` (preserving `localStorage` user override and `compact` mode `false`).
  - Give `doc-format-toolbar-toggle` in `DocEditorControlsBar.tsx` an explicit `工具栏` label (respecting compact/narrow header budgets so `verify:geometry` passes 26/26).
- **L1 Normalization & L3 ACL (`[ISSUE-02]`)**:
  - Expand `DOCS_AI_ARG_ALIASES`, `DOCS_AI_OP_ALIASES`, `conditionalAliases`, and add declarative `DOCS_AI_BLOCK_TYPE_ALIASES` in `src/components/docs/ai/docsAiPolicies.ts`.
  - Normalize top-level `propose_doc_edits` payloads (`markdown` / `blocks` -> `insert_blocks` operation) and block fields (`type` -> `blockType`, `text` -> `content`, blockType alias table lookup) in `L3` (`src/services/docsAiEditProposal.ts`), keeping `L2` (`docEditEngine.ts`) completely free of business/alias literals.
- **Verification**:
  - Unit tests in `scripts/test-docs-ai-harness.mjs` & `scripts/test-docs-editor-upgrade.mjs`.
  - CDP E2E verification (`verify:docs:ai` + `verify:geometry` + `pnpm check`).
