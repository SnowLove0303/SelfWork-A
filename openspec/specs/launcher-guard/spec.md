# launcher-guard Specification

## Purpose
Defines side-effect-free URI-scheme and local/UNC disk-existence pre-launch validation for the desktop launcher backend so tests never spawn external browser processes.

## Requirements

### Requirement: Pure Pre-Launch URI & Disk Existence Validation
The desktop launcher backend SHALL isolate URI-scheme bypass and nonexistent local/UNC disk path rejection inside a pure, side-effect-free validator (`validate_launch_target_before_shell`) tested without invoking `ShellExecuteW` or spawning external browser windows.

#### Scenario: Standard URI schemes bypass local disk check without launching OS shell in tests
- **WHEN** unit tests pass `https://`, `http://`, `ftp://`, or `mailto:` targets to `validate_launch_target_before_shell`
- **THEN** validation SHALL return `Ok(())` immediately while `Z:\NonExistent...` and `\\MissingHost\Share` SHALL return `Err("目标路径不存在或无法访问: ...")`, with zero browser processes spawned.
