# Change: MindMap Multi-Selection Management Tools & Vector Shape Editor Parity

## Why
When users select multiple branches in the MindMap workbench (via marquee selection or `Ctrl`/`Shift` clicking), the management inspector and batch tools severely degrade compared to single-node editing:
1. **`[ISSUE-01]` Branch section disappears on multi-selection**: Selecting $\ge 2$ branches drops the entire 「分支」 section (branch line shape `curve/elbow/rounded-elbow/straight`, line width `1-6px`, branch color, 5 line patterns, 6 end arrows, local mixed branch structure, and local multi-branch colors).
2. **`[ISSUE-02]` Hidden & degraded topic shape editor**: The 16-shape selector is tucked into the tiny `72px` right slot of the 「形状」 header using obscure Unicode characters (`⌐`, `⬭`, `⌸`), and immediately degrades to text-only 「多值 ▾」 whenever mixed-depth branches (e.g. rounded main branch + underline sub-topic) are selected—causing users to perceive that no shape editor exists.
3. **`[ISSUE-03]` Suppressed fixed-width & missing mixed-state detection**: `showFixedWidth` is explicitly forced `false` in multi-selection, and `fillPattern` / `handDrawn` lack multi-selection mixed-state aggregation.
4. **`[ISSUE-04]` Missing batch numbering & batch image styling**: 「子主题编号」 and 「图片样式与尺寸」 vanish when $\ge 2$ nodes are selected.
5. **`[ISSUE-05]` Single-node-only marker panel, floating toolbar & context menu**: The 「标记」 panel only mutates `selectedNode` (first node), the floating toolbar disables label/todo actions for multi-selection, and context-menu 「重置样式 / 折叠子树 / 待办」 only mutate the single right-clicked node.
6. **`[ISSUE-06]` Outline sidebar lacks multi-selection**: Clicking rows in the left outline navigation always overwrites selection with a single node instead of supporting `Ctrl`/`Cmd` toggle and `Shift` range selection.

## What Changes
- **L2 Pure Multi-Selection & Batch Engine (`src/components/mindmap/multiSelectEngine.ts`)**:
  - Introduce generic tri-state aggregation (`none | partial | all`), role-partitioned multi-selection inspector summary (`fillPattern`, `handDrawn`, `fixedWidth`, branch-eligible subset & branch attributes, numbering, image attributes, marker/label tri-state summaries), atomic immutable batch mutators (structure, numbering, image styling, marker tri-state toggle, label batch add/remove/toggle, todo tri-state toggle, collapse tri-state toggle), and linear-list multi-selection transition (`Ctrl/Cmd` toggle + `Shift` range).
- **SSOT Miniature Vector Shape Glyphs (`src/components/mindmap/nodeShapeSvg.tsx` & `MindMapStylePrimitives.tsx`)**:
  - Export `TopicShapeGlyph` (vector SVG outlines for all 16 shapes) and `MixedShapeGlyph` directly from the SSOT shape geometry module, and promote the topic shape selector to an explicit 「造型」 `XmindFieldRow` inside 「形状」 (both single & multi-select) with crisp vector icons + Chinese labels and a clear 「多种形状」 mixed indicator.
- **Shared Cohesive Inspector Sections (`src/components/mindmap/MindMapInspectorSections.tsx` & `MindMapStylePanel.tsx`)**:
  - Extract shared `TopicBranchSection`, `TopicNumberingSection`, `TopicImageSection`, and `MarkerBatchPanel` so single-selection and multi-selection render from the exact same source of truth (zero feature drift, shrinking monolith size).
  - Re-enable 「固定宽度」 and mixed-state `fillPattern`/`handDrawn` in multi-selection.
  - Keep 「分支」 section active whenever the selection includes $\ge 1$ branch-eligible node (`main` / `sub`), safely targeting only branch-eligible nodes even if central or floating roots are co-selected.
- **Full-Workbench Multi-Select Alignment (`MindMapFloatingToolbar.tsx`, `MindMapPopovers.tsx`, `MindMapContextMenu.tsx`, `MindMapView.tsx`)**:
  - Enable batch 「标签 (F3)」 and 「待办复选 (Ctrl+T)」 in floating toolbar, popovers, keyboard shortcuts, and context menu.
  - Make context-menu 「重置样式 / 折叠子树 / 待办」 act on all selected nodes when invoked on a node inside a multi-selection.
  - Add `Ctrl/Cmd` toggle and `Shift` range multi-selection in the left outline sidebar.

## Impact
- **Affected specs**: `mindmap-multiselect-inspector-parity` (new capability spec aligned with `mindmap-xmind-style-canvas-theme-suite`).
- **Affected L2 / L4 modules**:
  - L2 Pure Engine: `src/components/mindmap/multiSelectEngine.ts` (new), `src/components/mindmap/styleEngine.ts` (reuse/export)
  - L4 Presentation & Shared Primitives: `src/components/mindmap/nodeShapeSvg.tsx`, `src/components/mindmap/MindMapStylePrimitives.tsx`, `src/components/mindmap/MindMapInspectorSections.tsx` (new), `src/components/mindmap/MindMapStylePanel.tsx`, `src/components/mindmap/MindMapFloatingToolbar.tsx`, `src/components/mindmap/MindMapPopovers.tsx`, `src/components/mindmap/MindMapContextMenu.tsx`, `src/components/MindMapView.tsx`
  - Verification Suites: `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`
- **Backward Compatibility**: All existing single-selection controls, data schemas, `.xmind` / SVG / Markdown codecs, and `data-control-id` / `data-testid` anchors remain 100% compatible.
