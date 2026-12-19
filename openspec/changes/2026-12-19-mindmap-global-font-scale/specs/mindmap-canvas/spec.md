# Spec Delta

## ADDED Requirements

### Requirement: Canvas global font scale

A per-document/sheet `globalFontScale` factor (absent ≡ 1) SHALL scale every node title's effective font size on the canvas: effective size = stored size (or depth default) × factor. The factor SHALL be clamped to the policy bounds and SHALL NOT rewrite any node's stored `fontSize`.

#### Scenario: Scale up whole map
- **WHEN** the user sets the canvas font scale above 1
- **THEN** all node titles render larger proportionally (depth ratios preserved)
- **AND** stored per-node sizes are unchanged

#### Scenario: Scale at bound
- **WHEN** the requested factor exceeds the policy maximum (or below minimum)
- **THEN** the applied factor is clamped to the bound

#### Scenario: Absent scale
- **WHEN** a document has no `globalFontScale`
- **THEN** rendering and layout are identical to current behavior

### Requirement: Canvas scale control

The canvas SHALL expose one global font-scale control (stepper/preset form per design). Changing it SHALL persist to the active document/sheet and SHALL NOT affect canvas zoom (pan/zoom transform) or other maps.

#### Scenario: Persist per map
- **WHEN** the user changes the scale and reopens the same map
- **THEN** the scale is restored; other maps keep their own values
