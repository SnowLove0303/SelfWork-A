# Specification: Xmind Spatial UI Layout Redesign

## 1. 顶部居中悬浮插入胶囊 (REQ-UI-01)
- `MindMapView` in `canvas` mode SHALL render `MindMapFloatingToolbar` as a centered floating glass capsule (`top-3.5 left-1/2 -translate-x-1/2`), never as a full-width top bar.
- The floating capsule SHALL expose strictly the 6 reverse-engineered primary tools (`联系`, `概要`, `外框`, `分区`, `标签`, `任务`) plus a `+` insert dropdown (`自由主题`, `标注`, `笔记`, `待办`, `主题内链`, `网页/路径链接`, `图片`, `公式`, `附件`), and SHALL NOT render `子分支`, `同级`, `删除`, `撤销`, `重做`, `导入`, `导出`, or `居中` buttons.
- Button enabled states SHALL reflect live selection validity (e.g., `概要` disabled for main root, floating root, or summary topic; `联系` disabled when `selectedIds.length > 2`; `标签`/`任务` disabled without a valid node selection).

## 2. 右上角微控件与侧栏显隐控制 (REQ-UI-02)
- The top-right corner of the canvas container SHALL provide a compact glass toggle pill containing:
  1. Quick Preset Marker trigger (opening an inline preset marker picker when a node is selected);
  2. Inspector Panel visibility toggle (`isInspectorOpen`), enabling users to open Canvas settings with zero node selection or collapse the sidebar completely for unobstructed canvas space.
- The `Ctrl+F` search bar SHALL anchor clear of the top-right toggle pill without overlapping it.

## 3. 右侧「画布」配色方案与状态切换 (REQ-UI-03)
- `MindMapStylePanel` SHALL allow rendering when `isInspectorOpen === true` even if `selectedNode === null`, automatically showing the `画布` tab.
- The `画布` tab SHALL include clickable visual color theme presets (`MINDMAP_COLOR_THEMES`) that atomically apply `rainbowBranch`, `branchColor`, and `canvasBg`.

## 4. 右下角轻量主题计数与缩放角标 (REQ-UI-04)
- The bottom-right corner of the canvas container SHALL display a minimal `主题: N | 100%` capsule reflecting the real-time count of all nodes (`root`, `summaries`, `floatingTopics`) and `Math.round(zoom * 100)%`; clicking the zoom percentage SHALL reset zoom to 100% and recenter on bounds.
