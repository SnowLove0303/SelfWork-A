# Tasks: Xmind 顶部胶囊工具全量深度重构 (`2026-11-25-xmind-tools-deep-redesign`)

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 升级 `src/types/mindmap.ts`、`src/components/mindmap/layout.ts`、`src/components/mindmap/treeOps.ts` 与单元测试（三次贝塞尔双控制点与箭头/锚点字段、Callout 自由偏移尾尖几何、多标签节点尺寸、纯逻辑测试）(`xmind-tools:model-layout`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 2: 升级 `src/components/mindmap/MindMapPopovers.tsx`、`MindMapStylePanel.tsx`、`MindMapContextMenu.tsx` 与 `MindMapFloatingToolbar.tsx`（去 `#` 标签与导图标签池复用、独立 `webLink` 弹窗、公式符号快输、Callout 专属检查器、Relationship 箭头虚实面板、Zone W/H 数值微调、辅助对象右键菜单与胶囊状态高亮）(`xmind-tools:popovers-inspector`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 3: 升级 `src/components/mindmap/MindMapCanvas.tsx` 与 `src/components/MindMapView.tsx`（Relationship C1/C2 手柄+端点改连、Zone 顶部抓手栏+8向缩放+随动自由主题、节点卡片无 `#` 可直删标签、Callout 自动编辑与拖拽偏移、Boundary 双击标题、图片角标缩放、自由主题防重叠错位）(`xmind-tools:canvas-interactions`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` Exit 0、`pnpm check` Exit 0。

- [x] **Task 4: 静态 UI 去噪审核、全量打包 `pnpm build` & `pnpm tauri build --no-bundle`、热替换部署 `SelfWork.exe`、VS Code 检阅与 Git 存档 (`xmind-tools:verify-and-release`)**
  - **实测验证**: `pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，进程存活，Git 提交。
