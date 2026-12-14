# Design: Minimal, Aligned, Symmetrical Compare UI Polish

## 1. L0–L4 Layering & Class Classification
| Layer | Asset | Change | Class |
| :--- | :--- | :--- | :--- |
| **L1** | `tailwind.config.js`, `src/styles/globals.css` | Shared aligned `ctrl-header: '40px'` spacing token; neutral paper stage background (`--vk-paper-stage-bg`) and high-contrast `.vk-compare-scroll` track/thumb tokens | B (Tokens/Styles) |
| **L2** | Unchanged | Reuse existing `splitLayoutEngine.ts`, `compareSessionEngine.ts`, `folderQueueEngine.ts` without modifying core logic | — |
| **L3** | Unchanged | Existing ACL normalization & decoders untouched | — |
| **L4** | `CompareToolbar.tsx`, `CompareExplorerSidebar.tsx`, `ComparePane.tsx`, `ComparePdfView.tsx`, `CompareDocxView.tsx` | Unified `40px` toolbar alignment, minimal Explorer 2-strip header + Directory Popover, 100% symmetrical pane header, PDF `'page-width'` default fit + clean stage margins | L4 Presentation |

## 2. Structural Symmetry Invariants
- **Top Chrome Baseline Alignment**: Both `CompareExplorerSidebar` top strip and `CompareToolbar` share exact height `h-ctrl-header` (`40px`) and bottom hairline border, producing an unbroken horizontal line across the entire workbench.
- **Pane Header Symmetry**: Every `ComparePane` header (`h-9` = `36px`) contains the exact same slot layout (`[栏i][Pin][Title] ... [< Queue >][📁][···][⤢][×]`) regardless of loaded format (`docx`, `doc`, `pdf`, `xlsx`, `md`, `idle`). Format-specific view modes (`PDF.js / 原生PDF / 文本`, `原生 / 内置`, `工作簿 / 检索表`), zoom (`适宽` / `-` / `100%` / `+`), and `文档大纲` live uniformly inside the organized `···` menu.
- **PDF Paper Stage**: When `zoomPercent === 100` (default fit mode), `PDFViewer.currentScaleValue` tracks `'page-width'` automatically (re-fitting smoothly on column/grid ResizeObserver changes!), surrounded by symmetrical stage padding (`p-3`) on `--color-canvas-subtle` with subtle hairline page elevation instead of pure black `#13171c` voids.
