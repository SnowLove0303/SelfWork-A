# Proposal: 修正思维导图左键框选与画布拖拽交互分工 (`2026-11-25-fix-canvas-marquee-and-pan`)

## 1. 需求零损耗 1:1 对账矩阵 (Spec-Kit RTM)

| RTM ID | 原始用户指令要点 | 因果根因诊断 | 预期目标 |
| :--- | :--- | :--- | :--- |
| **REQ-SEL-01** | 「左键直接就是全画布拖拽」修正选取/拖拽的对象与触发范围 | `[Root Source]` [`MindMapCanvas.tsx`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L600-L623) 的 `handleMouseDownOnCanvas` 仅在按住 `e.shiftKey` 时启动框选矩形，默认左键直接激活 `isDraggingCanvasRef` 全画布平移；且 [`Zone`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L695-L727) / [`Boundary`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L776-L809) 内部整块响应区阻塞内部空白起手框选 | 空白画布 **左键拖拽** 成为默认矩形框选；画布平移映射至 **右键拖拽 / 中键拖拽 / `Alt+左键拖拽`**；分区框与外框内部透明区域透传框选起手 |
| **REQ-SEL-02** | 「导致无法进行部分选中并使用相关功能（如摘要）」恢复局部多选与摘要触发链路 | `[State Transition]` [`MindMapCanvas.tsx`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L536-L558) 框选结束判定 `x2 - x1 > 6 && y2 - y1 > 6` 错误要求水平与垂直同时超阈值，竖向长条框选连续兄弟节点易静默失败；同时缺少框选过程实时预览高亮、空白短击清空选区与累加修饰键合并；[`MindMapView.tsx`](file:///F:/App%20Location/SelfWork/src/components/MindMapView.tsx#L1700-L1702) 的 `canSummary` 仅检查首节点 `selectedNode` 而非多选交集可用性 | 使用欧氏阈值 `Math.hypot(dx, dy) > 5` 支持任意纵横比框选，支持拖拽期实时待选高亮与 `Shift/Ctrl` 加选、空白单击清空选区；`canSummary` / `canBoundary` 按真实选中非根节点序列启用，选中局部兄弟节点后立即可插入概要（摘要）与外框 |
