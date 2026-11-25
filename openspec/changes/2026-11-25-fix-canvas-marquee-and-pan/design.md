# Technical Design: 左键框选 / 右中键平移分离与多选交互修复

## 1. 状态与手势因果流

```mermaid
flowchart TD
  Down["Canvas onMouseDown"] -->|e.button === 1 OR rightDrag candidate OR Alt+Left| PanMode["panDragRef / isDraggingCanvasRef (cursor-grabbing)"]
  Down -->|e.button === 0 on Zone header/edges| ZoneDrag["zoneDragRef (move/resize)"]
  Down -->|e.button === 0 on NodeCard| NodeDrag["nodeDragCandidateRef (>=6px reparent/float)"]
  Down -->|e.button === 0 on Canvas/Zone interior| MarqueeStart["marqueeRef (startX, startY, additiveModifier)"]

  PanMode -->|move > 5px on RightBtn| SuppressCtx["didRightPanRef = true (suppress contextmenu)"]
  MarqueeStart -->|move| MarqueePreview["update marqueeBox + compute live previewSet"]
  MarqueePreview -->|mouseup & hypot > 5| CommitHits["intersect layouts -> onSelectNodes(hits / merged)"]
  MarqueePreview -->|mouseup & hypot <= 5 & !additive| ClearSel["onClearSelection()"]
```

## 2. 关键技术设计要点
1. **画布容器光标修正**：移除常态 `cursor-grab`（该样式误导用户以为左键是抓手拖动），常态改为 `cursor-default`，仅在真正进入画布平移拖拽（中键/右键/`Alt+左键`）时动态切换 `cursor-grabbing`。
2. **右键拖拽防误弹菜单机制**：记录 `rightPanCandidateRef = { startX, startY, active }`；鼠标移动超 `5px` 即切换 `active = true` 进入平移并标记 `didRightPanRef.current = true`；随后的 `onContextMenu` 消费并重置该标记，原地右键点击（`active === false`）零影响弹出菜单。
3. **框选实时高亮**：通过 `useMemo` 在 `marqueeBox` 非空时计算当前相交的 `NodeLayout` ID 集合 `marqueePreviewSet`，并入 `NodeCardItem` 的高亮判定，拖拽过程中即刻看到将被选中的局部节点。
4. **局部多选与摘要联动**：修正 `MindMapView.tsx` 中 `canSummary` 判定，基于 `selectedIds` 过滤出的非主图根、非概要节点集合决定启用态；同时新增 `onClearSelection` 清空节点与辅助对象选中态。
5. **纯逻辑可测性扩展**：在 `treeOps.ts` 或测试中保持 `applyInsertSummary` 契约不动，但在 UI 交互层确保 marquee 选中「分支1 + 分支2」能直接激活并插入「概要（摘要）」。
