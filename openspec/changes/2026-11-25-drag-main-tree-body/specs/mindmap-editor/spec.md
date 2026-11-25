# Delta Spec: 主思维导图本体整树拖拽定位契约

## 1. 主图坐标模型与排版偏移 (Root Offset Model & Layout)

- **REQ-ROOT-OFFSET-01**: `MindMapDocument` and `MindMapHistorySnapshot` SHALL support optional `rootOffset?: { x: number; y: number }` persisted with the document and preserved by `createSnapshotFromDoc`, `handleUndo`, and `handleRedo`.
- **REQ-ROOT-OFFSET-02**: `calculateMindMapLayout`, `calculateBothLayout`, and `calculateFullDocumentLayout` SHALL shift the main tree anchor (`(80, 80)` or `(480, 80)`) by `(rootOffset?.x ?? 0, rootOffset?.y ?? 0)` so all attached descendant nodes, branch connections, summaries, boundaries, and main-tree callouts translate together rigidly, while `floatingTopics` and `zones` keep their independent canvas coordinates unchanged.
- **REQ-ROOT-OFFSET-03**: Computed layout `bounds` SHALL reflect the shifted main tree coordinates so `handleResetViewAndRecenter` (`Ctrl+0` and HUD `100%`) centers on the relocated map.

## 2. 中心父级拖拽手势与历史保护 (Center Parent Drag Gesture & Undo)

- **REQ-ROOT-DRAG-01**: When the user presses left mouse button (`e.button === 0`) on the non-editing main root card (`depth === 0 && !isFloatingRoot && !isSummaryTopic`) and moves by `>= 6px` in screen space, the editor SHALL initiate live whole-tree drag preview updating `rootOffset` scaled by `1 / zoom` without polluting the undo stack on intermediate frames.
- **REQ-ROOT-DRAG-02**: On pointer release after an active main-tree drag, the editor SHALL push a single undo snapshot recording the pre-drag `rootOffset` (whenever position changed) and keep the main root selected.
- **REQ-ROOT-DRAG-03**: Moving `< 6px` or dragging while editing the root title input SHALL NOT change `rootOffset` and SHALL NOT trigger branch reparenting drops onto descendants.
