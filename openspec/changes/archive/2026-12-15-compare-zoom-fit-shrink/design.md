# Design: Viewport-Adaptive Fit-Width & Continuous Zoom-Out (`2026-12-15-compare-zoom-fit-shrink`)

## 1. Engine / Schema / Fixture Triad Split & Class A–D Boundary

| Layer | Role | Target Files | Class Boundary |
|---|---|---|---|
| **L1 Pluggable Schema** | Declarative zoom bounds, step size, fit cap, viewport padding, fallback content width (`COMPARE_ZOOM_POLICY`) | `src/components/compare/formatRegistry.ts` | Class B Policy externalized from code |
| **L2 Engine Primitives** | Pure viewport-to-content fit calculation, effective zoom resolution, monotonic mode transition (`fit_width` -> `manual`), fit reset (`compareZoomEngine.ts`), plus policy-driven snapshot normalization (`compareSessionEngine.ts`) | `src/utils/compareZoomEngine.ts`, `src/utils/compareSessionEngine.ts`, `src/types/compare.ts` | **Class D** — zero format/UI/vendor literals; pure geometric arithmetic |
| **L4 Presentation** | Measure natural page & viewport widths via `ResizeObserver` (`CompareDocxView`, `ComparePdfView`), attach `Ctrl`/`Cmd + wheel` zoom (`CompareDocumentBody`), and expose `适宽` reset + `25%..250%` controls (`ComparePane`, `CompareView`) | `src/components/compare/CompareDocxView.tsx`, `src/components/compare/ComparePdfView.tsx`, `src/components/compare/CompareDocumentBody.tsx`, `src/components/compare/ComparePane.tsx`, `src/components/CompareView.tsx` | Pure UI binding |
| **Sample Fixtures / Tests** | Unit tests + Schema-Swap blind test (`scripts/test-compare-engines.mjs`) and CDP multi-pane `.docx`/`.pdf` shrink verification (`scripts/verify-compare.mjs`) | `scripts/test-compare-engines.mjs`, `scripts/verify-compare.mjs` | Non-production verification |

- **Schema-Swap Blind Test Criterion**: Swap `COMPARE_ZOOM_POLICY` with an orthogonal synthetic policy `{ minPercent: 40, maxPercent: 300, stepPercent: 15, fitMaxPercent: 100, fitPaddingPx: 40, fallbackContentWidthPx: 1000 }` (e.g. a CAD/blueprint tile viewer) in `scripts/test-compare-engines.mjs` and pass all assertions with **`git diff src/utils/compareZoomEngine.ts == 0`**.

---

## 2. Axiom 85 Four-Dimensional Universality Proof (`L2: compareZoomEngine`)

1. **Context Stripping**: Removing `.docx`, `.pdf`, `docx-preview`, `PDF.js`, `ComparePane`, and `SelfWork` leaves `compareZoomEngine.ts` 100% meaningful as a generic 1D viewport-fit and zoom state transition module (`{ viewportWidth, naturalContentWidth, zoomMode, zoomPercent, fittedPercent } -> { nextMode, nextPercent }`).
2. **Non-Externalizability**: Clamping invariants, preventing reverse scale jumps when transitioning from `'fit_width'` to `'manual'`, and computing floored fit percentage from viewport and natural content dimensions are mathematical state transitions that cannot be expressed purely as static JSON key-value lookups.
3. **Universal Invariant**:
   - For any finite `viewportWidth > 0`, `naturalContentWidth > 0`, and policy `[minPercent, fitMaxPercent]`, `computeFitWidthZoomPercent` returns an integer in `[minPercent, Math.min(maxPercent, fitMaxPercent)]` such that `fittedPercent / 100 * naturalContentWidth <= viewportWidth - fitPaddingPx` whenever that scaled width exceeds `minPercent / 100 * naturalContentWidth`.
   - For any `delta < 0` from `'fit_width'` where `fittedPercent > policy.minPercent`, `stepPaneZoom` produces `zoomMode === 'manual'` and `nextZoomPercent < fittedPercent` (strictly monotonic shrink; never jumps up).
4. **$\ge 2$ Orthogonal Scenarios**:
   - Scenario A: Side-by-side multi-pane document reader fitting A4 `.docx` and `.pdf` pages and zooming `25%..250%`.
   - Scenario B (Blind Test): High-density schematic/spreadsheet canvas with policy bounds `[40, 300]`, step `15`, `fitMaxPercent: 100`.

---

## 3. Concrete Input / Decision / Output Examples (Axiom 92)

- **Example 1 (Typical Positive — Narrow Dual-Column `.docx` Auto-Fit)**:
  - Input: Pane `pane-1` width is `470px`, opens `PU-218A msds_CN.docx` whose rendered `section.docx` + padding measures `830px` naturally; initial state is `{ zoomMode: 'fit_width', zoomPercent: 100 }`.
  - Decision: `computeFitWidthZoomPercent(470, 830, policy)` computes `Math.floor(((470 - 28) / 830) * 100) = 53%`.
  - Output: `CompareDocxView` applies `zoom: 0.53`, so full page width is `440px <= 470px` with zero right-edge text/table clipping.
- **Example 2 (Cross-Scenario — Stepping Out From `.pdf` `适宽` Without Reverse Jump)**:
  - Input: Right `.pdf` pane (`470px` wide) renders at `适宽` (`zoomMode: 'fit_width'`, `PDF.js` `page-width` reports `fittedPercent = 56`). User clicks `-` (`delta = -10`) or scrolls `Ctrl + WheelDown`.
  - Decision: `stepPaneZoom({ zoomMode: 'fit_width', zoomPercent: 100 }, -10, 56, policy)` anchors from `fittedPercent = 56` (NOT `100`), computing `{ zoomMode: 'manual', zoomPercent: 46 }`.
  - Output: `ComparePdfView` applies `0.46` (`46%`, strictly smaller than `56%`) and subsequent `-` clicks continue `46% -> 36% -> 26% -> 25%` (`minPercent`), never jumping up to `90%`.
- **Example 3 (Boundary / Counter-Example — Very Wide Pane Cap & One-Click `适宽` Reset)**:
  - Input: User maximizes a single pane (`1400px` wide) in `'fit_width'` mode (`naturalContentWidth = 830px`), then zooms manually down to `25%`, then clicks `适宽`.
  - Decision: `(1400 - 28) / 830 * 100 = 165%` is capped at `policy.fitMaxPercent = 115%` so text does not blow up oversized on ultrawide monitors; clicking `适宽` calls `resetPaneZoomFitWidth()` -> `{ zoomMode: 'fit_width', zoomPercent: 100 }`, restoring automatic `ResizeObserver` fit on layout or splitter changes.

---

## 4. `[ISSUE-03]` Atomic Causal Fix Plan

1. **L1/L2 Engine & Session Bounds**:
   - Define `COMPARE_ZOOM_POLICY` in `src/components/compare/formatRegistry.ts`.
   - Implement `src/utils/compareZoomEngine.ts` cleanly without domain literals.
   - Add `CompareZoomMode` to `src/types/compare.ts` and wire default `'fit_width'` + `25..250` normalization in `src/utils/compareSessionEngine.ts`.
   - Add unit + blind schema-swap tests in `scripts/test-compare-engines.mjs`.
2. **L4 Viewers & Controls**:
   - `CompareDocxView.tsx`: Track container `ResizeObserver` width and rendered `.docx-wrapper > section.docx` natural width (+ wrapper horizontal padding), compute `fittedPercent` via `computeFitWidthZoomPercent`, emit `onFittedPercentChange`, and apply `effectiveZoom / 100` on `stageRef`.
   - `ComparePdfView.tsx`: Respect `zoomMode === 'fit_width'` -> `'page-width'` vs `manual` -> `zoomPercent / 100`; emit `onFittedPercentChange(Math.round(viewer.currentScale * 100))` on `'pagesinit'`, `'scalechanging'`, and container resize.
   - `CompareDocumentBody.tsx`: Pass `zoomMode`, `effectiveZoom`, `onFittedPercentChange`, and attach non-passive `Ctrl`/`Cmd + wheel` listener calling `onStepZoom`.
   - `ComparePane.tsx` & `CompareView.tsx`: Track `fittedZoomByPaneId`, replace hardcoded `Math.max(60, Math.min(180, ...))` with `stepPaneZoom`, add `onResetZoomFitWidth`, and update `···` menu zoom controls (`-`, `适宽 (XX%)` / `XX%`, `+`, plus `适宽` reset button) for all active documents without changing the `h-9` single-row header geometry.
3. **End-to-End CDP Verification**:
   - Extend `scripts/verify-compare.mjs` to assert `.docx` defaults to `适宽` with `sectionRight <= paneRight + 2` in dual-column layout and shrinks continuously down to `25%` via UI zoom-out without reverse jumps on either `.docx` or `.pdf`.
