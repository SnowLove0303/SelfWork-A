# Design: SelfWork Tactile Surface Polish & Semantic Colorization (Scheme B)

## 1. Architecture & Axiom 85 Universality Justification
- **Layering**: Pure `L1` token/material primitives (`globals.css`, `tailwind.config.js`) + `L4` semantic surface styling in presentation components. Zero `L2` business logic or Rust/SQLite mutations.
- **Axiom 85 4D Check**:
  1. Situation stripping: Top-lit specular surfaces, debossed input wells, and semantic role tokens are generic desktop UI primitives.
  2. Non-externalizable: Visual surface classes must live in CSS tokens and component class hooks.
  3. Universal invariant: Every raised surface has top light + bottom contact shadow; every recessed control has top inner shadow + bottom rim lip; every accent obeys WCAG AA.
  4. Orthogonal scenarios: Verified across Launcher tiles/modals, Tasks/Memo boards, MindMap partition/canvas HUD, and Docs/Database tables.

## 2. Concrete Examples (Axiom 92)
- **Positive Example (Launcher `.vk-tile`)**: Flat `#262a2e` -> top-lit gradient `rgba(45,51,60,0.96) -> rgba(35,40,48,0.98)` + `inset 0 1px 0 rgba(255,255,255,0.09)` + dual directional contact/ambient shadow + hover top-rim tint + type-colored medallion.
- **Cross-Module Example (MindMap Partition & Tasks Filter Rail)**: Recessed dot-matrix preview stage (`vk-well-dots`) behind live SVG map preview; recessed `.vk-track` filter bar with raised `.vk-seg-active` pill.
- **Boundary / Anti-Example**: Zero `shadow-[0_0_*]` neon halos, zero animated blur blobs, zero one-sided bars inside rounded pills (removing `Sidebar.tsx` left bar in favor of full-perimeter top-lit active pill + colored medallion), zero nested cards.

## 3. Double List (Change Scope & Invariants)
- **Will Modify**: `src/styles/globals.css`, `tailwind.config.js`, `src/components/Titlebar.tsx`, `src/components/Sidebar.tsx`, `src/components/SlotContainer.tsx`, `src/components/LauncherDashboard.tsx`, `src/components/launcher/TelemetryPanel.tsx`, `src/components/tasks/TasksPanel.tsx`, `src/components/tasks/MemoBoard.tsx`, `src/components/mindmap/MindMapPartitionView.tsx`, `src/components/MindMapView.tsx`, `src/components/DocsView.tsx`, `src/components/docs/database/TableDatabaseView.tsx`.
- **Keep Unchanged**: All Rust/SQLite backend logic, MindMap 268px Format/Marker controls & layout engine, custom wallpaper logic, `@media print`, keyboard shortcuts, and rollback baselines (`baseline/pre-xmind-ui-overhaul` @ `db1c6fe`, `baseline/pre-tactile-polish` @ `3fd81b5`).
