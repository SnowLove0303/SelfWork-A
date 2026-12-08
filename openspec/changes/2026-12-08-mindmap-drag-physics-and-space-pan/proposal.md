# Proposal: MindMap Smooth Drag Physics, Floating Snap Guides & Hold-Space Hand Pan

## Why
User reported verbatim: 「思维导图本体拖动的时候，很不自然嗷，你去排一下」.

Root-cause audit across the MindMap canvas and view layers identified 5 concrete UX & physics defects:
1. **`[ISSUE-01]` Post-drop rubber-band tear**: Every `.mindmap-node-card` applies `transition-all duration-150`, animating `left`/`top` for 150ms. When dropping the dragged main mindmap (`rootOffset`) or a floating topic, the group's `translate3d` clears immediately and SVG edges/boundaries jump instantaneously to the drop coordinates while node cards snap back to the old coordinates and slide over 150ms to catch up.
2. **`[ISSUE-02]` High-frequency React re-render jitter & zoom quantization**: Dragging the main tree, floating topics, or panning the canvas triggers full React state updates on every raw `mousemove` event (125–1000Hz) and rounds live drag deltas to integer canvas units (`Math.round`), creating visible 2px stepping at 150–200% zoom and heavy CPU churn.
3. **`[ISSUE-03]` 6px deadzone launch snap & missing grab affordance**: Hovering draggable tree roots (central topic / floating topic roots) displays `cursor-pointer` instead of `cursor-grab`. Crossing the 6px deadzone teleports the entire tree 6px in a single frame instead of launching smoothly from 0px, and toggling `[&_*]:!cursor-grabbing` triggers full subtree style invalidation.
4. **`[ISSUE-04]` Sticky drag on external release / window blur & unwired floating snap guides**: Releasing the mouse outside the window or Alt-Tabbing leaves drag state stuck on the cursor. Existing L2 `computeSnapGuidelines` in `canvasTools.ts` is not wired into floating topic drag.
5. **`[ISSUE-05]` Missing Hold-Space temporary hand pan**: Panning the whole viewport requires right-drag, middle-drag, Alt+left-drag, or toggling the HUD Hand button; holding Space immediately collapses the selected node instead of activating temporary Hand Pan while preserving short-tap Space collapse.

## Approved Gate 1 Decisions
- **1A**: Keep dragging the Central Topic = move main mindmap tree (`rootOffset`), eliminate all post-drop tear / deadzone jump / zoom stepping / blur stickiness, AND add **Hold Space + Left-Drag = temporary Hand Pan** (short tap Space < 350ms without pan still toggles collapse/boundary edit).
- **2A**: Enable lightweight **magnetic snap guidelines** (`computeSnapGuidelines`) when dragging **floating topics** (hold `Alt` to temporarily disable snapping), while keeping main mindmap drag 1:1 free-floating with zero magnetic resistance.

## What Changes
- **L2 (`src/components/mindmap/canvasTools.ts`)**: Add pure `computeContinuousDragDelta` primitive (capped deadzone origin re-anchoring for zero-jump launch + sub-pixel live delta precision + finite clamping) and keep `computeSnapGuidelines` as SSOT for floating snap.
- **L4 (`src/components/mindmap/MindMapCanvas.tsx`)**:
  - Restrict `.mindmap-node-card` CSS transition to non-geometric visual properties (`transition-[color,background-color,border-color,box-shadow,opacity] duration-150`) so `left`/`top`/`width`/`height` commit at 0ms lockstep with SVG edges/boundaries/summaries.
  - Drive live main-tree drag, floating-tree drag, and canvas pan via `requestAnimationFrame` + direct GPU-composited `translate3d(...)` transforms on DOM refs (avoiding per-pixel parent/canvas React re-renders) with synchronized `useLayoutEffect` handoff on drop so 0 frames can flash back.
  - Wire `computeContinuousDragDelta` for zero-jump start, `cursor-grab` affordance on movable roots, `window.blur` / `visibilitychange` / `e.buttons === 0` sticky-drag guards, and live floating-topic snap guide lines (`Alt` disables snap).
  - Fix `groupedTreeLayers` `useMemo` dependencies (`foldedZoneHiddenFloatingIds`).
- **L4 (`src/components/MindMapView.tsx`)**: Add Hold-Space temporary Hand Pan state machine (`isSpacePanHeld`) with `window.blur` cleanup and short-tap Space collapse preservation; pass `onCanvasPanActivity` callback to suppress collapse when the user panned while holding Space.
- **Verification (`scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`)**: Add L2 unit tests for `computeContinuousDragDelta` and CDP Probe 16 verifying zero post-drop bounce/tear (0ms / 40ms / 180ms card-to-edge lockstep), smooth deadzone launch, blur/buttons=0 release safety, floating snap guides, and Hold-Space temporary pan vs short-tap Space collapse.

## Impact
- Affected specs: `mindmap-drag-physics-and-space-pan` (ADDED).
- Affected code: `src/components/mindmap/canvasTools.ts`, `src/components/mindmap/MindMapCanvas.tsx`, `src/components/MindMapView.tsx`, `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`.
- Backward compatibility: 100% compatible with existing document storage (`rootOffset`, `floatingTopics`), Undo/Redo, Hand button, Right/Middle/Alt-Left panning, and short-tap Space folding.
