# Design: Context Menu Smart Anchoring & Canvas Hand Tool

## 1. Tri-Ledger & Axiom 85 Universality Proof

| Layer | File | Role & Class |
|---|---|---|
| **L2 Pure Geometry** | `src/components/mindmap/canvasTools.ts` | `computePopoverPosition` (Class D — pure bounding-box placement solver, zero DOM/React imports) |
| **L4 Presentation** | `MindMapContextMenu.tsx`, `MindMapCanvas.tsx`, `MindMapView.tsx` | Portal rendering (`document.body`), live `useLayoutEffect` measurement, `anchorRect` propagation, and `isHandMode` capture-phase panning |
| **L2 Gates** | `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs` | Unit tests + real-browser CDP coordinate & drag verification + screenshots |

### Axiom 85 4-Part Proof for `computePopoverPosition` (L2)
1. **Context Stripping**: Pure arithmetic over `(pointX, pointY, anchorRect?, menuWidth, menuHeight, viewportWidth, viewportHeight, gap, margin)`.
2. **Cannot Be Externalized**: Viewport flip/clamp geometry must be deterministic, side-effect-free, and unit-testable across edge cases without browser layout timing assumptions.
3. **Universal Invariant**: For any positive viewport and menu sizes (`viewportWidth >= menuWidth + 2*margin`), the returned `{ left, top, maxHeight }` strictly guarantees `left >= margin`, `left + menuWidth <= viewportWidth - margin`, `top >= margin`, and `top + Math.min(menuHeight, maxHeight) <= viewportHeight - margin`.
4. **$\ge 2$ Orthogonal Scenarios**: (1) Object-anchored context menus (node, callout, boundary, zone); (2) Pointer-anchored menus (blank canvas, relationship line) and future floating inspector popovers.

## 2. Atomic Issue Resolution Plan

- **`[ISSUE-01]` Eliminate ~180px Right/Down Drift**: Render `MindMapContextMenu` (all 6 target kinds) and `MindMapCanvas` drag preview chip via `createPortal(..., document.body)`, completely escaping `SlotContainer`'s `.animate-view-fade` (`transform: translateY(0)`) fixed-containing-block trap.
- **`[ISSUE-02]` Eliminate Bottom Clipping**: Attach `menuRef` and measure `rect.width` / `rect.height` in `useLayoutEffect([target])`, computing exact clamped `{ left, top, maxHeight }` via `computePopoverPosition` with `overflow-y-auto` safety.
- **`[ISSUE-03]` Right-of-Object Smart Anchoring**:
  - *Positive*: Right-click centered node「子分支 1.1」(`right = 760`) → menu appears at `left = 768` (`8px` right of node), top aligned cleanly and clamped above viewport bottom.
  - *Counter-Example (Right Edge)*: Right-click node near right style panel (`right = 1040`, panel starts at `1098` or window edge `1366`) → flips to `left = anchorRect.left - 8 - menuWidth` when right space is insufficient.
  - *Counter-Example (Blank Canvas)*: Right-click blank canvas → opens right at `(clientX + 4, clientY + 4)` clamped inside viewport.
- **`[REQ-04]` Hand / Pan Tool (`isHandMode`)**:
  - Canvas root div uses `onMouseDownCapture`: if `isHandMode && e.button === 0` and target is not an `<input>`/`<textarea>`, call `e.preventDefault(); e.stopPropagation();` and start `panDragRef` immediately (`active: true`, `setIsPanning(true)`).
  - Double-click on canvas and node cards is guarded against `isHandMode`.
  - Bottom-right HUD renders `<Hand />` toggle (`data-testid="mindmap-hand-tool-btn"`), active in blue accent; `Escape` turns off `isHandMode` cleanly.
