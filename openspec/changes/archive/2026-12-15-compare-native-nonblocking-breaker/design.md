# Design: Non-Blocking Native Preview STA Host & Timeout Circuit-Breaker (`2026-12-15-compare-native-nonblocking-breaker`)

## 1. Engine / Schema / Fixture Triad Split & Class A–D Boundary

| Layer | Role | Target Files | Class Boundary |
|---|---|---|---|
| **L1 Pluggable Schema** | Timeout & cooldown durations (`nativeAttachTimeoutMs: 2200`, `nativeCircuitBreakerCooldownMs: 60000`) | `src/components/compare/formatRegistry.ts` | Class B Policy externalized from code |
| **L2 Engine Primitives** | Pure keyed cooldown circuit breaker (`createKeyedCircuitBreaker`) | `src/utils/switchCoalesceEngine.ts` | **Class D** — zero vendor/CLSID/file-format literals; reusable for any flaky external dependency |
| **L3 ACL / Native Host** | Off-main-thread COM STA worker with Win32 message pump, `tokio::time::timeout`, `ShowWindowAsync` + `SWP_ASYNCWINDOWPOS`, `timedOut` DTO | `src-tauri/src/native_preview.rs`, `src/services/compareBridge.ts`, `src/services/compareDecoders.ts` | Class C/D OS host isolation |
| **L4 Presentation** | Pass `timeoutMs`, trigger `onAttachFailed` + `onEnsureFallbackView` + breaker reset on explicit `"切回原生视图"` | `src/components/compare/CompareNativePreviewSlot.tsx`, `src/components/CompareView.tsx` | Pure UI binding |
| **Sample Fixtures / Tests** | Schema-Swap blind cooldown test, Rust unit tests, simulated native timeout fallback CDP probe | `scripts/test-compare-engines.mjs`, `scripts/verify-compare-stress.mjs`, `src-tauri/src/native_preview.rs` | Non-production verification |

- **Schema-Swap Blind Test Criterion**: Swap `{ cooldownMs: 60000 }` with `{ cooldownMs: 50 }` in an orthogonal API-gateway breaker scenario in `scripts/test-compare-engines.mjs` and pass all assertions with **`git diff src/utils/switchCoalesceEngine.ts == 0`**.

---

## 2. Axiom 85 Four-Dimensional Universality Proof (`L2: createKeyedCircuitBreaker`)

1. **Context Stripping**: Removing WPS, Office, COM, and `CompareView` leaves `createKeyedCircuitBreaker` 100% meaningful as a deterministic keyed cooldown state machine (`key: string -> trippedUntilMs`).
2. **Non-Externalizability**: Time-bounded cooldown comparison (`now < trippedUntilMs`), selective key reset, and cleanup of expired entries are state-transition logic; only `cooldownMs` belongs in L1.
3. **Universal Invariant**: For any key $k$, calling `trip(k, cooldownMs)` marks `isOpen(k, now) === true` for $t \in [now, now + cooldownMs)$, automatically closes for $t \ge now + cooldownMs$ (or `cooldownMs <= 0`), and `reset(k)` restores closed state immediately without affecting sibling keys.
4. **$\ge 2$ Orthogonal Scenarios**:
   - Scenario A: Native COM handler CLSID cooldown after timeout in Compare panes.
   - Scenario B (Blind Test): Generic RPC endpoint health breaker with custom `cooldownMs: 30`.

---

## 3. Concrete Input / Decision / Output Examples (Axiom 92)

- **Example 1 (Healthy COM Server — Non-Blocking Attach)**:
  - Input: User opens `contract.doc` whose system registry resolves a healthy `IPreviewHandler` CLSID `{AAA}`.
  - Decision: Main Thread creates hidden `host_hwnd` in <1ms; STA worker thread runs `CoCreateInstance -> Initialize -> SetWindow -> DoPreview` while pumping Win32 messages; completes in 180ms (< `2200ms`).
  - Output: `{ attached: true }`, Main Thread calls `ShowWindowAsync(host_hwnd, SW_SHOWNA)` and positions rect cleanly without ever stalling the WebView2 UI thread.
- **Example 2 (Hung External `LocalServer32` Process — Timeout & Auto-Fallback)**:
  - Input: Startup auto-restores `spec.docx`; external COM server hangs indefinitely inside `DoPreview` due to an orphaned OS process.
  - Decision: `compare_native_preview_attach` waits off-main-thread up to `nativeAttachTimeoutMs` (`2200ms`); timeout triggers -> Main Thread moves `host_hwnd` offscreen with `ShowWindowAsync` + `SWP_ASYNCWINDOWPOS` (0ms blocking), wedged STA worker is detached/orphaned, breaker trips for `{AAA}` for `60000ms`, and `CompareDocumentBody` calls `onEnsureFallbackView`.
  - Output: Main window stays responsive (`rAF < 50ms`) throughout; at 2.2s pane seamlessly displays `spec.docx` via built-in `docx-preview`; next `.docx` skips the broken COM server in <1ms.
- **Example 3 (Boundary — Explicit User Retry Clears Breaker)**:
  - Input: User fixes/restarts external viewer app and clicks `"切回原生视图"` in pane menu.
  - Decision: `onToggleNativeEngine` clears breaker entry for the document's CLSID/key and clears `nativeEngineOff`.
  - Output: Next attach freshly probes the native COM previewer cleanly.

---

## 4. `[ISSUE-02]` Atomic Causal Fix Plan

1. **Off-Main-Thread Win32 COM STA Worker (`src-tauri/src/native_preview.rs`)**:
   - Introduce `ComStaWorker`: spawns a dedicated OS thread calling `CoInitializeEx(COINIT_APARTMENTTHREADED)` and waiting with `MsgWaitForMultipleObjects` (`QS_ALLINPUT`) + `PeekMessageW`/`TranslateMessage`/`DispatchMessageW`, processing `Attach`, `SetRect`, and `DisposeSlot` commands.
   - All COM pointers remain pinned strictly inside the owning STA worker thread's local `HashMap<u64, OwnedComSlot>`.
   - `compare_native_preview_attach` creates the placeholder `host_hwnd` via a brief Main Thread dispatch, sends `Attach` to the active STA worker, and awaits completion on Tokio with `tokio::time::timeout(Duration::from_millis(timeout_ms.clamp(300, 15000)))`.
   - On timeout: bump `high_water`, detach/orphan the wedged worker handle so future requests spawn a fresh STA worker, asynchronously hide & park `host_hwnd` offscreen via `ShowWindowAsync` + `SetWindowPos(..., SWP_ASYNCWINDOWPOS)`, and return `{ attached: false, timedOut: true, clsid, handlerName, reason }`.
   - `update_rect`, `set_all_visible`, and `detach` NEVER block Main Thread on COM calls (`ShowWindowAsync` + `SWP_ASYNCWINDOWPOS` on Main Thread; fire-and-forget `mpsc` cleanup to owning STA worker).
2. **L1/L2/L4 Circuit-Breaker & Automatic Fallback**:
   - Add `nativeAttachTimeoutMs: 2200` and `nativeCircuitBreakerCooldownMs: 60000` to `COMPARE_SWITCH_POLICY`.
   - Add `createKeyedCircuitBreaker` to `switchCoalesceEngine.ts`; expose `isNativeHandlerTripped`, `tripNativeHandler`, and `resetNativeHandler` in `compareBridge.ts` (consumed by `openCompareDocumentFast` and `CompareNativePreviewSlot` / `CompareView`).
3. **Verification**:
   - Rust `cargo test`: test `SlotGenerationTracker`, bounded timeout behavior with simulated hanging worker channel, and worker-replacement invariant.
   - Unit + Blind test (`scripts/test-compare-engines.mjs`): `createKeyedCircuitBreaker` tests + schema swap.
   - CDP Stress test (`scripts/verify-compare-stress.mjs`): simulated hanging native attach probe verifying seamless fallback to `docx-preview` with 0 main-thread lockups and 0 console errors.
