# Design: Docs AI Automation (`docs-ai-automation`)

## 1. Product Mapping — Notion AI → SelfWork Docs

| Notion AI Capability | Decision | SelfWork Docs Implementation | Entry / Context / Output | Priority |
| :--- | :--- | :--- | :--- | :--- |
| Inline AI Editing (选区写作/改语气/翻译/纠错) | 采纳（首期核心） | 选区浮动工具条 `Sparkles` 按钮 + `DocEditorContextMenu` AI 快捷动作 → 侧边 AI 面板锁定 `blockId + selectedText + occurrence` → 模型调用 `find_content`/`propose_doc_edits(replace_text/format_text/insert_blocks)` → 预览确认 → 可撤销 | 入口：划选浮动条/右键/面板快捷 chips；输出：结构化提案卡 + 流式对话；确认前原块零变更 | P1 |
| `/ai` Block Generation | 采纳（首期核心） | 斜杠菜单首项 `AI 生成` + 段落输入 `/ai <指令>` 回车；L1 提示词要求输出 Markdown；L2 `parseMarkdownToDocBlocks` 转为 h1/h2/h3/p/bullet/numbered/todo/quote/code/table/divider/math 块；提案 `insert_blocks` 替换空触发块 | 入口：斜杠菜单 `/ai`、`/ai ... Enter`；输出：结构化块提案，确认后插入并持久化 | P1 |
| Docs Side AI / Agent | 采纳（首期核心） | `DocsAiPanel` 常驻可切换右侧浮层面板 + `Alt+A`；多轮对话、流式、停止/重试、执行步骤时间线、候选卡、提案卡、追问、会话历史；感知当前文档/选区/选中候选 | 入口：顶部 AI 按钮/快捷键/行内/斜杠；只发送必要上下文，工具按需读取文档 | P1 |
| Universal Search / Find Documents | 采纳（首期核心） | L2 `docSearchEngine` 按标题/大纲/正文/标签/时间打分，返回 `reasonCodes`、摘要片段、多候选歧义标记；L3 `search_documents` 工具 + UI 文档候选卡；无匹配提示并仅在确认后 `propose_create_document` | 入口：对话自然语言（“把《X》文档…”）；输出：候选卡（标题/分区/片段/时间/理由）可点选，确认后导航聚焦 | P1 |
| Content Anchor / Find & Edit Content | 采纳（首期核心） | L2 `docContentLocator` 支持选区/块、标题路径（多级）、引用片段、列表第 N 条、表格行列/列名/单元格；多命中 `ambiguous=true` 候选卡；编辑引擎二次校验 `TEXT_AMBIGUOUS` | 输出：结构化候选（blockId/headingPath/range/row/col/preview）；点选后写入运行时上下文供模型继续 | P1 |
| Controlled Editing Tools | 采纳（首期核心） | 工具：`search_documents` / `read_document` / `find_content` / `read_blocks` / `propose_doc_edits` / `propose_create_document`。操作：`replace_text` `insert_text` `format_text` `insert_blocks` `delete_blocks` `move_block` `change_block_type` `set_todo_checked` `update_table_cells` `add_table_row` `delete_table_row` `add_table_col` `delete_table_col` `insert_page_link` `insert_template` `add_comment` | 统一预览卡（风险徽标、目标文档、diff/摘要），默认确认后应用，可撤销，写快照与本地审计 | P1 |
| Document Table AI Autofill | 采纳（首期精简版：块表格） | 通过 `find_content(kind:"table_cell")` / `read_blocks` + `propose_doc_edits(update_table_cells/add_table_row...)` 批量预览确认；不新增独立表格 AI 工具栏 | 入口：对话指令或选中表格；输出：单元格前后对比预览，勾选/确认后写回，可撤销 | P1（块表格）/ P2（多维表） |
| AI Summary Block (可刷新摘要块) | 简化/暂缓 | 首期不新增 BlockType；`summarize` 快捷动作生成静态摘要提案（可插入/替换），保留未来 `summary` 块扩展位 | 入口：选区/文档快捷动作；输出：普通块提案 | P2 |
| Database (多维表) AI Autofill | 暂缓 | `TableDatabaseView` 不改动；L1/L2 工具与提案架构可直接扩展 collection row 操作 | — | P2 |
| Action Item Extraction | 采纳（首期：提取为待办块） | 快捷动作 “提取行动项” → 模型生成 `- [ ] ...` Markdown → `insert_blocks` 待办块；不直接写 Tasks 模块 | 入口：文档/选区快捷动作；输出：待办块提案 | P1（文档内）/ P2（Tasks 联动） |
| Custom AI Instructions / Actions | 暂缓 | `docsAiCatalog.ts` 已为 L1 可配置目录，后续可加载用户自定义动作模板并随备份导入导出 | — | P2 |
| Research Mode / Cross-doc Summary | 暂缓 | 现有 `search_documents` + `read_document` + 多步 Agent 工具调用可作为基础，但跨文档引用汇总留 P3 | — | P3 |
| Custom Agents / Triggers / Meetings / Connectors | 不做（留扩展位） | 不纳入本轮；不修改 Mindmap/Tasks/Launcher/Compare | — | P3 |

## 2. Architecture (L0–L4) and Request Flow

```mermaid
flowchart LR
  subgraph L4["L4 UI (React)"]
    P[DocsAiPanel + ProposalCard + CandidateCards]
    DV[DocsView AI toggle / Alt+A]
    BE[BlockEditor aiBridgeRef + snapshots/undo]
    BI[BlockItem FloatingToolbar / SlashMenu / ContextMenu]
    AS[AiSettingsSection]
  end
  subgraph L3["L3 Services / Adapters"]
    GW[docsAiGateway.ts]
    TOOLS[docsAiTools.ts + proposal registry]
    STORE[docsAiStore.ts localStorage sessions/audit]
    RG[ai_gateway.rs Tauri commands]
  end
  subgraph L2["L2 Pure Engines (no DOM/IO/business literals)"]
    AG[docsAiAgentEngine.ts tool loop]
    ED[docEditEngine.ts atomic ops/risk/diff/signature]
    IL[docInlineHtmlEngine.ts range edit/format]
    MD[docMarkdownBlockEngine.ts markdown→blocks]
    SR[docSearchEngine.ts ranking]
    CL[docContentLocator.ts anchors]
  end
  subgraph L1["L1 Declarative Policy"]
    CAT[docsAiCatalog.ts presets/prompts/tools/labels/quick actions]
  end
  subgraph L0["L0 Protocol/Platform"]
    DB[(SQLite app_settings)]
    CRED[(DPAPI credential file)]
    LLM[OpenCode Go / OpenAI-compatible /models + /chat/completions]
  end
  P --> AG
  AG --> GW
  AG --> TOOLS
  GW --> RG
  RG --> CRED
  RG --> DB
  RG --> LLM
  TOOLS --> ED & IL & MD & SR & CL
  TOOLS --> STORE
  CAT -. injected .-> AG & P & TOOLS & AS
  P --> BE
  BI --> DV
  DV --> P
```

### 2.1 Streaming + Tool Calling Sequence

```mermaid
sequenceDiagram
  participant U as User (DocsAiPanel)
  participant C as Panel Controller
  participant AG as L2 Agent Loop
  participant GW as L3 Gateway (Tauri invoke/Channel)
  participant RG as Rust ai_gateway.rs
  participant T as L3 Tool Executor (docsDb/proposals)
  participant E as BlockEditor aiBridge
  U->>C: send message / quick action
  C->>AG: runDocsAiAgent(messages, tools, callModel, executeTool)
  loop up to maxSteps
    AG->>GW: streamChat(messages, tool schemas)
    GW->>RG: invoke ai_chat_stream(requestId, payload, Channel)
    RG->>RG: SSE parse / tool_calls delta accumulate
    RG-->>GW: Channel events delta / done / error
    GW-->>C: UI streaming updates
    alt model returns tool_calls
      AG->>T: executeTool(name, args)
      T->>T: L2 search/locate/edit proposal (no writes)
      T-->>AG: JSON result + choices + proposalId?
      AG->>C: tool step events (candidate cards, proposal card)
      alt write proposal created
        AG-->>C: stop loop (await user confirmation)
      end
    else final text
      AG-->>C: done
    end
  end
  U->>C: click 应用修改
  C->>T: applyProposal(id, host)
  T->>T: verify signature / snapshot / saveDocBlocks / comments
  T-->>E: applyAiBlocks (active page) or docsDb (background)
  U->>C: click 撤回
  C->>T: undoAppliedProposal(id, host)
```

### 2.2 State Machines

**Proposal lifecycle**: `pending → applied → undone`; `pending → rejected`; `pending → stale` (signature mismatch on apply); `pending → applying → applied` guarded against double-click; `applied → stale` (undo blocked if document changed after apply). Illegal transitions (e.g., apply rejected, undo not-applied, apply stale) are rejected with structured error codes.

**Agent run lifecycle**: `idle → streaming(model) → executing_tool → streaming … → completed | awaiting_confirmation | cancelled | error`; max tool steps (`AI_AGENT_POLICY.maxSteps = 8` in L1) forces `max_steps` termination; proposal creation transitions to `awaiting_confirmation` and stops calling the model.

**Panel session lifecycle**: `new/open → active(dirty) → persisted(localStorage, capped 30) | cleared/deleted`; streaming state blocks concurrent send in same session; stop triggers gateway cancel + local flag.

## 3. Three-Way Ledger (Engine / Schema / Fixture)

| Layer | Artifact | Responsibility | Must NOT contain |
| :--- | :--- | :--- | :--- |
| **Schema (L1)** | `src/components/docs/ai/docsAiCatalog.ts` | Provider presets (`opencode_go` base URL), system/quick-action prompt templates, tool JSON schemas & descriptions, match-reason code labels, risk labels, tool labels, keyboard shortcut metadata, policies (`limit`, `ambiguousGapRatio`, `minScore`, `maxSteps`, `maxDocumentChars`, `maxPagesForBodySearch`) | Runtime React/DOM logic; mutation side effects |
| **Engine (L2)** | `src/utils/docInlineHtmlEngine.ts`, `docMarkdownBlockEngine.ts`, `docSearchEngine.ts`, `docContentLocator.ts`, `docEditEngine.ts`, `docsAiAgentEngine.ts` | Deterministic pure algorithms: HTML range edit/format, markdown→DocBlock with escaping, scoring/ranking, anchor locating, atomic operations/validation/risk/diff/signature, generic tool-call loop, auto-apply policy | Business section names, hardcoded template IDs, DB/localStorage imports, UI prose labels, silent `catch {}`, DOM/window APIs |
| **Fixture / Adapter (L3/L4 + tests)** | `docsAiGateway.ts`, `docsAiTools.ts`, `docsAiStore.ts`, Rust `ai_gateway.rs`, UI components, `scripts/test-docs-ai-engines.mjs` | IO, Tauri IPC, DPAPI/SQLite, docsDb load/save, snapshot/comment side effects, localStorage persistence, UI rendering, test data/scripted model fixtures | Business policy duplicated from L1; API key persistence in frontend; heuristic logic that belongs in L2 |

## 4. Class A–D Classification & Axiom 85 Four-Dimensional Universality Proof

| Change | Class | Allowed Layer | Proof / Rationale |
| :--- | :--- | :--- | :--- |
| Provider presets / default base URL / quick action prompt templates / tool descriptions / labels | **A/B** (instance/policy data) | **L1 only** (`docsAiCatalog.ts`); Rust gateway fallback default URL is L3 adapter default protocol value | Config-driven; swapping provider or language edits only L1 data. L2 has zero provider URLs/prompt text. |
| Tool JSON schemas & policies (limits, risk thresholds, auto-apply rule) | **B** (variable policy) | **L1** (catalog) injected into L2; L2 uses passed-in numeric options | L2 tests inject custom limits to prove zero hardcoded instance policy. |
| Docs page/block/comments/storage/markdown quirks (HTML string content, sortOrder, snapshot labels) | **C** (boundary dirty input) | **L3** (`docsAiTools.ts`, gateway, docsDb/docComments services) | Normalized at L3 boundary; L2 sees plain structural `DocBlock`/page types only (no DB imports). |
| DPAPI key encryption, SSE stream accumulator, atomic block edit operations, HTML range mapping, markdown block parser, document ranking, content locator, agent loop | **D** (universal primitive) | **L2** (`src/utils/`, Rust helper primitives) | 4D proof below; reusable for any document library/model/tool set. |

### Axiom 85 Four-Dimensional Universality Proof (per L2 module)

1. **`docInlineHtmlEngine.ts`**
   - *Condition stripping*: Works on any HTML-fragment string with inline tags/entities and any plain-text query/replacement; no knowledge of docs schema, fields, or examples.
   - *Non-externalizable*: Pure string↔offset mapping and range replacement cannot be expressed as static L1 table.
   - *Invariants*: `htmlToPlainText` is deterministic; replacement over `[start,end)` never drops text outside range; entity units preserved; output escaped for injected text; matches indices return in plain-text coordinates.
   - *≥2 orthogonal scenarios*: (a) Chinese selection replace inside `<strong>`; (b) English/emoji replace across `<em>`/`<code>` boundaries with entities `&amp;`; plus negative: out-of-range or ambiguous occurrence rejected.
2. **`docMarkdownBlockEngine.ts`**
   - *Condition stripping*: Any GFM-like markdown subset; block types come from explicit protocol mapping passed/exported as structural mapping, not document-specific names.
   - *Non-externalizable*: Multi-line state machine (fences, tables, list markers, escaping) needs code.
   - *Invariants*: Deterministic block stream; model HTML escaped before inline formatting; table rows normalized to rectangle; at least one block when non-empty input; invalid input returns empty list (caller decides).
   - *≥2 orthogonal scenarios*: (a) headings+todo+ordered list Chinese technical note; (b) fenced code + GFM table + quote + math; negative: injection `<script>` escaped, unterminated fence still flushed as code block.
3. **`docSearchEngine.ts`**
   - *Condition stripping*: Operates on structural `{pages, blocks, partitions}`; no fixed titles/domains; thresholds injected via policy.
   - *Non-externalizable*: Tokenization, multi-field weighted scoring and ambiguity margin calculation are algorithmic.
   - *Invariants*: Excludes `isDeleted`; deterministic ordering (score desc, updatedAt desc, id asc); empty query returns recent/current-prioritized candidates without claiming exact match; ambiguous flag iff ≥2 candidates within gap ratio; `notFound` iff no candidate ≥ minScore.
   - *≥2 orthogonal scenarios*: (a) Chinese title+body query with duplicate titles in two partitions → ambiguous; (b) English tag/heading query unique → high confidence. Negative: trash page with exact title excluded; empty library → notFound.
4. **`docContentLocator.ts`**
   - *Condition stripping*: Consumer of generic `DocBlock[]` + locator descriptor; no example headings/table columns hardcoded.
   - *Non-externalizable*: Hierarchical heading stack building, section scoping, ordinal list selection, table header→column resolution, multi-occurrence counting.
   - *Invariants*: Every match references an existing block in input; ambiguous iff >1 match (unless narrow locator yields single); non-matching locator returns `notFound`; table row/col bounds validated.
   - *≥2 orthogonal scenarios*: (a) heading path + 2nd ordered list item; (b) table cell by header name + quote in section; negative: quote twice returns 2 matches ambiguous, out-of-range row returns no match/error.
5. **`docEditEngine.ts`**
   - *Condition stripping*: Operates purely on structural block arrays and generic operation descriptors; template/comment/page lookups injected/expanded by L3; risk rules based on operation semantics, not titles.
   - *Non-externalizable*: Transactional multi-operation validation, immutable snapshot diff and stable signature hashing require code.
   - *Invariants*: On any failure, `nextBlocks` is not returned and input array untouched (deep clone); unknown blockId/wrong pageId/ambiguous text/last-block deletion rejected with codes; sortOrder normalized contiguously; page/bock `updatedAt` updated from injected clock; ids from injected factory; signature changes iff structural content changes.
   - *≥2 orthogonal scenarios*: (a) replace text + insert todo markdown + toggle todo; (b) table cell update + add/delete column + move block; negative: delete all blocks rejected, stale signature detected on apply, duplicate quote without occurrence rejected.
6. **`docsAiAgentEngine.ts`**
   - *Condition stripping*: Accepts arbitrary `AiToolSchema[]` and injected `callModel`/`executeTool`; zero provider/Docs/domain names; maxSteps/stop-on-proposal config injected.
   - *Non-externalizable*: Multi-turn tool-call loop, error feedback to model, cancellation and stop conditions are control flow.
   - *Invariants*: Every assistant `toolCalls` message appended before corresponding `tool` messages in call order; every tool call produces exactly one tool result (success or structured error); stops at maxSteps; proposal stop leaves conversation consistent; cancel aborts without tool execution after cancel; parsed arguments failure becomes structured tool error not crash.
   - *≥2 orthogonal scenarios*: (a) search→clarify→select→propose edit→stop; (b) read→find→create doc proposal; negative: malformed tool JSON returns error and model retries, thrown executor error caught into tool error, maxSteps enforced.
7. Rust `ai_gateway.rs` SSE accumulator & error classifier (L2-equivalent pure helpers in L3 file)
   - *Condition stripping*: OpenAI-compatible SSE chunks and HTTP status codes; no user data hardcoded.
   - *Invariants*: Content deltas concatenated in order; fragmented `tool_calls` deltas merged by index (id/name/arguments); `[DONE]` finalizes; secret redaction replaces any occurrence of key in returned error; status codes map deterministically.
   - *≥2 orthogonal scenarios*: (a) text-only UTF-8 stream split mid-multibyte/line; (b) fragmented tool call with reasoning_content; negative: malformed JSON line skipped safely without panic, key echoed in error body redacted.

### Concrete Examples (Axiom 92)

- **Positive (doc search + edit)**: Input “把《项目复盘》里的风险第二条改成‘提前准备备选供应商’” → `search_documents(titleHint='项目复盘')` returns 1 high-confidence candidate (title match + body snippet) → `find_content(pageId, headingPath=['风险与对策'], listItemIndex=2)` returns block `b12` → `propose_doc_edits(pageId, [{op:'replace_text', blockId:'b12', search:'原文本', replacement:'提前准备备选供应商'}])` → UI diff card → confirm → snapshot+save → undo restores.
- **Heterogeneous (inline selection in table cell / `/ai` blocks)**: Selected text inside `<strong>` and table header “负责人”; quick action “精简” resolves occurrence within block preserving outer `<strong>`; `/ai 输出对比表` parses GFM table into `table` block with `rows` rectangular and `hasHeaderRow=true`; both go through same proposal/confirm/undo pipeline.
- **Boundary/negative**: Query “复盘” matches two docs named “项目复盘” and “项目复盘（备用）” → candidates card with reason codes; no edit until click. Quote appears twice → `TEXT_AMBIGUOUS`; model must ask user or UI candidate click supplies `occurrence`. Model proposes `delete_blocks` for every block → `LAST_BLOCK_PROTECTED`. Key `sk-xxx` echoed in provider 401 body → redacted `***` and UI shows `auth_failed`. Document edited between preview and confirm → `STALE_TARGET` zero write.

## 5. Agent Proxy Confirmation Channel (Axiom 89)

Human-in-the-loop write confirmation has an equivalent auditable agent-proxy channel:
- **Human path**: Proposal card → click “应用修改/新建并打开” → `applyProposal` → audit log entry.
- **Agent proxy path**: Model/tool result returns `proposalId` + structured `apply` command identifier; an authorized agent/host can invoke the same `applyProposal(proposalId, host)` service entry through a defined contract (`payload: {proposalId, actor:'agent-proxy', confirmationToken}` recorded in audit entry `actor`), with identical signature check, snapshot, scope validation and undo capability. Interactive UI default requires explicit click; no silent write. Automated low-risk mode is an explicit config (`autoApplyLowRisk`, default `false`) that records `actor:'auto-policy'` and still creates reversible snapshots.

## 6. Dual Checklists (Gate 2 Authorization)

### 拟变清单 (Intended Changes + Causal Attribution)
| # | Path | Causal Role ([Root Source] → [State Transition] → [Consumer Sink]) |
| :--- | :--- | :--- |
| 1 | `src-tauri/Cargo.toml` | REQ-DOCS-AI-01 → gateway HTTP/DPAPI deps (`reqwest`, windows-sys Cryptography) → Rust build |
| 2 | `src-tauri/src/ai_gateway.rs` (new) | Provider config/key/stream/test/cancel commands → `docsAiGateway` IPC |
| 3 | `src-tauri/src/lib.rs` | Register module + invoke handlers |
| 4 | `src/types/docsAi.ts` (new) | Shared AI contracts |
| 5 | `src/components/docs/ai/docsAiCatalog.ts` (new) | L1 provider/actions/tools/policies/labels |
| 6–11 | `src/utils/docInlineHtmlEngine.ts`, `docMarkdownBlockEngine.ts`, `docSearchEngine.ts`, `docContentLocator.ts`, `docEditEngine.ts`, `docsAiAgentEngine.ts` (new) | L2 deterministic engines |
| 12 | `src/services/docsAiGateway.ts` (new) | Tauri invoke/Channel + test hook fallback |
| 13 | `src/services/docsAiTools.ts` (new) | Tool execution + proposal registry + apply/reject/undo/create |
| 14 | `src/services/docsAiStore.ts` (new) | Sessions + audit localStorage persistence |
| 15 | `src/services/docComments.ts` | Add `removeComment` for comment-op undo |
| 16 | `src/components/docs/ai/DocsAiPanel.tsx` (new) | L4 panel UI/controller integration |
| 17 | `src/components/settings/AiSettingsSection.tsx` (new) | L4 provider config/key/test/models/audit UI |
| 18 | `src/components/settings/settingsCatalog.ts`, `SettingsModal.tsx` | Add `ai` section + icon |
| 19 | `src/components/DocsView.tsx` | Panel toggle/Alt+A/bridge wiring/host |
| 20 | `src/components/docs/editor/BlockEditor.tsx` | `aiBridgeRef`, `onRequestAiAction`, selection capture, snapshots apply/restore |
| 21 | `src/components/docs/editor/BlockItem.tsx` | Selection capture, Floating toolbar AI, `/ai` handling, SlashMenu integration |
| 22 | `src/components/docs/editor/FloatingFormatToolbar.tsx` | Add AI Sparkles button prop |
| 23 | `src/components/docs/editor/SlashMenu.tsx` | Add AI generate item (`action:'ai'`) |
| 24 | `src/components/docs/editor/DocEditorContextMenu.tsx` | Optional AI quick entries |
| 25 | `scripts/test-settings-catalog.mjs` | Include new `ai` section ID |
| 26–27 | `scripts/test-docs-ai-engines.mjs`, `scripts/verify-docs-ai.mjs` (new) | Unit + CDP E2E verification |
| 28 | `package.json` | Register new unit test in `test:unit` + `verify:docs:ai` script |

### 保持现状清单 (Preserved Commitments)
- All existing Docs behaviors/tests (`verify:docs`, `verify:geometry`, `test-doc-render-pipeline`, etc.) stay green; no edits to Mindmap/Tasks/Launcher/Compare modules or their tests.
- No SQLite schema version bump; no changes to existing storage keys; AI keys use new dedicated localStorage keys only for non-secret sessions/audit.
- No raw API key in repo, localStorage, logs, snapshots, audit, exports, or frontend state after save.
- Existing `docComments` functions keep signatures/behavior; only additive `removeComment`.
- Existing SlashMenu items remain available in the same order (AI item prepended with new optional action, existing items unchanged).

## 7. UX & Testing Plan

- **Panel geometry**: absolute overlay inside DocsView stage right edge (`w-[380px] max-w-[calc(100%-24px)]`, top/bottom 12px, z-30), does not reflow editor or change header height; Escape closes; `Alt+A` toggles; header button follows existing compact icon-only pattern.
- **Text economy**: short labels; semantic Tailwind tokens (`bg-canvas-*`, `text-fg-*`, `border-border-*`, `intent-*`); opacity values restricted to standard 5-step scale or `/[0.xx]` (passes `check-tailwind-opacity.mjs`).
- **Verification**:
  1. `node scripts/test-docs-ai-engines.mjs` — L1-independent L2/L3-pure tests (~30+ assertions incl. negative cases: scope, ambiguity, stale, malformed tool args, maxSteps, last-block protection, empty search, HTML injection).
  2. `node scripts/test-settings-catalog.mjs` — updated expected IDs incl. `ai` + custom catalog resolvability.
  3. `cargo test --manifest-path src-tauri/Cargo.toml` — SSE/tool-call accumulation, error redaction/classification, URL normalization, DPAPI roundtrip, public config masking.
  4. `pnpm check` — tsc + all unit tests + capability graph + responsive toolbar contract + tailwind opacity static guards.
  5. `pnpm build`; `pnpm run verify:docs`; `pnpm run verify:geometry` (header touched).
  6. `node scripts/verify-docs-ai.mjs` — headless CDP with seeded docs + injected test-only `window.__SELFWORK_AI_TEST_HOOK__`: no-key state, configure mock, panel open, inline selection quick action → stream → preview → cancel zero change → apply → persist → undo; `/ai` block generation; cross-doc candidate disambiguation click; content ambiguity candidates; table cell edit; create-doc confirm/cancel; stop generation; session history.
  7. Independent `/ortho-audit` semantic review of L2 diff before archive.

## 8. Rollback & Governance

- Baseline: `git tag rollback-baseline-docs-ai-20261217`, branch `rollback/docs-ai-baseline` at untouched `658efe2`.
- Rollback procedure: `git reset --hard rollback-baseline-docs-ai-20261217` (or checkout branch) + delete untracked new AI files; no DB migration or destructive storage change to revert.
- File governance (Axiom 94): all specs/design/scripts/tests/docs live in repo directories; no project artifacts in brain/thread directories.
