# Tasks

## Gate 2

- [x] **G1** RTM and issue ledger for RTM-01..07 / ISSUE-01..05.
- [x] **G2** Proposal, design, spec and this task list; record change/keep lists.

## Phase A implementation

- [x] **A1** [ISSUE-01] Add engine completion contract and one corrective turn.
- [x] **A2** [ISSUE-02] Add `toolChoice` to TS/Rust contracts and provider payload.
- [x] **A3** [ISSUE-03/04] Persist degradation and compact turn summary on assistant messages.
- [x] **A4** [ISSUE-05] Add targeted unit tests for contract, Q&A, and tool-choice wire behavior.
- [x] **A5** Run targeted tests, `pnpm check`, and Rust tests; fix only in-scope failures.
- [x] **A6** Independent scope/anti-hardcoding audit, 1:1 closure table, OpenSpec validation, and git commit.

## Change list (authorized)

- `src/utils/docsAiAgentEngine.ts`: completion evidence and corrective turn (Class D engine primitive).
- `src/types/docsAi.ts`: tool-choice and turn-summary schema (L1 contract).
- `src/services/docsAiGateway.ts`: wire passthrough (L3 ACL).
- `src/components/docs/ai/docsAiConversationStream.ts`: pass plan/choice and return degradation state (L4 adapter).
- `src/components/docs/ai/useDocsAiConversation.ts`: classify production vs Q&A, require tools for production, retain summary/degradation (L4).
- `src/components/docs/ai/docsAiPolicies.ts`: turn-intent wordlists and corrective prompt (L1 policy).
- `src/components/docs/ai/DocsAiMessageList.tsx`: persistent degraded-tools notice (L4 presentation).
- `src/services/docsAiStore.ts`: sanitize and persist turn summary/degradation fields (L3 store).
- `src-tauri/src/ai_gateway/protocol.rs`: deserialize, sanitize and emit tool choice; independent `tool_choice` capability (L3 boundary).
- Targeted tests under `scripts/test-docs-ai-*.mjs` or existing unit suite.

## Keep-as-is list

- Existing seven tools and parameter normalization unchanged.
- Proposal lifecycle, risk, persistence, citations, context compaction unchanged.
- Slash and inline paths unchanged.
- No Phase B intent routing/composite tools/PolicyGate in this change.
- No UI redesign or new settings surface.
