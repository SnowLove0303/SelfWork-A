## ADDED Requirements

### Requirement: Restrained GPU-Composited Ambient Presets with Energy-Safe Motion
The workbench SHALL provide an L1 declarative catalog of restrained dark ambient presets (`celestial-mist` default, `star-grid`, `arctic-aurora`, `obsidian-still`) rendered behind all workspace stages using GPU-composited transforms and opacity, with configurable motion intensity (`off`, `subtle`, `vivid`), automatic pause when hidden, and `prefers-reduced-motion` compliance.

#### Scenario: Default launch renders celestial-mist ambient depth across all four modules
- **WHEN** the application starts with default or legacy `fluid` appearance settings
- **THEN** the `celestial-mist` ambient backdrop renders visibly behind the stage across Quick Launcher, Tasks, MindMap Partitions, and Docs without being occluded by opaque child stage containers
- **AND** card tiles, headers, and typography maintain WCAG AA+ contrast without neon purple glow or distracting flicker.

#### Scenario: Hidden window or reduced motion pauses ambient animations cleanly
- **WHEN** `document.hidden` becomes `true`, user selects `motion = 'off'`, or OS `prefers-reduced-motion: reduce` is active
- **THEN** ambient CSS keyframe animations pause/stop and pointer-spotlight listeners become inactive with zero continuous GPU animation load.

### Requirement: Custom Wallpaper Studio with Client-Side Compression and Readability Floor
The workbench SHALL provide a compact, non-blocking Appearance Studio drawer accessible from the Sidebar footer allowing real-time live preview and persistent configuration of ambient presets, local uploaded wallpapers, image URLs, darkness overlay (`0.25–0.85`), blur (`0–24px`), and scope (`stage` vs `window`).

#### Scenario: Local wallpaper upload compresses safely and persists across restarts
- **WHEN** a user picks or drops a local image file (including large multi-megabyte images) in the Appearance Studio
- **THEN** the image is downscaled/compressed offscreen to fit within storage budgets, previews live immediately behind the workspace with darkness overlay clamped to `>= 0.25`, and persists to both `localStorage` and SQLite `app_settings`.

#### Scenario: Switching scope between stage-only and full-window updates sidebar glass translucency
- **WHEN** the user toggles background scope from `stage` to `window`
- **THEN** the backdrop moves to the full workspace viewport and sidebars transition via L1 CSS tokens to frosted obsidian glass, allowing the ambient preset or custom wallpaper to flow continuously behind sidebars and main stage alike.

#### Scenario: One-click reset restores default appearance cleanly
- **WHEN** the user triggers `恢复默认` in the Appearance Studio
- **THEN** settings reset to `DEFAULT_APPEARANCE_SETTINGS` (`celestial-mist`, `subtle`, `stage`) and persist immediately without affecting any launcher, task, mindmap, or document user data.

### Requirement: Automatic L2 Appearance & Pure-Engine Regression on `pnpm check`
The project's `pnpm check` gate SHALL automatically run all deterministic L2 pure-engine unit test suites (`test:unit`: toolbar density, launcher grouping, and appearance normalization/readability bounds) alongside TypeScript typechecking and static toolbar layout contract validation.

#### Scenario: Running `pnpm check` executes appearance normalization and readability unit tests
- **WHEN** a developer or agent runs `pnpm check`
- **THEN** `tsc --noEmit`, `pnpm run test:unit` (including `scripts/test-appearance-engine.mjs`), and `scripts/check-responsive-toolbar-contract.mjs` all run sequentially and exit `0` only if every suite passes.

