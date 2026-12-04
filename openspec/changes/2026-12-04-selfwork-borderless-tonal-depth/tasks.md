# Tasks: SelfWork Borderless Tonal Depth & Combo Card Declutter

- [x] 0.1 Tag rollback baseline (`baseline/pre-borderless-depth` at `d00aed0`) and validate OpenSpec change
- [x] 1.1 `[ISSUE-16][ISSUE-17][ISSUE-19]` Refine L1 tokens and add `.vk-btn-ghost`, `.vk-tile-add`, `.vk-pill-soft`, and softened borderless-depth `.vk-tile`/`.vk-btn`/`.vk-input`/`.vk-seam-*` in `src/styles/globals.css`
- [x] 1.2 `[ISSUE-15][ISSUE-16][ISSUE-17][ISSUE-18]` Overhaul Launcher workflow combo card (2x2 borderless spatial rows + unified hover-to-stop status pill + seamless footer), single-item running status ring, `.vk-tile-add` slot, and borderless ghost toolbar controls in `src/components/LauncherDashboard.tsx` and `src/components/launcher/TelemetryPanel.tsx`
- [x] 1.3 `[ISSUE-16][ISSUE-17][ISSUE-19]` Align MindMap (`MindMapPartitionView.tsx`), Tasks/Memos (`TasksPanel.tsx`, `MemoBoard.tsx`), and Docs/Database (`DocsView.tsx`, `TableDatabaseView.tsx`, `BlockEditor.tsx`) to borderless tonal depth and remove coarse dashed/boxed noise
- [x] 2.1 Verify with `pnpm check`, `pnpm build`, `check-ui-slop.mjs`, `openspec validate --strict`, inspect all views in live browser preview, commit cleanly, and build updated `selfwork-desktop.exe`
