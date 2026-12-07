## 1. L1 Tokens, Types & L2 Pure Appearance Engine
- [x] 1.1 Extend `src/types/settings.ts` with backward-compatible `presetId`, `motion`, and `AMBIENT_PRESETS` L1 catalog, and add GPU-composited ambient motion keyframes + `--stage-surface-bg` / `--sidebar-surface-bg` tokens in `src/styles/globals.css`.
- [x] 1.2 Create pure L2 `src/utils/appearanceEngine.ts` (`normalizeAppearanceSettings`, `resolveBackdropSurfaceVars`, `isWallpaperActive`, `compressImageFileToDataUrl`) + deterministic unit tests `scripts/test-appearance-engine.mjs`, and apply L3 normalization in `src/services/db.ts`.

## 2. L4 Ambient Backdrop Renderer & Floating Appearance Studio
- [x] 2.1 Create `src/components/ui/AmbientBackdrop.tsx` supporting all 4 presets (`celestial-mist`, `star-grid` with zero-rerender pointer glow, `arctic-aurora`, `obsidian-still`), custom wallpaper + blur + darkness veil, automatic pause on `document.hidden`, and `prefers-reduced-motion`.
- [x] 2.2 Create compact, non-blocking floating `src/components/AppearanceDrawer.tsx` (strict Radical Text Economy: preset swatches, motion intensity, local image upload/drag-drop/URL, darkness & blur sliders, stage/window scope toggle, one-click reset).
- [x] 2.3 Wire `AppearanceDrawer`, `<AmbientBackdrop />`, CSS surface vars, and Sidebar footer button (outside `<nav>`) across `App.tsx`, `Sidebar.tsx`, `SlotContainer.tsx`, and adopt `var(--stage-surface-bg)` / `var(--sidebar-surface-bg)` in `LauncherDashboard.tsx`, `TasksPanel.tsx`, `MindMapPartitionView.tsx`, and `DocsView.tsx`.

## 3. Verification, Visual Audit & Desktop Build
- [x] 3.1 Run `node scripts/test-appearance-engine.mjs`, `pnpm check`, `pnpm build`, `pnpm run verify:geometry`, `check-ui-slop.mjs`, `check-anti-hardcoding.mjs`, and `openspec validate 2026-12-07-ambient-backdrop-and-custom-wallpaper --strict`.
- [x] 3.2 Run live browser visual audit testing all 4 presets, `window` scope glass sidebars, custom wallpaper upload/URL preview, reset, and all 4 modules, then inspect final screenshots directly.
- [x] 3.3 Commit verified changes, rebuild Tauri release executable (`pnpm tauri build --no-bundle`), sync `SelfWork.exe` & `玄枢.exe` (or notify if running lock exists), and deliver 1:1 verification ledger.
- [x] 3.4 Wire `test:unit` (`test-toolbar-density.mjs`, `test-launcher-grouping.mjs`, `test-appearance-engine.mjs`) into `package.json` `pnpm check` so appearance self-healing and readability-floor assertions execute automatically on every check run.
