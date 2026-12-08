# Proposal: Xmind-Grade MindMap Style, Canvas & Theme Suite (REA Parity Modules A–D)

## Why
User requested verbatim:
> 「样式、画布与主题的编辑管理工具其实还可以继续REA Xmind 来丰富？比如线条和边框粗细之类的」

And approved Gate 1 Decision:
> 「一步到位，其余的按你推荐的来」 (Modules **A + B + C + D** full scope, plus **2A**: dark themes primary + 3 eye-friendly light/paper themes).

Direct read-only REA inspection of local **Xmind Desktop `26.05.01106`** (`app.asar` SHA-256 `c5cffdfe5eac443d02324c854e26e87a60da0a43a3bd5cbbd0ea51dc7a99997a`, `2475.js`, `dialog-theme-editor.js`, `1857.js`, `static/shapes/*`) revealed concrete capability gaps compared with SelfWork's current MindMap style, canvas, and theme tools:
1. **Line & border granularity (Module A)**: Topic borders lack `0px` (borderless) and `4–6px` thick widths; Canvas lacks a global branch line-width + tapered selector; callouts/zones lack full width control; line patterns only offer 3 variants instead of Xmind's 5 (`solid`, `dashed`, `dotted`, `dash-dot`, `dash-dot-dot`); branch lines lack `rounded-elbow`, dash pattern, and endpoint arrows; relationships lack independent start/end arrow shapes and orthogonal angled path.
2. **Topic typography & image styling (Module B)**: Topics cannot lock a fixed wrap width (`80–600px`) or reset to auto; text lacks case transformation (`none`/`uppercase`/`lowercase`/`capitalize`); node images lack border pattern/width/color, shadow, and opacity controls; subtopic numbering lacks one-click "Apply to Siblings".
3. **Canvas global layout & rainbow palettes (Module C)**: Rainbow branch is a single fixed palette without selectable multi-color schemes or per-branch local rainbow; canvas lacks Level-Justified Alignment, separate CJK font pairing, and auto-coloring toggles for floating topics & relationships.
4. **Decoupled Skeleton × Color Theme & Theme Editor (Module D)**: Built-in themes only alter 3 canvas fields without role-level shape/line/border/typography rules or light/paper surface themes; custom themes only allow create/delete without rename, duplicate, or visual role-by-role editing.

## What Changes
- **Module A (`REQ-STYLE-01`, `REQ-STYLE-02`)**: Full `0–6px` border/line width matrix, 5 dash patterns across all 7 canvas object types, global canvas branch line width + tapered fusion menu, branch `rounded-elbow`/line-pattern/end-arrow, and relationship independent 6-shape start/end arrows + `angled` path.
- **Module B (`REQ-STYLE-03`)**: Topic fixed width (`80–600px` + reset), text case transform, node image border/shadow/opacity styling, and one-click "Apply numbering to siblings".
- **Module C (`REQ-CANVAS-01`)**: 6 curated rainbow branch palettes + per-branch local colorful branches, Level-Justified Alignment (`justifyAlignment`), dual Global + CJK font stacks, and floating/relationship auto-color toggles.
- **Module D (`REQ-THEME-01`)**: Orthogonal **Skeleton (5 presets) × Color Theme (6 dark + 3 eye-friendly light/paper)** architecture, custom theme lifecycle management (create, apply, rename, duplicate, edit, delete), and a live-preview role-based **Theme Editor Modal**.

## Impact
- Affected specs: `mindmap-xmind-style-canvas-theme-suite` (ADDED).
- Affected layers:
  - **L1 Schema/Catalog**: `src/types/mindmap.ts`, `src/components/mindmap/themeCatalog.ts` (new), `src/components/mindmap/catalogs.ts`.
  - **L2 Pure Engines**: `src/components/mindmap/styleEngine.ts`, `src/components/mindmap/layout.ts`, `src/components/mindmap/structureLayout.ts`, `src/components/mindmap/xmindCodec.ts`.
  - **L4 Presentation/UI**: `src/components/mindmap/nodeShapeSvg.tsx`, `src/components/mindmap/MindMapCanvas.tsx`, `src/components/mindmap/MindMapThemeEditorModal.tsx` (new), `src/components/mindmap/MindMapStylePanel.tsx`, `src/components/MindMapView.tsx`.
  - **Verification**: `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`.
- Backward compatibility: 100% optional schema extensions; legacy documents without new fields render identically with zero migration breakage.
