# Design: MindMap Xmind-Style Interaction & Drag-Merge Preview

## 1. L0–L4 Layering & Tri-Partite Allocation

| Layer | Module | Responsibility | Forbidden |
| :--- | :--- | :--- | :--- |
| **L1 (Policy / Tokens)** | `src/components/mindmap/canvasTools.ts` (`DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY`), `src/components/mindmap/themeCatalog.ts` (`NODE_SELECTION_HALO_TOKENS`) | Declarative geometry offsets, curve tension, ghost dimensions, selection glow & color tokens per surface/drop mode | Runtime computation, DOM access |
| **L2 (Pure Engine)** | `src/components/mindmap/canvasTools.ts` (`computeDragPreviewGeometry`) | Pure deterministic geometry calculation: given `draggedRect`, `targetRect`, `parentRect`, `zone`, `isLeftBranch`, `detachPos`, `cursorCanvas`, and `policy`, returns `{ ghostRect, curvePath, anchorPoint, slotLine, mode } | null` | DOM, React, `localStorage`, hardcoded layout constants |
| **L4 (UI Components)** | `MindMapNodeCard.tsx`, `MindMapCanvas.tsx`, `MindMapStylePanel.tsx`, `MindMapOutlineSidebar.tsx`, `MindMapFloatingToolbar.tsx` | Renders SVG Bezier preview curve + ghost card in `viewportTransformRef` canvas space; renders high-contrast selection glow + tactile click/press states across controls | Duplicating geometry math, violating `check:opacity` or `verify:geometry` |

## 2. Xmind Drag-Merge Geometry (`computeDragPreviewGeometry`)

1. **Direction**: Inherit `direction = isLeftBranch ? -1 : 1` (for `inside`, infer from cursor vs target center if target is root; otherwise follow target's side).
2. **`inside` mode (merge as child of target)**:
   - `ghostRect`: placed horizontally `direction * policy.childOffsetX` from target edge, vertically centered on `targetRect` (or subtly nudged toward `cursorCanvas.y` within clamped bounds).
   - `anchorPoint`: target's exit edge (`x = direction > 0 ? targetRect.x + targetRect.width : targetRect.x`, `y = targetRect.y + targetRect.height / 2`).
   - `curvePath`: cubic Bezier from `anchorPoint` to `ghostRect` entry edge with horizontal control handles scaled by `policy.curveTension`.
3. **`before` / `after` mode (reorder as sibling)**:
   - `slotY`: `targetRect.y - policy.slotGapY` (`before`) or `targetRect.y + targetRect.height + policy.slotGapY` (`after`).
   - `ghostRect`: aligned horizontally with `targetRect.x`, centered vertically on `slotY` (or compact slot height).
   - `slotLine`: horizontal insertion bar at `slotY` spanning `targetRect.width`.
   - `anchorPoint` & `curvePath`: if `parentRect` is available, draw cubic Bezier from `parentRect` exit edge to `ghostRect` entry edge.
4. **`detach` mode**:
   - `ghostRect` at `detachPos`, `curvePath: null`, `slotLine: null`.

## 3. Selection & Click Feedback Architecture

- **Nodes (`MindMapNodeCard.tsx`)**:
  - Combine high-contrast `ring-2` + explicit `boxShadow` halo from `NODE_SELECTION_HALO_TOKENS[surfaceMode]` (applied even when `resolved.shadow` is false, merging cleanly if shadow is enabled) + `active:scale-[0.985]` transition so every click immediately feels responsive and selected nodes pop out against dark/light backgrounds.
- **Controls (`MindMapStylePanel`, `MindMapOutlineSidebar`, `MindMapFloatingToolbar`)**:
  - Add consistent `transition-all duration-100 active:scale-[0.97]` on clickable buttons/chips and strengthen selected/active border + background contrast using existing Tailwind palette tokens (preserving `check:opacity` 0 violations).
