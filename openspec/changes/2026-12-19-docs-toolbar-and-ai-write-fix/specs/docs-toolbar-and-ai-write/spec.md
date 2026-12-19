# Spec: Docs Format Toolbar & AI Write-Document Fix

## ADDED Requirements

### Requirement: Default-Visible & Discoverable Docs Format Toolbar (`ISSUE-01`)
In non-compact desktop document editing, `DocFormatToolbar` SHALL default to open when no explicit user preference is stored in `localStorage`, and the header toggle (`doc-format-toolbar-toggle`) SHALL display a clear `工具栏` label without overflowing any viewport (`960px..1600px`).

#### Scenario: First-time user opens a document
- **WHEN** `localStorage` has no saved `selfwork_doc_format_toolbar_open_v1` value and `compact` is `false`
- **THEN** `[data-testid="doc-format-toolbar"]` is rendered visible and `[data-testid="doc-format-toolbar-toggle"]` shows `aria-pressed="true"` with `工具栏` label.

#### Scenario: User collapses and re-opens the format toolbar
- **WHEN** the user clicks `[data-testid="doc-format-toolbar-toggle"]`
- **THEN** `[data-testid="doc-format-toolbar"]` toggles visibility and persists the preference to `localStorage`.

### Requirement: Tolerant `propose_doc_edits` Normalization for Long-Document Writing (`ISSUE-02`)
`propose_doc_edits` SHALL normalize common LLM payload variants via L1 policies and L3 ACL before invoking `applyDocEditOperations`:
1. Top-level `markdown` or `blocks` without `operations` wraps into a single `insert_blocks` operation.
2. `insert_blocks` operation aliases (`add_blocks`, `append`, `append_blocks`, `insert_markdown`, `write_blocks`) and `text` -> `markdown` fallback normalize cleanly.
3. Block items inside `insert_blocks.blocks[]` normalize `type -> blockType`, `text -> content`, and `DOCS_AI_BLOCK_TYPE_ALIASES` (`paragraph` -> `p`, `heading_1` -> `h1`, `bullet_list` -> `bullet`, `ordered_list` -> `numbered`, `to_do` -> `todo`, `code_block` -> `code`, etc.).

#### Scenario: Model submits `insert_blocks` with `type: 'heading_1'` / `paragraph` / `text`
- **WHEN** the model calls `propose_doc_edits` with `blocks: [{ type: 'heading_1', text: '标题' }, { type: 'paragraph', text: '正文' }]`
- **THEN** L3 ACL normalizes the blocks to `h1` and `p` and `propose_doc_edits` returns `ok: true` with a valid pending proposal card.

#### Scenario: Model submits top-level `markdown` to `propose_doc_edits`
- **WHEN** the model calls `propose_doc_edits` with `{ pageId, summary, markdown: '# 指南\n\n内容' }`
- **THEN** L3 ACL wraps it as `insert_blocks` and returns `ok: true` with a pending proposal card.
