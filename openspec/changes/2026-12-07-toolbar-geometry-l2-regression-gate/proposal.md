# Change: L2 Automated Toolbar Breathing-Space & Multi-Viewport Geometry Regression Gate

## Why
Manual visual inspection previously failed to catch an implicit toolbar overflow dead-zone (`740px–900px`) introduced after adding new toolbar actions, allowing the primary CTA to invade the right breathing gutter during window shrink. Per `AGENTS.md` Layer 2 ("Two-Strike Escalation") and `recursive-self-improvement-protocol.md` (Axiom 93), this failure class must be sunk into deterministic, falsifiable L2 automated regression gates rather than prose reminders in global instructions (`0` bytes added to `GEMINI.md`).

## What Changes
- **L1 Declarative Layout Contract (`scripts/toolbar-layout-contract.json`)**:
  - Externalizes expected horizontal gutter tokens (`--stage-gutter-x >= 24`, `--split-gutter-x >= 20`), forbidden viewport-locked patterns inside resizable headers, multi-viewport test matrix (`960x680`, `1024x700`, `1120x720`, `1280x840`, `1600x900`), and module navigation probes as editable L1 JSON data.
- **L2 Fast Static Contract Gate (`scripts/check-responsive-toolbar-contract.mjs`)**:
  - Pure zero-dependency Node script validating L1 CSS gutter token definitions and scanning `.vk-header-bar` stage/split headers for `min-w-0` safety and absence of viewport-locked search widths.
  - Includes `--self-test` adversarial mutation harness proving synthetic regressions trigger non-zero failure detection.
  - Wired into `package.json` (`check:layout` and `check`) so every standard `pnpm check` run enforces both density unit tests and toolbar layout contracts in `< 300ms`.
- **L2 Real-Rendered Multi-Viewport Geometry Regression Runner (`scripts/verify-toolbar-geometry.mjs`)**:
  - Zero-dependency Node + native WebSocket CDP runner serving `dist/` on an ephemeral localhost port and driving local headless Chrome/Edge across all contract viewports and modules.
  - Measures exact live DOM geometry (`header.scrollWidth <= header.clientWidth`, `headerRect.right - maxChildRight >= expectedMinRightGapPx`, heading non-crush width, and narrow-mode overflow popover containment).
  - Includes `--adversarial-test` live DOM mutation probe proving injected overflow/gutter-invasion causes deterministic failure detection.
  - Exposed via `package.json` (`verify:geometry`) and registered in project `AGENTS.md` Layer 2 hard gates.

## Impact
- **Affected Specs**: `toolbar-regression-gate` (new capability spec).
- **Affected Files** (authorized only after Gate 2 approval):
  - L1 Contract: `scripts/toolbar-layout-contract.json`
  - L2 Gate Scripts: `scripts/check-responsive-toolbar-contract.mjs`, `scripts/verify-toolbar-geometry.mjs`
  - Entry Wiring & Project Constitution: `package.json`, `AGENTS.md`
- **Zero Impact**: Zero runtime UI code changes, zero added `npm` dependencies, zero bytes added to global `GEMINI.md`.
