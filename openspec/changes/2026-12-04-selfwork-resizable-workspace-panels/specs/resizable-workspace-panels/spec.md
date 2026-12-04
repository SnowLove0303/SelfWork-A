## ADDED Requirements

### Requirement: Conservation-of-Width Resizable Panels and Split Panes
The workbench SHALL provide a reusable width-conserving resize primitive (`useResizablePanel`, `useResizableSplitRatio`, and `PanelResizeHandle`) that lets users drag-resize the global workspace sidebar, all module sub-navigation sidebars (Launcher categories, MindMap partitions, Docs tree), MindMap docked outline, Launcher telemetry drawer, and the Tasks/Memos split divider while strictly keeping total horizontal width equal to `100%` of the parent container (`0px` horizontal overflow) and preserving minimum usable main-stage width across window resizes.

#### Scenario: Dragging workspace or sub-navigation divider conserves total width
- **WHEN** a user drags the edge handle of the workspace sidebar or any module sub-navigation bar left or right
- **THEN** the dragged panel updates smoothly in real time within `[minWidth, dynamicMaxWidth]`, the adjacent main workspace flexes 1:1 to absorb the exact width delta so total container width stays strictly `100%`, and the adjusted width persists in local storage.

#### Scenario: Window shrink or sibling drawer open enforces dynamic clamp
- **WHEN** the desktop window is resized narrower or a sibling drawer (such as Launcher Telemetry or MindMap Style panel) opens
- **THEN** `ResizeObserver` dynamically clamps active panel widths so total width never exceeds the container width and the center workspace retains its minimum safe width without horizontal overflow.

#### Scenario: Double-click resets default width and collapsed panels lock resize
- **WHEN** a user double-clicks any panel resize handle, or toggles a sidebar into its collapsed icon rail state
- **THEN** double-clicking restores the panel's default width immediately, and collapsed sidebars disable the resize handle cleanly until expanded again.
