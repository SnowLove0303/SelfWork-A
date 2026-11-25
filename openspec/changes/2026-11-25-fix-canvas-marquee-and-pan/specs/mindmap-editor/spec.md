# Delta Spec: 思维导图选取框选与画布平移交互契约

## 1. 鼠标手势对象与作用域划分 (Mouse Gesture Partitioning)

- **REQ-MGP-01 (左键默认矩形框选)**: When the user presses and drags the primary mouse button (`e.button === 0`) without `Alt` on empty canvas space (including inside non-edge interiors of Zones and Boundaries), the editor SHALL initiate marquee box selection (`marqueeRef`) rather than panning the canvas.
- **REQ-MGP-02 (画布平移手势)**: When the user drags on the canvas using the middle button (`e.button === 1`), the secondary/right button (`e.button === 2` with drag distance > `5px`), or `Alt + Left-button`, the editor SHALL pan the viewport cleanly; if a right-button drag exceeds `5px`, the trailing browser `contextmenu` popup SHALL be suppressed so panning never unexpectedly opens the context menu, while stationary right-clicks (`<= 5px`) SHALL open the canvas context menu normally.
- **REQ-MGP-03 (空白短击清空选区)**: When the user performs a primary click on empty canvas without dragging (`distance <= 5px`) and without modifier keys (`Shift` / `Ctrl` / `Meta`), the editor SHALL invoke `onClearSelection` to clear node and secondary selections.

## 2. 框选命中范围与多选摘要协同 (Marquee Hit-Testing & Summary Enablement)

- **REQ-MQ-01 (任意方向框选阈值)**: The marquee selection commit check SHALL trigger whenever Euclidean drag extent exceeds `5px` in canvas space (allowing thin vertical or horizontal marquee strips across sibling branches without requiring both `width > 6` and `height > 6`).
- **REQ-MQ-02 (框选实时视觉反馈与修饰键叠加)**: During marquee dragging, nodes whose layout bounds intersect `marqueeBox` SHALL render live selection preview highlighting; on pointer release, if `Shift`/`Ctrl`/`Meta` was held, newly hit nodes SHALL merge/toggle with prior selected nodes, otherwise replace selection.
- **REQ-MQ-03 (Zone/Boundary 内部事件透传)**: Zones and Boundaries SHALL keep their interior fills `pointer-events-none` and expose `pointer-events-auto` strictly on interactive chrome (Zone header bar, resize handle, Boundary title tag, and `6px` border edge bands) so marquee selection can start anywhere inside enclosed regions.
- **REQ-MQ-04 (多选摘要与外框状态同步)**: In `MindMapView`, `canSummary` SHALL evaluate whether `selectedIds` contains at least one non-root attached topic eligible for summary creation (and toolbar click/shortcut runs `applyInsertSummary` cleanly even when marquee accidentally touched root alongside siblings, or accurately reflects eligibility).
