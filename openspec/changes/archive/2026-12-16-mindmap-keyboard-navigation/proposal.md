# Proposal: Topology-Aware MindMap Keyboard Navigation & Viewport Follow

## Why
Users editing MindMaps in SelfWork currently lack fast, reliable arrow-key (`↑`/`↓`/`←`/`→`) navigation across editing targets (`[ISSUE-01]`–`[ISSUE-04]`):
1. `[ISSUE-01]` Empty selection (initial canvas view or after clicking blank canvas) causes arrow keys to silently no-op instead of focusing the central topic.
2. `[ISSUE-02]` `navigateToNeighbor` relies on fixed screen-space Euclidean angle cones (`Math.abs(dy) < Math.abs(dx) * 1.5`), failing to return to parents on tall subtrees, jumping sideways into unrelated branches from leaves, skipping siblings on tall branches, and breaking on vertical (`org-down` / `org-up`) or mixed structures.
3. `[ISSUE-03]` Arrow navigation never auto-pans the viewport when moving to off-screen or sidebar-occluded nodes, and focused `<select>`/`<textarea>`/`Tab` interactions lack seamless edit-to-navigation continuity.
4. `[ISSUE-04]` `Shift + Arrow` contiguous multi-selection extension, `Ctrl + Arrow` in-edit commit-and-jump, and updated shortcut cheatsheet documentation are missing.

## What Changes
- **L1 Pluggable Navigation Policy & Shortcuts (`src/components/mindmap/catalogs.ts`)**: Add `MindMapKeyboardNavPolicy`, `DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY`, and update `MINDMAP_SHORTCUT_GROUPS`.
- **L2 Pure Navigation & Viewport Reveal Primitives (`src/components/mindmap/keyboardNavEngine.ts`, `src/components/mindmap/canvasViewportMath.ts`)**:
  - Extract topology-first + spatial-fallback directional navigator `resolveMindMapKeyboardNavigation` (handles empty-selection bootstrap, box-separated parent/child traversal across all 15 Xmind structures, same-side sibling traversal, cross-branch same-depth cousin stepping, tight spatial/floating fallback, and `Shift + Arrow` selection extension).
  - Add `computePanToRevealRect` to smoothly pan only the minimal margin needed to keep newly selected nodes inside the visible canvas.
- **L4 Canvas & Shortcut Integration (`src/components/MindMapView.tsx`, `src/components/mindmap/MindMapCanvas.tsx`)**:
  - Wire arrow keys, `Shift + Arrow`, `Ctrl + Arrow` (commit active edit & navigate), `Tab` inside inline editor (commit & add child), `<select>` keyboard guard, and canvas click blur of stale panel controls.
- **Verification**: Add deterministic unit & Schema-Swap blind tests in `scripts/test-mindmap-engines.mjs` and add CDP E2E Probe 26 in `scripts/verify-mindmap.mjs`.
