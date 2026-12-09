# Spec: MindMap Hierarchical Numbering Clarity, Formats & Adjustable Spacing

## ADDED Requirements

### Requirement: Dual-Target Numbering Inspector & Leaf Ergonomics (`[ISSUE-01]`)
The MindMap style inspector SHALL retain parent-driven hierarchical numbering across arbitrary tree depths while offering an explicit target switch (`当前同级` vs `下级子主题`) whenever the selected single node has a parent, auto-defaulting to `当前同级` when the selected node has zero children.

#### Scenario: Leaf node defaults to sibling numbering without silent no-op
- **GIVEN** a leaf branch node with siblings and zero children is selected
- **WHEN** the user opens the Numbering section and selects a numbering pattern
- **THEN** the target defaults to `当前同级`, applying the numbering configuration to its parent so the selected leaf and its siblings immediately display numbers on the canvas.

#### Scenario: Central or parent branch numbers direct children or full subtree recursively
- **GIVEN** the central topic or a branch with children is selected
- **WHEN** the user chooses `下级子主题`, sets a pattern, and toggles `递归分级 (1.1)` on vs off
- **THEN** turning it on cascades hierarchical numbering across all descendant depths (`1.` -> `1.1` -> `1.1.1`), while turning it off restricts numbering to direct children only.

### Requirement: Cohesive Numbering-to-Title Alignment & Adjustable Gap (`[ISSUE-02]`)
Numbering badges SHALL remain visually bound immediately before the topic title across `left`, `center`, and `right` alignments (eliminating split-edge whitespace in centered cards), with an adjustable spacing control `gap` clamped to `[0, 16]` px (default `4px`) persisted on `MindMapNumberingConfig` and synchronized across layout width calculation, canvas rendering, `.xmind` round-trip, and High-Fidelity SVG export.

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
