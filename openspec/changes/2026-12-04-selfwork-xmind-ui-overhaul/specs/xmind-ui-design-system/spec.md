# Xmind-Inspired Comfortable Desktop UI Design System Specification

## ADDED Requirements

### Requirement: L1 Xmind VanaKit Design Token Layer
SelfWork MUST define a unified L1 CSS custom property design token layer in `src/styles/globals.css` and expose semantic tokens in `tailwind.config.js`, grounded in REA-measured Xmind VanaKit (`vana.css`) neutral graphite elevation values.

#### Scenario: Neutral Graphite Surface Elevation Ladder
- **WHEN** the application renders in default dark desktop mode without a custom wallpaper
- **THEN** window chrome uses `--surface-chrome` (`#121416`), primary navigation and secondary rails use `--surface-sidebar` (`#191c1f`), main work surfaces use `--surface-base` (`#1f2326`), cards/inputs/controls use `--surface-elevated` (`#262a2e` / `#2b2f33`), and popovers/menus/modals use `--surface-popover` (`rgba(39, 43, 47, 0.94)` with `blur(12px)` and realistic multi-layer `--shadow-l3` / `--shadow-l4`)
- **AND** zero animated ambient glow blobs (`animate-fluid-a` / `animate-fluid-b`) are rendered behind the workspace.

#### Scenario: Typography and Restrained Accent Discipline
- **WHEN** Chinese or English UI chrome (titlebar, navigation labels, section headers, buttons, card titles, memo text) is rendered
- **THEN** UI chrome uses the clean geometric sans-serif stack (`--font-ui`) with four-tier eye-comfortable dark contrast (`#e4e7eb`, `rgba(255,255,255,0.72)`, `rgba(255,255,255,0.50)`, `rgba(255,255,255,0.32)`)
- **AND** `font-mono` is strictly restricted to code blocks, keyboard shortcut badges, file paths/URLs, and log timestamps, while counters use `tabular-nums`
- **AND** interactive chrome uses neutral mist overlays (`rgba(235,244,252,0.07)` hover / `0.12` active) and calm focus/accent blue (`#328fe5`), eliminating cheap neon cyan glow shadows (`shadow-[0_0_*]`).

### Requirement: Seamless Edge-to-Edge Desktop Workbench Shell
The top-level application shell (`App.tsx`, `Titlebar.tsx`, `Sidebar.tsx`, `SlotContainer.tsx`) MUST present a flush, edge-to-edge desktop workspace matching native productivity craftsmanship.

#### Scenario: Flush Shell Framing and Defined Active Navigation
- **WHEN** the user views any of the four modules (`launcher`, `tasks`, `mindmap`, `docs`)
- **THEN** `Titlebar` renders a quiet 36px graphite bar (`#121416`) separated by a 1px subtle hairline (`rgba(228,231,235,0.08)`) with clean module breadcrumb and native-proportioned window controls
- **AND** `Sidebar` renders a flush `#191c1f` navigation rail with a properly styled active state (no missing `tactile-btn-active`, no glowing vertical gradient neon bar, no icon scale jitter)
- **AND** `SlotContainer` occupies the full stage cleanly without outer `p-3.5` gutter or boxed neon glass chrome while continuing to honor user-configured custom wallpapers when present.

### Requirement: Calm, High-Craft Launcher and Tasks Workspaces
`LauncherDashboard`, `ProcessManifestModal`, `TelemetryPanel`, `TasksPanel`, and `MemoBoard` MUST adopt the unified L1 graphite surface, quiet hairline border, crisp radius, and typography tokens.

#### Scenario: Launcher Toolbar and Card Polish
- **WHEN** the user operates the Launcher dashboard
- **THEN** toolbar buttons use uniform `h-7` / `6px` radius neutral secondary styling with restrained accent emphasis only for active toggles or primary actions
- **AND** launcher item cards use solid calm elevated surfaces without neon cyan borders/glows, icon bounce scaling, or redundant `"点击快速启动"` hover crutch text.

#### Scenario: Tasks and Memo Board Comfort
- **WHEN** the user manages tasks and memos in `TasksView`
- **THEN** filter tabs follow Xmind's neutral capsule control aesthetic, priority indicators use crisp un-glowed semantic dots, and memo cards render calm low-saturation tinted paper surfaces with legible sans-serif prose instead of monospace text.

### Requirement: Xmind-Grade MindMap Workspace Experience
`MindMapPartitionView`, `MindMapView`, `MindMapFloatingToolbar`, `MindMapCanvas`, and MindMap inspector/popover surfaces MUST deliver refined spatial calmness and functional ergonomics inspired by Xmind Desktop.

#### Scenario: Real Dynamic SVG Mini-Map Previews on Partition Cards
- **WHEN** the user browses MindMap documents in `MindMapPartitionView`
- **THEN** each document card renders a dynamic lightweight SVG preview derived from the document's actual `root` and branch hierarchy rather than a static placeholder graphic.

#### Scenario: Crisp Canvas Selection, Fold Count Badge, Outline Drawer, and Bottom Zoom HUD
- **WHEN** the user edits a mind map on `MindMapCanvas`
- **THEN** selected nodes display a crisp `#328fe5` outline without `scale-[1.02]` text-blur jitter or neon glow shadows
- **AND** collapsed nodes display their hidden descendant count badge on the collapse control
- **AND** the bottom-right HUD provides Xmind-style topic count, zoom step controls (`-` / percentage reset / `+`), Fit-to-Canvas action, and Zen chrome toggle, alongside a toggleable left outline navigation popover
- **AND** all floating toolbars, context menus, popovers, and the 268px right Format/Marker panel inherit the unified graphite L1 surface tokens with zero regression to existing Format/Marker capabilities.

### Requirement: Unified Docs and Database Surface Alignment
`DocsView`, `BlockEditor`, `TableDatabaseView`, `SidePeekDrawer`, `DocTrashDrawer`, and `DocGlobalSearchModal` MUST replace all ad-hoc dark-blue hex backgrounds with the unified L1 surface and border tokens and remove development watermark text.

#### Scenario: Consistent Surface Continuity Across Docs Sub-Views
- **WHEN** switching between Docs pages, Table database views, Side Peek drawer, Trash drawer, and Global Search modal
- **THEN** all containers share the exact same graphite surface elevation hierarchy (`#191c1f` / `#1f2326` / `#262a2e`) and 1px hairline borders with zero dark-blue color jumps and zero developer engine watermark footers.
