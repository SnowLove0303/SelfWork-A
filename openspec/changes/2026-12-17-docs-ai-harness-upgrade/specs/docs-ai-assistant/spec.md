## ADDED Requirements

### Requirement: Reliable Provider Transport and Protocol Self-Healing (REQ-UPG-02, ISSUE-01, ISSUE-02, ISSUE-03, ISSUE-13)
The local Rust gateway SHALL incrementally decode UTF-8 across arbitrary network chunks without replacement-character corruption, SHALL read streaming responses with cancellation-safe polling that never drops an in-flight chunk future, SHALL aggregate fragmented tool-call arguments whether delivered as strings or JSON values (including non-streaming and legacy `function_call` shapes), SHALL propagate `finish_reason` and optional usage, SHALL automatically retry retryable HTTP/network/timeout failures (408/429/5xx) with bounded exponential backoff before any output delta is emitted, SHALL classify context overflow as `context_overflow`, and SHALL degrade unsupported optional parameters (`tools`/`tool_choice`, `temperature`, `max_tokens`, `stream`) with bounded retries.

#### Scenario: Multibyte UTF-8 split across SSE chunks
- **WHEN** a provider streams Chinese or emoji content whose UTF-8 bytes are split across separate TCP/HTTP chunks
- **THEN** the decoded assistant content contains no `�` corruption and equals the original text

#### Scenario: Retry transient failure before output
- **WHEN** the provider responds 429, 503, 408, times out, or resets the connection before emitting any content
- **THEN** the gateway retries up to the bounded attempt limit with backoff, emits `retry` status events, and succeeds if a later attempt returns a valid response; non-retryable 400/401/403/404 fail immediately without retry

#### Scenario: Tool call arguments as object or fragmented string
- **WHEN** a streaming provider splits `function.arguments`, or a non-streaming provider returns arguments as a JSON object rather than a string
- **THEN** the gateway produces valid normalized JSON argument strings and emits tool progress events for both streaming and non-streaming paths

#### Scenario: Context overflow and capability degradation
- **WHEN** the provider returns a context-window overflow error or rejects an optional parameter such as `tools`, `temperature`, `max_tokens`, or `stream`
- **THEN** overflow is surfaced as `context_overflow` for agent recovery, and rejected optional parameters are removed/adapted once within bounds, emitting a capability-degraded event instead of failing immediately

#### Scenario: Immediate cancellation during streaming
- **WHEN** the user stops generation while a chunk read or retry backoff is pending
- **THEN** the cancellation flag interrupts the pending wait promptly, no further deltas are emitted, and partial UI content is preserved without any document write

### Requirement: Harness-Class Agent Runtime with Context Governance (REQ-UPG-05, ISSUE-04, ISSUE-05, ISSUE-16)
The Docs AI agent loop SHALL maintain Session/Turn/Step history with injected policies: token estimation and context telemetry, tool-result pruning that preserves assistant tool-call/tool-result pairing, deterministic summary compaction, automatic overflow recovery (compact once then retry), retry/backoff for retryable model errors, cancellation-aware sleeps, and resumable session runtime history containing tool trajectories and compact summaries. The system SHALL expose `/compact` and context saturation telemetry.

#### Scenario: Tool result pruning and context telemetry
- **WHEN** tool results exceed the configured result character budget or the total estimated context approaches the injected token budget
- **THEN** oversized/old tool results are replaced with compact truncated stubs while keeping role/toolCallId pairing intact, and a `context` telemetry event reports estimated tokens, budget, ratio and saturation

#### Scenario: Context overflow recovery
- **WHEN** the model call fails with `context_overflow` or a configured overflow message
- **THEN** the agent compacts older turns into a summary checkpoint preserving recent turns and valid tool pairs, emits `context_compacted`, retries the same step once, and if overflow persists returns a structured `context_overflow` error with recovery actions

#### Scenario: Retryable model error versus non-retryable error
- **WHEN** a model call fails with a retryable error code (`rate_limited`, `timeout`, `network_error`, `provider_error`) before emitting content
- **THEN** the agent retries with injected bounded backoff while honoring cancellation; non-retryable errors fail fast without retrying
- **WHEN** partial content was already streamed before the failure
- **THEN** the engine does not duplicate output by retrying the same step

#### Scenario: Cancellation and history consistency
- **WHEN** the user stops a run during streaming, tool execution, or retry backoff
- **THEN** no stale callbacks update UI state, prior completed turns are preserved, and any persisted history has balanced assistant tool calls and tool results (synthetic cancelled results for dangling calls)

#### Scenario: Session resume after reload
- **WHEN** the panel/session is reopened after reload or restart
- **THEN** persisted session runtime history (tool messages, reasoning, compaction summary, usage) is restored and sanitized for model continuation, falling back to rebuilding from visible messages for legacy sessions

### Requirement: Richer Document/Content Retrieval with Citations (REQ-UPG-06, REQ-UPG-07, ISSUE-07, ISSUE-11)
The Docs AI tools SHALL provide heading-aware local retrieval chunks and ranking with structured source metadata (pageId, pageTitle, blockId, headingPath, snippet, reason), small-document automatic context inclusion with transparency, and `read_document`/`read_blocks`/`find_content` results carrying citation-ready anchors. Model answers SHALL use the citation protocol (`swdoc://<pageId>#<blockId>` links) only for real tool-returned blocks; the UI SHALL extract, validate, render and make citations clickable to navigate to the document/block. No source SHALL be fabricated.

#### Scenario: Small document Q&A without extra tool call
- **WHEN** the active document text fits within the configured small-document threshold
- **THEN** the runtime context automatically includes its block-identified full text (or bounded full context) and the system context indicates auto-inclusion, while large documents use outline/preview plus explicit tools

#### Scenario: Cross-document retrieval with provenance
- **WHEN** the user asks a question matching content across multiple documents
- **THEN** `search_documents` returns ranked candidates with reason codes, snippets, and source/citation anchors; the assistant answer includes clickable `swdoc://` citations for the consulted blocks

#### Scenario: Citation rendering and validation
- **WHEN** an assistant message contains `[title](swdoc://pageId#blockId)` links and/or malformed or unknown references
- **THEN** valid citations render as clickable source items that navigate to the page/block, unknown/malformed citations do not crash or execute unsafe URLs, and the system prompt forbids inventing sources

### Requirement: Tool Argument Normalization, Granular Repair and Tiered Governance (REQ-UPG-06, REQ-UPG-08, ISSUE-06, ISSUE-15)
The tool execution boundary SHALL normalize common model argument variations using L1-declared alias/coercion tables (snake_case/camelCase aliases, numeric/boolean string coercion, single operation object to array, string JSON operations, `content` alias for markdown, string block items) and SHALL return corrigible field/operation-indexed error summaries with guidance rather than a generic failure. Tool catalog metadata SHALL declare read/write tiers, risk and confirmation behavior; safe argument normalization MUST NOT permit scope violations, destructive actions or auto-apply of medium/high-risk changes.

#### Scenario: Malformed but repairable arguments succeed
- **WHEN** the model sends snake_case keys, numeric strings for row/column/index fields, a single operation object instead of an array, or `content` instead of `markdown` for `insert_blocks`
- **THEN** the tool boundary normalizes them, executes the intended read/proposal, and reports no side effects; existing single-operation/content-alias tests remain green

#### Scenario: Unrepairable operation returns actionable error
- **WHEN** an operation has an invalid field, unknown block, or ambiguous text after normalization
- **THEN** the tool result is a structured error including error code, readable label, message, operation index/field when available, and hint; zero document mutation occurs and the model can correct its next call

#### Scenario: Risk and destructive confirmation invariant
- **WHEN** a batch proposal contains any high-risk operation (e.g. deleting non-empty blocks, table row/column delete) or a destructive edit
- **THEN** the aggregated proposal risk is high, auto-apply is never used, explicit user confirmation is required, and rejection/cancel results in zero writes

### Requirement: Inline Selection Review, `/ai`, Rich Rendering, and Conversation Controls (REQ-UPG-03, REQ-UPG-04, ISSUE-09, ISSUE-10)
Assistant messages SHALL render sanitized Markdown (headings, lists, tables, blockquotes, fenced code with highlighting, links) and KaTeX math, with XSS prevention; tool steps and reasoning SHALL be grouped/collapsible; each message SHALL support copy and retry/regenerate; errors SHALL map to readable titles/hints/actions; context telemetry and `/compact` SHALL be visible. Selection actions SHALL show an inline review card near the selected block with streaming preview and Accept/Discard/Try Again/Undo; `/ai` SHALL generate structured blocks; `/compact` SHALL compact history without a model call.

#### Scenario: Safe rich Markdown rendering
- **WHEN** an assistant message contains tables, code fences, lists, bold text, math and a malicious `<script>`/`onerror` payload
- **THEN** safe Markdown/table/code/math renders, dangerous script/event handlers and `javascript:` links are removed, and external links open safely

#### Scenario: Inline selection preview and review lifecycle
- **WHEN** the user triggers a selection quick action
- **THEN** an inline review card appears anchored near the selected block showing streaming preview/status; before Accept the original block is unchanged; Accept applies the proposal (then offers Undo), Discard rejects with zero change, and Try Again re-runs the action

#### Scenario: Per-message copy/retry and error actions
- **WHEN** an assistant response completes, is stopped, or errors
- **THEN** copy copies the message content, retry/regenerate re-runs from the corresponding user turn without stale-run interference, and error cards show mapped title/message plus retry, open-settings, or compact action where applicable

#### Scenario: `/compact` and telemetry bar
- **WHEN** the user types `/compact` or clicks the context compact button (or context nears saturation)
- **THEN** history is compacted into a summary checkpoint preserving recent turns/tool pairs, a visible compact notice appears, telemetry updates, and no model request is made by `/compact`

### Requirement: Durable Proposals, Decisions, Config Migration and Security (REQ-UPG-08, REQ-UPG-09, ISSUE-08, ISSUE-12, ISSUE-17)
Proposals, decisions, undo state and resumable session runtime state SHALL persist through additive SQLite v3 tables (with localStorage fallback/mirror) so restarting preserves pending/applied/rejected/undone status and undo capability. A one-time config migration SHALL reset legacy stored `autoApplyLowRisk: true` to `false`; explicit user opt-in in Settings SHALL persist. Settings SHALL support custom instructions/skill templates and model hints; preflight checks MUST block/guide missing key or missing model before sending; error cards SHALL provide actionable recovery hints; API keys MUST remain DPAPI-only and never appear in storage/errors/logs/repo/exports.

#### Scenario: Proposals survive reload and remain actionable
- **WHEN** a proposal is created and the panel/app is reloaded or restarted
- **THEN** the proposal is loaded from persistence, displays its status/diff, and can be applied (if still valid) or rejected/undone as allowed by its state machine; stale targets still return `STALE_TARGET` with zero writes

#### Scenario: Legacy auto-apply config migrates once
- **WHEN** existing stored config has `autoApplyLowRisk: true` and the v2 migration marker is absent
- **THEN** loading config returns `autoApplyLowRisk: false` and writes the marker; a subsequent explicit save with `autoApplyLowRisk: true` persists true and is preserved on later loads

#### Scenario: Preflight configuration guidance
- **WHEN** the user attempts to send or auto-run an action with no API key or with an empty model ID
- **THEN** the UI does not silently no-op or only fail upstream: it shows a specific notice/error with a direct Settings action (`ai-no-key-notice` / `ai-no-model-notice` / error card settings action)

#### Scenario: Key secrecy and persistence leak guard
- **WHEN** proposals/sessions are saved or provider errors are surfaced
- **THEN** the stored API key never appears in frontend state, localStorage, SQLite payloads (persistence rejects payloads containing the stored key), logs, error messages, exports or repository; provider error text is redacted

### Requirement: Modular Architecture and Verification Coverage (REQ-UPG-10, REQ-UPG-11, ISSUE-14)
Core areas exceeding or approaching the 50 KB monolith threshold SHALL be split into cohesive single-responsibility modules in their correct L0–L4 layers without business literals in L2, silent catches, or cross-module duplicated algorithms. Verification SHALL include Rust local mock HTTP tests, Node unit suites for all new pure engines/tool normalization/persistence fallback, existing regression tests, CDP E2E for new UI capabilities, an independent OrthoAudit review, then NSIS packaging/install/push.

#### Scenario: No >50 KB monolith stacking
- **WHEN** the change is complete
- **THEN** `src-tauri/src/ai_gateway` is split into cohesive modules, `DocsAiPanel.tsx` is split into container/hooks/subcomponents, and `docsAiTools.ts` is split with a compatibility barrel; each new/modified file avoids stacking unrelated responsibilities

#### Scenario: Full verification gate passes
- **WHEN** verification runs
- **THEN** `cargo test --manifest-path src-tauri/Cargo.toml`, `node scripts/test-docs-ai-harness.mjs`, existing AI unit scripts, `pnpm check`, `pnpm build`, `node scripts/verify-docs-ai.mjs`, `pnpm run verify:docs` and independent OrthoAudit all pass; NSIS installer is built and installed to both exe paths; changes are committed and pushed to `origin/main` without binaries or secrets
