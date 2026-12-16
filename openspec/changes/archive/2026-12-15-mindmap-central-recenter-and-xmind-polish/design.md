# Design: Default Central-Node 100% Viewport Centering & Xmind-Grade Visual Polish (`2026-12-15-mindmap-central-recenter-and-xmind-polish`)

## 1. Engine / Schema / Fixture Triad Split & Class A–D Boundary

| Layer | Role | Target Files | Class Boundary |
|---|---|---|---|
| **L1 Pluggable Schema** | `DEFAULT_MINDMAP_VIEWPORT_POLICY`, `NODE_ELEVATION_SHADOW_TOKENS`, `SURFACE_ROLE_DEFAULTS`, upgraded `'classic'` skeleton & `createDefaultMindMapSheet` defaults | `src/components/mindmap/catalogs.ts`, `src/components/mindmap/themeCatalog.ts` | Class B Policy externalized from rendering/math |
| **L2 Engine Primitives** | Pure `computeCenterViewportOnRect` (`canvasViewportMath.ts`) + synchronized typography/spacing baselines (`layout.ts`) | `src/components/mindmap/canvasViewportMath.ts`, `src/components/mindmap/layout.ts` | **Class D** — zero DOM/React/instance literals; pure geometric projection |
| **L4 Presentation** | One-shot central-node auto-centering on open/reopen/create/sheet-switch (`MindMapView.tsx`), multi-stop shadow tokens, role padding/radius tiers, flared tapered ribbon curve & ambient canvas depth (`MindMapCanvas.tsx`) | `src/components/MindMapView.tsx`, `src/components/mindmap/MindMapCanvas.tsx` | Pure UI orchestration |
| **Sample Fixtures / Tests** | Unit + Schema-Swap blind tests (`scripts/test-mindmap-engines.mjs`) and CDP centering-on-reopen + visual craft assertions (`scripts/verify-mindmap.mjs`) | `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs` | Non-production verification |

- **Schema-Swap Blind Test Criterion**: Swap `DEFAULT_MINDMAP_TRANSFORM_POLICY` / `NODE_ELEVATION_SHADOW_TOKENS` with an orthogonal unrounded sub-pixel policy `{ snapToIntegerPx: false, use2dTransform: false }` on `computeCenterViewportOnRect` in `scripts/test-mindmap-engines.mjs` and pass all assertions with **`git diff src/components/mindmap/canvasViewportMath.ts == 0`**.

---

## 2. Axiom 85 Four-Dimensional Universality Proof (`L2: computeCenterViewportOnRect`)

1. **Context Stripping**: Removing MindMap documents, sheets, central nodes, and `MindMapView` leaves `computeCenterViewportOnRect({ rect, viewport, zoom, policy })` 100% meaningful as a pure 2D rectangle-to-viewport centering projection.
2. **Non-Externalizability**: Computing the affine translation `pan = viewportCenter - rectCenter * safeZoom` with non-positive/non-finite sanitization and policy snapping is mathematical projection logic, not static config.
3. **Universal Invariant**: For any finite rectangle `rect` (`width >= 0, height >= 0`), positive `viewport` (`width > 0, height > 0`), and `zoom > 0`, placing `rect` under `translate(pan.x, pan.y) scale(zoom)` aligns the center of `rect` with `(viewport.width / 2, viewport.height / 2)` within `<= 0.5px` when integer-snapped (`0px` exact when unrounded).
4. **$\ge 2$ Orthogonal Scenarios**:
   - Scenario A: Centering MindMap main central topic at `zoom = 1` (`100%`) across balanced (`both`), left/right, and tree layouts.
   - Scenario B (Blind Test): Arbitrary off-origin canvas artifact centered inside a floating sub-viewport at `zoom = 1.5` under unrounded policy.

---

## 3. Concrete Input / Decision / Output Examples (Axiom 92)

- **Example 1 (Typical Positive — Reopening Balanced Map at `100%`)**:
  - Input: User switches back to MindMap or opens a document; viewport measures `1120 × 760`, main central topic rect is `{ x: -86, y: -24, width: 172, height: 48 }`, target zoom is `1` (`100%`).
  - Decision: `rectCenter = (0, 0)` -> `computeCenterViewportOnRect` computes `pan = { x: 560, y: 380 }` (`snapViewportOffset` integer).
  - Output: Main central topic sits dead-center at `(560, 380)` (`100%` scale) with balanced left & right branches visible instead of being clipped at `(80, 120)`.
- **Example 2 (Cross-Scenario — Sheet Switch With Non-Zero Root Offset)**:
  - Input: User switches to Sheet 2 whose `rootLayout` rests at `{ x: 240, y: 180, width: 160, height: 52 }` inside a `1000 × 700` viewport.
  - Decision: `rectCenter = (320, 206)` -> `pan = { x: 180, y: 144 }`, `zoom = 1`; `pendingCenterNonce` clears immediately after applying so subsequent user panning/zooming is never overridden.
  - Output: Sheet 2's central topic lands squarely centered at `100%` immediately upon switch.
- **Example 3 (Boundary / Counter-Example — Unmeasured Viewport Before Mount)**:
  - Input: Initial render frame has `viewport = { width: 0, height: 0 }` while layout already exists.
  - Decision: `computeCenterViewportOnRect` safely returns `{ x: 0, y: 0 }` without emitting `NaN`, and `MindMapView` defers clearing `pendingCenterNonce` until `ResizeObserver` supplies `viewport.width > 0 && viewport.height > 0`.
  - Output: Zero `NaN` layout glitches and guaranteed accurate centering on first painted frame.

---

## 4. `[REQ-01] + [REQ-02]` Atomic Causal Fix Plan

1. **L1 & L2 Foundation (`catalogs.ts`, `themeCatalog.ts`, `canvasViewportMath.ts`, `layout.ts`)**:
   - Add `DEFAULT_MINDMAP_VIEWPORT_POLICY`, `NODE_ELEVATION_SHADOW_TOKENS`, upgraded `SURFACE_ROLE_DEFAULTS`, upgraded `'classic'` skeleton (`taperedBranch: true`, `main` elevation `shadow: true`, `16/14/12` typography), and `createDefaultMindMapSheet` defaults (`taperedBranch: true`, `rainbowBranch: true`, `rainbowPaletteId: 'ocean'`).
   - Add `computeCenterViewportOnRect` in `canvasViewportMath.ts` and align `layout.ts` default role sizes (`16/14/12`), `padW`, and spacing (`levelGap` / `siblingGap`).
2. **L4 View Centering & Tactile Canvas Craft (`MindMapView.tsx`, `MindMapCanvas.tsx`)**:
   - Trigger one-shot `pendingCenterNonce` (`zoom = 1` + `computeCenterViewportOnRect` on `rootLayout`) on mount/canvas entry, `handleOpenDocument`, `handleCreateDocument`, `handleSelectSheet`, `handleAddSheet`, and `handleCreateFromTemplate`; update `handleResetViewAndRecenter` to center `rootLayout`.
   - Render `NODE_ELEVATION_SHADOW_TOKENS`, role padding/radius tiers, subtle central specular sheen, smoother tapered cubic ribbon geometry, and ambient studio canvas vignette.
3. **Verification**:
   - Unit + Schema-Swap tests in `scripts/test-mindmap-engines.mjs`.
   - CDP probes in `scripts/verify-mindmap.mjs` verifying central-node centering at `zoom=1`, tapered ribbons, role hierarchy, and zero regressions across all 24 probes + `verify:geometry`.
