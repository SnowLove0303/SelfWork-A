# Change: 2026-12-14-pure-url-launch-guard-test

## Why
`test_launch_custom_target_url_bypass_disk_check` in `src-tauri/src/lib.rs` directly invoked `launch_custom_target` with a hardcoded personal `https://chatgpt.com/c/...` URL, causing `cargo test` to spawn Windows `ShellExecuteW` and open ChatGPT Web in the user's browser on every build/verification run.

## What Changes
1. Extract pure pre-launch path/URI validation helpers (`is_uri_scheme_target`, `is_local_disk_absolute_path`, `validate_launch_target_before_shell`) backed by a table-driven URI scheme list (`http://`, `https://`, `ftp://`, `mailto:`).
2. Update `test_launch_custom_target_url_bypass_disk_check` to exercise the pure validation contract across orthogonal URI schemes, UNC paths, and nonexistent disk paths without invoking `ShellExecuteW` or storing personal URLs.
