# Delta Spec: Xmind 工具胶囊全量深度交互契约

## 1. 联系线 (Relationship) 双控制点与完整调整契约

- **REQ-REL-01**: `MindMapRelationship` SHALL support `controlOffset`, `control2Offset`, `dashed`, `arrowStart` (`'arrow' | 'none'`), `arrowEnd` (`'arrow' | 'none'`), `sourceAnchor` and `targetAnchor` (`'auto' | 'top' | 'right' | 'bottom' | 'left'`).
- **REQ-REL-02**: Selecting a relationship SHALL display two cubic Bezier control handles (`C1`, `C2`) with dashed tangent guide stems (in curve mode) plus draggable source/target endpoint handles capable of snapping onto a different node or side anchor, committing smoothly on mouseup with a single undo snapshot.
- **REQ-REL-03**: Double-clicking a relationship path or its label pill SHALL edit its label inline; the Relationship inspector & context menu SHALL support `curve`/`straight`, `dashed`/`solid`, `arrowStart`/`arrowEnd`, label edit, reset curvature, and delete.

## 2. 分区框 (Zone) 标题栏抓手与 8 向全向缩放契约

- **REQ-ZONE-01**: Each Zone SHALL expose a clearly clickable header grip pill (`h-6` tab) and `12px` perimeter bands for reliable selection/move, while keeping the interior fill `pointer-events-none` so interior nodes and marquee box-selection remain unobstructed.
- **REQ-ZONE-02**: Selecting a Zone SHALL render 8 square resize handles (`nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`) updating `(x, y, width, height)` smoothly with `minWidth = 120`, `minHeight = 80`, committing one atomic undo snapshot on mouseup; moving a Zone header (without `Ctrl/Shift`) SHALL optionally shift floating topics enclosed inside its pre-drag bounds together.
- **REQ-ZONE-03**: The Zone inspector SHALL expose title, `W` / `H` numeric inputs, color swatches, and delete actions.

## 3. 标签 (Label) 去 `#` 化、直删与导图复用契约

- **REQ-LBL-01**: Node labels SHALL render WITHOUT any `#` prefix across NodeCardItem badges, MindMapPopovers, MindMapStylePanel, and search tag triggers.
- **REQ-LBL-02**: NodeCardItem SHALL display all assigned labels without 3-item silent truncation and provide an accessible `×` delete button directly on each label chip (recording undo).
- **REQ-LBL-03**: Label Popover & Inspector SHALL support comma/Enter multi-label addition (stripping accidental leading `#`), a clickable document-wide existing label library for 1-click toggle reuse, and bulk clear.

## 4. 标注气泡 (Callout)、自由主题、外框、链接、图片与公式契约

- **REQ-CAL-01**: Newly created callouts SHALL immediately focus an inline edit input; dragging a callout SHALL adjust `offsetX`/`offsetY` smoothly around its host node with a dynamically aimed pointer tail; selecting a callout SHALL display a dedicated Callout inspector (text, colors, reset offset, delete).
- **REQ-FLT-01**: Creating multiple floating topics sequentially without explicit click coordinates SHALL stagger placement (`+36px, +28px` step) when another floating topic already occupies the vicinity.
- **REQ-EXTRA-01**: Boundaries SHALL support double-click inline title editing; `+ -> 网页/路径链接` SHALL open a focused `webLink` modal popover; selected node images SHALL provide a bottom-right aspect-preserving resize handle; equation popover SHALL offer quick LaTeX template chips.
