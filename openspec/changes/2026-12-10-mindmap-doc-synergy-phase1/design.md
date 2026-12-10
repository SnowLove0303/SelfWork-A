# Design: MindMap-Document Synergy Phase 1 Architecture

## 1. L0–L4 Layering & Axiom 85 4D Universality Proof

### L1 Data & Storage Schema (`src-tauri/src/db.rs` + `src-tauri/src/lib.rs` + `src/services/mindmapDocLinks.ts`)
- New SQLite table `mindmap_doc_links`:
  - Columns: `id`, `mindmap_doc_id`, `sheet_id`, `node_id`, `doc_page_id`, `status ('active' | 'orphaned')`, `word_count`, `preview`, `created_at`, `updated_at`.
  - Unique index: `uk_mindmap_doc_links_node (mindmap_doc_id, sheet_id, node_id)`.
  - Lookup indexes: `idx_mindmap_doc_links_doc (mindmap_doc_id, status)` and `idx_mindmap_doc_links_page (doc_page_id)`.
- Tauri commands registered in `lib.rs`: `db_get_mindmap_doc_links`, `db_save_mindmap_doc_link`, `db_delete_mindmap_doc_link`, `db_update_mindmap_doc_link_status`.
- Frontend repository (`src/services/mindmapDocLinks.ts`): mirrors `docsDb.ts` pattern (Tauri SQLite primary + `localStorage` fallback key `selfwork_mindmap_doc_links_v1` so desktop Tauri and headless Chromium CDP behave identically).
- Bound pages created lazily from MindMap nodes use `partitionId: 'part_mindmap_docs'` and `properties: { mindmapSource: { mindmapDocId, mindmapTitle, sheetId, nodeId } }` so existing `DocsView` normal partitions (`私人 / 最近 / 收藏`) remain clean while exposing a collapsed 「导图关联文档」 section.

### L2 Pure Synergy Engine (`src/components/mindmap/mindmapDocSynergyEngine.ts`)
- Zero React/DOM/DB imports, zero business/instance literals:
  - `buildMindMapNodeLinkKey(mindmapDocId, sheetId, nodeId): string`
  - `summarizeDocBlocksContent(blocks): { hasMeaningfulContent, wordCount, charCount, preview }` — evaluates all block types (`p`, `h1..h3`, `todo`, `bullet`, `numbered`, `quote`, `callout`, `code`, `toggle`, `table`, `math`, `image`, `media`, `mindmap`, `columns`) cleanly without mistaking empty placeholder paragraphs for real content.
  - `collectSubtreeNodeIds(snapshot, targetNodeIds): string[]` — traverses root tree, floating topics, and summary topics to return the complete set of node IDs deleted by a delete operation.
  - `findBoundDocsAffectedByNodeDeletion(targetNodeIds, snapshot, linksByNodeId)` — returns affected nodes that have `status === 'active'` and non-empty bound content (`wordCount > 0` or `hasMeaningfulContent`).
  - `buildParentChildOutlinePreview(node)` & `buildDocBlocksFromChildOutline(pageId, node)` — pure read-only child outline generator & explicit opt-in draft block builder (never auto-persisted without user action).
  - `computeSplitPaneLayout({ containerWidth, preferredMapRatio, minMapPx, minDocPx, dividerPx })` — pure responsive split math (default `0.6`, auto-degrades cleanly when `containerWidth < minMapPx + minDocPx + dividerPx`).
  - `reconcileLinksWithSnapshot(links, snapshot)` — deterministically marks links `active` when their `node_id` exists in `snapshot` (including after `Ctrl+Z` undo) and `orphaned` when absent.
- **Axiom 85 4D Check**:
  - *Context stripped*: pure tree-to-document link reconciliation, block content summarization, and split-pane layout projection.
  - *Not externalizable*: subtree deletion impact detection, undo link reconciliation, and responsive split degradation are structural algorithms.
  - *Universal invariants*: (a) deleting a subtree checks every descendant; (b) `computeSplitPaneLayout` strictly satisfies `mapPx >= minMapPx && docPx >= minDocPx` whenever `splitAllowed === true`; (c) empty placeholder blocks always evaluate `hasMeaningfulContent === false`.
  - *>= 2 orthogonal scenarios*: works identically for MindMap main tree, floating topic trees, summary topics, multi-sheet documents, and any block-based doc engine.

### L4 Cohesive UI Components (Zero Monolith Stacking)
1. **`src/components/docs/editor/BlockEditor.tsx` (minimal backwards-compatible props)**:
   - Add optional `compact?: boolean`, `onBlocksChange?: (pageId: string, blocks: DocBlock[]) => void`, and `flushRef?: React.MutableRefObject<(() => Promise<void>) | null>`.
   - Scope `Ctrl+F` listener cleanly when `compact` is true (only intercept when focus is inside the editor container, avoiding collision with MindMap canvas `Ctrl+F`).
2. **`src/components/mindmap/MindMapDocSynergyPane.tsx` (NEW cohesive L4 component)**:
   - Hosted inside `MindMapView` for both `split` (right pane) and `doc` (full-width integrated document tab).
   - Displays node path breadcrumb, quick switch (`并排` ↔ `文档全屏`), 「关联已有文档」 picker popover, and 「解除绑定」 button.
   - When the selected node has no bound doc yet: renders a clean lightweight lazy starter (title synced to node, instant "开始输入创建正文" input that lazily creates the `DocPage` on first real input, plus for parent nodes a collapsible read-only 「下级分支提纲速览」 with click-to-jump and 「将提纲转为正文草稿」 button).
   - When bound: mounts the real `<BlockEditor compact={mode === 'split'} ... />` with `flushRef` flushed before node switches/unmount and bidirectional title sync (loop-guarded via `titleSyncOriginRef`).
3. **`src/components/mindmap/MindMapDeleteDocConfirmModal.tsx` (NEW cohesive L4 component)**:
   - Triggered ONLY when deleting node(s) whose subtree includes non-empty bound documents.
   - Lists affected nodes (title, word count, preview) with 3 explicit actions: **仅删除节点（保留关联文档）**, **删除节点并将关联文档移入回收站**, and **取消**.
4. **`src/components/mindmap/MindMapCanvas.tsx` (minimal badge wiring)**:
   - Accepts optional `nodeDocBadges?: ReadonlyMap<string, { wordCount: number; preview: string }>` and `onOpenNodeDoc?: (nodeId: string) => void`; renders a crisp clickable `FileText` badge on nodes with bound content.
5. **`src/components/MindMapView.tsx` (thin orchestration)**:
   - Adds `split` (`并排`) and `doc` (`文档`) to `viewMode` tabs right next to `导图`; auto-collapses left Outline and right Inspector drawers when entering `split` to prevent 4-column crowding; mounts draggable `PanelResizeHandle` (double-click resets 60:40, per-doc ratio persisted in `localStorage`); routes `handleDeleteSelected` through `findBoundDocsAffectedByNodeDeletion` -> `MindMapDeleteDocConfirmModal`; syncs node title updates & `Ctrl+Z` link reconciliation.
6. **`src/components/DocsView.tsx` (clean isolation)**:
   - Filters `partitionId === 'part_mindmap_docs'` out of normal partitions into a collapsed 「导图关联文档」 accordion at the bottom of the Docs sidebar so standalone docs stay clutter-free while keeping linked pages searchable & accessible.

## 2. Verification Plan
- **Rust Backend Check**: `cargo check` inside `src-tauri` verifies SQLite schema & new IPC commands compile with 0 warnings/errors.
- **L2 Unit Tests (`scripts/test-mindmap-engines.mjs`)**:
  - `summarizeDocBlocksContent` (empty placeholders vs text/table/code/image), `collectSubtreeNodeIds`, `findBoundDocsAffectedByNodeDeletion` (including nested child docs & empty-doc bypass), `buildParentChildOutlinePreview`, `computeSplitPaneLayout` (wide/clamp/narrow auto-degrade), `reconcileLinksWithSnapshot` (delete -> orphan -> undo -> active).
- **CDP E2E Probe 23 (`scripts/verify-mindmap.mjs`)**:
  - Switch to `并排` mode (verify 60:40 split, draggable divider, double-click reset), verify lazy creation (browsing empty node creates 0 docs), type real content into `BlockEditor` (verify node card 📄 badge appears & persists across switching nodes with 0 lost text), verify bidirectional title sync, switch to integrated `文档` tab, test deleting a node with bound doc triggers `MindMapDeleteDocConfirmModal` (cancel preserves node; confirm-keep-doc deletes node & `Ctrl+Z` restores node + bound doc!), and capture visual screenshots inspected via `read_file`.
- **Multi-Viewport Geometry & Independent `/ortho-audit`**: `pnpm run check`, `pnpm build`, `pnpm run verify:geometry`, static guards, and independent `/ortho-audit` `APPROVED`.
