# Zero-Jump Inline Editing & Peer-Level Floating Topic Outline Specification

## ADDED Requirements

### Requirement: Sub-Pixel Zero-Jump Inline Editing Alignment
Entering or exiting inline edit mode on any MindMap topic node (central, main branch, sub-topic, floating topic, or summary topic) MUST preserve exact vertical text alignment with zero upward jump caused by minimum-height clamping or mismatched line-box metrics.

#### Scenario: Double-clicking Central, Main, and Sub nodes produces sub-pixel (< 0.6px) vertical delta
- **WHEN** a user double-clicks or presses `F2` on a 15px central topic, 13px main branch, or 12px sub-topic
- **THEN** the inline `<textarea>` top edge and box height MUST match the pre-edit static `<span>` top edge and height within `0.6px`, with zero inner focus box and seamless live auto-growth on typing or `Shift+Enter`.

### Requirement: Peer-Level Floating Topic & Zone Outline Grouping Engine (L2)
The L2 outliner engine (`outlinerOps.ts`) MUST build unified outline groups (`buildDocumentOutlineGroups`) where the central topic tree and every floating topic tree start at top-level `depth = 0` (peers). Floating topics enclosed within a Zone MUST be grouped under that Zone's section header (`kind = 'zone'`), while unzoned floating topics MUST appear under a standalone `'floating'` group (`自由主题`). Empty groups MUST be omitted.

#### Scenario: Floating topics enclosed in a Zone and standalone floating topics are grouped as depth-0 peers
- **WHEN** a sheet contains a central tree, a Zone titled `"灵感区"` enclosing floating topic `"草稿A"` (with child `"细节A1"`), and an unzoned floating topic `"草稿B"`
- **THEN** `buildDocumentOutlineGroups` MUST emit: (1) `'main'` group with central root at `depth = 0`, (2) `'zone'` group `"灵感区"` with `"草稿A"` at `depth = 0` and `"细节A1"` at `depth = 1`, and (3) `'floating'` group `"自由主题"` with `"草稿B"` at `depth = 0`.

### Requirement: Dual-Surface Floating Topic Outline Navigation (Scheme A)
Both the docked left「大纲导航」sidebar and the full-screen「大纲」view MUST render peer-level (`depth = 0`) floating topics and their sub-branches using the unified outline groups. Clicking any floating topic or descendant in「大纲导航」MUST select it and pan the canvas viewport to center it (unfolding an enclosing folded Zone if necessary). Editing a floating topic title or adding a child in「大纲」view MUST synchronize bidirectionally with the canvas.

#### Scenario: Clicking a floating topic in left Outline Navigation focuses it on canvas and Outliner edits sync live
- **WHEN** a user creates a floating topic (and optional sub-topic), opens「大纲导航」, and clicks the floating topic entry
- **THEN** the node MUST render at `depth = 0` (peer to central topic), become selected, and pan cleanly into view; switching to「大纲」view MUST display the floating topic at `depth = 0` and inline title edits MUST immediately update the canvas node.
