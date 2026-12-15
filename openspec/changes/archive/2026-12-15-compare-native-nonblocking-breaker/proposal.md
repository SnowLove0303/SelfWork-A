# Change: Non-Blocking Off-Main-Thread Native Preview STA Host & Timeout Circuit-Breaker (`[ISSUE-02]`)

## Why
On Windows desktop builds, third-party Shell `IPreviewHandler` implementations registered via `LocalServer32` (such as out-of-process Office/WPS preview surrogates) can block or deadlock when `CoCreateInstance`, `Initialize`, `SetWindow`, or `DoPreview` are executed synchronously inside `app.run_on_main_thread(...)`, freezing Tauri's WebView2 UI thread indefinitely on `"正在挂载 ..."` during startup or rapid switching.

## What Changes
- **L1 Policy (`src/components/compare/formatRegistry.ts`)**: Extend `COMPARE_SWITCH_POLICY` with `nativeAttachTimeoutMs` and `nativeCircuitBreakerCooldownMs` (externalized timings, zero vendor/CLSID literals).
- **L2 Pure Circuit-Breaker Primitive (`src/utils/switchCoalesceEngine.ts`)**: Add generic keyed failure/timeout circuit-breaker (`createKeyedCircuitBreaker`) with configurable cooldown and manual reset (`Class D` universal primitive, zero domain literals).
- **L3 Rust Non-Blocking COM STA Worker & Timeout (`src-tauri/src/native_preview.rs`)**:
  - Move all COM calls (`CoCreateInstance`, `Initialize`, `SetWindow`, `SetRect`, `DoPreview`, `Unload`, `Release`) off Tauri's main UI thread onto a dedicated Win32 STA worker thread running a live `MsgWaitForMultipleObjects` + `PeekMessageW`/`DispatchMessageW` loop.
  - Keep Main Thread strictly limited to fast non-blocking `CreateWindowExW` and asynchronous `ShowWindowAsync` / `SetWindowPos(..., SWP_ASYNCWINDOWPOS)` (only calling `DestroyWindow` after clean COM unload).
  - Enforce bounded async wait (`timeout_ms`) inside `compare_native_preview_attach`; if a third-party COM server stalls past `timeout_ms`, orphan the wedged worker, asynchronously hide/move the placeholder HWND offscreen, return `{ attached: false, timedOut: true }`, and never block the main UI thread.
  - Add pure Rust `NativeCircuitBreaker` & `SlotGenerationTracker` unit tests in `cargo test`.
- **L3/L4 Frontend Fallback & Breaker Integration (`src/services/compareBridge.ts`, `src/services/compareDecoders.ts`, `src/components/compare/CompareNativePreviewSlot.tsx`, `src/components/CompareView.tsx`)**:
  - Propagate `timedOut` and `timeoutMs` on `NativePreviewAttachResult` / `attachNativePreviewSlot`.
  - Trip session circuit-breaker per handler CLSID on timeout (auto-skipping wedged native handlers into built-in high-speed viewers during cooldown, while clearing the breaker if the user explicitly clicks `"切回原生视图"`).
  - Add unit + CDP simulated-timeout fallback verification (`scripts/test-compare-engines.mjs`, `scripts/verify-compare-stress.mjs`).
