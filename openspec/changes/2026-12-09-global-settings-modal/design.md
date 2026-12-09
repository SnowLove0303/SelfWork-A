# Design: Global Settings Modal with Independent Navigation Rail

## 1. L0–L4 Layering & Tri-Split (Engine / Schema / Fixture)
- **L0 (Protocol/Constants)**: Keyboard shortcut `Escape` / `Ctrl+,` standard key codes and custom window event channel names (`selfwork:open-settings`, `selfwork:generate-capability-graph`).
- **L1 (Pluggable Schema — `src/components/settings/settingsCatalog.ts`)**:
  - Declarative `SETTINGS_NAV_SECTIONS` array defining section `id` (`appearance` | `mcp` | `general`), `label`, `shortDesc`, and `iconKey`.
  - Pure L1 helper `resolveSettingsSectionId(requested, catalog)` (defaults cleanly to the first registered section if an unknown/stale tab ID is requested).
  - Swapping or adding a new section entry in `SETTINGS_NAV_SECTIONS` requires zero structural edits to the modal navigation shell.
- **L2 (Pure Engine Primitives)**: Reuses existing pure L2 engines without mutation (`appearanceEngine.ts`, `capabilityGraphEngine.ts`). Zero business literals or heuristics added to L2.
- **L3 (Boundary/IPC)**: Reuses existing `src/services/db.ts` (`loadAppearanceSettings`, `saveAppearanceSettings`, `getLocalApiStatus`, `setLocalApiReadOnly`, `listAgentAuditLogs`) and Tauri `reveal_in_explorer`.
- **L4 (Presentation Components)**:
  - `src/components/settings/SettingsModal.tsx`: Independent centered modal dialog (`role="dialog" aria-modal="true"`, `data-testid="global-settings-modal"`) with left navigation rail (`data-testid="settings-modal-nav"`) and right scrollable content stage.
  - `src/components/settings/AppearanceSettingsSection.tsx`: Full Appearance Studio controls embedded inside the Settings viewport (presets 2×2, motion intensity, drag/drop & URL wallpaper, darkness/blur sliders, stage/window scope, reset).
  - `src/components/settings/McpSettingsSection.tsx`: Unified Agent MCP & Capability Graph section (Live Local HTTP API status, Read-Only toggle, stdio & `--http` client config tabs + one-click copy, Capability Graph overview + generate map CTA, recent Agent audit log list).
  - `src/components/settings/GeneralSettingsSection.tsx`: Read-only kernel/version status, `selfwork.db` & `api-runtime.json` paths, and "打开数据目录" button.
- **Sample Fixtures / Verification**: `scripts/test-settings-catalog.mjs` (blind schema-swap unit test on `resolveSettingsSectionId`) + updated Chromium CDP probes in `scripts/verify-mindmap.mjs` and `scripts/verify-toolbar-geometry.mjs`.

## 2. Class A–D Classification & Axiom 85 Universality Proof
- **Classification**: **Class D (L4 UI Architecture + L1 Declarative Catalog)**. Zero changes to L2 core engine algorithms (`appearanceEngine.ts`, `capabilityGraphEngine.ts`, `mindmapCommandExecutor.ts`).
- **Axiom 85 4-Part Universality Proof**:
  1. **Context-Stripped Validity**: An application-level Settings modal driven by a declarative section registry (`SETTINGS_NAV_SECTIONS`) and event-based deep linking (`selfwork:open-settings`) is a universal desktop-workbench shell pattern valid regardless of which specific sections exist.
  2. **Why Non-Externalizable**: Modal chrome, keyboard capture isolation (`Escape` in capture phase so underlying MindMap shortcuts never fire), and sidebar layout replacement must be rendered by the React application shell (`App.tsx` / `Sidebar.tsx`).
  3. **Universal Invariants**:
     - Single Source of Truth (SSOT): Appearance and MCP settings exist in exactly one UI implementation; deep links from any module focus the requested section inside the same modal.
     - Capture-Phase Modal Isolation: Pressing `Escape` while the Settings modal is open closes only the Settings modal and never leaks to canvas selection/edit handlers.
     - Zero Viewport Overflow: Across 960×680 through 1600×900 viewports, both the left navigation rail and right content viewport fit cleanly within `min(84vh, 620px)` with vertical scroll containment and zero horizontal clipping.
  4. **>= 2 Orthogonal Scenarios**:
     - Scenario A (Appearance live tuning from Launcher/Docs): Open Settings from Sidebar → `appearance` → select preset/wallpaper/scope → underlying stage updates immediately → `Esc` closes modal cleanly.
     - Scenario B (MCP management & cross-module graph generation from Tasks/Partition View): Open Settings from Sidebar → `mcp` → toggle read-only / copy stdio or HTTP snippet / click "一键生成能力图谱导图" → automatically switches to `mindmap` module and opens the generated interactive graph map.
     - Scenario C (Deep-link from MindMap canvas HUD): Click `mindmap-agent-mcp-btn` inside MindMap canvas → opens the same `SettingsModal` pre-selected on `mcp` tab.

## 3. Concrete Examples (Input → Determination → Output)
- **Positive Example**: User is on `launcher` module → clicks `[data-testid="sidebar-settings-btn"]` → `SettingsModal` opens on `appearance` tab → clicks `[data-testid="settings-nav-mcp"]` → right panel renders Live Local API status + stdio/HTTP config tabs + audit logs → clicks copy → clipboard receives valid JSON and button shows `已复制`.
- **Cross-Scenario Example**: User is on `tasks` module → opens Settings → `mcp` → clicks `[data-testid="mindmap-generate-graph-map-btn"]` → modal closes, `App` switches `activeModule` to `'mindmap'` and sets pending generation flag → `MindMapView` mounts/receives trigger, generates the 12-domain interactive Capability Graph document, and focuses its root node.
- **Boundary / Negative Example**:
  - Calling `resolveSettingsSectionId('nonexistent-tab', customCatalog)` safely falls back to `customCatalog[0].id` instead of rendering a blank pane.
  - Opening Settings on a `960×680` window keeps modal height <= `84vh`, nav width compact, and zero horizontal overflow (`scrollWidth <= clientWidth`).
  - Pressing `Escape` inside Settings while a MindMap node is selected closes only the Settings modal and preserves the underlying MindMap selection.

## 4. Compatibility & Cleanup Decisions
- **Retire duplicate floating chrome**: Remove `AppearanceDrawer` rendering from `App.tsx` and standalone `MindMapAgentMcpModal` rendering from `MindMapView.tsx` so there is strictly one SSOT implementation per setting area (keep clean file deletion or thin re-export check so zero dead code remains).
- **Keyboard Guard Sync**: `MindMapView.tsx` respects open Settings modal (via `isGlobalSettingsOpen` or capture-phase event handling in `SettingsModal`) so shortcuts like `Ctrl+Shift+M` or `Escape` do not conflict when Settings is open.
- **MCP Config Path Ergonomics**: `McpSettingsSection` displays both `stdio` and `--http` snippets with clear copy buttons and note on runtime `api-runtime.json`.
