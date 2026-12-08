# Change: Permanent L2 Headless CDP Smoke Gate for Memo Real-Mouse & Full-Tool Editing

## Why
Several real-desktop memo editing regressions (`draggable="true"` intercepting mouse drag-selection, `font-synthesis: none` disabling oblique italic slant on bundled fonts, `Enter` in the link popover leaking a line split) cannot be caught by Node-only unit tests. Codifying a zero-dependency real-Chromium CDP smoke gate (`pnpm run verify:memo`) alongside `pnpm run verify:geometry` prevents these regressions permanently.

## What Changes
- Extract shared zero-dependency local Chromium CDP harness into `scripts/cdp-harness.mjs` (SSOT reused by both `verify-toolbar-geometry.mjs` and `verify-memo-editing.mjs`, avoiding cross-script duplication per Axiom 97).
- Add `scripts/verify-memo-editing.mjs` running 7 real-mouse & real-DOM headless CDP probes + `--adversarial-test` falsification mode.
- Wire `verify:memo` in `package.json` and document the regression gate under Layer 2 of `AGENTS.md`.

## Impact
- Affected specs: `memo-cdp-smoke-gate` (ADDED)
- Affected files: `scripts/cdp-harness.mjs`, `scripts/verify-toolbar-geometry.mjs`, `scripts/verify-memo-editing.mjs`, `package.json`, `AGENTS.md`
