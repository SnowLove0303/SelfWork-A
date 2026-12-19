# Gate 1 Raw Requirements: Docs AI Phase 0 — Inline `/ai` Streaming Preview, Wide Diff Drawer & TableDB AI Autofill (`2026-12-19-docs-ai-phase0-inline-diff-db`)

## 1. Source & Confirmation

- **Source Document**: `docs/AI助手演进方案_Harness与Notion对标重构.md` (Section Three, Phase 0 items 1–3)
- **User Confirmation**: Replied `执行` to Phase 0 Gate 1 summary.

## 2. 1:1 Requirements Traceability Matrix (RTM)

| Req ID | Requirement | Acceptance Criteria |
| :--- | :--- | :--- |
| `REQ-P0-INLINE-AI` | ProseMirror native inline `/ai` prompt & `DecorationSet` streaming preview with zero Undo pollution | Typing `/ai` or choosing `/ai` opens an inline prompt bar anchored at cursor; streaming renders via ProseMirror `Decoration.widget` without modifying `EditorState.doc` or Undo history; `Accept (Enter)` commits a single transaction, `Discard (Esc)` leaves doc untouched, `Try Again` regenerates. |
| `REQ-P0-WIDE-DIFF` | Wide-screen side-by-side Diff drawer with per-block selective apply | `DocsAiProposalCard` offers a "宽屏 Diff 审阅" button opening a wide side-by-side Before/After review modal; users can toggle individual diff entries and apply only selected entries (updating proposal & supporting Undo). |
| `REQ-P0-DB-AUTOFILL` | `TableDatabaseView` AI read/write tools & column header `AI 自动填充` | `docsAiToolExecutors` exposes `query_database` / `propose_database_autofill`; `TableDatabaseView` column header menu includes `AI 自动填充` with prompt input, preview, and confirmed write-back to `DbCollectionRow[]`. |
