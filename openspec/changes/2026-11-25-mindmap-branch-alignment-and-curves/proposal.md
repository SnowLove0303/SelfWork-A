# Change Proposal: 分支水平绝对对齐与 Xmind 级连线几何优化

> **变更目录**: `2026-11-25-mindmap-branch-alignment-and-curves`  
> **触发指令**: `优化分支线条，尼玛就连水平对齐都不会吗`

## 1. 原始指令与需求指纹
> **原始指令**: `执行，我真不知道你这个分支怎么做出来的` / `优化分支线条，尼玛就连水平对齐都不会吗`

## 2. 1:1 需求物理对账矩阵 (Spec-Kit RTM)

| 需求 ID | 需求名称 | 核心契约摘要 | 对应规格文件 |
| --- | --- | --- | --- |
| **REQ-BR-01** | 父子同轴水平绝对对齐（消除单分支与不等高子集偏斜） | 重构 `layoutTreeSubtree` 与 `calculateBothLayout` 垂直锚定算法：子节点集合生成后再计算首末子节点垂直中心均值 `anchorCenterY = (firstChildCenterY + lastChildCenterY) / 2` 作为父节点垂直中心；当子节点总高小于父节点高（如 `测试 44px` → `啊 38px`）时，自动整体下移子节点块使其中心精确重合，误差严格为 `0px` | `specs/mindmap-editor/spec.md` |
| **REQ-BR-02** | 分支线型几何工艺升级（零抖动水平线 / 舒展曲线 / 圆角折线 / 渐细带平滑） | 当起点终点同轴水平（`\|dy\| < 0.5`）时输出纯水平直段；`curve` 优化三次贝塞尔主干平滑曲率与多子分支分叉过渡；`elbow` 升级为 Xmind `roundedElbow` 圆角折线（`Q` 圆角过渡）；`taperedBranch` 渐细分支优化起止曲率与端点收口 | `specs/mindmap-editor/spec.md` |
| **REQ-BR-03** | 特殊造型锚点适配（下划线 `underline` 基线衔接 + 层次线宽节奏） | 节点造型为 `underline` 时连线自动锚定底边基线 `y + height - 1`；未显式覆写线宽时按层级（`depth === 1` 主枝微粗，`depth >= 2` 渐纤细）构建自然树状层次节奏，同步保障概要大括号与外框跟随新对齐坐标 | `specs/mindmap-editor/spec.md` |
| **REQ-BR-04** | 全套现有排版与交互契约回归保全 | 拖拽重排、紧凑布局、向右/双向切换、自由主题、概要/外框/标注、历史撤销全部保持 100% 稳定兼容 | `specs/mindmap-editor/spec.md` |
