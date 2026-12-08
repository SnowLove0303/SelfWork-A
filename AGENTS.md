# SelfWork 个人工作台：项目工程宪法 (Project Governance Constitution)

> **最高法定地位**：本文件为 `SelfWork` 个人工作台项目的最高法定总纲。所有在此代码库工作的智能体与开发者必须无条件遵守本宪法，任何违背本宪法的变更将被一票否决。

---

## 🏛️ 一、 核心工程哲学：Lauren Tan 五层信任与防御金字塔

### Layer 1: 架构与类型承重墙 (Architecture Invariants)
1. **微内核与可插拔设计 (Micro-Kernel & Pluggable Architecture)**：
   - 核心平台（Tauri 原生桥、统一事件总线、本地数据底座）保持极简与强健；
   - 脑图、块级笔记、快速启动器、待办事项、MCP 服务与 AI 自动化等业务功能均作为**独立、可选、可插拔模块 (Optional / Pluggable Modules)** 存在，严禁形成交叉硬依赖。
2. **状态机显式建模 (Explicit State Machine)**：
   - 非法状态在类型层必须不可表达；严格区分 `None/Empty` 与“未获取/加载中”，杜绝隐式假设与防御性兜底。
3. **源码级防篡改封印 (@ANTIGRAVITY_INVARIANT_LOCK)**：
   - 核心稳定底座使用源码级封印，非用户指名道姓要求严禁擅自修改。

### Layer 2: 编译器与静态检查硬门禁 (Hard Blocker)
1. **零警告、零错误原则 (Zero Warnings, Zero Errors)**：
   - TypeScript 编译 (`tsc --noEmit`) 与 Rust 检查 (`cargo check`) 拥有最高一票否决权，强制 `--max-warnings=0`；
   - 严禁使用 `@ts-ignore`、`eslint-disable` 或 `as any` 绕过检查。
2. **纠错两遍即立项为硬规则 (Two-Strike Escalation)**：
   - 人工纠错两次的模式，必须机械化下沉为 Lint 规则或测试断言。
3. **顶栏窄窗右缘呼吸空间与多视口几何硬门禁 (L2 Responsive Toolbar Gate)**：
   - 常规校验 `pnpm check` 自动联动 `pnpm run check:layout`（密度单调性单测 + 静态顶栏契约守卫，依据 `scripts/toolbar-layout-contract.json`）；
   - 凡修改任何工作台顶栏、侧栏最小宽度或新增顶部动作按钮，发版前必须执行 `pnpm build && pnpm run verify:geometry` 跑通全视口真实 DOM 几何回归（`scrollWidth <= clientWidth` 且右缘留白达标），任一越界即阻断交付。
4. **Tailwind v3 非阶梯透明度静态防线 (L2 Tailwind Opacity Guard)**：
   - `pnpm check` 自动执行 `node scripts/check-tailwind-opacity.mjs`（动态读取 `tailwindcss/defaultTheme` 与 `tailwind.config.js` 合法阶梯），强制阻断任何未加方括号的非 5 倍数色值透明度（如 `/14`、`/22`、`/05`），须统一书写为显式任意透明度 `/[0.xx]` 或标准 5 的倍数阶梯，杜绝 Tailwind 静默丢弃样式。
5. **富文本 `contentEditable` 编辑与撤回不变量 (WebView2/Chromium Rich-Editor Invariants)**：
   - **纯 CSS 伪元素承载行内装饰**：`contentEditable` 勾选行等行内交互控件一律使用纯 CSS `::before` / `::after` 渲染并按坐标热区切换状态，严禁在可编辑行内插入 `contenteditable="false"` 子 `<span>`，杜绝 Blink 光标漂移与拆行异常；
   - **原生 W3C `beforeinput` 拦截实时触发与续行**：空格 Markdown 快捷语法（`inputType === 'insertText'`）与回车续行（`inputType === 'insertParagraph'`）必须通过原生 `el.addEventListener('beforeinput', ...)` 拦截并 `e.preventDefault()`，杜绝 IME / 自动化输入流下 `keydown.preventDefault()` 无法阻断 `&nbsp;` 或双回车空行；
   - **程序化格式防重入与聚焦态 DOM 保护**：调用 `document.execCommand` 等同步触发 `input` 的格式命令前须置位防重入锁（跳过 `onInput` 合并），离散撤回快照须标记 `sealed` 防止被后续输入覆写，且受控 `useEffect` 在编辑器聚焦期间严禁回写 `innerHTML`；
   - **真实鼠标 + 全工具 CDP 回归门禁**：凡修改便签/富文本编辑器、浮层格式条或选区逻辑，发版前须运行 `pnpm build && pnpm run verify:memo` 跑通 7 项真实无头 Chromium CDP 探针（含越界鼠标拖选、斜体计算样式、`Enter` 链接单步撤销、空便签快捷键、转清单首行守恒、5 样式局部清除与 `beforeinput` 勾选回车）。
6. **思维导图全栈真实用户视角 CDP 回归门禁 (`verify:mindmap`)**：
   - 常规 `pnpm check` 自动联动 `scripts/mindmap-treeOps.test.mjs` 与 `scripts/test-mindmap-engines.mjs`（覆盖 `.xmind` / OPML / Markdown / 高保真 SVG 编解码、15 种结构与分支混排零重叠几何、下钻聚焦/筛选/查找替换/编号、大纲、甘特图与待办清单双向同步、演说模式及对齐/分区工具）；
   - 凡修改思维导图画布、布局、多视图或导入导出交互，发版前须运行 `pnpm build && pnpm run verify:mindmap` 跑通 12 项真实无头 Chromium CDP 探针，杜绝“开发完按钮无效”的伪交付。

### Layer 3: 契约立法与剧本库 (Contracts & Playbooks)
1. **OpenSpec 增量生命周期**：
   - 任何非琐碎变更，动工前必须在 `openspec/changes/<change-name>` 下编制 `proposal.md`、`specs/`、`design.md` 与 `tasks.md`。
2. **正向行动化准则**：
   - 规范采用封闭作用域与明确准入指标，避免模糊负向禁令。
3. **UI 工程技能前置硬门禁 (`ui-ux-design-engineering`)**：
   - 每次新增或修改任何 UI 界面与交互组件前，必须先加载并执行 Ps-openspec 脚手架 UI 技能（`C:\Users\Administrator\.gemini\config\skills\ui-ux-design-engineering\SKILL.md`），严格落实少字原则（Radical Text Economy）、零冗余副标题及 Anti-AI-Slop 界面工程规范。

### Layer 4: 两阶双轨深度审计 (Two-Step Dual-Scope Audit)
1. **第一步（机械审计）**：测试套件退出码必须为真实的 0，负向异常用例占比 $\ge 30\%$；
2. **第二步（认知审计）**：终审阶段由独立子 Agent 进行反向边界审查与变异杀伤力验证。

### Layer 5: 人机双门禁与触觉检阅 (Dual Gates & Tactile Review)
1. **门禁 1 (需求零损耗立案)**：需求 1:1 对账确认后方可设计；
2. **门禁 2 (双清单前置授权)**：动工前呈报拟变清单与保持现状承诺清单，获批后方可编码；
3. **触觉检阅**：代码变更必须拉起 VS Code 原生 Diff 供人类审核。

---

## ⚡ 二、 候选功能演进原则 (Potential Features Evolution Policy)

工作台规划中的各项功能（思维导图、Notion笔记、快速启动器、待办看板、MCP/API协议、AI自动化）被统一定义为**候选能力池 (Potential Capability Pool)**：
1. **按需激活**：未被用户明文指令要求开发的功能，保持接口预留与架构解耦，不提前编写臃肿业务代码；
2. **独立沙箱**：每个模块具备独立的生命周期（注册、挂载、卸载、状态持久化），单一模块崩溃绝不波及工作台主进程；
3. **本地优先 (Local-First)**：所有数据以标准通用格式（Markdown, JSON, SQLite）落盘于本地，支持 Git 版本追踪。

---

## 🧱 三、 L0–L4 分层架构与 Class A–D 防硬编码红线 (Axiom 84 / 85 / 95 / 97)

1. **L0–L4 严格分层职责**：
   - **L0（协议与标准不变量）**：仅放文件魔数、标准协议码与数学常数（`Category 4`）。
   - **L1（可插拔契约、配置与用户数据）**：`openspec/`、`src/types/`、设计令牌（`src/styles/globals.css`）及本地持久化 JSON/SQLite 数据。一切业务分类、标签与用户数据均驻留于 L1。
   - **L2（通用核心算法与状态原语）**：纯函数算法、分区/排版引擎与状态机。**L2 绝对禁区**：严禁出现具体分类名/项目名/实例字面量，严禁表层特征启发式猜测替代 L1 策略，严禁直连数据库（须经契约/IoC 注入），严禁跨模块克隆同义函数，严禁静默空 `catch {}`。
   - **L3（ACL 防腐边界适配层）**：`src/services/` 与 Tauri IPC 边界适配器，负责将外部/历史遗留或脏输入归一化后再传入 L2。
   - **L4（界面与表现层）**：React 视图组件、通用交互 Hooks（`src/hooks/`）与桌面壳入口，负责装配 L2 原语并遵循 `ui-ux-design-engineering` 少字与无框柔深规范。
2. **Class A–D 源码改动红绿灯边界**：
   - **Class A（个例/特定内容问题）**与 **Class B（可变策略/映射）**：🔴 **严禁修改 L2 核心源码**，仅可在 L1 数据/配置层解决。
   - **Class C（边界脏数据/历史迁移）**：🟡 **仅限 L3 ACL 边界归一化**，禁止污染 L2 核心。
   - **Class D（缺失通用原语或通用引擎缺陷）**：🟢 **准入 L2**，动码前须在 `design.md` 通过 Axiom 85 四维通用性论证并覆盖 $\ge 2$ 正交场景验证。
