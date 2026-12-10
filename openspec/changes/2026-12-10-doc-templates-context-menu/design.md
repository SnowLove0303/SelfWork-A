# Design: Right-Click Template Context Menu for BlockEditor

## 1. Clean Blank Canvas
- Delete the inline `{(isEmptyDoc || showTemplatePicker) && ... <DocTemplatePicker />}` block from the document body flow in `BlockEditor.tsx`.
- Empty documents (including unbound MindMap node virtual drafts) immediately show only the clean H1 title and first editable paragraph block.

## 2. Cohesive `DocEditorContextMenu.tsx` (L4 UI, Portaled)
- Props: `position: { x: number; y: number } | null`, `hasSelection: boolean`, `onSelectTemplate`, `onCopySelection`, `onOpenFind`, `onExportMarkdown`, `onClose`.
- Renders via `createPortal(..., document.body)` with viewport clamping (`computePopoverPosition` or pure coordinate clamp) so it never clips near right/bottom edges (especially in 40% right split pane!).
- Displays a crisp `载入模板` section listing `DOC_TEMPLATES` (icon + name + category pill, hover description tooltip) + separator + compact quick actions (`复制选中文本` when `hasSelection`, `查找与替换`, `导出 Markdown`).
- Supports `Escape` (capture phase), outside `mousedown`, and scroll dismissal.
- Right-clicking with `Shift` held bypasses the custom menu to allow native browser context menu when needed.
- Clicking the existing toolbar `Sparkles` (`技术模板库`) button opens the same menu anchored cleanly below the button (never injecting cards into the document body).
