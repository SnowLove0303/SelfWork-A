# Design

## Three-way split

| Layer | Content |
|---|---|
| Engine primitives | `layout.ts`: thread `fontScale` through the existing dimension context (same path as `expandAllNotes` / `widthPolicy`) into `getNodeDimensions`; card side resolves effective size via the existing resolved-style path. Pure multiplication + clamp — Class D primitive. |
| Pluggable schema | `globalFontScale?: number` on `MindMapDocument` / `MindMapSheet` (type only, default = absent ≡ 1). Scale bounds live in a policy constant next to `DEFAULT_NODE_WIDTH_POLICY` (single source; L1-style policy table). |
| Fixtures | `scripts/test-mindmap-engines.mjs`: scale 1 = current sizes (regression), scale 1.5 grows measured width/height, clamp at bounds, absent/NaN → 1. |

## Class A–D

- Class D (missing universal primitive): the engine has no whole-map title scale; adding the factor at the font-size resolution point is the minimal generic change. Zero business literals: the multiplier and clamp bounds are policy values, applied uniformly to every node regardless of depth/template.
- Node-level `fontSize` handling, depth defaults (16/14/12) and numbering derivation are reused, not replaced.

## Universality proof

1. **Context stripping**: Remove any sample map; the rule still holds — effective size must be derivable from (stored size, map scale) at one point for layout and rendering to agree.
2. **Non-externalizable**: The multiplication must live at the engine resolution point because both layout measurement and card rendering consume it; the UI only writes the field. Policy bounds cannot live in the component (SSOT).
3. **Invariant**: scale ≡ 1 (or absent) is exactly today's behavior; stored data never changes when scale changes.
4. **Orthogonal scenarios**: (a) no stored sizes — depth defaults scale; (b) mixed stored sizes (12/18/24) — ratios preserved; (c) scale at bound — clamped, no runaway growth; (d) outline/pitch views — unaffected.

## Examples

- Map with root 16, branch 14, leaf 12 (defaults); set scale 125% → effective 20/17.5/15 in canvas and layout; stored values still 16/14/12; zoom untouched.
- Node with stored 24 at scale 0.8 → effective 19.2; the per-node panel still shows 24.
- Anti-example: scale 3.0 request → clamped to policy max; layout must not explode.

## Construction risks flagged for Step 3

- `MindMapCanvas.tsx` is a ~3950-line monolith: only prop threading (`fontScale` beside `expandAllNotes` at the two injection sites), no new logic blocks.
- Card editor (`liveTextOverrides` path) must use the same effective size, or editing a scaled node will jump size — verify in browser acceptance.
- Two injection sites observed (`MindMapView.tsx` ~4863 canvas + ~5201 second surface): both must receive the scale or one surface will disagree.
- Toolbar geometry gate: any new top-bar control triggers the responsive toolbar contract + `verify:geometry` before release (project constitution Layer 2.3).
- UI skill pre-gate: project constitution Layer 3.3 requires the `ui-ux-design-engineering` skill before UI changes; load it at Step 3.
