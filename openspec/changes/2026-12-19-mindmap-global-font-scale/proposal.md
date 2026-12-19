# Change: MindMap Canvas Global Font Scale

- **Status**: Gate 1 and Gate 2 approved by user; implemented and browser-verified (2026-12-19, `localhost:1420`, three rounds; see `closure.md`).
- **Gate 1 record**: `openspec/changes/2026-12-19-mindmap-global-font-scale/rtm-gate1.md`.
- **Scope**: [ISSUE-FS-01] only — a canvas-level font scale factor for node titles. No node data is rewritten.

## Why

Per-node font size exists (`node.style.fontSize`, styled in the format panel with the `XMIND_FONT_SIZE_PRESETS` table), but there is no whole-map adjustment: enlarging every title means editing each node. A display-scale factor gives one-hand whole-map control while preserving every node's stored size.

## What Changes

- New optional document/sheet field `globalFontScale?: number` (mirrors `globalFontFamily` / `expandAllNotes` placement in `MindMapDocument` and `MindMapSheet` in `src/types/mindmap.ts`). Absent means 1 (no change); stored with the document, per-map, not inherited across maps.
- Effective title font size = stored `fontSize` (or depth default 16/14/12) × scale, applied at the engine's single resolution point so layout measurement (`getNodeDimensions`), card rendering, inline editor and numbering derivation all agree. Scale clamped to a policy range (default 0.7–1.6; final bounds fixed in design via the existing policy-table pattern, e.g. alongside `DEFAULT_NODE_WIDTH_POLICY`).
- Canvas entry: one global control next to the canvas zoom controls (stepper −/＋ with percentage readout, or a small preset popover reusing `XMIND_FONT_SIZE_PRESETS`-style stepping) — final form in design, honoring the text-economy rule. Outliner is untouched: it keeps editing stored titles; the scale is a canvas display property (consistent with `expandAllNotes` being canvas-side).

## Deliberately Deferred

- No batch write of `fontSize` (option A explicitly rejected by the user ruling).
- Boundary/callout/relationship label sizes are out of scope.
- Import/export codecs unchanged: the scale is an app-side document property; exported files simply do not carry it (same as `expandAllNotes`).
