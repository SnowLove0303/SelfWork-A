# compare-zoom-fit-shrink Specification

## Purpose
Provide viewport-adaptive fit-width (`适宽`) auto-scaling across compare panes and continuous monotonic zooming (`25%..250%`, button controls + `Ctrl`/`Cmd + wheel`) without right-edge cropping or scale jumps.

## Requirements

### Requirement: Default Fit-Width (`适宽`) Scaling Across Compare Panes
Compare panes MUST default to `'fit_width'` (`适宽`) zoom mode so loaded documents (including `.docx` via `docx-preview` and `.pdf` via `PDF.js`) automatically scale to fit the available pane viewport width across `2-col`, `3-col`, `4-col`, `2x2` grid, and splitter-drag resizes without horizontal right-edge cropping.

#### Scenario: Narrow dual-column or split-dragged `.docx` pane fits full page width automatically
- **WHEN** a `.docx` document with wider natural page geometry (e.g., A4 `~830px`) is opened in a compare pane narrower than its natural width while `zoomMode` is `'fit_width'`
- **THEN** `CompareDocxView` measures the container width and natural document page width via `ResizeObserver` and applies `computeFitWidthZoomPercent` (capped by `fitMaxPercent`)
- **AND** the rendered page fits within the pane viewport width without clipping its right edge or requiring manual horizontal scrolling

#### Scenario: User drags pane splitter or changes layout mode while in `适宽`
- **WHEN** the user resizes a pane via splitter drag, switches between `双栏`/`三栏`/`2×2`, or maximizes/restores a pane while `zoomMode` is `'fit_width'`
- **THEN** both `.docx` and `.pdf` viewers automatically recompute fit-width scaling to match the new pane width

---

### Requirement: Continuous Monotonic Zoom-Out Down To `minPercent` (`25%`) & `Ctrl+Wheel` Zoom
Compare panes MUST allow manual zooming across `[COMPARE_ZOOM_POLICY.minPercent, COMPARE_ZOOM_POLICY.maxPercent]` (`25%..250%`), MUST transition monotonically from `'fit_width'` to `'manual'` anchored on the actual rendered fit percentage (never jumping upward when zooming out), MUST support `Ctrl`/`Cmd + wheel` zoom over the document body, and MUST provide a one-click `适宽` reset action.

#### Scenario: Clicking zoom-out from `.pdf` or `.docx` `适宽` mode shrinks below the fitted scale down to 25%
- **WHEN** a pane is in `'fit_width'` mode with actual fitted percentage `56%` and the user clicks `-` (`-10`) or scrolls `Ctrl`/`Cmd + WheelDown`
- **THEN** `stepPaneZoom` transitions the pane to `{ zoomMode: 'manual', zoomPercent: 46 }` (`< 56%`, never jumping to `90%`)
- **AND** repeated zoom-out actions continue shrinking monotonically until clamping cleanly at `25%`

#### Scenario: Clicking `适宽` restores automatic viewport-width fitting
- **WHEN** a pane is in `'manual'` zoom mode (e.g., `25%` or `150%`) and the user clicks the `适宽` reset button in the pane `···` menu
- **THEN** the pane resets to `zoomMode: 'fit_width'` and immediately re-applies fit-width scaling for its current viewport width
