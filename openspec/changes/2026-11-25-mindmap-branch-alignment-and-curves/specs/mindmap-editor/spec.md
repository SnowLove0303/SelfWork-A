# Delta Spec: MindMap Branch Alignment & Curve Geometry (`2026-11-25-mindmap-branch-alignment-and-curves`)

## ADDED Requirements

### Requirement: REQ-BR-01 父子同轴水平绝对对齐
`layoutTreeSubtree` 与 `calculateBothLayout` MUST 基于已排布子节点的首末节点中心均值 `(firstChildCenterY + lastChildCenterY) / 2` 对齐父节点垂直中心；当单个子节点或整个子节点集高度小于父节点高度时，子节点集 MUST 同步向下平移以与父节点中心对齐，确保单子分支（及奇数同高分支中间子项）与父节点垂直中心 `y + height / 2` 差值严格等于 `0`。

#### Scenario: 中心主题挂载单个高度更小的子主题时完全水平对齐
- **WHEN** 中心主题高度为 `44px` 且仅挂载 1 个默认高度 `38px` 的一级子主题时
- **THEN** 中心主题中心纵坐标 `from.y + from.height / 2` 与子主题中心纵坐标 `to.y + to.height / 2` 严格相等（绝对误差 `< 0.01px`），二者连线呈现绝对纯平横线。

#### Scenario: 父节点附带图片或大字号导致高度大幅超过子节点时仍水平居中
- **WHEN** 父节点（含图片或标签）高度大于其全部子节点子树总高时
- **THEN** 子节点块整体居中于父节点，首个节点中心与父节点中心保持精确对齐，不发生贴顶偏斜。

### Requirement: REQ-BR-02 分支线型几何工艺升级（平直线 / 曲线 / 圆角折线 / 渐细带）
`buildBranchPath` 与 `MindMapCanvas.tsx` MUST 依据起止点坐标与线型配置渲染高品质分支线条：`Math.abs(endY - startY) < 0.5` 时直接生成纯水平线段；`elbow` 模式 MUST 在竖直转折角采用圆弧过渡（Quadratic rounded corners）；`curve` 与 `taperedBranch` 模式 MUST 保持起止端点与节点边缘光滑切线衔接。

#### Scenario: 圆角折线模式具备平滑拐角且水平线无弯曲
- **WHEN** 文档启用 `branchStyle = 'elbow'` 且存在上下偏置子分支时
- **THEN** SVG 路径包含圆角拐点指令 `Q` 并在接近子节点端保持水平切入；而同轴水平子分支渲染为笔直横线。

### Requirement: REQ-BR-03 特殊造型下划线基线锚定与层级线宽主次节奏
当父节点或子节点为 `underline` 造型时，连线端点纵坐标 MUST 锚定其底边线 `y + height - 1` 形成底座托举衔接；未显式覆写单支 `branchLineWidth` 时，一级主分支默认线宽 SHOULD 略高于二级及深层子分支以体现结构重心，且概要大括号与外框计算继续严格贴合对齐后的新坐标。

#### Scenario: 下划线造型子主题连线汇入底线
- **WHEN** 某分支节点样式设置 `shape = 'underline'` 时
- **THEN** 连入该节点的分支终点纵坐标精确贴合其底部下划线（`to.y + to.height - 1`）而非悬浮停在卡片中部。
