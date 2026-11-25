# Technical Design: Xmind 工具系统全量交互与检查器闭环

## 1. 数据模型扩展 (`src/types/mindmap.ts`)
- `MindMapCallout`: `offsetX?: number`, `offsetY?: number`
- `MindMapRelationship`: `control2Offset?: { dx: number; dy: number }`, `dashed?: boolean`, `arrowStart?: 'arrow' | 'none'`, `arrowEnd?: 'arrow' | 'none'`, `sourceAnchor?: AnchorSide`, `targetAnchor?: AnchorSide`
- `MindMapNodeImage`: 沿用 `width` / `height`，支持角标拖动直接改写尺寸（限制 `[48, 36]` ~ `[320, 260]` 等比）。

## 2. 画布实时预览与零高频落盘 (`MindMapCanvas.tsx`)
所有高频拖拽交互均采用**局部预览 + `mouseup` 单次提交 (`commitUndo`)**模式，避免任何操作卡顿或刷爆撤销栈：
1. `relDragPreview`：`handle` 拖动 C1 / C2 时按三次贝塞尔预览；拖动端点时实时显示虚线与命中目标高亮框；
2. `zoneDragPreview`：移动或 8 向拉伸时局部预览矩形，松手统一提交；
3. `calloutDragPreview`：围绕宿主移动 `(offsetX, offsetY)`，尾尖在画布动态连向宿主边界最近点；
4. `imgResizePreview`：节点图片右下角等比缩放实时预览，松手落盘。

## 3. UI 净化与闭环协同
- **彻底去 `#` 化**：卡片、`MindMapPopovers`、`MindMapStylePanel` 与 `MindMapView.collectMatchingNodeIds` 全面支持无 `#` 标签（仅兼容手动输入前缀 `#tag` 过滤）。
- **检查器全覆盖**：`MindMapStylePanel` 支持 Node（含 Labels 区块）、Relationship（曲线/直线、虚实线、无/单/双箭头、重置弧度、删除）、Boundary（标题、虚实线、颜色、删除）、Zone（标题、W/H 数值、颜色、删除）、**Callout（标题、背景/边框/文字色、复位、删除）**。
- **独立上下文菜单**：右键联系线/分区框/外框/标注气泡提供对应编辑与删除菜单项。
