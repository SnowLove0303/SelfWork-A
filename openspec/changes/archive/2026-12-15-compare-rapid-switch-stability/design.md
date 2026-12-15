# Design: Rapid File Preview Switching Stability (`2026-12-15-compare-rapid-switch-stability`)

## 1. Engine / Schema / Fixture Triad Split & Class A–D Boundary

| Layer | Role | Target Files | Class Boundary |
|---|---|---|---|
| **L1 Pluggable Schema** | Timing policy (`settleDelayMs`, `nativeAttachSettleMs`, `maxInflightChannels`, stress thresholds) | `src/components/compare/formatRegistry.ts` | Class B Policy externalized from code |
| **L2 Engine Primitives** | Per-channel monotonic generation counter, stale-response guard, trailing-edge coalesce scheduler | `src/utils/switchCoalesceEngine.ts` | **Class D** — zero domain/format literals; works identically for Compare panes, Explorer, or any keyed async slot |
| **L3 ACL / Native Host** | Generation-checked Win32 COM `NativeSlot` registry (never holding `RefCell` across FFI calls), `IsWindow` guard, `AbortSignal` byte fetch cancellation | `src-tauri/src/native_preview.rs`, `src/services/compareBridge.ts`, `src/services/compareDecoders.ts` | Class C/D boundary & OS host safety |
| **L4 Presentation** | Non-destructive rapid switch state, generation-scoped `CompareNativePreviewSlot`, guarded `@js-preview/excel` / `docx-preview` / `PDF.js` cleanup | `src/components/CompareView.tsx`, `ComparePane.tsx`, `CompareNativePreviewSlot.tsx`, `ComparePdfView.tsx`, `CompareDocxView.tsx`, `CompareExcelView.tsx` | Pure UI & lifecycle binding |
| **Sample Fixtures / Tests** | Schema-Swap blind test + 25x burst cross-format CDP stress test + Rust `native_preview` generation tests | `scripts/test-compare-engines.mjs`, `scripts/verify-compare-stress.mjs`, `src-tauri/src/native_preview.rs` | Non-production verification assets |

- **Schema-Swap Blind Test Criterion**: Swap `COMPARE_SWITCH_POLICY` with an orthogonal custom policy schema (e.g. an audio-waveform previewer with `settleDelayMs: 20, maxBurstWindowMs: 50`) in `scripts/test-compare-engines.mjs` and pass all coalescing/generation assertions with **`git diff src/utils/switchCoalesceEngine.ts == 0`**.

---

## 2. Axiom 85 Four-Dimensional Universality Proof (`L2: switchCoalesceEngine.ts`)

1. **Context Stripping (`情境剥离成立性`)**: Deleting `CompareView`, `.docx`, `.pdf`, `.xlsx`, and Windows Shell `IPreviewHandler` leaves `switchCoalesceEngine.ts` 100% meaningful as a generic keyed async request-generation & trailing-edge coalescer (`channelId: string -> { seq, pendingTimer, abort }`).
2. **Non-Externalizability (`不可外部化理由`)**: Monotonic sequence generation ordering, stale-completion rejection (`reqSeq !== currentSeq`), and timer supersession are algorithmic concurrency invariants that cannot be expressed declaratively as static JSON mappings; only the delay budgets belong in L1.
3. **Universal Invariant (`通用不变量声明`)**: For any channel key $k$, if $N$ switch requests arrive in sequence $1, 2, \dots, N$, then: (a) at most 1 trailing execution fires after settle delay $d$ carrying payload $N$, (b) any in-flight work from $i < N$ cannot commit state or tear down resources owned by $j > i$, and (c) `dispose()` cancels all pending timers and aborts active controllers cleanly with zero leaks.
4. **$\ge 2$ Orthogonal Scenarios (`>= 2 正交场景验证`)**:
   - Scenario A: Multi-pane document preview switching (`.docx` -> `.pdf` -> `.xlsx` -> native COM slot).
   - Scenario B (Orthogonal Blind Scenario): Streaming search / telemetry filter channel with custom L1 settle policy (`settleDelayMs: 25`) verified with identical L2 engine code.

---

## 3. Concrete Input / Decision / Output Examples (Axiom 92)

- **Example 1 (Typical Burst — Coalesce to Final Target)**:
  - Input: User clicks `>` 5 times on `pane-2` within 120ms: `file1.docx` -> `file2.pdf` -> `file3.xlsx` -> `file4.doc` -> `file5.md`.
  - Decision: Queue UI label & `activeFile` metadata advance immediately `1/5 -> 5/5` per click; `issueChannelRequest('pane-2')` increments `seq: 1..5`, aborts prior fetches (`AbortController.abort()`), and only executes the settled target `seq = 5` (`file5.md`) for heavy mount/native COM `attach`.
  - Output: Zero intermediate WPS/Office COM mounts (`CoCreateInstance` called once if settled on native file, 0 times on `file5.md`), final viewer displays `file5.md`, `consoleErrors = 0`.
- **Example 2 (Cross-Domain Heterogeneous — Out-of-Order Native COM Attach Completion)**:
  - Input: `pane-1` requests `attach(seq=10, A.doc)`, slow COM takes 180ms; user jumps to `B.xlsx` (`seq=11`) which completes in 20ms.
  - Decision: `seq=10` resolves late (`!active`); TS passes `expectedSeq=10` to `detachNativePreviewSlot('pane-1', 10)`. Rust checks `slot.generation == 10` against live `slot.generation == 11`, detects mismatch, and **ignores** the stale detach.
  - Output: `B.xlsx` remains stably rendered in `pane-1`; no premature teardown or panic.
- **Example 3 (Boundary / Re-entrancy Guard — Win32 Message Pump Callback Inside `dispose`)**:
  - Input: While Rust `native_preview.rs` calls `Unload`/`DestroyWindow` on old `NativeSlot`, Windows sends a nested message triggering `resize` (`update_rect`) on the same main thread.
  - Decision: Because `old` slot was `remove()`d out of `NATIVE_SLOTS` and the `RefCell` guard was **dropped before** calling `old.dispose()`, `update_rect` borrows `NATIVE_SLOTS` cleanly, sees no slot (or newer slot), and returns `Ok(())` with **zero `RefCell` `AlreadyBorrowed` panic**.

---

## 4. `[ISSUE-01]` Atomic Causal Fix Plan

1. **Rust Win32 COM Host Hardening (`src-tauri/src/native_preview.rs`)**:
   - Refactor `attach_or_switch`, `update_rect`, `set_all_visible`, `detach` so `NATIVE_SLOTS.with(...)` ONLY reads/swaps lightweight handles or snapshots and **drops the `RefCell` borrow before ANY Win32 (`CreateWindowExW`, `DestroyWindow`, `ShowWindow`, `SetWindowPos`) or COM (`CoCreateInstance`, `Initialize`, `SetWindow`, `SetRect`, `DoPreview`, `Unload`, `Release`) call**.
   - Track per-pane monotonic `generation: u64` (`PANE_GENERATIONS: HashMap<String, u64>`) and accept `attach_seq: Option<u64>` / `expected_seq: Option<u64>`: stale `attach` is skipped before `CoCreateInstance`, and stale `detach` only removes a slot if `slot.generation <= expected_seq`.
   - Guard all Win32 HWND handles with `IsWindow(hwnd) != 0` before `ShowWindow` / `SetWindowPos` / `InvalidateRect` / `DestroyWindow`.
   - Maintain a dedicated non-blocking slot registry invariant so rapid `attach -> detach -> attach` never touches an already-disposed pointer or panics on re-entrancy.
2. **Renderer & Async Pipeline Hardening (`CompareView.tsx`, `compareBridge.ts`, `compareDecoders.ts`, `CompareNativePreviewSlot.tsx`, `ComparePdfView.tsx`, `CompareDocxView.tsx`, `CompareExcelView.tsx`, `ComparePane.tsx`)**:
   - Wire `AbortSignal` into `fetchCompareFileBytesFast` and `openCompareDocumentFast` so superseded file reads abort immediately without decoding or polluting LRU cache.
   - Coalesce heavy viewer loading via L2 `switchCoalesceEngine.ts` + L1 `COMPARE_SWITCH_POLICY` while updating queue UI counter/title immediately on every click and avoiding unmount flashes during fast sequential flips.
   - Delay `CompareNativePreviewSlot` COM attachment by `nativeAttachSettleMs` so rapid flipping never instantiates intermediate COM servers; pass monotonic `attachSeq` to both `attach` and stale `detach`.
   - Fix `CompareExcelView` post-destroy async `preview()` race (`mountedRef` + safe deferred destroy after promise settlement), guard `CompareDocxView` `renderAsync` start & cleanup, and serialize `PDF.js` `loadingTask.destroy()` cleanup cleanly while decoupling `CompareView` file-stat interval from full `panes` reference churn.
3. **Mandatory High-Frequency Stress Test (`scripts/verify-compare-stress.mjs`)**:
   - Execute 25+ rapid cross-format steps (`.docx`, `.pdf`, `.xlsx`, `.md`, `.doc`) at 15–35ms burst intervals on Pane 2 + rapid Explorer clicks + rapid Diff/Layout toggles in real headless Chromium (`dist/`), verifying `consoleErrors = 0`, `networkFailures = 0`, exact final target file match, bounded DOM host count (exactly 1 active viewer host per pane, 0 leaked overlays/iframes), and responsive main-thread frame latency.
