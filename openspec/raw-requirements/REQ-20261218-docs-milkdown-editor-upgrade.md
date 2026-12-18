# REQ-20261218-docs-milkdown-editor-upgrade: 玄枢文档内容编辑器升级（Milkdown + 空间利用 + 自由缩放 + Ctrl+A 全选）

- **立案时间**: 2026-12-18T15:10:30+08:00
- **需求状态**: 门禁 1 已确认（用户回复 `执行`，采纳 Q1–Q5 全部推荐默认项），已进入门禁 2 规格立法
- **对应 OpenSpec 变更**: `openspec/changes/2026-12-18-docs-milkdown-editor-upgrade/`
- **上游基线**: HEAD `c842ef5`（Docs AI Harness 升级完成态）

---

## 1. 事实指纹（原始输入 100% 逐字留存）

> **原始输入（2026-12-18，附文档界面截图）**：
> 「文档模块还要优化：1.内容编辑器参考ai.hujiale.cloud 看看他的仓库有没有Markdowm编辑器之类的开源；2.存在较大的空间浪费；3.希望能自由放大缩小；4.无法Ctrl A 全选我很烦」
>
> **用户裁定回复（2026-12-18）**：
> 「执行」（确认门禁 1 全部推荐默认选项 Q1=A, Q2=A, Q3=A, Q4=A, Q5=是）

### 1.1 `ai.hujiale.cloud` 编辑器与开源调研实证

- `ai.hujiale.cloud`（内部标识「临策经营底座」）本身为私有部署企业工作台 SPA，公开 GitHub/Gitee 无其自身开源仓库。
- 直接分析其线上生产产物（`index-BHYBsiQq.js` + `KnowledgeCenterView-BSTLxZYT.js` + `useDocCollabSession-CnTmztsm.js`）确认：其知识库正文编辑器基于开源 **[Milkdown](https://github.com/Milkdown/milkdown)**（MIT 协议，ProseMirror 底座，使用 `@milkdown/plugin-slash`、`@milkdown/plugin-tooltip`、`@milkdown/plugin-indent`、`@milkdown/plugin-trailing` 等）并扩展定制插件（单文档 ProseMirror 选区/全选、无损 Markdown 粘贴、智能表格、Shiki 代码高亮、划词工具条、斜杠菜单、批注与 AI 锚点联动、防抖 Markdown 同步）。
- 兼容核查：`@milkdown/kit@7.25.0`、`@milkdown/react@7.25.0` 的 `peerDependencies` 为 `react: "*"`, `react-dom: "*"`，原生兼容项目 React 19。

---

## 2. 1:1 需求物理对账矩阵 (RTM)

| 需求编号 | 需求事实与目标 | 对应裁定 | 物理验收充要指标 `[Measured]` |
| :--- | :--- | :--- | :--- |
| **REQ-DOC-01** | 参考 `ai.hujiale.cloud` 引入开源 **Milkdown（ProseMirror）** 升级文档正文编辑核，保持与现有 SQLite `DocBlock[]`、Docs AI、大纲、批注、历史、双链与自定义块无损兼容 | Q1=A | 1. 标准 Markdown 文档默认由 Milkdown（ProseMirror）渲染与编辑，双向同步 `DocBlock[]` 且保留块 ID。<br>2. 包含 6 类非 Markdown 专有块（`mindmap`/`columns`/`synced`/`media`/`toggle`/`toc`）的文档自动使用块级模式零损编辑，并支持一键视图切换。<br>3. 既有 `verify:docs`、`verify:docs:ai`、`verify:geometry` 全绿。 |
| **REQ-DOC-02** | 消除文档编辑区较大的空间浪费（截图蓝框右侧约 1/3 死白） | Q2=A | 1. 默认宽屏铺满模式（`full`），彻底消除偏左 `max-w-4xl` 导致的右侧空白死区。<br>2. 顶栏提供「宽屏 / 标准居中」切换并持久化；展开大纲或 AI 面板时平滑自适应且 `scrollWidth <= clientWidth`。 |
| **REQ-DOC-03** | 文档正文区自由放大缩小（70%–200%） | Q3=A | 1. 支持 `Ctrl+滚轮`、`Ctrl+`/`Ctrl-`/`Ctrl+0` 复位及底部缩放胶囊控制，持久化偏好。<br>2. 仅作用于文档正文视口，不破坏顶栏/侧栏/大纲几何；放大后正文正常折行无整页横向溢出。 |
| **REQ-DOC-04** | 完整 `Ctrl+A` 全选闭环 | Q4=A | 1. 正文内 1 次 `Ctrl+A` 全选整篇文档；代码块或表格单元格内第 1 次选当前块/单元格，第 2 次全选全文。<br>2. 全选后 `Ctrl+C`、`Ctrl+X`、`Backspace/Delete`、直接粘贴替换均生效且可撤销；标题/搜索框等独立输入框保持原生局部全选。 |
| **REQ-DOC-05** | 连带修复有序列表穿插子列表后连续重置为 `1.` 的问题，严格隔离范围 | Q5=是 | 1. 有序列表在 Milkdown 嵌套列表与块级模式下均保持连续编号（`1.` `2.` `3.`），导出 Markdown 同步保持正确编号。<br>2. 仅改动文档模块相关文件，思维导图/待办/启动器/对比零改动。 |

---

## 3. 《详细问题清单》（`[ISSUE-01]..[ISSUE-05]`）

| 编号 | 现象 | Why 根因 | 因果定位锚点 | 参考标准物 | 独立判据 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **ISSUE-01** | 编辑器多块割裂、手感落后、巨石臃肿 | 每块独立 `contentEditable` 岛屿，`BlockEditor.tsx`(93.8KB)/`BlockItem.tsx`(91.8KB)/`TableBlock.tsx`(86.0KB) 耦合严重 | `BlockEditor.tsx`、`BlockItem.tsx`、`TableBlock.tsx` | `ai.hujiale.cloud`（Milkdown/ProseMirror） | Milkdown 单文档编辑流落地，新增逻辑拆分为 <35KB 内聚模块，零巨石叠加 |
| **ISSUE-02** | 大屏右侧约 1/3 大面积空白死区 | `BlockEditor.tsx:1769` 硬编码左对齐 `max-w-4xl xl:max-w-5xl`，无全宽/居中切换 | `BlockEditor.tsx:1766-1771` | Notion 全宽切换；`ai.hujiale.cloud` 满宽编辑 | 1440/1600/1920px 默认铺满，正文宽度占画布可用区 >=88%，居中模式对称居中 |
| **ISSUE-03** | 无法自由放大缩小正文 | 缺失缩放状态、快捷键、滚轮拦截与样式比例绑定 | `BlockEditor.tsx:1697-1725`、`globals.css:670-678` | 桌面阅读/编辑器缩放体验 | 70%–200% 步进/复位/滚轮/持久化均实测通过，零横向溢出 |
| **ISSUE-04** | 按 `Ctrl+A` 只能选单个块，无法全选全文 | 独立 `contentEditable` 岛屿 + `BlockEditor.tsx:1040-1080` 未接管 `Ctrl+A` | `BlockEditor.tsx:1040-1080` | ProseMirror / Notion 全选契约 | 正文 `Ctrl+A`、代码块/表格二段全选、复制/剪切/删除/撤销在 CDP 实测全过 |
| **ISSUE-05** | 有序列表穿插无序列表后连续显示 `1.` `1.` `1.` | 块列表平铺且 `BlockEditor.tsx:1928-1939` 遇非 `numbered` 即清零；`markdownExport.ts:59` 硬编码 `1.` | `BlockEditor.tsx:1928-1939`、`markdownExport.ts:59` | CommonMark / GFM 有序列表规范 | 穿插子列表的有序项连续编号 `1.` `2.` `3.`，导入/编辑/导出一致 |
