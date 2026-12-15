# Change: Crisp Pixel-Aligned MindMap Drag & Pan Rendering (`[ISSUE-05]`)

## Why
Panning the MindMap canvas or dragging rigid topic groups (`mainRigidGroupRef` / floating trees) appears blurry in Chromium/WebView2 during motion and only snaps sharp after pointer release (`mouseup`). Investigation confirmed two compounding causes in `MindMapCanvas.tsx`:
1. **Forced GPU Texture Raster Caching (`will-change: transform` + `translate3d`)**: While panning (`viewportTransformRef`) or dragging rigid topic groups (`mainRigidGroupRef`, `floatingRigidGroupRefs`, `renderRigidTreeGroup`), `MindMapCanvas.tsx` promotes containers to 3D GPU compositor layers with `willChange: 'transform'` and `translate3d(..., 0)` inside a `scale(zoom)` container. Blink caches the subtree into a fixed raster bitmap (at unscaled 1x or stale resolution on nested layers) and stops crisp vector/ClearType re-rasterization until `willChange = ''` on release.
2. **Sub-Pixel Fractional Offsets During Drag & Wheel Zoom**: Pan coordinates (`nx`, `ny`), wheel-zoom anchored pan (`mx - (mx - curPan.x) * scaleRatio`), and rigid-group drag deltas (`dx`, `dy` from `computeContinuousDragDelta`) are only rounded on `mouseup` (`Math.round`), leaving `.xxpx` sub-pixel offsets during active dragging that trigger grayscale anti-aliasing blur across glyphs and borders.

## What Changes
- **L1 Policy (`src/components/mindmap/catalogs.ts`)**: Add `CrispTransformPolicy` and `DEFAULT_MINDMAP_TRANSFORM_POLICY` (`snapToIntegerPx: true`, `use2dTransform: true`) externalizing transform composition rules.
- **L2 Pure Viewport Math (`src/components/mindmap/canvasViewportMath.ts`)**: Add zero-DOM pure helpers `snapViewportOffset`, `formatCrispViewportTransform`, and `formatCrispGroupTransform` (plus `-0 -> 0` and non-finite guards), tested in `scripts/test-mindmap-engines.mjs` including a blind Schema-Swap test.
- **L4 Canvas & View Integration (`src/components/mindmap/MindMapCanvas.tsx`, `src/components/MindMapView.tsx`)**:
  - Eliminate all `willChange = 'transform'` / `willChange: 'transform'` layer promotions on `viewportTransformRef`, `mainRigidGroupRef`, `floatingRigidGroupRefs`, and `renderRigidTreeGroup`.
  - Route viewport panning, wheel-zoom pan, background texture position, and rigid-group drag transforms through `snapViewportOffset`, `formatCrispViewportTransform`, and `formatCrispGroupTransform` so both idle and active-drag frames use crisp 2D `translate(...)` on integer-snapped pixels with `0px` post-drop bounce.
- **Verification**:
  - Extend `scripts/test-mindmap-engines.mjs` with L2 crisp transform unit & Schema-Swap blind tests.
  - Extend `scripts/verify-mindmap.mjs` Probe 16 to assert live in-drag `willChange !== 'transform'`, crisp 2D `translate(...)` (no `translate3d`), and integer pixel alignment during both canvas panning and node dragging.
