# Technical Design: 主思维导图本体整体移动架构

## 1. 数据流与坐标变换设计

```mermaid
flowchart LR
  Drag["Main Root Drag (dx/zoom, dy/zoom)"] -->|mousemove preview| Live["update document.rootOffset (no Undo push)"]
  Live --> Layout["calculateFullDocumentLayout (main tree += rootOffset; floating/zones unchanged)"]
  Layout --> Render["SVG connections / boundaries / summaries / callouts / relationships re-anchor 1:1"]
  Drag -->|mouseup commit| Undo["push 1 snapshot (prev rootOffset) -> undoStackRef"]
```

## 2. 关键不变量
1. **单棵主树刚体位移**：平移量在 `layoutTreeSubtree` 起点统一叠加 `ox/oy`，因此 `connections`、`summaries`、`boundaries`、`callouts`、`relationships`、`bounds` 天然 100% 保持几何一致，没有任何局部坐标补丁或漂移风险。
2. **背景 / 自由主题 / 分区完全静止**：`pan` 与 `floatingTopics` / `zones` 不随 `rootOffset` 改变，用户可直观地把主思维导图拖入某个分区框中或调整其与自由主题之间的空间位置。
3. **撤销栈洁净**：拖拽中间帧仅做状态预览，仅在松手 `mouseup` 且坐标实际发生变化时推入 1 条历史快照，`Ctrl+Z` 一键回到原位。
4. **节点职责互不混淆**：
   - `depth === 0 && !isFloatingRoot && !isSummaryTopic`（中心父级）→ 整棵主图本体平移；
   - `isFloatingRoot` → 自由主题整棵子树平移；
   - `depth > 0 && !isFloatingRoot && !isSummaryTopic` → 子分支顺序调整或改挂父节点；
   - `Right/Middle/Alt+Left Drag` → 全画布视野平移；
   - `Left Drag`（空白区）→ 矩形框选多选。
