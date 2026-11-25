# Tasks: 参考 Xmind 空间区域与功能 UI 重规划

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 在 `src/types/mindmap.ts` 新增整图配色方案预设 `MINDMAP_COLOR_THEMES`，新建顶部居中悬浮插入胶囊 `src/components/mindmap/MindMapFloatingToolbar.tsx` (`xmind-ui:floating-toolbar`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 2: 升级 `MindMapStylePanel.tsx`（无节点选中默认进「画布」Tab + 视觉配色方案色卡预设）(`xmind-ui:inspector-themes`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 3: 在 `MindMapView.tsx` 集成顶部居中悬浮胶囊、右上角快捷标记弹层与侧栏开关、右下角 `主题: N | 100%` HUD 及搜索框避让 (`xmind-ui:spatial-wiring`)**
  - **实测验证**: `pnpm check` Exit 0、`node scripts/mindmap-treeOps.test.mjs` Exit 0。

- [x] **Task 4: 静态 UI 去噪审核、全量打包 `pnpm tauri build --no-bundle`、热替换部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`xmind-ui:verify-and-release`)**
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
