# Tasks: Resizable Workspace & Sub-Navigation Panels (Conservation of Width)

- [x] 0.1 Tag rollback baseline (`baseline/pre-resizable-panels` at `5ff9d1b`) and create OpenSpec artifacts
- [x] 1.1 `[ISSUE-20][ISSUE-21]` Implement reusable `src/hooks/useResizablePanel.ts` (`useResizablePanel` + `useResizableSplitRatio` with `ResizeObserver` dynamic width conservation & localStorage persistence) and `src/components/ui/PanelResizeHandle.tsx` (zero-width seamless hit zone, hover skylight guide, double-click reset, keyboard support)
- [x] 1.2 `[ISSUE-20][ISSUE-21]` Wire resizable handles into global shell (`App.tsx`, `Sidebar.tsx`), Launcher (`LauncherDashboard.tsx` categories + telemetry + center-width compact toolbar guard), Tasks split (`TasksView.tsx`), MindMap (`MindMapPartitionView.tsx` partitions + `MindMapView.tsx` outline), and Docs (`DocsView.tsx` document tree)
- [x] 2.1 Run `pnpm check`, `pnpm build`, `check-ui-slop.mjs`, `openspec validate --strict`, test live drag-resizing & total-width conservation across modules in browser preview, commit cleanly, and build/deploy updated `SelfWork.exe`
