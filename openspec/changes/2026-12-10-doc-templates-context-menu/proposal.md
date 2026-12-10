# Change: Move Document Template Picker Out of Blank Body into Editor Context Menu

## Why
Currently `BlockEditor.tsx` automatically renders the large 4-card `<DocTemplatePicker />` inline directly below the document H1 title whenever `isEmptyDoc` is true. This clutters every newly selected MindMap node document and blank page in `DocsView` with oversized cards. Moving template selection into a clean right-click context menu keeps blank documents crisp and immediately ready for writing.

## What Changes
- Remove automatic inline `<DocTemplatePicker />` rendering on `isEmptyDoc` from `BlockEditor.tsx` so blank documents show only the clean title and editable block canvas.
- Create cohesive `src/components/docs/editor/DocEditorContextMenu.tsx` (portaled to `document.body` with viewport boundary clamping, `Escape` & outside-click close) triggered by right-click inside `BlockEditor`'s scroll/canvas area, exposing `载入模板 ▸` with all `DOC_TEMPLATES` plus quick editor actions (`复制`, `查找与替换`, `导出 Markdown`). (`Shift + Right-Click` preserves native context menu.)
- Update the top toolbar `Sparkles` template button to open the same floating template popover/menu instead of injecting cards inline into the document body.

## Impact
- Affected specs: `doc-templates-context-menu`
- Affected code: `src/components/docs/editor/DocEditorContextMenu.tsx` (new), `src/components/docs/editor/BlockEditor.tsx`, `scripts/verify-mindmap.mjs`
