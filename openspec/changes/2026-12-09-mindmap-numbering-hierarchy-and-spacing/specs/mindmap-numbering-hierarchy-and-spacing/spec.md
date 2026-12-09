# Spec: MindMap Hierarchical Numbering Clarity, Formats & Adjustable Spacing

## ADDED Requirements

### Requirement: Dual-Target Numbering Inspector & Intuitive Non-Root Default (`[ISSUE-01]`)
The MindMap style inspector SHALL retain parent-driven hierarchical numbering across arbitrary tree depths while offering an explicit target switch (`当前同级` vs `下级子主题`) across BOTH single-selection and multi-selection whenever at least one selected node has a parent, auto-defaulting ALL non-root selections (single non-root node or multi-selection where every selected node has a parent) to `当前同级`, and defaulting root selections (`parentId == null`, Central Topic / Floating Topic root, or mixed selections containing a root) to `下级子主题`.

#### Scenario: Single or multi-selected non-root branches/leaves default to sibling numbering immediately
- **GIVEN** a single non-root node OR multiple non-root sibling/cross-branch nodes (e.g., `分支主题 1`, `分支主题 2`, `分支主题 3`) are selected
- **WHEN** the user opens the Numbering section and selects a numbering pattern
- **THEN** the target defaults to `当前同级`, applying the numbering configuration to their deduplicated parent node(s) so the selected node(s) themselves immediately display numbers on the canvas (and cascade recursively to descendants when `递归分级 (1.1)` is enabled).

#### Scenario: Central root or explicit child-scope override numbers children or subtree
- **GIVEN** the central topic (or floating root) is selected, OR a single/multi-selection user explicitly switches to `下级子主题`
- **WHEN** the user sets a pattern and toggles `递归分级 (1.1)` on vs off
- **THEN** turning it on cascades hierarchical numbering across all descendant depths (`1.` -> `1.1` -> `1.1.1`), while turning it off restricts numbering to direct children only; switching a branch's `下级子主题` to a different numeral system cleanly resets the prefix chain without mixed-script hybrids.

### Requirement: Cohesive Numbering-to-Title Alignment, Proportional Font Scaling & Adjustable Gap (`[ISSUE-02]`)
Numbering badges SHALL remain visually bound immediately before the topic title across `left`, `center`, and `right` alignments (eliminating split-edge whitespace in centered cards), scale proportionally with the topic's effective title font size via SSOT `resolveNumberingFontSize` (including optical boost for enclosed circled glyphs `①..㊿`), and provide an adjustable spacing control `gap` clamped to `[0, 16]` px (default `4px`) persisted on `MindMapNumberingConfig` and synchronized across layout width calculation, canvas rendering, `.xmind` round-trip, and High-Fidelity SVG export.

#### Scenario: Centered wide node binds numbering tightly to title at configured gap
- **GIVEN** a numbered node with `textAlign: 'center'` and card width wider than its title (e.g. `fixedWidth: 220`)
- **WHEN** `gap` is left at default (`4px`) or adjusted via the inspector spacing control (`0..16px`)
- **THEN** the horizontal distance between the numbering badge right edge and the title left edge equals the configured `gap` (within `<= 2px` subpixel tolerance), never drifting to the card's far left wall, and both layout bounds and SVG export (`<tspan dx="...">`) reflect the configured `gap`.

### Requirement: Extended Numbering Format Catalog (`[ISSUE-03]`)
The L1 numbering format catalog and L2 formatter SHALL support 7 active formats (`arabic`, `upper-alpha`, `lower-alpha`, `roman`, `chinese`, `paren-arabic`, `circled`) plus `none`, with deterministic positive and overflow handling.

#### Scenario: Chinese, parenthesized, and circled numerals format deterministically
- **GIVEN** a parent node with children numbered using `chinese`, `paren-arabic`, or `circled`
- **WHEN** `computeNodeNumberingEntryMap` evaluates child indices `1..55`
- **THEN** `chinese` produces `一、`, `二、`, ..., `十、`, `十一、`, `二十一、`; `paren-arabic` produces `(1)`, `(2)` (and `(1.1)` when tiered); and `circled` produces `①`..`㊿` with clean `(51)` fallback beyond 50.
