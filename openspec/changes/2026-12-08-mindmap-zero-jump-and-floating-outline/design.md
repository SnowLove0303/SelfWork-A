# Design: Zero-Jump Inline Editing & Peer-Level Floating Topic Outline

## 1. Tri-Ledger & Axiom 85 Universality Proof

| Layer | File | Role & Class |
|---|---|---|
| **L2 Pure Engine** | `src/components/mindmap/outlinerOps.ts` | `buildDocumentOutlineGroups` + floating-aware `applyOutlinerAddNext` (Class D — pure tree/geometry grouping primitive, IoC rect resolver, zero DOM/DB imports) |
| **L4 Presentation** | `MindMapCanvas.tsx`, `MindMapOutlinerView.tsx`, `MindMapView.tsx` | Zero-jump CSS Grid mirror sizer + shared outline rendering across docked sidebar & full outliner |
| **L2 Gates** | `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs` | Deterministic unit + real-browser sub-pixel & navigation verification |

### Axiom 85 4-Part Proof for `buildDocumentOutlineGroups` (L2)
1. **Context Stripping**: Operates purely on generic `{ root, floatingTopics, zones, searchQuery, resolveNodeRect }` inputs with zero UI or domain literals.
2. **Cannot Be Externalized**: Both docked left「大纲导航」and full-screen「大纲」view require identical tree flattening, Zone containment classification, peer `depth=0` assignment, and search pruning — duplicating this in two React components violates SSOT (Axiom 97).
3. **Universal Invariant**: Every root tree (main or floating) starts at `depth === 0`; every descendant has `depth === parent.depth + 1`; every floating topic appears in at most one group (its innermost/topmost enclosing Zone if enclosed, else `'floating'`).
4. **$\ge 2$ Orthogonal Scenarios**: (1) Docked left navigation sidebar for quick pan/jump; (2) Full-screen bidirectional Outliner editor with search, inline rename, indent/outdent, and deletion.

## 2. Exact Zero-Jump Textbox Geometry (`[ISSUE-01]`)
- **Root Cause**: `leading-tight` produced fractional `line-height` (`18.75px`, `16.25px`, `15px`), while `<textarea>` used `Math.max(18, el.scrollHeight)` — clamping 12px/13px nodes to `18px` pushed top-aligned glyphs upward by `0.88–1.50px`.
- **Fix**:
  - Compute exact integer `lineHeightPx = Math.round(resolved.fontSize * 1.3)` (`20px` for 15px, `17px` for 13px, `16px` for 12px).
  - Apply `lineHeight: `${lineHeightPx}px`` identically to static `<span>` AND the editing CSS Grid mirror cell (`col-start-1 row-start-1` invisible sizer `<span>` + `<textarea className="vk-inline-editor col-start-1 row-start-1 w-full h-full ...">`).
  - Remove `Math.max(18, el.scrollHeight)` JS height-patching completely: CSS Grid drives exact `1 * lineHeightPx`, `2 * lineHeightPx`, ... on frame 0 with zero upward jump and zero flicker!

## 3. Concrete Examples (Axiom 92)
- **Positive (Zero-Jump)**: Double-clicking `12px` sub-node「子分支 1.1」: static `<span>` height is `16px` at `y = 245.5`; editing `<textarea>` height is `16px` at `y = 245.5` (`delta = 0.00px`).
- **Positive (Zone-Grouped Peer Outline)**: Canvas has Central「项目规划」+ Zone「灵感区」enclosing Floating「自由想法」(child「拆解1」) + unzoned Floating「临时备忘」→ Outline displays:
  - `● 项目规划` (`depth 0`)
    - `● 目标与范围` (`depth 1`)
  - `── ◻ 灵感区 ──`
  - `◆ 自由想法` (`depth 0`, peer to 项目规划!)
    - `● 拆解1` (`depth 1`)
  - `── ◇ 自由主题 ──`
  - `◆ 临时备忘` (`depth 0`, peer to 项目规划!)
- **Boundary / Counter-Example**: Sheet with 0 floating topics → zero Zone/Floating divider sections rendered; outline stays clean with only the main tree.
