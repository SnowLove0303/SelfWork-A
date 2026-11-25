# Tasks: 全量实装 Xmind 逆向核心导图功能体系

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 扩展 `src/types/mindmap.ts` 全量数据契约，编写 `src/components/mindmap/treeOps.ts` 纯函数引擎与核心逻辑自测脚本 (`xmind:types-and-tree-ops`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` & `pnpm check` Exit 0。

- [x] **Task 2: 在 `MindMapView.tsx` 与 `MindMapCanvas.tsx` 实装多选 (`Shift+Click` / `Shift+拖拽框选`) 与文档级快照 Undo/Redo 底座 (`xmind:multi-select-and-snapshot-undo`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 3: 实装 联系/关联线 (`Relationship`) 三态创建状态机、可拖动控制柄、标签编辑与曲线/直线渲染 (`xmind:relationship`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 4: 实装 `layout.ts` 与 `MindMapCanvas.tsx` 概要 (`Summary`) 括号与递归子树布局、外框 (`Boundary`) 包围盒及属性编辑 (`xmind:summary-and-boundary`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 5: 实装 自由主题 (`Floating Topic`)、标注气泡 (`Callout`) 与 画布分区框 (`Zone`) 创建、拖拽移动/缩放与删除 (`xmind:floating-callout-zone`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 6: 新建 `MindMapPopovers.tsx`，实装 笔记 (`Notes` F4)、自由标签 (`Label` F3 与点击过滤) 及 主题内链 (`Topic Link`) 跳焦 (`xmind:notes-labels-topiclink`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 7: 实装 轻量 `To-Do` 复选框（含父级完成度汇总）、`Ctrl+1..7` 优先级与 `Task` 任务面板/浮层（日期/进度/负责人）(`xmind:todo-and-task`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 8: 实装 本地图片 (`Image`)、KaTeX 公式 (`Equation`) 与 本地附件 (`Attachment`) 节点渲染及 `getNodeDimensions` 自适应尺寸 (`xmind:image-equation-attachment`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 9: 全面收口 `MindMapContextMenu.tsx`（节点+空白画布分组菜单）、`MindMapStylePanel.tsx`（多对象属性编辑）与 `MindMapIOModal.tsx` 导出适配 (`xmind:menus-panel-io-sync`)**
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 10: 全量回归测试、静态零警告扫描、独立审计与 `pnpm tauri build --no-bundle` 编译热部署上线 (`xmind:verify-and-release`)**
  - **实测验证**: `node scripts/mindmap-treeOps.test.mjs` (`15 passed, 0 failed`)、`pnpm check` Exit 0、`pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0、`MindMapEmbedBlock` 兼容无报错，热部署 `SelfWork.exe` 并 Git 提交存档。
