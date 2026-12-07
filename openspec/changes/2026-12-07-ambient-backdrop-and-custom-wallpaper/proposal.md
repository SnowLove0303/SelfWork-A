# Change: Restrained Ambient Motion Presets & Custom Wallpaper Appearance Studio

## Why
After refining iconography, offline variable typography, glass primary CTAs, and responsive toolbar breathing space, the workbench stage background still feels overly plain and flat (static solid `#1c2127`). Moreover, although low-level `AppearanceSettings` persistence already existed in `src/services/db.ts` and `src/App.tsx`, its UI entry point had been removed and opaque `.vk-stage-ambient` / `bg-canvas-default` backgrounds on child views blocked backdrop layers from showing through cleanly.

## What Changes
- **Dual-Track Appearance System (`REQ-01` · Direction A)**:
  1. **Built-in Restrained Ambient Presets (with GPU-Composited Motion)**:
     - Add 4 cohesive dark obsidian presets declared as L1 catalog data (`celestial-mist`「天枢星雾」default, `star-grid`「星轨微格」, `arctic-aurora`「暗曜极光」, `obsidian-still`「静谧石墨」) rendered by a single reusable `<AmbientBackdrop />` component.
     - Support 3 motion intensities (`off` / `subtle` / `vivid`), automatic GPU pause when the window is hidden (`visibilitychange`), and native `@media (prefers-reduced-motion: reduce)` respect.
  2. **Custom Wallpaper Studio (Local Upload + Image URL)**:
     - Restore a sleek, non-blocking floating Appearance Studio panel (`AppearanceDrawer.tsx`) launched from a quiet footer button in `Sidebar.tsx` (strictly outside `<nav>` to preserve module navigation invariants), enabling live real-time preview without obscuring the workspace.
     - Support local image file selection / drag-and-drop with client-side canvas downscaling & WebP/JPEG compression (`<= 1920px` longest edge, `< 300 KB`) so wallpapers hydrate instantaneously from `localStorage` and persist reliably in SQLite without hitting storage quotas.
     - Provide real-time controls for darkness veil (`25%–85%`, enforcing WCAG readability floor), backdrop blur (`0–24px`), scope (`仅主工作区` vs `全窗口穿透` frosted glass sidebars), and one-click reset.
- **L1/L2 Surface Transparency Architecture**:
  - Extract pure L2 appearance normalization and CSS custom-property resolver (`src/utils/appearanceEngine.ts`) with deterministic unit tests (`scripts/test-appearance-engine.mjs`).
  - Route stage and sidebar background transparency through L1 CSS tokens (`--stage-surface-bg`, `--sidebar-surface-bg`) so the single `<AmbientBackdrop />` flows cleanly behind all 4 modules while preserving crisp card elevation and contrast.

## Impact
- **Affected Specs**: `ambient-backdrop-studio` (new capability spec).
- **Affected Code** (authorized only after Gate 2 approval):
  - L1 Types & Tokens: `src/types/settings.ts`, `src/styles/globals.css`
  - L2 Engine + Tests: `src/utils/appearanceEngine.ts`, `scripts/test-appearance-engine.mjs`
  - L3 Persistence Normalization: `src/services/db.ts`
  - L4 Views & Backdrop Studio: `src/components/ui/AmbientBackdrop.tsx`, `src/components/AppearanceDrawer.tsx`, `src/components/Sidebar.tsx`, `src/components/SlotContainer.tsx`, `src/App.tsx`, plus transparent stage surface adoption in `LauncherDashboard.tsx`, `TasksPanel.tsx`, `MindMapPartitionView.tsx`, `DocsView.tsx`
  - L4 CLI Gate Wiring (follow-up `REQ-02`): `package.json` (`test:unit` uniting all L2 pure unit suites — toolbar density, launcher grouping, appearance engine — invoked automatically by `pnpm check`)
- **Data Safety**: 100% backward-compatible with existing `appearance` JSON in SQLite / `localStorage`; zero Rust/SQLite schema changes; `tauri.conf.json` identifier untouched.
