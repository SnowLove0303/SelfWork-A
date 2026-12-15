# Change: Viewport-Adaptive Fit-Width & Continuous Zoom-Out (`[ISSUE-03]`)

## Why
In `多栏阅览` (`CompareView`), narrow multi-pane layouts (dual-column `~480px`, three-column `~380px`, `2x2` grid `~420px`, or user-dragged splitters) frequently render `.docx` documents (`docx-preview` natural A4 width `~830px`) cropped on the right edge (`"无法缩小"`). Three compounding causes create this failure:
1. Only `PDF.js` supported `'page-width'` (`适宽`) auto-fitting; `CompareDocxView` applied fixed `zoomPercent / 100` (`100%` by default), clipping wide pages horizontally.
2. `CompareView` clamped `zoomPercent` at a `60%` floor (`60%..180%`, `50%..200%` in snapshot restoration), which is still too wide in `3-col` or narrow dragged split panes (`830 * 0.6 = 498px`).
3. Clicking `-` from `适宽` on `.pdf` (where `zoomPercent === 100` was overloaded to mean `'page-width'`, e.g., visually `55%`) stepped `100 - 10 = 90%`, causing `.pdf` to **zoom IN** instead of **zooming OUT**.
4. Users lacked `Ctrl`/`Cmd + wheel` smooth zoom and a one-click `适宽` reset button across formats.

## What Changes
- **L1 Policy (`src/components/compare/formatRegistry.ts`)**: Add `COMPARE_ZOOM_POLICY` (`minPercent: 25`, `maxPercent: 250`, `stepPercent: 10`, `fitMaxPercent: 115`, `fitPaddingPx: 28`, `fallbackContentWidthPx: 830`).
- **L2 Pure Zoom Engine (`src/utils/compareZoomEngine.ts`)**: Add zero-domain-literal pure primitives `computeFitWidthZoomPercent`, `resolveEffectiveZoomPercent`, `stepPaneZoom`, and `resetPaneZoomFitWidth`, plus unit & schema-swap blind tests in `scripts/test-compare-engines.mjs`.
- **Types & Session (`src/types/compare.ts`, `src/utils/compareSessionEngine.ts`)**: Introduce `CompareZoomMode = 'fit_width' | 'manual'`, default new panes to `zoomMode: 'fit_width'`, and normalize persisted snapshot zoom bounds to `25..250`.
- **L4 Viewer & Pane Integration (`CompareDocxView.tsx`, `ComparePdfView.tsx`, `CompareDocumentBody.tsx`, `ComparePane.tsx`, `CompareView.tsx`)**:
  - Enable container-aware `适宽` auto-fit on `.docx` (`ResizeObserver` measuring `.docx-wrapper > section.docx` natural width vs scroll viewport) and report live fitted scale on both `.docx` and `.pdf`.
  - Fix monotonic stepping out from `适宽` (starts from `fittedPercent`, never `100%`), extend manual zoom range to `25%..250%`, add one-click `适宽` reset pill + `- / % / +` controls in `ComparePane`'s `···` menu, and add `{ passive: false }` `Ctrl`/`Cmd + wheel` pane zoom without disturbing the `h-9` single-row pane header.
  - Extend `scripts/verify-compare.mjs` with automated `.docx` default fit-width and monotonic shrink-to-25% verification for both `.docx` and `.pdf`.
