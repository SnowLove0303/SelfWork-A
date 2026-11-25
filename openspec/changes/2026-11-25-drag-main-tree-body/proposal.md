# Proposal: 开放思维导图本体（中心父级）整树画布拖拽 (`2026-11-25-drag-main-tree-body`)

## 1. 需求零损耗 1:1 对账矩阵 (Spec-Kit RTM)

| RTM ID | 原始用户指令要点 | 因果根因诊断 | 预期目标 |
| :--- | :--- | :--- | :--- |
| **REQ-BODY-01** | 「我要拖动思维导图本体（不是画布）」「选中父级后好像无法拖动啊」 | `[Root Source]` [`layout.ts`](file:///F:/App%20Location/SelfWork/src/components/mindmap/layout.ts#L456-L590) 硬编码主图起点坐标（右向 `80, 80` / 双向 `480, 80`），且 [`MindMapCanvas.tsx`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L1047-L1096) 设置 `canDragTreeNode = layout.depth > 0`，导致主图中心父级主题完全无 `onStartNodeDrag` 拖拽处理器 | 为文档与快照模型增加 `rootOffset?: { x; y }`，并在排版引擎统一叠加；允许左键按住主图中心父级拖动 `>= 6px` 后实时整体平移整棵主树（连同子节点、分支线、概要、外框与标注），保持背景网格、自由主题与分区框在原有画布坐标静止；支持单次 `Ctrl+Z`/`Ctrl+Y` 撤销还原、居中聚焦新位置及持久化 |
| **REQ-BODY-02** | 「导图本体拖拽」与框选、画布平移、分支重构及编辑划选共融 | `[State Transition]` 中心父级 `onMouseDown` 需同时防冒泡（不误触框选）、区别文本编辑态与拖拽态，并与子节点重排/自由主题平移及右/中/`Alt+左` 画布平移正交共存 | 编辑态拖拽文字不触发移动；单击中心父级仅选中、拖动 `<6px` 不产生位移；正式拖拽时切换 `grabbing` 手型并在落定后维持中心父级选中态 |
