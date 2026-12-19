# Gate 1 Raw Requirements: MindMap Xmind-Style Interaction & Drag-Merge Preview (`2026-12-19-mindmap-xmind-interaction-polish`)

## 1. Original User Request (Verbatim)

> 还要再优化，1.部分地方 点击交互时没有交互式反应，点了跟没点一样（不知道有没有选中）；2.分支移动合并的交互反应也要优化，我把一个分支拖到另一个分支合并，这个过程也没有像Xmind 的那种拟线？继续逆向Xmind去优化用户交互式体验
> （附图：`media_1797645412213_2e0c2fc0.jpg`，思维导图画布中主分支节点“科目 1: 系统集成项目管理基础知识”处于选中态，但节点视觉选中轮廓极弱）

## 2. Gate 1 Confirmation Decisions (Confirmed via User Reply `执行`)

- **Q1 (Click / Selection Visual Feedback)**: Cover all interactive surfaces in the MindMap module — canvas topic nodes (`MindMapNodeCard`), right style inspector controls (`MindMapStylePanel`), top/bottom floating toolbars (`MindMapFloatingToolbar`, `MindMapView` action controls), and left outline sidebar rows (`MindMapOutlineSidebar`).
- **Q2 (Xmind-Style Drag-Merge Preview Curve / 拟线)**: Render classic Xmind drag feedback on the canvas during branch move/merge:
  1. Smooth dashed/accented Bezier branch preview curve (**拟线**) connecting the resolved parent anchor to the dragged ghost placeholder;
  2. Semi-transparent ghost preview card positioned at the projected drop slot (or following cursor when detaching);
  3. Clear target node highlight (`inside`) or sibling insertion slot bar (`before` / `after`).
- **Q3 (Scope)**: Strictly isolated to the MindMap module only (zero edits to Docs, Tasks, Launcher, Compare, SQLite schema, or Rust backend).

## 3. 1:1 Requirements Traceability Matrix (RTM)

| Req ID | Requirement | Issue IDs | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `REQ-MM-UX-01` | Distinct click, press, hover, and selection visual feedback across MindMap nodes and controls | `ISSUE-01`, `ISSUE-02` | Selected nodes show high-contrast outline + glow + instant click/press tactile feedback; style panel buttons, toolbar triggers, and outline rows show clear hover/active/selected states. |
| `REQ-MM-UX-02` | Xmind-style live Bezier branch preview curve (拟线) & ghost placeholder during branch move/merge | `ISSUE-03` | Dragging a branch toward another node draws a live SVG Bezier curve from the effective parent anchor to a canvas-space ghost preview box, with distinct `inside` / `before` / `after` / `detach` indicators. |
