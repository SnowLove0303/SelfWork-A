# Delta Spec: MindMap Style Panel — Xmind Clean Architecture Parity (`2026-11-25-mindmap-style-panel-xmind-parity`)

## ADDED Requirements

### Requirement: REQ-STY-XM-01 右栏正交分权（Format vs Marker）与无死灰路由
右侧属性检查器 MUST 采用与 Xmind `2475.js index` 同构的正交面板机制：`MindMapView` 右栏状态由互斥枚举 `rightPanelMode: 'closed' | 'format' | 'marker'` 唯一掌控，禁止在画布右上角悬停重叠的独立标记抽屉；`format` 视图纯化为视觉格式与画布主题，移除常驻「任务 (`task`)」Tab 与底部 `<details>内容附加</details>`，保留含图节点条件式 `图片尺寸` 样式调节；未选中任何对象时自动展示「画布 / 主题」配置，杜绝置灰不可点的禁用 Tab。

#### Scenario: Format 与 Marker 右侧栏互斥切换
- **WHEN** 用户点击右上角「标记」或「格式」按钮时
- **THEN** 同一右侧 `268px` 容器在 `marker` 与 `format` 视图之间互斥切换（再次点击当前激活按钮收起侧栏），画布右上角不再出现悬空覆盖的独立标记浮窗。

#### Scenario: 无选区自动呈现画布主题且无禁用灰色标签
- **WHEN** 用户取消画布中全部对象的选中状态并展开格式面板时
- **THEN** 面板自动展示「画布 / 导图主题」配置，且顶部不存在置灰禁用状态的「样式 / 任务」空占位标签。

### Requirement: REQ-STY-XM-02 Popover 弹层化控件原语（Zero Inline Swatch/Shape Walls）
`MindMapStylePrimitives.tsx` MUST 提供四类向画布侧（左侧）浮出的弹出选择原语（`ColorWell`、`ShapeGroupPopover`、`QuickStylePopover`、`UpdateStylePopover`），基于固定视口 Portal 定位与外部点击/`Escape` 关闭，替代侧栏内所有内联颜色方块矩阵、多列造型矩阵与多列快速样式方块墙，且同一时刻最多仅开启 1 个弹层。

#### Scenario: 通过 ColorWell 弹层修改节点填充色
- **WHEN** 用户在 `268px` 样式面板中点击「填充」对应的单个 `ColorWell` 色块触发器时
- **THEN** 系统向左弹出调色板浮层（预设色板网格、无色/默认、Hex 输入与自定义取色器），选中任意色块后立即更新样式并收起浮层，面板内不常驻平铺 9~10 个方块墙。

#### Scenario: 点击外部或按 Escape 干净收起弹层
- **WHEN** 任意样式弹层处于展开态，用户点击弹层外区域或按下 `Escape` 键时
- **THEN** 弹层立即关闭且保留当前画布选区不被误取消。

### Requirement: REQ-STY-XM-03 Xmind `268px` 同行紧凑微排版骨架
右侧检查器宽度 MUST 调整为 `268px` (`width: 268, minWidth: 268`)，采用可折叠区 `SectionCollapse`（支持标题行右侧 `rightSlot` 同行挂载当前形状/分支模式触发器）、属性行 `PanelField` 与 `mx-5` 细分割线，并将「更新到同级 / 更新到同层级」收口到底部统一 `更新样式 ▾` + `重设样式` 按钮栏。

#### Scenario: 标题行同行挂载形状触发器
- **WHEN** 用户展开单节点或外框/概要/标注样式面板时
- **THEN** 当前形状选择图标位于「形状」折叠标题同行右侧，点击即可切换造型，板块间由内缩细线分隔而非嵌套卡片框。

### Requirement: REQ-STY-XM-04 多选 Mixed 混合态检测与全量 8 态条件检查器延续
`styleEngine.ts` MUST 导出纯函数 `resolveMultiSelectionStyleSummary(nodes, ctx)`，计算多选节点各视觉字段的单一有效值或 `'mixed'` 冲突标记；面板保留并按 Xmind 紧凑架构呈现全量 8 态条件检查器（概要、联系、外框、标注、分区、多选、单节点按角色与含图条件、无选区画布）。

#### Scenario: 多选样式冲突节点展示混合态
- **WHEN** 用户同时选中两个填充色或字号不同的主题节点时
- **THEN** `resolveMultiSelectionStyleSummary` 返回对应字段 `mixed: true`，面板上对应触发器呈现混合态提示而非伪装显示首个节点的值，批量修改后统一覆写选中节点。

### Requirement: REQ-STY-XM-05 非样式核心操作零丢失保全
剥离样式面板内的任务与附加内容后，通过顶部悬浮胶囊、节点右键菜单及画布微交互打开 `MindMapPopovers`（任务、待办、标签、笔记、内链、网页链接、公式、附件、图片）的全部路径 MUST 保持 100% 可用且无数据损失。

#### Scenario: 从顶部工具栏或右键打开任务与标签编辑弹窗
- **WHEN** 用户选中节点并点击顶部胶囊的「任务」或「标签」按钮时
- **THEN** 对应的就地编辑弹窗正常打开，修改并保存后即时同步渲染至画布节点与本地持久化存储。
