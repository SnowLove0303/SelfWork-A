# Design Doc: MindMap Tidy Alignment & Xmind-Style Branch Curves

## 1. 垂直对齐核心算法重构（消灭单分支 3px / 多层偏斜）
原 `layoutTreeSubtree` 直接使用 `totalSubtreeHeight = max(height, childrenHeightSum)` 放置 `nodeY` 却从 `startY` 直接放置 `childY`，导致凡是 `height > childrenHeightSum`（单分支、或父节点含图/标签/大字号）全部发生子节点上偏。

**新算法（Bottom-Up Center Anchor & Shift）**：
1. 若无子节点或已折叠：返回 `height`，`nodeY = startY`。
2. 若有子节点：先以相对零点 `cursor = 0` 递归/累加排布各子节点并平移其各自子树偏移，记录每个直接子节点布局后的中心相对纵坐标 `childCenterRelY`；
3. 计算父节点目标锚定中心：`anchorRelY = (firstChildCenterRelY + lastChildCenterRelY) / 2`（单个子节点时即等于该子节点精确中心！）；
4. 计算父节点相对顶部 `parentRelY = anchorRelY - height / 2`；
5. 取全局最小上界 `minRelY = Math.min(0, parentRelY)`，并将整个子块整体下移 `shiftY = startY - minRelY`；则：
   - 父节点最终 `y = startY + parentRelY - minRelY`；
   - 所有子节点及后代整体平移 `shiftY`（保证单分支下 `parentCenterY === childCenterY` 绝对精确为 `0`！）；
   - 该子树对外汇报真实总高度 `Math.max(childrenBottomRel, parentRelY + height) - minRelY`，与外框/概要/紧凑布局无缝兼容！
6. **`calculateBothLayout` 双向平衡对称对齐**：
   - 左右两侧子分支各自用同一中心锚定法分别独立排布；
   - 当存在右侧或左侧单边时直接以该侧首末主分支中点对齐 `root`；双边并存时取双侧高度容器居中且分别校验单边仅 1 节点时的水平齐平。

## 2. 连线几何与造型锚点
- **锚点计算**：
  - `getBranchAnchorY(nodeLayout)`: 若 `nodeLayout.node.style?.shape === 'underline'`，返回 `nodeLayout.y + nodeLayout.height - 1`；否则返回 `nodeLayout.y + nodeLayout.height / 2`（并在单边居中计算中使标准框与下划线都能精准衔接）。
- **`buildBranchPath(startX, startY, endX, endY, branchStyle, isDepthOne)`**：
  - 当 `Math.abs(endY - startY) < 0.5`：`M ${startX} ${startY} L ${endX} ${startY}`（绝对纯平零弯折）。
  - `straight`：`M ${startX} ${startY} L ${endX} ${endY}`。
  - `elbow`：使用 `midX = startX + (endX - startX) * 0.42` 与自适应圆角半径 `r = Math.min(10, Math.abs(dy) / 2, Math.abs(dx) * 0.25)` 生成带 `Q` 圆角的现代折线。
  - `curve`：针对多子分叉引入自然主干顺出控制点（`c1x = startX + dx * (isDepthOne ? 0.35 : 0.48)`, `c2x = endX - dx * 0.48`），并在分支末端平滑水平切入节点边框。
- **`MindMapCanvas.tsx` 渲染对齐**：
  - 渐细带 `ribbonD` 复用同一 `startAnchorY` / `endAnchorY`；
  - 默认线宽分级（未显式覆写时）：选中关联高亮 `2.5px`，否则 `isDepthOne ? 2.4 : depth === 2 ? 1.8 : 1.4`。
