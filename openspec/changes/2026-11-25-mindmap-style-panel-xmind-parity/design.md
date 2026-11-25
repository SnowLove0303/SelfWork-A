# Design Doc: MindMap Style Panel — Xmind Style Management Architecture

## 1. 架构映射（Xmind `2475.js` + `1164.js` → SelfWork React）

```text
MindMapView (rightPanelMode: 'closed' | 'format' | 'marker')
 ├── Top-Right Pill: [Marker 按钮 (SmilePlus)] | [Format 按钮 (PanelRight)]
 └── Right Drawer (width: 268px)
      ├── mode === 'marker' -> 干净独立的右栏「标记」抽屉（复用现有 MINDMAP_MARKER_PRESETS + 标签快捷跳转）
      └── mode === 'format' -> MindMapStylePanel (纯视觉格式 & 画布主题)
           ├── 无选区 -> 直接展示 Map/Canvas 主题面板（零禁用灰 Tab）
           ├── 有选区 -> 顶部极简 2 态锚点（当前对象样式 | 画布主题），互不灰化
           ├── 8 态精准路由（Summary / Relationship / Boundary / Zone / Callout / Multi-Nodes / Single-Node / Canvas）
           └── MindMapStylePrimitives (唯一 openPopoverId 互斥管线):
                ├── QuickStylePopover (1 预览槽 + 弹出 6 预设卡片)
                ├── ShapeGroupPopover (Section 标题同行右侧触发器 + 弹出形状矩阵)
                ├── ColorWell (1 紧凑色块胶囊 + 弹出 9 列色板墙/透明/Hex/自定义色)
                ├── SectionCollapse & PanelField (同行紧凑结构 + mx-5 细分割线)
                └── UpdateStylePopover (底部 `更新样式 ▾` 弹层 + `重设样式`)
```

## 2. 弹层定位与防遮挡机制
- 因为右侧栏处于画布最右边 (`right-0 top-0 h-full overflow-y-auto`)，如果 Popover 直接放在带 `overflow-y-auto` 的父级内部用 `absolute -left-full` 会被横向裁剪！
- **确定方案**：`MindMapStylePanel` 外层维护 `openPopover: { id: string; rect: DOMRect } | null`，具体 Popover 菜单内容通过 React `createPortal(..., document.body)` 渲染在 `fixed` 层，锚定于触发按钮左侧 `left = rect.left - popoverWidth - 8`, `top = clamp(rect.top, 12, window.innerHeight - estHeight - 12)`，彻底规避 `overflow-y-auto` 裁剪与视口底部溢出！
- 所有 `Popover` 统一监听捕获阶段 `pointerdown`（排除触发器与浮层自身 ref）及 `Escape` 键自动关闭；滚动右侧栏时也同步关闭或重定位。

## 3. 核心数据结构与纯净变更边界
- `styleEngine.ts` 新增纯函数 `resolveMultiSelectionStyleSummary(nodes: MindMapNode[], ctx)`：
  - 每个视觉键计算 `{ mixed: boolean; value: T }`，当 `nodes.length >= 2` 且值存在差异时 `mixed = true`。
- 新建 `src/components/mindmap/MindMapStylePrimitives.tsx`：封装 `SectionCollapse`、`PanelField`、`DividerLine`、`ColorWell`、`ShapeGroupPopover`、`QuickStylePopover`、`UpdateStylePopover`、`StylePopoverPortal`，彻底消除 `MindMapStylePanel.tsx` 2556 行的巨型单文件重复代码。
- 精简 `MindMapStylePanel.tsx`：
  - 删除 `PanelTab` 中的 `'task'` 及任务面板 JSX（L2149-L2285）；
  - 删除 `<details>内容附加（标记·标签·链接·媒体）</details>`（L2017-L2134）；
  - 删除全部 `FILL_COLORS` / `TEXT_COLORS` / `BOUNDARY_BORDER_COLORS` / `CANVAS_BG_SWATCHES` 内联按钮矩阵渲染，全量改调 `ColorWell`；
  - 保留已附着图片节点时的条件区（`图片尺寸 W/H + 换图/移除`）。
- 精简 `MindMapView.tsx`：
  - 将 `isInspectorOpen` + `isMarkerMenuOpen` 统一收敛为 `rightPanelMode: 'closed' | 'format' | 'marker'`（默认 `'format'`）；
  - 删除悬停画布右上方的浮动 `<div className="... w-48 ...">标记抽屉</div>`（L2205-2242），当 `rightPanelMode === 'marker'` 时在右侧 `268px` 容器中呈现干净、不遮挡画布的标记与标签快捷管理视图（或直接将 marker 视图作为独立纯净组件/分支挂在右侧栏）。

## 4. 风险与可逆性
- 所有已有样式类型字段 `MindMapNodeStyle`、`MindMapHistorySnapshot` 存储结构 **0 破坏变更**，旧数据 100% 兼容。
- 样式之外的非样式功能入口均已有 `MindMapFloatingToolbar`、`MindMapContextMenu`、`MindMapPopovers` 独立承载，剥离安全无损。
