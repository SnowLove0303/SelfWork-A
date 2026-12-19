# 玄枢 AI 助手轻量 Harness 重构详细设计

> 状态：设计稿（未施工）。本文取代 `docs/AI助手演进方案_Harness与Notion对标重构.md` 的优先级判断：先修运行时控制面与任务完成契约，再谈体验层。
> 适用代码基线：`1ad9062`（含 Phase 0 的 Dock/宽 Diff/DB Autofill）。
> 场景约束：本地桌面应用、强权限边界、低延迟、高确定性。借鉴开源 Harness 的控制面原则，不引入长程编程 Agent 的重型运行时、子代理编排与事件溯源平台。

---

## 0. 结论先行

当前 AI 助手“改几十次仍做不了基本任务”，根因不是模型太弱、也不是 Prompt 不够，而是**控制面缺失**：

1. Agent 循环把“模型没有调用任何工具”直接判定为任务完成（`completed`）。用户说“帮我做一篇软考中项详细指南”，模型只回了一句承诺，系统宣布成功，没有提案、没有落盘。
2. 网关固定 `tool_choice: "auto"`，前端无工具强制策略字段；到底调不调工具完全靠模型自觉 + Prompt 自然语言约束，不可靠。
3. 工具层是底层 CRUD 风格：7 个工具中 `propose_doc_edits` 一个工具塞了 16 种操作，模型要自己先搜、再读、再定位、再拼参数。长正文被迫塞进工具 JSON 参数，失败率天然高。
4. Rust 网关在 400/422 时会静默降级掉 `tools` 能力并以无工具请求重试；前端只闪一下临时状态，最终被清空。写任务在工具被降级后仍可“成功”，且无法复盘。
5. 每次运行全量注入全部 7 个工具，无意图路由、无动态裁剪，`maxSteps=12` 全局一刀切，无完成契约、无单轮总时长/Token 硬预算。
6. 测试用 mock `streamChat` 直接返回标准 `toolCalls`，绕过了真实网关、真实 SSE、真实模型不调工具、能力降级等全部真实失败模式。`pnpm check` 全绿 ≠ 真实可用。

本设计的核心：**双轨执行 + 意图路由 + 高层复合工具 + Draft-Commit 风险门禁 + 完成契约 + 硬预算 + 结构化错误 + 分层上下文 + 全链路 Trace**。确定性任务走固定编排单次调用，开放任务才走带护栏的 Agent Loop。

首个验收任务（一切优化的锚点）：

| 项 | 内容 |
|---|---|
| 前置 | 打开空白“未命名笔记”（1 个占位块） |
| 输入 | `帮我做一篇软考中项的详细指南` |
| 期望 | 生成非空结构化 Draft/Proposal（标题、考试结构、备考计划、论文/案例方法成文），用户确认后落盘 |
| 禁止 | 只输出承诺性文本却判完成；无工具、无提案、无正文 |

---

## 1. 现状审计（代码证据）

### 1.1 关键缺陷：无工具回复被判完成

`src/utils/docsAiAgentEngine.ts:477-489`：

```ts
if (toolCalls.length === 0) {
  finalText = resolvedResponse.content || '';
  emit({ type: 'done', finalText, steps: completedSteps, status: 'completed' });
  return decorate({ status: 'completed', ... });
}
```

无任何完成契约校验：写作任务是否产生提案、编辑任务是否至少成功调过写工具、检索任务是否有真实来源、模型是否只说了“将为你生成……”。截图失败正是此机制的直接产物。

### 1.2 工具调用未被强制

- `src-tauri/src/ai_gateway/protocol.rs:278-283`：有 tools 时固定 `"tool_choice": "auto"`。
- `src/types/docsAi.ts:81-88`：`AiChatRequest` 无 `toolChoice` 字段。
- `src/services/docsAiGateway.ts:173-189` `toWireRequest` 不透传任何强制策略。
- 唯一约束是 System Prompt（`docsAiCatalog.ts:90-102`）第 1、2 条自然语言规则，且同时要求“新建大量正文把完整 Markdown 放进 `insert_blocks` 工具参数”。对“写一篇详细指南”，模型最自然的输出是直接生成正文，而非把整篇长文塞进复杂 JSON 参数。生成与工具参数构造被耦合，失败率被人为拉高。

### 1.3 静默能力降级

- `protocol.rs:203-251` `degrade_capability`：400/422 且错误含 `tool_choice/tools/function calling` 等关键词时把 `caps.tools=false`。
- `transport.rs:310` 每轮新建 `PayloadCapabilities::default()`，降级只在单次调用内生效，无跨请求缓存；降级后以无工具请求重试并发出 `capability_degraded` 事件。
- 前端 `useDocsAiConversation.ts:704-710` `onDegraded` 仅写 `streamingToolStatus` 临时文案，最终收尾清空。写意图在工具被降级时不强制失败，聊天区不留持久说明。
- 现有链路无完整 Trace，无法确认截图那次是否触发降级。**不可观测本身就是缺陷**。

### 1.4 工具层是底层 CRUD，无意图封装、无裁剪

`DOCS_AI_TOOLS`（`docsAiCatalog.ts:254-383`）共 7 个：`search_documents`、`query_database`、`read_document`、`find_content`、`read_blocks`、`propose_doc_edits`（16 种 op 的大而全工具，Schema 在 `:217-252`）、`propose_create_document`。

模型自行决定：先搜哪个、如何定位、是否先读、用哪种 op、如何填 `blockId/search/occurrence/markdown`、如何组合多操作。`useDocsAiConversation.ts:665-667` 每次运行全量传 `DOCS_AI_TOOLS`，每一步原样传给模型。无基于页面/模块/意图/对象的工具裁剪。

已有元数据只有 `tier: read|propose`（`docsAiPolicies.ts:248-263`），无 `readOnlyHint`、可逆性、外部副作用标记，风险只附着在提案上，没有工具级统一执行门禁。`createDocsAiToolExecutor`（`docsAiToolExecutors.ts:424-466`）入口只有参数归一化，无风险/权限拦截层；`stopAgent` 在生成提案后停机是对的，但不是完整的 `allow/ask/deny` 控制面。

### 1.5 预算只有步数与上下文启发式

- `DOCS_AI_POLICY.maxSteps=12`（`docsAiCatalog.ts:73-88`），全局一刀切。
- 上下文预算 `DOCS_AI_CONTEXT_POLICY`（`docsAiPolicies.ts:21-41`）：48000 tokens、剪枝/压缩触发比、工具结果 12000 字符。
- Agent 引擎有步数上限、连续失败熔断（2 次，`:594-610`）、重试策略。但缺：单轮总时长、单步超时、总 Token/费用上限、最大工具调用数、重复调用检测、预算触发后的结构化进度说明、按意图分档预算。

### 1.6 上下文已有分层雏形，但未成控制面

`buildDocsAiRuntimeContext`（`docsAiCatalog.ts:501-549`）已注入 pageId/标题、块数、首块 ID、大纲、选区、pinned choice、小文档全文、空白文档提示。这说明“知道用户正在看什么”的基础在。但：以拼接字符串为主，非结构化版本化 Turn Context；意图与工具裁剪未基于视图状态统一决策；压缩为纯文本行摘要（`docsAiContextEngine.ts:251-279`），无“关键状态槽位”，可能丢 proposalId/pageId/blockId/待审批状态。

### 1.7 slash 路径已证明正确模式，普通 chat 未复用

`docsAiSlashGeneration.ts`：模型直接流式输出 Markdown 文本 → `stripOuterFence` → `buildSlashProposal` 转块建提案 → 用户确认。无工具、无 JSON 参数构造。这条路径对“读已有内容再改”的任务是对的，但“写一整篇新内容”被强迫走工具参数路径。双轨模型就是把 slash 的生成模式提升为正式轨道。

### 1.8 测试盲区

`scripts/verify-docs-ai.mjs` 通过 `window.__SELFWORK_AI_TEST_HOOK__` 注入 mock `streamChat`（`:98,187` 起），`emitDone` 直接构造标准 `toolCalls`。绕过：真实 Rust 网关、SSE 分片聚合、`tool_choice=auto` 下模型真实行为、不调工具、能力降级、长文本入参数失败模式。历史真实冒烟只验了 `/models` 与纯流式，未形成“真实模型 + 空白文档 + 写作指令 → 非空提案”的常规验收。

### 1.9 已有可复用资产（不推倒）

| 资产 | 位置 | 复用方式 |
|---|---|---|
| Rust 网关：DPAPI 存 Key、SSE/非流式解析、工具聚合、重试退避 | `src-tauri/src/ai_gateway/*` | 保留；扩展 `toolChoice` 与能力探测/缓存 |
| 提案系统：Diff、风险、签名、快照、应用/驳回/撤回/过期 | `docsAiProposalStore.ts`、`docsAiEditProposal.ts`、`docsAiPersistence.ts` | 演进为统一 Draft-Commit 状态机 |
| 参数别名归一化与结构化错误 | `docsAiArgsEngine.ts`、执行器 | 保留为执行器防线，不再当主修复 |
| 上下文剪枝/压缩/遥测 | `docsAiContextEngine.ts` | 保留算法；摘要补关键状态槽位 |
| 引用校验 | `docsAiCitationEngine.ts`、`validateDocsAiCitations` | 保留；接入完成契约 |
| slash 生成路径 | `docsAiSlashGeneration.ts` | 提升为确定性轨道基底 |
| 会话/提案持久化（localStorage + SQLite） | `docsAiPersistence.ts`、`docsAiStore.ts` | 保留；新增 Trace 存储 |

---

## 2. 开源参考矩阵（借鉴什么、不借鉴什么）

| 来源 | 借鉴（轻量化后） | 不借鉴及原因 |
|---|---|---|
| DeepSeek Harness (`deepseek-ai/deepseek-harness`) | Session/Turn/Step 三层事件模型；append-only 事件日志派生 LLM 历史；工具先裁剪后语义压缩；guarded tool pipeline（pre-execute 拦截、单调 deny guard）；重复工具调用检测 | 完整事件溯源平台、插件市场、多进程运行时——本地应用内助手的任务半径用不上，过度工程 |
| OpenCode | 权限三态 `allow/ask/deny` 按序评估、last-match-wins、默认 ask；deny 工具从模型视图完全省略；每类 Agent 独立工具集；compaction 保留近期原文窗口 | Primary/Subagent 多智能体编排、无限长程会话——应用内任务以 5-10 步收敛，子代理只增延迟与不可控性 |
| Block Goose（Linux Foundation） | MCP 为工具总线；`readOnlyHint` 等标注决定自动执行与否；Recipes 声明式工作流（指令+必需扩展+参数）= 玄枢的“确定性流程”配置形态；工具总量过大会稀释注意力（官方建议 <25，玄枢按意图压到 3-8） | Rust 独立 Agent 运行时、桌面/CLI/ACP 多端形态——玄枢已有 Tauri+编辑器宿主，只需总线接口 |
| Vercel AI SDK | `stopWhen`/`isStepCount` 终止语义；工具无 `execute` 即暂停交外部（= Draft 模式）；`toolApproval` 执行前暂停、批准后恢复、`stoppedBy` 区分停止原因；结构化输出额外占一步，预算预留 +1 | 不引入 SDK 本身（Rust 网关已在位）；只借控制面语义 |

共同铁律（四家一致）：**权限在执行点拦截，不在 Prompt 里祈祷；完成由控制面判定，不由模型自述；失败结构化回传有限纠偏；历史可观测可复盘。**

---

## 3. 总体架构：轻量 Harness 控制面

```mermaid
flowchart TD
    U["用户输入 / 快捷动作 / slash / 选区触发"] --> R["L4 入口层<br/>useDocsAiConversation（瘦身）"]
    R --> IR["IntentRouter 意图路由<br/>L2 纯函数 + L1 策略表"]
    IR -->|intent = 确定性生成/改写| D1["确定性轨道<br/>代码编排 + 单次模型调用"]
    IR -->|intent = 开放多步任务| D2["Agent Loop 轨道<br/>runDocsAiAgent（加契约）"]
    IR -->|intent = 纯问答| D3["直答轨道<br/>无工具纯文本，禁声称已改文档"]
    D1 --> PG["PolicyGate 风险门禁<br/>allow / ask-draft / ask-confirm / deny"]
    D2 --> PG
    D3 --> PG
    PG --> EX["高层复合工具执行器<br/>内部调底层 CRUD 服务"]
    EX --> GW["Rust 网关 ai_gateway<br/>toolChoice + 能力探测 + SSE"]
    PG --> DR["Draft-Commit 状态机<br/>提案即 Draft，状态含 awaiting_approval"]
    DR --> UI["L4 呈现：步骤/提案卡/宽 Diff/错误卡/Trace 查看"]
    GW -.-> TR["Trace Store（脱敏事件）"]
    EX -.-> TR
    IR -.-> TR
    DR -.-> TR
```

分层归属（遵 AGENTS.md L0-L4 与 Class A-D）：

- **L1 策略**（`docsAiPolicies.ts` / 新增 `docsAiHarnessPolicies.ts`）：意图表、复合工具目录与元数据、风险矩阵、预算档位、完成契约、错误码映射、Recipe 定义。业务字面量只许出现在这里。
- **L2 纯算法**（新增 `src/utils/docsAiIntentEngine.ts`、`docsAiCompletionEngine.ts`、`docsAiBudgetEngine.ts`；扩展 `docsAiAgentEngine.ts`、`docsAiContextEngine.ts`）：意图判定纯函数、契约校验、预算核算、重复调用检测。零业务字面量、零 IO、零静默 catch。**新增任何 `if` 须过三问**：是结构/协议不变量吗？删掉当前样本还成立吗？能用 L1 表驱动吗？（Axiom 85 + AGENTS §4）
- **L3 ACL**（`docsAiGateway.ts`、`docsAiToolExecutors.ts`、`docsAiPersistence.ts`、Rust `ai_gateway/*`）：协议归一化、能力探测缓存、参数修复、Trace 落盘脱敏、提案持久化。
- **L4 呈现**（`useDocsAiConversation.ts` 瘦身、`DocsAiPanel` 等）：只做状态投影与交互，不做策略决策。当前 Hook 42KB 承载发送/恢复/错误收尾，须拆：路由决策与契约校验下沉 L2/L3，Hook 只转发事件。

---

## 4. 双轨执行模型

### 4.1 确定性轨道（默认）

固定代码编排 + 单次（至多两段）模型调用。模型输出目标文本/结构，代码负责收集上下文、解析、转块、建 Draft。流式直接可见延迟低、行为可预测。

适用：写新正文、续写、选区改写（润色/精简/扩写/纠错/翻译）、总结要点、生成大纲、提取行动项、整理成表格、提取标题、表格填充初稿、阶段性纪要整理。

编排骨架（以“空白文档写指南”为例，正例）：

1. 路由判 `intent=compose_document`，`mode=deterministic`。
2. 代码收集：当前 pageId、空白状态、用户指令、技能模板（如选了“技术方案文档”）、语言。
3. 单次调用：无工具（`toolChoice=none`），模型流式输出完整 Markdown。
4. 代码校验：非空、标题层级合法、长度下限（防“只有一句话”）、无围栏包裹（复用 `stripOuterFence`）。
5. 转块建 Draft（复用 slash 的 `buildSlashProposal` 链路或 compose 变体），状态 `awaiting_approval`；风险为中则停在确认卡，低风险且用户开启 `autoApplyLowRisk` 才自动应用。
6. 完成契约校验通过 → `completed`；校验失败 → 结构化失败卡（见 §9），**不判完成**。

反例（被禁止）：模型输出承诺文本 → 代码无 Draft → 判 `error: COMPLETION_CONTRACT_VIOLATION` 并在卡片上给“换生成方式重试”动作。

### 4.2 Agent Loop 轨道（开放任务）

仅当任务需要跨文档检索、多步定位-读取-编辑、跨模块整理时进入。必须经过：意图路由裁剪工具 → `toolChoice` 策略 → 每步 PolicyGate → 完成契约。步数、工具数、Token、时长全受预算档约束（§8）。

### 4.3 直答轨道

纯问答/解释当前页（上下文已注入且足够时）：无工具、单次调用，回复不得声称“已修改/已创建”。若回答中出现修改承诺或引用了未读文档的 `swdoc://` 链接，引用校验不通过即降级提示（复用 `validateDocsAiCitations`）。

### 4.4 轨道选择规则（L1 表驱动，不用启发式猜测语义）

路由输入优先级（确定性信号在前，避免关键词启发式替代策略）：

1. 入口来源：`slash` / 选区快捷动作 / `quickActionId` → 直接映射确定性轨道及目标工具。
2. 当前视图状态：有选区 → 改写类；空白文档 →  compose 类；多维表页 → DB 类。
3. 会话状态：有待确认 Draft → 纠偏/确认类；pinnedChoice 已选实体 → 续办类。
4. 用户文本意图分类：仅在无结构信号时，用 L1 配置的分类提示让模型在第一步输出结构化意图（或本地轻量规则匹配意图表短语），**结果只决定轨道与工具集，不决定完成与否**——完成永远由代码契约判定。语义层面的猜测不得写进 L2。

---

## 5. 意图路由与工具动态裁剪

### 5.1 意图目录（L1 `DOCS_AI_INTENT_POLICY`）

| intent | 触发信号（示例） | 轨道 | 注入工具 | toolChoice | 完成契约（§8.2） | 预算档 |
|---|---|---|---|---|---|---|
| `compose_document` | 空白/当前页 + 写作指令；slash 生成 | 确定性 | 无（文本流） | `none` | 非空 Draft ≥ 长度下限 | `compose` |
| `revise_selection` | 有选区 + 改写动作/inline review | 确定性 | 无 | `none` | 改写文本非空且 ≠ 原文（纠错可近似） | `compose` |
| `summarize_to_draft` | 快捷“总结要点/生成大纲/提取行动项/整理表格” | 确定性 | 无 | `none` | 非空 Draft 或（用户只要看）文本 ≥ 下限 | `compose` |
| `answer_question` | 纯问答、上下文已足 | 直答 | 无 | `none` | 文本非空、无修改承诺、无假引用 | `answer` |
| `search_and_answer` | 需查库回答 | Agent | `find_and_summarize_documents` | `auto` | 至少 1 个真实来源引用或明确“未找到” | `research` |
| `edit_document` | 明确改当前/指定文档 | Agent | `revise_current_document`、`read_document_context` | `auto`→写工具 `required`（私有偏好档） | 成功提案（pending/applied）≥1 | `edit` |
| `cross_doc_task` | 跨文档整理/汇总建页 | Agent | `find_and_summarize_documents`、`create_document_draft`、`revise_current_document` | `auto` | 各子目标产物齐备或结构化部分完成说明 | `complex` |
| `fill_database` | 多维表页 + 填充指令 | 确定性优先（固定编排读表→模型补全→Draft） | `fill_database_draft`（Agent 兜底） | `none`/`auto` | Draft 行数 >0 且通过 Schema 校验 | `edit` |
| `clarify_target` | 目标不唯一（检索歧义） | Agent 暂停 | `find_and_summarize_documents` | `auto` | 产出 choices 并暂停，等用户点选（非错误态） | `research` |

注：工具数目标 3-8/轮为上限约束而非配额；确定性轨道注入 0 工具是合法最优解。

### 5.2 路由输出契约（TurnPlan）

```ts
interface DocsAiTurnPlan {
  intent: DocsAiIntent;
  mode: 'deterministic' | 'agent' | 'direct';
  toolNames: string[];            // 裁剪后集合，deny 的工具不在其中
  toolChoice: 'auto' | 'required' | { type: 'function'; function: { name: string } } | 'none';
  completion: DocsAiCompletionSpec; // 见 §8.2
  budgetProfile: string;          // 指向 L1 预算档
  traceId: string;
}
```

`IntentRouter` 为 L2 纯函数：输入 `{入口, 视图状态, 会话状态, 用户文本}` 与 L1 策略表，输出 TurnPlan。无 IO、无模型调用（语义分类若需模型，第一步以 `toolChoice=none` 的结构化输出完成并计入预算，不在路由层偷偷调模型）。

### 5.3 工具裁剪与权限联动

- deny 的工具**从模型视图中完全省略**（OpenCode 经验），不是“给了但执行时报错”。
- 工具集在 Turn 开始时冻结进 Trace；同一 Turn 内不动态增删，避免模型困惑。跨步需要新工具时，返回结构化错误 `TOOL_NOT_AVAILABLE_IN_TURN` 并给出 `safeNextActions`（换新 Turn 重路由）。
- 模型调用未注入的工具 → PolicyGate 直接 deny 并记 Trace（防注入/防幻觉工具名）。

---

## 6. 高层复合工具目录

原则：模型只见业务意图工具；底层 CRUD（现有 7 工具的执行器实现）保留在执行器内部，由复合工具按固定管线组合（前置读取、定位、校验自动补全），模型不再循环调 20 次底层接口。

| 复合工具 | 输入（模型可见） | 内部固定管线 | 输出 | 风险 |
|---|---|---|---|---|
| `draft_document_from_instruction` | `instruction, title?` | 收集当前页状态→单次生成→转块→建 Draft | proposalId + 大纲摘要 | Draft |
| `revise_selection` | `instruction`（选区由代码注入） | 取选区→生成→比对→建 Draft | proposalId | Draft |
| `revise_current_document` | `instruction, summary` | read→find→定位校验→生成 ops→提案 | proposalId | Draft（删除类 op 升 ask-confirm） |
| `find_and_summarize_documents` | `query, titleHint?, limit?` | search→打分→歧义则 choices→读入→摘要+引用 | 带引用的摘要 / choices | Read-only |
| `read_document_context` | `pageId?` | digest+小文档全文/分块读 | 结构化上下文 | Read-only |
| `organize_current_document` | `instruction` | read→大纲诊断→（可选生成整理稿）→Draft | proposalId | Draft |
| `extract_action_items` | `source: selection\|document` | 取源→提取→待办 Markdown→Draft | proposalId | Draft |
| `fill_database_draft` | `instruction, collectionId?` | 读 Schema→模型补全→逐行校验→Draft | proposalId | Draft |
| `create_document_draft` | `title, markdown`（仅挽救路径，见注） | 块解析→Draft | proposalId | Draft |

注：`create_document_draft`/`draft_document_from_instruction` 的 markdown 入参路径是“模型已生成全文”的降级通道（挽救 Agent 轨道中模型硬把全文塞参数的情况），正常 compose 走文本流轨道，不依赖此参数。保留但加长度与结构校验。

每个复合工具在 L1 注册元数据：`{ name, label, tier/readOnlyHint, reversible, externalSideEffect, intents[], preconditionChecks[], errorCodes[] }`。执行器入口统一先过 PolicyGate（§7），再归一化参数（复用现有 ArgsEngine），再跑管线，最后必回结构化结果（成功数据或 `{ok:false, code, message, fieldErrors, retryable, safeNextActions}`）。禁止静默 `catch {}`：所有 catch 必须转结构化错误并落 Trace（L2 红线）。

底层工具处置：`search_documents/read_document/find_content/read_blocks/query_database` 不再直接注入模型，作为复合工具内部服务保留函数签名；`propose_doc_edits` 的 16-op 引擎保留为内部 `applyOpsToProposal`，风险判定按 op 分档（§7.2）。**删除直接注入是行为变更，需走 Gate 2 双清单授权**。

---

## 7. 风险分级与 Draft-Commit

### 7.1 三层矩阵（PolicyGate 统一拦截）

| 层 | 典型操作 | 策略 | UI |
|---|---|---|---|
| Read-only（`allow`） | 搜索、读取、汇总、读表 | 静默自动执行 | 步骤行可见，不打断 |
| Draft 可逆写（`ask-draft`） | 改字段、插正文、建草稿、排序、填表 | 先生成 Draft/预览；确认后 Commit；Commit 后一键 Undo | 提案卡 + Diff；应用后可撤回 |
| High-risk/外部副作用（`ask-confirm`） | 批量删除、覆盖整页、删行列、跨模块批量变更、外部通知（未来） | 强制挂起弹确认卡，明确点击才执行；超时不自动放行 | 确认卡（影响范围、条数、不可逆提示） |
| Deny | 未注入工具、越权作用域、已删除页、签名过期、超预算续跑 | 硬拒 + 结构化原因 | 错误卡 + 可重试动作 |

判定输入：工具元数据（readOnlyHint/reversible/external）× 参数风险（op 类型、影响条数、是否跨页）× 用户配置（`autoApplyLowRisk` 仅对低风险 Draft 生效且默认关，中/高风险永不自动）。规则表在 L1，PolicyGate 为 L2 纯函数，执行点在 L3 执行器入口——双处一致，执行点为准。

### 7.2 op 级风险映射（对现有 16 op）

- 低：`insert_blocks`(追加)、`set_todo_checked`、`format_text`、`insert_page_link`。
- 中：`replace_text/insert_text`、`update_table_cells`、`add_table_row/col`、`move_block/change_block_type`、`add_comment`。
- 高：`delete_blocks`、`delete_table_row/col`、整页覆盖类组合、一次提案影响块数超 L1 阈值（从参数计数，不猜语义）。

高风险提案即使 `autoApplyLowRisk=true` 也停在 `awaiting_approval`。

### 7.3 Draft-Commit 状态机（演进现有 DocsAiProposal）

现有状态：`pending/applied/rejected/stale/undone`（`types/docsAi.ts:166`）。演进：

```text
proposed ──> awaiting_approval ──approve──> applying ──ok──> applied ──undo──> undone
    │              │ reject                    │ fail
    │              └──reject──> rejected       └──> failed（结构化原因，可重提）
    └──签名变化/超TTL──> stale
```

- `pending` 拆为 `proposed`(生成中已落盘草稿）与 `awaiting_approval`(可决策）两态的映射期兼容：旧数据读时归一，写时新态。
- Agent Loop 在产出 Draft 后必须停机等待（现有 `stopAgent` 语义保留并正式化为 `awaiting_approval` 终态之一，`AgentRunStatus` 新增 `draft_ready`，与 `completed` 区分）。
- Commit 前复验：baseSignature 未变、目标页未删除、块仍存在（复用现有校验）；失败转 `stale/failed` 并提示重新生成，禁止盲应用。
- Undo 依赖现有 `beforeBlocks` 快照；无快照的外部副作用操作在 Proposal 上禁止标记可Undo（UI 不给撤回按钮并明示）。

---

## 8. 运行时护栏：预算、完成契约、结构化错误

### 8.1 硬预算模型（L1 分档，L2 核算，L3 执行）

| 档 | maxSteps | maxToolCalls | 单步超时 | 单轮总时长 | 最大输出 Token* | 连续工具失败上限 | 备注 |
|---|---:|---:|---:|---:|---:|---:|---|
| `answer` | 1 | 0 | 60s† | 60s | 沿用配置 maxTokens | — | 直答 |
| `compose` | 1（+1 纠偏） | 0 | 60s† | 90s | 沿用配置 | — | 确定性生成；结构化输出若用则预留 +1 步（Vercel 经验） |
| `research` | 4 | 4 | 60s† | 120s | 累计上限 L1 | 2 | 检索问答 |
| `edit` | 6 | 8 | 60s† | 180s | 累计上限 L1 | 2 | 单文档编辑 |
| `complex` | 8（硬顶 10） | 12 | 60s† | 240s | 累计上限 L1 | 2 | 跨文档任务 |

\* Token 上限用 usage 累计（网关已回传 usage）；无 usage 回传的 Provider 以字符估算兜底并在 Trace 标注 `usageEstimated:true`。
† 单步超时与用户配置 `timeoutMs` 取小；Rust 传输层重试计入同一总时长，禁止前后端两层各自重试放大（现有“Rust 已重试则前端不重复”逻辑保留并推广）。

预算触发行为：优雅终止，终态 `budget_exhausted`，卡片显示“已完成 X / 计划 Y、已产出 Draft：有/无、下一步建议（继续新 Turn / 缩小范围）”，已生成的 Draft 保留不丢。重复调用检测：同工具同参数摘要连续出现 ≥2 次（L1 阈值）判 `LOOP_DETECTED` 熔断（DeepSeek Harness 思路）；现有“连续 2 轮工具失败熔断”保留。

### 8.2 完成契约（CompletionContract，L2 纯校验器）

契约由 TurnPlan 携带，按 intent 校验**可观测产物**，不看模型自述：

| intent | 通过条件（全部代码可验） | 不通过处理 |
|---|---|---|
| compose 类 | Draft 已建且块数/字符数 ≥ L1 下限、标题结构合法 | 一次纠偏重试（同轨道重生成）；仍败 → `COMPLETION_CONTRACT_VIOLATION` 错误卡 |
| revise_selection | Draft 非空；纠错类允许与原文高度相近，其余须有实质差异（字符差异率超 L1 下限） | 同上 |
| answer_question | 文本非空；无“已修改/已创建”完成承诺词（L1 词表）；引用全部通过校验 | 承诺词命中 → 改写提示或错误卡，禁止显示成功样式 |
| search_and_answer | citations ≥1 且全部 valid，或明确输出“未找到”且检索工具确已执行 | 无来源的事实性长回答 → 错误卡（或降级为“无来源，仅供参考”明示，须用户预期内，默认错误卡） |
| edit 类 | 至少 1 个工具成功且产出 proposal（pending/awaiting），或产出 choices 暂停 | 只有承诺文本 → 纠偏：强制工具重跑一轮；仍败 → 错误卡 |
| clarify_target | choices ≥2 已呈现并暂停 | 继续擅自执行 → PolicyGate deny |
| fill_database | Draft 行 ≥1 且每行过列 Schema | 错误卡 + 字段级原因 |

Agent 引擎改造点：删除“`toolCalls.length===0` ⇒ completed”默认；无工具终局时先过契约——直答轨道契约通过才 completed；其他轨道走纠偏一轮（注入结构化纠偏消息 + `toolChoice=required/指定工具` 重跑，计入预算）；再败以 `error` 终态返回，携带 `contract: {intent, missing[], got}` 供 UI 与 Trace。

承诺词检测只作兜底防线（L1 词表 + 仅对直答/无产物终局生效），不是主判定——主判定永远是产物存在性。

### 8.3 工具强制策略通路（toolChoice 全链路打通）

1. `AiChatRequest` 新增 `toolChoice?: 'auto'|'required'|{name:string}|'none'`（`types/docsAi.ts` + Rust `AiChatRequest` + wire 透传；Rust `build_chat_payload` 按字段下发，缺省 `auto` 兼容旧路径）。
2. `docsAiGateway.toWireRequest` 透传；`StreamDocsAiModelTurnArgs` 增加 `toolChoice`，由 TurnPlan 注入，不再写死。
3. 能力降级语义改硬：当 TurnPlan 要求工具（`required`/指定/`auto` 且 intent 需要工具）而网关降级掉 `tools` → 本轮直接 `CAPABILITY_DEGRADED_TOOLS` 结构化失败（或对 compose 意图自动切确定性文本轨道——但 compose 本就无工具，不受影响）；纯问答降级仅提示不失败。降级事件落 Trace 并在卡片持久显示，不再只闪临时状态。
4. 能力探测：设置页“测试连接”新增真实工具调用探测（发最小工具请求，验返回含 `tool_calls`），结果按 `(baseUrl, model)` 缓存（Rust 侧进程内或前端配置旁，带 TTL），探测失败时写类意图在发送前即拦截并提示换模型，避免白跑一轮。注意探测消耗真实额度，UI 明示“将发起一次最小工具调用探测”。

### 8.4 结构化错误模型

统一错误信封（工具结果与终态共用）：

```ts
interface DocsAiStructuredError {
  ok: false;
  code: string;               // 如 COMPLETION_CONTRACT_VIOLATION / TOOL_ARGUMENT_INVALID
  category: 'argument'|'scope'|'permission'|'capability'|'budget'|'contract'|'provider'|'state';
  message: string;            // 人话原因
  fieldErrors?: Array<{ field: string; expected?: string; got?: string }>;
  requiredPreconditions?: string[];   // 模型下一步可执行的补救动作标识
  safeNextActions?: Array<{ action: string; label: string }>; // UI 动作与给模型的提示同源
  retryable: boolean;
  traceId: string;
}
```

工具失败经此信封回喂模型进入有限纠偏（默认 1 次，预算档可配）；执行器现有 hint 机制收敛至此结构。所有错误码进 L1 映射表（中文标签 + 建议动作，扩展现有 `DOCS_AI_ERROR_ACTIONS`）。

确定性校验清单（代码层，不信任模型输出）：参数 Schema 与别名归一化（已有）、pageId/blockId 存在且未删、页-块归属一致、occurrence 唯一性、提案签名新鲜度、不删最后块（已有）、作用域=当前用户数据作用域（单机即当前库内未删页 + 活动页一致性复验）、工具结果体积截断（已有）。

---

## 9. 上下文分层组装

每 Turn 由 ContextAssembler（L2 纯组装 + L1 配额）产出结构化上下文，替代单一拼接字符串（渲染给模型时仍可拼 text，但内部为分层对象并写入 Trace 摘要）：

| 层 | 内容 | 配额策略 |
|---|---|---|
| L0 系统规则 | 精简角色与边界（现有 Prompt 瘦身：删“长文塞参数”等与轨道无关条款，按轨道分片注入） | 固定，不进压缩 |
| L1 视图状态 | 模块、pageId/标题、空白状态、块数/首块、选区(blockId/occurrence/文本截断）、筛选条件（未来） | 每 Turn 重采，不复用历史里的旧值 |
| L2 关键状态槽位 | pinnedChoice、pending proposalId、已确认实体 ID、未完成子目标、用户技能模板 | 压缩豁免：永不进语义摘要，只按槽位保留 |
| L3 证据 | 检索命中片段+引用 ID、读过的块摘要 | 工具结果裁剪后注入，带来源 |
| L4 历史/摘要 | 对话历史 + 历史摘要（现有 ContextEngine） | 摘要格式升级：正文摘要 + 结构化槽位附录 |

压缩改造（`docsAiContextEngine.ts`）：`HISTORY_SUMMARY_PREFIX` 摘要消息后附 `KEY_STATE` 槽位段（proposalId/pageId/blockId/待审批态以 JSON 行保留）；`summarizeDroppedMessages` 跳过槽位来源消息。剪枝策略（旧工具结果预览化、保留最近 N）保留，阈值进 L1。

当前状态层已注入的信息（pageId/选区/pinned/小文档）全部保留，仅结构化与配额化；新增“模块标识 + 轨道 + 已注入工具名”供模型自知边界。

---

## 10. Trace 与持续演进

### 10.1 轻量事件模型（Session/Turn/Step）

第一版即落地（不设“以后再补”）：每 Turn 一个 `traceId`，事件 append 落盘（新增 `docsAiTraceStore`，L3，localStorage 环形 + Rust store 同款通道，配额 L1：条数/体积上限，旧会话轮转淘汰）。

| 事件 | 记录内容 |
|---|---|
| `turn.started` | traceId, sessionId, 入口来源, 用户输入（截断/脱敏）, 视图状态摘要 |
| `intent.classified` | TurnPlan 全文（含工具集、toolChoice、预算档、契约规格） |
| `context.assembled` | 各层字符数/估算 tokens、槽位数、是否含小文档全文 |
| `model.responded` | finishReason, usage, 耗时, content 长度, toolCalls 摘要（工具名+参数哈希+参数字段名单） |
| `tool.validated / tool.executed` | 工具名，参数校验结果，归一化修复条目，风险判定层，结果摘要（条数/长度/proposalId），错误信封（若有） |
| `capability.degraded` | 降级特性、触发状态码、处置（失败/切轨/提示） |
| `draft.created / approval.decided` | proposalId, 风险层, 决策（批准/拒绝/自动低风险）, Commit 结果, Undo 事件 |
| `turn.completed / turn.failed` | 终态，契约校验明细 {required, got, pass}，预算消耗（步数/工具数/tokens/耗时），纠偏次数 |
| `budget.exhausted / loop.detected` | 触发维度，当前进度快照 |

脱敏红线：不记 API Key、不记完整敏感正文（工具参数只存字段名单+长度+哈希，生成正文只存长度+标题大纲+块数哈希；引用片段存 blockId + 长度）。Trace 查看入口：消息级“详情”抽屉（UI 显示关键事件人话版），导出为脱敏 JSON 供 issue 附件（对接现有 `[ISSUE-xx]` 台账习惯）。

### 10.2 高频失败固化流程（Recurring failures become harness features）

1. 失败按错误码聚合（Trace 可查，设置页“AI 诊断”显示近 N Turn 错误码直方图）。
2. 处置优先级：能代码校验的 → 加校验器/前置补全（工具内部自动读）；能配置的 → 改 L1 策略（别名、阈值、工具集）；最后才改 Prompt。
3. 每类固化附回归用例（单测或 verify 脚本场景），旧方案“参数别名补丁”属第 2 类且无限堆叠的原因是缺聚合视图——新增聚合后可收敛。

---

## 11. 与现有模块映射（文件级）

| 动作 | 文件 | 内容 |
|---|---|---|
| 改 | `src/types/docsAi.ts` | `AiChatRequest.toolChoice`；`DocsAiProposal.status` 增 `awaiting_approval/applied中/failed` 兼容映射；TurnPlan/StructuredError 类型 |
| 新增 L1 | `src/components/docs/ai/docsAiHarnessPolicies.ts` | 意图表、复合工具目录+元数据、风险矩阵、预算档、契约下限、承诺词表、错误映射补充 |
| 新增 L2 | `src/utils/docsAiIntentEngine.ts` | 路由纯函数 → TurnPlan |
| 新增 L2 | `src/utils/docsAiCompletionEngine.ts` | 契约校验、承诺词/假引用兜底、重复调用检测 |
| 改 L2 | `src/utils/docsAiAgentEngine.ts` | 无工具终局走契约+纠偏；预算（步/工具/时长/重复）熔断信息结构化；终态增 `draft_ready/budget_exhausted` |
| 改 L2 | `src/utils/docsAiContextEngine.ts` | 摘要加关键状态槽位；分层配额 |
| 改 L3 | `src/services/docsAiGateway.ts` | `toWireRequest` 透传 toolChoice；能力探测接口 |
| 改 L3 | `src/services/docsAiToolExecutors.ts` | 入口 PolicyGate；复合工具管线；底层工具转内部服务 |
| 新增 L3 | `src/services/docsAiTraceStore.ts` | Trace 落盘/查询/脱敏/轮转 |
| 改 L4 | `src/components/docs/ai/useDocsAiConversation.ts` | 瘦身：先路由 → 按轨道分发；移除全量工具注入；契约失败呈现错误卡而非 done |
| 改 L4 | `src/components/docs/ai/docsAiCatalog.ts` | System Prompt 按轨道分片；新增复合工具 Schema 在此或 HarnessPolicies（Schema 属契约归 L1 目录文件） |
| 改 Rust | `src-tauri/src/ai_gateway/protocol.rs` | `AiChatRequest.tool_choice`；`build_chat_payload` 下发；降级分类保留 |
| 改 Rust | `src-tauri/src/ai_gateway/transport.rs` | 降级后按请求意图硬失败（需 wire 增“requireTools”位或由前端收事件后判失败——优先后者，前端已有事件，改动最小） |

明确不碰：编辑器块模型、提案存储格式大版本（仅状态扩展）、mcp-server（独立进程，本期不接 MCP Client；复合工具目录设计预留 `source: 'builtin'|'mcp'` 字段，Phase D 再接总线）。

巨石纪律：`useDocsAiConversation.ts`(42KB) 只减不增；`docsAiCatalog.ts`(20KB) 工具 Schema 迁出至 HarnessPolicies 目录文件；`docsAiAgentEngine.ts` 新增逻辑先抽 `CompletionEngine/BudgetEngine` 再接线。

通用性论证（Axiom 85，施工前置）：所有新增判定均以结构/协议信号（入口、视图状态、产物存在性、参数计数、usage）为据，删掉“软考指南”样本后每个契约与路由规则仍成立；需要 >=2 正交场景验证（写作轨道：空白页 compose + 选区 revise；Agent 轨道：跨文档检索 + 单文档编辑），纳入验收。

---

## 12. 分阶段实施与验收

> 每阶段独立过 Ps-openspec 门禁（Gate1 立案 → Gate2 双清单授权 → 单步施工 → 1:1 核销）。以下工期为相对序，非承诺日期。

### Phase A：最小闭环止血（不改工具目录）

- Agent 引擎加完成契约最小版：写作/编辑意图无产物 → 纠偏一轮（强制工具）→ 仍败结构化错误，禁止判完成。
- `toolChoice` 全链路打通；降级掉 tools 时写意图硬失败并持久提示。
- Trace 最小版落盘五事件（started/classified/responded/tool/终态）。
- 能力探测接入测试连接（可选开关，默认探测工具调用）。

验收（真实模型，非 mock）：空白页“写一篇软考中项指南”→ 产生非空 Draft 或明确错误卡（不得是承诺文本+成功态）；人为断网关工具能力（用不支持 tools 的模型档）→ 写指令得到 `CAPABILITY_DEGRADED_TOOLS` 错误卡。

自动门：契约单测（无工具回复/承诺文本/空正文三类反例 + 直答正例）进现有 unit；`pnpm check` 绿；`cargo test` 绿。

### Phase B：意图路由 + 工具裁剪与复合工具

- IntentRouter + TurnPlan；7 工具改复合目录；每轮注入 ≤8（确定性轨道 0）。
- PolicyGate 入执行器；op 风险映射；Draft 状态机演进。

验收：选区改写走确定性轨道不调 proposal 工具；跨文档检索走 Agent 且引用可验；未注入工具调用被 deny 且 Trace 可见；高风险删除提案停 `awaiting_approval`，`autoApplyLowRisk=true` 也不自动放行。

### Phase C：确定性轨道统一

- slash/inline/快捷动作/普通 chat 写作共用 compose 编排骨架；ContextAssembler 分层与关键槽位压缩上线。
- 预算分档全量（时长/工具数/重复检测/优雅收尾文案）。

验收：四入口对同一写作指令行为一致；长对话压缩后 pending proposal 仍可定位/确认；预算耗尽保留 Draft 并说明进度。

### Phase D（A-C 稳定后另行立项）：MCP 工具总线、诊断聚合视图、Recipe 配置化

- 接入应用内 MCP Client 统一工具注册（复用现有 `mcp-server` 能力图谱目录）；确定性工作流沉淀为 L1 Recipe 表。
- 设置页 AI 诊断：错误码聚合、能力探测状态、最近失败一键导出 Trace。

### 全局验收门（每阶段必过）

1. 真实模型冒烟脚本（新 `scripts/smoke-docs-ai-real.mjs`，读本机配置真发请求，断言契约产物），不进 CI 默认门（需 Key/网络）但进入发版人工清单；mock verify 脚本新增三反例场景（模型不调工具、模型只承诺、工具被降级）。
2. `pnpm check`（含 `--max-warnings=0` 要求以 AGENTS 为准）、`cargo test`、Docs E2E 不回归。
3. Trace 能还原任一次失败完整链路（人工抽查 1 例存档）。

回滚策略：每阶段独立提交；toolChoice 缺省 `auto` 与旧 wire 兼容；复合工具目录以 L1 表切换（保留底层工具内部入口），异常时路由回落旧全量注入+旧引擎开关（L1 `harnessLegacyFallback`，仅止血，带删除期限注记）。

---

## 13. 风险与待确认问题

| # | 问题 | 倾向 | 需确认 |
|---|---|---|---|
| Q1 | 完成契约下限（Draft 最小块数/字符数）定多少？过高误杀短任务（标题生成），过低放过承诺文本 | 按 intent+入口分档，L1 可配；建议 compose 下限：字符 ≥ 200 且块 ≥ 3 或含标题块，标题类快捷动作单独低档 | 是 |
| Q2 | 直答轨道的“承诺词”误报（“我帮你总结如下”其实给了实质内容） | 词表仅作兜底，命中后若文本长度/结构达标（清单/标题）则放行并标注 | 是 |
| Q3 | 能力探测是否默认开启（消耗额度、可能触发限流） | 设置页按钮手动探测 + 首次写意图失败时提示探测 | 是 |
| Q4 | 低风险自动应用默认关不变；是否允许用户按工具粒度开（仅 insert 类） | 本期只保留全局开关，粒度化放 Phase D | 可后定 |
| Q5 | Trace 是否记录用户输入原文（排障价值 vs 本地隐私） | 本地优先存原文截断版（≤500 字），导出脱敏 | 是 |

---

## 附录 A：截图失败链路复盘（按新设计应然路径）

输入“帮我做一篇软考中项的详细指南”+ 空白页：

1. 路由：无选区、文档空白、面板入口 → `compose_document` / 确定性轨道 / toolChoice=none / 预算 `compose`。
2. 单次生成流式输出 Markdown 全文（模型擅长的直接成文）。
3. 契约：非空、长度/结构达标 → 转块建 Draft（`awaiting_approval`），卡片给全文预览（宽 Diff）+ 应用/弃用。
4. 若模型只输出承诺句：契约不通过 → 自动纠偏重生成 1 次 → 仍败则错误卡（原因：未生成内容 + 给出换模型/重试动作），全程 Trace 可查。
   即：最差情况是“明确失败”，绝不是“假成功”。

## 附录 B：开源来源

- DeepSeek Harness `deepseek-ai/deepseek-harness`：事件日志 Session、compaction 三段事件、tool guard 单调 deny、工具结果预裁剪。
- OpenCode 官方文档：Permissions `allow/ask/deny` 顺序评估、Agent 工具集、compaction 保留近期窗口。
- Block Goose 文档：Extensions(MCP)、Recipes、`readOnlyHint`、Smart/Manual 审批、工具总量注意力稀释。
- Vercel AI SDK 文档：`ToolLoopAgent.stopWhen`、`toolApproval` 暂停/恢复、`stoppedBy`、结构化输出额外步。

---
*本文为纯设计交付，未修改任何业务源码。施工前须按 Ps-openspec 过 Gate 1（问题清单 `[ISSUE-01..]` 建议：①无工具误判完成 ②toolChoice 缺失 ③静默降级 ④工具无裁剪无复合封装 ⑤预算不分档 ⑥压缩丢关键状态 ⑦无 Trace ⑧mock 测试盲区）再 Gate 2 立法。*
