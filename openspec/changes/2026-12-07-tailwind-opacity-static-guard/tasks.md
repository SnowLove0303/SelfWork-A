## 1. L2 Static Guard Implementation & Wiring
- [x] 1.1 Create `scripts/check-tailwind-opacity.mjs` (dynamically reading `tailwindcss/defaultTheme.js` + `tailwind.config.js`, supporting `--self-test`), wire it into `package.json` `check` script, and document the gate in `AGENTS.md`.

## 2. Remediate All 63 Existing Silent-Drop Opacity Violations
- [x] 2.1 Convert all 63 invalid bare `/NN` opacity modifiers across the 15 affected files in `src/` to exact Tailwind v3 arbitrary `/[0.NN]` syntax.

## 3. Verification, Visual Spot-Check & Desktop Build
- [x] 3.1 Run `node scripts/check-tailwind-opacity.mjs --self-test`, `pnpm check`, `pnpm build`, verify compiled CSS contains `/[0.14]`/`/[0.34]`/`/[0.05]` rules, run `pnpm run verify:geometry` (21/21), `check-ui-slop.mjs`, `check-anti-hardcoding.mjs`, and `openspec validate 2026-12-07-tailwind-opacity-static-guard --strict`.
- [x] 3.2 Run quick browser visual check on `待办清单` (verifying restored memo top light rims, task tags, and danger hover styling) & `快速启动` (verifying restored card gradients) and inspect final screenshot directly.
- [x] 3.3 Commit verified changes, rebuild Tauri release binary (`pnpm tauri build --no-bundle`), check/sync `SelfWork.exe` & `玄枢.exe` safely (never force-kill running `玄枢.exe`), and deliver 1:1 verification ledger.
