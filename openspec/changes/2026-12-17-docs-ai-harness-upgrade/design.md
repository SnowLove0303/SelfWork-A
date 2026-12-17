# Design: Docs AI Harness Upgrade (`docs-ai-harness-upgrade`)

## 1. Reference Mapping (hujiale / DSH / Notion → SelfWork Docs)

| Capability | Reference | Decision | Implementation |
| :--- | :--- | :--- | :--- |
| Reliable provider stream & retry/backoff | DSH transport/plugins; real OpenCode Go errors | Adopt | Rust `ai_gateway::{protocol,transport}` incremental UTF-8, pinned chunk polling, retry/backoff, capability degradation, usage/finishReason |
| Session/Turn/Step runtime | DSH core loop | Adopt | `docsAiAgentEngine` + `docsAiContextEngine`, workspace tools, durable proposals/runtime state |
| Context telemetry / pruning / compaction / overflow recovery / `/compact` | DSH compaction family; hujiale telemetry | Adopt | L2 `docsAiContextEngine`, L1 `DOCS_AI_CONTEXT_POLICY`, UI `DocsAiContextBar`, agent events `context`/`context_compacted`/`model_retry` |
| Tool arg repair | DSH tool validation | Adopt | L2 `docsAiArgsEngine` + L1 alias/coercion tables at L3 boundary; actionable field/op-index errors |
| Rich artifacts (markdown/table/code/citation) | hujiale rich artifacts; Notion | Adopt minimal | `DocsAiMarkdown` (markdown-it + DOMPurify + highlight.js + KaTeX), `docsAiCitationEngine`, citation source list and click-to-navigate |
| Step/reasoning grouping & per-message actions | hujiale step groups; Notion | Adopt | Collapsible groups in message list; copy/retry/regenerate per assistant message |
| Inline selection preview / accept / discard / retry / undo | Notion AI | Adopt | Inline review card anchored near block, wired to same proposal state machine |
| `/ai` structured blocks | Notion | Adopt (preserved) | Slash/typing command → markdown blocks proposal |
| Configurable skills/custom instructions | Notion custom instructions; hujiale skills | Adopt L1 | `customInstructions`, `DOCS_AI_SKILL_TEMPLATES`, settings UI textarea/template insertion, system prompt section |
| Proposal/decision persistence | hujiale approval ledger | Adopt | SQLite v3 `docs_ai_proposals` + `docs_ai_state`, localStorage mirror/fallback, leak guard |
| Refreshable summary block / table Autofill / web search / memory / multi-agent | Notion / hujiale / DSH | Defer | Extension points only; no schema block type or external tools added |

## 2. Architecture & Flows

```mermaid
flowchart LR
  subgraph L4["L4 UI React"]
    P[DocsAiPanel + useDocsAiConversation]
    M[Markdown / MessageList / ProposalCard / InlineReview / ContextBar]
    AS[AiSettingsSection]
    DV[DocsView / BlockEditor]
  end
  subgraph L3["L3 Services / Adapters"]
    GW[docsAiGateway]
    TOOLS[docsAiTools barrel]
    EXEC[docsAiToolExecutors]
    EDIT[docsAiEditProposal]
    PROP[docsAiProposalStore]
    PERSIST[docsAiPersistence]
    STORE[docsAiStore]
    RG[ai_gateway/* Rust commands]
    TP[transport.rs]
    PR[protocol.rs]
    CR[credentials.rs]
    PS[persistence.rs]
  end
  subgraph L2["L2 Pure Engines"]
    AG[docsAiAgentEngine]
    CX[docsAiContextEngine]
    AR[docsAiArgsEngine]
    CIT[docsAiCitationEngine]
    RET[docRetrievalEngine + docSearchEngine]
    ED[docEditEngine / locator / markdown / inline]
  end
  subgraph L1["L1 Policy/Catalog"]
    CAT[docsAiCatalog + docsAiPolicies]
  end
  subgraph L0["L0 Protocol/Platform"]
    DB[(SQLite v3 additive)]
    CRED[(DPAPI key file)]
    LLM[OpenAI-compatible provider]
  end
  P --> AG
  AG --> GW
  AG --> TOOLS
  P --> M
  TOOLS --> EXEC & EDIT & PROP
  EXEC --> RET & ED
  EDIT --> AR & ED
  GW --> RG
  RG --> TP & PR & CR & PS
  TP --> LLM
  PS --> DB
  CR --> CRED
  PROP --> PERSIST
  PERSIST --> PS & DB
  STORE --> P
  CAT -. injected .-> AG & EXEC & EDIT & P & AS
  DV --> P
```

### 2.1 Streaming + Retry + Tool Flow

```mermaid
sequenceDiagram
  participant U as Panel/Hook
  participant AG as AgentEngine (L2)
  participant CX as ContextEngine (L2)
  participant GW as Gateway (L3)
  participant RG as Rust transport/protocol
  participant LLM as Provider
  U->>AG: runDocsAiAgent(messages, deps incl. policies)
  loop each step
    AG->>CX: prune/estimate/compact(messages, contextPolicy)
    CX-->>AG: messages + telemetry (emit context)
    AG->>GW: streamChat(messages, tools, requestId)
    GW->>RG: ai_chat_stream invoke
    loop attempts <= maxAttempts
      RG->>LLM: POST /chat/completions
      alt 429/5xx/network before output
        RG-->>GW: retry event + backoff
        RG->>LLM: retry
      else 400/422 unsupported optional param
        RG-->>GW: capability_degraded event
        RG->>LLM: retry degraded payload
      else stream success
        RG-->>GW: delta/reasoning/tool_progress/done(usage,finishReason)
      end
    end
    GW-->>AG: stream events / normalized error
    alt retryable model error before delta
      AG->>AG: bounded backoff + retry (emit model_retry)
    else context overflow
      AG->>CX: compactMessages(force once)
      AG->>GW: retry same step
    else tool_calls
      AG->>AG: normalize args -> executeTool -> proposal/choices
      Note over AG: proposal => stop turn awaiting confirmation
    end
  end
  AG-->>U: final messages + steps + telemetry + usage + truncated?
```

### 2.2 State Machines

- **Proposal**: `pending → applying → applied → undone`; `pending → rejected`; `pending|applied → stale` on signature mismatch; apply/reject/undo invalid states return structured errors. Persisted on each transition; applying guarded by in-flight lock.
- **Agent Turn**: `idle → preparing_context → streaming → (retrying → streaming)* → (executing_tool → streaming)* → completed | awaiting_confirmation | cancelled | max_steps | error`. Overflow recovery at most once per step; retries only before any emitted delta.
- **Inline Review**: `streaming → ready → applying → applied → undone`; `streaming/ready → discarded`; `error/stopped → retrying`. Every UI update guarded by run token; Accept/Discard/Retry/Undo call the same L3 proposal functions as the side card.
- **Config migration**: `legacy(autoApplyLowRisk=true, marker absent) → load → autoApply=false + marker=true`; explicit save `autoApplyLowRisk=true` → marker stays true and value persists.

## 3. Three-Way Ledger (Engine / Schema / Fixture)

| Layer | Artifacts | Responsibility | Must NOT contain |
| :--- | :--- | :--- | :--- |
| **Schema / Policy (L1)** | `docsAiCatalog.ts`, `docsAiPolicies.ts` | Provider presets, prompts, tool schemas, quick actions, error action hints, context/retry policies, tool arg aliases/coercions, tool metadata/tiers, skill templates, model hints, citation protocol patterns | Runtime IO, React state, mutation side effects |
| **Engine (L2)** | `docsAiAgentEngine.ts`, `docsAiContextEngine.ts`, `docsAiArgsEngine.ts`, `docsAiCitationEngine.ts`, `docRetrievalEngine.ts`, `docSearchEngine.ts`, `docEditEngine.ts`, `docsAiStore`-independent helpers | Pure deterministic algorithms using injected policies/config: token estimate/prune/compact/sanitize, generic arg alias+coercion repair, citation extraction/validation, chunking/ranking, atomic edits/risk/diff, agent loop/retry/recovery | Document/business literals, hardcoded template IDs/section names, thresholds not from injected policy, DOM/DB/localStorage imports, silent `catch {}` |
| **Fixture / Adapter (L3/L4 + tests)** | `docsAiGateway.ts`, `docsAiTools.ts` + split services, `docsAiPersistence.ts`, Rust `ai_gateway/*`, UI components/hooks, tests | IO/IPC, DPAPI/SQLite, docsDb/docComments side effects, localStorage fallback mirror, HTTP/SSE/retry transport, rendering, injected test hooks/mock fixtures | Business policy duplicated from L1; API key persistence in frontend; heuristic logic that belongs in L2 |

## 4. Class A–D Classification & Axiom 85 Four-Dimensional Universality Proof

| Change | Class | Allowed Layer | Rationale / Proof |
| :--- | :--- | :--- | :--- |
| System prompt, citation format, error action hints, aliases/coercions, skill templates, model hints, context/retry numeric thresholds | **A/B** | **L1 only** (`docsAiCatalog.ts`, `docsAiPolicies.ts`) | Swapping provider model/action/alias or thresholds edits L1 data only; L2 receives tables/policies as arguments. |
| Provider error message vocabulary and OpenAI protocol field names (`tools`, `max_tokens`, `finish_reason`, `usage`) | **A/B protocol adapter** | **L3** Rust `protocol.rs`/`transport.rs` | Protocol vocabulary lives in the Rust adapter; TS L2 checks injected pattern lists/codes. |
| Dirty model arguments (snake_case, stringified numbers/JSON, single-op object, `content` alias, string blocks) | **C** | **L3** (`docsAiEditProposal`, `docsAiArgsEngine` invoked with L1 schema) | Normalized at boundary before `docEditEngine`; pure engine has zero docs field names. |
| SQLite v3 persistence/migration, DPAPI config, localStorage mirror, Tauri commands | **C/platform** | **L3** Rust `persistence.rs`/`credentials.rs`, TS `docsAiPersistence.ts` | Boundary adapters; L2 sees plain data. |
| Context engine (estimate/prune/compact/overflow/history sanitizer), generic args normalizer, citation parser, chunk retrieval, agent retry/recovery, incremental UTF-8 decoder, cancellable SSE pump, bounded HTTP retry/degrade policy | **D** | **L2** TS/Rust pure helpers | 4D universality proofs below. |

### Axiom 85 Four-Dimensional Universality Proofs (new/modified L2)

1. **`docsAiContextEngine.ts`**
   - *Condition stripping*: Operates only on generic `AiChatMessage[]` and injected numeric policy (`budgetTokens`, `charsPerToken`, `maxToolResultChars`, `keepRecentToolResults`, `compactTriggerRatio`, `pruneTriggerRatio`, `maxSummaryChars`, `overflowPatterns`). No docs IDs/headings/domain names.
   - *Non-externalizable*: Multi-pass message invariant preservation (tool pairing), deterministic summarization and threshold-driven pruning/compaction are algorithmic state transitions; cannot be represented as a static table.
   - *Invariants*: Output messages preserve role ordering; every assistant `toolCalls[]` is followed by matching `tool` messages in order (dangling calls get synthetic cancelled/incomplete results, orphan tool messages dropped); pruning only shrinks tool content; compaction keeps all system prefix + complete recent turn/tool groups; no-op when thresholds not exceeded; deterministic for same input/policy.
   - *≥2 orthogonal scenarios*: (a) Chinese multi-tool turn with oversized tool outputs → prune oldest/oversized with pairing intact; (b) large multi-turn English/structured conversation near budget → compact to summary + recent complete tool group; boundary: single tool turn at low budget no-op or prune only; negative: orphan tool message/dangling assistant tool call sanitized without throwing.
   - *Pre-edit Q3 check for conditionals*: thresholds only compare against policy fields; role checks use protocol role values (`system/user/assistant/tool`) from L0; no sample/document-specific branches.

2. **`docsAiArgsEngine.ts`**
   - *Condition stripping*: Takes `(toolName, rawArgs, config)` where alias maps, numeric/boolean field lists, content aliases and schema allowlists come from L1; engine itself has zero docs field names.
   - *Non-externalizable*: Recursive key mapping, JSON parsing attempts, one-to-many conversions (single object→array, string blocks→objects) and reporting repair traces require code.
   - *Invariants*: Pure/no throw; unknown keys preserved only when not aliased; alias resolution never overwrites an existing canonical key; repairs deterministic and listed; output is plain object; invalid JSON/non-object returns `{ok:false,error:{code,message,field?}}`.
   - *≥2 orthogonal scenarios*: (a) snake_case edit op with numeric strings + single object → array + `content`→`markdown`; (b) nested table/block fields with boolean strings + aliases flattened; negative: malformed operations JSON returns structured error without mutation.
   - *Pre-edit Q3 check*: conditional branches only on injected alias/config presence or generic JS types (`Array`, plain object, finite numeric string); no docs-specific literals.

3. **`docsAiCitationEngine.ts`**
   - *Condition stripping*: Parses generic Markdown links with injected protocol scheme/pattern (`swdoc` scheme) and optional known-ref validator; no document content literals.
   - *Non-externalizable*: Escape-aware link scanning, dedupe and validation require parsing logic.
   - *Invariants*: Only whitelisted scheme parsed; `javascript:`/`data:` never emitted; dedupe by `pageId#blockId`; unknown refs marked invalid when validator supplied; never throws on malformed input.
   - *≥2 orthogonal scenarios*: (a) multiple citations with labels/anchors deduped; (b) unknown page/block validated invalid; negative: `[x](javascript:alert(1))` and malformed parentheses ignored.
   - *Pre-edit Q3 check*: scheme and pattern strings injected from L1/protocol config.

4. **`docRetrievalEngine.ts` / `docSearchEngine.ts` extension**
   - *Condition stripping*: Pure functions over generic pages/blocks and query; weights/limits/scores from injected policy; no sample titles/IDs.
   - *Non-externalizable*: Heading-stack chunking, token scoring, snippet focusing and deterministic ranking are algorithmic.
   - *Invariants*: Excludes `isDeleted`; chunks never reference nonexistent blocks; existing `rankDocumentCandidates` outputs/ordering preserved; new source metadata deterministic; ambiguous flag rule unchanged.
   - *≥2 orthogonal scenarios*: (a) Chinese heading-sectioned doc with table/snippet; (b) English multi-section doc with tag/title hits; negative: deleted page and empty query behavior unchanged.

5. **`docsAiAgentEngine.ts` extension**
   - *Condition stripping*: Receives tools, model caller, tool executor, retry/context policies as injected dependencies; no provider URLs/model names/docs names inside.
   - *Non-externalizable*: Async control flow, cancellation races, retry/overflow recovery and tool-call pairing are state-machine logic.
   - *Invariants*: Existing events/results/error codes preserved; total tool calls/results balanced; retry only before any delta for current step and bounded by policy; overflow recovery at most once per step; cancellation checked before/after sleeps/calls; maxSteps/breaker unchanged.
   - *≥2 orthogonal scenarios*: (a) rate_limited then success with injected zero/short sleep; (b) context_overflow then compact+success; negative: auth_failed no retry; partial delta error no duplicate retry; cancelled during backoff.
   - *Pre-edit Q3 check*: retryable codes/overflow patterns/limits injected via policy; code branches on protocol error codes/result statuses only.

6. **Rust `protocol.rs` / `transport.rs` pure helpers (L3 adapter with L2-equivalent generic algorithms)**
   - *Condition stripping*: Byte/UTF-8 incremental decode, SSE line/chunk accumulation, tool-call argument merging, HTTP status classification and retry/degrade decision operate on generic HTTP/OpenAI-compatible protocol values; injected retry/degrade policy struct.
   - *Invariants*: Incremental decoder emits exact valid UTF-8 prefix and retains ≤3-byte incomplete suffix, flush deterministic; accumulator merges arguments in arrival order regardless of string/object form; retry decision deterministic (attempt bound, retryable-only, no retry after output); cancellation checked in polling loop and backoff.
   - *≥2 orthogonal scenarios*: (a) Chinese+emoji split byte-by-byte across chunks; (b) 503 then 200 retry vs 401 no-retry; (c) 400 unsupported tools degrades once then success; negative: split 4-byte emoji at boundary, malformed JSON line skipped, context overflow mapped.
   - *Pre-edit Q3 check*: protocol literal tables are adapter constants; retry/degrade numeric values come from `RetryPolicy`/`DegradeConfig` structs with defaults and test overrides.

### Concrete Examples (Axiom 92)

- **Positive**: User selects Chinese text (also in table cell) → inline review streams preview → `propose_doc_edits` normalized from snake_case/single object → risk medium → Accept applies with snapshot → Undo restores; source citations from prior `find_content` render as clickable `swdoc://page#block`.
- **Heterogeneous**: Long multi-tool Q&A near budget → tool outputs pruned, context telemetry shows saturating, `/compact` or overflow recovery produces summary checkpoint, session reload restores tool history and pending proposal card; provider returns 503 once then succeeds with Chinese/emoji split mid-byte and object tool args.
- **Boundary/Negative**: `content` alias + string numeric rowIndex repaired safely; deleting last block or stale target rejected with structured error and zero mutation; provider 401 body echoes `sk-xxx` → redacted; `autoApplyLowRisk` legacy true → migrated false once; payload containing stored key rejected by persistence; inline Discard leaves block byte-identical.

## 5. Dual Checklists (Gate 2 Authorization)

### 拟变范围清单 (Intended Changes + Causal Attribution)

| # | Path | Causal Role ([Root Source] → [State Transition] → [Consumer Sink]) |
| :--- | :--- | :--- |
| 1 | `src-tauri/src/ai_gateway/{mod,protocol,transport,credentials,persistence}.rs` (replaces `ai_gateway.rs`) | REQ-UPG-02/05/08 → protocol/retry/UTF-8/config migration/SQLite store → Tauri commands & frontend |
| 2 | `src-tauri/src/db_migrations.rs`, `src-tauri/src/lib.rs` | Additive SQLite v3 tables + command registration |
| 3 | `src/types/docsAi.ts` | Additive config/citation/telemetry/retry/usage types |
| 4 | `src/components/docs/ai/docsAiCatalog.ts`, `docsAiPolicies.ts` | L1 prompts/policies/aliases/errors/skills/hints |
| 5 | `src/utils/docsAiContextEngine.ts` (new) | L2 context budget/prune/compact/overflow/history sanitizer |
| 6 | `src/utils/docsAiArgsEngine.ts` (new) | L2 generic argument alias/coercion/repair |
| 7 | `src/utils/docsAiCitationEngine.ts` (new) | L2 citation extraction/validation |
| 8 | `src/utils/docRetrievalEngine.ts`, `docSearchEngine.ts`, `docEditEngine.ts` | L2 heading-aware chunks, risk aggregation/provenance |
| 9 | `src/utils/docsAiAgentEngine.ts` | L2 retry/context/overflow/usage/finishReason integration |
| 10 | `src/services/docsAiGateway.ts`, `docsAiStore.ts` | L3 IPC/events/runtime state/persistence hooks |
| 11 | `src/services/docsAiPersistence.ts`, `docsAiProposalStore.ts`, `docsAiToolExecutors.ts`, `docsAiEditProposal.ts`, `docsAiTools.ts` | L3 split tool services + durable proposals + envelope normalization; barrel preserves exports |
| 12 | `src/components/docs/ai/DocsAiPanel.tsx` + split components/hook | L4 rich chat, inline review, telemetry, `/compact`, error actions, inline citations |
| 13 | `src/components/settings/AiSettingsSection.tsx` | L4 custom instructions/templates/model hints/auto-apply opt-in copy |
| 14 | `src/components/DocsView.tsx` | Robust block navigation polling/highlight for citations |
| 15 | `scripts/test-docs-ai-harness.mjs` (new), `scripts/verify-docs-ai.mjs`, `package.json` | Unit + E2E verification registration; existing AI unit tests unchanged |

### 保持现状清单 (Preserved Commitments)
- All existing Docs editing/search/table/template/history/comment/backlink/export behaviors and existing tests (`test-docs-ai-engines.mjs`, `test-docs-ai-tools-and-capacity.mjs`, `verify:docs`, `verify:geometry`, etc.) remain green.
- Existing SQLite v2 data preserved; v3 adds tables only; existing settings keys preserved; new marker key additive.
- Existing public TS exports/types and Rust command names/signatures kept (additive optional fields only); existing E2E `data-testid`s preserved.
- API Key DPAPI-only, never in frontend/localStorage/SQLite/logs/errors/repo; no `sk-*` leak.
- Mindmap/Tasks/Launcher/Compare untouched.
- Existing default preview-confirm unless explicit opt-in; destructive/high-risk never auto-applied.

## 6. SQLite v3 Migration & Persistence Contract

```sql
CREATE TABLE IF NOT EXISTS docs_ai_proposals (
  id TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_docs_ai_proposals_status ON docs_ai_proposals(status, updated_at);
CREATE TABLE IF NOT EXISTS docs_ai_state (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (kind, id)
);
CREATE INDEX IF NOT EXISTS idx_docs_ai_state_kind ON docs_ai_state(kind, updated_at);
```

- `ai_store_load(kind)` whitelists `proposal`/`session_state`, returns rows bounded (max 200, payload ≤2 MB).
- `ai_store_put(kind, id, payloadJson, updatedAt)` validates kind/id/size and rejects payloads containing the stored API key (`SECRET_LEAK_BLOCKED`).
- `ai_store_delete(kind, id)`, `ai_store_clear(kind)`.
- TS `docsAiPersistence` mirrors to localStorage keys `selfwork_docs_ai_proposals_v1` / `selfwork_docs_ai_runtime_v1` for sync hydration/browser fallback, then write-throughs to Tauri when available.

## 7. UX, Security & Verification Plan

- **Geometry/text economy**: Panel remains overlay right (`w-[380px] max-w-[calc(100%-24px)]`, z-30); inline review card sits left of panel near block (z-25) with compact action buttons; telemetry bar compact; semantic tokens; Tailwind opacity static guard passes.
- **Security**: DOMPurify sanitizes rendered Markdown; raw HTML script/event attributes and `javascript:` links removed; `swdoc://` links only navigate locally; external links `noopener noreferrer`; API key never sent to frontend or localStorage; Rust error redaction + persistence leak guard.
- **Testing**:
  1. `cargo test --manifest-path src-tauri/Cargo.toml`: existing tests + local mock HTTP integration (UTF-8 split SSE, fragmented/object tool args, non-stream tools/progress, retry 503/429 then success, 400/401 no retry, context overflow, capability degradation, cancellation, config migration, SQLite v3 persistence/secret guard).
  2. `node scripts/test-docs-ai-harness.mjs` + existing `test-docs-ai-engines.mjs` / `test-docs-ai-tools-and-capacity.mjs`: context engine, args engine, citation engine, retrieval chunks, agent retry/overflow/cancel/partial-delta, risk aggregation, store/persistence fallback/config migration, error hint mapping.
  3. `pnpm check`, `pnpm build`, `node scripts/verify-docs-ai.mjs` (existing + new rich markdown/XSS/citation/inline review/compact/telemetry/error actions/persistence reload), `pnpm run verify:docs`.
  4. Independent OrthoAudit review of L2/L3 diff; fix findings and re-run.
  5. Real OpenCode Go smoke if network/key available (never log key); otherwise report honestly.
  6. NSIS build, install to `F:\App Location\SelfWork\玄枢.exe` and `%LOCALAPPDATA%\玄枢\selfwork-desktop.exe`, commit/push `origin/main`.
- **Rollback**: baseline `rollback-baseline-docs-ai-20261217`; SQLite v3 migration is additive; app remains data-compatible for rollback (old app ignores new tables).
