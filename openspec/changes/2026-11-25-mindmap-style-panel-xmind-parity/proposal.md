# Change Proposal: 聚焦样式区域全面复制 Xmind 样式管理与整洁排版架构

> **变更目录**: `2026-11-25-mindmap-style-panel-xmind-parity`  
> **基准规范**: 基于 Xmind Desktop `26.05.01106` (`app.asar` SHA-256 `c5cffd...997a`, `2475.js` / `1164.js` / `editor.js`) REA 逆向实测规范  
> **UI 前置规范**: `ui-ux-design-engineering` (`operate` 专业操作台模式、`RADICAL_TEXT_ECONOMY_AXIOM`、Popover 收纳、零嵌套卡片)

## 1. 原始指令与需求指纹
> **指令 1**: `全面抄Xmind 的管理方法`  
> **作用域收窄指令 2**: `我说的只是样式这一块，先瞄准这个`

## 2. 1:1 需求物理对账矩阵 (Spec-Kit RTM — 样式域精确收口)

| 需求 ID | 需求名称 | 核心契约摘要（Strictly Format / Style Domain） | 对应规格文件 |
| --- | --- | --- | --- |
| **REQ-STY-XM-01** | 右栏「格式 Format / 标记 Marker」双模正交分权与无死灰路由 | 取消样式面板内的「任务」常驻 Tab 与 `<details>内容附加（标记·标签·链接·媒体）</details>`；消除画布右上角悬空 `isMarkerMenuOpen` 重叠抽屉。统一由 `rightPanelMode`（`'closed' \| 'format' \| 'marker'`）互斥切换同一 `268px` 右侧栏。未选中任何元素时，「格式」直接落到「画布 / 导图主题」面板，消除灰色禁用 Tab | `specs/mindmap-editor/spec.md` |
| **REQ-STY-XM-02** | 核心样式选择器全面 Popover 弹层化（消灭内联网格墙） | 将原有内联摊开的 `快速样式 (QuickStyle)`、`形状家族 (Shape)`、`颜色矩阵 (ColorWell: 填充/边框/文字/分支覆写/画布/外框/联系/概要/标注/分区)` 全部收敛为同行单触发器 + 向画布侧左对齐浮出的 Popover 弹层（含色板墙、无色/继承还原、Hex 输入与自定义取色器），全局互斥最多开启 1 个弹层且支持外部点击/`Esc` 关闭 | `specs/mindmap-editor/spec.md` |
| **REQ-STY-XM-03** | Xmind `268px` 同行紧凑微排版骨架（`SectionCollapse` + `PanelField` + `<hr>`） | 右侧栏宽度由 `236px` 升级至 Xmind 标准 `268px`；采用可折叠区 `SectionCollapse`（支持 `rightSlot` 同行挂载当前形状/分支触发器）与同行字段 `PanelField`，大区之间使用 `mx-5` 细分割线隔断；同步操作收口至底部统一 `更新样式 ▾`（含同级/同层级）+ `重设样式`；复制/粘贴格式刷置入顶部角色条精简图标位 | `specs/mindmap-editor/spec.md` |
| **REQ-STY-XM-04** | 全量 8 态条件检查器对齐 Xmind 布局与多选 `Mixed` 混合态检测 | 完整保留并按 Xmind 紧凑排版重构 8 种条件上下文（概要、联系、外框、标注、分区、多选、单节点按角色/含图、无选区画布）；在 `styleEngine.ts` 新增多选差异检测 `resolveMultiSelectionStyleSummary`，当多选节点外观属性不一致时在触发器上呈现「混合态 (`isMultiple`)」提示，而非误显示首项样式 | `specs/mindmap-editor/spec.md` |
| **REQ-STY-XM-05** | 非样式入口零损耗保全与 `Marker` 右栏干净重构 | 剥离 `MindMapStylePanel` 中的任务/链接/标签/图片/公式/标记杂项后，确保 `MindMapFloatingToolbar`、`MindMapContextMenu`、`MindMapCanvas` 徽章点击及 `MindMapPopovers` 100% 保全原有全部功能；「标记」入口切换至干净的右侧 `268px` Marker 面板并整合当前节点标签只读/快捷入口 | `specs/mindmap-editor/spec.md` |

## 3. 非范围声明（明确保持现状）
- **暂不改造范围**：`MindMapFloatingToolbar.tsx` 顶部胶囊（暂不引入复杂自适应折叠引擎，保留当前简洁胶囊布局）、`MindMapCanvas.tsx` 画布渲染引擎（既有 7 造型/分支/概要渲染已完善，本次只改右侧面板与面板切换接线）、左侧文档分区管理与大盘导航、`MindMapPopovers.tsx` 内容编辑弹窗逻辑。
