# Tasks: Global UI Design System Foundation, Semantic Primitives & Dual-Theme Workbench

## 1. L0–L2 Foundation & Dual-Theme Design Tokens ([ISSUE-01], [ISSUE-04])
- [x] **1.1** Install `@radix-ui/react-dialog`, `@radix-ui/react-select`, `@radix-ui/react-popover`, and `tailwind-merge`; add `src/utils/cn.ts` helper.
- [x] **1.2** Extend `src/types/settings.ts` and `src/utils/appearanceEngine.ts` with `WorkbenchThemeMode` (`'dark' | 'light' | 'system'`, default `'dark'`), `normalizeAppearanceSettings` normalization, `resolveEffectiveTheme`, and theme-aware `resolveBackdropSurfaceVars`; update `scripts/test-appearance-engine.mjs`.
- [x] **1.3** Expand `tailwind.config.js` with semantic spacing (`header`), radii, typography scale, and semantic intent/surface colors; update `scripts/toolbar-layout-contract.json` (`headerHeightMarker: "vk-header-bar"`).
- [x] **1.4** Parameterize `.vk-*` surfaces in `src/styles/globals.css` and add `[data-theme="light"]` token overrides (plus theme-aware `::-webkit-scrollbar-thumb`, `::selection`, `.vk-memo-editor`), preserving dark mode identically as default.

## 2. Reusable Accessible UI Primitives (`src/components/ui/`) ([ISSUE-02], [ISSUE-03])
- [x] **2.1** Create `src/components/ui/Dialog.tsx`, `src/components/ui/Select.tsx` (with L0 empty-value sentinel handling), `src/components/ui/Popover.tsx`, and `src/components/ui/Button.tsx`; add unit test `scripts/test-ui-primitives.mjs`.

## 3. Global Shell, Settings & Module Migration ([ISSUE-01], [ISSUE-02], [ISSUE-03], [ISSUE-04])
- [x] **3.1** Update `src/App.tsx`, `Titlebar.tsx`, `Sidebar.tsx`, `Header.tsx`, and `ui/AmbientBackdrop.tsx` & `ui/PanelResizeHandle.tsx` for live `data-theme` switching, light-theme backdrop support, and zero arbitrary-token/non-semantic issues.
- [x] **3.2** Update `src/components/settings/` (`SettingsModal.tsx` migrated to Radix `Dialog`, `AppearanceSettingsSection.tsx` adding `深色 / 浅色 / 跟随系统` theme selector, `GeneralSettingsSection.tsx`, `McpSettingsSection.tsx`).
- [x] **3.3** Update `src/components/LauncherDashboard.tsx` & `src/components/launcher/*` (replace all 4 native `<select>` controls with `Select`, migrate modals to `Dialog`, replace hardcoded `#hex` type badges & arbitrary tokens, convert non-semantic `<div onClick>` to `<button>`).
- [x] **3.4** Update `src/components/TasksView.tsx` & `src/components/tasks/*` (replace `<select>` in `TaskItemRow.tsx`, clean arbitrary tokens & non-semantic `<div>` clicks across `TaskItemRow`, `TaskListsSidebar`, `TasksPanel`, `MemoBoard`, `MemoFloatingFormatToolbar`).
- [x] **3.5** Update `src/components/DocsView.tsx` & `src/components/docs/*` (replace `<select>` in `DocBatchImporter.tsx`, migrate modals/drawers to semantic `Dialog` / keyboard-accessible controls, eliminate arbitrary token drift and non-semantic interactive elements).
- [x] **3.6** Update `src/components/MindMapView.tsx` & MindMap outer shell modals (`MindMapQuickEntryModal.tsx` native `<select>` -> `Select`, modal shells/lightboxes/key-assist/popovers/templates/snapshots/delete-confirm/theme-editor overlays & non-semantic click handlers).

## 4. Static, Unit, Geometry, CDP & 5-Layer Computer Verification
- [x] **4.1** Run `pnpm check` (`tsc --noEmit`, unit tests including `test-appearance-engine.mjs` & `test-ui-primitives.mjs`, `check:graph`, `check:layout`, `check:opacity`) and scoped `check-ui-slop.mjs`.
- [x] **4.2** Build (`pnpm build`) and run CDP suites (`pnpm run verify:geometry`, `pnpm run verify:memo`, `pnpm run verify:mindmap`).
- [x] **4.3** Run `scripts/verify-dual-theme-and-primitives.mjs` against built `dist/` across `1440×900` & `1280×800` for Dark/Light themes (`consoleErrors === 0`, `networkFailures === 0`), visually inspect 7 PNG screenshots under `output/ui-acceptance/`, and run `openspec validate 2026-12-11-ui-design-system-and-dual-theme --strict`.
- [ ] **4.4** Run interactive `browser` subagent live verification (`chrome_devtools` MCP) and generate final `--acceptance-report` JSON once Chrome remote debugging (`chrome://inspect/#remote-debugging`) is enabled on the host.
