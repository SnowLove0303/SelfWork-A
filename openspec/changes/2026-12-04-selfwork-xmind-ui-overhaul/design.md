# Technical Design: SelfWork Xmind VanaKit-Inspired Comfortable UI Overhaul

## 1. REA 逆向实证基线（Xmind `26.05.01106` `static/vanakit/themes/vana.css`）
通过 REA 解包本机 `C:\Users\Administrator\AppData\Local\Programs\Xmind\resources\app.asar`（SHA-256 `c5cffdfe5eac443d02324c854e26e87a60da0a43a3bd5cbbd0ea51dc7a99997a`），提取出 Xmind 官方 VanaKit Dark 模式核心数值并映射为 SelfWork L1 设计令牌：

| 视觉层级 | Xmind `vana.css` 实测原值 | SelfWork L1 CSS 变量 | 语义与用途 |
| :--- | :--- | :--- | :--- |
| 窗体顶栏 (Chrome) | `--color-gray-900: #121416` | `--color-canvas-chrome: #121416` | Titlebar 与最外层桌面框架 |
| 导航/侧栏/容器 | `--color-gray-850: #191c1f` | `--color-canvas-sidebar: #191c1f` | 主侧栏、模块二级侧栏、底栏 |
| 主舞台/画布基底 | `--color-gray-800: #1f2326` | `--color-canvas-default: #1f2326` | 工作区主表面、文档与导图舞台 |
| 抬升卡片/控件 | `--color-gray-750: #2b2f33` | `--color-canvas-elevated: #262a2e` / `--color-canvas-card: #2b2f33` | 卡片、浮层按钮、输入背景 |
| 沉降输入槽 | `#16181b` | `--color-canvas-inset: #16181b` | 搜索框、表单输入、分段底槽 |
| 悬浮弹窗/菜单 | `--color-dark-material-acrylic-bright: rgba(43,47,51,0.7)` | `--color-canvas-popover: rgba(39,43,47,0.94)` | 菜单、浮层、弹窗、HUD 胶囊 |
| 交互雾面悬停/激活 | `--color-dark-mask-overlay-s/m: rgba(235,244,252,0.10/0.12)` | `--color-hover: rgba(235,244,252,0.06)` / `--color-active: rgba(235,244,252,0.11)` | 静谧无炫光按钮/导航反馈 |
| 四阶文字对比度 | `#e4e7eb` / `white-70` / `white-50` / `white-30` | `--color-fg-primary: #e4e7eb` / `secondary: #a1a7ae` / `muted: #767d85` / `subtle: #555b62` | 柔和护眼暗色阅读对比度 |
| 分隔与描边 | `rgba(228,231,235,0.06 / 0.12)`, `gray-700: #383c40` | `--color-border-subtle: rgba(228,231,235,0.06)` / `default: rgba(228,231,235,0.10)` / `emphasis: rgba(228,231,235,0.18)` | 1px 精密发丝线，零彩色发光边 |
| 克制主强调色 | `--color-blue-500: #328fe5` / `400: #479eed` | `--color-brand-primary: #328fe5` / `hover: #479eed` / `subtle: rgba(50,143,229,0.15)` | 焦点环、主按钮、精准选中框 |
| 多层真实微影 | `--effect-dark-l1..l4` | `--shadow-l1` / `--shadow-l2` / `--shadow-l3` / `--shadow-l4` | 物理深度层级，彻底替代 `shadow-[0_0_*]` |
| 统一圆角标尺 | `xs: 6px`, `s: 8px`, `modal: 10px`, `m: 12px` | 控件 `6px`、胶囊/菜单 `8px`、卡片/弹窗 `10px–12px` | 消除 `rounded-2xl` 廉价泡泡感 |

## 2. L0–L4 分层边界与 Axiom 85 四维通用性论证
- **L1（Design Tokens / 样式策略层）**：`src/styles/globals.css`、`tailwind.config.js` —— 承载全部表面色阶、边框、阴影、字体栈与滚动条/选区/控件基础类；所有视图组件通过语义类名消费令牌，彻底消除散落硬编码暗蓝 hex 与霓虹阴影。
- **L2（纯通用 UI 原语 / 纯算法）**：`MindMapPartitionView.tsx` 内置纯数据驱动的 `MiniMindMapPreview` SVG 渲染原语（仅读取通用树结构 `title` + `children`，零业务硬编码）；`MindMapCanvas.tsx` 通用子树折叠计数字段计算。
- **L4（界面表现层）**：`App.tsx`、`Titlebar.tsx`、`Sidebar.tsx`、`SlotContainer.tsx` 以及四大模块视图组件消费 L1 令牌，零业务流程或数据存储逻辑变更。
- **Axiom 85 四维通用性证明**：
  1. *情境剥离*：所有视觉令牌与表面层级均基于桌面生产力工具通用光学对比度与空间层级，不针对任何特定用户数据项或单个卡片特判。
  2. *不可外部化*：CSS 变量令牌、组件 Tailwind 类名以及 SVG 缩略图拓扑绘制属于前端渲染契约，无法仅靠外部运行时 JSON 替换生效。
  3. *通用不变量*：所有模块严格满足「Chrome `#121416` < Sidebar `#191c1f` < Stage `#1f2326` < Card/Elevated `#262a2e` < Popover `#2b2f33`」单调抬升不变量，以及 5 态交互与 WCAG AA 对比度不变量。
  4. *≥ 2 正交场景*：同一套 L1 令牌同步服务于「高密度调度工作台（快速启动）」「双栏 GTD 与便签写作（待办）」「自由二维空间画布（思维导图）」「长文块编辑与多维数据表（文档表格）」四个正交场景。

## 3. Axiom 92 典型正例 / 异构例 / 边界反例
- **典型正例（主舞台 + 卡片）**：进入「快速启动」→ 顶栏 `#121416`、主导航 `#191c1f`、分类侧栏 `#191c1f`、右侧主区 `#1f2326`、单品卡片 `#262a2e` + `1px` `rgba(228,231,235,0.08)` 细边；悬停时卡片平滑抬升为 `#2c3035` + `--shadow-l2`，无青色发光边、无图标放大抖动、无废话文案。
- **跨场景异构例（二维自由画布）**：进入「思维导图」画布 → 顶部居中工具条与右上角 Format/Marker 开关采用半透明石墨玻璃 `rgba(34,38,42,0.88)` + `blur(12px)`；选中节点以清晰 `2px solid #328fe5` 标示且文字零缩放模糊；折叠父节点显示隐藏后代数量小胶囊；左下可呼出树状大纲，右下角提供 `- / 100% / + / 适应画布 / 专注隐藏工具栏`。
- **边界反例（自定义全景壁纸与打印模式）**：若用户在 SQLite 中启用了自定义图片壁纸（`appearanceSettings.type !== 'fluid' && imageUrl`），`App.tsx` / `SlotContainer.tsx` 仍完整渲染壁纸与防眩遮罩而不破坏用户配置；若在文档中触发打印/另存为 PDF，`@media print` 白底黑字打印规则原样保留。

## 4. 双清单（拟变清单 vs 保持现状清单）
### 拟变清单（对应 `[ISSUE-01]..[ISSUE-08]`）
1. `src/styles/globals.css`、`tailwind.config.js`（`[ISSUE-01/02/03]`）：建立 Xmind VanaKit L1 令牌体系，新增语义表面/阴影/控件工具类，收敛滑块与分段控件样式。
2. `src/App.tsx`、`src/components/Titlebar.tsx`、`src/components/Sidebar.tsx`、`src/components/SlotContainer.tsx`（`[ISSUE-01/03/04]`）：移除霓虹光球与盒套盒边距，重塑贴边桌面壳层，补齐导航激活态并清除中文 `font-mono`。
3. `src/components/LauncherDashboard.tsx`、`src/components/launcher/ProcessManifestModal.tsx`、`src/components/launcher/TelemetryPanel.tsx`（`[ISSUE-02/05]`）：清除霓虹青发光、统一工具栏与卡片材质、清理废话悬停提示与弹窗色调割裂。
4. `src/components/tasks/TasksPanel.tsx`、`src/components/tasks/MemoBoard.tsx`（`[ISSUE-02/03/06]`）：采用 Xmind 分段胶囊、去发光优先级圆点、无衬线便签排版与柔和纸面色阶。
5. `src/components/mindmap/MindMapPartitionView.tsx`、`src/components/MindMapView.tsx`、`src/components/mindmap/MindMapFloatingToolbar.tsx`、`src/components/mindmap/MindMapCanvas.tsx`、`src/components/mindmap/MindMapStylePanel.tsx`、`src/components/mindmap/MindMapStylePrimitives.tsx`、`src/components/mindmap/MindMapContextMenu.tsx`、`src/components/mindmap/MindMapPopovers.tsx`（`[ISSUE-07]`）：真实 SVG 微缩预览、底部缩放/Fit/Zen HUD、左侧树形大纲、无模糊选中框、数字折叠徽标及石墨材质统一。
6. `src/components/DocsView.tsx`、`src/components/docs/editor/BlockEditor.tsx`、`src/components/docs/database/TableDatabaseView.tsx`、`src/components/docs/SidePeekDrawer.tsx`、`src/components/docs/DocTrashDrawer.tsx`、`src/components/docs/DocGlobalSearchModal.tsx`（`[ISSUE-08]`）：统一石墨表面令牌并清除水印文案。

### 保持现状清单（零改动）
- `src-tauri/**`（Rust 后端与 IPC 命令零改动）
- `src/services/**` 与 `src/types/**`（SQLite 存储契约、数据结构与业务服务零改动）
- `src/components/mindmap/layout.ts`、`styleEngine.ts`、`treeOps.ts`（思维导图布局与样式引擎核心算法零改动）
- `src/components/mindmap/MindMapStylePanel.tsx` 既有 268px Xmind 格式/标记交互结构与全部控件功能保持不变（仅统一表层容器/边框色调令牌）
- 全部快捷键、拖拽重排、进程启停分屏与打印规则保持不变
