# Design: Modular Decomposition of MindMap Monoliths (Option A)

## 1. L0–L4 Layering & Three-Way Ledger (三元分账)

| Layer | Modules / Artifacts | Boundary & Invariants |
| :--- | :--- | :--- |
| **L1 (Policy & Graph)** | `mindmapCapabilityGraph.ts`, `openspec/changes/mindmap-modular-refactor/*` | Unchanged capability graph contract; top-level `const handle* =` bindings preserved in `MindMapView.tsx` for 0-token mechanical coverage checks. |
| **L2 (Pure Engines)** | `treeOps.ts`, `canvasTools.ts`, `outlinerOps.ts`, `multiSelectEngine.ts` | Untouched (`git diff == 0` in L2 core engines during this structural L4 modularization). |
| **L3 (Hooks / Orchestration)** | `useMindMapStructureOps.ts` | Typed parameter interface (`activeDocument`, `activeSnapshot`, `selectedId`, `selectedIds`, callbacks); zero direct DB/DOM imports outside standard `createSnapshotFromDoc` / `treeOps` primitives. |
| **L4 (UI Subcomponents)** | `MindMapOutlineSidebar.tsx`, `MindMapNodeCard.tsx`, slimmed `MindMapView.tsx` & `MindMapCanvas.tsx` | Pure presentational + local UI interaction state (`outlineNavDragState`, `editText`, `dblClickCaretOffsetRef`); zero duplicated helpers (`toAnchorRect`, `resolveTitleCaretOffsetAtPoint` exported cleanly from shared module or kept in single owner). |

## 2. Class A–D Classification & Axiom 85 4D Proof
- **Classification**: **Class D (Structural Modularity & Cohesion Refactoring in L3/L4; zero L2 modifications)**.
- **Axiom 85 4D Universality Proof**:
  1. *Scenario Stripping*: Zero scenario/template/sample literals exist in the extracted modules; every component/hook operates over generic `MindMapNode`, `NodeLayout`, `MindMapHistorySnapshot`.
  2. *Non-Externalizable*: Component boundaries, React hooks, and DOM event handlers are structural UI/orchestration artifacts in TypeScript/React, not external configuration.
  3. *Universal Invariants*:
     - Behavior equivalence invariant: Every extracted handler preserves identical Undo snapshot timing, selection normalization, `editSelectionMode` transitions, and error guards.
     - Mechanical gate compatibility: `MindMapView.tsx` retains `const handleXxx = structureOps.xxx;` declarations so `scripts/check-capability-graph-coverage.mjs` verifies 100% coverage with zero allowlist drift.
  4. *>= 2 Orthogonal Variants*:
     - `MindMapOutlineSidebar` renders main tree, zoned floating groups, and unzoned floating groups uniformly under both synced and independent fold modes.
     - `MindMapNodeCard` renders central root, branch nodes, floating roots, and summary topics uniformly across dark/light themes, SVG polygon/rounded/underline shells, and inline editing modes.

## 3. Concrete Structural Examples (Axiom 92)
- **Example 1 (Positive - Outline Sidebar Extraction)**:
  - Input: `MindMapView` passes `snapshot`, `width`, `selectedIds`, `syncOutlineFoldToCanvas`, `nodeDocBadges`, and callbacks (`onDropNode`, `onToggleCollapse`, `onCreateFloatingTopic`, `onFocusNode`, `onSelectNodes`) to `<MindMapOutlineSidebar />`.
  - Behavior: Row drag-and-drop calls `resolveVerticalDropZone` (shared L2) and triggers `onDropNode(srcId, targetId, zone)` identically to before, with local `dragState` encapsulated inside `MindMapOutlineSidebar.tsx`.
- **Example 2 (Positive - Structure Ops Hook + Capability Binding)**:
  - Input: `useMindMapStructureOps({ activeDocument, activeSnapshot, selectedId, selectedIds, viewportSize, pan, zoom, commitSnapshot, pushUndoSnapshot, setStorage, mutateNode, selectOnlyNodes, executeNodeDeletion, openEdit, closeEditAndMenus })`.
  - Output: `const handleDropNodes = structureOps.dropNodes;` preserves both modular hook encapsulation AND exact `check-capability-graph-coverage.mjs` static scan without duplicating any handler logic.
- **Example 3 (Counter-Example / Boundary Guard)**:
  - Incorrect extraction: Moving `handleDropNodes` directly without retaining `const handleDropNodes =` in `MindMapView.tsx` or duplicating `toCssBorderStyle` / `PRIORITY_COLORS` across both `MindMapCanvas.tsx` and `MindMapNodeCard.tsx` -> explicitly forbidden; SSOT helpers belong in exactly one module.
