# Change: MCP Agent Ergonomics, Atomic One-Shot Workflows & L3 Alias Normalization

## Why
Direct real-world Agent usage of `selfwork-mindmap` MCP Server revealed five concrete friction points (`[ISSUE-01]`–`[ISSUE-05]`):
1. Creating a document or sheet requires 3–4 follow-up read/delete calls to retrieve `docId`/`sheetId`/`rootId` and clear placeholder branches (`分支主题 1/2/3`).
2. Discovering all 38 operations across 12 domains requires 12 sequential `mindmap_graph_discover` calls because `intent` is mandatory and `limit` caps at 24.
3. Common intuitive Agent aliases (`op` vs `type`, `fromId/toId` vs `sourceId/targetId`, `rounded-rect` vs `rounded`, `bezier` vs `curve`, `subtree` vs `nodes`) fail entire batches without listing valid enums or closest tool suggestions.
4. Building + styling + designing + auto-balancing + focusing a map requires 5–12 separate write calls, inflating revisions, creating noisy fragment snapshots, and flashing the live desktop canvas multiple times.
5. Tool responses use inconsistent top-level keys (`affectedDocId` vs `docId`, `activeSheetId` vs `sheetId`, nested `health.totalNodes`), forcing Agents to guess response paths.

## What Changes
- Introduce a dedicated L3 MCP Input Normalization & Actionable Error ACL module (`mcp-server/normalizer.ts`) with declarative L1 alias tables, transparent `normalizedNotes`, valid-enum error enrichment, and fuzzy tool-name suggestion on unknown tool calls.
- Upgrade L2 `capabilityGraphEngine.ts` (`getCapabilityOverview` optional `includeOperations`/`includeRecipes`, `discoverCapabilities` optional `intent` & higher limit cap) and `mindmapCommandExecutor.ts` (`create_document` optional `empty: true` + returned `activeSheetId`/`rootId`).
- Upgrade `mcp-server/tools.ts`:
  - Unified top-level response envelope `{ ok, mode, revision, docId, sheetId, rootId }` across workspace, sheet, outline, mutate, tidy, design, and structure-analysis tools.
  - One-shot atomic `mindmap_batch_mutate` supporting optional in-transaction `sheetDesign`, `autoBalance`, and post-commit `focusInDesktop` (strictly no-op on `dryRun: true` and blocked on `readOnly`).
  - `mindmap_manage_workspace(create_document)` & `mindmap_manage_sheets(add)` supporting `empty: true` (zero placeholder cleanup round-trips) and returning `rootId` immediately.
  - Add `selfwork://graph/full` MCP Resource and enrich `mindmap_batch_mutate` schema docs.
- Add comprehensive unit & real stdio MCP E2E regression tests covering all 5 `[ISSUE-01]`–`[ISSUE-05]` items and update `mcp-server/README.md`.

## Impact
- Affected specs: `mcp-ergonomics` (new capability delta spec)
- Affected modules: `mcp-server/{normalizer.ts,tools.ts,README.md}`, `src/components/mindmap/{capabilityGraphEngine.ts,mindmapCommandExecutor.ts}`, `scripts/{test-capability-graph-and-executor.mjs,test-mcp-e2e.mjs}`.
- Frontend UI & Rust backend impact: **Zero** UI or Rust source changes (100% protocol/tool ergonomics & L2/L3 purity).
