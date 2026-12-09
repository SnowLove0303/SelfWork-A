# Proposal: MindMap Hierarchical Numbering Clarity, Expanded Formats & Adjustable Spacing

## Problem Statement (1:1 RTM)
User request verbatim:
> 「子主题编号，是只能给 最末级子级编号吗，另外，编号跟文本之间的间隔是不是过大了，做个可调节？」

Confirmed Gate 1 decisions (`A1`, `A2`, `A3` all approved):
- **`[ISSUE-01]` Numbering Scope & Ergonomics**: Preserve arbitrary parent-driven recursive numbering (Central Topic numbers whole tree, any branch numbers its subtree), add a direct **"当前同级 / 下级子主题"** target switcher in the Numbering inspector — defaulting ALL non-root nodes (`parentId != null`, whether branch or leaf) to `当前同级` so selecting any branch/leaf and picking a format immediately numbers the selected node and its siblings (with recursive descendants when `递归分级 (1.1)` is enabled), while Central Topic / Floating Roots default to `下级子主题` and non-root branches retain the `下级子主题` tab for local child-subtree overrides.
- **`[ISSUE-02]` Excessive Center-Align Gap & Adjustable Spacing**: Fix the flex layout bug where `flex-1` + `text-align: center` pinned the numbering badge to the far left edge while centering the title across the remaining box (producing 20–80px chasms on wide/centered nodes). Group numbering and title inside a cohesive baseline-aligned flex container with an adjustable `gap` (`0–16px`, default `4px`), reflected 1:1 in node width measurement, live canvas rendering, Outliner view, `.xmind` round-trip, and High-Fidelity SVG export.
- **`[ISSUE-03]` Expanded Common Numbering Formats**: Add 3 widely used CJK/academic formats alongside the existing 4 (`chinese`: `一、二、三`, `paren-arabic`: `(1) (2)`, `circled`: `① ② ③`), bringing total formats to 7 active + `none`.

## Axiom 85 4-Part Universality Proof (For L2 Changes)
1. **Context Stripping**: Every L2 addition (`formatNumberIndex` numeral formatting, `clampNumberingGap`, `computeNodeNumberingEntryMap`, `getNodeDimensions` dynamic numbering width, `applyBatchNodeNumbering` `gap` field, SVG `<tspan dx>` emission) depends solely on numeric indices, string lengths, and pixel spacing invariants — zero hardcoded node IDs, templates, or specific titles.
2. **Non-Externalizability**: Hierarchical numbering propagation across recursive trees, exact layout width budgeting for variable spacing, and SVG `<tspan>` gap encoding are core engine geometry/serialization primitives that cannot be solved purely via L1 config files.
3. **Universal Invariants**:
   - For any node tree and finite `gap` in `[0, 16]`, layout card width grows monotonically with `gap` and never truncates the title.
   - `computeNodeNumberingMap` remains a lossless projection of `computeNodeNumberingEntryMap` (100% backward compatible).
   - `applyBatchNodeNumbering` preserves referential identity on no-op / idempotent calls (zero phantom undo).
4. **>= 2 Orthogonal Scenarios**: Holds identically across (a) Central Root recursive whole-map numbering with `chinese` / `arabic` / `circled` formats under `center` / `left` / `right` alignments & `fixedWidth` wrapping, and (b) Leaf-node sibling numbering + multi-selection batch `gap` mutation + `.xmind`/High-Fidelity SVG round-trip.
