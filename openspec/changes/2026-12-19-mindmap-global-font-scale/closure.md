# Closure

## Per-issue verification

| Issue | Fix | Verification |
|---|---|---|
| [ISSUE-FS-01] | Canvas global font scale: `globalFontScale` stored per document/sheet (`MindMapDocument`/`MindMapSheet`, synced in `catalogs.ts` both directions); policy SSOT `DEFAULT_NODE_FONT_SCALE_POLICY` + `clampFontScale` in `styleEngine.ts` (0.7–1.6, step 0.1, invalid ≡ 1); effective title size resolved at one engine point in `layout.ts` (`getNodeDimensions`, threaded via `fontScale` dimension context incl. `calculateFullDocumentLayout`) and mirrored in `MindMapNodeCard.tsx` (display + editor self-measure); host steppers (A− / % / A+) beside canvas zoom in `MindMapView.tsx`, persisted via `updateActiveDocConfig`, clamped with disabled states at bounds. Stored per-node `fontSize` never rewritten. | Engine fixtures: scale 1 regression, 1.5/0.7 growth, clamp bounds, NaN/absent ≡ 1, full-document path under both keys. Browser PASS after two fixes (2026-12-19, `localhost:1420`): **round 1 FAIL** — layout memo deps lacked `fontScale`, boxes never re-laid out (overflow); **round 2 FAIL** — `calculateFullDocumentLayout` read `doc.globalFontScale` while canvas passed `fontScale`; **round 3 PASS**: 120% → root 158×67→179×75, leaves 473×52→561×59 / 143×69→165×79 / 332×120→332×159, 10 nodes overflow=false, overlaps=[], reset to 100% restores exactly. Host screenshot verified. |

## Commands (all exit 0)

- `pnpm exec tsc --noEmit` → exit 0
- `node scripts/test-mindmap-engines.mjs` → `ALL_MINDMAP_ENGINE_TESTS_PASSED (59 tests)`
- `pnpm check` → exit 0 (includes `ALL_PASSED (45 tests)` Docs AI harness regression, capability-graph coverage, toolbar/tailwind guards)
- `openspec validate 2026-12-19-mindmap-global-font-scale --strict` → valid
- `git diff --check` → exit 0

## Boundaries (not claimed)

- In-app visual acceptance completed 2026-12-19 via browser on `localhost:1420`, host-verified screenshot (round 3).
- Canvas-only: outliner/pitch/gantt keep stored sizes; boundary/callout/relationship labels unaffected; import/export codecs unchanged (scale is an app-side document property).
- The `disabled` bound states on the stepper buttons were added after round-3 verification as a pure attribute/class change on the same clamped handlers; logic unchanged.
