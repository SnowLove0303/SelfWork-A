# SelfWork MindMap MCP Server (Zero-Dependency Node 24)

Standalone MCP (Model Context Protocol) + Local Semantic REST API server for deep MindMap authoring, restructuring, styling, snapshots, diffing, and visual verification on **玄枢 (SelfWork)**.

## Features
- **Zero extra dependencies**: Runs directly on Node 24 (`node mcp-server/index.ts`) using native TypeScript strip-types + built-in `node:sqlite`.
- **Capability Graph Self-Discovery**: Agents start with `mindmap_graph_overview` / `mindmap_graph_discover` / `mindmap_graph_explain` / `mindmap_list_catalogs` to learn all 12 domains, 29 operations, valid catalog IDs, and golden recipes without guessing.
- **Online Live Sync + Offline SQLite WAL Fallback**: Automatically talks to the running SelfWork Desktop Local HTTP API (`127.0.0.1` + Bearer Token from `%APPDATA%\SelfWork\api-runtime.json`) so edits animate live on the open canvas with single-step `Ctrl+Z` undo, and transparently falls back to SQLite WAL when SelfWork is closed.
- **Safety Built-In**: Optimistic `revision` lock, automatic pre-edit snapshots, structured Diff (`mindmap_diff_snapshots`), 1-click rollback (`mindmap_restore_snapshot`), and full audit trail.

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

- `POST http://127.0.0.1:17322/mcp` — Streamable JSON-RPC 2.0 MCP endpoint
- `GET  http://127.0.0.1:17322/api/v1/graph/overview` — Capability Graph overview
- `POST http://127.0.0.1:17322/api/v1/graph/discover` — Intent-based capability discovery
- `GET  http://127.0.0.1:17322/api/v1/catalogs` — Live L1 visual & semantic catalogs
- `GET  http://127.0.0.1:17322/api/v1/mindmaps` — Workspace documents & sheets index
