# compare-native-nonblocking-breaker Specification

## Purpose
Execute Windows Shell `IPreviewHandler` COM lifecycles off Tauri's main UI thread inside a message-pumping COM STA worker with bounded timeout, non-blocking asynchronous HWND hiding, and per-handler CLSID circuit-breaking fallback so unresponsive third-party preview servers never freeze the application window.

## Requirements

### Requirement: Non-Blocking Off-Main-Thread Native COM Preview With Bounded Timeout
`compare_native_preview_attach`, `compare_native_preview_resize`, `compare_native_preview_set_suspended`, and `compare_native_preview_detach` MUST execute COM calls off Tauri's main UI thread on a Win32 COM STA worker pumping Windows messages, and MUST bound attach waiting to `timeoutMs` so a hung external COM server never freezes the application window.

#### Scenario: Hung third-party COM preview server times out cleanly and falls back to built-in viewer
- **WHEN** `compare_native_preview_attach` encounters an external COM `IPreviewHandler` that does not respond within `timeoutMs`
- **THEN** it hides/parks the placeholder window asynchronously without blocking the main UI thread and returns `{ attached: false, timedOut: true }`
- **AND** the frontend pane trips the session circuit breaker for that handler CLSID and immediately hydrates the built-in viewer (`docx-preview`, `@js-preview/excel`, or converted PDF)

#### Scenario: Subsequent documents bypass a tripped native handler immediately until cooldown expires or user resets
- **WHEN** a native handler CLSID has been tripped by a timeout within `nativeCircuitBreakerCooldownMs`
- **THEN** opening subsequent files resolves immediately to the built-in viewer without blocking on the hung COM server
- **AND** clicking the manual native-engine retry toggle clears the breaker for that handler
