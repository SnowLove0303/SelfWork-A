# Specification: MindMap Editor Tools Completion

## 1. 虚设控件闭环与样式契约 (REQ-01)
- **导入导出弹窗闭环**:
  - `MindMapView` SHALL mount `MindMapIOModal` and wire `MindMapToolbar` `onOpenIOModal('import' | 'export')` directly to open the modal in the requested mode.
  - WHEN the user executes Markdown or JSON import in `MindMapIOModal`, THEN `MindMapView` SHALL push the prior tree onto the undo stack and replace `activeDocument.root` with the parsed valid tree.
- **节点字体与颜色渲染闭环**:
  - `MindMapNodeStyle` SHALL declare `bold?: boolean` and `italic?: boolean` without type-casting bypasses.
  - `MindMapCanvas` `NodeCardItem` SHALL render `fontWeight` (`700` vs normal) and `fontStyle` (`italic` vs normal) matching `node.style.bold` and `node.style.italic`.
  - `MindMapStylePanel` SHALL provide a text `color` selector (swatches + custom `<input type="color">`) wired to `node.style.color`.
- **连线样式与尺寸重算闭环**:
  - `calculateMindMapLayout` and `calculateBothLayout` SHALL accept `branchStyle: 'curve' | 'elbow' | 'straight'` and generate valid SVG `<path>` strings for all three styles in both right-hand and bilateral directions.
  - `getNodeDimensions` SHALL factor in `node.style?.fontSize`, `node.style?.bold`, and rendered badge count (`markers`, `link`) so enlarged text and badges SHALL NOT overflow the node card.
- **文档级配置持久化与假 Tab 收敛**:
  - `MindMapDocument` SHALL persist `layout`, `branchStyle`, `rainbowBranch`, `branchColor`, and `canvasBg` per document, and `MindMapView` SHALL restore them whenever opening or switching a document.
  - `MindMapStylePanel` SHALL NOT render permanently disabled placeholder tabs; it SHALL expose strictly functional `样式` and `画布` tabs adhering to `ui-ux-design-engineering` concise labels (1–3 words).

## 2. 视口缩放与真实居中 (REQ-02)
- `MindMapView` SHALL manage `zoom` clamped strictly within `[0.35, 2.0]` (default `1`).
- WHEN the user scrolls with `Ctrl` held or clicks `- / 100% / +` in the toolbar, THEN `zoom` SHALL update smoothly; pointer-driven wheel zoom SHALL recalculate `pan` so the canvas point under the cursor stays visually stationary.
- WHEN `onRecenter` runs, THEN `MindMapView` SHALL compute the center `pan` using the active container bounding box and `layoutResultRef.current.bounds` (with fallback only when bounds are unavailable) rather than fixed coordinates.

## 3. 右键菜单、搜索、拖拽重构、标记链接与导出 (REQ-03)
- **节点右键上下文菜单**:
  - WHEN the user right-clicks any node on the canvas, THEN `MindMapCanvas` SHALL select that node and display a viewport-clamped context menu with: `子分支`, `同级分支`, `复制分支`, `上移`, `下移`, `折叠/展开`, `重置样式`, `删除`.
  - WHEN the target node is root, THEN destructive/sibling-only actions (`同级分支`, `复制分支`, `上移`, `下移`, `删除`) SHALL be disabled (`disabled` state, never silent crash).
- **树结构拖拽重构与防环校验**:
  - WHEN a non-root node is dragged and dropped onto a valid target node, THEN the system SHALL reject moving root nodes and SHALL reject dropping onto self or any descendant of the dragged node (preventing tree cycles).
  - Valid drops SHALL support inserting as sibling (`before`/`after` edge zones) or reparenting as child (`inside` zone), pushing the previous tree onto the undo stack.
- **节点搜索与焦点展开**:
  - WHEN the user triggers `Ctrl+F` or clicks the toolbar search toggle, THEN a compact search bar SHALL appear, find case-insensitive title matches across the full tree, allow Next/Prev cycling, expand collapsed ancestors along the match path, highlight matched nodes, and center the viewport on the active match.
- **预留字段 `markers` 与 `link` 实装**:
  - `MindMapStylePanel` SHALL allow toggling concise status/priority `markers` and editing `link` (`https://` / `http://` / local path).
  - `NodeCardItem` SHALL render compact marker badges and a clickable link trigger icon; clicking the link icon SHALL safely open external URLs or copy/dispatch local paths without hijacking node edit mode.
- **SVG / PNG / Markdown / JSON 文件导出**:
  - `MindMapIOModal` in export mode SHALL generate downloadable `.md`, `.json`, self-contained `.svg`, and high-DPI `.png` artifacts directly from the current document tree and layout geometry.
