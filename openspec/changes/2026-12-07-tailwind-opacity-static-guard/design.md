## Context
Tailwind CSS v3.4 supports opacity modifiers on color utilities strictly for keys defined in `theme.opacity` (`0, 5, 10, ..., 100`) OR arbitrary bracketed decimal/percentage syntax (`/[0.14]`, `/[14%]`). Unbracketed non-step integers like `/14`, `/12`, `/05`, `/34`, `/98` do not throw build errors; Tailwind silently skips generating CSS rules for them.

## Goals / Non-Goals
- **Goals**:
  - Dynamically load valid opacity keys from `tailwindcss/defaultTheme.js` + `tailwind.config.js` so L2 guard never hardcodes Tailwind's scale.
  - Remediate all 63 existing occurrences cleanly via exact `/[0.NN]` equivalents (zero visual deviation from intended opacity).
  - Wire the guard into `pnpm check` and `AGENTS.md` to permanently prevent recurrence.
- **Non-Goals**:
  - Do NOT bloat `tailwind.config.js` with arbitrary 1..99 opacity keys (keeps standard Tailwind v3 semantics and encourages explicit `/[0.xx]`).
  - Do NOT alter logic, layout geometry, or Rust/SQLite code.

## Decisions
1. **Dynamic Scale Resolution (Zero Hardcoding)**:
   - Import `defaultTheme` from `tailwindcss/defaultTheme.js` and `tailwindConfig` from `../tailwind.config.js` inside `scripts/check-tailwind-opacity.mjs`, merging `defaultTheme.opacity`, `tailwindConfig.theme?.opacity`, and `tailwindConfig.theme?.extend?.opacity`.
2. **Precision Matching (Zero False Positives)**:
   - Match Tailwind color utility tokens (`(?:^|[\s"'`:!])(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|divide|outline|shadow|from|via|to|fill|stroke|decoration|placeholder|caret|accent)-(?:\[[^\]]+\]|[a-z][a-z0-9-]*)\/(\d{1,3})(?![\d.%\]\/])`) so URLs (`https://a/14`), dates (`12/25`), and math (`2/14`) never trigger false positives.
3. **Exact Opacity Preservation**:
   - Convert `/05` -> `/[0.05]`, `/12` -> `/[0.12]`, `/14` -> `/[0.14]`, `/16` -> `/[0.16]`, `/18` -> `/[0.18]`, `/22` -> `/[0.22]`, `/24` -> `/[0.24]`, `/28` -> `/[0.28]`, `/32` -> `/[0.32]`, `/34` -> `/[0.34]`, `/52` -> `/[0.52]`, `/98` -> `/[0.98]`.
   - Note: `src/components/docs/editor/BlockContextMenu.tsx` (`bg-[#0c101a]/98`) and `src/components/tasks/MemoBoard.tsx` (`border-t-[#...]/34`) will now actually render their intended backdrop/rim styling for the first time, so visual regression check across all 4 modules via `verify:geometry` and live browser inspection is included.
