# Design: Memo WYSIWYG Editing Reliability & Deterministic Semantic Inline Range Engine

## 1. Architecture, L0–L4 Layering & Three-Way Split (Axiom 84 / 97)
- **Engine Primitives (`L2` — Class D)**:
  - `src/utils/memoInlineRange.ts`: Pure DOM Range formatting primitives (`toggleSemanticInlineFormat`, `clearAllInlineFormattingInRange`, `applyLinkToSelectionRange`, `queryActiveFormatsInRange`) parameterized solely by a data-driven tag registry (`INLINE_FORMAT_SPEC`). Zero business literals, zero React state, zero database/IPC imports, zero `document.execCommand` style leaks.
  - `src/utils/memoRichContent.ts`: Pure string-level top-level block segmentation (`splitRichMemoTopLevelBlocks`) for `convertMemoHtmlChecklistMode` and `\u200B` normalization in `sanitizeMemoHtml`.
- **Pluggable Schema / Tokens (`L1`)**:
  - `INLINE_FORMAT_SPEC` mapping format keys (`bold`, `italic`, `underline`, `strike`, `code`, `highlight`, `link`) to canonical semantic tags (`strong`, `em`, `u`, `s`, `code`, `mark`, `a`) and HTML alias sets (`['STRONG', 'B']`, `['EM', 'I']`, `['S', 'DEL', 'STRIKE']`).
  - `src/styles/globals.css`: `.vk-memo-editor` L1 typography tokens (`font-synthesis: style weight;`, crisp underline + strikethrough composition, distinct inline code and highlight styles).
- **L4 Interaction & Shell Layer**:
  - `src/components/tasks/MemoBoard.tsx`: Grip-handle-only `draggable` arming so mouse drag-selection inside card content never competes with HTML5 drag-and-drop.
  - `src/components/tasks/MemoWysiwygEditor.tsx`: Thin React shell binding `beforeinput`, document-level `mouseup` selection sync, race-free `restoreSavedRange`, focused typing-carrier preservation, and delegating all Range math to `memoInlineRange.ts`.
  - `src/components/TasksView.tsx`: Unmount flush of pending debounced `saveMemos` so edits made right before switching workspace modules are never lost.
- **Sample Fixtures / Tests**:
  - `scripts/test-memo-rich-editor.mjs`: Pure Node unit tests verifying bare-first-line + multi-line checklist conversion, `\u200B` cleanup, and semantic tag sanitization/extraction.

## 2. Class A–D Classification & Axiom 85 Four-Dimensional Universality Proof
Every source change in this proposal is **Class D** (universal rich-text editing and HTML segmentation engine defects; zero Class A/B instance literals):

1. **Context-Stripping Validity**: Every primitive (`splitRichMemoTopLevelBlocks`, `toggleSemanticInlineFormat`, `clearAllInlineFormattingInRange`, `queryActiveFormatsInRange`, handle-armed `draggable`, `font-synthesis: style weight`) remains mathematically necessary and valid even if every existing memo sample in SelfWork is deleted.
2. **Irreducibility to L1 Config**:
   - Range boundary splitting (`Range.extractContents` / ancestor cloning at partial selection edges) and `selectionchange` re-entrancy guards during `el.focus()` are algorithmic DOM invariants that cannot be expressed in static JSON.
   - Separating leading bare inline content from sibling `<div>` blocks in `contentEditable` HTML is a structural HTML tree grammar invariant.
3. **Universal Invariants**:
   - **Invariant 1 (Selection–Drag Disjointness)**: An ancestor container's HTML5 `draggable` attribute MUST be active only while a drag gesture originates from an explicit handle, never over a `contentEditable` selection surface.
   - **Invariant 2 (Semantic-Only Formatting Closure)**: Every inline format operation MUST produce canonical allowlisted semantic tags (`strong`/`em`/`u`/`s`/`code`/`mark`/`a`) with zero inline `style` attributes, so `sanitizeMemoHtml(apply(html))` is strictly lossless.
   - **Invariant 3 (Exact Sub-Range Isolation)**: Toggling off or clearing formatting on a sub-range `[a, b]` inside a formatted span `[0, n]` (`0 < a < b < n`) MUST preserve formatting on `[0, a)` and `(b, n]` and mutate only `[a, b]`.
   - **Invariant 4 (Block Conservation)**: Converting any non-empty rich HTML memo to checklist mode MUST conserve 100% of non-empty top-level logical lines (both bare leading text/inline nodes and wrapped block elements).
4. **>= 2 Orthogonal Scenarios Verified**:
   - **Scenario 1 (Chinese/English Desktop Memo Card)**: Mouse drag-select across lines releasing over card padding -> apply Bold + Italic + Underline + Strike + Highlight -> partial-select middle 2 chars -> toggle off Bold or click Clear -> insert URL via link popover -> convert to checklist & back -> `Ctrl+Z` step-by-step -> reload persistence.
   - **Scenario 2 (Empty Brand-New Memo & Legacy Markdown Migration)**: Open empty memo -> press `Ctrl+E` / `Ctrl+Shift+H` / `Ctrl+I` on collapsed caret -> type text immediately -> verify formatted output with zero raw markers; load legacy Markdown memo with `**==nested==**`, `## heading`, and code block -> verify lossless editing and checklist conversion.

## 3. Concrete Input / Decision / Output Examples (Axiom 92)
- **Positive Example (`[ISSUE-05]` Bare Line 1 + Div Line 2 -> Checklist)**:
  - Input: `核心<strong>重点</strong><div>第二行任务</div>`
  - Decision: Top-level segmenter extracts bare leading inline run `核心<strong>重点</strong>` and block `<div>第二行任务</div>`.
  - Output: `<div data-memo-todo="false">核心<strong>重点</strong></div><div data-memo-todo="false">第二行任务</div>` (2 checklist rows, 0 lost lines).
- **Heterogeneous Example (`[ISSUE-06]` Partial Sub-Range Clear / Toggle-Off)**:
  - Input: `<div><strong>核心测试重点</strong></div>`, selection on `测试`.
  - Decision: Split ancestor `<strong>` at range boundaries `[2, 4]`, unwrap `<strong>` on middle slice only.
  - Output: `<div><strong>核心</strong>测试<strong>重点</strong></div>` (surrounding bold intact).
- **Boundary / Negative Example (`[ISSUE-03]` & `[ISSUE-04]`)**:
  - Link focus race: Selecting `参考文档` -> clicking `插入链接` -> typing `example.com` -> pressing `Enter`: cloned range is preserved across `el.focus()` via `isRestoringRangeRef`, wrapping exact text into `<a href="https://example.com" target="_blank" rel="noopener noreferrer">参考文档</a>` (unsafe `javascript:alert(1)` rejected with red border).
  - Empty memo collapsed format: Pressing `Ctrl+E` in empty memo inserts `<code>\u200B</code>`; focused DOM retains carrier (storage emits `""`); typing `pnpm check` produces `<code>pnpm check</code>` with `\u200B` stripped on save.

## 4. Schema-Swap Blind Test & Non-Regression Plan
- Pure Node blind test in `scripts/test-memo-rich-editor.mjs` swaps in heterogeneous HTML structures (bare text + `<br>`, bare text + `<div>`, nested `<strong><mark><u><s>`, `<ul><li>`, legacy Markdown) with `git diff == 0` on core utilities.
- Full live browser verification using **real `page.mouse.move`/`down`/`up` drag-selection** (including releasing outside editor bounds), real computed-style check for Italic slant (`fontSynthesisStyle !== 'none'`), real `插入链接` popover typing + Enter, real empty-memo `Ctrl+E`/`Ctrl+Shift+H`, real `转为勾选清单` line conservation, and real partial-selection `清除格式` + `Ctrl+Z`.
