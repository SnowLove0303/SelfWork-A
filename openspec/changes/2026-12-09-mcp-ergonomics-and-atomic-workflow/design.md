# Design: MCP Ergonomics, L3 Normalization ACL & Atomic One-Shot Commits

## 1. L0–L4 Layering & Tri-Split (Engine / Schema / Fixture)
- **L0 (Protocol Constants)**: JSON-RPC 2.0 error codes, MCP URI scheme (`selfwork://graph/full`).
- **L1 (Pluggable Schema — Declarative Alias & Catalog Tables)**:
  - Reuses existing L1 catalogs (`XMIND_NODE_SHAPES`, `MINDMAP_STRUCTURE_SPECS`, `BRANCH_STYLE_SPECS`, `VALID_BATCH_OP_TYPES`, `MINDMAP_CAPABILITY_GRAPH`).
  - Declarative L1 alias tables inside `mcp-server/normalizer.ts` (`SHAPE_ALIAS_TABLE`, `BRANCH_STYLE_ALIAS_TABLE`, `STRUCTURE_ALIAS_TABLE`, `BATCH_OP_ALIAS_TABLE`) — pure key→canonical lookup tables with zero regex heuristics.
- **L2 (Pure Engine Primitives — Class D Universal Upgrades)**:
  - `src/components/mindmap/capabilityGraphEngine.ts`:
    - `getCapabilityOverview(graph, { includeOperations?, includeRecipes? })`: universal projection toggle; defaults keep minimal token footprint.
    - `discoverCapabilities(graph, intent, { domain?, limit? })`: lift hard `limit` ceiling from `24` to `Math.max(24, graph.operations.length)` so domain/full queries never silently truncate, and allow empty `intent` to enumerate all matching operations & recipes cleanly.
  - `src/components/mindmap/mindmapCommandExecutor.ts`:
    - `executeWorkspaceMutation` (`create_document`): accept optional `empty?: boolean` (when `true`, creates root with `children: []` instead of placeholder children) and return `sheetId` & `rootId` alongside `createdId`.
- **L3 (Boundary ACL — `mcp-server/normalizer.ts` & `mcp-server/tools.ts`)**:
  - Strictly isolates all Agent alias normalization (`op`→`type`, `subtree`→`nodes:[subtree]`, `fromId/toId`→`sourceId/targetId`, `rounded-rect`→`rounded`, `bezier`→`curve`) in L3 before entering L2 `validateBatchOps` / `executeMindMapBatchOps`.
  - Records every applied normalization in `normalizedNotes: string[]` (omitted when empty so strict callers see zero noise).
  - Enriches validation errors with exact valid enum lists from L1 catalogs and fuzzy-matches unknown tool names (`suggestClosestTools`).
  - Composes atomic one-shot `mindmap_batch_mutate` (`ops` + optional `sheetDesign` + optional `autoBalance` in one single immutable transformation and single `commitStorage` call, followed by optional `focusInDesktop` only when `!dryRun`).
- **Sample Fixtures / Verification**: `scripts/test-capability-graph-and-executor.mjs` + `scripts/test-mcp-e2e.mjs` covering every `[ISSUE-01]`–`[ISSUE-05]` item, dryRun isolation, read-only guard, and invalid-enum actionable error probes.

## 2. Class A–D Classification & Axiom 85 4-Part Universality Proof
- **L2 edits (`capabilityGraphEngine.ts`, `mindmapCommandExecutor.ts`)**: **Class D (Missing Universal Primitive / Ceiling Bug)**.
  1. **Context-Stripped Validity**: Creating an empty tree (`empty: true`) and listing all operations in a graph without artificial `24`-item truncation are domain-independent graph/tree primitives that hold for any graph size or mindmap domain.
  2. **Why Non-Externalizable**: `limit = Math.min(24, ...)` is hardcoded inside L2 `discoverCapabilities`, and `create_document` default-child construction lives inside L2 `executeWorkspaceMutation`.
  3. **Universal Invariants**:
     - `create_document({ empty: true })` ALWAYS produces a valid 1-node root tree with `children: []` and returns non-empty `docId`, `sheetId`, `rootId`.
     - `discoverCapabilities(graph, '', { limit: graph.operations.length })` ALWAYS returns `graph.operations.length` operations and `graph.recipes.length` recipes.
     - Single-transaction `mindmap_batch_mutate` with `sheetDesign` + `autoBalance` produces strictly `revision + 1`, `<= 1` pre-mutation snapshot, and `0` writes on `dryRun: true`.
  4. **>= 2 Orthogonal Scenarios**:
     - Scenario A (Greenfield map creation): Any Agent building a product roadmap, study outline, or architecture diagram from scratch creates an empty doc (`1` call) and builds + styles + balances + focuses it (`1` call) = **2 calls total**.
     - Scenario B (Multi-model tolerance): Different LLM providers (Claude / GPT / Gemini / local models) naturally emit slightly varied JSON keys (`op` vs `type`, `fromId` vs `sourceId`, `rounded-rect` vs `rounded`); L3 normalization cleanly absorbs unambiguous aliases while rejecting truly invalid values with self-documenting enum lists.
- **L3 edits (`mcp-server/normalizer.ts`, `mcp-server/tools.ts`)**: **Class C (Boundary Dirty Input / Agent ACL)** — strictly contained in L3, never leaking into L2 core engines.

## 3. Atomic Issue Ledger (`[ISSUE-01]`–`[ISSUE-05]`)
- **`[ISSUE-01]`**: `create_document` & `manage_sheets(add)` accept `empty?: boolean` and return unified `{ ok, mode, revision, docId, sheetId, rootId }`.
- **`[ISSUE-02]`**: `mindmap_graph_overview({ includeOperations, includeRecipes })`, `selfwork://graph/full` Resource, and `mindmap_graph_discover` with optional `intent` & non-truncating limit.
- **`[ISSUE-03]`**: `mcp-server/normalizer.ts` L3 alias normalization (`normalizedNotes`) + actionable error messages with valid enum lists & closest tool suggestions + explicit `mindmap_batch_mutate` schema docs.
- **`[ISSUE-04]`**: Atomic `mindmap_batch_mutate` supporting in-transaction `sheetDesign`, `autoBalance`, and post-commit `focusInDesktop` (guarded against `dryRun` and `readOnly`).
- **`[ISSUE-05]`**: Standard top-level fields (`ok`, `mode`, `revision`, `docId`, `sheetId`, `rootId`) across write/outline tools and top-level `totalNodes`/`maxDepth`/`warnings` on `mindmap_analyze_structure`.

## 4. Concrete Examples (Input → Determination → Output)
- **Positive Example**:
  - Call 1: `mindmap_manage_workspace({ action: 'create_document', title: 'Q4 规划', empty: true })` → `{ ok: true, mode: 'online_api', revision: 20, docId: 'doc-...', sheetId: 'sheet-1', rootId: 'root-mindmap-topic' }`.
  - Call 2: `mindmap_batch_mutate({ docId, sheetId, ops: [...], sheetDesign: { structure: 'both', themeId: 'midnight', rainbowBranch: true, branchStyle: 'curve' }, autoBalance: true, focusInDesktop: true })` → 1 atomic commit (`revision: 21`), 1 pre-edit snapshot, desktop canvas immediately opens & fits the map!
- **Cross-Scenario Alias Self-Healing Example**:
  - Input: `{ op: 'upsert_relationship', relationship: { fromId: 'a', toId: 'b', label: 'sync' } }` + `style: { shape: 'rounded-rect' }` → L3 normalizer converts to `{ type: 'upsert_relationship', relationship: { sourceId: 'a', targetId: 'b', label: 'sync' } }` and `shape: 'rounded'`, executes atomically, and returns `normalizedNotes: ['op[0]: mapped "op" -> "type"', ...]`.
- **Boundary / Negative Example**:
  - Input: `style: { shape: 'banana' }` → Rejected BEFORE storage mutation with `Invalid shape "banana". Valid shapes: rounded, rect, pill, diamond, ...`.
  - Input: `mindmap_batch_mutate({ ..., dryRun: true, sheetDesign: {...}, autoBalance: true, focusInDesktop: true })` → Returns preview diff including design/balance changes, `revision` unchanged, `0` snapshots written, `viewFocused: false`.
