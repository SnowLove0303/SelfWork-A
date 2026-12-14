# Design: Compare Minimal Single-Row Header, Visible Scrollbars, Universal Split Resizers & 2×2 4-Pane Default

## 1. L0–L4 Layering & Class A–D Classification
| Layer | Module / Asset | Responsibility | Class |
| :--- | :--- | :--- | :--- |
| **L1** | `src/styles/globals.css`, `src/components/compare/formatRegistry.ts` | `.vk-compare-scroll` theme-parameterized scrollbar track/thumb CSS tokens; `COMPARE_LAYOUT_MODES` declarative 3-mode schema (`双栏`, `三栏`, `四栏` -> `2x2-grid`) | B (Policy/Schema) |
| **L2** | `src/utils/splitLayoutEngine.ts` | Pure axis-agnostic normalized split-weight math (`normalizeSplitWeights`, `dragSplitBoundary`, `nudgeSplitBoundary`, `computeEqualWeights`) with unit tests + blind schema test | D (Missing Universal Primitive) |
| **L3** | `src/utils/compareSessionEngine.ts` | Legacy `'4-cols'` -> `'2x2-grid'` layout normalization and optional split weight persistence normalization | C (ACL Normalization) |
| **L4** | `src/components/ui/PanelResizeHandle.tsx`, `src/components/CompareView.tsx`, `src/components/compare/ComparePane.tsx`, `src/components/compare/ComparePdfView.tsx`, `src/components/compare/CompareDocumentBody.tsx`, `src/components/compare/CompareDocxView.tsx`, `src/components/compare/CompareExcelView.tsx` | Unified 1-row pane header + path popover; PDF page/mode controls lifted into header or compact overlay/menu without extra horizontal strip; multi-axis `PanelResizeHandle` integration suspending native HWNDs while dragging | L4 Presentation |

## 2. Axiom 85 Universality Proof for `splitLayoutEngine.ts` (L2)
1. **情境剥离**: The engine operates exclusively on generic numeric fraction arrays `readonly number[]` and a caller-supplied `minFraction`, with zero knowledge of Compare panes, file formats, DOM, or screen pixels.
2. **不可外部化**: Adjacent complementary conservation (`new[i] + new[i+1] === old[i] + old[i+1]` and `sum(weights) === 1.0` under clamping `[min, sum - min]`) is pure stateful proportion arithmetic, not a static lookup table.
3. **通用不变量**: `sum(normalizeSplitWeights(w, n)) === 1`, every element `>= clampedMin`, and dragging boundary `i` never mutates `weights[k]` for `k ∉ {i, i+1}` nor violates container bounds.
4. **>= 2 正交场景**: Verified identically across horizontal `2-cols` / `3-cols` pane columns, vertical/horizontal `2x2-grid` rows & columns, and arbitrary N-slot blind splitters (`n = 5`, custom `minFraction = 0.08`) in `scripts/test-compare-engines.mjs`.

## 3. UI & Interaction Architecture
- **Pane Header (`ComparePane.tsx`)**: Collapses from permanent 2 rows (+ format Row 3) down to **1 consistent `38px` row** across all document types:
  - Left: `栏 i` badge, Pin button, Document Title (or bound folder summary), optional search hits badge.
  - Center/Right:
    - Compact **Path / Folder Pill** (`📁 目录名`, showing full path in `title` tooltip; clicking opens a crisp Path & Quick-Dir Popover containing the editable path input + `Go` + `浏览选择文件夹` + `最近/置顶目录` + `扫描子目录`), completely removing the heavy permanent Row 2 dark address bar when reading;
    - When bound folder exists: `< dir pos/total ▾ >` carousel switcher;
    - Compact view controls: PDF page stepper (`< pg/total >`) & mode toggle (`PDF.js / 原生 / 文本`) or Native/OSS toggle (`原生 / 内置`) rendered inline/in `···` Menu so **zero 3rd horizontal strip** ever appears inside `ComparePdfView` or `CompareDocumentBody`!
    - `···` More menu (zoom `- / 100% / +`, PDF mode / Office Print PDF / Document Outline drawer, open single file, internal SelfWork doc, external open, excerpt to task/doc), Maximize, Close.
  - Empty / No-folder Pane keeps a convenient direct path bar + folder picker right in the empty stage card so initial setup stays one click away.
- **High-Visibility Scrollbars (`"滑动框"`)**:
  - Dedicated `.vk-compare-scroll` class (`10px` vertical/horizontal thickness, visible subtle track divider, high-contrast rounded thumb `--vk-scroll-thumb-compare` with hover/active states in both Dark and Light themes) applied to `ComparePdfView`, `CompareDocxView`, fallback text/markdown scrollers, and `CompareExplorerSidebar`.
- **Universal Boundary Dragging (Fixed Container Bounds)**:
  - `PanelResizeHandle` gains `orientation: 'vertical' | 'horizontal'` (keeping `w-0` / `h-0` zero-footprint layout semantics).
  - `CompareView`:
    - `2-cols` and `3-cols`: Flex row where pane `i` gets `flexGrow: weight[i]`, `flexShrink: 1`, `flexBasis: 0` (removing conflicting `flex-1`), separated by `n - 1` vertical `PanelResizeHandle`s; dragging divider `i` calls `dragSplitBoundary` in real time using `stageRef` width.
    - `2x2-grid` (`四栏`): Grid with `gridTemplateColumns` from `gridColWeights` (`[w0, w1]`) and `gridTemplateRows` from `gridRowWeights` (`[h0, h1]`), plus full-height centered vertical `PanelResizeHandle` at `left: col0 * 100%` and full-width horizontal `PanelResizeHandle` at `top: row0 * 100%` (plus 4-way center corner handle & double-click reset to `50% / 50%`).
    - Any active drag (`draggingSplit || explorerResize.isDragging`) sets `nativeSuspended = true` on `CompareView` so Win32 `IPreviewHandler` child `HWND`s immediately yield pointer events cleanly and re-mount at the new bounds upon release.
