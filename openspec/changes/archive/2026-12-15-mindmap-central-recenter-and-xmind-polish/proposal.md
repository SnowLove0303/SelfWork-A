# Change: Default Central-Node 100% Viewport Centering & Xmind-Grade Visual Polish (`[REQ-01]`, `[REQ-02]`)

## Why
1. **Off-Center Default Open Viewport (`REQ-01`)**: Opening MindMapView, opening or creating a document, or switching sheets currently initializes `pan` to a hardcoded top-left offset `{ x: 80, y: 120 }` (`MindMapView.tsx:318, 1053, 1070`). Because layout places the central root near world `(0, 0)`, left-side branches on balanced maps are clipped and the central node sits near the top-left edge instead of being centered at `100%`.
2. **Flat Surface Craft vs Xmind (`REQ-02`)**: The default `'classic'` MindMap appearance renders uniform thin branches (`taperedBranch: false`), muted flat dark `sub` cards (`rgba(0,0,0,0.40)`), harsh neon-rimmed drop shadows on `central`, `shadow: false` on `main` topics, and tight uniform padding/radii—lacking Xmind's signature tapered root branches, multi-stop bevel elevation, clear typographic/spatial hierarchy, and refined canvas atmosphere.

## What Changes
- **L1 Policy & Role Catalogs (`src/components/mindmap/catalogs.ts`, `src/components/mindmap/themeCatalog.ts`)**:
  - Add `DEFAULT_MINDMAP_VIEWPORT_POLICY` (`defaultZoom: 1`) and update `createDefaultMindMapSheet` to default `taperedBranch: true`, `rainbowBranch: true`, `rainbowPaletteId: 'ocean'`.
  - Add `NODE_ELEVATION_SHADOW_TOKENS` (layered `inset 0 1px 0` top bevel + soft multi-stop Gaussian shadows for Dark & Light surfaces).
  - Upgrade `SURFACE_ROLE_DEFAULTS` (`central`: `16px` hero emphasis; `main`: `14px`, `shadow: true`, crisp surface/border; `sub`: breathable translucent card replacing `rgba(0,0,0,0.40)`) and `'classic'` skeleton (`taperedBranch: true`, `globalBranchLineWidth: 3`).
- **L2 Pure Viewport Math & Layout Spacing (`src/components/mindmap/canvasViewportMath.ts`, `src/components/mindmap/layout.ts`)**:
  - Add `computeCenterViewportOnRect` (centering any target rect at `zoom` inside `viewport`, snapped cleanly via `snapViewportOffset`).
  - Synchronize `layout.ts` default font hierarchy (`16 / 14 / 12`), generous padding (`padW`), and branch spacing (`levelGap` / `siblingGap`) cleanly.
- **L4 Presentation (`src/components/MindMapView.tsx`, `src/components/mindmap/MindMapCanvas.tsx`)**:
  - Auto-center on the main central topic at `100%` (`zoom = 1`) on initial mount, canvas re-entry, document open/create, template creation, and sheet switch/add (and update `handleResetViewAndRecenter` to center the central topic).
  - Apply `NODE_ELEVATION_SHADOW_TOKENS`, role-aware corner radius & padding hierarchy, central subtle top-down sheen, smoother flared tapered branch Bezier ribbons, and refined ambient canvas depth.
- **Verification**:
  - Extend `scripts/test-mindmap-engines.mjs` (central-rect centering math + Schema-Swap blind test + classic skeleton/surface checks) and `scripts/verify-mindmap.mjs` (verify reopen/sheet-switch centers central node within viewport at `zoom=1` and verify tapered ribbons + role hierarchy).
