# Raw Requirements: Docs Format Toolbar Visibility & AI Long-Document Write Fix

- **Created**: 2026-12-19
- **Baseline HEAD**: `b0ecff7`
- **User Verbatim**:
  - `工具栏呢`
  - `工具栏呢，另外AI助手怎么写个文档都做不了`

## Issues
- `[ISSUE-01]`: Format toolbar (`DocFormatToolbar`) defaults to closed (`DOC_FORMAT_TOOLBAR_POLICY.defaultOpen: false`) and its toggle button (`doc-format-toolbar-toggle`) is an unlabeled 13px `<Type />` icon, making users think there is no formatting toolbar.
- `[ISSUE-02]`: When writing long documents in `DocsAiPanel`, `propose_doc_edits` fails with `OPERATION_INVALID` (`操作参数无效`) when LLM outputs standard block aliases (`type`, `paragraph`, `heading`, `bullet_list`, etc.), top-level `markdown`/`blocks` without `operations` wrapper, or common operation aliases (`add_blocks`, `append`, `insert_markdown`).
