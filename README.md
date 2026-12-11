# 玄枢 (SelfWork)

<p align="center">
  <strong>Local-First 个人精工桌面工作台 —— 启动调度 · 待办便签 · Xmind 级思维导图 · 导图-文档双向协同 · Agent MCP</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Release-v1.0.0-10B981?style=flat-square" alt="Version v1.0.0" />
  <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" />
  <img src="https://img.shields.io/badge/Rust-2021-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust 2021" />
  <img src="https://img.shields.io/badge/SQLite-WAL%20%E5%8D%95%E5%BA%93%E8%87%AA%E5%8C%85%E5%90%AB-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite WAL" />
</p>

---

**玄枢 (SelfWork)** 是一款面向 Windows 桌面端的 **Local-First（本地优先）** 综合效率工作台。基于 **Tauri v2 + Rust + React 19 + SQLite (WAL)** 构建，将桌面应用编排、多清单待办与所见即所得便签、Xmind 兼容全栈思维导图、Notion 级块文档与多维表格、**导图-文档深度协同**以及 **Agent MCP 热同步服务** 收拢至统一的低延迟暗色晶体桌面端中。

所有业务数据均默认以**可移植单文件 SQLite 数据库（`selfwork.db`）**保存于本机，不依赖任何云端账号，开箱白纸净空，并支持在任意设备之间一键导出、自由换库与冲突感知合并导入。

---

## 快速安装与跨设备数据迁移

### 1. 安装方式（Windows x64）
前往仓库 [Releases](../../releases/latest) 下载 `v1.0.0` 发行包：
- **标准安装版（推荐）**：下载 `SelfWork-Xuanshu-v1.0.0-x64-setup.exe`（本地产物 `玄枢_1.0.0_x64-setup.exe` / `SelfWork-Setup.exe`），双击即可完成桌面安装。
- **绿色单文件版**：下载 `SelfWork-Xuanshu-v1.0.0-x64-portable.exe`（免安装，对应本地 `玄枢.exe`，可直接放置任意目录运行；需系统内置 WebView2 Runtime，Windows 10/11 通常已预装）。

### 2. 多设备使用与数据库迁移
所有版本均**不内置任何作者私人数据**，新设备首次打开即进入纯净工作台。在客户端内按 **`Ctrl + ,`** 打开 **全局设置 → 常规与数据 → 数据库与跨设备迁移**，即可管理您的所有数据资产：

| 操作 | 说明与保证 |
| :--- | :--- |
| **导出备份 (`.db`)** | 调用 SQLite `VACUUM INTO` 自动合入 WAL 日志，生成完整、紧致的**单文件便携 `.db`**（含全部导图、块文档、导图-文档关联、多维表、待办、便签与快照）。 |
| **切换库 (`.db`)** | 指向 U 盘、网盘同步目录或任意磁盘路径中的已有 `.db` 文件，写入 `%APPDATA%\SelfWork\db-config.json` 并立即热重载工作台与 MCP 服务，老旧版本（`v0`）会自动生成 `.pre-v0-*.bak` 备份并无缝迁移至最新 Schema（`v2`）。 |
| **新建空白库** | 在指定位置初始化全新 `Schema v2` 空白工作区并自动切换过去，实现多项目/个人与工作库完全隔离。 |
| **导入数据库 (`.db`)** | 先进行只读魔数与版本兼容预检（高版本 `DB_SCHEMA_TOO_NEW` 拒绝覆盖防损毁），随后可任选：<br>• **合并导入**：按 `id` 与时间戳事务级并集融合两个库（自动备份当前库），完整保留双方的导图、`doc_pages`、`doc_blocks` 与 `mindmap_doc_links` 协同关联；<br>• **覆盖替换**：先自动备份原库，再安全校验并替换为目标库，同步清空前端缓存消除双写脑裂。 |

---

## 核心功能矩阵

### 1. 思维导图 × 块级文档协同 (`MindMapView` + `BlockEditor`)
- **三视图无缝切换**：支持导图独享（**导图**）、**左右分屏并排（`并排`）** 与 **左侧导图大纲 + 右侧全宽原生块编辑器（`文档`）**，共用同一原生块级编辑器组件与底层持久化。
- **零垃圾页面惰性实例化**：浏览未撰写正文的导图节点时进入纯净虚拟草稿，不产生空页面污染文档库；一旦开始输入真实文本或应用模板，即以确定性节点关联（`mindmap_doc_links`）自动落盘并在导图节点与大纲树点亮文档徽章与字数统计。
- **按导图折叠归档**：文档表格工作区 `导图关联文档` 区自动按所属思维导图折叠收纳各节点文档，保持长列表清爽。
- **删除防护与撤回守恒**：删除挂有非空文档的节点时弹出受影响文档确认窗，可选择保留文档（转为可追溯状态）或连同清理；按下 `Ctrl + Z` 可原子撤回节点并同步恢复关联状态。

### 2. Xmind 兼容全栈思维导图与 Agent MCP (`MindMapView` + `mcp-server/`)
- **15 种结构布局 & 多画布分页**：逻辑图、思维导图、括号图、组织架构图、鱼骨图、时间轴、矩阵等 + 紧凑式画布分页收纳与自由关系连线智能避障路由。
- **全套样式、编号与矢量装饰**：内置 10 套正交骨架、20+ 明暗配色主题（含 Morandi / 纸感主题）与自定义主题 CRUD、63 色调色墙、层级/同级可调间距子主题编号、全选/多选批量面板、16 种矢量贴纸与快捷速记。
- **完整格式编解码**：`.xmind` 无损往返、高保真 SVG / PNG、OOXML `.docx` / `.pptx`、UTF-8 BOM Excel `.csv`、Mermaid 与 FreeMind。
- **双通道 Agent MCP 服务**：内置本地仅限 `127.0.0.1` 的 CSPRNG Bearer Token HTTP API（`api-runtime.json`）与离线 SQLite WAL 兜底，支持 12 域 38 项原子操作、乐观修订号锁（`409 REVISION_CONFLICT`）、版本快照与只读安全锁。

### 3. Notion 级块文档与多维表格 (`DocsView`)
- **块级全能编辑器**：支持 `/` 斜杠指令、标题/代办/代码块/KaTeX 公式/Mermaid 图表/导图内嵌/多栏分栏/目录卡片/`[[` 双向页面链接与局部关系图谱。
- **文档模板右键菜单**：保持空白正文纯净，在正文块右键菜单二级子菜单、空白画布右键或工具栏 ✨ 按钮中随时按需载入模板（支持 `Shift + 右键` 透传系统原生菜单）。
- **多维表格引擎**：支持自定义列字段类型、行详情侧滑与 3×3 对齐/底纹增强型块表格。

### 4. 快速启动调度中心 & 待办灵感便签 (`LauncherDashboard` + `TasksView`)
- **应用 / 文件夹 / URL / 脚本 / 组合套件**：无黑框静默执行 `.bat`/`.cmd`/`.ps1`、多显示器分屏窗口编排（`田字四分屏`、`左右/上下分屏`、`主辅三分屏`）、白名单进程感知与 Explorer 文件夹安全关闭。
- **多清单待办与富文本便签**：支持 `!1..3` / `@今天` / `#标签` 快捷解析、多清单聚合统计与双栏所见即所得富文本/勾选清单便签，支持便签一键转待办。

### 5. 全局设置中心 (`Ctrl + ,`)
- 独立左侧导航弹窗收拢 **外观背景**（氛围预设 / 自定义壁纸 / 透光调节）、**MCP 接入**（端口 / 状态 / 只读锁 / 一键生成玄枢能力图谱导图）与 **常规与数据**（内核信息 / 版本 / SQLite 可移植库管理）。

---

## 技术栈与工程目录

- **前端**：React 19 · TypeScript 5.7 · Vite 6 · Tailwind CSS 3.4 · Lucide Icons · KaTeX · Mermaid
- **桌面内核 & 数据**：Tauri v2 · Rust 2021 · `rusqlite` (Bundled SQLite WAL) · `windows-sys` 0.59

```text
SelfWork/
├── src/
│   ├── components/
│   │   ├── LauncherDashboard.tsx       # 快速启动调度中心
│   │   ├── TasksView.tsx               # 多清单待办与富文本便签
│   │   ├── MindMapView.tsx             # 思维导图工作区与协同宿主
│   │   ├── DocsView.tsx                # 块级文档与多维表格工作区
│   │   ├── docs/editor/                # BlockEditor / BlockContextMenu / DocEditorContextMenu 等
│   │   ├── mindmap/                    # 布局、样式、编解码、协同状态机与 Canvas
│   │   └── settings/                   # 独立设置弹窗（外观 / MCP / 数据库与迁移）
│   ├── services/                       # SQLite IPC 与离线同步桥接 (db.ts, docsDb.ts, mindmapDocLinks.ts)
│   ├── utils/                          # 纯 L2 引擎（portableDbEngine, tasksEngine, appearanceEngine 等）
│   └── types/                          # 全局 TypeScript 契约定义
├── src-tauri/
│   ├── src/
│   │   ├── lib.rs                      # 桌面原生进程/窗口/路径/文件对话框 IPC 命令
│   │   ├── db.rs                       # 核心表 CRUD 与文档 Markdown 物理镜像同步
│   │   ├── db_migrations.rs            # Schema 版本化迁移引擎 (PRAGMA user_version)
│   │   ├── db_portable.rs              # 动态库路径配置、VACUUM INTO 导出、换库与 Replace/Merge 导入
│   │   └── local_api.rs                # 127.0.0.1 Bearer Token 热同步 HTTP 网关
│   └── tauri.conf.json
├── mcp-server/                         # 外部 AI Agent MCP 桥接服务端
├── scripts/                            # L2 单测、MCP E2E、多视口几何与 CDP 全链路自动化验证套件
├── openspec/                           # Ps-openspec 增量规格与变更档案
└── AGENTS.md                           # L0–L4 分层架构与零硬编码工程宪法
```

---

## 本地开发与构建

### 环境要求
- **Node.js** >= 20（推荐 22+）与 **pnpm**
- **Rust** >= 1.75（Windows MSVC 工具链）与 WebView2 Runtime

### 常用研发与验证命令

```bash
# 安装依赖
pnpm install

# 启动桌面开发热更新
pnpm tauri dev

# 类型检查 + 全量前端单元测试 + 能力图谱 / 响应式顶栏 / Tailwind v3 透明度静态守卫
pnpm check

# 运行 Rust 内核与可移植数据库单元测试
cargo test --manifest-path src-tauri/Cargo.toml

# 运行 MCP E2E 测试
pnpm run test:mcp

# 生产构建与真实浏览器无头 CDP 回归验证（导图全链路 / 便签 / 多视口几何）
pnpm build
pnpm run verify:mindmap
pnpm run verify:memo
pnpm run verify:geometry

# 打包 Windows NSIS 安装向导 + Release 可执行文件
pnpm tauri build --bundles nsis
```

---

## 数据安全与工程规范

- **本地数据存储位置**：默认库为 `%APPDATA%\SelfWork\selfwork.db`（开启内置动态配置后由 `db-config.json` 指向当前活跃库路径），同行 `documents\` 目录存放文档 Markdown 物理镜像。
- **仓库隐私隔离**：`.gitignore` 强制排除 `*.db`、`*.db-wal`、`*.db-shm`、`*.sqlite*`、`*.bak`、`db-config.json`、`api-runtime.json` 及 `documents/`，确保用户个人数据绝不会被纳入源码控制。
- **开发治理**：本项目严格遵循 [AGENTS.md](./AGENTS.md) 确立的 L0–L4 分层与 [openspec/](./openspec) 规格闭环。完整历史迭代见 [CHANGELOG.md](./CHANGELOG.md)。
