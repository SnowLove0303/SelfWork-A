# Delta Spec: MindMap Editor — Xmind Style Management & Contextual Inspector (`2026-11-25-xmind-style-management-system`)

## ADDED Requirements

### REQ-STY-01: 四级层叠样式继承解析与主题管理
- **SHALL**: 系统 MUST 通过纯函数解析器 `resolveEffectiveNodeStyle(node, context)` 计算节点最终视觉样式，遵循从低到高的优先级顺序：
  1. 导图全局配置（`globalFontFamily`、`branchColor`、`rainbowBranch`、主题色板）；
  2. 角色层级默认基线（`central` 中心主题 / `main` 一级分支 / `sub` 二级及以下子主题 / `floating` 自由主题 / `summary` 概要主题）；
  3. 快速样式预设（`quickStyleId`）；
  4. 节点自身局部覆写（`node.style` 显式字段）。
- **WHEN**: 用户触发「重设样式（单节点或多选）」时；
- **THEN**: 系统 SHALL 清除 `node.style` 中全部局部外观覆写与 `quickStyleId`，节点即时回归第 1/2 层主题层级基线样式，且不改动节点的 `title`、`markers`、`labels`、`note`、`task` 或 `image`。
- **WHEN**: 用户在「画布 / 主题」区点击「存为自定义主题」时；
- **THEN**: 系统 SHALL 捕获当前导图的背景、分支风格、彩虹模式与色板摘要生成自定义主题并持久化，允许后续一键切换与删除。

### REQ-STY-02: 快速样式（Quick Style）与语义状态强调
- **SHALL**: 当单选或多选主题处于激活态时，样式面板顶部 MUST 提供 Xmind「快速样式」矩阵（`非常重要`、`重要`、`待核查`、`划掉`、`弱化完成`）及一键清除按键。
- **WHEN**: 用户点击 `划掉` 快速样式；
- **THEN**: 目标节点 SHOULD 立即应用 `strikethrough: true` 删除线及弱化灰度对比色调，并允许与其他本地微调叠加或单步 `Ctrl+Z` 撤销。

### REQ-STY-03: 样式格式刷（复制/粘贴）与同级/同层级一键更新同步
- **SHALL**: 系统 SHALL 提供视觉样式复制与粘贴动作（快捷键 `Ctrl+Alt+C` / `Ctrl+Alt+V`、面板按钮、节点右键菜单），仅复制与粘贴 `MindMapNodeStyle` 视觉外观字段（形状、填充、边框、文本排印、分支覆盖、阴影、快速样式）。
- **WHEN**: 当前选中单节点的父节点存在 `>= 2` 个子节点时；
- **THEN**: 样式面板 MUST 条件显示「同步至同级」按钮，点击后将当前节点有效视觉样式一键批量应用到同一父级下全部兄弟节点，形成单步历史快照。
- **WHEN**: 当前导图同一树深度存在 `>= 2` 个同角色节点时；
- **THEN**: 样式面板 MUST 条件显示「同步至同层级」按钮，点击后将当前节点视觉样式一键应用到全图所有同深度节点。

### REQ-STY-04: 全量上下文条件检查器与元素样式升级
- **SHALL**: 右侧样式功能栏 MUST 按选中对象的精准上下文排他性路由至对应条件面板：
  1. **概要括号上下文 (`selectedSummary`)**: 点击画布上概要大括号 SVG 时应支持独立选中，条件展示「概要」检查器（括号造型 `brace` / `square` / `straight`、线宽、括号颜色、跳转到概要主题、删除概要）；
  2. **单节点条件模块**:
     - `isTreeRoot`（中心主题）：显示导图主方向快捷切换（`向左/双向/向右`），隐藏父级连线控件；
     - `depth >= 1 && !isFloatingRoot && !isSummaryTopic`（分支主题）：解锁「连入分支样式」（线型覆写、线宽、分支颜色覆盖）；
     - `isFloatingRoot`（自由主题）：解锁「悬浮投影」条件开关；
     - `isSummaryTopic`（概要主题）：解锁关联概要括号色与括号造型快速调节；
     - `Boolean(node.image)`（含图节点）：仅在节点拥有图片时条件展开图片尺寸（`W / H`）调节区；
  3. **多选节点上下文 (`selectedIds.length >= 2`)**: 顶部展示 `已选中 N 个主题 · 批量样式` 徽标；当全选区为同一父级子分支时条件显示「为选区生成外框 / 概要」；全部样式修改单步批量生效；
  4. **非节点检查器升级**:
     - **联系线**：补齐 `lineStyle`（虚/点/实）、`lineWidth`（1.5/2/3）、两端箭头样式及 `label` 字号/文字色；
     - **外框**：在原有 4 造型/虚点实/独立填充之上，当外框存在标题或正编辑标题时条件展示「标题字号/文字色」；
     - **标注气泡**：补齐 `shape`（`rounded` / `rect` / `pill`）、`dashed`、`lineWidth` 与文字字号；
     - **分区框**：补齐边框虚实 `dashed` 开关与背景透明度档位；
  5. **空选区 / 画布全局上下文**: 展示「紧凑导图 (`compactLayout`)」、「分支渐细 (`taperedBranch`)」、「全局字体 (`globalFontFamily`)」及「自定义画布底色 (`canvasBgColor`)」。

### REQ-STY-05: Xmind 主题形状族、高级文本排印与内容折叠收口
- **SHALL**: 主题 `shape` MUST 支持 7 种几何造型：`rounded`（圆角矩形）、`rect`（直角矩形）、`pill`（胶囊）、`underline`（下划线无框）、`none`（纯文本无框）、`parallelogram`（平行四边形）、`diamond`（菱形），并保持所有造型下分支连线端口、图片/标签排版及高亮选区正确无误。
- **SHALL**: 主题文本排印 MUST 支持字体族选择、`fontSize` 滑块调节、`bold`、`italic`、`strikethrough`、`underline`、`textAlign`（`left`/`center`/`right`）与自定义文本颜色。
- **SHALL**: 节点「标记 / 标签 / 链接 / 媒体 / 公式」入口在样式栏中通过分组折叠区保持完整可访问，避免挤占核心样式控件首屏空间。
