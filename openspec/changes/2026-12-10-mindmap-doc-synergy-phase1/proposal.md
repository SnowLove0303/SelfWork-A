# Proposal: MindMap-Document Synergy Phase 1 (MindMap-First Split & Doc Tab Reusing Native BlockEditor)

## Problem Statement
Editing a MindMap and authoring rich long-form documentation in separate modules forces constant context switching, leaves structures and prose disconnected, and risks losing node-linked documentation during refactoring or deletion.

## Approved Phase 1 Decisions (Gate 1 Confirmed)
1. **Reuse Existing Docs Engine (`1A`)**: Reuse SelfWork's existing `BlockEditor` + `doc_pages` / `doc_blocks` (`docsDb.ts` + SQLite WAL) directly — zero second document editor.
2. **MindMap-First Workspace with Integrated Document Tab & Split Mode**: MindMap (`MindMapView`) is the primary host. Its top view bar exposes `导图 | 并排 | 文档` (alongside `大纲 | 甘特 | 演示`), allowing users to either view/edit MindMap + current node's real document side-by-side (`并排`, default 60:40 with draggable divider, double-click reset, narrow-screen auto-degrade) or switch to a full-width integrated `文档` tab inside the MindMap workspace. MindMap-created node docs are cleanly tucked into a collapsed 「导图关联文档」 accordion in `DocsView` so they never clutter standalone docs.
3. **Strict 1:1 Binding + Mandatory Delete Confirmation Guard**:
   - Bind each node via stable `(mindmap_doc_id, sheet_id, node_id) <-> doc_page_id` in a dedicated `mindmap_doc_links` SQLite table (with browser localStorage mirror for CDP/offline parity).
   - Keep node title and bound `DocPage` title strictly bidirectionally synced (no per-node decouple toggle in Phase 1).
   - Lazy materialization: never write empty `doc_pages` records until the user actually types content, applies child outline draft, or links an existing doc.
   - When deleting any node (or subtree) that contains at least one node with **non-empty bound document content**, block silent deletion and show a clear confirmation modal listing affected documents with explicit actions: **仅删除节点（保留关联文档）** / **删除节点并将关联文档移入回收站** / **取消**.

## Out of Scope (Deferred to Phase 2 & Phase 3)
- Compiled full-map continuous scroll ("Book View") and merged `.docx` export (Phase 2).
- Live-linked `MindMapEmbedBlock` inside Docs and MCP synergy tools (Phase 3).
