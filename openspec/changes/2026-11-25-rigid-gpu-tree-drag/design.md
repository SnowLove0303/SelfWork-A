# Technical Design: GPU 合成层刚体容器 + 同步布局架构

## 1. 分层渲染与零卡顿数据流

```mermaid
flowchart TB
  Canvas["MindMapCanvas (sync useMemo layoutResult)"] --> Zones["Layer 1: Zones 分区框"]
  Canvas --> MainWrap["Layer 2: Main Tree Rigid Group (style: translate3d(mainDragDelta))"]
  MainWrap --> MainBnd["主树 Boundaries"]
  MainWrap --> MainSVG["主树 SVG (Connections / Summaries / Callout Tails)"]
  MainWrap --> MainNodes["主树 NodeCardItem 列表 (transition-colors only)"]
  MainWrap --> MainCallouts["主树 Callouts"]

  Canvas --> FloatWrap["Layer 3: Per-Floating-Tree Rigid Group (style: translate3d(floatingDragDelta))"]
  FloatWrap --> FloatSub["自由树 Boundaries / SVG / Nodes / Callouts"]

  Canvas --> RelSVG["Layer 4: Cross-Tree Relationships SVG (live src/dst offset delta) + Marquee"]
```

## 2. 为何能 100% 根治「断层」与「高延迟」
1. **断层 100% 物理清零**：
   - 主树内父节点、全部子节点、分支线、概要、外框、标注共处同一个 DOM/SVG 合图层容器 `MainWrap` 内。移动时只改变这 **1 个容器的 `transform: translate3d(...)`**，它们彼此之间的相对距离在渲染管线里连 `0.001px` 都不变。
   - 移除 `NodeCardItem` 上的 `transition-all duration-150`（改为 `transition-colors duration-150`），根除卡片坐标缓动追赶连线 `d` 的结构性断层。
2. **延迟 100% 物理清零**：
   - 拖动过程中不触发 `setStorage`、不触发 `MindMapView` 顶层全量重绘、不重跑 `calculateFullDocumentLayout`、不重启 `localStorage` 300ms 持久化计时器。
   - `layoutResult` 改为同步 `useMemo`，松手瞬间清除 `mainDragDelta` 与提交 `rootOffset` 同帧合流，零闪屏、零回弹。
