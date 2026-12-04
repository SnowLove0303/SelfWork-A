# Change: 基于 Ps-openspec UI 工具层实施 SelfWork 精工质感强化与语义色彩赋魂（方案 B）

## 1. 用户原始诉求 1:1 留存（RTM）
> - 「总体还行，但是感觉有点素，以及框啊之类缺少一些质感，使用Ps-openspec工具层UI 工具看一下有没有UI太素以及质感强化之类的方案」
> - 「按你觉得最好的方案执行」

| 需求 ID | 原始诉求切片 | 验收映射 |
| :--- | :--- | :--- |
| `REQ-TP-01` | 依据 `impeccable`（`polish`/`colorize`/`operate`/`craft-floor`）与 `ui-ux-pro-max`（`fluent-2`/`dimensional-layering`）根治“有点素” | 引入冷钢蓝微色温石墨基底、侧栏四模块宝石语义色徽章与快速启动五类图标微色托 |
| `REQ-TP-02` | 强化框、按钮、输入槽、浮层与分隔缝的物理质感 | L1 `.vk-tile`/`.vk-btn`/`.vk-btn-primary`/`.vk-input`/`.vk-track`/`.vk-surface-popover`/`.vk-surface-modal` 全部落地顶光微渐变、顶边镜面高光、暗外框接触影与内凹槽 |
| `REQ-TP-03` | 严守 `craft-floor` 与 `check-ui-slop.mjs` 红线且零功能/布局回退 | 禁止单侧亮条、禁止霓虹无偏移外发光、禁止嵌套卡片；`pnpm check`、`pnpm build`、`check-ui-slop.mjs` 全部退码 0 + 实机浏览器四模块视觉复验 |
| `REQ-TP-04` | 构建安全二次回滚基线并同步打包更新新版 `SelfWork.exe` | 锁定 `baseline/pre-tactile-polish` 标签于 `3fd81b5`，完成 `pnpm tauri build --no-bundle` 并部署新版桌面可执行文件 |

## 2. 详细问题清单（Problem Ledger）
- `[ISSUE-09]` 中性灰阶缺乏微色温层次，整体呈现“灰屏配单蓝点”的素颜感（`impeccable/mode-operate.md` 典型症）。
- `[ISSUE-10]` `.vk-tile` 与 `.vk-btn`/`.vk-btn-primary` 为纯平单色填充与四边等亮 1px 线框，缺乏顶部自然受光渐变、顶边镜面高光（Specular Rim）与双层方向性接触投影。
- `[ISSUE-11]` `.vk-input` 与分段筛选底轨缺乏物理内凹雕刻阴影（Debossed Inset Well），与底板融成平面。
- `[ISSUE-12]` 侧边栏四模块及快速启动五类项目图标清一色灰底，缺乏语义角色色托；侧栏旧激活态在圆角框内使用单侧竖条，违反 `craft-floor.md` 边界洁癖。
- `[ISSUE-13]` 思维导图分区预览卡、便签卡片与多维表格头部缺乏微质感基底（点阵微纹 / 顶光纸面光泽 / 精工表头层次）。
- `[ISSUE-14]` 主舞台与壳层分隔仅有单细线，缺乏顶部极克制环境微光（Static Ambient Skylight）与精致刻槽分隔感。
