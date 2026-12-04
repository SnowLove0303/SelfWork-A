# Change: 基于 Xmind VanaKit REA 逆向基准重构 SelfWork 全局舒适桌面 UI

## 1. 用户原始诉求 1:1 留存（RTM）
> - 「去REA 逆向Xmind，提出SW 思维导图模块的UI优化方案」
> - 「目前selfwork 总体的UI 比较廉价，我希望你能通过逆向Xmind，构建观感比较舒适的UI，先构建回滚基线，然后直接去做」

| 需求 ID | 原始诉求切片 | 验收映射 |
| :--- | :--- | :--- |
| `REQ-UI-01` | 先构建回滚基线 | Git 备份分支 `backup/pre-xmind-ui-overhaul` + 附注标签 `baseline/pre-xmind-ui-overhaul` 锚定 `db1c6fe` |
| `REQ-UI-02` | 通过 REA 逆向本机 Xmind 提取真实设计系统 | 提取 Xmind `26.05.01106` `static/vanakit/themes/vana.css` 中石墨表面色阶、四阶对比文字、多层微影、平台圆角与控件状态机 |
| `REQ-UI-03` | 根治 SelfWork 全局 UI「廉价感」并重构为舒适桌面观感 | 落地 L1 设计令牌 + 全局壳层（Titlebar/Sidebar/SlotContainer）与四大模块（快速启动/待办便签/思维导图/文档表格）统一重构 |
| `REQ-UI-04` | 保持既有功能、数据持久化与 Xmind 268px 样式面板零回退 | `pnpm check`、`pnpm build`、`cargo check`、`cargo test`、`check-ui-slop.mjs` 全部零警告绿灯 + 实机浏览器四模块渲染验收 |

## 2. 根因审计（Why Analysis — 为何现行 UI 观感廉价）
经对本机 Xmind `app.asar`（REA 实证提取）与 SelfWork 全量源码逐项比对，确认“廉价感”并非单点配色问题，而是 **6 项系统性视觉债务**：
1. **暗蓝泥浆底 + 动态霓虹光球 + 盒套盒嵌套**：`App.tsx` 与 `SlotContainer.tsx` 叠加 4 个动态模糊光球，再用 `p-3.5 rounded-xl rgba(12,16,26,0.35)` 外框包裹全部子模块；而各子模块又各自硬编码 6 种不同的暗蓝色（`#0D1422`、`#080b11`、`#0a0d14`、`#0c101a`、`#0d1117`、`bg-slate-950`），边界割裂。
2. **过度霓虹青发光（AI-Slop 典型症）**：全库存在 51 处 `shadow-[0_0_*]` 外发光、161 处高饱和 `cyan-*` 边框/文字/底色，导致界面噪音大、视觉刺眼、缺乏主次。
3. **中文 UI 滥用 `font-mono`（166 处）**：标题栏、侧边栏中文导航、面板标题、甚至灵感便签正文全部强套等宽字体，呈现粗糙原型感。
4. **圆角与控件高度失序**：同一工具栏内混用 `rounded-2xl`/`rounded-xl`/`rounded-md`，缺少统一桌面几何节奏；`Sidebar.tsx` 引用了不存在的 `tactile-btn-active` 类。
5. **思维导图画布细节粗糙**：分区卡片全部是写死的假两横杠缩略图；节点选中强制 `scale-[1.02]` 造成文字轻微发虚；折叠圆点不展示隐藏子树计数；底部缺少 Xmind 式缩放步进 / Fit Map / 专注切换与大纲导航。
6. **冗余文本与视觉噪音**：卡片底部悬停废话（`点击快速启动`）、多维表页脚开发水印（`Notion Table & Side Peek Engine`）、高饱和彩虹按钮争抢视觉焦点。

## 3. 详细问题清单（Problem Ledger）
- `[ISSUE-01]` 全局 L1 设计令牌缺失，暗蓝底色与动态模糊光斑叠加造成“廉价赛博玻璃”观感。
- `[ISSUE-02]` 全库滥用霓虹青外发光阴影（`shadow-[0_0_*]`）与高饱和多色边框，缺乏静谧主次。
- `[ISSUE-03]` 中文 UI 标题、导航与便签正文误用 `font-mono`，缺乏 Xmind 级无衬线排版层级与柔和对比度。
- `[ISSUE-04]` 全局壳层（`Titlebar`/`Sidebar`/`SlotContainer`）盒套盒割裂、内边距挤占舞台且 `tactile-btn-active` 样式缺失。
- `[ISSUE-05]` 快速启动模块（`LauncherDashboard`/`ProcessManifestModal`/`TelemetryPanel`）顶栏视觉过噪、卡片过炫、弹窗色调不统一。
- `[ISSUE-06]` 待办清单与灵感便签（`TasksPanel`/`MemoBoard`）存在发光点位、硬黑输入槽与等宽正文阅读疲劳。
- `[ISSUE-07]` 思维导图模块（`MindMapPartitionView`/`MindMapView`/`MindMapFloatingToolbar`/`MindMapCanvas`/面板与浮层）缺真实微缩图、缺 Xmind 底部缩放/大纲 HUD、存在 `scale-[1.02]` 模糊与暗蓝浮层残留。
- `[ISSUE-08]` 文档与多维表格模块（`DocsView`/`BlockEditor`/`TableDatabaseView`/`SidePeekDrawer`/`DocTrashDrawer`/`DocGlobalSearchModal`）存在 6 种暗蓝色调割裂与开发水印文本。

## 4. 变更影响与安全不变量
- **回滚基线**：`baseline/pre-xmind-ui-overhaul`（tag）与 `backup/pre-xmind-ui-overhaul`（branch）已锁定于 `db1c6fe`，可随时执行 `git reset --hard baseline/pre-xmind-ui-overhaul` 一键无损回退。
- **零功能破坏**：不改变任何 SQLite schema、Tauri Rust IPC 命令、快捷键绑定、拖拽重排逻辑、打印 `@media print` 样式以及自定义壁纸支持。
