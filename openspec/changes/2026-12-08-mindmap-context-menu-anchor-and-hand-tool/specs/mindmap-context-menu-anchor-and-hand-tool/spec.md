# Context Menu Smart Anchoring & Canvas Hand Tool Specification

## ADDED Requirements

### Requirement: Viewport-Clamped Right-of-Object Popover Positioning (L2)
The L2 geometry engine (`canvasTools.ts`) MUST provide `computePopoverPosition` that places object-anchored popovers to the right of `anchorRect` (`anchorRect.right + gap`), flips cleanly to the left (`anchorRect.left - gap - menuWidth`) when right viewport space is insufficient, clamps vertically within `[margin, viewportHeight - effHeight - margin]`, and returns `maxHeight = viewportHeight - 2 * margin` so no menu item is ever clipped outside the viewport.

#### Scenario: Centered object anchors right; right-edge object flips left; tall menu stays inside viewport
- **WHEN** `computePopoverPosition` is called for a centered node rect with a 224x560 menu in a 1366x860 viewport
- **THEN** it MUST return `placement === 'right'`, `left === anchorRect.right + 8`, and `top + 560 <= 850`.
- **WHEN** `anchorRect.right` is 1240 in a 1366px viewport (insufficient right space)
- **THEN** it MUST flip to `placement === 'left'` with `left === anchorRect.left - 8 - 224`.

### Requirement: Transform-Immune Context Menu Portal
`MindMapContextMenu` MUST render into `document.body` via React Portal and measure its actual rendered bounding box via `useLayoutEffect` so ancestor CSS transforms (such as stage fade animations) NEVER introduce coordinate drift and bottom items (such as Delete) are NEVER clipped off screen.

#### Scenario: Right-clicking a topic node places menu right beside the node completely inside viewport
- **WHEN** a user right-clicks a topic node in the canvas
- **THEN** the rendered context menu MUST appear within `6..16px` of the node's right edge (or left edge if near right boundary) and satisfy `menuRect.top >= 8` and `menuRect.bottom <= window.innerHeight - 8`.

### Requirement: Explicit Canvas Hand / Pan Tool Mode
The MindMap bottom-right HUD MUST provide a toggleable Hand tool button (`[data-testid="mindmap-hand-tool-btn"]`). While active, the canvas cursor MUST display `grab` (`grabbing` during drag), left-dragging anywhere on the canvas (including over topic cards) MUST pan the viewport without dragging/selecting nodes or starting marquee selection, and pressing `Escape` or re-clicking the button MUST return to normal pointer mode.

#### Scenario: Hand tool left-drag pans viewport over a node without mutating node structure
- **WHEN** a user enables the Hand tool and left-drags horizontally by `+120px` starting over the central topic card
- **THEN** the central topic card's rendered screen `x` MUST shift by approximately `+120px` via viewport pan, no drag/reparent or marquee selection MUST trigger, and pressing `Escape` MUST deactivate Hand mode.
