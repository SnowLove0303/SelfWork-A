# Design: Pure Pre-Launch URI & Disk Guard

- **L1 Policy**: `ALLOWED_URI_SCHEMES` (`&["http://", "https://", "ftp://", "mailto:"]`) declares standard protocol prefixes as data rather than branching on hardcoded URL literals.
- **L2 Pure Logic (`validate_launch_target_before_shell`)**: Deterministic, side-effect-free validation separating URI schemes from local/UNC disk existence checks (`is_local_disk_absolute_path`), enabling unit tests to verify both bypass and rejection paths without OS shell execution.
- **L4 Integration (`launch_custom_target`)**: Delegates pre-launch validation cleanly to `validate_launch_target_before_shell(trimmed_target)?` before calling `ShellExecuteW`.
