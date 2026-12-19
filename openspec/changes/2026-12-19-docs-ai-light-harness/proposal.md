# Change: Docs AI Light Harness Phase A

- **Status**: Gate 2 approved by user instruction `执行`; detailed design: `docs/AI助手轻量Harness重构详细设计.md`.
- **Gate 1 record**: `openspec/changes/2026-12-19-docs-ai-light-harness/rtm-gate1.md`.
- **Baseline**: `1ad9062`.
- **Scope**: Phase A only: completion contract, tool-choice passthrough, visible capability degradation, minimal persisted turn summary. Phase B-G (intent routing/composite tools/PolicyGate/unified budgets/Trace store) remains a separate authorized change.

## Why

The screenshot failure path is deterministic in code: zero tool calls are treated as completion without checking whether the user's task produced any verifiable artifact. The model can promise work and the UI reports success. Tool-choice and provider capability degradation are likewise not represented in the application contract.

## What Changes

- Engine adds an injected completion requirement. Production intents require successful tool evidence; pure Q&A remains text-complete.
- A zero-tool production response gets one corrective model turn with `required` tools; repeated failure returns `COMPLETION_CONTRACT_VIOLATION` instead of `completed`.
- `toolChoice` is represented in TypeScript and Rust request contracts and emitted in the provider payload. Absent values preserve legacy `auto` behavior.
- Capability degradation is retained in the assistant message and marks tool-dependent completion as failed.
- The assistant message persists a compact turn summary: intent, tool choice, model, calls, proposal IDs, degraded feature, error code, and final status.

## Deliberately Deferred

- IntentRouter and high-level composite tools.
- Unified PolicyGate and proposal status migration.
- Full Trace store and diagnostic UI.
- Capability probe requests.
