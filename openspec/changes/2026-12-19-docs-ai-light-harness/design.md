# Design

## Three-way split

| Layer | Content |
|---|---|
| Engine primitives | Pure completion validation, corrective-turn orchestration, tool-choice propagation |
| Pluggable schema | Completion intent enum, error code, trace-summary fields in `src/types/docsAi.ts` |
| Fixtures | Unit tests for zero-tool production, corrective success, Q&A success, and degraded capability |

## Class A–D

- Class D: missing completion primitive in the generic agent loop. Admitted to L2 only as injected policy, with no document names, domains, or prompt phrases.
- Class B policies (intent semantics) stay at the L4 call site / L1 policy boundary. The engine receives `requireToolEvidence` generically.
- Class C protocol translation stays in gateway and Rust payload construction.

## Universality proof

1. **Context stripping**: Remove the examination-guide sample; the rule still says every tool-dependent task must produce tool evidence.
2. **Non-externalizable**: Completion ownership must be in the loop because only it observes model responses, tool outcomes, proposals, and cancellation in one state machine.
3. **Invariant**: A turn cannot be both `completed` and missing its declared required evidence.
4. **Orthogonal scenarios**: (a) document editing with a proposal; (b) database query with successful read evidence; (c) ordinary Q&A without tools, which remains valid by explicit intent.

## Examples

- Production intent + promise-only text: first response triggers one `required` corrective turn; if still no tool call, final status is `error/COMPLETION_CONTRACT_VIOLATION`.
- Production intent + proposal tool: `stopAgent` already ends as awaiting confirmation; completion is satisfied by evidence and proposal ID.
- Q&A intent + text: no corrective turn and `completed`.
