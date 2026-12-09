# Tasks: MindMap Capability Graph, Deep Agent MCP/API & Xmind 26.05 Full Suite

## Wave 1: Capability Graph, L2 Command Executor, Local HTTP API, MCP Server & Snapshots
- [x] 1.1 Create `src/types/mindmapCapability.ts`, extend `src/types/mindmap.ts` (`revision`, `sticker`, `localPath`, `crossSheetLink`, `showMarkerLegend`, 8 new shapes), and author L1 SSOT `src/components/mindmap/mindmapCapabilityGraph.ts` + L2 `src/components/mindmap/capabilityGraphEngine.ts`.
- [x] 1.2 Implement pure L2 `src/components/mindmap/mindmapCommandExecutor.ts` (atomic batch transaction engine, semantic node selectors, `sortNodeChildren`, `autoBalanceMainBranches`, `generateTocSheet`, `analyzeMindMapHealth`, `computeDocumentDiff`, `renderCompactOutline`).
- [x] 1.3 Upgrade `src-tauri/src/db.rs` (`busy_timeout`, `mindmap_snapshots`, `agent_audit_logs`, revision-checked atomic save), implement `src-tauri/src/local_api.rs` (`127.0.0.1` HTTP/1.1 + Bearer token + `api-runtime.json` + Tauri live events), and wire commands in `src-tauri/src/lib.rs`.
- [x] 1.4 Build standalone zero-dependency Node 24 `mcp-server/` (`index.ts`, `bridge.ts`, `tools.ts`) supporting stdio MCP + optional `--http` Streamable HTTP/REST, 24 high-cohesion tools, Resources, Prompts, online Local API + offline `node:sqlite` WAL fallback.
- [x] 1.5 Wire live external sync + single Undo checkpoint, Sort/Auto-Balance/TOC actions, `MindMapSnapshotModal.tsx`, and `MindMapAgentMcpModal.tsx` into `MindMapView.tsx`.
- [x] 1.6 Add `scripts/check-capability-graph-coverage.mjs`, `scripts/test-capability-graph-and-executor.mjs`, and `scripts/test-mcp-e2e.mjs`; verify all Wave 1 gates, run independent `/ortho-audit`, and commit Wave 1.

## Wave 2: Xmind 26.05 High-Leverage Content, Interactive Matrix, Stickers, Shapes & Smart Theme
- [x] 2.1 Implement L1 `src/components/mindmap/stickerCatalog.ts` (curated vector SVG stickers), L2 `src/components/mindmap/smartColorEngine.ts` (HSL harmony dark/light generator with WCAG contrast floor), and expand `nodeShapeSvg.tsx` / `styleEngine.ts` / `layout.ts` / `xmindCodec.ts` to 32 vector shapes + sticker rendering & `.xmind` round-trip.
- [x] 2.2 Add Markdown rich notes preview, native local file/folder links (`launch_custom_target`), cross-sheet topic links, interactive Matrix/TreeTable row/col quick controls, and `MindMapMarkerLegend.tsx` floating card; wire Sticker picker & Smart Color Theme generator into UI and update Capability Graph + MCP + unit tests.
- [x] 2.3 Verify Wave 2 gates (`pnpm run check`, `pnpm build`, CDP probes, `/ortho-audit`) and commit Wave 2.

## Wave 3: DOCX/PPTX/CSV/Mermaid/FreeMind Codecs, Pitch Presenter & Quick Entry + Final Release
- [x] 3.1 Implement L2 `src/components/mindmap/richExportCodec.ts` (OOXML `.docx` & `.pptx` via `zipCodec.ts`, Excel UTF-8 BOM `.csv` tasks, bidirectional Mermaid `mindmap`, FreeMind `.mm` import) and wire into `MindMapIOModal.tsx`, Capability Graph, and MCP tools.
- [x] 3.2 Upgrade `MindMapPitchOverlay.tsx` (windowed presentation mode + presenter notes dual-pane) and create `MindMapQuickEntryModal.tsx` (`Ctrl+Shift+M` rapid capture); add full unit tests + Chromium CDP verification probes.
- [x] 3.3 Run complete verification suite (`pnpm run check`, `cargo test`, `test-mcp-e2e.mjs`, `pnpm build`, `verify-mindmap.mjs`, `verify:geometry`, `check-capability-graph-coverage.mjs`, `check-anti-hardcoding.mjs`, `check-ui-slop.mjs`, `openspec validate --strict`), visual screenshot inspection, final independent `/ortho-audit`, commit, auto-execute `打包推` (Tauri build + 3-exe SHA-256 sync + relaunch `玄枢.exe` + `git push origin main`), and write `walkthrough.md` artifact.
