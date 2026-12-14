# Change: 2026-12-14-compare-symmetric-minimal-polish

## Why
Live desktop inspection (`media_1797228700073_0bf45f57.jpg`) exposed remaining visual clutter, header asymmetry across mixed formats, cramped Explorer sidebar rows/chips, harsh black page gaps in PDF view without fit-width scaling, and low-contrast vertical/horizontal scrollbars inside PDF viewports. The user explicitly requested: `精简、对齐、对称、无过多无用内容/工具`.

## What Changes
1. **Left Explorer Sidebar Slimming & Alignment (`CompareExplorerSidebar.tsx`)**:
   - Align Explorer top bar height strictly with `CompareToolbar` (`h-ctrl-header` = `40px`).
   - Reduce top actions to essentials (`栏 1..N` tabs + `[拆分双树]` + `[收起]`).
   - Replace the permanently truncated raw path input bar and wrapped chip strip (`常用/最近目录`) with a clean `[↑] [当前目录名 ▾]` Popover selector (supporting path pasting, browsing, pinning, sync-to-all, and recent directories) + crisp single-line `[格式筛选 ▾] [搜索...]`.
2. **100% Symmetrical Minimal Pane Headers (`ComparePane.tsx`)**:
   - Every pane (`栏 1`..`栏 4`) across every format renders the identical crisp header geometry (`[栏i][Pin][文件名] ... [< 队列 ▾ >][📁][···][⤢][×]`), moving format-specific switches (`PDF.js/原生/文本`, `原生/内置`, `工作簿/检索表`, `适宽/缩放`, `大纲`) cleanly into the unified `···` Popover so headers never drift asymmetrically by file type.
3. **Clean PDF & Paper Canvas + Auto Fit-Width + High-Contrast Scrollbars (`ComparePdfView.tsx`, `CompareDocxView.tsx`, `globals.css`)**:
   - Default PDF.js scale to comfortable `'page-width'` fit (`fitWidth: true` when `zoomPercent === 100`, with symmetric padding and subtle neutral slate stage `--color-canvas-subtle` + `10px` soft page separation instead of harsh pure-black gap bars).
   - Strengthen `.vk-compare-scroll` track & thumb contrast so vertical and horizontal scrollbars remain crisp against white paper margins in both Dark and Light themes.
