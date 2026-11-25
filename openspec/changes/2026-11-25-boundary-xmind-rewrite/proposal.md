# Proposal: 对标 Xmind 全面重写外框（Boundary）功能与交互系统 (`2026-11-25-boundary-xmind-rewrite`)

## 1. 需求零损耗 1:1 对账矩阵 (Spec-Kit RTM)

| RTM ID | 体验痛点拆解 | 因果根因诊断 | 重写目标 |
| :--- | :--- | :--- | :--- |
| **REQ-BND-01** | 框选子树套娃多框、创建后无法拖动调整涵盖节点范围 | `[Root Source]` [`treeOps.ts`](file:///F:/App%20Location/SelfWork/src/components/mindmap/treeOps.ts#L274-L335) `applyInsertBoundary` 未过滤选中集内已被祖先覆盖的后代节点；[`MindMapCanvas.tsx`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L873-L945) 外框无任何上下范围调节控制柄 | ① 插入前先执行祖先覆盖去重（选中父分支+子节点仅生成单一外框）；② 选中 `'children'` 外框时呈现上下范围拖拽手柄，拖动实时吸附目标同级分支区间 `[rangeStart..rangeEnd]` 预览并在松手时单步提交（可撤销） |
| **REQ-BND-02** | 外框难以命中、无标题引导与快捷键直编 | `[State Transition]` 新建外框 `title` 为空时画布零视觉入口；[`MindMapView.tsx`](file:///F:/App%20Location/SelfWork/src/components/MindMapView.tsx#L1450-L1620) 未给选中外框映射 `Enter`/`Space` 快捷键 | 边框悬停高亮反馈；选中无标题外框展示轻量 `+ 标题` 快捷胶囊；支持双击顶边/标题牌、点击 `+ 标题` 或选中后按 `Enter`/`Space` 就地编辑标题，支持外框选中快捷删框 |
| **REQ-BND-03** | 外框造型样式简陋（缺波浪云朵、线宽、点线与独立填充） | `[Root Source]` [`mindmap.ts`](file:///F:/App%20Location/SelfWork/src/types/mindmap.ts#L130-L139) 与 [`MindMapStylePanel.tsx`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapStylePanel.tsx#L366-L445) 仅支持 `dashed` 与 6 色绑定 | 扩展 `shape`（`rounded`/`rect`/`pill`/`cloud` 云朵波浪路径）、`lineStyle`（`dashed`/`dotted`/`solid`）、`lineWidth`（1.5/2/3）与独立边框/填充背景色（含无填充）及 4 套一键视觉风格预设 |
| **REQ-BND-04** | 外框边框穿过概要括号或压住上方兄弟节点 | `[Root Source]` [`layout.ts`](file:///F:/App%20Location/SelfWork/src/components/mindmap/layout.ts#L311-L412) 先排概要后排外框，导致概要括号被外框横切 | 调整 `decorateTreesWithOverlays` 为先算外框再算概要，同范围存在外框时概要括号自动外移 `BOUNDARY_PAD + 6px` 干净包裹 |
