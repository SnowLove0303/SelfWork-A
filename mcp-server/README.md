# SelfWork MindMap MCP Server (Zero-Dependency Node 24)

Standalone MCP (Model Context Protocol) + Local Semantic REST API server for deep MindMap authoring, restructuring, styling, snapshots, diffing, and visual verification on **玄枢 (SelfWork)**.

## Features
- **Zero extra dependencies**: Runs directly on Node 24 (`node mcp-server/index.ts`) using native TypeScript strip-types + built-in `node:sqlite`.
- **Single-Call Capability Graph Self-Discovery**:
  - Compact entry: `mindmap_graph_overview()` or `selfwork://graph/overview`.
  - Complete 1-call dump: `mindmap_graph_overview({ includeOperations: true, includeRecipes: true })` or resource `selfwork://graph/full` (all 12 domains, 38 operations, 24 MCP tools, 4 recipes).
  - Domain or intent query: `mindmap_graph_discover({ domain: "structure" })` (`intent` optional).
- **2-Call Fast Map Creation**:
  1. `mindmap_manage_workspace({ action: "create_document", title: "My Map", empty: true })` → returns unified `{ ok, mode, revision, docId, sheetId, rootId }` with zero placeholder branches.
  2. `mindmap_batch_mutate({ docId, sheetId, ops: [...], sheetDesign: { layout: "both", themeId: "midnight", rainbowBranch: true, branchStyle: "curve" }, autoBalance: true, focusInDesktop: true })` → builds tree, applies styles/design, auto-balances, snapshots once, commits once, and opens/fits live in the desktop app!
- **L3 Alias Self-Healing & Actionable Errors**: Transparently normalizes unambiguous aliases (`op`→`type`, `subtree`→`nodes`, `fromId/toId`→`sourceId/targetId`, `rounded-rect`→`rounded`, `bezier`→`curve`) with `normalizedNotes`, enriches invalid-enum errors with valid option lists, and suggests closest tools on unknown tool names.
- **Online Live Sync + Offline SQLite WAL Fallback**: Automatically talks to the running SelfWork Desktop Local HTTP API (`127.0.0.1:17321` + Bearer Token from `%APPDATA%\SelfWork\api-runtime.json`), and transparently falls back to SQLite WAL when SelfWork is closed.
- **Safety Built-In**: Optimistic `revision` lock, read-only mode switch in Desktop Settings → MCP, automatic pre-edit snapshots, structured Diff (`mindmap_diff_snapshots`), 1-click rollback (`mindmap_restore_snapshot`), and full audit trail.

## MCP Client Configuration (`mcp_config.json`)

```json
{
  "mcpServers": {
    "selfwork-mindmap": {
      "command": "node",
      "args": ["F:/App Location/SelfWork/mcp-server/index.ts"]
    }
  }
}
```

## Optional Local HTTP MCP + REST Mode

```bash
node mcp-server/index.ts --http --port 17322
```

- `POST http://127.0.0.1:17322/mcp` — Streamable JSON-RPC 2.0 MCP endpoint (Bearer Token authenticated)
- `GET  http://127.0.0.1:17322/api/v1/graph/overview` — Capability Graph overview
- `POST http://127.0.0.1:17322/api/v1/graph/discover` — Intent/domain capability discovery
- `GET  http://127.0.0.1:17322/api/v1/catalogs` — Live L1 visual & semantic catalogs
- `GET  http://127.0.0.1:17322/api/v1/mindmaps` — Workspace documents & sheets index
