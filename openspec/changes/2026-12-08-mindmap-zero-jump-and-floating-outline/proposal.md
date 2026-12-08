# Proposal: Zero-Jump Inline Editing & Peer-Level Floating Topic Outline Navigation

## 1. Original User Requests & Confirmed Decisions (100% Verbatim)
- **User Prompt 1**: 「双击编辑的时候，框中已有的字会往上跳动，为什么，另外，自由主题 是否可以讨论纳入大纲导航，？」
- **User Prompt 2 (Confirmed Authorization)**: 「执行，用方案A 或者用分区，自由主题及其分支跟中心主题是平级的」

## 2. 1:1 Requirement Traceability Matrix (RTM)

| Req ID | Issue / Feature | Requirement Summary | Executable Verifier |
|---|---|---|---|
| **REQ-01** | `[ISSUE-01]` Upward Text Jump on Edit | Eliminate vertical text jump when entering/exiting inline topic editing across all node depths (15px central, 13px main, 12px sub) by using exact integer `lineHeight` + CSS Grid mirror sizer (removing `Math.max(18, scrollHeight)` clamp & `<textarea>` shadow-box drift) | `pnpm run verify:mindmap` (measured `Math.abs(taRect.top - spanRect.top) <= 0.6` and `Math.abs(taRect.height - spanRect.height) <= 0.6` across Central/Main/Sub nodes) |
| **REQ-02** | Peer-Level Floating Topic Outline Engine (L2) | Provide pure L2 `buildDocumentOutlineGroups` grouping the central tree (`depth=0`) plus floating topic trees (`depth=0`, peer to central topic) organized by enclosing Zone (`kind='zone'`) when inside a Zone and unzoned `'floating'` group otherwise, with full search filtering and zero empty-group clutter | `node scripts/test-mindmap-engines.mjs` (unit tests for peer depth=0, zone containment grouping, unzoned fallback, search filtering, and floating root `Enter` sibling creation) |
| **REQ-03** | Left「大纲导航」Sidebar Integration (Scheme A) | Render peer-level (`depth=0`) floating topics and their nested sub-branches in the docked left「大纲导航」sidebar grouped by enclosing Zone /「自由主题」, clicking jumps & centers viewport (auto-unfolding enclosing folded zone & exiting conflicting branch-focus if needed) | `pnpm run verify:mindmap` (CDP Probe verifying left outline shows floating topic + sub-branch + zone header at `depth=0`, click selects & centers it) |
| **REQ-04** | Full「大纲」View Integration (Scheme A) | Render peer-level (`depth=0`) floating topics and their sub-branches in `MindMapOutlinerView` grouped by Zone /「自由主题」, supporting inline title editing, child creation, sibling floating topic creation, collapse/expand, todo/marker/note actions, delete, and search | `pnpm run verify:mindmap` (CDP Probe verifying floating topic at `data-outliner-depth="0"`, inline rename syncs back to canvas, and screenshot inspection) |

## 3. Dual Authorization Lists

### A. Proposed Mutation Scope
1. **`src/components/mindmap/MindMapCanvas.tsx`** *(L4)*: Replace `Math.max(18, scrollHeight)` textarea sizing in `NodeCardItem` with exact integer `lineHeight` shared by static `<span>` and a CSS Grid single-cell mirror-sizer `<textarea>` so vertical delta on double-click/F2 is `< 0.6px` across all font sizes.
2. **`src/components/mindmap/outlinerOps.ts`** *(L2 Pure Engine — Class D)*: Extend `OutlinerRow` with `treeKind`/`floatingId`/`zoneId`/`zoneTitle`, add `DocumentOutlineGroup` & `buildDocumentOutlineGroups` (IoC geometry matcher via `isRectInsideZone`), and upgrade `applyOutlinerAddNext` so pressing `Enter` on a floating topic root creates a peer floating topic.
3. **`src/components/mindmap/MindMapOutlinerView.tsx`** *(L4)*: Consume `buildDocumentOutlineGroups`, display Zone /「自由主题」section separators with peer `depth=0` floating topic trees, enable deleting floating roots, and expose a `+ 自由主题` button.
4. **`src/components/MindMapView.tsx`** *(L4)*: Wire `floatingTopics` & `zones` into both the left「大纲导航」sidebar (via SSOT `buildDocumentOutlineGroups`) and `MindMapOutlinerView`; enhance `focusNodeInViewport` to auto-unfold enclosing folded zones and clear conflicting branch-focus when navigating to a floating topic.
5. **`scripts/test-mindmap-engines.mjs`** & **`scripts/verify-mindmap.mjs`** *(L2 Gates)*: Add unit tests + real-browser CDP assertions for 0px edit jump and Scheme A peer-level floating topic outline navigation & Zone grouping.

### B. Unchanged Commitments
- Central topic tree hierarchy, numbering, all 15 layout structures, multi-sheet persistence, borderless `.vk-inline-editor`, direct type-to-edit (Decision 1A), Memo editor, and Toolbar geometry remain untouched in behavior and 100% regression-verified.
