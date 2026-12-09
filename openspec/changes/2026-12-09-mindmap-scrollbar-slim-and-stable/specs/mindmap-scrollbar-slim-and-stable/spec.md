# mindmap-scrollbar-slim-and-stable Specification

## ADDED Requirements

### Requirement: Slim Adaptive Canvas Scrollbar Chrome
The canvas horizontal and vertical scrollbars MUST render as slim, unobtrusive edge rails (`4px` visual thickness at rest with a transparent track, expanding smoothly to `6px` on hover or active drag) inside an easy-to-hit pointer target zone, with contrast adapted to both dark and light canvas surfaces.

#### Scenario: Slim resting appearance and hover/drag expansion
- **WHEN** the MindMap canvas displays a horizontal or vertical scrollbar at rest
- **THEN** the visible rail thickness MUST NOT exceed `4px`, the track background MUST remain visually unobtrusive (`transparent` at rest), and the scrollbar MUST remain cleanly below the sheet collector and bottom-right HUD without overlap
- **WHEN** the user hovers over or drags the scrollbar
- **THEN** the visible rail expands smoothly to `6px` with highlighted thumb feedback for comfortable control

### Requirement: Anti-Vanish Stable Scroll Kinematics During Pan and Drag
The canvas scrollbar projection MUST preserve stable roaming bounds around canvas content and MUST freeze the active axis scroll range for the entire duration of a pointer drag so the scrollbar never unmounts, flickers, shrinks, or loses pointer capture while sliding.

#### Scenario: Sliding from off-center back into centered zoomed-out map never vanishes
- **GIVEN** a MindMap whose raw content fits within the viewport at the current zoom level and whose viewport starts panned off-center
- **WHEN** the user drags the horizontal or vertical scrollbar thumb back toward the center of the map
- **THEN** the scrollbar MUST remain mounted with constant thumb length and exact 1:1 cursor-to-thumb tracking throughout the drag and MUST remain stably available after release without popping in and out

### Requirement: Compact Collapsible Multi-Sheet Collector
The bottom-left multi-sheet switcher MUST occupy a fixed compact capsule width regardless of how many sheets exist and MUST manage all sheets inside an upward-opening vertical collector popover.

#### Scenario: Adding multiple sheets never expands capsule width rightward
- **GIVEN** a MindMap document with 1 initial sheet
- **WHEN** the user adds 2 or more additional sheets (via `+` or creating a sheet from a branch)
- **THEN** the bottom-left sheet capsule MUST NOT grow horizontally past its compact width ceiling (`<= 260px`) and MUST display the active sheet title alongside its `index/total` counter
- **WHEN** the user opens the sheet collector popover
- **THEN** all sheets MUST be listed vertically with click-to-switch (auto-closing the popover), inline rename, duplicate, and delete (when `sheets.length > 1`) controls
