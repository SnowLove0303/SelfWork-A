## ADDED Requirements

### Requirement: Specular Top-Lit Surface Physics & Debossed Control Wells
The L1 design token layer (`src/styles/globals.css`, `tailwind.config.js`) SHALL upgrade flat neutral surfaces into physically lit desktop materials using subtle cool-slate tinted graphite steps, top-lit vertical micro-gradients, 1px specular top-rim highlights, directional multi-layer elevation shadows, and recessed inset shadows for inputs and segmented tracks without introducing zero-offset neon glows or `check-ui-slop` violations.

#### Scenario: Interactive tile and button tactile light response
- **WHEN** a user views, hovers, or presses any `.vk-tile`, `.vk-btn`, or `.vk-btn-primary` control across the workbench
- **THEN** the control renders a top-lit micro-gradient face with a crisp 1px top specular highlight and soft directional drop shadow, lifts subtly on hover with brightened top edge, and compresses cleanly on active press.

#### Scenario: Recessed input and segmented filter track contrast
- **WHEN** a user inspects search bars, quick-add inputs (`.vk-input`), or segmented filter rails (`.vk-track`)
- **THEN** each track or field exhibits an inner top contact shadow and subtle lower rim lip clearly separating recessed input surfaces from raised interactive surfaces.

### Requirement: Restrained Semantic Role Colorization (Operate Mode)
The global sidebar navigation, launcher item type medallions, workflow combo headers, memo cards, and mind map preview stages SHALL encode functional roles with low-saturation jewel-tone icon medallions and matched top-edge accents while preserving WCAG AA text contrast and avoiding one-sided accent bars inside rounded boxes.

#### Scenario: Four-module sidebar semantic identity
- **WHEN** a user navigates between 快速启动, 待办清单, 思维导图, and 文档表格 in the sidebar
- **THEN** each module displays its dedicated low-saturation semantic color medallion and a full-perimeter top-lit active pill without any one-sided vertical bar inside rounded boxes.

#### Scenario: Launcher item type differentiation and MindMap preview texture
- **WHEN** a user views the Launcher dashboard or MindMap partition overview
- **THEN** app, web, folder, script, and combo items display distinct semantic icon medallions, and MindMap preview stages render a subtle recessed dot-matrix backdrop behind live SVG thumbnails.
