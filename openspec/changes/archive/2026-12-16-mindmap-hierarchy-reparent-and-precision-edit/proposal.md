# Proposal: MindMap Free Reparenting (Xmind-Parity Hierarchy Flexibility) & Precision Inline Editing

## Why
1. **Floating-Topic & Cross-Layer Reparenting Deadlocks**:
   - Dragging a floating topic root onto another topic only updates its free `(x, y)` coordinates and never detects drop zones or attaches it as a child/sibling.
   - `applyReparentOrReorder` unconditionally rejects all `isTreeRoot` nodes (including floating topic roots) and has no detach-branch-to-floating primitive, no batch multi-selection reparent primitive, no outline drag-and-drop reparenting, and no cross-parent `Ctrl+X / Ctrl+C / Ctrl+V` subtree migration.
   - Users trying to move a floating branch (such as `系统集成项目管理基础知识`) into a branch like `组织保障` under `组织保障、监理与法规` hit a hard wall on both canvas and outliner.
2. **Inline Editing Click-Close & Accidental Full-Replacement Bug**:
   - Opening inline edit via `F2` or double-click selects 100% of the text (`el.select()`).
   - When the user clicks inside the `<textarea>` to place the caret at an exact insertion point (e.g. inside `组织保障、监理与法规`), the `click` event bubbles to `NodeCardItem`'s `onClick` handler (which lacks an `isEditing`/editor guard), invoking `onSelectNode(id)` -> `setEditingId(null)` and silently closing inline editing.
   - Subsequent typing then triggers Direct Type-to-Edit on the re-selected card, wiping the entire existing title and replacing it with the first typed character.
   - Furthermore, double-clicking a node title does not preserve the clicked character caret position, and `F2` / rename overwrites selection rather than landing at an insertion-friendly caret position unless explicitly seeded for brand-new placeholder topics.

## What Changes
1. **L2 Pure Topology Primitives (`src/components/mindmap/treeOps.ts`)**:
   - Extract shared `detachMovableSubtree(next, nodeId)` supporting both normal child branches (with summary/boundary range remapping) and floating topic roots (`floatingTopics` removal), while strictly rejecting main root and summary topics.
   - Upgrade `applyReparentOrReorder` and add `filterTopLevelSelectionIds`, `applyBatchReparentOrReorder`, `applyDetachToFloatingTopic`, `applyCopyOrCutSubtrees`, `applyPasteSubtrees`, and `collectMoveTargetOptions`.
2. **L1 Interaction Policy & L2 Canvas Drop/Caret Math (`src/components/mindmap/canvasTools.ts`)**:
   - Define `DEFAULT_MINDMAP_INTERACTION_POLICY` (L1 policy thresholds for hit padding, `before`/`inside`/`after` drop split ratios, and blank-canvas detach margin).
   - Extract unified `resolveCanvasDropHit` (shared identically by regular branch drags, batch drags, and floating-root drags) and `shouldDetachDragToFloating`.
3. **L4 Canvas Drag & Precision Editing (`src/components/mindmap/MindMapCanvas.tsx`)**:
   - Unify floating-root dragging and branch/multi-select dragging through `resolveCanvasDropHit`: hovering any valid target highlights `before`/`inside`/`after` drop cues and attaches on release; dropping a floating topic on blank canvas moves freely with snap guidelines; dragging a branch/floating-child clear of its card onto blank canvas detaches it into a floating topic with live drag badge feedback (`挂入「...」子主题` / `移至「...」同级` / `松手脱离为自由主题`).
   - Fix `NodeCardItem` `onClick` + `<textarea>` event isolation so clicks/drags inside the inline editor never bubble to `onSelectNode` or close editing.
   - Implement click-coordinate caret resolution on double-click (`caretPositionFromPoint` / `caretRangeFromPoint` fallback), end-of-text caret on `F2`/rename, and `select-all` strictly when explicitly flagged for newly created nodes or `Ctrl+A`.
4. **L4 Cross-Channel Hierarchy Flexibility (`MindMapView.tsx`, `MindMapOutlinerView.tsx`, `MindMapContextMenu.tsx`)**:
   - Add `Ctrl+X` / `Ctrl+C` / `Ctrl+V` subtree clipboard migration (both single and multi-selection top-level subtrees).
   - Add drag-and-drop `before`/`inside`/`after` reparenting in both Left Outline Navigation Sidebar and full Outliner view (including floating-to-main and branch-to-other-parent).
   - Add right-click context menu actions: `剪切`, `复制`, `粘贴为子主题`, `脱离为自由主题`, and `移动至主题...` target picker.
5. **Verification**:
   - Expand unit tests (`scripts/mindmap-treeOps.test.mjs`) and CDP real-browser E2E probes (`scripts/verify-mindmap.mjs`), run `pnpm run check`, `pnpm run build`, `pnpm run verify:mindmap`, `pnpm run verify:geometry`, and independent `/ortho-audit`.
