# Design: MindMap Drag Physics, Floating Snap Guides & Hold-Space Hand Pan

## 1. Architecture & Tri-Partition (Engine / Schema / Fixture)
- **Engine Primitives (`L2`, `src/components/mindmap/canvasTools.ts`)**:
  - `computeContinuousDragDelta(input)` — pure 2D Euclidean deadzone-reanchored displacement primitive (`deadzonePx` default `5`, capped radial anchor so slow drags launch smoothly from ~0px and fast single-frame flicks preserve `dist - deadzonePx`, float sub-pixel precision divided by `zoom`).
  - Existing `computeSnapGuidelines(moving, peers, threshold)` — reused verbatim as SSOT for floating topic alignment snapping.
- **Pluggable Schema / Config (`L1`)**: No new hardcoded domain literals; deadzone (`5px`) and snap threshold (`6px` scaled by zoom, clamped `[4, 12]`) are explicit geometric parameters with defaults (`Category 4`).
- **Sample Fixtures (Tests only)**: Synthetic coordinates in `scripts/test-mindmap-engines.mjs` and built-in template map in `scripts/verify-mindmap.mjs`.

## 2. Class A–D Classification & Axiom 85 4-Part Universality Proof
All L2 additions (`computeContinuousDragDelta` in `canvasTools.ts`) are **Class D (Missing Universal Geometry Primitive)**; all rendering/event fixes are **L4 UI/Interaction** (`MindMapCanvas.tsx`, `MindMapView.tsx`).

### Axiom 85 Universality Proof for `computeContinuousDragDelta` (L2)
1. **Context Stripping**: Pure 2D vector geometry (`start`, `current`, `anchor`, `zoom`, `deadzonePx`); contains zero mindmap node IDs, DOM references, or domain words. Holds unchanged even if all mindmap templates/samples are deleted.
2. **Irreducibility to L1 Config**: Computing radial deadzone intersection `start + (raw / dist) * deadzone` and sub-pixel zoom division is a continuous mathematical operator, not a static lookup table.
3. **Universal Invariants**:
   - Monotonicity & continuity: for `dist < deadzonePx`, `active === false` and `dx === 0, dy === 0`.
   - Zero launch jump: when `dist === deadzonePx + eps`, `hypot(dx, dy) * zoom === eps` (continuous at the threshold boundary).
   - Fast-flick preservation: when `dist >> deadzonePx`, `hypot(dx, dy) * zoom === dist - deadzonePx` (never swallows large single-frame motion).
   - Zoom invariance: canvas displacement scales strictly inversely with clamped `zoom > 0`.
4. **>= 2 Orthogonal Use Scenarios**:
   - Scenario 1: Main mindmap tree body drag (`rootOffset` in `MindMapCanvas`) at arbitrary zoom (`0.35x`–`2.0x`).
   - Scenario 2: Floating topic subtree drag & callout bubble drag (and reusable by Zone or any 2D canvas object).

## 3. Atomic Per-Issue Causal Breakdown

### `[ISSUE-01]` Post-Drop Card Bounce & Line Desynchronization
- **Root Cause**: `NodeCardItem` (`MindMapCanvas.tsx`) uses `transition-all duration-150`, animating `left`/`top` when `rootOffset` or `floatingTopics` commits after `mouseup` clears `translate3d`.
- **Fix**:
  1. Narrow `NodeCardItem` transition class to `transition-[color,background-color,border-color,box-shadow,opacity] duration-150` (never animating geometric layout coordinates).
  2. Use a ref-managed DOM transform on the rigid tree group container (`mainRigidGroupRef` / `floatingRigidGroupRefs`) with a pending-commit handoff cleared inside `useLayoutEffect` when `layoutResult` updates, eliminating any 1-frame flash between `transform` removal and committed `left`/`top`.

### `[ISSUE-02]` High-Frequency Re-Render Jitter & Zoom Pixel Stepping
- **Root Cause**: Every raw `mousemove` calls React `setState` (`setMainDragDelta`, `setFloatingDragDelta`, or parent `onPanChange`) and applies `Math.round((clientX - startX) / zoom)`.
- **Fix**:
  1. Coalesce live pointer updates via `requestAnimationFrame` (at most 1 visual update per screen vsync).
  2. During canvas pan (Right-drag / Middle-drag / Alt+Left / Hand tool / Space-hold), mutate `viewportTransformRef.current.style.transform = translate3d(${nx}px, ${ny}px, 0) scale(${zoom})` and `bgTextureRef.current.style.backgroundPosition` directly inside rAF without calling parent `onPanChange` until release (zero React re-renders during pan!).
  3. During main-tree and floating-tree drag, mutate the rigid group container's `style.transform = translate3d(${dx}px, ${dy}px, 0)` directly inside rAF (preserving float precision; only syncing React state in rAF when cross-tree relationships attach to the moving tree or when floating snap guides change). Round to integer coordinates only on final commit.
  4. Upgrade static viewport transform from `translate(...)` to `translate3d(..., 0)` for GPU layer compositing, and include `foldedZoneHiddenFloatingIds` in `groupedTreeLayers` `useMemo` deps.

### `[ISSUE-03]` 6px Deadzone Launch Jump & Missing Grab Affordance
- **Root Cause**: Crossing `dist >= 6` immediately computes `dx = clientX - startX` (jumping 6px in 1 frame), and draggable roots display `cursor-pointer`; toggling `[&_*]:!cursor-grabbing` invalidates styles across the entire DOM tree.
- **Fix**:
  1. Use `computeContinuousDragDelta` with `deadzonePx = 5` and capped radial re-anchoring so activation starts continuously from `0px`.
  2. Show `cursor-grab` on hover for movable tree roots (`canDragMainRoot || canDragFloatingRoot`) when not in Hand mode.
  3. Avoid heavy `[&_*]:!cursor-grabbing` subtree selector thrash during node/tree drags by applying `document.body.style.cursor = 'grabbing'` during active drag/pan and restoring on release (while keeping `cursor-grab` on the canvas stage in Hand mode).

### `[ISSUE-04]` Sticky Drag on Blur/External Release & Decision 2A Floating Snap Guides
- **Root Cause**: Missing `window.blur`, `visibilitychange`, and `e.buttons === 0` guards; `computeSnapGuidelines` not wired during floating drag.
- **Fix**:
  1. Extract shared `finishActiveGestures()` called by `mouseup`, `window.blur`, `document.visibilitychange` (when hidden), and `mousemove` when active drag sees `e.buttons === 0`.
  2. During floating topic drag (when `!e.altKey`), evaluate `computeSnapGuidelines` against peer floating roots + main tree root using `threshold = Math.max(4, Math.min(12, 6 / zoom))`; apply snapped delta to the live transform and render dashed sky-blue SVG guide lines (`data-snap-guide-axis`) in the viewport SVG overlay. Clear guides on release or when `Alt` is held.

### `[ISSUE-05]` Hold-Space Temporary Hand Pan (Decision 1A)
- **Root Cause**: `MindMapView.tsx` triggers `handleToggleCollapse` immediately on `keydown` of `' '` instead of distinguishing hold-to-pan vs short-tap-to-collapse.
- **Fix**:
  1. Track `isSpacePanHeld` + `spaceKeyRef = { down, didPan, downAt }` in `MindMapView.tsx`.
  2. On non-repeat `Space` `keydown` (outside inputs/editors/modals): `e.preventDefault()`, set `isSpacePanHeld(true)`, pass effective `isHandMode={isHandMode || isSpacePanHeld}` to `MindMapCanvas`.
  3. Pass `onCanvasPanActivity` from `MindMapView` to `MindMapCanvas` (fired once when a pan actually moves > 2px) to mark `spaceKeyRef.current.didPan = true`.
  4. On `Space` `keyup`: release `isSpacePanHeld(false)`; if `!didPan && Date.now() - downAt < 350`, run the original short-tap action (edit boundary title or toggle collapse on `selectedId`).
  5. On `window.blur`: clear `isSpacePanHeld(false)` and reset `spaceKeyRef.current.down = false`.

## 4. Examples (Input -> Decision -> Output)
1. **Positive (Zero-Tear Main Tree Drop)**: Drag central topic right by 180px across 10 mousemove frames -> rAF updates `translate3d` smoothly at float precision -> `mouseup` commits `rootOffset.x + 180`, `useLayoutEffect` clears `translate3d` in lockstep with new `left` -> at 0ms/40ms/180ms card & SVG edge stay identically locked at `+180px` (`0px` reverse jump).
2. **Orthogonal (Floating Snap + Alt Override)**: Drag floating topic root `F2` within 4px of `F1`'s `y` -> `computeSnapGuidelines` snaps `F2.y === F1.y` and renders horizontal guide line; hold `Alt` -> guide vanishes and `F2` moves freely at exact cursor position.
3. **Boundary/Negative (Slow Deadzone vs Fast Flick & External Release)**: Move 5.5px from mousedown -> `dx = 0.5px` (no 6px snap); single-step 40px jump -> `dx = 35px` (no lost flick); trigger `window.blur` mid-drag -> drag terminates cleanly with zero sticky tracking.
4. **Conflict-Free Spacebar**: Hold Space + drag left mouse 120px -> entire viewport pans 120px and node stays expanded; short tap Space (100ms, no drag) -> selected node collapses; press Space while inline-editing title -> inserts space character into title.
