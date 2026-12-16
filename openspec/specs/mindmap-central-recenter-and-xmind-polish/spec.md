# mindmap-central-recenter-and-xmind-polish Specification

## Purpose
Ensure every MindMap entry, document creation/reopen, and sheet switch opens at `100%` zoom (`zoom = 1`) centered on the main central topic, while elevating default MindMap visual craft to Xmind parity with tapered depth-1 branches, clear three-tier node hierarchy, and multi-stop elevation shadows.

## Requirements

### Requirement: Default Central-Node 100% Viewport Centering on Open & Switch
Opening, reopening, creating a MindMap document, or switching/adding a sheet MUST reset viewport zoom to `100%` (`zoom = 1`) and automatically center the main central topic (`depth === 0 && !isFloatingRoot`) inside the measured canvas viewport once layout and viewport dimensions are available, without overriding subsequent user pan/zoom interactions.

#### Scenario: Opening or switching to a MindMap centers the main central node at 100%
- **WHEN** the user enters MindMapView, opens a saved MindMap document, creates a new MindMap, or switches to another sheet
- **THEN** `zoom` is set to `1` (`100%`) and `pan` is computed via `computeCenterViewportOnRect` targeting the main central topic rect inside the measured viewport
- **AND** manual panning or zooming afterward remains untouched until another open/switch/reset event occurs

---

### Requirement: Xmind-Grade Visual Hierarchy, Tapered Branches & Tactile Surface Craft
The default MindMap presentation (`'classic'` skeleton and Dark/Light surface defaults) MUST express clear three-tier visual hierarchy (`central` hero emphasis -> elevated `main` cards -> light breathable `sub` topics), smooth tapered primary branch curves (`taperedBranch: true`), multi-stop inner-bevel elevation shadows (`NODE_ELEVATION_SHADOW_TOKENS`), and subtle ambient canvas depth while preserving all existing theme/skeleton overrides.

#### Scenario: Default MindMap renders tapered root branches and layered elevation hierarchy
- **WHEN** a default `'classic'` sheet is rendered in Dark or Light mode without manual overrides
- **THEN** depth-1 connections render as smooth tapered cubic ribbons (`data-tapered-ribbon="true"`), `central` and `main` nodes render layered L1 elevation shadows with subtle top-edge highlight, and role typography/padding steps clearly across `central` (`16px`), `main` (`14px`), and `sub` (`12px`)
