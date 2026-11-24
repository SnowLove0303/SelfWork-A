# Proposal: 补齐思维导图核心编辑工具与虚设控件闭环

## 1. 原始需求与事实指纹
> 算了，先不管Xmind了，先来补齐Selfwork中的思维导图编辑工具，你有什么想法，目前思维导图虽然有基本工具，但很多都是虚的

## 2. 1:1 需求物理对账矩阵 (RTM)

| 需求 ID | 需求名称 | 因果定位与实现落点 | 对应任务 |
| :--- | :--- | :--- | :--- |
| **REQ-01** | 虚设控件全面实装与假 Tab 收敛 | `[Root Source]` `src/types/mindmap.ts` 补齐 `MindMapNodeStyle`（`bold`/`italic`/`branchStyle`）与 `MindMapDocument`（`branchStyle`）；<br>`[State Transition]` `src/components/MindMapView.tsx` 接通 `MindMapIOModal` 挂载与文档级布局/配色/连线样式持久化同步，在 `layout.ts` 实现 `curve`/`elbow`/`straight` 连线与字号/标记联动自适应包围盒；<br>`[Consumer Sink]` `MindMapCanvas.tsx` 渲染加粗/斜体、`MindMapStylePanel.tsx` 移除禁用占位「演说」Tab 改为「样式 / 画布」双真实 Tab 并补齐文字颜色选择器 | Task 1, Task 2, Task 3, Task 4 |
| **REQ-02** | 画布视口缩放与包围盒真实居中 | `[Root Source]` `MindMapView.tsx` 托管 `zoom`（0.35–2.0）状态并绑定 `bounds` 动态居中算法；<br>`[State Transition]` `MindMapCanvas.tsx` 接入鼠标滚轮（锚定指针坐标平滑缩放）与点阵缩放联动；<br>`[Consumer Sink]` `MindMapToolbar.tsx` 展示紧凑缩放控制（`- / 100% / +`）并一键还原 | Task 5 |
| **REQ-03** | 节点右键菜单、Ctrl+F 搜索、拖拽重构、标记与链接、图片文件导出 | `[Root Source]` `MindMapView.tsx` 新增树结构重挂载防环辅助函数、`markers`/`link` 更新与搜索展开状态；<br>`[State Transition]` `MindMapCanvas.tsx` 实装节点右键上下文菜单、子树拖拽重挂载/同级插序（根禁止、环路拦截）、渲染状态标记与可点击链接徽章；`MindMapIOModal.tsx` 补齐 `.md`/`.json`/`.svg`/`.png` 文件导出；<br>`[Consumer Sink]` 新增紧凑节点右键菜单与 `Ctrl+F` 搜索定位浮层，样式面板提供高精简 `markers` 标签与 `link` 输入 | Task 6, Task 7, Task 8 |

## 3. 法定双清单（施工图纸审批边界）

### 拟变文件清单（门禁 2 获批后按单焦点任务逐项修改）
1. `src/types/mindmap.ts` — `[Root Source]` 扩展 `MindMapNodeStyle`（`bold`、`italic`）与 `MindMapDocument`（`branchStyle`、`canvasBg`）及预设标记常量。
2. `src/components/mindmap/layout.ts` — `[State Transition]` 节点尺寸 `getNodeDimensions` 联动 `fontSize`/`bold`/`markers`/`link`；`calculateMindMapLayout` 与 `calculateBothLayout` 支持 `curve` / `elbow` / `straight` 三种连线路径生成。
3. `src/components/mindmap/MindMapCanvas.tsx` — `[Consumer Sink]` 渲染 `bold`/`italic`/`markers`/`link`、接入光标锚定滚轮缩放、节点右键事件、节点拖拽换父/同级重排可视化指示、搜索高亮与自适应背景样式。
4. `src/components/mindmap/MindMapStylePanel.tsx` — `[Consumer Sink]` 移除禁用假 Tab「演说」，重构为「样式」（形状/填充/边框/文字色/字号/粗斜体/标记/链接）与「画布」（结构/连线/彩虹分支/主色/背景）双真实 Tab，遵循 `ui-ux-design-engineering` 少字去噪规范。
5. `src/components/mindmap/MindMapToolbar.tsx` — `[Consumer Sink]` 接入搜索按钮（`Ctrl+F`）、缩放控制组（`- / 100% / +`）及有效「导入/导出」触发。
6. `src/components/mindmap/MindMapIOModal.tsx` — `[Consumer Sink]` 保留 Markdown/JSON 复制与导入，新增下载 `.md`、`.json`、`.svg` 与高清 `.png` 文件导出能力。
7. `src/components/MindMapView.tsx` — `[Root Source / State Transition]` 挂载 `MindMapIOModal`、托管 `zoom` 与文档级配置持久化同步、实现 `bounds` 真居中、拖拽防环重挂载、节点搜索（展开祖先并居中）、右键上下文菜单与简洁浮层。
8. （可选新增局部组件）`src/components/mindmap/MindMapContextMenu.tsx` — 若 `MindMapView.tsx` 过长，拆分紧凑右键菜单独立组件以维持单文件高内聚。

### 保持现状承诺清单 (Leave-as-is)
1. **文档内嵌导图兼容隔离**：`src/components/docs/editor/MindMapEmbedBlock.tsx` 调用 `<MindMapCanvas>` 的既有接口保持 100% 向后兼容（新增 props 均设为可选），不篡改文档内嵌导图现有交互逻辑。
2. **存储服务引擎**：`src/services/db.ts` 与 Rust 后端 SQLite 读写接口保持现状（仅利用现有 JSON 序列化字段扩展，不更改存储 Key 或 DB Schema）。
3. **分区大盘与回收站**：`src/components/mindmap/MindMapPartitionView.tsx` 既有分区管理、软删除与回收站逻辑保持不变。
4. **其他工作台模块**：快速启动器、文档编辑器、任务备忘录、数据库视图等非思维导图模块严格不触碰。
