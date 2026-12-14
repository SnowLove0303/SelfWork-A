# Tasks: 2026-12-14-compare-symmetric-minimal-polish

## Ordered Atomic Task Queue
- [x] **T1: Unified Header Height Tokens (`ctrl-header`), Paper Stage Tokens & Crisp `.vk-compare-scroll`**
  - Add `ctrl-header: '40px'` in `tailwind.config.js`; refine `.vk-pdf-stage-bg` / `.vk-docx-preview-scroll` paper margins and `.vk-compare-scroll` unmistakable thumb/track contrast in `src/styles/globals.css`.
- [x] **T2: Minimal Aligned Explorer Sidebar (`CompareExplorerSidebar.tsx` + `CompareToolbar.tsx`)**
  - Match Explorer header (`h-ctrl-header`) with `CompareToolbar` (`h-ctrl-header`).
  - Declutter Explorer top icons to `拆分双树` & `收起`; replace cramped permanent path bar & wrapped chip wall with clean `[↑] [目录名 ▾]` Popover + `[筛选 ▾] [搜索]` row.
- [x] **T3: 100% Symmetrical Minimal Pane Headers (`ComparePane.tsx`)**
  - Standardize every pane header to identical controls (`[栏i][Pin][文件名] ... [< 队列 ▾ >][📁][···][⤢][×]`); consolidate PDF mode/page stepper, Office native/built-in toggle, Excel grid toggle, fit-width/zoom, and outline into organized sections inside `···`.
- [x] **T4: Responsive PDF `'page-width'` Default Fit & Clean Margins (`ComparePdfView.tsx`)**
  - Support `'fit-width'` default mode (`currentScaleValue = 'page-width'`) with `ResizeObserver` refit when pane boundary is dragged, plus clean `12px 16px` stage padding and `10px` subtle page separation.
- [x] **T5: Full Verification (`verify-compare.mjs`, `verify:geometry`, `pnpm check`, `cargo test`, `ui-slop`, `/ortho-audit`), Archive & Release Sync**
