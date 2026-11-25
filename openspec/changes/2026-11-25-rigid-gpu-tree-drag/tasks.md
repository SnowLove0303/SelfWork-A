# Tasks: 根治导图拖动断层与高延迟 (`2026-11-25-rigid-gpu-tree-drag`)

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 重构 `src/components/mindmap/MindMapCanvas.tsx` 渲染与拖拽架构（`useMemo` 同步排版、移除 `NodeCardItem` `transition-all` 为 `transition-colors`、主树/自由子树独立刚体容器 `translate3d` 预览、跨树关联线实时跟随）(`rigid-drag:canvas-gpu-layer`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 2: 调整 `src/components/MindMapView.tsx` 对接单次落盘与自由主题单步撤销快照 (`rigid-drag:view-atomic-commit`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 3: 全量生产编译 `pnpm build` & `pnpm tauri build --no-bundle`、热替换部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`rigid-drag:verify-and-release`)**
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
