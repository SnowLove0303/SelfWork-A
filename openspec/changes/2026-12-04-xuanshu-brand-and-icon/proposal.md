# Change: 品牌全面升级为「玄枢」并落地商业级「天枢星仪」全套桌面图标

## 1. 用户原始诉求 1:1 留存（RTM）
> - 「感觉SW工作台有点土，你有没有更吊的名字，以及我想做一个商业级图标」
> - 「玄枢」
> - 选型确认：「方案 1 · 天枢星仪（拉丝铂金星环 + 蓝宝石星核）」；「标题栏/窗口/任务栏显示『玄枢』，根目录同步产出『玄枢.exe』」

| 需求 ID | 原始诉求切片 | 验收映射 |
| :--- | :--- | :--- |
| `REQ-BR-01` | 应用品牌名全面升级为「玄枢」 | `index.html`、`Titlebar.tsx`、`Sidebar.tsx`（BrandLogo alt）、`src-tauri/tauri.conf.json`（`productName` 与主窗口 `title`）全部统一为 `玄枢` |
| `REQ-BR-02` | 商业级「天枢星仪」透明超椭圆图标全尺寸落地 | 从 1024px 主图精准裁切超椭圆轮廓并施加抗锯齿透明 Alpha 遮罩，生成 `src/assets/app-icon.png` 并经 `pnpm tauri icon` 产出全套 `src-tauri/icons/*`（含多分辨率 `icon.ico`） |
| `REQ-BR-03` | 严守本地用户数据零丢失不变量 | 保持 `tauri.conf.json` 的 `identifier: "com.selfwork.workbench"` 与 SQLite/localStorage 键名绝对不变 |
| `REQ-BR-04` | 同步编译部署根目录「玄枢.exe」并实机校验 | `pnpm check`、`pnpm build`、`cargo check`、`check-ui-slop.mjs`、`openspec validate --strict` 全部退码 0，浏览器与桌面端实机验收通过 |
