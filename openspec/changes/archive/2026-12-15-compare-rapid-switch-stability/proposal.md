# Change: Compare Rapid Preview Switch Stability & Stress Verification (`[ISSUE-01]`)

## Why
Rapidly switching files (`<` / `>`, file list clicks, or folder transitions) inside `多栏阅览` (`CompareView`) causes UI stalls and desktop process crashes due to:
1. **Native COM Re-entrancy & Uncancelled Generation Races (`native_preview.rs` + `CompareNativePreviewSlot.tsx`)**: Holding `RefCell` mutable borrows (`NATIVE_SLOTS.borrow_mut()`) across synchronous Win32/COM calls (`CoCreateInstance`, `DoPreview`, `Unload`, `DestroyWindow`) risks `AlreadyBorrowed` panics on nested message-pump callbacks; unversioned `detachNativePreviewSlot(paneId)` calls from stale mounts inadvertently tear down newer files; and un-throttled rapid step clicks spawn back-to-back heavyweight COM hosts on the main Win32 UI thread.
2. **Uncancelled Async Decodes & Render-Destroy Races (`CompareView.tsx`, `compareDecoders.ts`, `ComparePdfView.tsx`, `CompareDocxView.tsx`, `CompareExcelView.tsx`)**: Rapid steps trigger overlapping file reads, `docx-preview` / `PDF.js` / `@js-preview/excel` mounts, `loadingStatus` unmount churn, and `previewer.destroy()` racing ahead of unresolved async renders.

## What Changes
- **L1 Policy (`src/components/compare/formatRegistry.ts`)**: Define pluggable rapid-switch settle policy (`COMPARE_SWITCH_POLICY`) externalizing debounce/settle windows and retry bounds out of L2/L4.
- **L2 Pure Engine (`src/utils/switchCoalesceEngine.ts`)**: Introduce a generic per-channel monotonic generation & trailing-edge settle coordinator (`createChannelCoalescer`, `issueChannelRequest`, `isCurrentChannelGeneration`, `scheduleTrailingChannelWork`) with zero business literals (Class D universal primitive).
- **L3 Native & Bridge Adapters (`src-tauri/src/native_preview.rs`, `src/services/compareBridge.ts`, `src/services/compareDecoders.ts`)**:
  - Eliminate `RefCell` borrows across all Win32/COM FFI calls in `native_preview.rs` (extract slot before invoking COM/HWND APIs, check `IsWindow`, enforce per-pane monotonic `attach_seq` generation on attach/resize/detach, and handle re-entrancy safely).
  - Add `AbortSignal` propagation across `fetchCompareFileBytesFast` / `openCompareDocumentFast` and pass `attachSeq` through `attachNativePreviewSlot` / `detachNativePreviewSlot`.
- **L4 Viewers & Switching Orchestration (`CompareView.tsx`, `CompareNativePreviewSlot.tsx`, `ComparePdfView.tsx`, `CompareDocxView.tsx`, `CompareExcelView.tsx`, `ComparePane.tsx`)**:
  - Coalesce rapid consecutive switches onto the latest target, debounce native COM attachment by L1 settle policy, avoid destructive unmount flicker during fast switches, and guard async `preview()` / `renderAsync()` / `getDocument()` lifecycles so cleanup never mutates destroyed instances.
- **Verification & Stress Gate (`scripts/verify-compare-stress.mjs`, `scripts/test-compare-engines.mjs`, `src-tauri/src/native_preview.rs`)**:
  - Add 25x high-frequency cross-format rapid-switch CDP stress harness (`verify:compare:stress`) + Rust concurrency/generation unit tests + L2 unit & Schema-Swap blind tests.
