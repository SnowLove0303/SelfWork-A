## 1. Shared CDP Harness & Memo Editing Smoke Gate
- [x] 1.1 Extract `scripts/cdp-harness.mjs` and refactor `scripts/verify-toolbar-geometry.mjs` to consume it (zero cloned CDP code).
- [x] 1.2 Implement `scripts/verify-memo-editing.mjs` (7 real-mouse & DOM CDP probes + `--adversarial-test` falsification), wire `"verify:memo"` in `package.json`, and document in `AGENTS.md`.
- [x] 1.3 Run `pnpm check`, `pnpm run verify:geometry` (+ `--adversarial-test`), `pnpm run verify:memo` (+ `--adversarial-test`), `check-anti-hardcoding.mjs`, `openspec validate --strict`, and commit cleanly.
