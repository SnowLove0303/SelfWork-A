# Closure

## Per-issue verification

| Issue | Fix | Verification |
|---|---|---|
| [ISSUE-MM-01] | Display title always wraps (`whitespace-pre-wrap break-words`); layout derives line count from the reported width at the default policy ceiling of 800 | `getNodeDimensions` fixtures: 120-char title capped at policy max, height grows past one-line baseline |
| [ISSUE-MM-02] | Inline editor carries `title="Shift+Enter 换行，Enter 提交"` and an empty-state placeholder; `Shift+Enter` newline semantics unchanged | Fixture: explicit `\n` title height > single-line height; manual editor check pending |
| [ISSUE-MM-03] | Editor `overflow-y-auto` (no longer hard-clips draft); edit height follows the draft via the existing `liveTextOverrides` layout path, now measured against the final card width | Partially covered by dimension fixtures; mid-edit visual rewrap not yet observed in-app |
| [ISSUE-MM-04] | Selected node shows right-edge + bottom-right width handles; drag previews width and height locally, commits once on release to existing `style.fixedWidth` via `handleUpdateNodeStyle`; bounds from the single `DEFAULT_NODE_WIDTH_POLICY` (80–800) | Clamp fixtures (min/max/NaN/undefined) + fixed-width line-count fixtures (200 vs 500); drag interaction not yet observed in-app |
| [ISSUE-MM-05] | `expandAllNotes` note height derived from note text at note typography; card slot shows full text; popover editor rows grow with draft (7–18), preview grows to `50vh`, modal capped at viewport height | Fixture: 12-line note height exceeds the old flat 34px allowance by a wide margin. **Post-commit real-machine finding**: the first derivation measured the note at the 800px policy ceiling, so short-title nodes (~119px wide) overflowed — fixed by measuring title and note at the FINAL width (expanded note also widens unfixed nodes, capped by policy) with a regression fixture; browser re-verification PASS (2026-12-19, `localhost:1420`): note block fully inside node border, siblings pushed clear, all 12 lines visible |

## Commands (all exit 0)

- `node scripts/test-mindmap-engines.mjs` → `ALL_MINDMAP_ENGINE_TESTS_PASSED (58 tests)`
- `pnpm exec tsc --noEmit` → exit 0
- `pnpm check` → exit 0 (includes `ALL_PASSED (45 tests)` Docs AI harness regression)
- `openspec validate 2026-12-19-mindmap-node-text-resize --strict` → valid
- `git diff --check` → exit 0

## Boundaries (not claimed)

- In-app visual acceptance completed 2026-12-19 via browser on `localhost:1420`: MM-01..04 PASS on first pass; MM-05 PASS after the final-width fix above (host screenshot verified).
- Xmind pixel-level constants remain unmeasured (REA runtime blocked, recorded at Gate 1); behavior follows public Xmind conventions.
