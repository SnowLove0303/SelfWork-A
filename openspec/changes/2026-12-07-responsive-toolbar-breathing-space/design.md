# Design: Container-Aware Toolbar Density & Right Breathing Space Conservation

## 1. Root Cause Trace (Origin Producer)
Measured arithmetic on the live layout confirms three compounding root causes:
1. **`LauncherDashboard.tsx` binary threshold mismatch (`[Root Source]`)**:
   - Full-text toolbar demand: `40px (padding) + 120px (title + count) + 12px (gap) + 176px (md:w-44 search) + 533px (7 buttons + divider + gaps) = ~881px`.
   - Existing threshold: `centerStageWidth < 740` -> leaves a `740px–900px` dead zone where `isCompactToolbar === false`, causing `sum(children) > contentBoxWidth`.
   - Because the right action bar carries `shrink-0` and search uses viewport breakpoint `md:w-44` (`>= 768px`, permanently active on `minWidth: 960px`), CSS Flexbox overflows the action bar across `padding-right: 20px`, pushing `+ 新建项` to `~2–4px` from the window border while crushing the left title to `min-w-[72px]`.
2. **Dropdown Clipping Guard**:
   - `LauncherDashboard` renders `isBatchGroupMenuOpen` (`absolute top-full`) inside the top header; thus we MUST NOT solve overflow by blindly adding `overflow-hidden` to the header. Instead, we guarantee mathematical width conservation (`sum(children) <= contentWidth`) at every tier.
3. **Cross-Module Audit (`PROP-01`)**:
   - `TasksPanel`: Left header (`~125px`, `shrink-0`) + filter tabs (`~255px`, `shrink-0`) + padding/gaps (`44px`) = `424px > minLeftPx (340px)`.
   - `MindMapPartitionView`: Title (`shrink-0`, no `truncate`) + fixed search (`w-52 = 208px`) + `+ 新建导图` (`88px`) + padding/gaps = `>= 476px > minRemainingWidth (460px)`.
   - `DocsView` & `TableDatabaseView`: Missing `min-w-0 flex-1` on breadcrumb/tab regions and `shrink-0` on right action groups; `TableDatabaseView` used `px-4` mismatched against `DocsView`'s `px-5` above it.

## 2. Three-Way Architecture Separation & Class A–D Classification
| Layer | Role | Artifact | Rule |
| --- | --- | --- | --- |
| **L1 (Pluggable Schema / Tokens / Policy)** | Unified breathing-space tokens & declarative per-module density tier tables | `src/styles/globals.css` (`--stage-gutter-x: 24px`, `--split-gutter-x: 20px`) + declarative `ToolbarDensityPolicy` tables | All width thresholds & gutters are externalized declarative data tables, zero inline magic numbers |
| **L2 (Generic Engine Primitive)** | Pure deterministic density & elastic slot-width solver | `src/utils/toolbarDensity.ts` (`resolveToolbarDensity`, `computeElasticSlotWidth`) | **Class D** — zero business literals, zero DOM/React/DB dependencies, unit-tested via `scripts/test-toolbar-density.mjs` |
| **L4 (Presentation / View Wiring)** | Container `ResizeObserver` bindings & responsive rendering | `LauncherDashboard.tsx`, `TasksPanel.tsx`, `MemoBoard.tsx`, `MindMapPartitionView.tsx`, `DocsView.tsx`, `TableDatabaseView.tsx` | Purely consumes L1 tokens + L2 solver outputs; keeps popovers unclipped |

- **Schema-Swap Blind-Test Invariant**: Replacing a module's L1 `ToolbarDensityPolicy` table (e.g., adding a 4th density tier or changing thresholds) works with `git diff == 0` on `src/utils/toolbarDensity.ts`.

## 3. Axiom 85 Four-Dimensional Universality Justification
1. **Context Stripping**: `resolveToolbarDensity(width, tiers, fallback)` and `computeElasticSlotWidth(width, reserved, min, max)` hold identically if Quick Launcher is deleted or replaced by any arbitrary desktop toolbar.
2. **Non-Externalizability to Static CSS**: Static `@media` queries only observe window width, failing whenever a user keeps a wide window (`1440px`) and drags resizable sidebars or opens the telemetry drawer to narrow the active stage. Measuring container width via `ResizeObserver` + pure L2 solver handles both triggers identically.
3. **Universal Invariants**:
   - Monotonicity: `w1 >= w2 => tierRank(w1) >= tierRank(w2)`.
   - Zero/invalid width resilience: `width <= 0` returns safe default without oscillation or `NaN`.
   - Clamped elasticity: `minWidth <= computeElasticSlotWidth(...) <= maxWidth` always holds.
   - Breathing-space conservation: Every rendered tier satisfies `contentDemand <= containerWidth - 2 * gutterX`.
4. **>= 2 Orthogonal Verification Scenarios**:
   - Scenario 1: Window shrink (`1600px -> 1280px -> 1100px -> 960px`) across all 4 modules.
   - Scenario 2: Wide window (`1440px`) with left sidebar / category panel dragged to max width or telemetry drawer opened, verifying identical container-aware degradation.

## 4. OrthoAudit Q3 Check & Concrete Examples (Axiom 92)
- **Positive Example (`1140px` window, Launcher `centerStageWidth = 758px`)**:
  - Input: `width = 758`, policy `[{ mode: 'comfortable', minWidth: 900 }, { mode: 'compact', minWidth: 640 }]`, fallback `'tight'`.
  - Determination: `758 < 900` and `758 >= 640` -> `'compact'`; elastic search = `computeElasticSlotWidth(758, 620, 112, 148) = 138px`.
  - Output: Left heading stays fully readable (`~100–135px`, zero single-char truncation); secondary buttons render as crisp `28px` icon buttons with tooltips; status pills show compact icon + count; `+ 新建项` sits cleanly `24px` (`px-6`) from right window edge aligned with card canvas below (`total ~660px <= 758px`).
- **Orthogonal Cross-Module Example (`TasksPanel` dragged to `360px`)**:
  - Input: `width = 360`, policy `[{ mode: 'comfortable', minWidth: 460 }]`, fallback `'compact'`.
  - Determination: `360 < 460` -> `'compact'`.
  - Output: Redundant header ratio counter hides, filter tabs tighten horizontal padding to `px-2`, `total ~330px <= 360px` with full right gutter intact.
- **Boundary / Counter-Example (`960px` window + Launcher telemetry drawer open -> `centerStageWidth = 468px`)**:
  - Input: `width = 468 < 640`.
  - Determination: `'tight'` tier; secondary 4 buttons collapse into a single `⋯` popover trigger (`更多工具`), search slot clamps to `96px`.
  - Output: Total width `~442px <= 468px`; zero overflow, `+ 新建项` stays `24px` inside right edge, and clicking `⋯` exposes all 4 tools without clipping.
- **FP / FN Probes**:
  - *False-Positive check*: At `1600px` wide window (`centerStageWidth ~ 1240px >= 900px`), mode stays `'comfortable'` with full text labels unchanged.
  - *False-Negative check*: At `1440px` wide window when user drags category panel to `320px` and opens telemetry drawer (`440px`), `centerStageWidth = 518px < 640px`, immediately triggering `'tight'` mode — impossible to slip past with stale viewport media queries.
