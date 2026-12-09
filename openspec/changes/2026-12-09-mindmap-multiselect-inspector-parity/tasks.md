# Tasks: MindMap Multi-Selection Management Tools & Vector Shape Editor Parity

> Each `[ISSUE-xx]` is isolated into its own atomic, independently verifiable block. Strictly enforce `[-]` single-focus lock during Step 3 execution.

## 1. L2 Multi-Selection Engine Primitives (Foundation for `[ISSUE-01..06]`)
- [x] 1.1 Create pure L2 `src/components/mindmap/multiSelectEngine.ts` implementing tri-state aggregation (`none/partial/all`), `resolveMultiSelectionInspectorSummary` (covering `fillPattern`, `handDrawn`, `fixedWidth`, role-filtered `branchEligibleIds` & branch properties, numbering, image properties, role counts), `summarizeBatchMarkers`, `summarizeBatchLabels`, atomic immutable batch mutators (`applyBatchNodeStructure`, `applyBatchNodeNumbering`, `applyBatchNodeImagePatch`, `applyBatchToggleMarker`, `applyBatchMutateLabels`, `applyBatchToggleTodo`, `applyBatchToggleCollapse`), and `computeLinearMultiSelection`.

## 2. `[ISSUE-02]` Explicit Vector Topic Shape Editor & Tri-State Primitives
- [x] 2.1 Export SSOT `TopicShapeGlyph` (all 16 node shapes) and `MixedShapeGlyph` from `src/components/mindmap/nodeShapeSvg.tsx`.
- [x] 2.2 Upgrade `ShapeGroupPopover` (optional label display, mixed glyph/label, vector option grid) and export tri-state `PanelToggle` (`mixed` indeterminate state) in `src/components/mindmap/MindMapStylePrimitives.tsx`.
- [x] 2.3 Promote topic shape selector in `TopicVisualSections` (`src/components/mindmap/MindMapStylePanel.tsx`) to an explicit first row 「造型」 with `TopicShapeGlyph` + Chinese name (and `MixedShapeGlyph` + 「多种形状」 in mixed state), preserving `data-control-id="topic-shape"`.

## 3. `[ISSUE-03]` Multi-Selection Fixed Width & Texture/Hand-Drawn Mixed-State Parity
- [x] 3.1 Enable 「固定宽度」 (`showFixedWidth={true}`) with mixed-state placeholder and atomic batch commit/reset in `TopicVisualSections`, and connect `mixed.fillPattern` and `mixed.handDrawn` (with mixed visual indicator) in `src/components/mindmap/MindMapStylePanel.tsx`.

## 4. `[ISSUE-01]` & `[ISSUE-04]` Shared Branch, Numbering & Image Sections for Single & Multi-Selection
- [x] 4.1 Create cohesive `src/components/mindmap/MindMapInspectorSections.tsx` exporting shared `TopicBranchSection` (all 7 branch controls + eligible-count badge when subset), `TopicNumberingSection` (format/tiered/startsHere + sibling sync), `TopicImageSection` (dimensions/border/shadow/opacity/rotate/remove for single & batch), and `MarkerBatchPanel` (tri-state marker & label batch editor).
- [x] 4.2 Refactor `src/components/mindmap/MindMapStylePanel.tsx` to compose the shared sections in BOTH multi-selection (`selectedNodes.length >= 2`) and single-selection (`selectedNode`), ensuring zero drift and shrinking file size.

## 5. `[ISSUE-05]` Full-Workbench Multi-Select Alignment (Markers, Labels, Toolbar, Popover, Context Menu)
- [x] 5.1 Wire `MarkerBatchPanel` into `MindMapStylePanel.tsx` (`panelMode === 'marker'`) and upgrade `MindMapPopovers.tsx` (`label` popover) to support multi-node batch label add/remove/toggle with tri-state chips.
- [x] 5.2 Upgrade `MindMapFloatingToolbar.tsx` (`标签` & `待办复选` enabled for `selectedCount >= 1`), `MindMapContextMenu.tsx` (accurate multi-select wording & enablement), and `MindMapView.tsx` (atomic batch handlers for structure, numbering, image, marker, label, todo, collapse, style reset, and `F3`/`Ctrl+T` shortcuts).

## 6. `[ISSUE-06]` Left Outline Navigation `Ctrl`/`Shift` Multi-Selection
- [x] 6.1 Wire `computeLinearMultiSelection` and selection anchor tracking into the docked left outline sidebar in `src/components/MindMapView.tsx`, preserving plain-click `focusNodeInViewport` while enabling `Ctrl/Cmd` toggle and `Shift` range selection synced with canvas and right inspector.

## 7. Verification, Independent Audits & Release Gate
- [x] 7.1 Add comprehensive L2 unit tests ($\ge 30\%$ negative/boundary cases across homogeneous & heterogeneous multi-selections) in `scripts/test-mindmap-engines.mjs`.
- [x] 7.2 Add Probe 19 in `scripts/verify-mindmap.mjs` verifying real-browser marquee/Ctrl/Outline multi-selection across vector shape editor, fixedWidth, full branch section (including mixed central+branch safety), numbering, batch markers/labels, floating toolbar, context menu, and single-step undo.
- [x] 7.3 Run full static & runtime gates (`pnpm run check`, `pnpm build`, `pnpm run verify:mindmap`, `pnpm run verify:geometry`, `check-anti-hardcoding.mjs`, `check-ui-slop.mjs`, `openspec validate --strict`) plus independent `/ortho-audit` review before closing.
