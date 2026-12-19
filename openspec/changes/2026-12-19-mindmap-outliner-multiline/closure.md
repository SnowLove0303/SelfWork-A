# Closure

## Per-issue verification

| Issue | Fix | Verification |
|---|---|---|
| [ISSUE-OL-01] | Outliner title `<input>` replaced by auto-growing `<textarea rows={1}>` (`.vk-inline-editor resize-none overflow-hidden whitespace-pre-wrap break-words leading-snug`); rows top-aligned; heights fitted on mount and on width change (`ResizeObserver` per textarea → refit) | Browser PASS (2026-12-19, `localhost:1420`): 129-char title → 103px / 6 lines, 105-char → 86px / 5 lines, fully visible; narrow-column mount (textarea 9px) expands to 1805/2217px, collapsing the format panel (textarea 283px) refits back to 86/103px with no residue. **Initial FAIL**: heights were fitted only in `onChange`, so mount/view-switch collapsed multiline rows to one line — fixed by fitting all rows on mount (`useEffect` + `useCallback` refit). |
| [ISSUE-OL-02] | `Shift+Enter` inserts a newline (canvas parity); `Enter` alone adds a sibling; `Tab`/`Shift+Tab` unchanged; IME-composition guard on Enter handling; inline "+" button still adds a child | Browser PASS: `Shift+Enter` creates an in-title break (e.g. two-line title 34px, three-line 52px), no sibling created; `Enter` semantics exercised in OL-04. |
| [ISSUE-OL-03] | Titles keep storing `\n` as-is; host write boundary (`handleUpdateTitle`) derives the document title from the root title's first line only (`split('\n')[0]`) when the doc is still `未命名导图` | Browser PASS: 2-line and 3-line titles render identically in canvas and outliner across view round-trips (mount refit prevents collapse); root two-line title shows both lines in the row. |
| [ISSUE-OL-04] | Keyboard paths preserved: `Tab` indent, `Enter` add-next-sibling, `pendingFocusId` focus hand-off; already-named documents do not rename when the root title changes (existing behavior) | Browser PASS: indent/add-next/focus exercised with no regression; named-doc root rename does not change the document title. |

## Commands (all exit 0)

- `pnpm exec tsc --noEmit` → exit 0
- `pnpm check` → exit 0 (includes `ALL_PASSED (45 tests)` Docs AI harness regression, capability-graph coverage, toolbar/tailwind guards)
- `openspec validate 2026-12-19-mindmap-outliner-multiline --strict` → valid
- `git diff --check` → exit 0

## Boundaries (not claimed)

- In-app visual acceptance completed 2026-12-19 via browser on `localhost:1420`, host-verified screenshots: OL-01..04 PASS after the mount-refit fix; narrow-column `ResizeObserver` refit PASS (8 consecutive samples stable, no flicker; one benign `ResizeObserver loop completed with undelivered notifications` console warning, no layout oscillation observed).
- Canvas-side editor/layout untouched by this change; no new persisted fields.
