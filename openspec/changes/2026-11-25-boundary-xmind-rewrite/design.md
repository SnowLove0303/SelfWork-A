# Technical Design: 外框（Boundary）重构技术设计

## 1. 排版顺序与概要外移避让 (`layout.ts`)
- 在 `decorateTreesWithOverlays` 内，外框先于概要计算。如果某节点的概要 `[s.rangeStart..s.rangeEnd]` 与该节点 `boundaries` 中任意 `'children'` 区间 `[b.rangeStart..b.rangeEnd]` 存在交集，将该概要的括号 `bx` 向外侧额外偏移 `BOUNDARY_PAD + 6`（约 `20px`），使其自然包在外框边线外缘，不再穿框打架。
- 抽取纯函数 `buildCloudBoundaryPath(w: number, h: number): string`：沿顺时针围绕矩形周长按固定步距生成向外凸出的二次贝塞尔波浪弧 `Q`，闭合形成 Xmind 经典云朵外框 SVG 轮廓，并在 `layout.test` / `mindmap-treeOps.test.mjs` 做确定性几何测试。

## 2. 画布外框范围拖拽 (`MindMapCanvas.tsx`)
- 状态 `boundaryRangeDragRef` + `boundaryRangePreview`：记录 `hostNodeId`, `boundaryId`, `handle: 'start' | 'end'`, `origStart`, `origEnd`, `childOrderIds`, `lastStart`, `lastEnd`。
- `mousemove` 按指针 `cy` 对 `hostNode.children` 各自布局 `[y, y+height]` 中心点比对确定目标索引，钳制约束保证 `start <= end`，计算合并包围框渲染实时虚线蓝框预览；`mouseup` 若区间改变调用一次 `onUpdateBoundary`，自动压入 1 条撤销记录。

## 3. 造型预设与快捷衍生 (`MindMapStylePanel.tsx` & `MindMapView.tsx`)
- 4 个外观预设（虚线天空蓝 / 云朵暖黄 / 实线极简灰 / 警示红框）。
- 检查器附带「为此外框范围添加概要」按钮（通过 `applyInsertSummary` 在同一 `[rangeStart..rangeEnd]` 上衍生概要）。
- `MindMapView` 键盘分发：当无文本焦点且 `selectedBoundaryRef` 命中时，按 `Enter` 或 `Space` 唤醒画布上该外框的就地标题输入框（`autoEditBoundaryKey`）。
