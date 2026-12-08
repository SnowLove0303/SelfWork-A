# Proposal: Xmind-Grade Borderless Inline Editing for MindMap

## 1. Original User Request & Confirmed Decisions (100% Verbatim)
- **Original Request**: 「思维导图输入不要用框中框，看看 Xmind是怎么做的」
- **Evidence**: User screenshot showing a sharp rectangular blue `:focus-visible` box rendered inside the rounded blue-bordered「中心主题」node card.
- **Gate 1 Confirmed Decisions**:
  - **Decision 1 → Option A**: Retain `双击 / F2` to edit and `Space` to collapse/expand, AND add direct type-to-edit on a selected node (typing printable characters or IME immediately enters borderless inline editing; `Esc` cleanly restores the original title).
  - **Decision 2 → Option A**: Unify ALL MindMap inline editors (topic nodes, callouts, boundary titles, zone titles, relationship labels, outliner rows, sheet tab rename) under the Xmind-style zero-inner-box inline editing surface.

## 2. 1:1 Requirement Traceability Matrix (RTM)

| Req ID | Issue Link | Requirement Summary | Executable Verifier |
|---|---|---|---|
| **REQ-01** | `[ISSUE-01]` | Zero inner box ("无框中框") on topic node inline editing: `outlineStyle === 'none'`, `borderWidth === '0px'`, `boxShadow === 'none'`, transparent background, hidden scrollbar | `pnpm run verify:mindmap` (DOM computed-style + real screenshot visual inspection) |
| **REQ-02** | `[ISSUE-02]` | Real-time live card expansion while typing & multiline `Shift+Enter` without clipping, internal scrolling, or dirtying Undo history before commit; IME composition-safe `Enter` | `node scripts/test-mindmap-engines.mjs` + `pnpm run verify:mindmap` (live width/height growth & `scrollWidth <= clientWidth` assertions) |
| **REQ-03** | `[ISSUE-03]` | Zero-jump continuity entering/exiting edit mode (keep numbering/markers/checkboxes/priority/bottom badges in place and honor `resolved.textAlign`) | `pnpm run verify:mindmap` (node rect & title alignment check + before/during/after edit screenshots) |
| **REQ-04** | `[ISSUE-04]` | Unified borderless inline editing across all MindMap inline inputs (callout, boundary title, zone title, relationship label, outliner row, sheet tab rename) | `pnpm run verify:mindmap` (Outliner + Sheet tab + Callout computed `outlineStyle === 'none'` check + Outliner screenshot) |
| **REQ-05** | Decision 1A | Direct type-to-edit on a selected node while preserving `Space` (collapse/expand), `/` `?` (collapse/expand all), `F2`/double-click, and `Esc` cancel-restore | `pnpm run verify:mindmap` (select node → type text directly → `Esc` restores original → type again + `Enter` commits) |

## 3. Dual Authorization Lists

### A. Proposed Mutation Scope (Causal Roles)
1. **`src/styles/globals.css`** *(L1 Universal Surface Token)*: Define reusable `.vk-inline-editor` borderless embedded-editor surface class (zero outline/border/box-shadow/scrollbar, crisp caret) while preserving WCAG `:focus-visible` rings for all standalone form controls.
2. **`src/components/mindmap/layout.ts`** *(L2 Pure Layout Metric Engine — Class D)*: Extend `MindMapDimensionContext` with generic `liveTextOverrides?: ReadonlyMap<string, string>` so layout bounds dynamically measure live drafts without mutating persisted snapshots.
3. **`src/components/mindmap/MindMapCanvas.tsx`** *(L4 Canvas Renderer)*: Wire `liveEditDraft` → `liveTextOverrides`, apply `vk-inline-editor` to topic/callout/boundary/zone/relationship inline editors, preserve badges/numbering & text alignment during editing for zero jump, guard IME composition on `Enter`, and accept `editSeed` for direct type-to-edit.
4. **`src/components/MindMapView.tsx`** *(L4 Workbench Controller)*: Wire direct type-to-edit (`editSeed` state) on single selected node in `map` view without disturbing `Space`, `/`, `?`, `Enter`, `Tab`, `F2`, or modifier shortcuts.
5. **`src/components/mindmap/MindMapOutlinerView.tsx`** *(L4 Outliner)*: Apply `vk-inline-editor` to inline row `<input>`.
6. **`src/components/mindmap/MindMapSheetTabs.tsx`** *(L4 Sheet Tabs)*: Apply `vk-inline-editor` to inline sheet rename `<input>`.
7. **`scripts/test-mindmap-engines.mjs`** & **`scripts/verify-mindmap.mjs`** *(L2 Verification Gates)*: Add unit test for `liveTextOverrides` layout expansion + real-user CDP probe verifying zero inner box, live auto-grow, Outliner/Sheet borderless focus, direct type-to-edit + `Esc` restore, and visual edit-state screenshot capture.

### B. Unchanged Commitments (Explicitly Out of Scope)
- Standalone buttons, modal form inputs (`vk-input`), dropdowns, links, and toolbar controls retain full WCAG 2.2 AA `:focus-visible` focus rings.
- Existing MindMap shortcuts (`Space` = collapse/expand, `Tab` = child, `Enter` = sibling, `Shift+Enter` = insert before / newline in edit, `F2` = edit, `/` `?` = collapse/expand all, `Ctrl+Z/Y` = undo/redo) remain 100% preserved.
- Memo editor (`verify:memo`), Toolbar geometry (`verify:geometry`), multi-sheet persistence, and all 15 layout structures remain untouched in behavior and regression-verified.
