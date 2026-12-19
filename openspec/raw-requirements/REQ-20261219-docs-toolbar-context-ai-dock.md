# Gate 1 Raw Requirements: Docs Context Menu, Docked AI Panel & Toggleable Format Toolbar (`2026-12-19-docs-toolbar-context-ai-dock`)

## 1. Original User Request (Verbatim)

> 文档的右键编辑工具还要优化；而且 AI 助手会挡住内容；另外要不多一个可打开和关闭的工具栏
> （用户补充决策：`按你觉得最好的方案来`）

## 2. Adopted Optimal Design Decisions

1. **Non-Blocking Docked AI Panel (`REQ-DOC-UX-02`)**: Convert `DocsAiPanel` from `absolute right-3 top-[57px]` overlay into a right-hand flex-docked sibling pane (`w-[372px] shrink-0 border-l`) alongside the `flex-1 min-w-0` editor stage so opening AI Assistant reflows the document cleanly with **zero occluded text**.
2. **Rich Right-Click Context Menus (`REQ-DOC-UX-01`)**:
   - Upgrade `MilkdownSelectionContextMenu` with a compact top quick-edit strip (**Copy, Cut, Paste, Select All** + **Bold, Italic, Strikethrough, Inline Code**), block-type conversion pills (**P, H1–H3, Bullet, Numbered, Todo, Quote, Code**), inline comment, and grouped AI quick actions — with viewport-edge clamping.
   - Upgrade `DocEditorContextMenu` (empty-selection right-click) with **Paste, Select All, Quick Insert Block** alongside Find, Export, Templates, and AI Actions.
3. **Toggleable Formatting Toolbar (`REQ-DOC-UX-03`)**:
   - Add a header toggle button (`doc-format-toolbar-toggle`, default collapsed, persisted in `localStorage`) that opens/closes a compact formatting bar above the editor canvas (`P, H1–H3, B, I, S, Code, Lists, Todo, Quote, Code Block, Table, Divider, Ask AI`).
   - Works natively in Milkdown via `MilkdownDocSurfaceHandle.execCommand(...)` and gracefully supports insert/select-all/AI commands in Block Mode.
