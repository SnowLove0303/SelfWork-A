# Proposal: 根治导图拖动父子连线断层与高延迟 (`2026-11-25-rigid-gpu-tree-drag`)

## 1. 需求零损耗 1:1 对账矩阵 (Spec-Kit RTM)

| RTM ID | 原始用户指令要点 | 因果根因诊断 | 预期目标 |
| :--- | :--- | :--- | :--- |
| **REQ-RIGID-01** | `1. 父子级、线均出现断层` | `[Root Source]` [`MindMapCanvas.tsx`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L1628) 中每个 `NodeCardItem` 挂载 `transition-all duration-150`，导致卡片 `left`/`top` 被浏览器强行插值缓动 150ms，而 SVG `<path>` 分支线 `d` 瞬时跳变，造成父节点、子节点与连线完全撕裂脱节；且 [`MindMapCanvas.tsx`](file:///F:/App%20Location/SelfWork/src/components/mindmap/MindMapCanvas.tsx#L232-L239) 使用 `useEffect + setState` 异步滞后一帧更新布局，并与外围要素分开渲染 | ① `NodeCardItem` 剥离坐标位置过渡动画（改为仅颜色渐变 `transition-colors duration-150`）；② 改用同步 `useMemo` 计算布局消除异步帧差；③ 将主树（中心父级、全量子孙卡片、分支连线、概要、外框、主树标注）及每棵自由主题子树各自收拢至独立刚体容器，拖动期间通过统一 `translate3d(dx, dy, 0)` 合成层刚性平移，实现零像素断层 |
| **REQ-RIGID-02** | `2. 拖动延迟太高` | `[State Transition]` 拖动期间每移动 1 像素就调用 [`MindMapView.tsx`](file:///F:/App%20Location/SelfWork/src/components/MindMapView.tsx#L976-L1005) 的 `setStorage` 触发整应用顶层重渲染、整棵树坐标重排版、`localStorage` 节流器重调度与全量 DOM/SVG `d` 属性重绘，引发严重主线程卡顿与 150ms 滞后感 | 拖动期间零 `setStorage`、零 `layoutTreeSubtree` 重算、零节点卡片重排，仅更新 `MindMapCanvas` 内单一 `translate3d` 刚体变换偏移；跨树关联线按同帧位移同步端点；松手瞬间一次性提交最终坐标并压入 1 条撤销快照，实现顺滑零滞后跟手体验 |
