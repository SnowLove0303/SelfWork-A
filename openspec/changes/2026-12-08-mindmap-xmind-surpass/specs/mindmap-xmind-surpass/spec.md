## ADDED Requirements

### Requirement: Full-Fidelity Bidirectional I/O and Native Xmind Interop
The MindMap module SHALL mount an accessible Import/Export dialog in both canvas and partition views supporting native `.xmind` (ZIP archive containing `content.json`, `metadata.json`, `manifest.json`, and embedded `resources/`), OPML, complete Markdown (headings, todos, notes, labels), complete full-document JSON (preserving all sheets and overlays), high-fidelity SVG, 2x PNG, `.ics` task calendar export, and print-to-PDF, and SHALL reject malformed/corrupt archives with explicit user-visible errors without mutating active state.

#### Scenario: Round-trip native .xmind export and re-import preserves sheets and overlays
- **WHEN** a multi-sheet MindMap containing notes, markers, labels, relationships, boundaries, summaries, callouts, floating topics, and embedded images is exported to `.xmind` and re-imported
- **THEN** all sheets, topic hierarchies, overlays, and image assets are restored losslessly with zero silent drops

#### Scenario: Corrupt ZIP or malformed OPML/JSON import is rejected cleanly
- **WHEN** a truncated binary buffer or invalid XML/JSON payload is supplied to the importer
- **THEN** the codec returns a structured `{ ok: false, error }` result and the active MindMap document remains unmodified

### Requirement: Multi-Sheet Workbook Tabs and Branch Splitting
Every MindMap document SHALL support multiple independent sheets (`sheets[]`) with bottom tab switching, creation, inline renaming, duplication, last-sheet deletion protection, keyboard switching (`Ctrl+PageUp` / `Ctrl+PageDown`), and creating a new sheet from any selected branch (`newSheetFromTopic`), while backward-compatibly hydrating legacy single-sheet documents.

#### Scenario: Legacy single-sheet document hydrates without data loss
- **WHEN** a stored `MindMapDocument` without `sheets` is loaded
- **THEN** it transparently normalizes into a 1-sheet workbook preserving `root`, `relationships`, `floatingTopics`, `zones`, and document settings

#### Scenario: Splitting a branch into a new sheet creates a dedicated tab
- **WHEN** a user triggers "从分支新建画布" on a non-root branch
- **THEN** a new sheet is appended with that branch's deep-cloned subtree as its root and becomes the active sheet, while the original sheet remains intact

### Requirement: Multi-Structure Layout Engine and Per-Branch Mixed Structures
The layout engine SHALL support 15 deterministic layout structures (`right`, `left`, `both`, `org-down`, `org-up`, `tree-right`, `tree-left`, `brace-right`, `brace-left`, `timeline-h`, `timeline-v`, `fishbone-l`, `fishbone-r`, `matrix`, `treetable`), per-branch local structure overrides (`node.structure`), 16 node shapes, and optional hand-drawn stroke styling, guaranteeing finite non-NaN geometry and non-overlapping sibling subtrees.

#### Scenario: Switching sheet structure and per-branch override produces valid non-overlapping geometry
- **WHEN** a document uses `both` at root with child A set to `timeline-h` and child B set to `org-down`
- **THEN** all node bounding boxes and connection SVG paths are finite numbers, child A lays out horizontally along a timeline spine, child B lays out vertically top-down, and sibling bounding boxes do not overlap

### Requirement: Large-Map Focus, Level Folding, Multi-Filter Spotlight, and Find/Replace
The MindMap editor SHALL provide Show Branch Only drill-down with a clickable breadcrumb bar, level-by-level folding (`1..9`), topic count badges, inline expanded notes toggle, multi-dimensional attribute filtering (marker, label, task status, priority, note, link, todo) that dims non-matching nodes while preserving matched paths, and Find & Replace (`Ctrl+H`) with single-step undo.

#### Scenario: Show Branch Only isolates subtree while persisting edits to full document
- **WHEN** a user enters Branch-Only mode on a nested topic, edits a child title, and returns to the full map via breadcrumb
- **THEN** only that subtree was rendered during drill-down and the title edit is persisted in the full document tree

#### Scenario: Multi-filter spotlight dims non-matching nodes and Find/Replace updates matching titles
- **WHEN** a marker or task status filter is active, non-matching nodes receive dimmed spotlight state; when Replace All runs on a query, all matching titles update in one undoable snapshot

### Requirement: High-Frequency Structural Editing, Hierarchical Numbering, and Key Assist
The MindMap editor SHALL support Insert Parent Topic, Insert Topic Before (`Shift+Enter`), multiline node titles (`Shift+Enter` while editing), Keep Text Only, case transforms, automatic non-destructive hierarchical numbering (`1.1.2`, `A`, `a`, `I` with tiered and starts-here options), and an in-app Key Assist shortcut cheatsheet modal.

#### Scenario: Insert Parent Topic wraps contiguous siblings safely
- **WHEN** Insert Parent Topic is invoked on two contiguous sibling nodes
- **THEN** a new parent node replaces their span under the original parent and adopts both nodes as its children while shifting sibling boundary/summary ranges accurately

#### Scenario: Hierarchical numbering computes deterministic labels without mutating titles
- **WHEN** tiered arabic numbering is enabled on a parent node
- **THEN** descendants display `1.`, `1.1.`, `1.2.` badges while `node.title` remains unaltered

### Requirement: Editable Bidirectional Outliner View
The MindMap workspace SHALL provide a live-editable Outliner view mode synced 1:1 with the active sheet snapshot and undo stack, supporting inline title editing, `Enter` sibling creation, `Tab` indent, `Shift+Tab` outdent, todo toggling, and attribute badges.

#### Scenario: Edits and indent/outdent in Outliner reflect immediately in MindMap Canvas
- **WHEN** a user switches to Outliner mode, renames a topic, indents a sibling via `Tab`, and switches back to Map mode
- **THEN** the node has the new title and new parent in the Map canvas and `Ctrl+Z` reverts the step cleanly

### Requirement: Task Gantt Dashboard and Bidirectional SelfWork Tasks Sync
The MindMap workspace SHALL provide a Gantt & Task Dashboard view aggregating all nodes with tasks or todos, supporting inline date/progress/priority/assignee editing, branch rollup progress, `.ics` export, and explicit bidirectional synchronization with SelfWork's `TasksStorageData` via an L3 adapter without cross-module UI coupling.

#### Scenario: Syncing a MindMap task node to SelfWork Task List is idempotent and bidirectional
- **WHEN** a user clicks "同步至待办清单" on a MindMap containing a task node and navigates to the Tasks module
- **THEN** the task appears in the Tasks module; re-syncing updates the existing linked task without creating duplicates, and completing it in Tasks pulls back `done` status when synced back

### Requirement: Pitch Presentation Mode
The MindMap workspace SHALL provide a Pitch Presentation Mode (`演说`) that deterministically compiles the active sheet into navigable slides (cover, overview, and branch reveals) with keyboard navigation (`Space`/`ArrowRight`/`ArrowLeft`/`Backspace`/`S`/`Escape`), theme switching, and toggleable speaker notes from `node.note`.

#### Scenario: Pitch Mode steps through slides and exits cleanly
- **WHEN** a user enters Pitch Mode, presses `ArrowRight` twice, and presses `Escape`
- **THEN** the presentation advances slide index cleanly and restores the editor canvas state upon exit

### Requirement: Alignment, Smart Snap Guidelines, and Zone Superpowers
The MindMap canvas SHALL support aligning (`left`/`center`/`right`/`top`/`middle`/`bottom`) and distributing (`horizontal`/`vertical`) multiple selected floating topics or zones, computing snap guidelines during free drags, and folding/unfolding zones, resizing zones to fit enclosed content, duplicating zones, adjusting zone z-order, and clearing zone contents.

#### Scenario: Folding a zone collapses its frame and hides enclosed floating topics until unfolded
- **WHEN** a zone enclosing a floating topic is folded
- **THEN** the zone renders as a compact header pill and enclosed floating topics are hidden until unfolded without deleting their data

### Requirement: Expanded Marker Catalog, Image Tools, Map Shot, Data Masking, and Templates
The MindMap module SHALL provide an 8-category L1 Marker Catalog (preserving legacy marker IDs), image 90-degree rotation and lightbox preview, interactive region Map Shot PNG capture, non-destructive Data Masking privacy blur toggle, and an 8-preset L1 Template Gallery for creating new mindmaps.

#### Scenario: Creating a map from template and toggling Data Masking work end-to-end
- **WHEN** a user selects a template from the Template Gallery and activates Data Masking on the canvas
- **THEN** a populated document opens with the template's structure and Data Masking visually redacts topic text while preserving underlying titles when toggled off

### Requirement: Real User-Perspective Headless Chromium CDP Verification Gate
The repository SHALL include `pnpm run verify:mindmap` (`scripts/verify-mindmap.mjs`) built on `scripts/cdp-harness.mjs` that verifies all 10 capability domains via real clicks, keyboard inputs, DOM assertions, and screenshot captures against built `dist/`, exiting `0` only when every probe passes with zero runtime exceptions.

#### Scenario: Full MindMap CDP verification suite passes on clean build
- **WHEN** `pnpm build && pnpm run verify:mindmap` runs
- **THEN** every real-user probe across Templates, Structures, Editing, Focus/Filter/Replace, Multi-Sheet, Outliner, Gantt+Tasks Sync, Pitch, `.xmind` I/O, Markers, Zones, Map Shot, and Data Masking passes with exit code `0`
