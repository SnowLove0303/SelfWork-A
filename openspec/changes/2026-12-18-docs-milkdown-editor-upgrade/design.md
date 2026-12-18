# Design: Docs Milkdown Editor, Full-Width Layout, Zoom & Select-All (`2026-12-18-docs-milkdown-editor-upgrade`)

## 1. Architecture & L0–L4 Layering (Axiom 84 / 97)

```text
L0 (Protocol Constants)
  CommonMark / GFM grammar, ProseMirror node/mark names, W3C keyboard keys

L1 (Pluggable Policies & Catalogs)
  src/components/docs/editor/docEditorPolicies.ts
    - DOC_EDITOR_ZOOM_POLICY (min/max/step/default/storageKey)
    - DOC_EDITOR_WIDTH_POLICY (modes/default/readingMaxWidthPx/storageKey)
    - DOC_EDITOR_MODE_POLICY (modes/default/customBlockTypes/storageKey)
    - DOC_EDITOR_SELECT_ALL_POLICY (scopedNodeTypes/ignoredTags)
    - DOC_ORDERED_LIST_POLICY (continuableBlockTypes/resetBlockTypes)
    - DOC_MILKDOWN_SLASH_ITEMS (declarative slash command entries)

L2 (Pure Generic Engines — 0 DOM / 0 localStorage / 0 DB / 0 business literals)
  src/utils/docViewportEngine.ts        (zoom math, width mode, editor mode resolver)
  src/utils/docSelectAllEngine.ts       (scoped Ctrl+A decision state machine & clipboard serializer)
  src/utils/docListNumberingEngine.ts   (continuous ordered-list sequence computation)
  src/utils/docMilkdownCodec.ts         (lossless DocBlock[] <-> Markdown bidirectional codec + ID alignment)

L3 (ACL / Boundary Services)
  src/services/markdownExport.ts        (uses docListNumberingEngine for real 1., 2., 3. export)
  src/services/markdownImport.ts        (preserves list indent / explicit ordered number metadata)

L4 (Cohesive UI Components, Hooks & Styles — ALL new modules <35 KB, zero monolith stacking)
  src/components/docs/editor/MilkdownDocSurface.tsx      (ProseMirror/Milkdown unified editor surface)
  src/components/docs/editor/MilkdownFloatingUi.tsx      (floating selection toolbar + slash menu)
  src/components/docs/editor/useDocEditorViewport.ts     (zoom, width, mode state & scoped shortcuts)
  src/components/docs/editor/DocEditorControlsBar.tsx    (header width/mode toggles + bottom-right zoom pill)
  src/components/docs/editor/useBlockModeSelectAll.ts    (Ctrl+A / copy / cut / delete / paste-replace in Block Mode)
  src/components/docs/editor/BlockEditor.tsx             (container delegating to new modules)
  src/styles/milkdown-editor.css                         (semantic Milkdown styles + --doc-zoom em scaling)
```

---

## 2. Tripartite Separation (Engine / Schema / Fixture) & Class A–D Triage

| Layer / Artifact | Classification | Responsibility | Blind Schema-Swap Guarantee |
| :--- | :--- | :--- | :--- |
| `docViewportEngine.ts`, `docSelectAllEngine.ts`, `docListNumberingEngine.ts`, `docMilkdownCodec.ts` | **Engine Primitives (L2, Class D)** | Pure deterministic algorithms accepting all bounds, node-type whitelists, and continuity rules via parameters. Zero hardcoded workspace names or magic thresholds. | Passing an orthogonal custom policy (`zoom [0.5, 3.0] step 0.25`, `customBlockTypes: ['chart']`, `scopedNodeTypes: ['callout']`, `continuableBlockTypes: ['quote']`) passes unit tests with `git diff == 0` on engine code. |
| `docEditorPolicies.ts` | **Pluggable Schema (L1, Class B)** | Concrete SelfWork defaults (`full` width, 70%–200% zoom, 6 non-Markdown custom block types, `code_block`/`table_cell` 2-stage select-all, slash commands). | Swappable without touching L2 logic. |
| `markdownImport.ts` / `markdownExport.ts` | **ACL Boundary (L3, Class C)** | Normalizes external Markdown files and exports valid sequential Markdown. | Keeps dirty/legacy inputs out of L2. |
| `scripts/test-docs-editor-upgrade.mjs`, `scripts/verify-docs-editor.mjs` | **Sample Fixtures & Verifiers** | Concrete test documents (nested lists, tables, code blocks, 240-block long doc, custom blocks, wide viewports). | Never leaks fixture IDs into L1/L2/L4. |

---

## 3. Axiom 85 Four-Dimensional Universality Proof (For All L2 Class D Modules)

1. **`docViewportEngine.ts`**
   - *Context stripping*: Holds even if SelfWork's current 70%–200% range or 6 custom block types are deleted.
   - *Why not externalizable to L1 alone*: Clamping, floating-point-safe stepping (avoiding `1.1 + 0.2 = 1.3000000000000003`), percentage rounding, and mode fallback invariants require deterministic algorithmic guarantees.
   - *Universal invariants*: `min <= clampZoom(x, p) <= max`; monotonic `stepZoom(z, +1) >= z`; `resolveEditorMode` never selects a lossy mode when an unsupported block type is present.
   - *>=2 orthogonal scenarios*: (a) Docs editor `70%–200%` / `full` vs `reading` / 6 custom types; (b) Blind-test custom reader `50%–300% step 25%` / custom types `['chart', 'kanban']`.
2. **`docSelectAllEngine.ts`**
   - *Context stripping*: Pure focus/scope transition table independent of ProseMirror or `BlockEditor`.
   - *Why not externalizable*: State transition priority (`ignoredTag > outsideEditor > scopedNode not fully selected > document`) is a control-flow invariant.
   - *Universal invariants*: Ignored form inputs ALWAYS return `'ignore'`; non-scoped body prose ALWAYS returns `'select_document'` on 1st press; scoped container returns `'select_scope'` when partial and `'select_document'` when already full.
   - *>=2 orthogonal scenarios*: (a) ProseMirror code block / table cell 2-stage vs prose 1-stage; (b) Blind-test custom scope `['footnote', 'callout']` and `<textarea>` isolation.
3. **`docListNumberingEngine.ts`**
   - *Context stripping*: Applies to any flat block stream representing indented/interleaved lists.
   - *Why not externalizable*: Stateful sequence tracking across arbitrary block arrays with reset/continue sets is a graph/stream algorithm.
   - *Universal invariants*: Monotonically increasing positive integers within a continuous list group; strict reset to `1` after any reset boundary; respects explicit `start` / `listNumber` override when provided.
   - *>=2 orthogonal scenarios*: (a) Ordered list interleaved with nested bullets & inline-code paragraphs (matching user screenshot); (b) Blind-test custom policy where `'quote'` continues and `'p'` resets.
4. **`docMilkdownCodec.ts`**
   - *Context stripping*: Generic bidirectional AST/Markdown <-> flat `DocBlock[]` serializer & ID-preserving aligner.
   - *Why not externalizable*: Bidirectional conversion with HTML entity safety, page-link round-tripping (`#/page/<id>`), nested list flattening/reconstruction, and deterministic ID preservation is pure data-structure transformation.
   - *Universal invariants*: Round-trip preserves block text and structure; unchanged blocks retain exact original `id`; zero raw `<script>` or unescaped HTML injection; custom block detection is declarative via injected `customBlockTypes`.
   - *>=2 orthogonal scenarios*: (a) Rich technical prompt doc (headings, nested ordered+bullet lists, inline code, fenced code, GFM table, todo, page-link); (b) Minimal single-paragraph & 240-block long document (`doc_long` with `long_b_0..239` ID alignment).

---

## 4. Concrete Input / Decision / Output Examples (Axiom 92)

### Example 1 — Positive Case (`Ctrl+A` in prose vs code block)
- **Input A**: `{ targetTag: 'DIV', isContentEditable: true, insideEditor: true, scopeNodeType: 'paragraph', isScopeFullySelected: false }`
  - **Decision**: Not ignored tag, inside editor, `'paragraph'` not in `scopedNodeTypes`.
  - **Output**: `'select_document'` -> selects entire document body immediately; `Ctrl+C` copies full document; `Backspace` clears to 1 blank paragraph; `Ctrl+Z` restores full document.
- **Input B**: `{ targetTag: 'CODE', isContentEditable: true, insideEditor: true, scopeNodeType: 'code_block', isScopeFullySelected: false }`
  - **Decision**: `'code_block'` is in `scopedNodeTypes` and not yet fully selected.
  - **Output (1st press)**: `'select_scope'` (selects code block text only).
  - **Output (2nd press, now `isScopeFullySelected: true`)**: `'select_document'` (escalates to entire document).

### Example 2 — Heterogeneous Case (Ordered list with nested bullets + zoom + width)
- **Input**: Blocks `[h2("一、必读规范"), numbered("先通读以下文件："), bullet("file A"), bullet("file B"), numbered("标准工作目录："), p("`F:\\path`"), numbered("源文件判定："), bullet("item")]`
  - **Decision**: `docMilkdownCodec` emits nested Markdown (`1. 先通读以下文件：\n   - file A\n   - file B\n\n2. 标准工作目录：\n   `F:\\path`\n\n3. 源文件判定：\n   - item`) for Milkdown AND `computeOrderedListNumbers` assigns `{ b1: 1, b4: 2, b6: 3 }` for Block Mode & Markdown export.
  - **Output**: Both Milkdown and Block Mode display `1.`, `2.`, `3.`; width mode `full` fills 100% available canvas width (with `px-8 lg:px-10` breathing gutter, zero right dead zone); zoom at `130%` scales `--doc-zoom: 1.3` with text wrapping cleanly inside container width.

### Example 3 — Boundary / Negative Case (Ignored input + Custom block fallback + Out-of-bounds zoom)
- **Input A**: Focus inside title `<input placeholder="无标题文档">` and user presses `Ctrl+A`.
  - **Decision**: `targetTag === 'INPUT'` is in `ignoredTags`.
  - **Output**: `'ignore'` -> browser selects only title text; document blocks untouched.
- **Input B**: Document contains a `mindmap` block (`customBlockTypes`).
  - **Decision**: `resolveEditorMode(blocks, 'markdown', policy)` detects unsupported custom block type.
  - **Output**: `{ effectiveMode: 'blocks', forcedReason: 'custom_blocks', unsupportedTypes: ['mindmap'] }` -> renders safely in Block Mode with zero data loss and mode toggle tooltip explaining why.
- **Input C**: Zoom requested to `5.0` or `NaN` or `-1`.
  - **Decision**: `clampZoom(input, policy)`.
  - **Output**: `2.0` (max bound), `1.0` (default on `NaN`), `0.7` (min bound).

---

## 5. Key Technical Decisions & Risk Mitigations

1. **Zoom via `--doc-zoom` CSS Variable (NOT `transform: scale()` and NOT CSS `zoom`)**:
   - `transform: scale()` causes horizontal overflow and detached scrollbars.
   - CSS `zoom` can introduce Chromium `posAtCoords` / `coordsAtPos` offset bugs in ProseMirror floating toolbars and selections.
   - Setting `--doc-zoom` on `.doc-editor-zoom-surface` with `font-size: calc(15px * var(--doc-zoom))` and `em`-based heading/spacing/code/table typography scales smoothly across 70%–200%, wraps cleanly at 100% container width (zero horizontal overflow), and keeps 100% exact DOM selection & caret coordinates in ProseMirror!
2. **Block-ID Preservation & `verify:docs` / `verify:docs:ai` Compatibility**:
   - `MilkdownDocSurface` installs a lightweight ProseMirror decoration plugin that attaches `id="block-<blockId>"` to top-level block nodes mapped 1:1 from `blocks` (and keeps `class="ring-2 ..."` when a block is highlighted via citation navigation).
   - For Docs AI `getSelectionContext()`: resolves the enclosing top-level `[id^="block-"]` node of the ProseMirror selection, extracts `selectedText` and exact `occurrence` via `countOccurrencesBefore`, feeding `BlockEditorAiBridge` identically to Block Mode!
   - For `verify-docs-ai.mjs`: update helper selectors (`selectBlockSubstring` and `/ai` input trigger) to accept either `#block-<id> [contenteditable="true"]` OR `#block-<id>` inside `.ProseMirror[contenteditable="true"]` without relaxing any behavioral assertion.
3. **Toolbar Geometry Safety (`verify:geometry` 26/26)**:
   - Keep zoom controls (`-` `100%` `+`) in a compact bottom-right floating pill beside `DocStatsBadge` (zero extra header width).
   - Add only compact icon buttons (`w-7 h-7`) for width toggle (`full` / `reading`) and editor mode toggle (`Markdown` / `块级`, hidden in `compact` mode) inside `BlockEditor`'s existing right action bar — verified by `pnpm run verify:geometry` across all 5 viewports (`960px`..`1600px`).
4. **External Sync Loop Prevention**:
   - Track `lastSyncedMarkdownRef` in `MilkdownDocSurface`: local Milkdown edits debounce-emit `DocBlock[]` to `BlockEditor` and record the emitted signature; when `BlockEditor` passes updated `blocks` back down with the same signature, Milkdown skips re-parsing (zero cursor jump!). When an external change arrives (page switch, Docs AI apply/undo, snapshot restore, template load), Milkdown replaces the doc cleanly via `replaceAll` without re-triggering `onChange`.
5. **Dual-Check Atomic Issue Isolation**:
   - Every `[ISSUE-01]..[ISSUE-05]` maps to dedicated atomic tasks in `tasks.md` with dedicated unit + CDP verification probes.
