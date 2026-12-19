# Design

## Three-way split

| Layer | Content |
|---|---|
| Engine primitives | `getNodeDimensions` wrapping/line-count measurement with injected bounds and note-height derivation (pure, no literals) |
| Pluggable schema | `MindMapDimensionContext` policy fields (max width, note expand allowance); no new node fields — reuse `style.fixedWidth` |
| Fixtures | `scripts/test-mindmap-engines.mjs` additions: long text wraps, fixed-width line count, clamp behavior, note height |

## Class A–D

- Class D: wrapping measurement and fixed-width semantics in the generic layout measurement are missing primitives. Admitted to L2 only as injected policy, with no node titles, depths-as-content, or domain literals.
- Class B policy (width ceiling, min width) stays in L1: the policy object is constructed at the canvas call site and injected through `MindMapDimensionContext`; layout never hardcodes `480`/`600`.
- Class C (drag event normalization) stays in L4 presentation (`MindMapNodeCard.tsx` handle / `MindMapCanvas.tsx` wiring), following the existing image-resize handle pattern.

## Universality proof

1. **Context stripping**: Remove the specific samples from the screenshot complaint; the rule still says any title longer than its content box must wrap and remain fully visible.
2. **Non-externalizable**: Line counting belongs in `getNodeDimensions` because sibling spacing, branch anchors, and subtree heights all consume the same measurement; doing it only in CSS would desync layout.
3. **Invariant**: Displayed node height must equal the height required by the wrapped title at the node's final content width — for natural width, edit drafts, and fixed width alike.
4. **Orthogonal scenarios**: (a) long unbroken title with no fixed width; (b) title with explicit `\n` separators; (c) fixed-width node dragged wider/narrower; (d) long note with `expandAllNotes`; (e) short title — unchanged single line.

## Examples

- Title of 120 CJK chars, depth 2, no fixed width: natural width capped by policy max (800), wraps to multiple lines, height grows accordingly; nothing truncated.
- Fixed width 200 with the same title: line count computed against the 200-derived inner width, height grows more; dragging the handle to 400 halves the wrapped lines on release.
- Short title + long note, `expandAllNotes` on: title stays one line, note slot shows full text and node height includes it.
- Anti-example: a title whose longest segment is a single 300-char token with no spaces — `break-words` still wraps it; measurement by estimated width must not collapse to one overflowing line.

## Construction risks flagged for Step 3

- `getNodeDimensions` lines 399–408 estimate wrapped lines from per-segment estimated width; when `fixedWidth` is set the width output is the fixed width, so line count must be recomputed against the fixed inner width consistently — unify both derivations in one place.
- `MindMapCanvas.tsx` is a ~3949-line monolith: keep the diff to prop wiring only; handle logic lives in `MindMapNodeCard.tsx` next to the image handle.
- Card root `onMouseDown` starts node drag for non-button targets; resize handles must `stopPropagation` (image handle precedent).
- `expandedNoteH` is currently a flat `34` when `expandAllNotes`; deriving it from note text length/width is part of [ISSUE-MM-05].
