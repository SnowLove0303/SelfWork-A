# Specification: Remove MindMap Canvas Top Toolbar

## 1. 顶栏与文件维度收口入口移除 (REQ-01, REQ-03)
- `MindMapView` in `canvas` mode SHALL NOT render `MindMapToolbar` or any top horizontal action bar (`子分支`, `同级分支`, `删除`, `撤销`, `重做`, `折叠`, `展开`, `布局切换`, `搜索按钮`, `缩放控件`, `居中`, `导入`, `导出`).
- `MindMapView` SHALL NOT render `MindMapIOModal` inside the canvas editor view; `MindMapIOModal.tsx` SHALL remain intact for future document/file-level integration.
- The top-left floating navigation capsule (`返回分区` / partition & document breadcrumb) SHALL remain accessible on the canvas.

## 2. 画布内操作与隐式快捷键保留 (REQ-02)
- All in-canvas operations SHALL remain functional: double-click edit, node context menu, pointer drag reparent/reorder, mouse-wheel pointer-anchored zoom, `Ctrl+F` node search overlay, and right-hand `MindMapStylePanel` (`样式` / `画布`).
- `MindMapView` SHALL bind `Ctrl+0` / `Cmd+0` to reset canvas `zoom` to `1` and recenter `pan` using current `bounds` and viewport dimensions without rendering top UI buttons.
