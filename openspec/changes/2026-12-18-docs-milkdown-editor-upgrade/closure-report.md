# Closure Report: Docs Milkdown Editor, Full-Width Layout, Zoom & Scoped Ctrl+A (`2026-12-18-docs-milkdown-editor-upgrade`)

- **Change ID**: `2026-12-18-docs-milkdown-editor-upgrade`
- **Baseline HEAD**: `c842ef5`
- **Gate 1 Raw Requirements Record**: `openspec/raw-requirements/REQ-20261218-docs-milkdown-editor-upgrade.md`
- **Scope**: Docs module (`src/components/docs/editor/`, `src/utils/doc*.ts`, `src/services/markdown*.ts`, `src/styles/milkdown-editor.css`, `scripts/*docs-editor*`, `scripts/verify-docs-ai.mjs`, `package.json`, `pnpm-lock.yaml`). Zero changes to Mindmap, Tasks, Launcher, Compare, SQLite schema, or Rust backend.
- **Independent OrthoAudit Verdict**: **`APPROVAL: APPROVED`** (subagent `7d0a9a6a-b232-4ea1-be2c-5c50abc8ea30`, after 1 round of 7 findings fixed and re-verified).

---

## 1. 1:1 Bidirectional Requirements Traceability Matrix (RTM)

| Req ID | Original User Requirement | Implementation Artifacts (L1 / L2 / L3 / L4) | Measured Evidence | Status |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-DOC-01` | 内容编辑器参考 `ai.hujiale.cloud`（开源 Markdown 编辑器）升级，替代离散多 `contentEditable` 块 | **L1**: `src/components/docs/editor/docEditorPolicies.ts`<br>**L2**: `src/utils/docMilkdownCodec.ts`, `src/utils/docViewportEngine.ts`<br>**L4**: `src/components/docs/editor/MilkdownDocSurface.tsx`, `MilkdownFloatingUi.tsx`, `src/styles/milkdown-editor.css`, `BlockEditor.tsx`<br>**Deps**: `@milkdown/kit@7.25.0`, `@milkdown/react@7.25.0` | `test-docs-editor-upgrade.mjs` (12/12 PASS); `verify:docs:editor` PASS (`editorMode="markdown"`, custom-block doc auto-falls back to `blocks` with zero loss); `verify:docs` PASS (`immediateLongMounted: 240, fullLongCount: 240`); `verify:docs:ai` PASS (selection bar, `/ai` slash, citation highlight all green) | **Verified** |
| `REQ-DOC-02` | 解决正文右侧大面积空间浪费，默认宽屏铺满且可切回居中阅读模式 | **L1**: `DOC_EDITOR_WIDTH_POLICY`<br>**L2**: `src/utils/docViewportEngine.ts` (`resolveWidthMode`, `toggleWidthMode`)<br>**L4**: `useDocEditorViewport.ts`, `DocEditorControlsBar.tsx`, `BlockEditor.tsx` | `verify:docs:editor` PASS: 1600px wide viewport default `widthMode="full"` achieves `fillRatio = 0.93` (≥ 0.85, 0 horizontal overflow); toggling `reading` centers symmetrically and persists across `Page.reload` | **Verified** |
| `REQ-DOC-03` | 正文支持自由放大缩小（70%–200%），快捷键/滚轮/胶囊全联动且不破坏布局 | **L1**: `DOC_EDITOR_ZOOM_POLICY`<br>**L2**: `src/utils/docViewportEngine.ts` (`clampZoom`, `stepZoom`, `formatZoomPercent`)<br>**L4**: `useDocEditorViewport.ts`, `DocEditorControlsBar.tsx`, `src/styles/milkdown-editor.css` (`--doc-zoom` `em` scaling), `BlockEditor.tsx` | `test-docs-editor-upgrade.mjs` PASS (bounds, float-drift free, schema-swap blind test); `verify:docs:editor` PASS: 3× zoom-in → `130%` (computed font size scales proportionally, `overflow: false`), `Ctrl+Wheel` → `140%`, persists across reload, reset → `100%` | **Verified** |
| `REQ-DOC-04` | 修复 `Ctrl+A` 无法全选整篇文档的痛点（正文一步全选、代码块/单元格二段递进、输入框隔离、支持复制/剪切/删除/粘贴替换/撤销） | **L1**: `DOC_EDITOR_SELECT_ALL_POLICY`<br>**L2**: `src/utils/docSelectAllEngine.ts` (`decideSelectAllAction`, `isIgnoredSelectAllTarget`, `serializeBlocksForClipboard`)<br>**L4**: `MilkdownDocSurface.tsx` (`interactionKeymapPlugin`), `useBlockModeSelectAll.ts`, `BlockEditor.tsx` | `test-docs-editor-upgrade.mjs` PASS; `verify:docs:editor` PASS: title `<input>` isolated; code block & GFM table cell 1st `Ctrl+A` local → 2nd `Ctrl+A` full doc; prose 1st `Ctrl+A` full doc → `Backspace` clears → `Ctrl+Z` restores; Block Mode `Ctrl+A` + title-input Backspace isolation + body clear/undo all green | **Verified** |
| `REQ-DOC-05` | 修复穿插无序子项/段落导致有序列表编号反复重置为 `1.` `1.` `1.` 的截图缺陷 | **L1**: `DOC_ORDERED_LIST_POLICY`<br>**L2**: `src/utils/docListNumberingEngine.ts`, `src/utils/docMilkdownCodec.ts`<br>**L3**: `src/services/markdownExport.ts`, `src/services/markdownImport.ts`<br>**L4**: `BlockEditor.tsx` | `test-docs-editor-upgrade.mjs` PASS (interleaved `1., 2., 3.`, heading reset, explicit `listNumber=1` separate lists, 2-digit dynamic CommonMark indent); `verify:docs:editor` PASS: single `<ol>` with `3` items in Milkdown + `["1.", "2.", "3."]` in Block Mode | **Verified** |

---

## 2. Problem Ledger Clearance Table (`ISSUE-01` – `ISSUE-05`)

| Issue ID | Problem Summary | Root Cause | Resolution & Architectural Layer | Verification Proof | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ISSUE-01` | 离散多 `contentEditable` 块导致跨块编辑/粘贴/排版体验差 | 每个块独立 DOM 编辑器实例，无统一文档树 | 引入开源 Milkdown (ProseMirror) 作为默认统一正文表面（L4），通过 L2 纯双向编解码器 `docMilkdownCodec.ts` 与既有规范 `DocBlock[]` 无损互转，含专有自定义块（8 类）时自动降级回块级模式 | `verify:docs:editor`, `verify:docs`, `verify:docs:ai` Exit 0 | **Cleared** |
| `ISSUE-02` | 宽屏下右侧存在约 1/3 死区空间浪费 | 正文列固定硬编码 `max-w-4xl` 居中/偏左 | L1/L2 `docViewportEngine` 默认 `full` 宽屏铺满，顶栏提供「宽屏 / 居中阅读」切换并持久化 `localStorage` | `verify:docs:editor` `fullWidthRatio: 0.93`, `overflow: false`, reload persistence | **Cleared** |
| `ISSUE-03` | 无法自由放大缩小正文阅读/编辑字号 | 缺少正文作用域缩放状态机与 CSS 比例变量 | L2 `clampZoom`/`stepZoom` + `--doc-zoom` 作用域化 `em` 重排（70%–200%，10% 步进），支持按钮、`Ctrl+Wheel`、`Ctrl +/-/0`，`compact` 态焦点隔离 | `verify:docs:editor` `130% -> 140% (Ctrl+Wheel) -> reload 140% -> 100%`, `overflow: false` | **Cleared** |
| `ISSUE-04` | `Ctrl+A` 只能选中当前单个块，无法全选整篇文档 | 浏览器原生 `Ctrl+A` 被单个 `contentEditable` 边界截断 | L2 `docSelectAllEngine` 统一决策状态机：正文 1 次全选、代码块/表格单元格 2 段递进、表单控件隔离；Milkdown 与块级模式双端一致支持删除与单步撤销 | `verify:docs:editor` (prose, code block, GFM table cell, title input, Block Mode) Exit 0 | **Cleared** |
| `ISSUE-05` | 有序列表穿插无序子项/段落时序号全部重置为 `1.` | `BlockEditor` 仅按紧邻前驱块计数且未嵌套序列化子项 | L2 `docListNumberingEngine` 连续序号引擎 + `docMilkdownCodec` 动态缩进嵌套输出 + `markdownExport`/`markdownImport` 同步接入 | `test-docs-editor-upgrade.mjs` + `verify:docs:editor` (`milkdownOrderedItems: 3`, `blockModeNums: 1., 2., 3.`) | **Cleared** |

---

## 3. Independent OrthoAudit & `Why` Adversarial Audit Summary

An independent read-only reviewer (`research` subagent `7d0a9a6a-b232-4ea1-be2c-5c50abc8ea30`) audited all changed L1–L4 modules and raised **7 concrete findings** in Round 1. Every finding was resolved at the root cause (zero patches/workarounds) and re-audited to **`APPROVAL: APPROVED`**:

1. **URI Sanitization (L2 + L4)**: Exported `safeHrefForHtml` and added `safeImageSrc` (`https?://` + raster base64 `data:image/*` only) in `docMilkdownCodec.ts`; blocked disallowed anchor schemes (`javascript:`, `data:`, etc.) via `event.preventDefault()` in `MilkdownDocSurface.tsx`.
2. **GFM Table-Cell 2-Stage `Ctrl+A` (L4)**: Switched `'Mod-a'` cell range calculation to `TextSelection.between(state.doc.resolve(scopeStart), state.doc.resolve(scopeEnd))` so ProseMirror's resolved selection matches `isScopeFullySelected` cleanly; added live CDP probe.
3. **Distinct Ordered Lists & 2-Digit CommonMark Indent (L2)**: Added `sawTopLevelNonList` in `docListNumberingEngine.ts` (explicit `listNumber === 1` after unindented non-list starts a fresh list); required `seq > 1` in `hasContinuingNumberedAhead` and dynamic marker width `' '.repeat(String(currentOrderedSeq).length + 2)` in `docMilkdownCodec.ts`.
4. **Fast Page-Switch Persistence & Immediate Block Anchors (L4)**: Captured `{ pageId, markdown, baseBlocks }` in `pendingEditRef` and flushed to the originating `pageId` via `onFlushPageBlocks` on page switch and unmount; dispatched `BLOCK_ANCHOR_REFRESH_META` immediately on `commitMarkdownToBlocks`.
5. **Block-Mode Form-Control Isolation (L2 + L4)**: Exported SSOT `isIgnoredSelectAllTarget` in `docSelectAllEngine.ts` and guarded `handleCut`/`handlePaste` (`useBlockModeSelectAll.ts`) and `handleCopy`/`handleKeyDown` (`BlockEditor.tsx`); added live CDP probe.
6. **Lossless `callout`/`math` Fallback, SSOT Table Separator & Double-Backtick Code (L1 + L2)**: Added `'callout'` and `'math'` to `DOC_EDITOR_MODE_POLICY.customBlockTypes`; reused SSOT `isTableSeparatorRow` from `docMarkdownBlockEngine.ts`; fixed double-backtick regex to preserve inner single backticks.
7. **Deterministic `computeBlocksSyncKey` (L4)**: Hashed full `content`, `properties`, and `format` via `fnv1aHash` to eliminate same-length/same-ms or property-only collisions.

**`Why` Adversarial Architecture Check**:
- All 4 new L2 engines (`docViewportEngine.ts`, `docSelectAllEngine.ts`, `docListNumberingEngine.ts`, `docMilkdownCodec.ts`) have zero DOM/localStorage/DB imports, zero business literals, and pass Schema-Swap blind tests.
- `MilkdownDocSurface.tsx` stays cohesive (~39 KB < 50 KB monolith ceiling); `BlockEditor.tsx` only delegates viewport/select-all/surface cleanly without stacking business logic.
- Zero Tailwind arbitrary opacity drift (`check:opacity` 0 violations across 238 files).

---

## 4. Measured Verification Gates (Post-Audit Final Run)

| Gate Command | Result | Key Measured Metrics |
| :--- | :--- | :--- |
| `pnpm check` | **Exit 0** | `tsc --noEmit` 0 errors; all 18 unit test suites PASS (including `test-docs-editor-upgrade.mjs` 12/12, `test-docs-ai-harness.mjs` 35/35); `check-capability-graph-coverage` PASS; `check-responsive-toolbar-contract` 116 files 0 violations; `check-tailwind-opacity` 238 files 0 violations |
| `pnpm build` | **Exit 0** | `tsc && vite build` succeeded (4786 modules transformed) |
| `pnpm run verify:docs:editor` | **Exit 0** | `fullWidthRatio: 0.93`, `milkdownOrderedItems: 3`, `blockModeNums: ["1.", "2.", "3."]`, `zoomPersisted: "140%"`, GFM table-cell 2-stage `Ctrl+A` PASS, Block-mode title-input Backspace isolation PASS, 0 console/page errors |
| `pnpm run verify:docs` | **Exit 0** | `immediateLongMounted: 240, fullLongCount: 240` |
| `pnpm run verify:docs:ai` | **Exit 0** | `sessionCountAfterReload: 3, auditCount: 13`, inline review + `/ai` slash + citation highlight PASS |
| `pnpm run verify:geometry` | **Exit 0** | `26/26` probes across 5 viewports (`960x680` .. `1600x900`), `0` overflow |
| `pnpm run verify:memo` | **Exit 0** | `7/7` real-mouse & DOM probes, `0` regressions |
| `openspec validate 2026-12-18-docs-milkdown-editor-upgrade --strict` | **Exit 0** | Target change passes strict OpenSpec validation (note: `openspec validate --all --strict` has 58 pre-existing unrelated repo spec failures outside this change) |
