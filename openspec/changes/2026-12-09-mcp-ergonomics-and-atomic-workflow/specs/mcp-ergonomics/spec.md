# mcp-ergonomics Specification

## ADDED Requirements

### Requirement: Unified Anchor Envelope and Empty Creation (`[ISSUE-01]`, `[ISSUE-05]`)
Workspace creation, sheet creation, outline retrieval, and mutation tools SHALL return consistent top-level anchor fields (`docId`, `sheetId`, `rootId`, `revision`, `mode`) and support creating empty documents or sheets without placeholder branches.

#### Scenario: Create an empty MindMap document in one call
- **WHEN** an Agent invokes `mindmap_manage_workspace` with `{ action: "create_document", title: "Architecture", empty: true }`
- **THEN** the response SHALL contain non-empty top-level `docId`, `sheetId`, `rootId`, `revision`, and `mode`, and the created sheet root SHALL contain zero placeholder children (`children: []`).

#### Scenario: Analyze structure returns flat top-level metrics
- **WHEN** an Agent invokes `mindmap_analyze_structure`
- **THEN** the response SHALL expose top-level `totalNodes`, `maxDepth`, and `warnings` alongside the detailed `health` object.

### Requirement: Single-Call Full Capability Graph Discovery (`[ISSUE-02]`)
The MCP Server SHALL allow Agents to discover all operations within a domain without requiring a keyword `intent`, and to fetch the full compact capability graph (all domains, operations, and recipes) in a single tool or resource call.

#### Scenario: Fetch full capability graph in one call
- **WHEN** an Agent invokes `mindmap_graph_overview({ includeOperations: true, includeRecipes: true })` or reads resource `selfwork://graph/full`
- **THEN** the Server SHALL return all registered domains, all operations (without 24-item truncation), and all recipes in a single response.

#### Scenario: Discover domain operations without mandatory intent
- **WHEN** an Agent invokes `mindmap_graph_discover({ domain: "structure" })` omitting `intent`
- **THEN** the Server SHALL return all operations belonging to the requested domain rather than rejecting with a missing-intent error.

### Requirement: L3 Alias Normalization and Self-Documenting Errors (`[ISSUE-03]`)
The MCP boundary layer SHALL normalize unambiguous high-frequency parameter aliases before L2 execution while keeping L2 pure, and SHALL enrich validation and unknown-tool errors with valid enum lists or closest tool suggestions.

#### Scenario: Normalize unambiguous aliases transparently
- **WHEN** an Agent calls `mindmap_batch_mutate` using `{ op: "upsert_relationship", relationship: { fromId: "a", toId: "b" } }` or `style: { shape: "rounded-rect" }`
- **THEN** the L3 normalizer SHALL convert them to canonical `type`, `sourceId`/`targetId`, and `rounded`, succeed atomically, and report the normalizations in `normalizedNotes`.

#### Scenario: Reject truly invalid enums with valid alternatives
- **WHEN** an Agent supplies an invalid shape (`"banana"`) or unknown MCP tool name (`"mindmap_get_capability_graph"`)
- **THEN** the Server SHALL reject the call before mutating storage and include valid shape names or closest matching tool names in the error message.

### Requirement: One-Shot Atomic Batch Build, Design, Balance and Focus (`[ISSUE-04]`)
`mindmap_batch_mutate` SHALL support optional in-transaction `sheetDesign`, `autoBalance`, and post-commit `focusInDesktop` so Agents can build, style, balance, and present a map in one atomic revision and snapshot.

#### Scenario: Single-transaction build + design + balance + focus
- **WHEN** an Agent invokes `mindmap_batch_mutate` with `ops`, `sheetDesign`, `autoBalance: true`, and `focusInDesktop: true`
- **THEN** all operations, sheet design settings, and branch balancing SHALL commit in a single revision increment with at most one pre-mutation snapshot, followed by a desktop viewport focus signal.

#### Scenario: Dry-run isolation with post-options
- **WHEN** `dryRun: true` is set alongside `sheetDesign`, `autoBalance: true`, and `focusInDesktop: true`
- **THEN** the Server SHALL return the computed preview diff with zero storage writes, unchanged revision, and zero desktop viewport control dispatches.
