# Design: Crisp Pixel-Aligned MindMap Drag & Pan Rendering (`2026-12-15-mindmap-drag-crisp-rendering`)

## 1. Engine / Schema / Fixture Triad Split & Class A–D Boundary

| Layer | Role | Target Files | Class Boundary |
|---|---|---|---|
| **L1 Pluggable Schema** | Declarative `CrispTransformPolicy` (`snapToIntegerPx`, `use2dTransform`) in `DEFAULT_MINDMAP_TRANSFORM_POLICY` | `src/components/mindmap/catalogs.ts` | Class B Policy externalized from math |
| **L2 Engine Primitives** | Pure `snapViewportOffset`, `formatCrispViewportTransform`, and `formatCrispGroupTransform` | `src/components/mindmap/canvasViewportMath.ts` | **Class D** — zero DOM/React/CSS-selector/MindMap literals; pure 2D transform math |
| **L4 Presentation** | Remove `willChange = 'transform'` promotions, snap pan/drag/wheel offsets, and apply `formatCrispViewportTransform` / `formatCrispGroupTransform` | `src/components/mindmap/MindMapCanvas.tsx`, `src/components/MindMapView.tsx` | Pure UI binding |
| **Sample Fixtures / Tests** | Unit + Schema-Swap blind test (`scripts/test-mindmap-engines.mjs`) and live CDP in-drag DOM transform check (`scripts/verify-mindmap.mjs`) | `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs` | Non-production verification |

- **Schema-Swap Blind Test Criterion**: Swap `DEFAULT_MINDMAP_TRANSFORM_POLICY` with an orthogonal synthetic policy `{ snapToIntegerPx: false, use2dTransform: false }` in `scripts/test-mindmap-engines.mjs` and assert sub-pixel `translate3d(...)` formatting passes with **`git diff src/components/mindmap/canvasViewportMath.ts == 0`**.

---

## 2. Axiom 85 Four-Dimensional Universality Proof (`L2: canvasViewportMath`)

1. **Context Stripping**: Removing MindMap nodes, floating trees, zones, and `MindMapCanvas` leaves `snapViewportOffset`, `formatCrispViewportTransform`, and `formatCrispGroupTransform` 100% meaningful as generic 2D viewport camera and rigid-group CSS transform formatters.
2. **Non-Externalizability**: Sanitization of non-finite/`-0` values, conditional integer snapping, positive finite zoom clamping fallback, and coherent `translate` vs `translate3d` string assembly are deterministic projection operations.
3. **Universal Invariant**:
   - When `policy.snapToIntegerPx === true`, all output `(x, y)` coordinates are finite integers (`Object.is(val, -0) === false`), matching integer drop-commit arithmetic (`Math.round`) to eliminate release bounce.
   - When `policy.use2dTransform === true`, transform strings strictly emit 2D `translate(x px, y px)` (never `translate3d`) so Blink preserves crisp vector rasterization inside scaled viewports.
4. **$\ge 2$ Orthogonal Scenarios**:
   - Scenario A: MindMap canvas panning, wheel-zoom, and rigid-branch dragging (`snapToIntegerPx: true, use2dTransform: true`).
   - Scenario B (Blind Test): Sub-pixel animated 3D hardware-composited game/preview overlay (`snapToIntegerPx: false, use2dTransform: false`).

---

## 3. Concrete Input / Decision / Output Examples (Axiom 92)

- **Example 1 (Typical Positive — Canvas Panning at Zoom `0.85`)**:
  - Input: User pans canvas (`zoom = 0.85`, `origPan = { x: 80, y: 120 }`, fractional drag delta `{ dx: 14.37, dy: -9.62 }`).
  - Decision: `snapViewportOffset({ x: 94.37, y: 110.38 }, DEFAULT_MINDMAP_TRANSFORM_POLICY)` -> `{ x: 94, y: 110 }`; `formatCrispViewportTransform` emits `"translate(94px, 110px) scale(0.85)"` with `willChange === ''`.
  - Output: Background dot/grid (`94px 110px`) and entire canvas stay vector-sharp throughout drag with zero bitmap blur and zero post-release snap.
- **Example 2 (Cross-Scenario — Rigid Topic Group Drag at Zoom `0.75`)**:
  - Input: User drags main tree root (`delta = { dx: 23.48, dy: 11.79 }`).
  - Decision: `snapViewportOffset` snaps `{ x: 23, y: 12 }`; `formatCrispGroupTransform` emits `"translate(23px, 12px)"` with `willChange === ''` (no nested 3D layer inside `scale(0.75)`).
  - Output: Dragged cards, text, and SVG branch paths remain crisp during motion and commit identical `{ dx: 23, dy: 12 }` on `mouseup` (`0px` drop bounce).
- **Example 3 (Boundary / Counter-Example — Negative Zero / `NaN` & Blind Schema Swap)**:
  - Input: `pan = { x: -0.2, y: Number.NaN }`, `zoom = 0`.
  - Decision: `snapViewportOffset` produces `{ x: 0, y: 0 }` (never `-0` or `NaN`), `formatCrispViewportTransform` falls back `zoom = 1` -> `"translate(0px, 0px) scale(1)"`. Under blind `{ snapToIntegerPx: false, use2dTransform: false }`, `{ x: 12.5, y: 4.25 }` emits `"translate3d(12.5px, 4.25px, 0) scale(1.2)"`.
  - Output: Zero invalid CSS strings and zero `NaN` layout corruptions.

---

## 4. `[ISSUE-05]` Atomic Causal Fix Plan

1. **L1 & L2 (`catalogs.ts`, `canvasViewportMath.ts`)**:
   - Export `CrispTransformPolicy` & `DEFAULT_MINDMAP_TRANSFORM_POLICY` (`catalogs.ts`).
   - Implement `snapViewportOffset`, `formatCrispViewportTransform`, and `formatCrispGroupTransform` (`canvasViewportMath.ts`).
2. **L4 (`MindMapCanvas.tsx`, `MindMapView.tsx`)**:
   - Remove `willChange = 'transform'` / `willChange: 'transform'` on `viewportTransformRef`, `mainRigidGroupRef`, `floatingRigidGroupRefs`, and `renderRigidTreeGroup`.
   - Use `snapViewportOffset`, `formatCrispViewportTransform`, and `formatCrispGroupTransform` across canvas pan (`L1475-1486`, `L1094-1099`), wheel zoom (`L638-641`, `handleZoomChange`), rigid-group drag (`L1032`, `L1054`, `L1325-1394`, `L1862`), and background texture (`bgStyle`, `L1485`).
3. **Verification**:
   - Unit + Schema-Swap blind test in `scripts/test-mindmap-engines.mjs`.
   - Live CDP assertion during active pan & active node drag in `scripts/verify-mindmap.mjs`.
