# Design: L1 Policy + L3 ACL Normalization

## Architecture & L0-L4 Separation
- **L1 (`src/components/docs/editor/docEditorPolicies.ts`, `src/components/docs/ai/docsAiPolicies.ts`)**:
  - `DOC_FORMAT_TOOLBAR_POLICY.defaultOpen = true` (desktop non-compact mode opens the format toolbar by default; manual user toggle still persists to `localStorage`).
  - `DOCS_AI_BLOCK_TYPE_ALIASES`: declarative mapping of common LLM block type names (`paragraph`, `text`, `heading`, `heading_1`, `bullet_list`, `ordered_list`, `to_do`, `task`, `code_block`, `blockquote`, `hr`, `horizontal_rule`, etc.) to `BlockType`.
  - `DOCS_AI_ARG_ALIASES` / `DOCS_AI_OP_ALIASES` / `conditionalAliases`: map `text -> markdown` on `insert_blocks` when `markdown`/`blocks` absent, `add_blocks`/`append`/`append_blocks`/`insert_markdown` -> `insert_blocks`, and `type -> blockType` / `text -> content` inside block objects.
- **L3 (`src/services/docsAiEditProposal.ts`)**:
  - Normalize `propose_doc_edits` top-level `{ pageId, summary, markdown }` or `{ pageId, summary, blocks }` into `{ operations: [{ op: 'insert_blocks', ... }] }` when `operations` is omitted.
  - Normalize `insert_blocks.blocks[]` entries using `DOCS_AI_BLOCK_TYPE_ALIASES` before calling pure L2 `applyDocEditOperations`.
- **L4 (`src/components/docs/editor/DocEditorControlsBar.tsx`)**:
  - Render `工具栏` text alongside `<Type />` in `doc-format-toolbar-toggle` (auto-collapsing label only when `compact` is true).
