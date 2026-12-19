# Closure: 1:1 核销表（Phase A）

> 基线：`1ad9062 fix(docs): default-open format toolbar with label and normalize AI write-doc payloads`
> 验证日期：2026-12-19

## 1. RTM 核销

| RTM | 要求 | 落地 | 状态 |
|---|---|---|---|
| RTM-01 | 按轻量 Harness 设计推进 Phase A 最小闭环 | Gate1/Gate2 已确认；A1–A6 施工与复验完成 | done |
| RTM-02 | 只引入应用内控制面，无子代理/事件溯源平台 | 仅引擎契约、`toolChoice`、降级与摘要；无新常驻服务 | done |
| RTM-03 | 工具意图封装与动态裁剪为 Phase B | Phase A 明确保留现有 7 工具，不冒充已完成 | deferred（Phase B） |
| RTM-04 | 三层风险与 Draft-Commit | 既有 Proposal 仍为确认门槛，Phase A 不自动写文档 | done（沿用） |
| RTM-05 | 硬预算 + 代码判定 + 结构化错误 | 完成契约、`CAPABILITY_DEGRADED_TOOLS`、`COMPLETION_CONTRACT_VIOLATION` 均为代码判定 | done |
| RTM-06 | 上下文分层注入 | 本期保留现有运行时上下文（系统层 + 视图状态层 + 历史层） | done（沿用） |
| RTM-07 | 全链路 Trace；高频失败固化为代码 | 每轮消息保存最小脱敏摘要；失败固化为引擎校验而非 Prompt 堆叠 | done（最小版） |

## 2. 问题清单核销

### [ISSUE-01] 无工具回复误判完成

- **现象**：空白「未命名笔记」输入「帮我做一篇软考中项的详细指南」，助手仅回复承诺文本，无提案、无写入，却判完成。
- **修复**：`src/utils/docsAiAgentEngine.ts` 增加完成契约：生产意图要求 Proposal 证据；零工具时先以 `required` 纠正一轮，仍无证据返回 `COMPLETION_CONTRACT_VIOLATION`；只读工具成功 + 承诺文本不再算完成；`stopRequested` 且无提案同样失败；工具 `cancelled` outcome 直接走 cancelled 分支，不再以 `awaiting_confirmation` 收尾。
- **验证**：`node scripts/test-docs-ai-harness.mjs` 新增反例（只读成功后承诺文本 → 合同失败；纠正成功后 `toolChoice` 序列 `auto→required→auto` 不粘滞）全部 PASS（45 tests，exit 0）。

### [ISSUE-02] toolChoice 不可控

- **现象**：前端不能表达 `auto/required/none`，Rust 固定 `auto`。
- **修复**：TS 类型 `AiToolChoice`（[docsAi.ts](file:///F:/App%20Location/SelfWork/src/types/docsAi.ts)）、网关透传（[docsAiGateway.ts](file:///F:/App%20Location/SelfWork/src/services/docsAiGateway.ts)）、Rust `sanitize_tool_choice` 校验并下发（[protocol.rs](file:///F:/App%20Location/SelfWork/src-tauri/src/ai_gateway/protocol.rs)）。非法/null 回退 `auto`。
- **验证**：Rust 值级测试 `build_chat_payload_sanitizes_tool_choice_values` PASS（`cargo test ai_gateway` 36 passed，exit 0）。

### [ISSUE-03] tools 能力静默降级

- **现象**：Provider 拒绝 tools 后整包丢工具，仍可能以纯文本假成功；降级只经临时状态、终态即清空。
- **修复**：引擎收到 `degradedFeature==='tools'` 且无证据时直接 `CAPABILITY_DEGRADED_TOOLS` 硬失败；降级字段进入 `AgentRunResult` 与消息持久化；非错误态成功问答在消息列表渲染极简标签（[DocsAiMessageList.tsx](file:///F:/App%20Location/SelfWork/src/components/docs/ai/DocsAiMessageList.tsx)）。Rust 增加独立 `tool_choice` 能力位：先丢 `tool_choice`，再同类报错才丢 tools。
- **验证**：引擎降级用例 PASS；Rust `degrade_capability_drops_only_tool_choice_before_tools` PASS。

### [ISSUE-04] 无最小轨迹

- **现象**：无法复盘意图、工具、降级与合同失败。
- **修复**：`DocsAiTurnSummary` 保存 intent / 真实 `toolChoiceUsed` / model / 工具计数 / proposalIds / degradedFeature / errorCode / status；[docsAiStore.ts](file:///F:/App%20Location/SelfWork/src/services/docsAiStore.ts) 白名单清洗后持久化；引擎纠正历史统一回滚，避免重试双份 user 消息。
- **验证**：`pnpm check` exit 0（含 persistence 用例）；`openspec validate --strict` exit 0。

### [ISSUE-05] mock 测试盲区

- **现象**：mock 直接构造标准 `toolCalls`，绕过零工具与降级路径。
- **修复**：新增 5 条合同/分类器测试（承诺文本、只读成功反例、纠正不粘滞、降级硬失败、取消语义、中英分类对抗）；成功用例改用真实 `propose_doc_edits` 语义，不再以 `search_documents` 伪造 `proposalId+stopAgent`。
- **验证**：`node scripts/test-docs-ai-harness.mjs` → `ALL_PASSED (45 tests)` exit 0。

## 3. 实测证据（Measured，退码 0）

| 命令 | 结果 |
|---|---|
| `node scripts/test-docs-ai-harness.mjs` | ALL_PASSED (45 tests)，exit 0 |
| `pnpm exec tsc --noEmit` | exit 0 |
| `cargo test --manifest-path src-tauri/Cargo.toml ai_gateway --quiet` | 36 passed，exit 0 |
| `pnpm check` | exit 0（tsc + 全量 unit + capability graph + toolbar contract + Tailwind guard） |
| `openspec validate 2026-12-19-docs-ai-light-harness --strict` | valid，exit 0 |
| `git diff --check` | exit 0 |

> 已知非本轮噪声：测试输出中 `[DbCollections] Fallback to localStorage` 为既有非 Tauri 环境回退日志，不影响退码；`openspec validate --all --strict` 仍有 59 个历史变更失败，与本变更无关。

## 4. Why 对抗性审计（节选）

- **为何要求 Proposal 证据而非任意工具成功？** 截图场景证明：只读搜索成功后模型仍可输出承诺文本；放行任意成功等于把假成功后移一轮。
- **为何 `tool_choice` 单独降级？** Provider 拒绝 `tool_choice` 时整包丢 tools 会把可恢复参数错误放大为能力丧失；先降参数、再降能力符合最小损害。
- **为何分类词表进 L1？** Hook 内正则属 L4 硬编码，调词需改码且不可审计；L1 策略可独立演进，中英对抗用例锁定 FP/FN 边界。
- **为何纠正只一轮？** 无限纠偏会吞预算；一轮强制 + 硬失败符合「硬预算、优雅终止」。

## 5. 未完成与限制（不得冒充）

- Phase B–D 未施工：完整 IntentRouter、复合工具目录、PolicyGate、统一预算、完整 Trace Store、MCP 工具总线。
- 确定性生成轨道（模型直接输出 Markdown → 转块）未在本轮扩大，属 Phase B/C。
- 真实模型链路冒烟：已补测（2026-12-19，见 `smoke-record.md`）。`muse-ember-1.1` 与 `deepseek-v4.1-flash` 在 `tool_choice=auto` 下均真实调用 `propose_doc_edits`；注意 OpenCode Go 仅支持 `auto`，`required` 由网关降级为省略字段后重试。应用内完整点击验收仍待人工执行。
- 文本流双轨、能力探测延后。
