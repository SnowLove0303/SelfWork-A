## 1. L1 Contract Schema & Fast Static Gate
- [x] 1.1 Create declarative L1 contract manifest `scripts/toolbar-layout-contract.json` defining gutter token bounds, forbidden viewport-locked header patterns, multi-viewport test matrix, and module probes.
- [x] 1.2 Create zero-dependency L2 static contract guard `scripts/check-responsive-toolbar-contract.mjs` (including `--self-test` falsifiable adversarial verification) and wire `check:layout` + `check` in `package.json`.

## 2. L2 Real-Rendered Multi-Viewport CDP Geometry Regression Gate
- [x] 2.1 Create zero-dependency headless CDP geometry regression script `scripts/verify-toolbar-geometry.mjs` (ephemeral static server for `dist/`, auto-detected local Edge/Chrome, multi-viewport × cross-module DOM geometry assertions, overflow popover check, and `--adversarial-test` live DOM falsification probe) and expose `verify:geometry` in `package.json`.

## 3. Project Constitution Registration & Full Verification
- [x] 3.1 Register `pnpm check` (`check:layout`) and `pnpm run verify:geometry` in `AGENTS.md` Layer 2 hard gates (zero bytes added to global `GEMINI.md`).
- [x] 3.2 Run full verification (`pnpm check`, `node scripts/check-responsive-toolbar-contract.mjs --self-test`, `pnpm run verify:geometry`, `node scripts/verify-toolbar-geometry.mjs --adversarial-test`, `check-anti-hardcoding.mjs`, `openspec validate 2026-12-07-toolbar-geometry-l2-regression-gate --strict`), commit cleanly, and deliver 1:1 verification ledger.
