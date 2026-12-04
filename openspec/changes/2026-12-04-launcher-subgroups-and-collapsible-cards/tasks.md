# Tasks: 快速启动通用二级子分组、区块折叠与工作流组合卡折叠优化

- [x] 0.1 创建回滚基线标签 (`baseline/pre-launcher-subgroups` 指向 `314535e`) 并完成 OpenSpec 严格校验
- [x] 0.2 `[GOV-01][ISSUE-01]` 在项目根目录 `AGENTS.md` 补齐 L0–L4 分层规定与 Class A–D 防硬编码红线
- [x] 1.1 `[REQ-01][ISSUE-01][ISSUE-02]` 扩展 `src/types/launcher.ts`（`LauncherSubGroup`、`groupId?`、`groups?`），新增 L2 纯函数模块 `src/components/launcher/launcherGrouping.ts` 与单元测试 `scripts/test-launcher-grouping.mjs` 并确保全绿
- [x] 1.2 `[REQ-02][REQ-03][ISSUE-02][ISSUE-03]` 新增通用折叠状态 Hook `src/hooks/useCollapsibleSet.ts` 与统一可折叠区块头组件 `src/components/launcher/CollapsibleSectionHeader.tsx`
- [x] 1.3 `[REQ-01][REQ-02][REQ-03][ISSUE-02][ISSUE-03]` 在 `src/components/LauncherDashboard.tsx` 集成通用二级子分组管理（新建/重命名/安全解散/单卡与多选批量归组）、全区块折叠与搜索穿透、以及工作流组合卡单卡折叠（折叠态隐藏子项与底部条、右侧保留无文字纯图标启动按钮、`items-start` 独立高度）
- [x] 2.1 执行全链路验证：`node scripts/test-launcher-grouping.mjs`、`pnpm check`、`pnpm build`、`check-ui-slop.mjs`、`check-anti-hardcoding.mjs`、`openspec validate 2026-12-04-launcher-subgroups-and-collapsible-cards --strict`
- [x] 2.2 在实时浏览器预览中验证多分类异构场景（有/无子分组、区块折叠与折叠态运行数感知、搜索穿透、安全解散分组、组合卡展开/折叠态及右侧纯图标启动按钮与混排高度），确认零溢出与视觉无瑕后提交 Git 并编译同步 `玄枢.exe` / `SelfWork.exe`
- [x] 3.1 `[REQ-04][ISSUE-04]` 将工作流组合卡折叠/展开触发器左置锚定并统一折叠/展开态左上内边距（`px-3.5 py-3` vs `px-3.5 pt-3 pb-3.5`），确保展开/折叠切换 `0px` X/Y 位移；将折叠态运行状态灯改为只读指示（保留展开态胶囊与 `⋮` 菜单关闭入口）
- [x] 3.2 验证 `[ISSUE-04]`（`pnpm check`、`pnpm build`、`check-ui-slop.mjs`、`openspec validate --strict` 与浏览器实测 `0px` 坐标漂移），提交并重编同步 `玄枢.exe` / `SelfWork.exe`
