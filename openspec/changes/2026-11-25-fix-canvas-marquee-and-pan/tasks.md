# Tasks: 左键框选与画布拖拽交互修复 (`2026-11-25-fix-canvas-marquee-and-pan`)

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 在 `src/components/mindmap/MindMapCanvas.tsx` 重构画布手势与命中范围（左键默认框选、任意方向欧氏阈值、框选实时高亮、`Shift/Ctrl` 叠加、右键/中键/`Alt+左键` 平移及右键拖拽抑制菜单、空白单击清空选区、Zone/Boundary 内部事件透传）(`fix-marquee:canvas-gestures`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 2: 在 `src/components/MindMapView.tsx` 接入 `onClearSelection` 回调、校准多选场景下 `canSummary` / `canBoundary` 启用判定并增加纯逻辑选区/摘要回归验证 (`fix-marquee:view-wiring`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 3: 全量生产打包 `pnpm build` & `pnpm tauri build --no-bundle`、热替换部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`fix-marquee:verify-and-release`)**
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
