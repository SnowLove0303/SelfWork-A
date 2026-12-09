# global-settings Specification

## ADDED Requirements

### Requirement: Sidebar Settings Entry Replacing Appearance Trigger
The application sidebar SHALL display a single global Settings trigger (`设置`) in the bottom footer slot previously occupied by `外观背景`, accessible from every workbench module in both expanded and collapsed sidebar states.

#### Scenario: Open Settings from any workbench module
- **WHEN** the user clicks the bottom-left sidebar Settings button (`data-testid="sidebar-settings-btn"`) or presses `Ctrl+,` from Launcher, Tasks, MindMap, or Docs
- **THEN** an independent centered Settings modal (`data-testid="global-settings-modal"`) SHALL open above the active workspace without resetting or unmounting the active module view.

#### Scenario: Collapsed sidebar accessibility
- **WHEN** the sidebar is collapsed to icon-only width
- **THEN** the Settings button SHALL remain visible, centered, and provide a descriptive tooltip without text overflow.

### Requirement: Independent Settings Modal with Internal Navigation Rail
The Settings modal SHALL render as a self-contained dialog (`role="dialog" aria-modal="true"`) containing an independent left navigation rail driven by a declarative L1 section catalog and an independent scrollable right content panel.

#### Scenario: Switch sections inside the Settings modal
- **WHEN** the user clicks any navigation item (`外观背景`, `MCP 接入`, `常规与数据`) inside the Settings modal's left navigation rail
- **THEN** the right content panel SHALL switch to the corresponding section while preserving modal focus and zero horizontal overflow across 960px–1600px viewports.

#### Scenario: Capture-phase Escape dismissal
- **WHEN** the Settings modal is open and the user presses `Escape`
- **THEN** only the Settings modal SHALL close, and the underlying module (such as MindMap selection or edit context) SHALL NOT receive the `Escape` key event.

### Requirement: Migrated Appearance Studio Inside Settings
All existing Appearance Backdrop controls (ambient presets, motion intensity, local upload / drag-and-drop / URL wallpaper, overlay darkness, Gaussian blur, stage vs window scope, and reset to defaults) SHALL reside inside the Settings modal's `外观背景` section with live preview and identical persistence.

#### Scenario: Live backdrop update from Settings
- **WHEN** the user selects a different ambient preset, toggles scope, or adjusts blur/darkness inside Settings → `外观背景`
- **THEN** the workspace backdrop SHALL update immediately and persist via existing appearance storage without data loss.

### Requirement: Unified Agent MCP & Capability Graph Section Inside Settings
The Agent MCP & Capability Graph management console SHALL reside inside the Settings modal's `MCP 接入` section and serve as the single source of truth across the entire application.

#### Scenario: Manage MCP and trigger Capability Graph from Settings
- **WHEN** the user opens Settings → `MCP 接入` (directly from Sidebar or via the MindMap canvas shortcut)
- **THEN** the user SHALL see live Local HTTP API status, toggle read-only protection, view and copy stdio/HTTP MCP client configurations, inspect recent Agent audit logs, and trigger interactive Capability Graph MindMap generation even when invoked from non-MindMap modules.

### Requirement: General Information and Data Directory Section
The Settings modal SHALL include a lightweight `常规与数据` section displaying application version, kernel status, SQLite/API runtime file paths, and a one-click action to open the data folder in the OS file explorer.

#### Scenario: Inspect data paths in General section
- **WHEN** the user selects `常规与数据` in the Settings navigation rail
- **THEN** the section SHALL render current version, runtime mode, database/runtime paths, and an explorer reveal action in desktop mode (degrading gracefully in web preview).
