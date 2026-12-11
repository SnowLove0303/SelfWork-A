# ui-foundation Specification

## Purpose
Defines SelfWork's semantic CSS design tokens, accessible Radix UI primitives (`Dialog`, `Select`, `Popover`, `Button`), dual Dark/Light workbench theming (`dark` | `light` | `system`), and zero-slop Computer-ready interactive contract across shared workspace views.

## Requirements

### Requirement: Accessible Headless UI Primitives (`src/components/ui/`)
The workbench SHALL provide reusable accessible UI primitives (`Dialog`, `Select`, `Popover`, `Button`) backed by `@radix-ui/react-dialog`, `@radix-ui/react-select`, and `@radix-ui/react-popover` and styled strictly with semantic surface/border/foreground CSS variables.

#### Scenario: Empty-value option handling in Select primitive
- **WHEN** a caller renders the shared `Select` component with an option whose value is `""` (such as unassigned launcher slot binding or default subgroup)
- **THEN** the `Select` primitive SHALL map the empty string to an internal sentinel token across the Radix boundary so selection, display, and `onValueChange("")` callbacks work without runtime errors.

#### Scenario: Dialog Escape isolation and focus containment
- **WHEN** any modal built on the shared `Dialog` primitive is open and the user presses `Escape` or clicks the backdrop overlay
- **THEN** Radix `Dialog` SHALL dismiss the modal cleanly, restore focus without leaking events to background modules, and render with valid `role="dialog"` and `aria-modal="true"`.

### Requirement: Native `<select>` & Non-Semantic Clickable Element Elimination
Every native `<select>` control across Launcher, Tasks, Docs, and MindMap outer modals SHALL be replaced by the themed `Select` primitive, and interactive non-mindmap controls SHALL expose semantic `<button>` elements or valid ARIA roles with keyboard handlers.

#### Scenario: Theme-consistent Select dropdown across dark and light modes
- **WHEN** the user opens a category, list, partition, or target canvas selector inside Launcher, Tasks, DocsBatchImporter, or MindMapQuickEntryModal in either dark or light mode
- **THEN** a themed Radix `Select` popup matching the active workbench surface tokens SHALL render without native OS white popup artifacts.

#### Scenario: Static Computer-readiness UI guard compliance on global scope
- **WHEN** `check-ui-slop.mjs` inspects shared workbench components (`Sidebar`, `Titlebar`, `Header`, `settings/`, `ui/`, `launcher/`, `LauncherDashboard`, `tasks/`, `TasksView`, `DocsView`, `docs/`)
- **THEN** zero `UI_COMPUTER_NON_SEMANTIC_INTERACTIVE_BLOCKED` violations SHALL remain in those domains.

### Requirement: Semantic Design Token Consolidation & Zero Non-Mindmap Drift
Shared workbench chrome, panels, buttons, badges, and inputs SHALL consume semantic Tailwind utilities and CSS custom properties (`--color-canvas-*`, `--color-fg-*`, `--color-border-*`, `--color-brand-*`, `--vk-*`) instead of hardcoded `#hex` or arbitrary `px` classes.

#### Scenario: Semantic header contract compatibility
- **WHEN** workbench module headers use the semantic `h-header` utility alongside `.vk-header-bar` and `.vk-stage-gutter-x` / `.vk-split-gutter-x`
- **THEN** `scripts/check-responsive-toolbar-contract.mjs`, `scripts/check-tailwind-opacity.mjs`, and `scripts/verify-toolbar-geometry.mjs` SHALL all pass with zero overflow across 960px–1600px viewports.

### Requirement: Dual Workbench Theme (`dark` / `light` / `system`) with Dark Default
The appearance engine and global CSS token system SHALL support `'dark' | 'light' | 'system'` workbench themes, defaulting to `'dark'`, persisted in `AppearanceSettings`, and exposed inside `设置 → 外观背景`.

#### Scenario: Legacy appearance settings migration defaults to dark
- **WHEN** existing persisted appearance settings without a `themeMode` field are loaded through `normalizeAppearanceSettings`
- **THEN** `themeMode` SHALL normalize cleanly to `'dark'` while preserving all backdrop, wallpaper, blur, and opacity fields.

#### Scenario: Live light/system theme switching across shell and backdrop
- **WHEN** the user selects `浅色` or `跟随系统` inside `设置 → 外观背景`
- **THEN** `document.documentElement` SHALL immediately update `data-theme` (`light` or `dark`) and color classes, updating Titlebar, Sidebar, Settings, Launcher, Tasks, Docs, and `AmbientBackdrop` surface variables cleanly with `consoleErrors === 0`.
