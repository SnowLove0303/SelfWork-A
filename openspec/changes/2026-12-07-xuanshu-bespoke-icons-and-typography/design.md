# Design: 玄枢专属定制矢量图标体系与商业级离线全局字体升级

## 1. 架构分层与三元分账（Axiom 84 / 97）

| 分层 | 三元分账归属 | 承载模块 | 职责与边界约束 |
| :--- | :--- | :--- | :--- |
| **L1 Tokens & Assets** | `Pluggable Schema / Tokens` | `package.json`（自托管离线字体包）、`src/styles/globals.css`（`--font-sans`、`--font-mono`、抗锯齿与字距规则）、`tailwind.config.js`、`src/components/mindmap/styleEngine.ts` | 单一权威排版令牌与离线字体资源；零外网 CDN 依赖，全部模块共享 `var(--font-sans)` 与 `var(--font-mono)`。 |
| **L4 Shared Visual Primitive** | `Engine Primitives (UI)` | `src/components/ui/XuanshuIcons.tsx` | 唯一权威定制矢量图标家族（SSOT）：所有图标严格基于 `24×24` 光学网格与 `1.6px` 统一线宽，采用「底层微透雕塑面 + 顶层精密高光线条 + 唯一前缀渐变 ID」双层结构，支持 `tone: 'muted' | 'accent' | 'subtle'`，彻底避免 SVG `<defs>` ID 冲突。 |
| **L4 Consumer Views** | `Consumer Views` | `src/main.tsx`、`src/components/Sidebar.tsx`、`src/components/LauncherDashboard.tsx`、`src/components/tasks/TasksPanel.tsx`、`src/components/tasks/MemoBoard.tsx`、`src/components/mindmap/MindMapPartitionView.tsx` | 装配统一字体入口与定制图标原语；拆除 `Sidebar.tsx` 静息态彩框小方块，将子导航顶标降噪为轻盈精致版，消除主子栏重复与廉价感。 |

## 2. Axiom 85 四维通用性论证（Class D 准入证明）

1. **情境剥离成立性**：定制矢量图标体系与全局字体排版令牌属于全工作台基础视觉设计系统（Design System Layer），不依赖任何具体启动项、待办内容、脑图节点或文档数据。
2. **不可外部化理由**：双层光影渐变 SVG 几何路径、侧栏激活/静息双态切换组件与离线 WOFF2 字体挂载入口必须作为静态编译资产嵌入前端构建包，确保 Tauri 桌面端断网秒开与零布局偏移。
3. **通用不变量声明**：
   - **零重复 SVG 渐变 ID 不变量**：每枚定制图标使用 React `useId()` 生成实例级唯一 `<linearGradient id>`，避免页面同时渲染多枚同类图标时发生渐变引用串扰；
   - **离线零回退不变量**：全部字体通过 Vite 本地打包为 WOFF2 资源随应用分发，绝不发出外网字体请求；
   - **零伪粗体不变量**：全局声明 `font-synthesis: none`，确保深色背景下任何字重均由真实可变字体轴渲染，杜绝浏览器合成模糊伪粗体。
4. **$\ge 2$ 正交场景验证**：
   - 正交场景 1：工作区主侧栏（展开态 / 折叠窄轨态 × 4 大模块切换激活态与静息态）；
   - 正交场景 2：跨四模块内容区（快速启动卡片与子导航、待办与便签双栏、思维导图分区管理、文档表格编辑器）的字体生效核验（实测 `document.fonts` 已加载 `Inter Variable` + `HarmonyOS Sans` + `JetBrains Mono Variable` 且计算样式首字族不再为 `Microsoft YaHei`）。

## 3. 问题清单原子整改映射

- **`[ISSUE-01]` 专属商业级图标重设计（I1 天枢精工双色）**：
  - 新增 `src/components/ui/XuanshuIcons.tsx`：手绘 `XuanshuLauncherIcon`（星枢跃迁菱核与轨翼）、`XuanshuTasksIcon`（超椭圆核验徽印）、`XuanshuMindMapIcon`（星轨中心枢轴三向贝塞尔拓扑）、`XuanshuDocsIcon`（精工双层折页册页）、`XuanshuMemoIcon`（精工折角便签）、`XuanshuPartitionIcon`（堆叠架构分区层）以及启动器 5 类业务符号（`XuanshuBundleIcon`、`XuanshuAppIcon`、`XuanshuScriptIcon`、`XuanshuUrlIcon`、`XuanshuFolderIcon`）；
  - 改造 `Sidebar.tsx`：移除静息态的 `w-6 h-6 rounded-[6px] border` 彩色方框壳，静息态直接呈现沉静冷银灰精工符号（`18×18`），激活态点亮专属双色宝石渐变；
  - 改造各子导航顶标（`LauncherDashboard.tsx`、`TasksPanel.tsx`、`MemoBoard.tsx`、`MindMapPartitionView.tsx`）与启动器类型底托：采用更克制的柔光微玻璃底托与定制双色符号，彻底告别通用廉价线框感。
- **`[ISSUE-02]` 商业级全局字体系统升级（F1 `Inter Variable` + `HarmonyOS Sans` + `JetBrains Mono Variable`）**：
  - 安装离线自托管可变字体包并在 `src/main.tsx` 顶层引入；
  - 在 `src/styles/globals.css`、`tailwind.config.js`、`src/components/mindmap/styleEngine.ts` 统一升级 `--font-sans` 与 `--font-mono`，开启 `font-synthesis: none`、`font-feature-settings: "cv02", "cv03", "cv04", "cv11"`、优化深色小字字距与抗锯齿。
- **`[ISSUE-03]` 全局主按钮暗曜冰蓝微玻化升级（B1）**：
  - 仅通过改造 `src/styles/globals.css` 中的单一 L1 令牌 `.vk-btn-primary`，去除高饱和 `#47a1f5 -> #2c83d8` 塑料渐变与蓝色外发光阴影，切换为低饱和深海冰蓝微透暗玻璃面（`rgba(64,146,232,0.24) -> rgba(44,112,190,0.16)`）、`1px` 柔冷蓝边与细腻顶沿高光、清透冰蓝白字（`#d8eeff`，对比度 ~`10:1`），补全 `:hover:not(:disabled)`、`:active:not(:disabled)`、`:disabled` 五态，一次覆盖全站 9 处主操作按钮（快速启动/待办便签/导图/多维表/全部弹窗）。

## 4. 【双清单】变更范围与保持现状承诺

### 4.1 拟变范围清单（Will Add / Modify）
| 文件路径 | 类型 | 因果角色 | 说明 |
| :--- | :--- | :--- | :--- |
| `package.json` / `pnpm-lock.yaml` | Modify | L1 Assets (`REQ-02`) | 安装离线可变字体 `@fontsource-variable/inter`、`@luzixu/harmonyos-sans`、`@fontsource-variable/jetbrains-mono` |
| `src/main.tsx` | Modify | L4 Entry (`REQ-02`) | 顶层引入离线可变字体 CSS |
| `src/styles/globals.css` | Modify | L1 Tokens (`REQ-02`) | 定义 `--font-sans` / `--font-mono`、`font-synthesis: none`、OpenType 特征与深色字距抗锯齿校准；升级 `.doc-typography` |
| `tailwind.config.js` | Modify | L1 Tokens (`REQ-02`) | 同步 `fontFamily.sans` 与 `fontFamily.mono` 指向统一字体令牌 |
| `src/components/mindmap/styleEngine.ts` | Modify | L1 Tokens (`REQ-02`) | 将导图 `sans` / `mono` 字体预设从硬编码 `Microsoft YaHei` 升级为 `var(--font-sans)` / `var(--font-mono)` |
| `src/components/ui/XuanshuIcons.tsx` | Add | L4 Primitive (`REQ-01`) | 唯一权威「天枢精工双色」定制矢量图标家族（使用 `useId()` 保障渐变 ID 隔离） |
| `src/components/Sidebar.tsx` | Modify | L4 Consumer (`REQ-01`) | 移除廉价静息彩框小方盒，接入 4 大模块定制双色矢量徽标（静息冷银灰 + 激活双色宝石渐变） |
| `src/components/LauncherDashboard.tsx` | Modify | L4 Consumer (`REQ-01`) | 子导航顶标、组合卡与单项类型底托全面接入定制精工图标并柔化底托边框 |
| `src/components/tasks/TasksPanel.tsx` | Modify | L4 Consumer (`REQ-01`) | 顶栏图标接入定制 `XuanshuTasksIcon` |
| `src/components/tasks/MemoBoard.tsx` | Modify | L4 Consumer (`REQ-01`) | 顶栏图标接入定制 `XuanshuMemoIcon` |
| `src/components/mindmap/MindMapPartitionView.tsx` | Modify | L4 Consumer (`REQ-01`) | 侧栏顶标接入定制 `XuanshuPartitionIcon` |

### 4.2 保持现状承诺清单（Keep Unchanged）
- 全部 Rust 后端、SQLite 数据库与 `tauri.conf.json`（含 `identifier: "com.selfwork.workbench"`）零改动；
- 品牌名 **玄枢** 与「天枢星仪」应用图标（`src/assets/app-icon.png` 及 `src-tauri/icons/*`）保持不变；
- 既有总宽守恒分栏伸缩、快速启动二级子分组/折叠/组合卡左锚点折叠、待办/导图/文档全部业务功能逻辑保持不变；
- 全部 6 个已推送至远端的回滚基线标签保持完好。
