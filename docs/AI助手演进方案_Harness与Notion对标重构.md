# 玄枢（SelfWork）AI 助手演进方案：Harness 底座 + Notion AI 体验重构

> **文档定位**：架构研判与详细演进方案（供审阅与立项决策，暂不涉及源码改动）。  
> **工程基线**：遵循 [AGENTS.md](../AGENTS.md) 的 `L0–L4` 分层架构、Class A–D 源码改动红绿灯边界与 `Ps-openspec` 双门禁流程。  
> **核心策略**：**保留并复用**现有稳定的安全网关（Rust DPAPI + SSE + SQLite）与事务提案/撤回底座，**分三期**将当前的“Docs 侧栏聊天框”升级为“**Notion 级编辑器原生体验 + Harness 级全局多模块智能体**”。

---

## 一、 现有资产与差距基线（保留什么、改什么）

### 1.1 值得保留的优质底座
- **Rust 安全网关与持久化**：[src-tauri/src/ai_gateway/](../src-tauri/src/ai_gateway/mod.rs) 已具备 Windows DPAPI 密钥存储、增量 UTF-8 解码、SSE/非流式工具参数聚合、429/5xx 指数退避重试及 SQLite v3 提案/会话存储。
- **L2 纯引擎与事务护栏**：[docsAiAgentEngine.ts](../src/utils/docsAiAgentEngine.ts) 的循环熔断/取消守卫、[docsAiArgsEngine.ts](../src/utils/docsAiArgsEngine.ts) 的参数自愈，以及 [docsAiProposalStore.ts](../src/services/docsAiProposalStore.ts) 的“提案预览 → 快照应用 → 一键撤回”机制。
- **自有 MCP 资产**：[mcp-server/](../mcp-server/README.md) 已实现 12 个能力域、38 个原子操作与 24 个 MindMap MCP 工具，并支持本地 HTTP/stdio 与 SQLite WAL 兜底。

### 1.2 急需补齐的核心短板
| 维度 | 现状问题（代码事实） | 社区成熟标杆 | 改造方向 |
| :--- | :--- | :--- | :--- |
| **交互形态** | `DocsAiPanel` 悬浮遮挡正文；`/ai` 与选区改写被迫跳转侧栏或窄浮窗；380px 窄栏难审阅长 Diff | BlockNote `@blocknote/xl-ai` / Tiptap AI | Dock 停靠 + ProseMirror `Decoration` 原位预览 + 宽屏 Diff 抽屉 |
| **覆盖范围** | 仅 Docs 可用；`TableDatabaseView`、MindMap、Tasks、Compare、全局工作台完全无 AI | AFFiNE Copilot / AppFlowy AI | 全局 `Ctrl/Cmd+K` 入口 + 跨模块上下文继承 + 多维表 AI Autofill |
| **工具生态** | 仅 6 个 Docs 工具；`mcp-server` 与应用内 AI 完全割裂 | OpenCode / Goose / Cherry Studio | 应用内内置 **MCP Client**，打通自有 MindMap MCP 与外部 MCP |
| **知识检索** | 每次 `search_documents` 顺序加载最多 80 篇文档块再正则打分 | SiYuan / Obsidian (`SQLite FTS5`) | Rust SQLite 层建块级 **FTS5（BM25）** 增量索引，可选叠加轻量向量 |
| **上下文治理** | `compactMessages` 仅做字符串截断拼接，长程任务易失忆 | OpenCode / `dsh` 语义 Compaction | 轻量模型语义摘要 + 工具输出按需裁剪双层压缩 |
| **模型协议** | 仅支持 OpenAI `/chat/completions`，无强弱模型分层 | AppFlowy `AIManager` / Cherry Studio | 多协议适配（OpenAI / Anthropic / Gemini / Ollama）+ 多 Profile 分流 |

---

## 二、 总体目标架构（对齐 L0–L4 分层）

```mermaid
flowchart TB
    subgraph L4["L4 表现与交互层（多入口、零遮挡、原位预览）"]
        GlobalCmd["全局命令面板 (Ctrl/Cmd+K)"]
        InlinePM["Milkdown / ProseMirror 原位 AI<br/>(Decoration 预览 + Accept/Discard/Try Again)"]
        DockedPanel["Docs Docked 侧栏 + 宽屏 Diff 抽屉"]
        TableAutofill["TableDatabaseView AI 列填充"]
    end

    subgraph L3["L3 服务与协议适配层（ACL / 网关 / MCP）"]
        Gateway["Rust ai_gateway<br/>(OpenAI / Anthropic / Gemini / Ollama + Profile 路由)"]
        McpClient["内置 MCP Client<br/>(连接自有 mcp-server 与外部 MCP)"]
        FtsIndex["Rust SQLite FTS5 块级检索引擎"]
        ModuleBus["跨模块工具执行器<br/>(Docs / TableDB / MindMap / Tasks / Compare)"]
    end

    subgraph L2["L2 纯核心引擎层（无业务硬编码）"]
        HarnessLoop["Agent Harness 循环<br/>(Plan → Execute → Verify + 权限拦截)"]
        SemanticCompact["双层 Compaction 引擎<br/>(工具裁剪 + 语义摘要)"]
        DiffEngine["Schema-Safe 块级 Diff 与 Slice 转换"]
    end

    subgraph L1["L1 声明式策略与数据层"]
        SkillReg["可插拔 Skill 目录 (按需加载)"]
        PermRules["工具级权限策略 (allow / ask / deny)"]
        Profiles["多模型 Profile (主力模型 + 轻量工具模型)"]
    end

    L4 --> L2
    L2 --> L3
    L1 -.->|策略注入| L2
    L1 -.->|路由与凭据| L3
```

---

## 三、 分期演进路线（P0 → P1 → P2）

### Phase 0（P0）：Notion 式文档原生体验闭环
> **目标**：把当前最影响体感的“遮挡、割裂、看不清、多维表盲视”问题彻底解决，让 Docs 内 AI 真正顺手。

#### 1. Non-Blocking Dock + 宽屏 Diff 审阅抽屉
- **侧栏 Dock 化**：将 [DocsAiPanel.tsx](../src/components/docs/ai/DocsAiPanel.tsx) 从 `absolute` 悬浮浮层改为 flex 停靠面板（可直接合流工作区现有的 `2026-12-19-docs-toolbar-context-ai-dock` 需求），打开 AI 时正文自动 reflow，零遮挡。
- **宽屏 Diff / 工件抽屉**：当 `DocsAiProposalCard` 的变更块数超过阈值（如 `>= 3` 块或包含大表格/长文本）时，支持一键在编辑器中央/右侧展开宽屏并排 Diff 视图（Before vs After），支持按块勾选部分应用或整单应用。

#### 2. ProseMirror 原生行内 `/ai` 与流式预览（对标 BlockNote / Tiptap）
- **当前痛点**：[MilkdownDocSurface.tsx](../src/components/docs/editor/MilkdownDocSurface.tsx#L514-L536) 触发 `/ai` 后清空行并跳转到右侧面板。
- **目标交互**：
  1. 光标处输入 `/ai` 或选中文本点 `Ask AI`，直接在编辑器锚点下方弹出轻量 **Inline AI Prompt 浮条**（带快捷动作胶囊：润色、精简、扩写、翻译、纠错、生成表格/待办）。
  2. 提交后，在 ProseMirror 中通过 `Plugin` + `DecorationSet` 渲染 **AI Caret 与半透明流式预览块**（`Slice` 级别安全渲染），**不写入编辑器 Undo 历史栈**。
  3. 生成完毕后原地出现 `Accept (Enter)` / `Discard (Esc)` / `Try Again` / `Continue in Panel` 浮条：
     - `Accept`：提交单次原子 Transaction 落盘，进版本历史与 Undo 栈。
     - `Discard`：销毁临时 Decoration，原文 0 污染。

#### 3. Docs 多维表（`TableDatabaseView`）AI 能力与“可刷新 AI 摘要块”
- **多维表读写与 AI Autofill**：
  - 在 [docsAiToolExecutors.ts](../src/services/docsAiToolExecutors.ts) 中新增多维表工具（`query_database`、`propose_database_autofill`、`propose_database_rows`），使 AI 能读取 [TableDatabaseView.tsx](../src/components/docs/database/TableDatabaseView.tsx) 的列 Schema 与行数据。
  - 在表头列菜单增加 `AI 自动填充`（按列配置提示词，如“根据正文列生成一句话摘要 / 自动分类 / 提取待办”），批量流式生成后经提案预览确认写回。
- **可刷新 AI 摘要块（Refreshable AI Block）**：
  - 新增一种结构化块类型（`ai_summary`），记录源范围（当前页/指定标题节）与内容签名（`sourceSignature`）。
  - 源文修改导致签名变化时，块右上角轻提示“源文已更新 · 点击刷新”，一键重算摘要并支持转成普通文本块固定。

---

### Phase 1（P1）：SelfWork 全局工作台 Harness 与生态打通
> **目标**：打破“AI 只能在 Docs 里用”的孤岛，复用自有 `mcp-server` 并接入真实本地索引与语义压缩。

#### 1. 全局 AI 命令入口（`Ctrl/Cmd+K` / `Alt+Space`）
- 在 `App.tsx` 顶层挂载全局可唤醒 AI 面板/命令栏，自动感知当前活跃视图（**Docs / MindMap / Tasks / Compare / Launcher**）并注入轻量上下文摘要。
- 支持跨模块联动指令，例如：
  - *“把这篇技术方案拆成待办放到 Tasks 里，并生成一份思维导图”*
  - *“对比 Compare 左右两栏的差异，在 Docs 里写一份变更说明”*

#### 2. 内置 MCP Client + 跨模块工具总线
- **Tauri Rust / TS MCP Client（L3）**：实现标准 JSON-RPC 2.0 MCP Client（支持 `stdio` 子进程与 `Streamable HTTP / SSE`），在设置页 `MCP` 区块统一管理已挂载的 MCP Server。
- **默认内置挂载自有脑图引擎**：直接连接项目内的 [mcp-server/index.ts](../mcp-server/index.ts)，让应用内 AI 立即拥有 24 个 MindMap 工具（建图、批量增删改节点、布局切换、快照对比与回滚），**零重复造轮子**。
- **补充跨模块原子工具**：
  - **Docs 增强**：`read_documents_batch`（单步多页摘要读取）、`manage_doc_metadata`（标签/分区/反链查询）。
  - **Tasks 工具**：`list_tasks`、`propose_task_mutations`（创建/流转状态/拆解子任务）。
  - **Compare 工具**：`read_compare_diff`（只读获取当前双栏比对文本与差异锚点）。
  - **外部 MCP 扩展**：用户可自行接入联网搜索（Fetch/Search）、本地文件系统或数据库 MCP。

#### 3. Rust SQLite FTS5 全库增量索引（替代 80 页内存扫描）
- 在 `src-tauri/src/db_migrations.rs` 新增 `docs_fts`（SQLite FTS5 虚表，采用 `unicode61` 分词器，按文档标题 + 块级标题路径 + 块正文存储）。
- 文档保存/删除时同步触发增量更新；`search_documents` 直接走 FTS5 `BM25` 排序并回表取精确 `blockId` 与 `headingPath`，消除 `maxBodySearchPages: 80` 限制，搜索延迟从百毫秒/秒级降至几毫秒，且支持全库任意规模文档。
- *可选增强*：预留 `embedding` 接口位（L1 配置开启本地 Ollama embedding 或兼容 `/embeddings` 接口时，在 FTS5 初筛 Top-50 基础上做混合重排）。

#### 4. 真·语义 Compaction（替代纯字符串截断）
- 保留 [docsAiContextEngine.ts](../src/utils/docsAiContextEngine.ts) 的确定性裁剪作为第一道防线（清理过旧的冗长 Tool Output）。
- 新增**语义摘要压缩（第二道防线）**：当上下文达到 `compactTriggerRatio` 或触发 `CONTEXT_WINDOW_EXCEEDED` / 手动 `/compact` 时，调用配置的轻量模型将早期轮次压缩为结构化状态摘要：
  - `已确认目标与约束`
  - `已获取的关键实体 ID（pageId / blockId / taskId / mindmapId）`
  - `已执行且不可逆/已确认的变更`
  - `剩余待办步骤`

---

### Phase 2（P2）：Agent 工程化、多协议与安全治理
> **目标**：补齐成熟 Harness（OpenCode / `dsh` / Cherry Studio）的高可靠内核特性。

#### 1. 多协议网关与强弱模型 Profile 分层
- 在 [src-tauri/src/ai_gateway/](../src-tauri/src/ai_gateway/mod.rs) 中将协议适配器抽象为 Trait（`OpenAiChatAdapter`、`OpenAiResponsesAdapter`、`AnthropicMessagesAdapter`、`GeminiNativeAdapter`），原生支持 OpenAI、Anthropic、Gemini、DeepSeek、Ollama 及 OpenCode Go。
- **多 Profile 配置**：支持保存多个配置档案并区分角色：
  - `Primary Model`：主对话、复杂规划与工具调用。
  - `Utility Model`：后台语义 Compaction、行内快速改写、会话标题生成、多维表批量填充（降本提速）。

#### 2. 工具级权限门禁（`allow / ask / deny`）
- 参考 OpenCode 的执行点拦截架构，在 L3 工具执行器入口处（而非靠 Prompt 口头约束）强制校验 L1 权限矩阵：
  - **`allow`（自动放行）**：所有只读检索、读取块、查询多维表/任务/脑图状态。
  - **`ask`（强制确认）**：所有文档写入、多维表批量写回、任务状态修改、脑图结构变更、外部 MCP 写操作、高风险删除。
  - **`deny`（硬阻断）**：未授权路径、已删除（废纸篓）目标、越界外部命令。

#### 3. 按需加载的 Skill 注册表与 Plan-Verify 循环
- **Skill 渐进式披露**：升级 [docsAiPolicies.ts](../src/components/docs/ai/docsAiPolicies.ts) 中的静态 `DOCS_AI_SKILL_TEMPLATES` 为结构化 Skill 目录（`id`、`trigger`、`allowedTools`、`workflowPrompt`）。平时只向模型暴露 Skill 名称与一句话描述，命中后再动态注入完整执行规程。
- **Plan → Execute → Verify**：复杂多步任务（如跨模块整理周报并更新脑图）支持先输出轻量执行计划，每步调用后校验返回签名与状态，并在最终输出前自动核对所有 `swdoc://` 引用与提案 ID 的真实性。

---

## 四、 验收指标与防回归底线

1. **架构合规（AGENTS.md）**：
   - 任何单文件不得新增/膨胀为 `>50KB` 巨石（L1 策略、L2 纯算法、L3 网关/MCP/DB 适配、L4 UI 严格分离）。
   - L2 不得出现具体业务字面量或静默 `catch {}`。
2. **真机实测与协议门禁**：
   - Rust `cargo test` 覆盖新增适配器（Anthropic/Gemini）、FTS5 检索、MCP Client 协议与权限拦截单测。
   - 前端 `pnpm check`（含 `tsc --noEmit`、单测、Responsive Toolbar 守卫、Tailwind Opacity 守卫）与 `pnpm build` 全绿。
   - Playwright / CDP E2E 覆盖：行内 `/ai` 流式预览 Accept/Discard 零 Undo 污染、Docked 面板零遮挡几何回归、多维表 AI Autofill、MCP 调用 MindMap 闭环。

---

## 五、 立项前待确认决策清单（Gate 1 预备）

若决定基于本方案正式立项开发，需先确认以下边界：

1. **执行节奏**：是否按 **P0（Notion 体验闭环）→ P1（全局 Harness + MCP + FTS5）→ P2（多协议与权限治理）** 分三期交付，还是优先直奔某一期？
2. **现有未提交变更处理**：工作区当前存在 [REQ-20261219-docs-toolbar-context-ai-dock.md](../openspec/raw-requirements/REQ-20261219-docs-toolbar-context-ai-dock.md)（Dock 停靠与右键菜单/工具栏），是否先将其合并收口作为 P0 起点？
3. **语义检索选型**：P1 检索是先上 **纯 SQLite FTS5（零额外模型依赖）**，还是同步接入 **本地 Ollama / 兼容 Embedding 接口** 做混合检索？
4. **多协议范围**：P2 除 OpenAI 兼容网关外，首批需要原生支持哪些供应商（Anthropic / Gemini / 本地 Ollama）？
