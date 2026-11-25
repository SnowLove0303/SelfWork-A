# Delta Spec: 导图树体零断层刚体平移与实时渲染契约

## 1. 零位置插值断层契约 (Zero-Interpolation Geometry)

- **REQ-GEOM-01**: `NodeCardItem` SHALL use `transition-colors duration-150` rather than `transition-all duration-150`, ensuring `left`, `top`, `width`, `height`, and geometric alignment never lag behind SVG branch paths or parent cards.
- **REQ-GEOM-02**: `layoutResult` in `MindMapCanvas` SHALL be derived synchronously via `useMemo` rather than delayed via post-paint `useEffect + setState`, ensuring committed coordinate changes render parent cards, child cards, lines, summaries, boundaries, and callouts on the exact same commit frame.

## 2. 合成层刚体整体拖动契约 (Rigid Composited Tree Dragging)

- **REQ-GPU-01 (主树刚体容器)**: All main-tree visual elements (`!floatingId` boundaries, branch connections SVG, summary brackets SVG, node cards, callout tails, and callout bubbles) SHALL be rendered inside a single dedicated wrapper layer. During active main-root drag (`mainDragDelta`), ONLY `transform: translate3d(dx, dy, 0)` on this single wrapper SHALL update per pointer move, moving the entire main map rigidly in lockstep.
- **REQ-GPU-02 (自由主题子树刚体容器)**: Each floating topic tree (`ft.id`) SHALL render its own boundaries, connections, summaries, node cards, and callouts inside a single per-tree rigid wrapper translated via `floatingDragDelta` during drag.
- **REQ-GPU-03 (拖动期零重算与松手一次落盘)**: During pointer move of main-tree or floating-tree drag, `MindMapView` `storage` SHALL NOT be mutated; on pointer up, final coordinates SHALL be committed in one atomic update (with a single Undo snapshot containing the pre-drag coordinates) simultaneously with clearing the drag delta so there is zero flicker or snapback.
- **REQ-GPU-04 (跨树关联线实时跟随)**: Relationships rendered in the outer SVG layer SHALL offset `srcLayout` and `dstLayout` rectangles by any active `mainDragDelta` or matching `floatingDragDelta` so cross-tree arrows remain glued to nodes throughout dragging.
