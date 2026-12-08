# Tasks: Context Menu Smart Anchoring & Canvas Hand Tool

- [x] 1.1 Add pure L2 `PopoverAnchorRect` and `computePopoverPosition` in `src/components/mindmap/canvasTools.ts` and unit tests in `scripts/test-mindmap-engines.mjs`.
- [x] 1.2 Upgrade `src/components/mindmap/MindMapContextMenu.tsx` to render via `createPortal(..., document.body)`, measure real menu height/width in `useLayoutEffect`, and position cleanly via `computePopoverPosition` with `maxHeight` + `overflow-y-auto` (zero drift, zero clipping, right-of-object anchoring).
- [x] 1.3 Upgrade `src/components/mindmap/MindMapCanvas.tsx` to pass `anchorRect` on Node/Callout/Boundary/Zone context menus, portal drag preview badge to `document.body`, and support `isHandMode` capture-phase left-drag panning with `grab`/`grabbing` cursors.
- [x] 1.4 Wire `anchorRect` into `ContextMenuTarget` and add `isHandMode` state + bottom-right HUD `<Hand />` toggle + `Escape` exit in `src/components/MindMapView.tsx`.
- [x] 1.5 Extend `scripts/verify-mindmap.mjs` with CDP probes verifying right-of-node context menu proximity, zero bottom clipping, and Hand tool left-drag panning over a node + `Escape` exit; visually inspect rendered screenshot via `read_file`.
- [x] 1.6 Run full L2 gates (`openspec validate 2026-12-08-mindmap-context-menu-anchor-and-hand-tool --strict`, `pnpm run check`, `pnpm build`, `pnpm run verify:geometry`, `pnpm run verify:memo`, `pnpm run verify:mindmap`), run static guards, and commit locally.
