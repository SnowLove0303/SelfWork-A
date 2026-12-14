# Design: Multi-Pane Independent Folder Explorer & Inline Pane Directory Bar

## 1. Architecture Alignment (L1–L4)
- **L1 (`src/types/compare.ts`)**:
  - Define `ExplorerPaneSlotState` (`paneId`, `currentDir`, `parentDir`, `entries`, `loading`, `error`, `filterGroup`).
  - Extend `PersistedCompareStorage` with optional `paneExplorerDirs?: Record<string, string>` and `explorerDualMode?: boolean` so legacy payloads deserialize cleanly with zero migration breakage.
- **L2 (`src/utils/compareSessionEngine.ts`)**:
  - Add pure, DOM-free state transition helpers parameterized over `paneCount` and `paneId`:
    - `createInitialExplorerSlots(panes, persistedDirs, fallbackDir, fallbackFilter)`
    - `patchExplorerSlot(slots, paneId, patch)`
    - `collectSyncedPaneIndices(panes, visiblePaneCount)` (skips `isPinned` panes or respects explicit sync target).
  - **Q3 Universality Check**: Zero hardcoded directory names, template/folder counts (`MAX_PANES` comes from L1 constant `COMPARE_MAX_PANES`), or DOM assumptions; identical logic applies across 2, 3, and 4 panes and arbitrary virtual/local path schemes.
- **L4 (`CompareView.tsx`, `CompareExplorerSidebar.tsx`, `ComparePane.tsx`)**:
  - `CompareExplorerSidebar` renders one parameterized `ExplorerSlotPanel` component — reused in both single-tab view and `拆分双树` split view (`pane 1` + `pane 2` slots) with zero duplicated JSX trees.
  - `ComparePane` Row 2 adds an inline editable path input (`pane-inline-path-input-<id>`) + folder browse icon directly visible next to `< 1/N >` (when queue is bound) or on its own compact sub-row (even on empty panes), syncing automatically whenever a folder is bound or stepped.
  - All controls use semantic buttons, design tokens (`vk-input`, `vk-seg-track`, `vk-btn-ghost`, `vk-surface-overlay`), and zero arbitrary Tailwind CSS pixels/colors (`check-ui-slop.mjs` compliant).

## 2. Scope & Invariant Dual-List (Gate 2)

| Decision | Target File / Symbol | Cause / Rationale |
|---|---|---|
| Modify (L1 Types) | `F:\App Location\SelfWork\src\types\compare.ts` | Add `ExplorerPaneSlotState` and optional `paneExplorerDirs`, `explorerDualMode` fields on `PersistedCompareStorage` |
| Modify (L2 Engine) | `F:\App Location\SelfWork\src\utils\compareSessionEngine.ts` | Add pure slot initialization/patching/sync helpers & normalize `paneExplorerDirs` / `explorerDualMode` on P2 persistence |
| Modify (L4 Sidebar) | `F:\App Location\SelfWork\src\components\compare\CompareExplorerSidebar.tsx` | Add `栏 1..栏 N` directory memory tabs, `拆分双树` toggle, `同步全栏` button, and single shared `ExplorerSlotPanel` subcomponent |
| Modify (L4 Pane) | `F:\App Location\SelfWork\src\components\compare\ComparePane.tsx` | Add always-visible inline directory path bar (`pane-inline-path-input-<id>`) & quick browse trigger in Row 2 |
| Modify (L4 Orchestrator) | `F:\App Location\SelfWork\src\components\CompareView.tsx` | Replace single `explorerDir` state with `explorerSlotsByPaneId`, per-pane async request guards, and slot-scoped navigation/binding |
| Modify (Tests) | `F:\App Location\SelfWork\scripts\test-compare-engines.mjs`, `F:\App Location\SelfWork\scripts\verify-compare.mjs` | Verify independent `栏 1` / `栏 2` state retention, `拆分双树`, inline pane path submit, and P2 persistence |
| **Keep Unchanged** | `src-tauri/src/native_preview.rs`, `src-tauri/src/compare_fs.rs`, `CompareNativePreviewSlot.tsx`, `compareDecoders.ts`, `compareDiffEngine.ts`, `compareSearchEngine.ts`, `scripts/toolbar-layout-contract.json` | Native Shell PreviewHandler, L3 raw streaming/decoders, Diff/Search engines, and top-toolbar contract require zero changes |
