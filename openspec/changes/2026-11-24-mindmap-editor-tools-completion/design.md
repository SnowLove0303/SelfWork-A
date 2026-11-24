# Design: 思维导图编辑工具补齐架构方案

## 1. 模块边界与因果拓扑

```mermaid
flowchart LR
  User["用户交互 (键盘/鼠标/右键/滚轮/拖拽)"] --> View["MindMapView (状态总线与撤销栈)"]
  View -->|"文档级配置 + 树数据"| DB["db.ts / SQLite (MindMapStorageData)"]
  View --> Toolbar["MindMapToolbar (结构/缩放/搜索/IO)"]
  View --> Canvas["MindMapCanvas (纯渲染/平移缩放/拖拽命中)"]
  View --> StylePanel["MindMapStylePanel (样式/画布 双真Tab)"]
  View --> IOModal["MindMapIOModal (MD/JSON导入 + MD/JSON/SVG/PNG导出)"]
  Canvas -->|"传入 branchStyle + 节点style/markers"| Layout["layout.ts (纯几何引擎)"]
  Embed["MindMapEmbedBlock (文档内嵌块)"] -.->|"向后兼容既有可选props"| Canvas
```

## 2. 核心设计决策

### 2.1 类型安全与样式承重墙 (`src/types/mindmap.ts` & `layout.ts`)
- 彻底消除 `MindMapStylePanel.tsx` 里的 `as Partial<MindMapNodeStyle>` 强制转型：
  - `MindMapNodeStyle` 显式增加 `bold?: boolean`、`italic?: boolean`；
  - 新增 `MindMapBranchStyle = 'curve' | 'elbow' | 'straight'` 与 `MindMapCanvasBg = 'dots' | 'grid' | 'plain'`，挂入 `MindMapDocument`（`branchStyle?`、`canvasBg?`）；
  - `calculateMindMapLayout` 与 `calculateBothLayout` 新增可选参数 `options?: { branchStyle?: MindMapBranchStyle; rainbowColors?: string[] }`（保留旧参数签名兼容：支持传颜色数组或 options 对象，确保 `MindMapEmbedBlock` 零破坏）。
- 路径生成统一函数 `buildBranchPath(fromPt, toPt, branchStyle, isRight)`:
  - `curve`: 三次贝塞尔曲线；
  - `elbow`: 中点直角阶梯折线（`M sx sy H midX V ey H ex`）；
  - `straight`: 直线（`M sx sy L ex ey`）。
- 节点尺寸计算 `getNodeDimensions(node, depth)`:
  - 按 CJK 全角与 ASCII 半角区分估算宽度，按 `fontSize`（默认 root `14`、main `12`、leaf `12`）同比放大高度与内边距；
  - 当存在 `markers?.length` 或 `link` 时追加固定徽章宽度预留，杜绝截断或遮挡文字。

### 2.2 文档配置持久化与假 Tab 收敛
- `MindMapView` 切换/创建文档时，从 `activeDocument` 初始化/派生 `layout`、`branchStyle`、`rainbowBranch`、`branchColor`、`canvasBg`，更新时原子写入对应 `MindMapDocument` 并触发既有 300ms 防抖保存。
- `MindMapStylePanel` 删除永久禁用的 `'演说'` 占位 Tab，收敛为 **「样式」** 与 **「画布」** 两个真实 Tab：
  - 「样式」仅作用于当前选中节点（形状、填充色、边框色、文字色、字号/B/I、预设状态标记 `markers`、跳转链接 `link`、重置样式）；
  - 「画布」作用于整份导图文档（向右/双向、连线曲线/折线/直线、彩虹分支开关、分支主色、背景纹理点阵/网格/纯净）。

### 2.3 缩放、真居中与搜索定位 (`zoom` / `bounds` / `search`)
- **指针锚定缩放**：在 `MindMapCanvas` 容器上通过非被动 `wheel` 监听（当按住 `Ctrl`/`Meta` 或处于画布缩放操作时阻止默认页面缩放），计算鼠标相对容器左上角的局部坐标 `(mx, my)`，更新 `newZoom = clamp(zoom * factor, 0.35, 2.0)`，同时更新 `pan`：
  `pan' = m - (m - pan) * (newZoom / zoom)`。
- **包围盒真实居中**：读取 `canvasContainerRef` 尺寸 `(vw, vh)` 与 `layoutResultRef.current.bounds`，将包围盒中心 `(minX + width/2, minY + height/2)` 映射至 `(vw/2, vh/2)`；工具栏「居中」按钮实现真实视口居中，双击或点击适配可在需要时归位。
- **节点搜索 (`Ctrl+F`)**：树前序遍历收集所有匹配 `id[]`，跳转匹配项时若其任意祖先节点 `collapsed === true`，仅针对这些祖先展开（压栈或状态更新后重算布局），再计算该匹配节点在 `layoutResultRef.current.layouts` 中的中心坐标并平滑调整 `pan`。

### 2.4 拖拽重挂载与合法性守卫
- **状态机与环路守卫**：
  - 节点按下移动超过 `6px` 阈值才进入节点拖拽态（避免误触双击编辑或普通点击）；
  - 拖拽时记录 `draggedId` 与命中检测目标 `(targetId, dropZone: 'before' | 'inside' | 'after')`：
    - `isRoot` 节点不可拖拽；
    - `targetId === draggedId` 或 `isDescendant(draggedNode, targetId)` 直接拒绝高亮与落放（非法环路转移不可执行）；
  - 落放后执行纯函数 `reparentOrReorderTree(root, draggedId, targetId, dropZone)` 并压入 `undoStackRef`。

### 2.5 独立 SVG/PNG 导出引擎 (`MindMapIOModal.tsx`)
- 不引入重型 `html2canvas` 依赖；直接消费 `calculateMindMapLayout` / `calculateBothLayout` 产出的纯几何 `layouts` 与 `connections`，生成自包含标准 `<svg xmlns="http://www.w3.org/2000/svg">` 字符串（包含连线 `<path>`、圆角节点 `<rect>`、文本与标记色块），导出 `.svg` 或绘制到离线 2x `<canvas>` 导出高清 `.png` Blob。
