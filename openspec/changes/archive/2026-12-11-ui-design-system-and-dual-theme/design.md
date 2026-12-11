# Design: Global UI Design System Foundation & Dual-Theme Workbench

## 1. L0–L4 Layering & Tri-Split (`Engine / Schema / Fixture`)
- **L0 (Protocol/Constants)**:
  - Sentinel constant `SELECT_EMPTY_SENTINEL = '__sw_empty__'` for Radix `Select.Item` empty-value compatibility (`src/components/ui/Select.tsx` boundary).
  - Standard W3C/ARIA dialog/listbox keyboard & role contracts (`role="dialog"`, `aria-modal="true"`, `prefers-color-scheme: dark`).
- **L1 (Pluggable Schema & Tokens)**:
  - `tailwind.config.js`: Semantic spacing (`header: '49px'`), radii (`control`, `panel`, `modal`, `pill`, `badge`), typography (`ui-2xs` .. `ui-md`), and semantic surface/intent colors (`intent-success`, `intent-warning`, `intent-danger`, `surface-medallion-*`) replacing arbitrary `[...px]` / `[#...]` classes.
  - `src/styles/globals.css`: Dual-mode CSS variable tables under `:root` (`dark` default) and `:root[data-theme="light"]`, parameterizing `--color-canvas-*`, `--color-fg-*`, `--color-border-*`, `--shadow-l1..l4`, and all `.vk-*` component surface variables (`--vk-modal-bg`, `--vk-popover-bg`, `--vk-tile-bg`, `--vk-input-bg`, `--vk-btn-bg`, `--vk-track-bg`, `--vk-scroll-thumb`, etc.).
  - `src/types/settings.ts`: `WorkbenchThemeMode = 'dark' | 'light' | 'system'`, `THEME_MODE_OPTIONS` declarative catalog, `themeMode: 'dark'` on `DEFAULT_APPEARANCE_SETTINGS`, and optional `lightPreviewStyle` on `AMBIENT_PRESETS`.
  - `scripts/toolbar-layout-contract.json`: Use semantic `"headerHeightMarker": "vk-header-bar"` so semantic `h-header` headers pass without arbitrary `h-[49px]` drift.
- **L2 (Pure Engine Primitives — `src/utils/appearanceEngine.ts`)**:
  - `normalizeAppearanceSettings(raw)`: Normalizes `themeMode` against valid set `{ 'dark', 'light', 'system' }` -> fallback `'dark'`.
  - `resolveEffectiveTheme(themeMode, systemPrefersDark)`: Pure deterministic function returning `'dark' | 'light'`.
  - `resolveBackdropSurfaceVars(settings, effectiveTheme = 'dark')`: Pure deterministic CSS custom property mapper adapting `--sidebar-surface-bg` for light vs dark `window` scope without touching DOM.
- **L3 (Boundary/Persistence)**:
  - Reuses existing `src/services/db.ts` (`loadAppearanceSettings` / `saveAppearanceSettings`) with zero schema breaking changes (`themeMode` serializes cleanly in existing settings JSON blob).
- **L4 (Presentation Components)**:
  - New `src/utils/cn.ts` (`clsx` + `tailwind-merge`).
  - New `src/components/ui/`: `Dialog.tsx`, `Select.tsx`, `Popover.tsx`, `Button.tsx` (Radix-backed, `.vk-*` surface styled, Computer/ARIA compliant).
  - Updated shell & modules: `App.tsx`, `Titlebar.tsx`, `Sidebar.tsx`, `Header.tsx`, `AmbientBackdrop.tsx`, `SettingsModal.tsx`, `AppearanceSettingsSection.tsx`, `GeneralSettingsSection.tsx`, `McpSettingsSection.tsx`, `LauncherDashboard.tsx` & `launcher/*`, `TasksView.tsx` & `tasks/*`, `DocsView.tsx` & `docs/*`, plus MindMap outer dialogs/select (`MindMapQuickEntryModal.tsx`, `MindMapDeleteDocConfirmModal.tsx`, `MindMapSnapshotModal.tsx`, `MindMapIOModal.tsx`, `MindMapKeyAssistModal.tsx`, `MindMapTemplateModal.tsx`, `MindMapPopovers.tsx`, `MindMapImageLightbox.tsx`, `MindMapThemeEditorModal.tsx`).
- **Sample Fixtures / Verification**:
  - `scripts/test-appearance-engine.mjs`: Extended with `themeMode` normalization, `'system'` resolution under both `systemPrefersDark=true/false`, and light-mode `resolveBackdropSurfaceVars` assertions.
  - `scripts/test-ui-primitives.mjs`: Unit tests for L0 empty-value sentinel bijective mapping and `cn` token merge behavior.
  - Live CDP / `browser` subagent verification across Dark & Light themes at `1440×900` and `1280×800`, plus `pnpm check`, `pnpm run verify:geometry`, `pnpm run verify:memo`, `pnpm run verify:mindmap`, and scoped `check-ui-slop`.

## 2. Class A–D Classification & Axiom 85 Universality Proof
- **Classification**:
  - L1 Token/Config/Theme Catalog (`globals.css`, `tailwind.config.js`, `settings.ts`, `toolbar-layout-contract.json`): **Class B** (policy/palette/catalog cleanly externalized).
  - L2 Pure Theme Resolver (`appearanceEngine.ts`): **Class D** (universal theme state normalization & token resolver).
  - L4 UI Primitives & Semantic Refactor (`src/components/ui/*`, module views): **Class D** (missing accessible dialog/select/popover primitives & semantic markup).
- **Axiom 85 4-Part Proof (L2 `appearanceEngine.ts` + UI Primitives)**:
  1. **Context-Stripped Validity**: `resolveEffectiveTheme(mode, systemPrefersDark)` and the Radix `Dialog`/`Select` wrappers contain zero references to SelfWork module names, colors, or domain literals; they govern any two-tone desktop shell and any string option domain (including empty default keys).
  2. **Why Non-Externalizable**: `themeMode` normalization must live inside L2 `appearanceEngine.ts` alongside existing readability bounds (`opacity`/`blur`/`overlayDarkness`), and runtime `Select` empty-string translation must sit at the Radix component adapter boundary because Radix `Select.Item` structurally rejects `value=""`.
  3. **Universal Invariants**:
     - Round-trip empty-key bijection in `Select`: `decode(encode('')) === ''` and `encode(nonEmpty) === nonEmpty`.
     - Deterministic theme resolution: `resolveEffectiveTheme('dark', x) === 'dark'`, `resolveEffectiveTheme('light', x) === 'light'`, `resolveEffectiveTheme('system', b) === (b ? 'dark' : 'light')`.
     - Dual-theme contrast preservation: switching `data-theme` updates every `--color-*` and `--vk-*` CSS variable in lockstep.
  4. **>= 2 Orthogonal Scenarios**:
     - Scenario A (Desktop Launcher): Selecting category/subgroup (including empty `""` default subgroup) in Launcher modal works identically in Dark and Light themes without white OS dropdown flash.
     - Scenario B (Tasks & Docs): Selecting Task list (`TaskItemRow`) or Docs partition (`DocBatchImporter`) in Light/Dark/System modes triggers live updates, preserves keyboard `ArrowUp/Down/Enter/Escape`, and maintains `verify:geometry` zero overflow.

## 3. Concrete Examples (Input → Determination → Output)
- **Positive Example**: Legacy user DB has `{ scope: 'stage', type: 'preset', presetId: 'celestial-mist' }` without `themeMode` → `normalizeAppearanceSettings` returns `themeMode: 'dark'` → UI stays identical to v1.0.0; user opens Settings → 外观背景 → clicks `浅色` → `<html data-theme="light">` applies → Titlebar, Sidebar, SettingsModal, Launcher, Tasks, Docs recolor cleanly to Paper-Porcelain light palette.
- **Heterogeneous / Cross-Module Example**: User opens Launcher → `编辑启动项` → opens `所属子分组` Radix `Select` (whose "未分组" option has `value=""`) → `Select` internally encodes `""` as `SELECT_EMPTY_SENTINEL` -> selecting "未分组" emits `onValueChange("")` -> state stores `""` cleanly without Radix runtime error.
- **Boundary / Negative Example**: Corrupt persisted setting `{ themeMode: 'neon-pink' }` → `normalizeAppearanceSettings` rejects unknown literal and heals to `'dark'`; pressing `Escape` inside an open `Dialog` modal closes only the top dialog without mutating underlying module selection.

## 4. Issue-to-Atomic-Block Mapping
- **[ISSUE-01]**: Tasks `1.1–1.3`, `3.1–3.6` (Tailwind & CSS semantic tokens + replace hardcoded `#hex` / arbitrary `px` in global & module components).
- **[ISSUE-02]**: Tasks `2.1`, `3.1–3.6` (Semantic `<button>` / ARIA role + keyboard handlers replacing `<div onClick>` / `<span onClick>`).
- **[ISSUE-03]**: Tasks `2.1–2.4`, `3.2–3.6` (Radix `Dialog` / `Select` / `Popover` / `Button` primitives replacing `7` native `<select>` elements and `fixed inset-0` hand-rolled modal wrappers).
- **[ISSUE-04]**: Tasks `1.1–1.4`, `3.1` (`themeMode` in `settings.ts` & `appearanceEngine.ts`, Light CSS variables in `globals.css`, theme switch UI in `AppearanceSettingsSection.tsx`, `AmbientBackdrop.tsx` light mode adaptation).

## 5. Compatibility & Conflict Guard (`Axiom 87`)
- **Zero visual regression for default users**: `'dark'` remains default (`themeMode: 'dark'`), existing dark CSS tokens retain exact color values, and `MindMapCanvas` internal theme palettes (`themeCatalog.ts`, including dark/light paper mindmap canvases) remain untouched.
- **Existing L2 Contracts Preserved**: `toolbar-layout-contract.json` switches `headerHeightMarker` to existing `.vk-header-bar` class present on all measured headers and test fixtures so `check:layout` & `verify:geometry` continue exercising every viewport probe (`960px`..`1600px`).
