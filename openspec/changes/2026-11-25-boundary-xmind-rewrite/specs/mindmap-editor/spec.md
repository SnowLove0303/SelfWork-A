# Delta Spec: Xmind 级外框（Boundary）完整契约

## 1. 祖先去重与范围拖拽调节 (Deduplication & Range Handles)

- **REQ-BND-DEDUP**: When `applyInsertBoundary` receives `selectedIds` where an ancestor node and one or more of its descendants are both selected, redundant descendants covered by a selected ancestor SHALL be pruned before range grouping so no overlapping nested boundaries are generated.
- **REQ-BND-RANGE**: When a `'children'`-scoped boundary is selected on canvas, top and bottom drag handles SHALL appear, allowing the user to drag up/down to dynamically expand or shrink `[rangeStart..rangeEnd]` across siblings under the same host parent with live preview and single-step undo on release.

## 2. 标题快捷编辑与快捷键 (Title Affordance & Shortcuts)

- **REQ-BND-TITLE**: Selected boundaries without a title SHALL display a compact `+ 标题` pill trigger on top; double-clicking the top border/title pill or pressing `Enter` / `Space` while a boundary is selected SHALL focus its inline title editor immediately.

## 3. 造型系统、独立填充与概要避让 (Shapes, Independent Styling & Summary Avoidance)

- **REQ-BND-STYLE**: `MindMapBoundary` SHALL support `shape` (`'rounded' | 'rect' | 'pill' | 'cloud'`), `lineStyle` (`'dashed' | 'dotted' | 'solid'`), `lineWidth` (`1.5 | 2 | 3`), and independent `borderColor` / `background` (`'transparent'` supported), plus preset quick-apply cards and a one-click `为此范围添加概要` action in the Boundary inspector.
- **REQ-BND-LAYOUT**: `decorateTreesWithOverlays` SHALL compute boundaries prior to summaries and offset any overlapping summary bracket outward past the boundary perimeter; `buildCloudBoundaryPath` SHALL generate deterministic closed scalloped SVG paths for `'cloud'` shape.
