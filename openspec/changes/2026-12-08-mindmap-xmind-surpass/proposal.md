# Change: MindMap Xmind-Surpass Full Capability Suite & User-Perspective Verification

## Verbatim User Request
> `/goal  分先后做，但全部都要做，给你足够的时间，我许愿你能给我打造一个比XMind 强大100倍的思维导图功能，以及，请务必再开发后站在用户视角检验结果是否正常，避免像标签那会开发完无效；`

## Why
Reverse-engineering Xmind v26.05.01106 against SelfWork's current MindMap implementation revealed 10 concrete capability gaps (including that `MindMapIOModal.tsx` is currently unmounted in `MindMapView.tsx` and drops overlays on export) as well as high-leverage workbench synergies unavailable in standalone Xmind (native bidirectional MindMap Task <-> SelfWork Task List sync). Building all 10 capabilities sequentially across cohesive L1/L2/L3/L4 modules—and locking every single user-facing feature behind deterministic unit tests plus a real headless Chromium CDP user-perspective smoke gate (`pnpm run verify:mindmap`)—delivers a strictly stronger Local-First mind-mapping studio with zero dead buttons.

## Wish Understanding (Axiom 91)
- **implicitExpectations**:
  1. Backward compatibility with existing persisted `MindMapStorageData` documents (zero data loss on upgrade).
  2. Every visible toolbar button, menu item, modal, view switcher, and keyboard shortcut must visibly and persistently work in the real rendered app (no stub UI, no unmounted modals, no silent no-op clicks).
  3. Radical Text Economy (`ui-ux-design-engineering`): crisp 1–3 word labels, zero prose clutter, zero toolbar overflow across 960px–1600px viewports, and zero Tailwind non-scale opacity classes.
  4. Modular L2 pure engines extracted outside monoliths (`MindMapView.tsx` / `MindMapCanvas.tsx`) so maintenance and unit testing remain fast and isolated.
- **assumedInterfaces**:
  - Zero-dependency RFC 1951/PKZIP codec (`zipCodec.ts`) using Web `CompressionStream('deflate-raw')` / `DecompressionStream('deflate-raw')`.
  - Bidirectional Xmind/OPML/Markdown/JSON/High-Fidelity SVG+PNG+PDF codec (`xmindCodec.ts`).
  - Composable multi-structure layout engine (`structureLayout.ts`) supporting per-branch heterogeneous structures.
  - Pure focus/filter/numbering/find-replace state engine (`focusAndFilter.ts`).
  - Editable outliner operations (`outlinerOps.ts`), Gantt & `.ics` engine (`ganttEngine.ts`), L3 MindMap<->Tasks bridge (`mindmapTaskSync.ts`), Pitch slide state machine (`pitchEngine.ts`), and Canvas alignment/zone/masking tools (`canvasTools.ts`).
- **executableVerifiers**:
  - `pnpm run check` (`tsc --noEmit`, all unit tests including `scripts/mindmap-treeOps.test.mjs` and `scripts/test-mindmap-engines.mjs`, responsive toolbar contract, Tailwind opacity guard) -> exit `0`.
  - `pnpm build && pnpm run verify:geometry && pnpm run verify:memo && pnpm run verify:mindmap` -> exit `0` + visual screenshot inspection.
  - `openspec validate --all --strict` -> exit `0`.

## 1:1 Requirements Traceability Matrix (RTM)
| ID | Requirement | Wave | Primary Acceptance Verifier |
| :--- | :--- | :--- | :--- |
| `REQ-01` | Mount & upgrade Import/Export: native bidirectional `.xmind` (multi-sheet + images + overlays), OPML, complete Markdown, Full-Doc JSON, High-Fidelity SVG/PNG/PDF, drag-and-drop file import | Wave 1 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-02` | Multi-Sheet Tabs per document (`+`, rename, duplicate, delete with last-sheet guard, `newSheetFromTopic`, `Ctrl+PageUp/Down`) | Wave 1 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-03` | Multi-Structure Layout Engine (15 structures across MindMap, Logic L/R, Org Down/Up, Tree L/R, Brace L/R, Timeline H/V, Fishbone L/R, Matrix, TreeTable) + per-branch mixed structure + 16 shapes + hand-drawn mode | Wave 2 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-04` | Focus & Navigation: Show Branch Only drill-down with breadcrumb, level-by-level folding (1–9), topic count badges, expand all notes inline, multi-dimensional filter spotlight (dim non-matching), Find & Replace (`Ctrl+H`) | Wave 3 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-05` | High-frequency structural editing & numbering: Insert Parent Topic, Insert Topic Before (`Shift+Enter`), multiline title (`Shift+Enter` while editing), Keep Text Only, Case transforms, Hierarchical Numbering (`1.1.2` / `A` / `a` / `I`), Key Assist shortcut modal | Wave 3 | `mindmap-treeOps.test.mjs` + `verify-mindmap.mjs` |
| `REQ-06` | Editable bidirectional Outliner view (`导图 <-> 大纲`, inline edit, `Tab`/`Shift+Tab` indent/outdent, reorder, todo/note/marker badges, shared undo stack) | Wave 4 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-07` | Gantt & Task Dashboard view + `.ics` export + **Bidirectional Sync with SelfWork 待办清单** via L3 service bridge | Wave 4 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-08` | Pitch Presentation Mode (`演说`, deterministic slide generation from map tree, keyboard navigation, themes, speaker notes) | Wave 4 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-09` | Multi-node / Floating-topic Align & Distribute + Smart Snap Guidelines + Zone Superpowers (Fold/Unfold, Resize-to-Fit, Z-order, Duplicate, Clear Content) | Wave 5 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-10` | Expanded Visual Assets & Utilities: 8-category Marker Catalog (Priority 1–7, Progress Pie 0–100%, Flags, Stars, Arrows, Faces, Symbols, Time), Image Rotation & Lightbox Preview, Region Map Shot PNG capture, Data Masking privacy blur toggle, Template Gallery (8 L1 presets) | Wave 5 | `test-mindmap-engines.mjs` + `verify-mindmap.mjs` |
| `REQ-11` | Real User-Perspective Headless Chromium CDP Smoke Gate (`pnpm run verify:mindmap`) + visual screenshot audit + zero regressions on existing Memo & Toolbar Geometry gates | Wave 6 | `pnpm run verify:mindmap` + `verify:geometry` + `verify:memo` |

## What Changes
- **L1 (`src/types/mindmap.ts`, `src/components/mindmap/catalogs.ts`)**: Backward-compatible schema extensions (`MindMapSheet`, `MindMapStructureType`, `MindMapNumberingConfig`, 16 shapes, hand-drawn flags, zone fold/zIndex, 8-category marker catalog, 8 template presets).
- **L2 (Cohesive Pure Engines under `src/components/mindmap/`)**: `zipCodec.ts`, `xmindCodec.ts`, `structureLayout.ts`, `focusAndFilter.ts`, `outlinerOps.ts`, `ganttEngine.ts`, `pitchEngine.ts`, `canvasTools.ts`, plus targeted updates to `layout.ts`, `treeOps.ts`, `styleEngine.ts`.
- **L3 (`src/services/mindmapTaskSync.ts`, `src/services/db.ts`)**: Safe MindMap storage normalization (backward-compatible multi-sheet hydration) and decoupled MindMap<->Tasks bidirectional sync adapter.
- **L4 (Modular UI Components under `src/components/mindmap/` + wiring in `MindMapView.tsx`)**: Upgraded & mounted `MindMapIOModal.tsx`, `MindMapSheetTabs.tsx`, `MindMapFilterBar.tsx`, `MindMapKeyAssistModal.tsx`, `MindMapOutlinerView.tsx`, `MindMapGanttView.tsx`, `MindMapPitchOverlay.tsx`, `MindMapTemplateModal.tsx`, plus targeted wiring in `MindMapView.tsx`, `MindMapCanvas.tsx`, `MindMapStylePanel.tsx`, `MindMapContextMenu.tsx`, `MindMapFloatingToolbar.tsx`, `MindMapPartitionView.tsx`.
- **L2 Automated Verification**: `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`, `package.json`, `AGENTS.md`.

## Dual Lists (Axiom 84 / 91)
### Planned Changes & Causal Roles
- `[Root Source]` `src/types/mindmap.ts`, `src/components/mindmap/catalogs.ts`: L1 declarative types, marker catalog, and templates.
- `[Root Source]` `src/components/mindmap/zipCodec.ts`, `xmindCodec.ts`, `structureLayout.ts`, `focusAndFilter.ts`, `outlinerOps.ts`, `ganttEngine.ts`, `pitchEngine.ts`, `canvasTools.ts`: L2 pure algorithms and state machines.
- `[State Transition]` `src/components/mindmap/layout.ts`, `treeOps.ts`, `styleEngine.ts`, `src/services/mindmapTaskSync.ts`, `src/services/db.ts`: Layout dispatch, tree mutations, multi-sheet normalization, and Tasks sync boundary.
- `[Consumer Sink]` `src/components/MindMapView.tsx`, `src/components/mindmap/*.tsx`: Thin L4 UI mounting, event wiring, and canvas rendering.
- `[Verification Plane]` `scripts/mindmap-treeOps.test.mjs`, `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`, `package.json`, `AGENTS.md`.

### Preserved Commitments (保持现状承诺清单)
- Existing Launcher, Docs, Memo WYSIWYG editor, Appearance Backdrop, Titlebar, Sidebar, and Rust Tauri core remain untouched.
- All existing `MindMapStorageData` documents without `sheets` MUST hydrate seamlessly as single-sheet documents with zero loss of nodes, styles, relationships, boundaries, summaries, callouts, zones, or undo snapshots.
- All existing toolbar responsive contracts (`pnpm run verify:geometry`), Tailwind opacity guards (`pnpm run check:opacity`), and Memo CDP probes (`pnpm run verify:memo`) MUST stay 100% green.
- No cloud paywalls, sign-in dialogs, Evernote sync, or external network dependencies are introduced (100% Local-First).

## Impact
- Affected specs: `mindmap-xmind-surpass` (ADDED)
- Affected files: `src/types/mindmap.ts`, `src/services/db.ts`, `src/services/mindmapTaskSync.ts`, `src/components/MindMapView.tsx`, `src/components/mindmap/*`, `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`, `package.json`, `AGENTS.md`
