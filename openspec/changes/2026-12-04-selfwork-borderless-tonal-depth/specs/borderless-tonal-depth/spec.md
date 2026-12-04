## ADDED Requirements

### Requirement: Borderless Tonal Depth Controls and Surface Hierarchy
The L1 styling primitives (`src/styles/globals.css`) SHALL replace heavy multi-sided wireframe borders on cards, secondary toolbar buttons, status chips, count badges, and add-placeholder tiles with low-opacity tonal borders (`<= 0.065` side alpha), subtle top specular cues, directional drop shadows, borderless ghost toolbar buttons (`.vk-btn-ghost`), and smooth recessed add-slot surfaces (`.vk-tile-add`) while preserving crisp `:focus-visible` and input `:focus` accessibility indicators.

#### Scenario: Toolbar and sidebar chrome decluttering
- **WHEN** a user views any workspace toolbar or navigation sidebar
- **THEN** secondary action buttons render borderless until hovered, count numbers display as clean tabular text without boxed borders, and only primary CTAs and active controls carry distinct elevation.

#### Scenario: Recessed add-slot replaces dashed wireframe boxes
- **WHEN** a user views the add-item slot in Launcher or the new-mindmap slot in MindMap partition view
- **THEN** the slot renders as a smooth borderless recessed tonal surface (`.vk-tile-add`) rather than a coarse CSS `border-dashed` rectangle.

### Requirement: Spatial 2x2 Borderless Workflow Combo Card and Refined Running Indicators
The Launcher workflow combo card (`src/components/LauncherDashboard.tsx`) SHALL eliminate nested bordered boxes and multi-badge clutter by rendering layout metadata as borderless subtitle text, combining running status and terminate-all into a single borderless interactive status pill, laying out bundled items in an aligned borderless 2-column grid with quiet inline status dots and per-item hover termination, and moving single-item running indicators from icon corners to a calm top-right card status ring.

#### Scenario: Workflow combo card running state clarity
- **WHEN** a workflow combo suite with 4 items has active running processes
- **THEN** the card displays one borderless status pill that morphs on hover to stop all processes, a clean 2x2 grid of borderless sub-item rows with quiet inline status dots (and hover `x` single-item stop), and a seamless borderless bottom launch button without stacked nested borders.
