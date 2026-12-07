## ADDED Requirements

### Requirement: L1-Driven Static Toolbar Layout Contract Guard
The repository SHALL provide a zero-dependency L2 static contract checker parameterized by `scripts/toolbar-layout-contract.json` that verifies L1 breathing-gutter token compliance and blocks regressions in `.vk-header-bar` headers during every `pnpm check` run.

#### Scenario: Clean baseline passes static contract guard
- **WHEN** `pnpm run check:layout` (or `pnpm check`) executes on the compliant codebase
- **THEN** `scripts/test-toolbar-density.mjs` and `scripts/check-responsive-toolbar-contract.mjs` both exit with code `0` in under 1 second.

#### Scenario: Adversarial static mutations are deterministically blocked
- **WHEN** `node scripts/check-responsive-toolbar-contract.mjs --self-test` runs synthetic violations (missing `--stage-gutter-x`, missing `min-w-0` on a stage header, or viewport-locked `md:w-44` search input inside a stage header)
- **THEN** each synthetic violation is detected and reported by the checker kernel, proving non-zero enforcement strength.

### Requirement: Zero-Dependency Multi-Viewport Real DOM Geometry Regression Runner
The repository SHALL provide a `pnpm run verify:geometry` L2 script that serves the built `dist/` bundle on an ephemeral localhost port, drives local headless Chromium/Edge via native CDP WebSocket, and asserts live DOM right-breathing-space and zero-overflow invariants across all viewports and modules defined in `scripts/toolbar-layout-contract.json`.

#### Scenario: All contracted viewports and modules satisfy right-gutter and overflow invariants
- **WHEN** `pnpm run verify:geometry` runs against a built `dist/`
- **THEN** for every contracted viewport (`960x680`, `1024x700`, `1120x720`, `1280x840`, `1600x900`) and every contracted module (including narrow telemetry-open tight mode), every stage/split `.vk-header-bar` satisfies `scrollWidth <= clientWidth + 1`, `rightGapPx >= minRightGapPx` (`24px` for stage, `20px` for split), and readable heading width
- **AND** all spawned browser and HTTP server processes terminate cleanly before exit `0`.

#### Scenario: Live DOM adversarial mutation is caught with non-zero failure
- **WHEN** `node scripts/verify-toolbar-geometry.mjs --adversarial-test` injects right-gutter collapse or horizontal overflow into the rendered header DOM
- **THEN** the geometry evaluator detects the exact violation (`rightGapPx < minRightGapPx` or `overflow = true`), reports the pixel delta, and proves non-bypassable failure interception.
