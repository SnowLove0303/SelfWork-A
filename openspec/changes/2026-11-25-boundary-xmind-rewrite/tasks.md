# Tasks: 外框（Boundary）对标 Xmind 全面重写 (`2026-11-25-boundary-xmind-rewrite`)

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 升级 `src/types/mindmap.ts`、`src/components/mindmap/treeOps.ts`、`src/components/mindmap/layout.ts` 与单元测试（外框造型/点虚实/线宽字段、祖先包含去重不套娃、先框后概要外移避让、波浪云朵 `buildCloudBoundaryPath`）(`boundary:model-layout`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 2: 升级 `src/components/mindmap/MindMapCanvas.tsx`、`MindMapStylePanel.tsx` 与 `MindMapView.tsx`（4造型渲染含波浪云朵SVG、上下同级范围拖拽调节柄、选中`+ 标题`与`Enter/Space`直编、预设风格与独立填充、外框衍生同范围概要）(`boundary:ui-interactions`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 3: 全量生产编译 `pnpm build` & `pnpm tauri build --no-bundle`、热替换部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`boundary:verify-and-release`)**
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
