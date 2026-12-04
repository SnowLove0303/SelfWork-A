# Design: 快速启动通用二级子分组、区块折叠与工作流组合卡折叠优化

## 1. 架构分层与三元分账（Axiom 84 / 97）

| 分层 | 三元分账归属 | 承载模块 | 职责与边界约束 |
| :--- | :--- | :--- | :--- |
| **L1 Schema / Data** | `Pluggable Schema` | `src/types/launcher.ts`（`LauncherSubGroup`, `LauncherItem.groupId?`, `LauncherStorageData.groups?`）+ `AGENTS.md` | 纯结构化数据契约与治理宪法；向后兼容既有 `sw_launcher_storage_v2` JSON，零破坏性迁移。 |
| **L2 Core Primitives** | `Engine Primitives` | `src/components/launcher/launcherGrouping.ts` | 100% 纯函数、零 DOM、零 DB 直连、零业务字面量：负责子分组排序、单项分区（含脏/跨类 `groupId` 自愈）、安全解散分组、批量归组、删类清理及搜索穿透折叠判定。 |
| **L4 Shared UI Hook / Primitive** | `Engine Primitives (UI)` | `src/hooks/useCollapsibleSet.ts`、`src/components/launcher/CollapsibleSectionHeader.tsx` | 通用可持久化折叠集合 Hook（按 namespace key 存 `localStorage`）与统一无框柔深区块头组件（支持旋转箭头、折叠态运行数微点、自定义分组悬浮快捷操作与行内重命名）。 |
| **L4 Feature Integration** | `Consumer View` | `src/components/LauncherDashboard.tsx` | 装配上述 L2/L4 原语：顶栏「分组」新建入口、多选态「归组」批量弹窗、单卡菜单与弹窗分组选择器、可折叠分区渲染、`items-start` 组合卡网格与折叠态右侧纯图标启动按钮。 |
| **Test Fixtures** | `Sample Fixtures` | `scripts/test-launcher-grouping.mjs` | 独立于业务内容的抽象测试夹具（分类 `cat-a`/`cat-b`、子分组 `grp-1`/`grp-2`），覆盖正向与 $\ge 30\%$ 边界/异常用例。 |

## 2. Axiom 85 四维通用性论证（源码修改准入证明）

本次改造属于 **Class D（通用平台能力补全）**，严格通过四维论证：
1. **情境剥离成立性**：剥离任意具体分类名、项目名或文件夹名称后，核心需求本质为「任意集合的二层可选分区 + 任意分区折叠态管理 + 复合卡片的详略双态切换」，完全独立于用户当前具体数据。
2. **不可外部化理由**：二级子分组归属、区块折叠渲染、搜索穿透逻辑及组合卡折叠态单行布局属于启动器核心数据结构与交互控件原语，无法通过静态配置文件替代。
3. **通用不变量声明**：
   - 任何不存在或跨分类的 `groupId` 均自动回流至未分组区（零数据丢失不变量）；
   - 删除子分组恒不删除启动项（安全解散不变量）；
   - 搜索激活且命中折叠区内容时强制临时展开且不覆写持久折叠态（搜索可达不变量）；
   - 组合卡折叠态底部栏与子项矩阵彻底收起，右侧独立保留无文字纯图标启动按钮，网格采用 `items-start` 防止同行高度拉伸。
4. **$\ge 2$ 正交场景验证**：
   - 正交场景 1：包含多个自定义子分组 + 工作流组合 + 未分组项的密集分类（验证分区、多选批量归组、局部折叠、搜索穿透与安全解散）；
   - 正交场景 2：零自定义子分组的轻量分类（验证零额外子分组壳层干扰，但内置区块折叠与组合卡单卡折叠仍完整工作）；
   - 正交场景 3：同一网格行中混排「折叠态组合卡」与「展开态组合卡」（验证单卡独立收紧高度、右侧纯图标启动按钮可用且不触发卡片展开）。

## 3. 问题清单原子整改映射（Atomic Issue Blocks）

- **`[ISSUE-01]` 泛化抽象与零硬编码边界**：
  - 全量核心算法下沉至 `launcherGrouping.ts`，严禁任何具体分类名、文件夹名或业务字面量；在 `AGENTS.md` 固化 L0–L4 与 Class A–D 规则，并通过 `check-anti-hardcoding.mjs` 与 `check-ui-slop.mjs` 机械门禁验收。
- **`[ISSUE-02]` 通用分类内二级子分组与区块折叠**：
  - 扩展 `LauncherSubGroup` 与 `LauncherItem.groupId?`；顶栏新增无框幽灵按钮「分组」触发行内新建；多选工具栏新增「归组」气泡菜单支持批量移入/移出/新建并移入；单卡 `⋮` 菜单与编辑弹窗同步支持分组调整；所有内置与自定义区块统一使用 `CollapsibleSectionHeader` + `useCollapsibleSet`。
- **`[ISSUE-03]` 工作流组合卡片单卡折叠与右侧纯图标启动控件**：
  - 组合卡网格启用 `items-start`；每张组合卡基于 `useCollapsibleSet` 以 `combo:${combo.id}` 独立持久化折叠状态（默认展开）；展开态保留 2×2 子项矩阵与底部全宽启动条；折叠态隐藏子项矩阵与底部条、收紧为单行卡片头，最右侧保留独立纯图标启动按钮（无文字、`Play` 图标 + Tooltip）。
- **`[ISSUE-04]` 组合卡折叠开关左锚点零位移防误触**：
  - 将折叠/展开箭头按钮移至组合卡顶栏最左侧（宝石图标之前），并统一折叠态（`px-3.5 py-3`）与展开态（`px-3.5 pt-3 pb-3.5`）的左上内边距，保证展开/折叠切换时触发器 X/Y 坐标位移严格为 `0px`，物理隔断与右侧关闭按钮的碰撞可能；
  - 折叠态的运行绿/橙点改为非破坏性只读状态灯（仅 Tooltip 提示运行数），需要关闭进程时通过展开态右侧 `运行中 -> 关闭` 胶囊或 `⋮ -> 关闭进程` 执行。

## 4. 【双清单】变更范围与保持现状承诺

### 4.1 拟变范围清单（Will Add / Modify）
| 文件路径 | 变更类型 | 因果角色 | 变更说明 |
| :--- | :--- | :--- | :--- |
| `AGENTS.md` | Modify | Governance (`GOV-01`) | 补齐 L0–L4 架构分层与 Class A–D 防硬编码红线（Axiom 95） |
| `src/types/launcher.ts` | Modify | L1 Schema (`REQ-01`) | 新增 `LauncherSubGroup`、`LauncherItem.groupId?`、`LauncherStorageData.groups?`（100% 向后兼容） |
| `src/components/launcher/launcherGrouping.ts` | Add | L2 Core (`REQ-01`, `REQ-02`) | 纯函数分组归类、脏数据自愈、安全解散分组、批量归组、删类清理与搜索穿透判定 |
| `src/hooks/useCollapsibleSet.ts` | Add | L4 Shared Hook (`REQ-02`, `REQ-03`) | 通用 `localStorage` 持久化折叠集合状态 Hook（支持 `isCollapsed`/`toggle`/`expand`/`collapse`） |
| `src/components/launcher/CollapsibleSectionHeader.tsx` | Add | L4 UI Primitive (`REQ-02`) | 统一无框柔深可折叠区块头（折叠箭头、计数、折叠态运行微点、自定义分组悬浮管理与行内重命名） |
| `src/components/LauncherDashboard.tsx` | Modify | L4 Consumer (`REQ-01`~`03`) | 集成二级子分组 CRUD、多选批量归组、全区块折叠、工作流组合卡单卡折叠及折叠态右侧纯图标启动控件 |
| `scripts/test-launcher-grouping.mjs` | Add | Verification (`[ISSUE-01]`~`03`) | 纯函数逻辑自动化单元测试（含正向、跨分类异构及 $\ge 30\%$ 负向边界用例） |

### 4.2 保持现状承诺清单（Keep Unchanged）
- 全部 Rust 后端与 SQLite 表结构（`src-tauri/src/*`、`tauri.conf.json` 中的 `identifier: "com.selfwork.workbench"`）保持零改动；
- 既有进程检测、窗口分屏编排、脚本执行与执行报文抽屉逻辑保持不变；
- 工作区及其他模块（待办清单、思维导图、文档表格、全局侧栏与总宽守恒拖拽伸缩）保持不变；
- 品牌名 **玄枢**、「天枢星仪」图标套件及既有 Borderless Tonal Depth 视觉令牌（`src/styles/globals.css`）保持不变；
- 所有历史回滚基线标签（`baseline/pre-xmind-ui-overhaul` 等）保持完好。
