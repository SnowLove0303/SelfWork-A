# Real-model smoke record (Phase A verification)

> Date: 2026-12-19 · Endpoint: `https://opencode.ai/zen/go/v1/chat/completions`
> Auth: stored local credential (DPAPI, never printed) · Session header: `x-opencode-session: selfwork-smoke-20261219`
> Note: the key supplied in chat was rejected by the gateway (`401 Invalid credential`); the locally stored credential (51 chars) works. The chat-supplied key was NOT written anywhere.

## Findings

1. **Available models** (`GET /models`): `deepseek-v4.1-flash`, `muse-ember-1.1`, `jev-1.16`.
   - `deepseek-v4-flash` (without `.1`) → `400 Model ... isn't included in OpenCode Go`.
2. **`tool_choice` support**: both tested models accept only `"auto"`.
   `required` / `none` / named → `400 only "auto" is supported for tool_choice`.
   - Implication for Phase A: the corrective turn's `tool_choice=required` is rejected by OpenCode Go,
     then the Rust gateway degrades `tool_choice` (drops the field, keeps tools) and retries — behavior verified by code path in `transport.rs` + `degrade_capability`. The corrective prompt message still reaches the model, and evidence is judged by the engine regardless.
3. **Token budget matters**: with `max_tokens=1024`, `muse-ember-1.1` returns `finish=length` with zero tool calls (reasoning consumes the budget). The configured `32768` avoids this.

## Scenario replay (blank doc → "帮我做一篇软考中项的详细指南")

| Model | tool_choice | Result |
|---|---|---|
| muse-ember-1.1 | auto | `finish=tool_calls`, 1× `propose_doc_edits`, args 6103 bytes (full guide markdown) — PASS |
| muse-ember-1.1 | auto + corrective prompt | `finish=tool_calls`, 1× `propose_doc_edits`, args 3217 bytes — PASS |
| deepseek-v4.1-flash | auto | `finish=tool_calls`, 1× `propose_doc_edits`, args 4808 bytes — PASS |
| deepseek-v4.1-flash | auto + corrective prompt | `finish=tool_calls`, 1× `propose_doc_edits`, args 4782 bytes — PASS |

Both models genuinely call the proposal tool under `auto` when the system prompt + runtime context require it.
The Phase A completion contract (Proposal evidence) is therefore satisfiable on the real chain; promise-only replies would still fail closed.

## Caveats

- Replay used a representative tools subset (`propose_doc_edits` only) and a condensed system prompt, not the full in-app panel. Full in-app click-through remains the final manual acceptance.
- Corrective `required` degradation relies on the gateway retry path; verify in-app once (watch for a `tool_choice` degradation notice, which must NOT be treated as tools-degraded).
