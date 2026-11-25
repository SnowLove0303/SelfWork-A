# Tasks: 开放主思维导图本体整树拖拽 (`2026-11-25-drag-main-tree-body`)

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 在 `src/types/mindmap.ts`、`src/components/mindmap/treeOps.ts`、`src/components/mindmap/layout.ts` 增加 `rootOffset` 模型、快照保留与主树刚体偏移排版，并补充单元测试 (`drag-body:model-layout`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 2: 在 `src/components/mindmap/MindMapCanvas.tsx` 与 `src/components/MindMapView.tsx` 实现中心父级 `>=6px` 整树实时拖拽、单步撤销快照压栈与光标反馈 (`drag-body:canvas-wiring`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 3: 全量生产编译 `pnpm build` & `pnpm tauri build --no-bundle`、热替换部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`drag-body:verify-and-release`)**
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
