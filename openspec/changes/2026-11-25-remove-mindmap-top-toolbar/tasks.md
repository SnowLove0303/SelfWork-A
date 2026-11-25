# Tasks: 移除思维导图画布顶部冗余功能区 UI

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 在 `MindMapView.tsx` 移除 `<MindMapToolbar>` 与 `<MindMapIOModal>` 挂载，接入 `Ctrl+0` 重置居中并删除冗余 `MindMapToolbar.tsx` (`mindmap:remove-top-toolbar`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 2: 全量构建、热替换部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`mindmap:remove-toolbar-release`)**
  - **实测验证**: `pnpm check` Exit 0、`pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
