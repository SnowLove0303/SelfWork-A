# compare-rapid-switch-stability Specification

## Purpose
Ensure rapid consecutive file switching across all preview decoders and native Windows Shell `IPreviewHandler` COM slots remains crash-free, re-entrancy-safe, and coalesced onto the latest target generation with zero stale DOM clobbering or premature teardown.

## Requirements

### Requirement: Coalesced Generation-Guarded Preview Switching
When a user triggers rapid consecutive file switches in `CompareView` (via pane queue buttons, Explorer clicks, or directory bindings), the workbench MUST advance queue position/title immediately while coalescing heavy document decoding and native COM preview attachment onto the latest target generation, aborting superseded requests so obsolete completions never overwrite or detach newer targets.

#### Scenario: Rapid 25x cross-format step burst settles cleanly on the final document
- **WHEN** a user triggers 25 consecutive file switches across `.docx`, `.pdf`, `.xlsx`, `.md`, and `.doc` within 1 second on Pane 2
- **THEN** superseded byte fetches and decoder jobs abort cleanly without throwing unhandled rejections
- **AND** the pane settles deterministically on the 25th file's rendered preview with zero stale content, zero leaked viewer hosts, and zero console or runtime errors

#### Scenario: Late native COM attach never detaches a newer settled preview
- **WHEN** file switch `seq = 1` returns from `attachNativePreviewSlot` after file switch `seq = 2` has already been issued for the same `paneId`
- **THEN** the stale `detachNativePreviewSlot(paneId, 1)` MUST NOT remove or destroy the native slot belonging to `seq = 2`

### Requirement: Re-entrancy-Safe Native COM Preview Lifecycle
In `src-tauri/src/native_preview.rs`, Win32 `HWND` and COM `IPreviewHandler` lifecycle calls MUST execute without holding a `RefCell` borrow across FFI boundaries and MUST validate `IsWindow` and per-pane generation tokens so rapid attach/resize/detach bursts never cause `AlreadyBorrowed` panics or dangling-window crashes.

#### Scenario: Nested Win32 message re-entrancy during `dispose` does not panic
- **WHEN** a Win32 message callback (`update_rect` or `set_all_visible`) arrives on the main thread while an old `NativeSlot` is executing `Unload` or `DestroyWindow`
- **THEN** the slot registry borrow completes cleanly without panicking and safely ignores detached or outdated slots
