# Proposal: MindMap Capability Graph, Deep Agent MCP/API & Xmind 26.05 Full Suite

## Problem Statement (1:1 RTM)
User requests verbatim:
> `/plan 进行头脑风暴和更高强度对Xmind的REA，看思维导图还有没有还需要丰富的内容和功能，以及，我想建Graph，并开发MCP(含API）功能给Agent用，让他帮我进行深层次的思维导图编辑`
> `我说的Graph是目前思维导图模块支持的一切编辑与管理功能的Graph，一方面保证MCP 功能可覆盖的深度，另外一方面，支持Agent快速知道有什么工具可用，以及怎么用`
> `/goal 全量执行`

## Three-Wave Full Execution Scope
- **Wave 1 — Capability Graph + Unified L2 Command Executor + Local HTTP API + `selfwork-mcp` + Snapshots/Sort/Balance/TOC**:
  1. **MindMap Capability Graph (L1 SSOT + L2 Engine)**: Declarative property graph modeling all 12 MindMap capability domains (~150+ operations), linking every UI handler, L1 catalog, API route, MCP tool, batch op, preconditions, golden examples, and multi-step recipes — backed by a 0-Token automated coverage guard (`check-capability-graph-coverage.mjs`).
  2. **Unified L2 Command & Batch Transaction Executor (`mindmapCommandExecutor.ts`)**: Pure atomic executor supporting dry-run, optimistic revision checks, snapshot diffing, topology health analysis, child sorting (`Sort by`), auto-balance (`Auto Balance`), TOC sheet generation (`Map of Contents`), semantic node selectors, and all structural/content/overlay/styling/numbering mutations.
  3. **Rust Local HTTP API & SQLite WAL Snapshots (`src-tauri/src/local_api.rs`, `db.rs`)**: `127.0.0.1`-only HTTP bridge with CSPRNG Bearer token, `api-runtime.json` discovery, `mindmap_snapshots` + `agent_audit_logs` tables, optimistic `revision` locking, and real-time Tauri Event push (`selfwork://mindmap-external-update`) to live React canvas with single-step `Ctrl+Z` undo.
  4. **Standalone `selfwork-mcp` (`mcp-server/`)**: Zero-dependency Node 24 MCP JSON-RPC 2.0 server (`stdio` + optional `--http` Streamable HTTP & semantic REST API) exposing 24 high-cohesion tools + MCP Resources + MCP Prompts, with automatic online Local API routing and offline `node:sqlite` WAL fallback.
  5. **UI Live Sync, Snapshot Diff Modal & Agent API/MCP Control Modal**: Live external update ingestion, snapshot timeline + diff + restore modal, and MCP/API status + one-click config copy + read-only toggle + audit log viewer.

- **Wave 2 — Xmind `26.05` High-Leverage Content, Layout & Visual Suite**:
  1. **Markdown Rich Notes + Native Local File/Folder Links + Cross-Sheet/Cross-Doc Links**: Reuse `memoMarkdown` for rich formatted notes, wire local file/folder paths to Tauri `launch_custom_target`, and support cross-sheet topic links.
  2. **Interactive Matrix & Tree Table Row/Column Editing + Marker Legend Floating Card**: Direct add/insert row & column controls on `matrix` / `treetable` structures, plus toggleable canvas Marker Legend card summarizing active markers.
  3. **Smart Color Wheel Theme Generator + Vector Sticker Catalog + 8 Flowchart/Semantic Vector Shapes**: Algorithmic HSL/harmony theme generator from 1 seed color (dark + light modes), curated L1 SVG sticker library rendered on nodes & SVG export, and 8 new vector shapes (`star`, `heart`, `shield`, `document`, `multi-doc`, `waterdrop`, `quote`, `curly-box`) bringing total shapes to 32. All registered into Capability Graph & MCP.

- **Wave 3 — Extended Import/Export & Pitch/Capture Ecosystem**:
  1. **Pure L2 Rich Export/Import Codecs (`richExportCodec.ts`)**: Real OOXML Word (`.docx`) and PowerPoint (`.pptx`) generation via existing `zipCodec.ts`, Excel-compatible UTF-8 BOM `.csv` Task Table export, bidirectional Mermaid `mindmap` codec, and FreeMind (`.mm`) XML importer — all exposed in IO Modal, Capability Graph, and MCP.
  2. **Pitch Mode Presenter View & Windowed Mode + Quick Entry Capture Modal**: Presenter notes side-pane & windowed presentation toggle in `MindMapPitchOverlay.tsx`, plus global `Ctrl+Shift+M` / toolbar Quick Entry modal for rapid multi-line topic capture into any target sheet/branch.

## Axiom 85 4-Part Universality Proof (For All L2 Additions)
1. **Context Stripping**: Capability Graph traversal/search/coverage audit, atomic batch command execution, snapshot diffing, structural health analysis, HSL smart color harmony generation, OOXML `.docx`/`.pptx` packaging, Mermaid/FreeMind codecs, and sorting/balancing operate purely on abstract graph/tree/color/XML primitives with zero hardcoded user documents, templates, or domain strings.
2. **Non-Externalizability**: Atomic batch transactions, graph dependency resolution, structural diffing, color-space harmony math, and OOXML/Mermaid/FreeMind serialization are core L2 algorithms that cannot be expressed solely in static config.
3. **Universal Invariants**:
   - Capability Graph coverage audit guarantees zero unmapped UI handlers or dangling MCP/API bindings.
   - Batch mutation executor guarantees all-or-nothing atomicity and referential identity on no-ops.
   - Revision lock rejects stale writes (`409 REVISION_CONFLICT`) across both online HTTP and offline SQLite paths.
   - Smart color themes guarantee minimum WCAG contrast floors across dark and light surfaces.
4. **>= 2 Orthogonal Scenarios**: Verified across (a) online live desktop editing via MCP stdio/HTTP + React hot-sync + single Undo, (b) offline headless SQLite MCP editing + `.xmind`/`.docx`/`.pptx`/Mermaid/FreeMind round-trip, and (c) interactive Matrix/Sticker/Smart-Theme/Quick-Entry user workflows in Chromium CDP.
