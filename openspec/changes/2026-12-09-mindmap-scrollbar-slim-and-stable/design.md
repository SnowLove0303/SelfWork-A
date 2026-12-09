# Design: Slim Adaptive Scrollbars, Frozen-Range Drag Kinematics & Compact Sheet Collector

## 1. L0–L4 Layering & Axiom 85 4D Universality Proof
- **L2 Pure Math (`src/components/mindmap/canvasViewportMath.ts`)**:
  - Zero React/DOM dependencies, zero business/domain literals.
  - `effectivePaddingWorld = Math.max(paddingWorld, viewSpan * overscanRatio)` when `overscanRatio > 0`: ensures infinite-canvas roaming margin scales proportionally with viewport span across all zoom levels (`10%..400%`), while preserving exact strict finite-content behavior when `overscanRatio === 0`.
  - `frozenRange?: { scrollMin: number; scrollMax: number }`: when provided during an active pointer drag, `computeAxisScrollbar` projects `viewMin` strictly against `[frozenRange.scrollMin, frozenRange.scrollMax]`, guaranteeing `needed === true` (whenever `frozenRange.scrollMax - frozenRange.scrollMin > viewSpan`) and exact `1:1` thumb displacement per pointer pixel with zero mid-drag shrink or DOM unmount.
  - **Bidirectional Counter-Example Check**:
    - *FP guard*: Degenerate `trackPx <= requestedMinThumbPx` or `frozenRange` with `scrollSpan <= viewSpan` still safely returns `needed: false` and `thumbStartPx + thumbLengthPx <= trackPx`.
    - *FN guard*: Small centered map at `50%` zoom (`contentSpan = 200, viewSpan = 1000, overscanRatio = 0.65`) produces `effectivePaddingWorld = 650`, `scrollSpan = 1500 > 1000`, keeping the scrollbar smoothly active without flashing in/out when panning back to center.
- **L4 Scrollbars (`src/components/mindmap/MindMapCanvasScrollbars.tsx`)**:
  - Invisible `12px` hit track (`h-3` horizontal at `bottom-0.5`, `w-3` vertical at `right-0.5`) wrapping a centered slim pill (`h-1` -> hover/drag `h-1.5` horizontal; `w-1` -> hover/drag `w-1.5` vertical).
  - Track background stays `bg-transparent` at rest and softly fades in on hover/drag; thumb uses subtle surface-adaptive translucent tint (`isLightSurface ? bg-slate-900/20 : bg-white/25` idle; brighter on hover; `bg-sky-400/80` while dragging).
  - `dragSession` state + `dragRef.current` feeds `frozenRange` into `computeAxisScrollbar` for the active axis until `pointerup`/`pointercancel`/`lostpointercapture` (left-button only).
- **L4 Compact Sheet Collector (`src/components/mindmap/MindMapSheetTabs.tsx`)**:
  - Pure L4 presentational redesign keeping the exact same `MindMapSheetTabsProps` contract (`sheets`, `activeSheetId`, `onSelectSheet`, `onAddSheet`, `onRenameSheet`, `onDuplicateSheet`, `onDeleteSheet`) — zero changes needed to `MindMapView.tsx` sheet handlers!
  - Anchored at `absolute bottom-5 left-3.5 z-30` (`data-testid="mindmap-sheet-tabs"`, `data-sheet-count={sheets.length}`, `data-active-sheet-id={activeSheetId}`):
    - Compact fixed-ceiling capsule (`max-w-[240px]`): `[Layers icon] <Active Title (truncate)> <idx/total> [Chevron]` button (`data-testid="sheet-picker-trigger"`) + `|` + `[+]` quick-add button (`data-testid="add-sheet-btn"`).
    - Upward collector popover (`data-testid="sheet-picker-popover"`, `role="dialog"`, `absolute bottom-full left-0 mb-1.5 w-64`): header showing `画布收纳 ({sheets.length})` + `+ 新建画布`; scrollable `role="listbox"` (`max-h-60 overflow-y-auto`) of sheet rows (`data-sheet-tab={sheet.id}`) with active badge, inline rename (Pencil button or `F2`), duplicate, and delete (`sheets.length > 1`).
    - Closes cleanly on outside `mousedown`, capture-phase `Escape` (cancelling rename if active, otherwise closing popover without leaking to canvas), or selecting a sheet.

## 2. Verification Plan
- **Unit Tests (`scripts/test-mindmap-engines.mjs`)**:
  - Verify `overscanRatio` prevents centered-zoomed-out collapse while `overscanRatio: 0` preserves strict fit hiding.
  - Verify `frozenRange` maintains constant `thumbLengthPx`, `needed === true`, and 1:1 thumb tracking when sliding from off-center into center.
- **CDP E2E (`scripts/verify-mindmap.mjs`)**:
  - Probe 6: Verify compact capsule width stays `<= 260px` across 1 → 2 → 3 sheets, upward collector popover opens/lists all sheets (`[data-sheet-tab]`), switches sheets and auto-closes cleanly, and supports `从分支新建画布`.
  - Probe 22B: Verify slim idle visual pill (`<= 5px` height), non-overlapping clearance below sheet capsule, track click pan, AND multi-step sweep drag verifying scrollbar never disappears mid-drag.
- **Visual Inspection**: Capture and inspect updated screenshots via `read_file` showing both slim scrollbars and the compact/expanded sheet collector popover.
