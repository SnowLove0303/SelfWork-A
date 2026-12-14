# Change: 2026-12-14-compare-minimal-ui-scroll-resizers

## Summary
Redesign the Multi-Pane Compare Reader (`compare`) viewport chrome, scrollbars, multi-axis boundary resizers, and 4-pane 2×2 grid layout in response to live desktop UX issues:
1. Eliminate stacked multi-row pane headers (`ComparePane` permanent Row 2 path bar + per-format Row 3 bars inside `ComparePdfView` / `CompareDocumentBody`) by unifying every pane onto a clean, consistent single-row header (`栏号 + Pin + 文件名 + 目录轮播 + 紧凑路径编辑弹层 + 内置视图/页码控件 + ··· + 最大化 + 关闭`).
2. Restore crystal-clear, high-contrast vertical & horizontal scrollbars (`"滑动框"`) across PDF.js, DOCX, Excel, Markdown/Text, and Explorer viewports in both Dark and Light themes.
3. Introduce an L2 pure proportion engine (`splitLayoutEngine.ts`) and unified vertical/horizontal `PanelResizeHandle` dividers across **all** multi-pane layouts (`2-cols`, `3-cols`, and `2x2-grid`), enforcing strict total-width/height conservation (`sum = 1.0`), persisting layout weights, and suspending Win32 `IPreviewHandler` child `HWND`s cleanly during any divider drag.
4. Make `四栏` map directly to the 2×2 top-bottom/left-right grid (`2x2-grid`) as the standard 4-pane layout (migrating any legacy `'4-cols'` preference cleanly in L3).

## Problem Ledger Covered
- `[ISSUE-01]`: Cluttered, mismatched multi-row pane headers (Row 2 full-width path input + PDF Row 3 bar).
- `[ISSUE-02]`: Faint/invisible document scrollbars (`"滑动框"`) on PDF.js and scrollable document panes.
- `[ISSUE-03]`: Missing free boundary dragging on `3-cols` and `2x2-grid` (and pointer capture loss over Win32 native `HWND`s).
- `[ISSUE-04]`: `四栏` defaulting to squeezed 1×4 skinny strips instead of 2×2 top-bottom/left-right layout.
