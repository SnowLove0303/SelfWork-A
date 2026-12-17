# Closure Report: Docs AI Harness Upgrade (`2026-12-17-docs-ai-harness-upgrade`)

- **Date**: 2026-12-17
- **Baseline**: `90cbe38` (tag `rollback-baseline-docs-ai-20261217`)
- **Implementation commit**: `3b574f8` (`feat(docs-ai): upgrade docs AI harness, persistence, inline review and rich UI`), pushed to `origin/main`
- **Scope**: Docs module, Docs AI services/engines/UI, AI Settings section only; additive SQLite schema v2 → v3. Mindmap/Tasks/Launcher/Compare untouched.
- **User authorization**: `/goal 执行` (Gate 1 Q-UPG-01..10 accepted).

---

## 1. 1:1 Requirement Traceability Matrix (REQ-UPG-01..11)

| 需求 | 实现落点 | 实测 / 验证证据 | 状态 |
| :--- | :--- | :--- | :--- |
| **REQ-UPG-01** 融合三项对标范式 | `proposal.md`/`design.md` 裁决表；L0–L4 分层模块：Rust `ai_gateway/{mod,protocol,transport,credentials,persistence}.rs`；L1 `docsAiPolicies.ts`/`docsAiCatalog.ts`；L2 `docsAiContextEngine.ts`/`docsAiArgsEngine.ts`/`docsAiCitationEngine.ts`/`docRetrievalEngine.ts`；L3 `docsAiPersistence.ts`/`docsAiProposalStore.ts`/`docsAiToolExecutors.ts`；L4 `DocsAiMarkdown.tsx`/`useDocsAiConversation.ts` 等 | `pnpm check` exit 0；`pnpm build` exit 0；`verify-docs-ai` PASS；独立 OrthoAudit APPROVED | 完成 |
| **REQ-UPG-02** 真实可用性优先 | Rust 增量 UTF-8 解码、取消安全分片读取、SSE/非流式工具参数聚合、429/408/5xx/网络/超时重试退避、上下文溢出分类、能力降级；`docsAiGateway.ts` 新事件/错误映射；`docsAiAgentEngine.ts` 注入式重试策略 | `cargo test` 75 passed/0 failed（含本地 mock HTTP SSE 分片中文/emoji、分片工具参数、非流式对象参数、503/429 重试、400/401 不重试、取消、溢出、降级、OpenCode 头作用域、配置迁移、持久化与脱敏）；历史真实 OpenCode Go 冒烟：`/models` 200（count=2），流式 delta=4、finish=stop、tokens=147 无 Key 泄露，`max_tokens=64` 返回 `finishReason=length`（见第 4 节说明） | 完成 |
| **REQ-UPG-03** 富交互与结果呈现 | `DocsAiMarkdown.tsx`（markdown-it + highlight.js + KaTeX + DOMPurify）、`DocsAiMessageList.tsx`（步骤/推理分组折叠）、逐消息复制/重试/重新生成、telemetry 条 | `verify-docs-ai` E2E 断言表格/代码/KaTeX/XSS 净化/`citationLinkCount>=2`/引用点击跳转高亮/逐消息 copy 与 retry；`test-docs-ai-harness` 35 PASS | 完成 |
| **REQ-UPG-04** Notion 式文档内联 AI 闭环 | `useDocsAiInlineReview.ts` + `DocsAiInlineReview.tsx`（选区动作、流式预览、接受/丢弃/重试/撤销）；`docsAiSlashGeneration.ts`（`/ai` 结构化块生成提案并确认） | `verify-docs-ai` E2E 覆盖行内审阅预览/接受/丢弃/再试/撤销及 `/ai` 生成插入确认；`pnpm check` 单测全绿 | 完成 |
| **REQ-UPG-05** Harness 级 Agent 执行底座 | `docsAiContextEngine.ts`（token 估算/遥测/工具结果裁剪/确定性压实/溢出检测/历史配对净化）；`docsAiAgentEngine.ts`（重试退避、可取消 sleep、溢出压缩恢复、部分输出后不重试、显式 `retryable:false` 抑制重试、usage/finishReason）；`docsAiConversationStream.ts`（单 system 合并、transport 重试预算保护）；`docsAiPersistence.ts` + `docsAiStore.ts`（运行态会话历史恢复）；`/compact` | `test-docs-ai-harness` 35 PASS（含 `mergeContextSummaries`/单摘要 system、reasoning 后失败不重试、stream adapter 集成抑制双层重试、desktop hydration 排序与 cap、并发 undo 锁）；`test-docs-ai-engines` 32 PASS；`test-docs-ai-tools-and-capacity` 3 PASS | 完成 |
| **REQ-UPG-06** 文档/内容定位与受控编辑工具 | `docsAiToolExecutors.ts`、`docsAiEditProposal.ts`、`docsAiTools.ts` 兼容 barrel；`docsAiArgsEngine.ts` 通用别名/强制转换/修复；`docRetrievalEngine.ts` 标题感知分块排序 + `docSearchEngine.ts` 扩展；风险聚合（任一高风险即高风险） | `test-docs-ai-engines` 32 PASS；`test-docs-ai-harness` 参数修复/风险/检索/搜索排序测试 PASS；`test-docs-ai-tools-and-capacity`（工具执行/容量/80 文档搜索/250 块文档）PASS；Rust/TS 工具越界与拒绝零变更断言 | 完成 |
| **REQ-UPG-07** 上下文与检索增强 + 引用溯源 | 小文档自动上下文（`docsAiCatalog.ts`/`docsAiRuntimeContext.ts`）；`docRetrievalEngine.ts` 结构化来源；`docsAiCitationEngine.ts` 提取/校验 `swdoc://`；`DocsAiMarkdown.tsx` 可点击引用与无效标记 | `test-docs-ai-harness` 引用大写 scheme/校验/排序/裁剪测试 PASS；`verify-docs-ai` E2E 大小写引用渲染（>=2 链接）、点击定位 `#block-b_sel.ring-2`、无效引用锚点 `defaultPrevented===true` | 完成 |
| **REQ-UPG-08** 安全可控写入与治理持久化 | Rust `persistence.rs` SQLite v3 `docs_ai_proposals`/`docs_ai_state` 与 `ai_store_load/put/delete/clear`（排序 DESC、cap、kind 白名单、载荷大小上限、存储 Key 泄露拒绝）；`docsAiPersistence.ts` desktop 写穿/异步补齐 + localStorage 镜像；`docsAiProposalStore.ts` 注册表 trim/撤销并发锁；配置迁移 `docs_ai_policy_v2_migrated`；DPAPI + `redact_secret` | `cargo test` 75 PASS（含加密/迁移/脱敏/持久化排序 cap 与泄露拒绝）；`test-docs-ai-harness` 持久化排序 cap/trim/undo 并发锁 PASS；`verify-docs-ai` E2E 断言 body/innerHTML/localStorage 无 TEST_SECRET 泄露、legacy auto-apply 迁移与提案重载后状态保留 | 完成 |
| **REQ-UPG-09** 配置、模型能力与诊断体验 | `AiSettingsSection.tsx` 自定义指令/技能模板/模型 hints/自动应用显式 opt-in 警示/连接测试脱敏；`DocsAiPanel`/hook 发前检查缺 Key/缺模型并给直达设置动作；`DocsAiErrorCard.tsx` 可执行错误卡；`docsAiPolicies.ts` 错误动作 hints | `verify-docs-ai` E2E 覆盖设置默认自动应用关闭与警示、custom 预设隐藏空推荐按钮、按推荐填充模型、保存后 Key 不回填、连接测试、`ai-no-key-notice`/`ai-no-model-notice`/错误卡打开设置与恢复；Rust 能力降级测试 PASS | 完成 |
| **REQ-UPG-10** 架构健康与真实验证体系 | 拆分原 >50KB 巨石：`ai_gateway.rs` → `ai_gateway/*`；`DocsAiPanel.tsx` → 容器/组件/hooks；`docsAiTools.ts` → 4 个 L3 服务 + barrel。当前 `src/components/docs/ai/*` 最大 `useDocsAiConversation.ts` 42,702 bytes（<50KB），其余 <=20.4KB | `cargo test` 75 PASS；harness 35 PASS；engines 32 PASS；tools/capacity 3 PASS；`pnpm check` exit 0；`pnpm build` exit 0；`verify:docs` exit 0（immediateLongMounted 116 / fullLongCount 240）；`verify:geometry` 26/26 PASS；`verify-docs-ai` PASS；独立 OrthoAudit 10 findings 全清并 APPROVED | 完成 |
| **REQ-UPG-11** 交付验收与发布 | NSIS 打包 + 覆盖安装两处可执行文件 + 提交推送 `origin/main` | `pnpm tauri build --bundles nsis` exit 0；安装器 `玄枢_1.1.0_x64-setup.exe` 21,737,704 bytes；release 与两处安装 exe 均 26,419,200 bytes / 2026-12-17 17:56:57 / SHA-256 `DB4ED513C7484CB6EF0B9B245CB91F6160B417DC5A9232B15B04C7C567DB323F`；已启动验证进程存活；实现 commit `3b574f8` 已推送，`git ls-remote origin refs/heads/main` 匹配 | 完成 |

---

## 2. ISSUE-01..17 清零对照

| 问题 | 根因修复摘要 | 验证证据 | 状态 |
| :--- | :--- | :--- | :--- |
| **ISSUE-01** 真实协议/工具缺陷缺本地验证 | 拆分 Rust 网关并补本地 mock HTTP 集成测试；`docsAiGateway.ts` 事件/错误映射 | `cargo test` 75 PASS；历史真实 OpenCode Go 冒烟通过 | 清零 |
| **ISSUE-02** UTF-8 乱码与取消竞态 | 增量 UTF-8 解码器 + 取消安全 pinned 分片读取；前端 runId 守卫 | Rust UTF-8/取消测试；`verify-docs-ai` stop+resend 竞态 E2E PASS | 清零 |
| **ISSUE-03** 429/5xx/网络无重试 | 传输层有界指数退避 + Agent 层注入式重试策略 + `retryable:false` 抑制无效重试 | Rust 重试/取消测试；harness 重试集成测试 35 PASS | 清零 |
| **ISSUE-04** 上下文预算/裁剪/压实缺失 | `docsAiContextEngine.ts` 全套 + `streamDocsAiModelTurn` 单 system + `/compact` UI | harness 上下文/摘要合并测试；engines 32 PASS；`verify-docs-ai` compact/telemetry E2E | 清零 |
| **ISSUE-05** 会话重开上下文丢失 | `docsAiPersistence.ts` runtime state + `docsAiStore.ts` desktop hydration + 历史净化 | harness hydration 排序/cap；`verify-docs-ai` 刷新持久化断言 | 清零 |
| **ISSUE-06** 工具参数严格导致整轮失败 | `docsAiArgsEngine.ts` 别名/强制转换/单对象/JSON 字符串/内容别名/块对象修复 + 可纠正字段级错误 | harness 6 组参数测试 + engines 工具执行测试 PASS | 清零 |
| **ISSUE-07** 工具与定位能力不足/无溯源 | 工具元数据分层/技能模板；检索分块排序；引用引擎；编辑风险聚合 | engines/harness/tools 单测；`verify-docs-ai` 引用与编辑提案 E2E | 清零 |
| **ISSUE-08** autoApply 静默落盘/提案重启丢失 | 一次性配置迁移重置旧 `autoApplyLowRisk:true` → `false`；SQLite v3 + localStorage 镜像；提案/决策/撤销持久化 | cargo 迁移/持久化测试；harness 持久化与 undo 并发锁；E2E 重载后提案保留 | 清零 |
| **ISSUE-09** 纯文本界面 | `DocsAiMarkdown.tsx` 安全 Markdown/表格/代码/KaTeX；分组折叠、逐消息复制/重试 | `verify-docs-ai` 富文本/XSS/copy/retry E2E PASS | 清零 |
| **ISSUE-10** 无 Notion 式行内审阅/`/ai` | `useDocsAiInlineReview.ts` + `DocsAiInlineReview.tsx`；`docsAiSlashGeneration.ts` | `verify-docs-ai` 行内预览/接受/丢弃/再试/撤销与 `/ai` E2E PASS | 清零 |
| **ISSUE-11** 上下文/检索偏浅、无引用锚点 | 小文档自动上下文 + 标题感知检索 + `swdoc://` 引用校验与点击导航 | harness 引用大小写/校验；E2E 引用跳转高亮 PASS | 清零 |
| **ISSUE-12** 配置/错误体验断点 | 发前缺 Key/缺模型检查与直达设置动作；错误卡动作提示；自定义指令/技能模板/模型 hints | `verify-docs-ai` 设置与 preflight/error card E2E PASS；`AiSettingsSection` custom 隐藏空推荐按钮 E2E PASS | 清零 |
| **ISSUE-13** 截断/非流式工具参数/进度缺失 | Rust 非流式与对象型工具参数归一 + 工具进度；`finishReason=length` 截断标记与 UI 提示 | Rust mock HTTP 测试；`verify-docs-ai` 截断 E2E PASS | 清零 |
| **ISSUE-14** 关键模块巨石 | `ai_gateway` 拆分 5 模块；`DocsAiPanel` 拆为组件/hooks；`docsAiTools` 拆为 L3 服务 + barrel；`useDocsAiConversation.ts` 42.7KB；`src/components/docs/ai/*` 最大 <=42.7KB | 文件大小检查；`pnpm check`/`build`/各 verify 全绿 | 清零 |
| **ISSUE-15** 缺技能/权限分级/工具治理 | `DOCS_AI_TOOL_META` 读写/提案分层与风险、`DOCS_AI_SKILL_TEMPLATES` L1 模板、工具执行器统一错误/摘要/审计 | harness 策略/技能/工具元数据测试；tools/capacity 测试；E2E 设置模板应用 | 清零 |
| **ISSUE-16** 取消/重试并发一致性缺验证 | `chatRunIdRef` + `isCurrentRun/isCancelledRun` 全 await 检查点 + finally runId 守卫；`useDocsAiInlineReview` 取消代际；`useDocsAiProposalActions` 同步 busyRef；`undoAppliedProposal` applying 锁 | harness 并发 undo/stream 集成测试；`verify-docs-ai` 停止后立即重发竞态 E2E（新流保持 streaming、stop 按钮、块不变）PASS | 清零 |
| **ISSUE-17** OpenCode Go 目标模型能力未实测 | 能力降级事件与参数重试探测（`protocol/transport`）；模型 hints（`muse-ember-1.1`）；历史真实 OpenCode Go 冒烟记录 | Rust 降级测试 PASS；历史冒烟：models 200 count=2、stream delta=4 finish=stop tokens=147 无 Key 泄露、max_tokens=64 finishReason=length（最终轮未重跑，见第 4 节） | 清零 |

---

## 3. 独立 OrthoAudit 复审

- **Reviewer**: `637ff82f-b9a2-4a8a-9ad9-120aa5babc2f` (read-only review)
- **First pass**: `CHANGES_REQUESTED` — 10 findings。
- **修复结果**:
  1. Hydration 排序/淘汰：Rust `ORDER BY updated_at DESC, id DESC LIMIT ?1`；TS `docsAiPersistence.ts` 降序后切片；`docsAiProposalStore.ts` trim 最小 `updatedAt` 并通知订阅者；`docsAiStore.ts` 启动 hydrate runtime states。✅
  2. 巨石拆分：`useDocsAiConversation.ts` 42,702 bytes；其余 `src/components/docs/ai/*` <=20.4 KB；保留 re-exports 与所有 testids。✅
  3. 取消/重发竞态：`chatRunIdRef`/`isCurrentRun`/`isCancelledRun` 覆盖 prompt/slash/onEvent/model/tool/await 后/finally；reset/load session 清理瞬态 refs 与 buffer。✅
  4. Cargo `dead_code` 告警：`transport.rs` `.with_delay(500)` 调用。✅
  5. `undoAppliedProposal` 并发锁：`applyingProposalIds` + try/finally；UI `busyRef` 同步防重。✅
  6. `startInlineReview` 跨 `resolveConfig` 取消：`inlineStartSeqRef` + `inlineCancelRef` 双检。✅
  7. 推理部分输出后重试 / transport-agent 双层重试：`docsAiAgentEngine.ts` `streamedAny` 标记 `onReasoning`/`onToolProgress`；`normalizeThrownError` 保留显式 `retryable===false` 为内部 `nonRetryable`，重试条件 `!error.nonRetryable &&`，并输出净化后的 `publicError`（不泄漏内部标记）。✅
  8. 上下文摘要合并/单 system：`mergeContextSummaries` + `compactMessages` 合并单条 `[历史上下文摘要]`；`streamDocsAiModelTurn` 合并全部 system 消息为单条。✅
  9. UI 边界：`DocsAiMarkdown.tsx` 大小写不敏感 scheme 匹配、先拦截 `a[data-citation-invalid="1"]` 并 `preventDefault`；`validateDocsAiCitations` 小写化预检；`AiSettingsSection.tsx` 推荐按钮仅非空时渲染。✅
  10. 测试补齐：`test-docs-ai-harness.mjs` 新增 desktop hydration 排序/cap、registry trim、并发 undo、摘要合并与单 system、reasoning 抑制重试、stream 集成抑制 agent 重试、引用大写校验；`verify-docs-ai.mjs` 新增 custom 预设空推荐按钮隐藏、停止后立即重发竞态、大写引用链接、无效引用点击默认行为阻止。✅
- **Final verdict**: `APPROVED` — 所有 10 项 findings 清除，无剩余 blocker。

### Why 对抗性审计要点

- **持久化顺序 vs 淘汰**：若只在读取端排序但切片在排序前，或 trim 按插入顺序，会导致最新提案/状态被误淘汰；已用 125→120、25→20 与 121 条 trim 测试锁死。
- **双层重试放大**：Rust transport 重试 + Agent 重试相乘可达 9 次；现已由 `retry` 事件 + `retryable:false` + agent `nonRetryable` 抑制，集成测试断言 `streamChatCalls===1`、`sleeps===0`。
- **旧 run 回写新状态**：handleStop 后立即重发时旧 run 晚到 settle 曾覆盖 `isStreaming/refs`；已由 runId 与 finally 守卫 + 迟到取消 E2E 锁死。
- **引用大小写与恶意/无效链接**：uppercase `SWDOC://` 曾漏解析为普通外链，invalid 锚点点击曾可能触发默认导航；已分别修复并由 E2E `citationLinkCount>=2` 与 `defaultPrevented===true` 验证。
- **密钥边界**：Key 仅走 DPAPI；Rust 错误 `redact_secret`；持久化写入拒绝包含存储 Key 的载荷；E2E 断言 body/innerHTML/localStorage 无 Key 泄漏。

---

## 4. 实测命令与交付证据

**最终轮实测（修复后重跑）**
- `cargo test --manifest-path src-tauri/Cargo.toml --quiet` → `test result: ok. 75 passed; 0 failed`，exit 0。
- `node scripts/test-docs-ai-harness.mjs` → `ALL_PASSED (35 tests)`，exit 0。
- `node scripts/test-docs-ai-engines.mjs` → `ALL_PASSED (32 tests)`，exit 0。
- `node scripts/test-docs-ai-tools-and-capacity.mjs` → `ALL_PASSED (3 tests)`，exit 0（既有 Tauri 外 localStorage fallback 无害日志）。
- `pnpm exec tsc --noEmit` → exit 0。
- `pnpm check` → exit 0（tsc + 全量 unit（含 35 harness）+ 静态守卫：capability graph 12 domains/38 ops/24 MCP tools/130/136 MindMapView handlers, 0 unmapped；responsive toolbar 113 files 0 violations；tailwind opacity 227 files 0 violations）。
- `pnpm build` → exit 0（Vite built ~25.79s）。
- `pnpm run verify:docs` → exit 0（`PASS: verify-docs-switching CDP probe succeeded: {"immediateLongMounted":116,"fullLongCount":240}`）。
- `pnpm run verify:geometry` → exit 0（`PASSED (26/26 probes, 0 overflow, all right gutters conserved)`）。
- `node scripts/verify-docs-ai.mjs` → `PASS: verify-docs-ai CDP E2E succeeded: {"sessionCountAfterReload":3,"auditCount":13,"createdPageId":"page_1797501214364_19_0pzq"}`，exit 0。覆盖既有 0–10 段及新增：custom 预设隐藏推荐按钮、停止后立即重发竞态、大写 `SWDOC://` 引用渲染、无效引用点击 `defaultPrevented`、富文本/XSS/引用导航/复制/重试/截断/错误卡/compact/行内审阅/无模型预检/重载持久化/会话审计/密钥泄漏检查。
- `openspec validate 2026-12-17-docs-ai-harness-upgrade --strict` → `Change '2026-12-17-docs-ai-harness-upgrade' is valid`，exit 0。

**OpenSpec 全量校验限制说明（诚实记录）**
- `openspec validate --all --strict` → exit 1，`Totals: 80 passed, 58 failed (138 items)`。所有失败均为仓库既有旧 change（如 `change/universal-dynamic-launcher-workbench`、`change/window-and-ui-responsive-adaptation` 等缺少 delta sections），与本次 `2026-12-17-docs-ai-harness-upgrade` 无关；本次 change 单独 `--strict` 校验通过（exit 0）。不修改历史 change 以保持范围隔离。

**构建与安装**
- `pnpm tauri build --bundles nsis` → exit 0；release exe `src-tauri/target/release/selfwork-desktop.exe` 26,419,200 bytes / 2026-12-17 17:56:57；NSIS 安装器 `src-tauri/target/release/bundle/nsis/玄枢_1.1.0_x64-setup.exe` 21,737,704 bytes（20.73 MiB）/ 2026-12-17 17:56:57。
- 覆盖安装路径（停止旧进程后复制并启动验证）：
  - `F:\App Location\SelfWork\玄枢.exe` — 26,419,200 bytes，SHA-256 `DB4ED513C7484CB6EF0B9B245CB91F6160B417DC5A9232B15B04C7C567DB323F`
  - `C:\Users\Administrator\AppData\Local\玄枢\selfwork-desktop.exe` — 26,419,200 bytes，SHA-256 同上
  - 启动验证：进程 `玄枢`（PID 7020）从 `F:\App Location\SelfWork\玄枢.exe` 存活运行。
- Git：实现提交 `3b574f8` 已推送 `origin/main`；`git ls-remote origin refs/heads/main` 返回 `3b574f87c76676e97f746b03a6c7c85306ff1f98`；提交内容未包含 exe/db/key/log 二进制或密钥。closure report 与 tasks 收尾随后续 docs commit 推送。

**真实 Provider 冒烟（历史实测记录，最终轮未重跑）**
- 本轮前期使用本机已存 OpenCode Go 配置（不打印/不落盘 Key）完成真实冒烟：`/models` HTTP 200（返回 2 个模型），流式对话收到 4 个 delta、`finishReason=stop`、`tokens=147`，输出与日志无 Key 泄露；设置 `max_tokens=64` 时正确返回 `finishReason=length`。
- 说明：该冒烟在本轮最终若干修复（含 `docsAiAgentEngine` 重试标记、`AiSettingsSection` 推荐按钮条件渲染、`DocsAiMarkdown` 引用大小写/点击拦截）之前执行；最终轮为避免读取/暴露真实凭据，未重新发起真实网络请求，改以 Rust 本地 mock HTTP 集成测试（75 项）+ node 35 项 harness + 完整 CDP E2E 覆盖回归路径。此为已知验证边界，非伪造通过。

---

## 5. 交付清单与仓库状态

- **Spec/台账**: `openspec/raw-requirements/REQ-20261217-docs-ai-harness-upgrade.md`；`openspec/changes/2026-12-17-docs-ai-harness-upgrade/{proposal.md,design.md,tasks.md,specs/docs-ai-assistant/spec.md,closure-report.md}`
- **Rust**: `src-tauri/src/ai_gateway/{mod,protocol,transport,credentials,persistence}.rs`；`db_migrations.rs`；`lib.rs`
- **L1/L2**: `src/components/docs/ai/docsAiPolicies.ts`, `docsAiCatalog.ts`；`src/utils/{docsAiContextEngine,docsAiArgsEngine,docsAiCitationEngine,docRetrievalEngine,docsAiAgentEngine,docSearchEngine}.ts`
- **L3**: `src/services/{docsAiRuntimeContext,docsAiEditProposal,docsAiProposalStore,docsAiPersistence,docsAiToolExecutors,docsAiTools,docsAiStore,docsAiGateway}.ts`
- **L4**: `src/components/docs/ai/{useDocsAiConversation,useDocsAiInlineReview,useDocsAiProposalActions,docsAiSlashGeneration,docsAiAgentEventProjection,docsAiConversationHelpers,docsAiConversationStream,DocsAiMarkdown,DocsAiMessageList,DocsAiProposalCard,DocsAiComposer,DocsAiErrorCard,DocsAiContextBar,DocsAiInlineReview,DocsAiPanel}.tsx/.ts`；`src/components/DocsView.tsx`；`src/components/docs/editor/BlockEditor.tsx`；`src/components/settings/AiSettingsSection.tsx`；`src/types/docsAi.ts`
- **Tests**: `scripts/test-docs-ai-harness.mjs`；`scripts/test-docs-ai-engines.mjs`；`scripts/test-docs-ai-tools-and-capacity.mjs`；`scripts/verify-docs-ai.mjs`；`package.json`（`test:unit` 注册 harness）
- **Installer/安装位置**: 见第 4 节。
- **产出位置合规**: 所有项目交付物均位于 `F:\App Location\SelfWork` 项目目录，无交付物写入 `.gemini/.../brain` 或 thread 目录；未提交任何构建产物或密钥。

## 6. 后续扩展位（本轮未纳入，按 Q-UPG-01/07/08 决策）

- 可刷新 AI 摘要块、文档表格 AI Autofill。
- 联网搜索/网页抓取、长期记忆、多子智能体/自动触发。
- Mermaid 图表渲染（当前 Markdown 表格/代码/KaTeX 已覆盖）。
