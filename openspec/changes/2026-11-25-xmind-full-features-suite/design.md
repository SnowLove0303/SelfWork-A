# Design: Xmind 全量导图功能引擎架构

## 1. 核心数据与几何引擎拓扑

```mermaid
flowchart TB
  Doc["MindMapDocument (root + relationships + floatingTopics + zones)"] --> Snapshot["MindMapHistorySnapshot (整图 Undo/Redo)"]
  Doc --> Layout["layout.ts (双轨布局引擎)"]
  Layout --> MainTree["主树 + Summary 括号/递归子树 + Boundary 包围盒"]
  Layout --> FloatTrees["FloatingTopics 独立自由位置子树"]
  Layout --> MetaSlots["Callouts / Labels / Images / Equations / Todos"]
  MainTree & FloatTrees --> Canvas["MindMapCanvas (SVG层 + Card层 + Marquee层 + Drag层)"]
  Canvas --> Popovers["MindMapPopovers (F4 Notes / F3 Labels / TopicLink / Equation / Task)"]
  Canvas --> CtxMenu["MindMapContextMenu (节点菜单 + 画布空白菜单)"]
```

## 2. 关键技术方案与承重墙

### 2.1 纯函数领域层抽离 (`src/components/mindmap/treeOps.ts`)
为满足 Ps-openspec L1 状态合法性建模与 L4 自动化单测验证，将复杂树与区间算法全部沉淀到零 React 依赖的 `treeOps.ts`：
- `findNodeInDocument(doc, id)`：统一穿透主树 `root`、各节点 `summaries[].topic` 以及所有 `floatingTopics[].node`（返回节点、父节点及所属树上下文 `{ scope: 'root' | 'floating' | 'summary', containerId }`）；
- `groupContiguousSiblingRanges(treeRoot, selectedIds)`：精准还原 Xmind `wA` 算法，仅归并同一父节点下下标连续的 `Attached` 子节点，自动拆分不连续分段；
- `applyInsertSummary` / `applyInsertBoundary` / `applyReparentNode` / `applyCreateRelationship`：内置环路检查、防自环、防重复摘要区间、防向概要或自由根再套概要等全部不变量校验，非法输入返回 `{ ok: false, reason }`（禁止静默捏造）。

### 2.2 布局引擎分层 (`src/components/mindmap/layout.ts`)
- 保持 `calculateMindMapLayout(root, opts)` / `calculateBothLayout(root, opts)` 对 `MindMapEmbedBlock.tsx` 完全向后兼容；
- 新增 `calculateFullDocumentLayout(doc)`：
  1. 计算主树布局（含 `summaries`：在覆盖区间 `[rangeStart..rangeEnd]` 子树包围盒最外侧偏移 `SUMMARY_GAP` 绘制 `}` 大括号路径，将 `summary.topic` 放在括号尖端并递归布局其子分支；在双向布局下支持左/右侧自适应镜像）；
  2. 基于主树节点/区间矩形计算 `boundaries` 的并集带边距矩形 `BoundaryLayout[]`；
  3. 逐一布局每个 `floatingTopics` 独立子树（以其 `(x, y)` 为根起点，独立计算连接线并并入全图 `bounds`）；
  4. 为所有带有 `callouts` 的节点定位外挂 `CalloutLayout[]`。

### 2.3 交互无顶栏快捷键与浮层协同
- 快捷键绑定遵循“输入框焦点放行”（输入状态下仅放行 `Escape` 提交/关闭与模态自身快捷键）：
  - `Ctrl+L`：联系/关联线（支持三态会话）
  - `Ctrl+]`：概要（自动归并多选连续兄弟）
  - `Ctrl+B`：外框（自动判断区间/子树模式）
  - `Alt+C`：标注气泡
  - `Ctrl+Shift+F` / 空白处双击：自由主题
  - `F4`：笔记浮层（支持 Markdown 原文编辑 + 预览）
  - `F3`：自由标签气泡编辑器
  - `Ctrl+T`：切换 To-Do 复选框；`Shift+T`：任务属性浮层/面板；`Ctrl+1..7`：快捷优先级 1–7
  - `Ctrl+Shift+K`：主题内链 / 链接弹窗
  - `Ctrl+0`：重置 100% 缩放并包围盒居中；`Shift+鼠标拖拽`：框选多节点。
