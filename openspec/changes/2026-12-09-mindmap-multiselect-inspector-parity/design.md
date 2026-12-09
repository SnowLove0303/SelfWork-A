# Technical Design: MindMap Multi-Selection Management Tools & Vector Shape Editor Parity

## 1. Architecture & Tri-Partition (Engine / Schema / Fixture) — Axiom 84 & 97

| Partition | Layer | Assets & Responsibilities |
| :--- | :--- | :--- |
| **Engine Primitives (Mechanism)** | **L2 Core** | `src/components/mindmap/multiSelectEngine.ts` (new): pure, UI-agnostic tri-state set aggregation (`none/partial/all`), role-filtered multi-selection inspector summary, immutable atomic batch snapshot mutators (structure, numbering, image, marker, label, todo, collapse), and linear-list multi-selection state transition (`computeLinearMultiSelection`). Reuses SSOT `styleEngine.ts` (`resolveEffectiveNodeStyle`, `resolveMultiSelectionStyleSummary`, `cloneValue`, `findNodeInSnapshot`). |
| **Pluggable Catalog / Schema (Policy & Data)** | **L1 Schema** | Existing `src/types/mindmap.ts`, `src/components/mindmap/catalogs.ts` (`EXPANDED_NODE_SHAPES`, `MINDMAP_STRUCTURE_SPECS`, `MINDMAP_MARKER_CATEGORIES`), and `src/components/mindmap/themeCatalog.ts` (`BORDER_WIDTH_VALUES`, `LINE_WIDTH_VALUES`, `LINE_PATTERN_SPECS`, `ARROW_SHAPE_SPECS`). Zero business literals or hardcoded shape/role lists introduced in L2; all catalogs remain injected or L1-driven. |
| **Presentation & Shared Inspector UI** | **L4 UI** | `src/components/mindmap/nodeShapeSvg.tsx` (SSOT `TopicShapeGlyph` & `MixedShapeGlyph`), `src/components/mindmap/MindMapStylePrimitives.tsx` (vector-capable `ShapeGroupPopover` & tri-state `Toggle`), `src/components/mindmap/MindMapInspectorSections.tsx` (new cohesive shared sections for Branch / Numbering / Image / Marker), `MindMapStylePanel.tsx` (refactored & shrunk to compose shared sections), `MindMapFloatingToolbar.tsx`, `MindMapPopovers.tsx`, `MindMapContextMenu.tsx`, `MindMapView.tsx`. |
| **Sample Fixtures & Verification** | **Test Fixtures** | `scripts/test-mindmap-engines.mjs` (orthogonal unit tests with $\ge 30\%$ negative/boundary cases across heterogeneous trees & roles) and `scripts/verify-mindmap.mjs` (Probe 19 real Chromium CDP end-to-end verification). |

### Class A–D Classification
- **Class D (Missing Universal Engine Primitives & Shared Multi-Selection Aggregation)**:
  - No business/document/instance-specific logic (Class A/B) and no legacy dirty input parsing (Class C).
  - Solving this cleanly requires universal L2 tri-state aggregation, role-partitioned batch mutators, and linear-list range selection primitives, plus extracting cohesive L4 shared sections so single-select and multi-select can never diverge again.

---

## 2. Axiom 85 Four-Dimensional Universality Proof (Mandatory Before L2 Mutation)

Every new L2 primitive in `src/components/mindmap/multiSelectEngine.ts` passes all 4 universality checks:

1. **Scenario-Stripping Validity (情境剥离成立性)**:
   - Even if MindMap shapes, specific marker IDs (`p0`, `star`), or current sample documents are completely replaced with arbitrary key-value records or custom catalogs, `summarizeTriState`, `computeLinearMultiSelection`, role-predicate partitioning, and immutable tree batch mutators remain mathematically valid graph/set operations.
2. **Non-Externalizability to L1 (不可外部化理由)**:
   - Tri-state set convergence (`all -> remove all`, `partial/none -> add to missing`), immutable tree-walk snapshot updates preserving structural invariants (skipping tree roots for branch-only mutations), and anchor-preserving `Shift`-range / `Ctrl`-toggle selection state machines are pure algorithmic invariants—not static config tables.
3. **Universal Invariants Declared (通用不变量声明)**:
   - **Idempotence & Monotonicity of Tri-State Toggle**: Applying `applyBatchToggleMarker(snap, ids, m)` twice returns all nodes to `'none'` if initially `'all'` or `'partial'`; once on `'partial'` guarantees `'all'` across every valid node ID in `ids`.
   - **Role-Safety Partition Invariant**: `applyBatchNodeStructure` never assigns a branch-only structure onto a main central root (`node.isRoot`) or non-existent node; `applyBatchNodeImagePatch` never fabricates an empty image onto image-less nodes.
   - **Atomic Snapshot Immutability**: Every batch mutator clones only once and returns the exact original snapshot reference when no eligible node changes (zero spurious undo entries).
   - **Linear Range Continuity**: `computeLinearMultiSelection` with `shift=true` always selects the closed contiguous slice `[min(idx(anchor), idx(clicked)), max(idx(anchor), idx(clicked))]` intersected with `orderedIds`, preserving `anchorId` for consecutive Shift-clicks.
4. **$\ge 2$ Orthogonal Verification Scenarios**:
   - **Scenario A (Homogeneous Sibling Main Branches)**: 3 sibling main branches (`main` role) batch-mutated across shape, fixedWidth, branch curve/width/pattern/arrow/structure, numbering, marker, label, todo, and collapse.
   - **Scenario B (Heterogeneous Cross-Role Selection)**: Selection combining `central` root + `main` branch + `sub` topic + `floating` root + `summary` topic, verifying role-safe partitioning (central/floating roots untouched by branch-only mutations while receiving universal shape/text/marker/label updates) and partial-to-all tri-state convergence.
   - **Scenario C (Negative / Adversarial Boundary Probes)**: Empty `targetIds`, nonexistent IDs, duplicate IDs, out-of-range image dimensions, stale Shift anchor not present in `orderedIds`, collapsing leaf-only nodes or central root (must be safe no-op returning unchanged snapshot).

---

## 3. UI Craft & Radical Text Economy Compliance (`ui-ux-design-engineering`)
- **Explicit 「造型」 Row**: Inside `<SectionCollapse title="形状">`, the first row is `<XmindFieldRow label="造型">` housing `<ShapeGroupPopover>` (`data-control-id="topic-shape"`, `widthClass="w-[138px]"`) showing `<TopicShapeGlyph shape={...} />` + Chinese label (e.g. `圆角`), or `<MixedShapeGlyph />` + `多种形状` when mixed. The popover renders a 4-column grid of all 16 vector glyphs + 2–3 char Chinese names.
- **Zero Prose & Operate-Mode Budget**:
  - Multi-selection header keeps compact `已选 N 主题` (`tabular-nums`), optional role breakdown in native `title` tooltip only (zero extra badges or prose lines).
  - When 「分支」 section applies to a strict subset of selected nodes (e.g. central root + 2 branches), show a single compact inline counter `2 分支` next to the section title—zero multi-line warning boxes.
  - Indeterminate/mixed switches (`handDrawn`, `multiBranchColors`, `tiered`, `startsHere`) display a neutral midpoint thumb (`aria-checked="mixed"`), clicking once sets `true` across all eligible nodes, clicking again sets `false`.
  - All Tailwind opacity tokens strictly adhere to standard multiples of 5 or bracketed `/[0.xx]` to pass `check-tailwind-opacity.mjs`.

---

## 4. Concrete Input -> Decision -> Output Examples (Axiom 92)

1. **Positive Example**:
   - **Input**: User selects 3 main branches (`b1`, `b2`, `b3`), opens Format panel.
   - **Decision**: `selectedNodes.length === 3`, `branchEligibleIds = [b1, b2, b3]`, all share `shape: 'rounded'`, `branchLineStyle: undefined`.
   - **Output**: 「形状」 shows `造型: [RoundedSVG] 圆角`, `固定宽度: 自动`, plus fill/border/width/shadow/texture/handDrawn. Below 「文本」, 「分支」 shows all 7 branch controls, and 「子主题编号」 shows numbering controls. Changing `造型 -> 胶囊` and `分支线型 -> 虚线` updates all 3 nodes atomically in 1 undo step each.
2. **Cross-Scenario Heterogeneous Example**:
   - **Input**: User marquee-selects Main Branch `b1` (`rounded`, marker `p0`, has image) + Sub-topic `c1` (`underline`, no marker, no image).
   - **Decision**: `summary.shape.mixed === true`, `summary.branchEligibleIds = [b1, c1]`, `summary.imageNodeIds = [b1]`, `markerSummary.get('p0') === 'partial'`.
   - **Output**: `造型` displays `[MixedSVG] 多种形状`; clicking `菱形` unifies both to diamond. 「图片样式与尺寸」 shows `1 图` tag and edits `b1`'s image cleanly without crashing on `c1`. In 「标记」 panel, `P0` has a dashed partial ring; first click adds `p0` to `c1` (now `all`), second click removes `p0` from both.
3. **Boundary / Counter-Example**:
   - **Input**: User `Ctrl`-clicks Central Root (`root`) + Floating Topic (`flt1`) + Main Branch (`b1`).
   - **Decision**: `branchEligibleIds = [b1]` (only 1 branch node), `targetIds = [root, flt1, b1]`.
   - **Output**: 「形状 / 文本 / 编号 / 标记」 act on all 3 nodes. 「分支」 section stays visible with compact `1 分支` badge and only patches `b1`; `root` and `flt1` never receive bogus incoming-branch overrides or branch-only structure corruption.

---

## 5. Planned Changes vs Unchanged Guarantees (Gate 2 Dual Lists)

### Planned Mutation Scope (with Causal Roles)
1. **New L2 Core Engine**: `src/components/mindmap/multiSelectEngine.ts` — `[Root Source]` Pure tri-state aggregation, role-partitioned summary, atomic batch snapshot mutators, and linear-list multi-select state machine (`[ISSUE-01..06]`).
2. **SSOT Vector Shape Glyphs**: `src/components/mindmap/nodeShapeSvg.tsx` — `[Origin Producer]` Export `TopicShapeGlyph` (16 vector silhouettes) and `MixedShapeGlyph` (`[ISSUE-02]`).
3. **Inspector Primitives**: `src/components/mindmap/MindMapStylePrimitives.tsx` — `[UI Primitive]` Upgrade `ShapeGroupPopover` (vector glyph + label + mixed icon/label support) and export tri-state `PanelToggle` (`[ISSUE-02, 03]`).
4. **Shared Inspector Sections**: `src/components/mindmap/MindMapInspectorSections.tsx` (new) — `[Shared UI Composer]` Cohesive `TopicBranchSection`, `TopicNumberingSection`, `TopicImageSection`, and `MarkerBatchPanel` shared identically by single & multi-select (`[ISSUE-01, 04, 05]`).
5. **Style Panel Refactor**: `src/components/mindmap/MindMapStylePanel.tsx` — `[Consumer/Assembler]` Move shape picker to explicit 「造型」 row, enable multi-select `fixedWidth` + `fillPattern`/`handDrawn` mixed states, and mount shared sections (`[ISSUE-01..05]`).
6. **Multi-Select Workbench Alignment**: `src/components/mindmap/MindMapFloatingToolbar.tsx`, `src/components/mindmap/MindMapPopovers.tsx`, `src/components/mindmap/MindMapContextMenu.tsx`, `src/components/MindMapView.tsx` — `[Workbench Wiring]` Batch label/todo/collapse/reset/marker/structure/numbering/image handlers + Outline `Ctrl`/`Shift` multi-select (`[ISSUE-01, 04, 05, 06]`).
7. **Regression & CDP Verification**: `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs` — `[L2 Gate]` Unit tests ($\ge 30\%$ negative cases) + Probe 19 real-browser multi-select parity verification.

### Unchanged Commitment List (保持现状承诺清单)
- `src/types/mindmap.ts` persisted document schema & `.xmind` / OPML / Markdown / SVG codecs (`xmindCodec.ts`, `zipCodec.ts`) remain untouched (100% file compatibility).
- Canvas drag physics, rigid GPU transform handoff, snap guides, and Space hold-pan (`MindMapCanvas.tsx`, `canvasTools.ts`, `layout.ts`) remain untouched.
- Orthogonal theme & skeleton composition, Theme Editor modal (`MindMapThemeEditorModal.tsx`, `themeCatalog.ts`), and all existing single-select `data-control-id` / `data-testid` anchors remain untouched.
- Top titlebar layout contract (`toolbar-layout-contract.json`), Memo editor, Tasks, and Launcher modules remain untouched.
- Plain click (no `Ctrl`/`Cmd`/`Shift`) in left outline sidebar retains exact existing single-select + `focusNodeInViewport` behavior.
