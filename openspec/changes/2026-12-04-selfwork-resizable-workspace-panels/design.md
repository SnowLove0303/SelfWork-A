# Design: Conservation-of-Width Resizable Workspace & Sub-Navigation Panels

## 1. Axiom 84 / 85 / 97 Architecture & Universality Proof
- **Zero Cloning (SSOT)**: One cohesive hook module (`src/hooks/useResizablePanel.ts`) and one invisible-at-rest handle component (`src/components/ui/PanelResizeHandle.tsx`) serve all 7 panel boundaries across the workbench.
- **L0-L4 Layering**: `useResizablePanel.ts` is pure UI geometry/state persistence with zero business literals (`L4/shared UI primitive`); all panel bounds (`defaultWidth`, `minWidth`, `maxWidth`, `minRemainingWidth`) are passed declaratively by each view.
- **Conservation of Width Invariant**:
  - Every `PanelResizeHandle` occupies `w-0` in flex flow with a `7px` overlapping hit target (`-left-[3px]`), adding `0px` extra width.
  - Pixel panels (`Sidebar`, `Launcher categories`, `Launcher telemetry`, `MindMap partitions`, `MindMap outline`, `Docs sidebar`) clamp `effectiveWidth <= containerWidth - minRemainingWidth`; the main stage uses `flex-1 min-w-0 overflow-hidden`, guaranteeing `sum(widths) === containerWidth`.
  - `TasksView` uses ratio-based conservation (`flex: 0 0 ${ratio}%` + `flex-1 min-w-0`) clamped against `minLeftPx = 340` and `minRightPx = 260`.
  - `LauncherDashboard` observes its center column width via `ResizeObserver` and compacts secondary toolbar buttons whenever `isTelemetryOpen || centerWidth < 700` so dragging either sidebar wide never clips toolbar buttons.

## 2. Double List
- **Will Add**: `src/hooks/useResizablePanel.ts`, `src/components/ui/PanelResizeHandle.tsx`.
- **Will Modify**: `src/App.tsx`, `src/components/Sidebar.tsx`, `src/components/LauncherDashboard.tsx`, `src/components/TasksView.tsx`, `src/components/mindmap/MindMapPartitionView.tsx`, `src/components/MindMapView.tsx`, `src/components/DocsView.tsx`.
- **Keep Unchanged**: All Rust/SQLite backend logic, MindMap 268px Format/Marker drawer width & layout engine, Borderless Tonal Depth styling, and all prior rollback baselines (`db1c6fe`, `3fd81b5`, `d00aed0`, `5ff9d1b`).
