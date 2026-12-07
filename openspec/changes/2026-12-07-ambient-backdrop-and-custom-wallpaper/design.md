# Design: L1-Driven Ambient Backdrop & Custom Wallpaper Appearance Studio

## 1. Root Cause & Layering Audit
Inspection of the live component tree revealed why legacy wallpaper hooks in `App.tsx` / `SlotContainer.tsx` could not render visibly across modules:
1. All 4 module stages painted opaque `#1c2127` backgrounds (`.vk-stage-ambient` / `bg-canvas-default`), completely occluding the `z-0` backdrop layer underneath.
2. Settings UI had been removed during earlier placeholder cleanup (`purge-placeholder-modules-and-settings`), leaving `AppearanceSettings` orphaned with no user control.
3. Raw multi-megabyte `FileReader` data URLs risk `localStorage` `QuotaExceededError` and sluggish hydration unless compressed client-side.

## 2. Three-Way Architecture Separation & Class A–D Classification
| Layer | Role | Artifact | Boundary Rule |
| --- | --- | --- | --- |
| **L1 (Declarative Preset Catalog & CSS Tokens)** | Preset definitions (`AMBIENT_PRESETS`), safe numeric bounds, surface transparency CSS tokens (`--stage-surface-bg`, `--sidebar-surface-bg`) | `src/types/settings.ts`, `src/styles/globals.css`, `AMBIENT_PRESETS` table | Adding a 5th ambient preset requires zero changes to normalization/surface calculation logic |
| **L2 (Pure Appearance Engine)** | Deterministic legacy-settings ACL normalizer & CSS custom-property resolver | `src/utils/appearanceEngine.ts`, `scripts/test-appearance-engine.mjs` | **Class D** — pure functions, zero DOM/React/SQLite dependencies, clamped readability invariants |
| **L3 (Storage ACL)** | Hydrating & persisting normalized `AppearanceSettings` through SQLite + `localStorage` | `src/services/db.ts` | Applies `normalizeAppearanceSettings` on load/save so corrupt or legacy data self-heals safely |
| **L4 (Backdrop Renderer & Live Studio UI)** | GPU-composited `<AmbientBackdrop />`, floating non-blocking `<AppearanceDrawer />`, sidebar footer trigger (outside `<nav>`), transparent stage surfaces | `AmbientBackdrop.tsx`, `AppearanceDrawer.tsx`, `Sidebar.tsx`, `SlotContainer.tsx`, `App.tsx`, module roots | Strictly follows `ui-ux-design-engineering` Radical Text Economy (short 2–4 char labels, zero prose, no neon purple slop) |

- **Schema-Swap Blind-Test Invariant**: Adding or reordering entries in `AMBIENT_PRESETS` works with `git diff == 0` in `normalizeAppearanceSettings` and `resolveBackdropSurfaceVars`.

## 3. Axiom 85 Four-Dimensional Universality Justification
1. **Context Stripping**: `normalizeAppearanceSettings`, `resolveBackdropSurfaceVars`, and `AmbientBackdrop` are completely module-agnostic — removing or replacing any of the 4 workbench modules preserves identical backdrop rendering and persistence.
2. **Non-Externalizability**: Computing clamped readability bounds (`overlayDarkness >= 0.25`), migrating legacy `'fluid'` configs, and deriving consistent CSS variables across `stage` vs `window` scopes cannot be expressed purely in static CSS without a deterministic L2 state-to-token mapper.
3. **Universal Invariants**:
   - Readability floor: `0.25 <= overlayDarkness <= 0.85` whenever a wallpaper is active.
   - Safe blur bounds: `0 <= blur <= 24`.
   - Zero occlusion: stage surfaces consume `var(--stage-surface-bg)` (transparent over stage backdrop) while floating cards/modals retain crisp elevated surfaces.
   - Zero layout regression: `Sidebar` appearance trigger lives in a dedicated footer outside `<nav>`, keeping `aside nav button` count = 4 and all 21/21 L2 CDP geometry probes green.
4. **>= 2 Orthogonal Verification Scenarios**:
   - Scenario 1: All 4 built-in ambient presets (`celestial-mist`, `star-grid`, `arctic-aurora`, `obsidian-still`) × motion toggles (`off`/`subtle`/`vivid`) × `stage`/`window` scopes.
   - Scenario 2: Custom wallpaper upload/URL with bright/high-contrast test image + darkness/blur sliders + reload persistence + reset to defaults, plus full 21/21 `pnpm run verify:geometry` regression pass.

## 4. Concrete Input / Determination / Output Examples (Axiom 92)
- **Positive Example (Default S1 `celestial-mist` + `subtle` motion + `stage` scope)**:
  - Input: Fresh or legacy `type: 'fluid'` user opens app.
  - Determination: `normalizeAppearanceSettings` resolves `type: 'preset'`, `presetId: 'celestial-mist'`, `motion: 'subtle'`, `scope: 'stage'`; `resolveBackdropSurfaceVars` sets `--stage-surface-bg: transparent` and solid `--sidebar-surface-bg`.
  - Output: Slow-drifting deep ice-sapphire & steel-cyan ambient light breathes softly behind the dark cards across all 4 modules; sidebars stay crisp dark frames.
- **Orthogonal Example (Custom Wallpaper + `window` Full-Viewport Scope)**:
  - Input: User opens Appearance Studio from Sidebar footer, picks a local 4K PNG, sets `overlayDarkness = 0.50`, `blur = 10px`, `scope = 'window'`.
  - Determination: Client canvas compresses image to `<= 1920px` WebP (`< 250 KB`); `resolveBackdropSurfaceVars` sets `--sidebar-surface-bg: rgba(20, 24, 30, 0.72)` with backdrop blur.
  - Output: Wallpaper spans continuously behind sidebars and main stage with frosted obsidian glass depth; restarts restore it instantaneously from cache/SQLite.
- **Boundary / Counter-Example (Corrupt Storage or Pure-White Wallpaper `overlayDarkness = 0`)**:
  - Input: Corrupted/legacy config has `overlayDarkness: 0`, `blur: 999`, `presetId: 'invalid'`.
  - Determination: `normalizeAppearanceSettings` clamps `overlayDarkness -> 0.25`, `blur -> 24`, `presetId -> 'celestial-mist'`.
  - Output: Zero crash, light foreground text remains legible even on bright images.
