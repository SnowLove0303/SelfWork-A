# Spec: MindMap Capability Graph, Deep Agent MCP/API & Xmind 26.05 Full Suite

## ADDED Requirements

### Requirement: Declarative MindMap Capability Graph & Automated Coverage Gate (`Wave 1`)
The system SHALL maintain an L1 declarative `MindMapCapabilityGraph` covering all 12 MindMap capability domains and an L2 `capabilityGraphEngine` enabling intent discovery, dependency traversal, parameter/catalog resolution, batch-op validation, and automated 100% coverage auditing against UI handlers and MCP tools.

#### Scenario: Agent discovers capabilities and validates batch operations via graph
- **GIVEN** an external Agent queries `discoverCapabilities("重构分支 中文编号 外框 看图")`
- **WHEN** the L2 graph engine resolves matching operations, required prerequisites, catalog refs, and recipes
- **THEN** it returns a minimal, ordered capability subgraph with concrete MCP tool bindings, valid L1 catalog IDs, and golden call payloads, and `check-capability-graph-coverage.mjs` passes with 0 unmapped handlers or dangling tool bindings.

### Requirement: Atomic L2 Batch Command Executor, Snapshots & Revision-Locked Local API / MCP (`Wave 1`)
The system SHALL provide a pure L2 atomic batch command executor (`mindmapCommandExecutor.ts`), a localhost-only Rust HTTP API (`127.0.0.1` + Bearer Token + SQLite WAL + optimistic `revision` locking + live Tauri Event broadcast), and a standalone Node 24 MCP Server (`mcp-server/`) exposing 24 high-cohesion tools with online live-canvas sync and offline `node:sqlite` fallback.

#### Scenario: Live Agent batch edit updates desktop canvas atomically with single Undo and snapshot safety
- **GIVEN** a MindMap document at `revision = R`
- **WHEN** an Agent calls `mindmap_batch_mutate` with `expectedRevision = R` and multiple mixed operations (`add_subtree`, `set_numbering`, `upsert_boundary`, `sort_children`)
- **THEN** a pre-mutation snapshot is recorded, all operations apply atomically (rolling back completely on any invalid op or stale revision `409`), `revision` increments to `R + 1`, live UI receives the hot update as a single Undo checkpoint, and `mindmap_diff_snapshots` / `mindmap_restore_snapshot` accurately report and revert the change.

### Requirement: Xmind 26.05 High-Leverage Content, Layout & Visual Suite (`Wave 2`)
The MindMap module SHALL support Markdown-formatted notes, native local file/folder links, cross-sheet topic links, interactive row/column insertion on `matrix` and `treetable` structures, a toggleable canvas Marker Legend card, an algorithmic Smart Color Wheel theme generator, an L1 vector Sticker catalog, and 32 vector topic shapes (adding 8 flowchart/semantic shapes), all exposed through the Capability Graph and MCP.

#### Scenario: Smart theme generation, stickers, rich notes, and interactive matrix editing stay consistent across Canvas and SVG
- **GIVEN** a user or Agent generates a smart color theme from a seed color, attaches a vector sticker and Markdown note, and adds a matrix row/column
- **WHEN** the map renders on Canvas and exports to High-Fidelity SVG and `.xmind`
- **THEN** generated themes enforce readable contrast on both dark and light modes, stickers and all 32 shapes render cleanly in Canvas and SVG, and all metadata round-trips losslessly.

### Requirement: Extended Document/Presentation/Diagram Codecs, Pitch Presenter & Quick Entry (`Wave 3`)
The MindMap module SHALL support pure-L2 export to `.docx` (Word OOXML), `.pptx` (PowerPoint OOXML), `.csv` (Excel task table), bidirectional Mermaid `mindmap` conversion, FreeMind (`.mm`) XML import, Pitch Mode windowed + presenter-notes view, and a Quick Entry rapid capture modal, all exposed in Capability Graph and MCP.

#### Scenario: Bidirectional Mermaid, FreeMind import, and valid OOXML DOCX/PPTX export
- **GIVEN** a multi-level MindMap with notes, tasks, and numbering
- **WHEN** exported via `richExportCodec.ts` to `.docx`, `.pptx`, `.csv`, and Mermaid, or imported from Mermaid / FreeMind `.mm`
- **THEN** `.docx` and `.pptx` produce valid PKZIP archives containing well-formed OOXML parts (`[Content_Types].xml`, `word/document.xml`, `ppt/slides/slide1.xml`), Mermaid round-trips hierarchy faithfully, and FreeMind `.mm` imports topics, notes, and icons cleanly.
