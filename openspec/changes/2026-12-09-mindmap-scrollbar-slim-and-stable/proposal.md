# Proposal: Slim Adaptive Canvas Scrollbars, Anti-Vanish Scroll Kinematics & Compact Sheet Collector

## Problem Statement
1. **`[ISSUE-01]` Oversized Scrollbar Visual Footprint**: Current canvas horizontal (`10px`) and vertical (`8px`) scrollbars render permanently with visible tracks and thick thumbs across the canvas edges, appearing overly bulky and distracting.
2. **`[ISSUE-02]` Scrollbar Vanishing Mid-Drag / During Panning**: Because `computeAxisScrollbar` uses a small fixed world padding (`140`) and expands/contracts `scrollMin..scrollMax` dynamically with `viewMin..viewMax` on every frame without freezing the scroll range during drag, sliding a zoomed-out canvas back toward center collapses `scrollSpan` back to `viewSpan`, flips `needed` to `false`, and unmounts the scrollbar mid-drag.
3. **`[ISSUE-03]` Multi-Sheet Tabs Extending Horizontally**: Current bottom-left `MindMapSheetTabs` lays every newly added sheet out horizontally to the right (up to `52%` canvas width), crowding the bottom canvas bar as sheet count grows.

## Proposed Solution (Approved Directions `1A + 2A + 3A`)
- **Pure L2 (`canvasViewportMath.ts`)**:
  - Add configurable viewport-proportional roaming overscan (`overscanRatio`, default `0.45`, `0` for strict finite bounds) so an infinite 2D canvas preserves stable roaming margin around content at any zoom level without collapsing to zero when centered.
  - Add optional `frozenRange?: { scrollMin: number; scrollMax: number }` support to `computeAxisScrollbar` so an active thumb drag keeps `scrollMin`, `scrollMax`, `thumbLengthPx`, and `needed === true` strictly invariant from `pointerdown` to `pointerup` with exact 1:1 cursor-to-thumb tracking.
- **L4 Scrollbar Presentation (`MindMapCanvasScrollbars.tsx` + `MindMapView.tsx`)**:
  - Slim visual rail (`4px` idle pill with transparent track and subtle thumb; expands smoothly to `6px` with soft track & highlighted thumb on hover or active drag) wrapped inside a comfortable `12px` invisible pointer hit zone.
  - Support surface-aware contrast (`isLightSurface`) so slim scrollbars remain crisp on both dark and light themes.
  - Lock the active drag axis with `frozenRange` from `pointerdown` through `pointerup` so a scrollbar can never unmount, shrink, or slip while sliding.
- **L4 Compact Sheet Collector (`MindMapSheetTabs.tsx`)**:
  - Replace horizontal tab sprawl with a fixed-width compact bottom-left capsule (`[Layers] <Active Sheet> <idx/total> [Chevron] | [+]`), never extending rightward regardless of sheet count (1 to 20+ sheets).
  - Clicking the capsule toggles an upward vertical sheet-collector popover listing all sheets with full titles, active highlight, inline rename, duplicate, delete (when > 1 sheet), quick-add, scroll overflow, and click-outside / `Escape` dismissal.

## Out of Scope
- Relationship obstacle-aware routing (`relationshipRouter.ts`).
- Outline sidebar folding/expanding and native outline horizontal scrolling (`outlinerOps.ts`).
- Bottom-right HUD controls and backend/MCP persistence schemas.
