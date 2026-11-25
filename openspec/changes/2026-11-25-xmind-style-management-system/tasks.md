# Tasks: Xmind 全量样式管理系统与上下文条件检查器 (`2026-11-25-xmind-style-management-system`)

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 升级 `src/types/mindmap.ts`、新建纯样式引擎 `src/components/mindmap/styleEngine.ts` 与升级 `layout.ts` + 单元测试 (`style:engine-and-layout`)**
  - **范围**: 扩展所有样式模型字段；编写 4 级样式继承、快速样式、格式刷抽取、同级/同层级同步、自定义主题保存纯函数；`layout.ts` 支持 `compactLayout`、有效字体尺寸测算、多样式概要括号路径与分支线样式透传；在 `scripts/mindmap-treeOps.test.mjs` 增补完整单元测试。
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 2: 升级 `MindMapCanvas.tsx` 渲染所有主题造型/分支/文本与交互式概要括号选中 (`style:canvas-rendering`)**
  - **范围**: 渲染 7 种主题形状（含 `underline` / `none` / `parallelogram` / `diamond`）、投影与边框线型粗细、5 种字体族/删除线/下划线/对齐、`taperedBranch` 渐细线与分支覆写、可点击选中概要括号 `onSelectSummary`，以及联系/外框标题样式/标注造型/分区虚实填充增强渲染。
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 3: 全面重构 `MindMapStylePanel.tsx`、接线 `MindMapView.tsx` 与 `MindMapContextMenu.tsx` 条件菜单 (`style:conditional-inspector`)**
  - **范围**: 实现完整上下文条件检查器路由（概要、联系、外框、标注、分区、多选主题批量模式、单节点按角色与已附着媒体条件显隐、画布/全局主题与自定义主题保存）；在 `MindMapView.tsx` 接入 `copiedStyle` + `Ctrl+Alt+C`/`Ctrl+Alt+V`、`selectedSummaryRef`、`compactLayout`/`taperedBranch`/`globalFontFamily` 等状态与右键菜单。
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 4: 生产编译 `pnpm build` & `pnpm tauri build --no-bundle`、热部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`style:verify-and-release`)**
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
