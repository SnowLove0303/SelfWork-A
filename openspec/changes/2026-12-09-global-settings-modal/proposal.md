# Change: Global Settings Modal (Unified Appearance, MCP & General Navigation)

## Why
Currently, Appearance settings occupy a dedicated bottom-left sidebar trigger (`外观背景`) opening a narrow corner drawer (`AppearanceDrawer`), while the Agent MCP & Capability Graph console (`MindMapAgentMcpModal`) is hidden behind a small icon-only button in the bottom-right HUD of the MindMap canvas (invisible from Partition View and other workbench modules). Users need a single, discoverable global **Settings** entry in the sidebar that opens an independent modal dialog with its own internal left navigation rail unifying Appearance, Agent MCP, and General/Data Directory settings.

## What Changes
- Replace the sidebar bottom `外观背景` button with a global `设置` button (`data-testid="sidebar-settings-btn"`, shortcut `Ctrl+,`) displaying a subtle status indicator when the Local HTTP API is online.
- Introduce a declarative L1 Settings Section Registry (`src/components/settings/settingsCatalog.ts`) and an independent L4 `SettingsModal` (`src/components/settings/SettingsModal.tsx`) featuring a two-column layout (independent left navigation rail + independent scrollable right content viewport) with capture-phase `Escape` handling and responsive 960px–1600px support.
- Migrate all existing Appearance Backdrop controls into `AppearanceSettingsSection` (`src/components/settings/AppearanceSettingsSection.tsx`) inside the Settings modal with 100% behavioral parity and live preview on the underlying stage/window.
- Migrate the Agent MCP & Capability Graph console into `McpSettingsSection` (`src/components/settings/McpSettingsSection.tsx`) inside the Settings modal, adding stdio + Streamable HTTP config tabs and cross-module capability graph generation trigger.
- Add a lightweight `GeneralSettingsSection` (`src/components/settings/GeneralSettingsSection.tsx`) showing app version, kernel status, SQLite/runtime paths, and one-click "打开数据目录" (`reveal_in_explorer`).
- Unify the MindMap canvas HUD `mindmap-agent-mcp-btn` shortcut to open the global Settings modal directly at the `mcp` section (SSOT, zero duplicate modal UI), while keeping capability-graph generation working from any workbench module.

## Impact
- Affected specs: `global-settings` (new capability spec)
- Affected frontend components: `Sidebar.tsx`, `App.tsx`, `MindMapView.tsx`, new `src/components/settings/*` cohesive module folder, retiring duplicate corner `AppearanceDrawer.tsx` & standalone `MindMapAgentMcpModal.tsx` modal chrome.
- Backend impact: **Zero** Rust/SQLite changes (reuses existing `local_api_get_status`, `local_api_set_read_only`, `db_list_agent_audit_logs`, `workbench_ping`, `reveal_in_explorer`).
