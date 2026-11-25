# Specification: Xmind Full Features Suite for SelfWork MindMap

## 1. 多选底座与文档级历史快照 (REQ-XM-00)
- `MindMapView` SHALL maintain `selectedIds: string[]` alongside secondary selection channels (`selectedRelationshipId`, `selectedBoundaryRef`, `selectedZoneId`, `selectedCalloutRef`) so exactly one active object category is highlighted cleanly at a time.
- WHEN the user holds `Shift` and drags on blank canvas whitespace, THEN `MindMapCanvas` SHALL render a marquee box and select all intersecting nodes.
- `MindMapView` SHALL capture full editable document snapshots (`{ root, relationships, floatingTopics, zones }`) on every structural or metadata mutation so `Ctrl+Z` / `Ctrl+Y` atomically restores trees, floating trees, summaries, boundaries, relationships, zones, callouts, notes, labels, todos, tasks, images, and equations.

## 2. 联系 / 关联线 (REQ-XM-01)
- `editor` relationship creation SHALL mirror Xmind's 3-state machine:
  1. WHEN 2 nodes are selected and Relationship is triggered (`Ctrl+L` or context menu), THEN the system SHALL create a `MindMapRelationship` immediately and select it;
  2. WHEN 1 node is selected, THEN the system SHALL enter `relationship-creation` mode with rubber-band cursor preview (`Shift` toggles straight line); clicking another node commits the connection, while clicking empty canvas creates a Floating Topic at cursor and connects to it;
  3. WHEN 0 nodes are selected, THEN clicking source then target completes the connection.
- Self-connections (`sourceId === targetId`) SHALL be rejected cleanly.
- Clicking a relationship SHALL select it (`Delete` deletes, double-click edits label, drag handle adjusts `controlOffset`).

## 3. 概要 (`Summary`) 与 外框 (`Boundary`) (REQ-XM-02)
- `groupContiguousSiblingRanges(root, selectedIds)` SHALL group attached topics by `parentId`, sort indices, and merge contiguous runs into `{ parentId, rangeStart, rangeEnd }[]`.
- `insertSummary` SHALL reject `Detached` (floating) root topics, `Summary` topics themselves, and duplicate `(parentId, rangeStart, rangeEnd)` ranges; valid summaries SHALL attach `{ id, rangeStart, rangeEnd, topic }` to the parent node, draw bracket paths enclosing `[rangeStart..rangeEnd]` subtrees, and recursively render any child branches attached to `summary.topic`.
- `insertBoundary` SHALL attach `{ id, rangeStart, rangeEnd, rangeType: 'children' }` to parent for contiguous attached children, or `{ rangeType: 'parent' }` to detached/standalone summary nodes themselves, drawing a union padded frame behind covered subtrees.

## 4. 自由主题 (`Floating Topic`)、标注 (`Callout`) 与 分区 (`Zone`) (REQ-XM-03)
- Double-clicking empty canvas or invoking `Ctrl+Shift+F` SHALL create a `MindMapFloatingNode` (`{ id, x, y, node }`) at the target canvas position and start inline rename; dragging its root translates `(x, y)` freely across the canvas while keeping its recursive subtree (`Tab`/`Enter`) laid out identically.
- Nodes (except callouts themselves) SHALL support attached `callouts?: MindMapCallout[]` rendered as pointer bubbles near the node (`Alt+C` / context menu), editable inline and deletable with `Delete`.
- Blank canvas right-click SHALL allow creating resizable/draggable `MindMapZone` backdrop regions (`x, y, width, height, title, color`).

## 5. 笔记 (`Notes`)、自由标签 (`Label`) 与 主题内链 (`Topic Link`) (REQ-XM-04)
- Single selected topics SHALL support `F4` / note badge click / context menu to open a compact floating Markdown/multiline `Notes` popover without expanding node card dimensions.
- Topics SHALL support `F3` / style panel popover to add/remove custom text `labels: string[]`, rendered as compact pills below/inside the card; clicking a rendered label pill SHALL trigger node search/highlight filtering for that label.
- Topics SHALL support `topicLinkId` (linking to any topic/floating-topic ID inside the same document); clicking the topic-link badge SHALL expand collapsed ancestors if needed and pan-focus the target node.

## 6. 待办 (`To-Do`) 与 任务 (`Task`) (REQ-XM-05)
- `Ctrl+T` or context menu SHALL toggle `node.todo` (`{ checked: boolean }`) on non-callout topics; clicking the checkbox inside `NodeCardItem` SHALL toggle completion without entering text edit mode.
- Parent nodes with descendant `todo` items SHALL display a compact completion badge (`done/total`).
- Single non-callout topics SHALL support `Shift+T` / context menu / `StylePanel` Task section (`status`, `priority` 1–7 via `Ctrl+1..7`, `startDate`, `endDate`, `progress` 0–100%, `assignee`).

## 7. 图片 (`Image`)、KaTeX 公式 (`Equation`) 与 本地附件 (`Attachment`) (REQ-XM-06)
- Nodes SHALL support embedding a local image thumbnail (`dataUrl` scaled cleanly within max bounds), a LaTeX math `equation` rendered via `katex` (`throwOnError: false`), and local file `attachments` (click opens via `@tauri-apps/plugin-shell` with fallback).
- `getNodeDimensions` SHALL measure image boxes, equation slots, todo checkboxes, and label/note/attachment/link indicators so nodes never clip content.

## 8. 无顶栏收口与向后兼容 (REQ-XM-07)
- Zero top toolbar chrome SHALL be added; all interactions live in shortcuts, `MindMapContextMenu`, in-canvas badges/popovers, and `MindMapStylePanel`.
- `MindMapEmbedBlock.tsx` SHALL continue working unchanged with `MindMapCanvas`.
