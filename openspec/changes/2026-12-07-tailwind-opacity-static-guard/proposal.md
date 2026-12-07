# Change: L2 Tailwind v3 Opacity Modifier Static Guard & 63-Line Silent-Drop Remediation

## Why
Visual verification of `<mark>` highlights revealed that Tailwind CSS v3.4 silently drops any unbracketed numeric color opacity modifier not present in `theme.opacity` (`0, 5, 10, ..., 100` in steps of 5). A repository-wide read-only audit of `src/` and compiled `dist/assets/index-*.css` confirmed **63 lines across 15 files** using invalid bare modifiers (`/05`, `/12`, `/14`, `/16`, `/18`, `/22`, `/24`, `/28`, `/32`, `/34`, `/52`, `/98`), all silently ignored by Tailwind (`HAS_14: False`, `HAS_34: False`, `HAS_05: False`), causing memo top accent rims, launcher subtle gradients, task tag chips, danger hover fills, and docs context menu backdrops to drop silently.

## What Changes
- **New L2 Static Guard (`scripts/check-tailwind-opacity.mjs`)**:
  - Dynamically loads the authoritative Tailwind opacity scale from `tailwindcss/defaultTheme.js` merged with `tailwind.config.js` `theme.extend.opacity` (zero hardcoded opacity tables in L2).
  - Scans all frontend source files under `src/` and `index.html`, rejecting any Tailwind color utility carrying an invalid unbracketed `/NN` modifier and suggesting exact bracketed arbitrary syntax `/[0.NN]` (or standard 5-step key).
  - Supports `--self-test` validating both positive violations and zero-false-positive edge cases (URLs, fractions, valid steps, bracketed `/[0.xx]`).
  - Wired into `package.json` `pnpm check` and documented in `AGENTS.md`.
- **Remediate All 63 Silent-Drop Violations Across 15 Existing Files**:
  - Convert every invalid bare `/NN` modifier to exact bracketed arbitrary syntax `/[0.NN]` (preserving original visual opacity intent 1:1 while compiling cleanly in Tailwind v3.4).

## Impact
- Affected specs: `tailwind-opacity-guard` (added)
- Affected code:
  - New: `scripts/check-tailwind-opacity.mjs`
  - Modified config/docs: `package.json`, `AGENTS.md`
  - Modified frontend styles (63 lines across 15 files): `src/components/LauncherDashboard.tsx`, `src/components/TasksView.tsx`, `src/components/docs/SidePeekDrawer.tsx`, `src/components/docs/editor/BlockContextMenu.tsx`, `src/components/launcher/CollapsibleSectionHeader.tsx`, `src/components/launcher/ProcessManifestModal.tsx`, `src/components/launcher/TelemetryPanel.tsx`, `src/components/mindmap/MindMapPartitionView.tsx`, `src/components/mindmap/MindMapStylePrimitives.tsx`, `src/components/tasks/MemoBoard.tsx`, `src/components/tasks/MemoFloatingFormatToolbar.tsx`, `src/components/tasks/TaskItemRow.tsx`, `src/components/tasks/TaskListsSidebar.tsx`, `src/components/tasks/TasksPanel.tsx`, `src/types/tasks.ts`
- Unchanged: `tailwind.config.js` theme scale, `src-tauri/` Rust backend, SQLite schema, all L2 domain algorithms (`src/utils/`).
