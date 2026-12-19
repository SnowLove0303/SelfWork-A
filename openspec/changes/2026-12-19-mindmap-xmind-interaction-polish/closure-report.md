# Closure Report: MindMap Xmind-Style Click/Selection Feedback & Drag-Merge Preview (`2026-12-19-mindmap-xmind-interaction-polish`)

- **Change ID**: `2026-12-19-mindmap-xmind-interaction-polish`
- **Baseline HEAD**: `007983f`
- **Gate 1 Raw Requirements Record**: `openspec/raw-requirements/REQ-20261219-mindmap-xmind-interaction-polish.md`
- **Scope**: MindMap module (`src/components/mindmap/*`), `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap-ux.mjs`, `package.json`, and OpenSpec artifacts. Zero changes to Docs, Tasks, Launcher, Compare, SQLite schema, or Rust backend.
- **Independent OrthoAudit Verdict**: **`APPROVAL: APPROVED`** (subagent `a8d24705-24f0-4b6a-bca8-8498838c297c`).

---

## 1. 1:1 Bidirectional Requirements Traceability Matrix (RTM)

| Req ID | Original Requirement | Implementation (L1 / L2 / L4) | Measured Evidence | Status |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-MM-UX-01` | 修复“部分地方点击交互时没有交互式反应，点了跟没点一样（不知道有没有选中）” | **L1**: `NODE_SELECTION_HALO_TOKENS` in `src/components/mindmap/themeCatalog.ts`<br>**L4**: `MindMapNodeCard.tsx` (high-contrast selection ring + outer glow `boxShadow`, hover brightness, `active:brightness-90` with zero rect drift), `MindMapStylePrimitives.tsx` (`PanelToggle`, `SegmentBar` `aria-pressed` + `ring-1`, `CompactTriggerPopover` `aria-expanded`), `MindMapOutlineSidebar.tsx` (`ring-1` + `active:scale-*`), `MindMapFloatingToolbar.tsx` (`aria-pressed` + `active:scale-95`) | `verify:mindmap:ux` PASS (`haloDistinct: true`, `aria-pressed` interactive flip verified); `pnpm run check:opacity` 0 violations across 238 files; `verify:geometry` 26/26 PASS | **Verified** |
| `REQ-MM-UX-02` | 优化分支移动合并交互，补齐 Xmind 式拖拽“拟线”与落位预演 | **L1**: `DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY` in `src/components/mindmap/canvasTools.ts`<br>**L2**: `computeDragPreviewGeometry` in `src/components/mindmap/canvasTools.ts` (`inside`, `before`, `after`, `detach`)<br>**L4**: `MindMapCanvas.tsx` (single `activeDragPreview` compute driving SVG Bezier preview curve `mindmap-drag-preview-line`, parent anchor dot, sibling slot bar, and canvas-space ghost placeholder `mindmap-drag-ghost`) | `test-mindmap-engines.mjs` (57/57 tests PASS, including `computeDragPreviewGeometry` positive, negative & Schema-Swap blind tests); `verify:mindmap:ux` PASS (`insideMode: "inside"`, `beforeMode: "before"`, `detachMode: "detach"`, clean drop clear, 0 console/page errors) | **Verified** |

---

## 2. Problem Ledger Clearance (`ISSUE-01` – `ISSUE-03`)

| Issue ID | Problem Summary | Root Cause & Fix | Verification | Status |
| :--- | :--- | :--- | :--- | :--- |
| `[ISSUE-01]` | 画布节点选中态外框过弱，与蓝色边框混淆 | 新增 `NODE_SELECTION_HALO_TOKENS`（深/浅双表面），在 `MindMapNodeCard.tsx` 将高对比 2px 环 + 5px 柔光外环 + 阴影合并输出，点击即 `active:brightness-90`（零布局/矩形坐标漂移） | `verify:mindmap:ux` `haloDistinct: true` | **Cleared** |
| `[ISSUE-02]` | 样式面板/工具栏/大纲部分控件点击缺乏直观反馈 | 统一在 `MindMapStylePrimitives.tsx`、`MindMapOutlineSidebar.tsx`、`MindMapFloatingToolbar.tsx` 补齐 `active:scale-*`、`aria-pressed` / `aria-expanded` 与高对比激活态轮廓 | `verify:mindmap:ux` + `check:opacity` (0 violations) | **Cleared** |
| `[ISSUE-03]` | 分支拖拽移动合并缺少 Xmind 式引导拟线与占位预览 | 在 L2 新增纯几何函数 `computeDragPreviewGeometry`，在 `MindMapCanvas.tsx` 视口同步层渲染贝塞尔虚线拟线、父节点白芯锚点、同级插入槽位条与幽灵占位框 | `test-mindmap-engines.mjs` (57/57) + `verify:mindmap:ux` | **Cleared** |

---

## 3. Independent OrthoAudit & `Why` Adversarial Audit Summary

- Round 1 (`a8d24705-24f0-4b6a-bca8-8498838c297c`) flagged 2 L2 hardcoded literals (`24`, `28`/`0.35`) in `computeDragPreviewGeometry` plus 2 cleanups (redundant ternary, duplicate call in `MindMapCanvas.tsx`).
- In addition, `verify:mindmap` Probe 16 caught a `1.1px` rect shift during window blur caused by `active:scale-[0.985]` on `MindMapNodeCard`.
- All items were fixed at root cause: parameterized `ghostMinHeight`, `cursorBiasFactor`, `maxCursorBiasY` in `DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY`; hoisted single `activeDragPreview`; replaced `active:scale-[0.985]` on `MindMapNodeCard` with `active:brightness-90`. Re-audit returned **`APPROVAL: APPROVED`**.

---

## 4. Measured Verification Gates

| Gate | Result | Notes |
| :--- | :--- | :--- |
| `pnpm check` | **Exit 0** | `tsc --noEmit` + 18 unit suites (incl. `test-mindmap-engines.mjs` 57/57) + capability graph + responsive toolbar + `check:opacity` (238 files, 0 violations) |
| `pnpm build` | **Exit 0** | Production bundle built cleanly |
| `pnpm run verify:mindmap:ux` | **Exit 0** | Dedicated headless Chromium CDP E2E: `{"insideMode":"inside","beforeMode":"before","detachMode":"detach","haloDistinct":true}`, 0 console/page errors |
| `pnpm run verify:geometry` | **Exit 0** | 26/26 viewport probes, 0 overflow |
| `openspec validate 2026-12-19-mindmap-xmind-interaction-polish --strict` | **Exit 0** | Target OpenSpec change valid |
| `pnpm run verify:mindmap` (legacy suite) | **Partial** | Passed Probes 1–21 (incl. Probe 16 smooth drag physics) after prior check; halted at pre-existing Probe 24 (`[data-testid="block-ctx-templates-trigger"]` missing in `DocEditorContextMenu.tsx` from earlier Docs refactor outside MindMap scope) |
