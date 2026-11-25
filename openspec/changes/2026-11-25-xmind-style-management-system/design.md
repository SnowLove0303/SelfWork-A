# Technical Design: Xmind Full Style Management & Conditional Inspector (`2026-11-25-xmind-style-management-system`)

## 1. 架构拓扑与因果职责划分 (Origin Producer vs Consumer)

```text
  [MindMapDocument / 全局配置]
    ├─ colorTheme / customThemes / globalFontFamily
    ├─ layout ('right' | 'both') / branchStyle / rainbowBranch / branchColor
    └─ compactLayout / taperedBranch / canvasBg / canvasBgColor
             │
             ▼ (Origin Producer: 纯样式引擎)
  [src/components/mindmap/styleEngine.ts]
    ├─ resolveEffectiveNodeStyle(node, { depth, isRoot, isFloating, isSummary, docConfig })
    │     └─ Layer1(全局) -> Layer2(角色基线) -> Layer3(QuickStyle) -> Layer4(node.style)
    ├─ pickVisualStyle / applyStyleToTargets / findSiblingNodeIds / findSameDepthNodeIds
    └─ QUICK_STYLE_PRESETS / XMIND_NODE_SHAPES / FONT_FAMILY_OPTIONS
             │
     ┌───────┴──────────────────────────────────────────────┐
     ▼ (布局与几何消费者)                                    ▼ (视图与交互消费者)
  [layout.ts]                                       [MindMapCanvas.tsx] + [MindMapStylePanel.tsx]
    ├─ getNodeDimensions 感知有效字号/字体/形状留白       ├─ Canvas: 7造型SVG+CSS、边框线型/粗细、投影、渐细分支、
    ├─ compactLayout 动态调节 LEVEL_GAP / SIBLING_GAP   │          概要括号点击命中区、多形标注、联系线/外框扩展字段
    └─ SummaryLayout 支持 bracketShape / lineWidth      └─ Panel: 8类互斥条件检查器路由 + 多选批处理 +
                                                                节点角色/图片条件显隐 + 复制粘贴与同级/同层级同步
```

## 2. 核心设计决策与双清单自证

### 2.1 样式数据模型扩展 (`src/types/mindmap.ts`) [Root Source]
- `MindMapNodeShape = 'rounded' | 'rect' | 'pill' | 'underline' | 'none' | 'parallelogram' | 'diamond'`
- `MindMapNodeStyle` 扩展：
  - `lineStyle?: 'solid' | 'dashed' | 'dotted'`、`borderWidth?: number`、`shadow?: boolean`
  - `fontFamily?: 'system' | 'sans' | 'serif' | 'mono' | 'hand'`、`strikethrough?: boolean`、`underline?: boolean`、`textAlign?: 'left' | 'center' | 'right'`
  - `branchColor?: string`、`branchLineStyle?: MindMapBranchStyle`、`branchLineWidth?: number`
  - `quickStyleId?: 'very-important' | 'important' | 'question' | 'cross-out' | 'done-muted'`
- `MindMapSummary`: 新增 `bracketShape?: 'brace' | 'square' | 'straight'`、`lineWidth?: number`
- `MindMapBoundary`: 新增 `titleColor?: string`、`titleFontSize?: number`
- `MindMapRelationship`: 新增 `lineStyle?: 'solid' | 'dashed' | 'dotted'`、`lineWidth?: number`、`fontSize?: number`
- `MindMapCallout`: 新增 `shape?: 'rounded' | 'rect' | 'pill'`、`dashed?: boolean`、`lineWidth?: number`、`fontSize?: number`、`bold?: boolean`
- `MindMapZone`: 新增 `dashed?: boolean`、`fillOpacity?: number`
- `MindMapDocument` & `MindMapColorThemePreset`: 文档扩展 `compactLayout?: boolean`、`taperedBranch?: boolean`、`globalFontFamily?: ...`、`canvasBgColor?: string`、`customThemes?: MindMapColorThemePreset[]`；文档结构保持纯 JSON 序列化，完全兼容现有 `services/db.ts`。

### 2.2 因果防退化规则
- **纯外观与业务内容物理隔离**：`pickVisualStyle` 白名单抽取样式字段，粘贴样式/重设样式绝对不会清空节点 `title`、`todo`、`task`、`markers`、`labels`、`note`、`image`、`equation`、`boundaries`、`summaries`。
- **条件功能显式判定**：
  - `selectedSummary` 由 `{ hostNodeId, summaryId }` 显式状态驱动（与 `selectedIds` / `selectedBoundaryRef` / `selectedRelationshipId` / `selectedZoneId` / `selectedCalloutRef` 互斥）；
  - `node.image` 为空时隐藏图片尺寸调节块；无兄弟节点（`siblings.length < 2`）时不显示无效的「同步至同级」按钮；中心节点不显示无效的「分支线条覆写」区；
  - 多选态（`selectedIds.length >= 2`）由 `MindMapStylePanel` 优先判定 `selectedIds` 与 `selectedNodes` 数组，杜绝把多选节点偷偷吞成单节点编辑。
- **拖拽与 GPU 刚体平移零退化**：所有节点外框/SVG 造型严格保持在 `renderRigidTreeGroup` 单容器 `translate3d` 图层内，无 `transition-all`。

## 3. 【双清单】门禁 2 施工契约

### 📋 拟变范围清单（仅限以下文件）
1. `F:\App Location\SelfWork\src\types\mindmap.ts` — `[Root Source]` 扩展样式、主题、概要、联系、外框、标注、分区与文档全局排版类型字段。
2. `F:\App Location\SelfWork\src\components\mindmap\styleEngine.ts` — `[Root Source / New Pure Engine]` 4 级样式继承解析、快速样式预设表、纯视觉复制/粘贴、同级/同层级节点发现与批量样式更新纯函数。
3. `F:\App Location\SelfWork\src\components\mindmap\layout.ts` — `[State Transition]` 支持 `compactLayout` 间距缩放、节点有效字号/字体尺寸测算、分支线型/粗细透传与 `SummaryLayout` 括号造型计算。
4. `F:\App Location\SelfWork\src\components\mindmap\MindMapCanvas.tsx` — `[State Transition / Renderer]` 渲染 7 种主题形状、投影/虚点实边框、渐细分支与节点分支覆盖、文本字体/删除线/下划线/对齐、可点击概要括号、升级版联系线/外框标题样式/标注造型/分区透明度，并支持直接回调 `onSelectSummary`。
5. `F:\App Location\SelfWork\src\components\mindmap\MindMapStylePanel.tsx` — `[UI Inspector]` 全面重构为 Xmind 上下文条件格式检查器：概要检查器、联系/外框/标注/分区增强检查器、多选主题批量样式面板、单主题按角色/图片条件解锁面板、画布/主题/自定义主题与全局结构排版面板。
6. `F:\App Location\SelfWork\src\components\MindMapView.tsx` — `[State Coordinator]` 接入样式剪贴板（`copiedStyle` + `Ctrl+Alt+C` / `Ctrl+Alt+V`）、`selectedSummaryRef` 选区互斥管理、批量节点样式更新、同级/同层级同步、自定义主题保存、全局排版配置更新与右键菜单透传。
7. `F:\App Location\SelfWork\src\components\mindmap\MindMapContextMenu.tsx` — `[Menu Entry]` 仅在节点右键菜单补充「复制样式 / 粘贴样式 / 同步至同级」快捷入口，以及概要相关操作，不改动顶部浮窗或分区卡片。
8. `F:\App Location\SelfWork\scripts\mindmap-treeOps.test.mjs` — `[Verifier]` 新增针对 `styleEngine.ts` 4 级继承、重设样式不伤业务数据、复制粘贴过滤、同级/同层级同步与 `compactLayout` 布局尺寸的单元测试。

### 🔒 保持现状承诺清单（绝对不触碰）
- 保持 `F:\App Location\SelfWork\src\services\db.ts` 零改动；
- 保持 `F:\App Location\SelfWork\src-tauri\` 全部 Rust 后端零改动；
- 保持 `F:\App Location\SelfWork\src\components\mindmap\MindMapPopovers.tsx` 与 `MindMapPartitionView.tsx` 与 `MindMapFloatingToolbar.tsx` 零改动；
- 保持 `treeOps.ts` 既有边界/概要/关系/删改逻辑与 20 个既有单元测试 100% 绿灯；
- 保持画布左键默认框选、右/中键平移、主图 `rootOffset` 拖拽及 GPU 刚体同步平移特性。
