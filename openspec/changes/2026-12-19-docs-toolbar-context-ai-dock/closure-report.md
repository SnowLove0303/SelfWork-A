# Closure Report: Docs Context Menu, Docked AI Panel & Toggleable Format Toolbar (`2026-12-19-docs-toolbar-context-ai-dock`)

- **Change ID**: `2026-12-19-docs-toolbar-context-ai-dock`
- **Baseline HEAD**: `013c77d`
- **Gate 1 Raw Requirements Record**: `openspec/raw-requirements/REQ-20261219-docs-toolbar-context-ai-dock.md`
- **Scope**: Docs module (`src/components/DocsView.tsx`, `src/components/docs/ai/DocsAiPanel.tsx`, `src/components/docs/editor/*`), `scripts/verify-docs-editor.mjs`, `scripts/verify-docs-ai.mjs`, and OpenSpec artifacts. Zero changes to MindMap, Compare, Tasks, Launcher, SQLite schema, or Rust backend.
- **Independent OrthoAudit Verdict**: **`APPROVAL: APPROVED`** (subagent `5d161004-70a0-4d0b-858b-6ce2fd9a2550`).

---

## 1. 1:1 Bidirectional Requirements Traceability Matrix (RTM)

| Req ID | Requirement | Implementation (L1 / L4) | Measured Evidence | Status |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-DOC-UX-01` | 优化文档右键编辑工具（补齐复制/剪切/粘贴/全选、格式与块转换，视口防裁剪） | **L4**: `MilkdownDocSurface.tsx` (`executeEditorCommand` & `execCommand`), `MilkdownFloatingUi.tsx` (`MilkdownSelectionContextMenu` with clipboard, B/I/S/Code, block transform grid, viewport clamp), `DocEditorContextMenu.tsx` (paste, select-all, quick block insert) | `verify:docs:editor` PASS (`milkdown-ctx-copy`, `milkdown-ctx-bold`, `milkdown-ctx-block-h2` visible inside viewport bounds, bold click wraps selection in `<strong>`) | **Verified** |
| `REQ-DOC-UX-02` | AI 助手右侧弹性分栏停靠，零遮挡正文内容 | **L4**: `DocsView.tsx` (`flex-1 flex min-w-0 overflow-hidden` wrapping `docs-main-stage` and `DocsAiPanel`), `DocsAiPanel.tsx` (`relative h-full w-[372px] max-w-[42%] shrink-0 border-l`) | `verify:docs:ai` PASS (`docs-main-stage.right <= docs-ai-panel.left + 1`, `overflow: false`) | **Verified** |
| `REQ-DOC-UX-03` | 新增可打开和关闭的排版格式化工具栏并记住状态 | **L1**: `DOC_FORMAT_TOOLBAR_POLICY` in `docEditorPolicies.ts`<br>**L4**: `DocHeaderViewportControls` (`doc-format-toolbar-toggle`) & `DocFormatToolbar` (`doc-format-toolbar`) in `DocEditorControlsBar.tsx`, wired into `BlockEditor.tsx` with `localStorage` persistence & Block Mode fallback | `verify:docs:editor` PASS (default collapsed, toggle expands `doc-format-toolbar`, survives reload, toggles off cleanly) | **Verified** |

---

## 2. Independent OrthoAudit Summary

- Reviewer `5d161004-70a0-4d0b-858b-6ce2fd9a2550` returned **`APPROVAL: APPROVED`**, confirming L0–L4 boundaries, zero monolith stacking, readOnly snapshot protection on all toolbar/context-menu write actions, viewport bounds clamping, and strict Docs-only scope isolation.

---

## 3. Measured Verification Gates

| Gate | Result | Notes |
| :--- | :--- | :--- |
| `pnpm check` | **Exit 0** | `tsc --noEmit` + all 18 unit test suites + capability graph + responsive toolbar + `check:opacity` (238 files, 0 violations) |
| `pnpm build` | **Exit 0** | Production bundle built cleanly |
| `pnpm run verify:docs:editor` | **Exit 0** | Full-width, zoom, Ctrl+A, ordered list, toggleable format toolbar + reload persistence, rich selection context menu + bold action, 0 console/page errors |
| `pnpm run verify:docs:ai` | **Exit 0** | Side-by-side non-overlapping AI dock bounds verified + inline review + `/ai` slash + citation highlight |
| `pnpm run verify:docs` | **Exit 0** | `immediateLongMounted: 240, fullLongCount: 240` |
| `pnpm run verify:geometry` | **Exit 0** | `26/26` viewport probes, 0 overflow |
| `openspec validate 2026-12-19-docs-toolbar-context-ai-dock --strict` | **Exit 0** | Target OpenSpec change valid |
