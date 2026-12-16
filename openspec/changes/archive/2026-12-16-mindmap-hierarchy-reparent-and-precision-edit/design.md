# Design: MindMap Free Reparenting & Precision Inline Editing

## 1. L0–L4 Layering & Three-Way Ledger (三元分账)

| Layer | Responsibility & Artifacts | Boundary Guard |
| :--- | :--- | :--- |
| **L1 (Policy & Specs)** | `DEFAULT_MINDMAP_INTERACTION_POLICY` in `canvasTools.ts`, `openspec/...` | Thresholds (`hitPadX`, `hitPadY`, `beforeZoneRatio`, `afterZoneRatio`, `detachMarginPx`) live in exported L1 policy object, not buried as magic numbers across handlers. |
| **L2 (Pure Algorithms)** | `treeOps.ts` (`detachMovableSubtree`, `applyReparentOrReorder`, `applyBatchReparentOrReorder`, `applyDetachToFloatingTopic`, `filterTopLevelSelectionIds`, `extractSubtreesForClipboard`, `applyPasteSubtrees`, `collectMoveTargetOptions`); `canvasTools.ts` (`resolveCanvasDropHit`, `shouldDetachDragToFloating`) | Zero UI/DOM imports, zero business/template title literals, cycle guards and range remapping unified via single detach/insert helpers. |
| **L3 (ACL / Normalization)** | `resolveClipboardMoveInputs` / DOM caret-to-offset adapter | Safe handling of stale clipboard/DOM text ranges before calling L2 ops. |
| **L4 (UI / Wiring)** | `MindMapCanvas.tsx`, `MindMapView.tsx`, `MindMapOutlinerView.tsx`, `MindMapContextMenu.tsx` | Consumes L2 primitives and L1 policy; fixes event bubbling on `NodeCardItem` `<textarea>` and wires explicit `editCaretMode` (`'caret' | 'end' | 'select-all' | 'seed'`). |

## 2. Class A–D Classification & Axiom 85 4-Dimensional Universality Proof
- **Classification**: **Class D (Missing Universal L2 Topology Primitives & L4 Event/Caret Defect)** — zero Class A/B instance literals.
- **Axiom 85 4D Proof**:
  1. *Scenario Stripping*: Deleting the user's `系统集成项目管理基础知识` / `组织保障、监理与法规` map leaves general tree-forest reparenting (floating trees <-> main tree, subtree cut/paste, outline D&D, inline editor click-isolation and caret preservation) completely intact.
  2. *Non-Externalizable*: Topology invariants (cycle rejection, summary/boundary index remapping across arbitrary detach/insert, floating container lifecycle) and DOM editor event isolation are structural engine/UI guarantees that cannot be externalized to static config.
  3. *Universal Invariants*:
     - Forest closure invariant: Any non-main-root, non-summary node across main tree or any floating tree is freely detachable and re-attachable to any non-descendant target, preserving all subtree children, metadata, and parent summary/boundary ranges.
     - Editor stability invariant: Mouse events targeting an active inline editor (`isEditing` or inside `input/textarea`) never dispatch card-level `onSelectNode` cancellation, and caret placement distinguishes spatial click insertion (`caret`), non-destructive edit entry (`end`), and explicit overwrite (`select-all` on newly generated items / `seed` on direct keystroke).
  4. *>= 2 Orthogonal Variants*:
     - Drag-and-drop works uniformly across (a) floating root -> main tree node, (b) main branch -> another main branch or floating node, (c) multi-selected subtrees -> target node, (d) outliner rows across main/zone/floating groups, and (e) branch -> blank canvas (detach to floating).
     - Editing caret preservation works uniformly across double-click CJK/ASCII mixed titles, multiline wrapped titles, `F2` rename, right-click rename, and `Tab`/`Enter` new-node creation.

## 3. Concrete Behavioral Examples (Axiom 92)
- **Example 1 (Positive - Floating Root -> Branch Child)**:
  - Input: Floating topic `系统集成项目管理基础知识` (with 8 children) dragged over `组织保障` middle hit zone (`inside`).
  - Decision: `resolveCanvasDropHit` matches `组织保障` (`zone: 'inside'`), `applyReparentOrReorder` calls `detachMovableSubtree` (removes from `floatingTopics`) and pushes into `组织保障.children`, setting `collapsed = false`.
  - Output: Entire 9-node subtree now lives cleanly under `组织保障`, connected by native layout branches, undoable with `Ctrl+Z`.
- **Example 2 (Cross-Scenario - Branch -> Blank Canvas & Outliner Drag & Cut/Paste)**:
  - Dragging a level-2 branch clear outside its card (`> detachMarginPx`) onto blank canvas invokes `applyDetachToFloatingTopic`, creating an independent floating topic at drop `(x, y)` while remapping old parent summaries/boundaries.
  - Selecting two sibling branches and dragging either, or pressing `Ctrl+X` then `Ctrl+V` on another branch, moves both subtrees atomically as children of target.
  - Dragging a floating row onto a main branch row in Left Outline Sidebar or Outliner View performs identical reparenting.
- **Example 3 (Counter-Example / Safety Guard)**:
  - Attempting to drag a parent onto its own child or self -> blocked (`CYCLE_DETECTED`, no drop highlight); attempting to drag the Central Root onto another node or blank canvas -> blocked (`CANNOT_DRAG_TREE_ROOT`, drags whole map offset instead).
- **Example 4 (Positive & Counter-Example - Precision Insertion)**:
  - Double-clicking between `、与` in `组织保障、监理与法规` opens `<textarea>` with caret near that character offset; clicking elsewhere inside the title moves the caret cleanly without closing editing, allowing precise insertion (`组织保障、监理与相关法规`).
  - Pressing `Tab` to create a brand-new placeholder topic opens with `select-all` so typing immediately replaces the placeholder; pressing `F2` on an existing topic opens with caret at end (`len, len`) instead of auto-selecting all, preventing accidental one-keystroke wipeout (`Ctrl+A` remains available).
