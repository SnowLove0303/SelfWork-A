# Proposal: Viewport-Accurate Context Menu Anchoring & Canvas Hand/Pan Tool

## 1. Original User Requests & Confirmed Decisions (100% Verbatim)
- **User Prompt 1**: 「有没有画布拖拽功能，就是一般画布工具的那个像手一样的工具，方便我手动定位内容？」
- **User Prompt 2**: 「右键属性的弹窗偏离有点大，一边来说是选中对象靠右位置」(+ screenshot `media_1796712570181_92d0e200.jpg` showing ~180px rightward drift + bottom menu clipping)
- **Gate 1 Confirmation**: **Option B** — fix context menu drift, right-of-object smart anchoring, and viewport bottom-clipping AND add an explicit Hand/Pan tool (`🖐️`) toggle in the bottom-right HUD.

## 2. 1:1 Requirement Traceability Matrix (RTM)

| Req ID | Issue / Feature | Requirement Summary | Executable Verifier |
|---|---|---|---|
| **REQ-01** | `[ISSUE-01]` Zero Coordinate Drift | Portal `MindMapContextMenu` (and canvas drag-preview badge) directly to `document.body` so ancestor `transform` animations (`animate-view-fade`) NEVER offset `position: fixed` coordinates | `pnpm run verify:mindmap` (measured menu rect right next to right-clicked node, zero ~180px sidebar offset) |
| **REQ-02** | `[ISSUE-02]` Zero Bottom/Edge Clipping | Measure real rendered menu dimensions via `useLayoutEffect` and compute viewport-safe coordinates via pure L2 `computePopoverPosition` with `maxHeight` + vertical scroll fallback so bottom items (e.g. 删除) are ALWAYS 100% visible inside viewport | `node scripts/test-mindmap-engines.mjs` + `pnpm run verify:mindmap` (`menuRect.bottom <= innerHeight - 8`, `menuRect.top >= 8`, `menuRect.right <= innerWidth - 8`) |
| **REQ-03** | `[ISSUE-03]` Right-of-Selected-Object Anchoring | Anchor object context menus (node, callout, boundary, zone) cleanly to the right edge of the selected object (`anchorRect.right + 8px`), automatically flipping to `anchorRect.left - menuW - 8px` when right space is insufficient; anchor blank canvas menus beside pointer | `node scripts/test-mindmap-engines.mjs` + `pnpm run verify:mindmap` (assert right-of-node placement + visual screenshot inspection) |
| **REQ-04** | Option B — Explicit Canvas Hand Tool (`🖐️`) | Add `Hand` toggle button in bottom-right MindMap HUD; when active, cursor becomes `grab`/`grabbing`, left-dragging anywhere on canvas (including over nodes) pans smoothly without selecting/moving nodes or starting marquee, and `Escape` or re-clicking exits cleanly | `pnpm run verify:mindmap` (toggle hand tool → left-drag over central node → assert node stays unmoved in data while viewport pan shifts by exact drag delta → `Esc` exits) |

## 3. Dual Authorization Lists

### A. Proposed Mutation Scope (Causal Roles)
1. **`src/components/mindmap/canvasTools.ts`** *(L2 Pure Geometry Engine — Class D)*: Add pure `PopoverAnchorRect` & `computePopoverPosition` (right-preferred / left-flip / viewport-clamped anchor algorithm).
2. **`src/components/mindmap/MindMapContextMenu.tsx`** *(L4)*: Render via `createPortal(..., document.body)`, measure real menu dimensions via `useLayoutEffect` + `computePopoverPosition`, enforce `maxHeight` + `overflow-y-auto`, and accept optional `anchorRect` on object `ContextMenuTarget` variants.
3. **`src/components/mindmap/MindMapCanvas.tsx`** *(L4)*: Pass `anchorRect` from Node/Callout/Boundary/Zone `onContextMenu` callbacks; portal drag preview badge to `document.body`; add `isHandMode` prop enabling `cursor-grab`/`cursor-grabbing` and capture-phase left-drag canvas panning anywhere on the canvas.
4. **`src/components/MindMapView.tsx`** *(L4)*: Store `anchorRect` on `ContextMenuTarget`, add `isHandMode` state + bottom-right HUD `<Hand />` toggle button + `Escape` exit handling.
5. **`scripts/test-mindmap-engines.mjs`** & **`scripts/verify-mindmap.mjs`** *(L2 Gates)*: Add unit tests for `computePopoverPosition` (normal right, right-edge flip to left, bottom-edge clamp, pointer fallback) + real-user CDP probe & screenshot for right-click menu placement + Hand tool dragging.

### B. Unchanged Commitments
- Existing right-drag, middle-drag, and `Alt+left-drag` canvas panning continue working identically in pointer mode.
- Left-click blank canvas drag remains marquee multi-selection when Hand mode is off.
- Global `.animate-view-fade` transitions, Memo editor (`verify:memo`), Toolbar geometry (`verify:geometry`), and all 14 existing MindMap CDP probes remain regression-verified.
