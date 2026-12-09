# Design: MindMap Capability Graph, Deep Agent MCP/API & Xmind 26.05 Full Suite

## L0–L4 Layer Architecture
- **L0 (Protocol Invariants)**: JSON-RPC 2.0 / MCP framing constants, HTTP/1.1 localhost framing, OOXML/FreeMind XML namespaces, HSL/WCAG luminance formulas, PKZIP signatures (`zipCodec.ts`).
- **L1 (Declarative Schema, Capability Graph & Catalogs)**:
  - `src/types/mindmapCapability.ts` & `src/types/mindmap.ts` (extended with `revision`, `sticker`, `localPath`, `crossSheetLink`, `showMarkerLegend`, 8 new `MindMapNodeShape` variants -> 32 total).
  - `src/components/mindmap/mindmapCapabilityGraph.ts`: Single Source of Truth capability graph (12 domains, operations bound 1:1 to UI handlers, MCP tools, batch op types, HTTP routes, L1 catalog refs, golden examples, and multi-step recipes).
  - `src/components/mindmap/stickerCatalog.ts`: L1 curated vector SVG sticker presets (business, status, tech, creative categories).
- **L2 (Pure Algorithms & Engines, Zero I/O)**:
  - `src/components/mindmap/capabilityGraphEngine.ts`: `getCapabilityOverview`, `discoverCapabilities`, `explainCapability`, `validateBatchOps`, `buildCapabilityCatalogBundle`, `exportCapabilityGraphAsMindMap`.
  - `src/components/mindmap/mindmapCommandExecutor.ts`: Unified atomic batch transaction engine (`executeMindMapBatchOps`, `executeWorkspaceMutation`, `sortNodeChildren`, `autoBalanceMainBranches`, `generateTocSheet`, `analyzeMindMapHealth`, `computeDocumentDiff`, `renderCompactOutline`, `resolveSemanticNodeSelector`).
  - `src/components/mindmap/smartColorEngine.ts`: Algorithmic HSL harmony theme generator (`generateSmartColorTheme(seedHex, surfaceMode, label)`) with WCAG contrast guards.
  - `src/components/mindmap/richExportCodec.ts`: Pure OOXML `.docx` & `.pptx` generators (reusing `zipCodec.ts`), Excel UTF-8 BOM `.csv` task table export, bidirectional Mermaid `mindmap` codec, and FreeMind `.mm` XML importer.
  - `src/components/mindmap/nodeShapeSvg.tsx`, `layout.ts`, `xmindCodec.ts`: Extended cleanly for 32 shapes and inline SVG sticker rendering.
- **L3 (Persistence, Local HTTP Bridge & MCP Adapter)**:
  - `src-tauri/src/db.rs`: `mindmap_snapshots` & `agent_audit_logs` tables, atomic revision-checked `save_mindmap_storage_checked`, snapshot CRUD, and `busy_timeout = 5000`.
  - `src-tauri/src/local_api.rs`: Pure-Rust `127.0.0.1` HTTP/1.1 API server, CSPRNG Bearer token written to `%APPDATA%\SelfWork\api-runtime.json`, read-only toggle, and `selfwork://mindmap-external-update` + `selfwork://mindmap-view-command` Tauri events.
  - `mcp-server/index.ts` & `mcp-server/bridge.ts` & `mcp-server/tools.ts`: Zero-dependency Node 24 MCP Server (`--stdio` default, `--http` optional Streamable HTTP + semantic REST routes), online Local API + offline `node:sqlite` WAL fallback, exposing 24 high-cohesion tools + MCP Resources + Prompts.
- **L4 (Interactive Desktop UI)**:
  - `MindMapView.tsx`: Tauri event listeners for live Agent sync (with single Undo checkpoint + toast), Quick Entry shortcut (`Ctrl+Shift+M`), Snapshot modal, Agent MCP modal, Sort/Auto-Balance/TOC actions, Marker Legend toggle, and cross-sheet navigation.
  - `MindMapSnapshotModal.tsx`, `MindMapAgentMcpModal.tsx`, `MindMapQuickEntryModal.tsx`, `MindMapMarkerLegend.tsx`: Cohesive modular UI components (strictly avoiding monolith stacking).
  - `MindMapPopovers.tsx`, `MindMapStylePanel.tsx`, `MindMapCanvas.tsx`, `MindMapIOModal.tsx`, `MindMapPitchOverlay.tsx`: Thin integration of Markdown notes preview, local file/folder links, Matrix/TreeTable row/col quick actions, Sticker picker, Smart Color Theme generator, DOCX/PPTX/CSV/Mermaid/FreeMind IO tabs, and Pitch windowed + presenter notes view.
