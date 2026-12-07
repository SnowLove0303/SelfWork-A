# Tasks: 玄枢专属定制矢量图标体系与商业级离线全局字体升级

- [x] 0.1 创建本地回滚基线标签 (`baseline/pre-bespoke-icons-typography` 指向 `7b23d36`) 并完成 OpenSpec 严格校验
- [x] 1.1 `[REQ-02][ISSUE-02]` 安装离线自托管可变字体依赖（`@fontsource-variable/inter`、`@luzixu/harmonyos-sans`、`@fontsource-variable/jetbrains-mono`），核验 CSS `@font-face` 真实字族名后接入 `src/main.tsx`、`src/styles/globals.css`、`tailwind.config.js` 与 `src/components/mindmap/styleEngine.ts`
- [x] 1.2 `[REQ-01][ISSUE-01]` 设计并实现单一权威定制矢量图标库 `src/components/ui/XuanshuIcons.tsx`（含 4 大主模块、子导航顶标及 5 类启动项精工双色 SVG 符号，`useId()` 隔离渐变 ID）
- [x] 1.3 `[REQ-01][ISSUE-01]` 在 `Sidebar.tsx`、`LauncherDashboard.tsx`、`TasksPanel.tsx`、`MemoBoard.tsx`、`MindMapPartitionView.tsx` 全面接入定制精工图标并拆除侧栏静息态廉价彩框小方盒
- [x] 2.1 执行全链路机械校验：`node scripts/test-launcher-grouping.mjs`、`pnpm check`、`pnpm build`、`check-ui-slop.mjs`、`check-anti-hardcoding.mjs`、`openspec validate 2026-12-07-xuanshu-bespoke-icons-and-typography --strict`
- [x] 2.2 在实时浏览器预览中跨 4 大模块检验定制图标质感、侧栏展开/折叠态、以及 `document.fonts` 离线字体实测加载（确认非微软雅黑、真实 400/500/600 字重生效、零溢出错位），随后提交 Git 并重编同步 `玄枢.exe` / `SelfWork.exe`
- [x] 3.1 `[REQ-03][ISSUE-03]` 在 `src/styles/globals.css` 将全局唯一主按钮令牌 `.vk-btn-primary` 升级为「暗曜冰蓝微玻」（B1）材质并补全五态与禁用态
- [x] 3.2 执行全链路校验（`pnpm check`、`pnpm build`、`check-ui-slop.mjs`、`openspec validate --strict`）与实时浏览器预览核查，提交 Git 并重编同步 `玄枢.exe` / `SelfWork.exe`
