# mindmap-doc-synergy-phase1 Specification

## ADDED Requirements

### Requirement: MindMap-First Split & Integrated Document Workspace
The MindMap workspace MUST provide `导图`, `并排`, and `文档` modes on its primary view switcher, reusing the existing native `BlockEditor` and `doc_pages`/`doc_blocks` persistence without introducing a second document editor.

#### Scenario: Side-by-side editing with resizable split and narrow-screen degradation
- **WHEN** the user switches a MindMap into `并排` mode on a desktop viewport wide enough for both panes (`>= 752px`)
- **THEN** the workspace MUST display the live MindMap on the left (default `60%`) and the selected node's real document pane on the right (`40%`), separated by a draggable divider that resets to `60:40` on double-click and persists ratio per MindMap document
- **WHEN** the workspace width narrows below `minMapPx + minDocPx + dividerPx`
- **THEN** `并排` mode MUST gracefully degrade to a single readable pane without clipping or overlapping controls

### Requirement: Stable Node-to-Document Binding, Lazy Materialization & Bidirectional Title Sync
Each MindMap node (including root, parent branch, leaf, and multi-sheet nodes) MUST bind 1:1 to a `DocPage` using its immutable `(mindmap_doc_id, sheet_id, node_id)` identity key, lazily materializing the `DocPage` only on first real content input or explicit link action, and keeping node and bound document titles strictly synchronized.

#### Scenario: Browsing empty nodes creates zero junk pages while typing binds and displays a badge
- **GIVEN** a MindMap node with no bound document
- **WHEN** the user selects the node in `并排` mode without typing
- **THEN** zero new `doc_pages` records MUST be persisted, and if the node has children, a read-only collapsible child outline preview MUST be offered without auto-writing content
- **WHEN** the user enters real content into the node's document pane and switches to another node
- **THEN** the pending edits MUST flush synchronously before switching (zero lost text), the node card MUST display a clickable document badge, and renaming either the node or the bound document MUST update the other verbatim

### Requirement: Non-Empty Bound Document Delete Confirmation Guard
Deleting a MindMap node (or subtree) whose node(s) have non-empty bound documents MUST NOT proceed silently and MUST present a confirmation modal detailing the affected documents.

#### Scenario: Deleting a node or parent subtree with non-empty bound document requires explicit choice
- **GIVEN** a MindMap node (or a descendant of a parent node) bound to a document with non-empty content
- **WHEN** the user triggers deletion of that node or parent subtree
- **THEN** the MindMap MUST open a confirmation modal listing the affected node(s) and bound document summary with options to cancel, delete the node while keeping the document (restorable via `Ctrl+Z` undo), or delete the node and move the bound document to Trash
- **WHEN** the user deletes a node that has no bound document or only empty placeholder content
- **THEN** deletion MUST execute immediately without showing a confirmation modal
