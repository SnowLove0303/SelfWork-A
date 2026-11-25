# Tasks: 聚焦样式区域全面复制 Xmind 样式管理与整洁排版架构 (`2026-11-25-mindmap-style-panel-xmind-parity`)

> **单焦点执行锁纪律**：同一时刻严格仅有 1 个任务处于 `[-]` 状态，每步均须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 在 `styleEngine.ts` 补全多选混合态摘要计算 `resolveMultiSelectionStyleSummary` 与单测 (`style:multi-mixed-engine`)**
  - **范围**：`src/components/mindmap/styleEngine.ts`、`scripts/mindmap-treeOps.test.mjs`。
  - **内容**：新增纯函数解析多选节点的样式一致性，精确区分单一有效值与 `mixed` 冲突值；增补正向+负向混合冲突测试用例（含边界空数组）。
  - **实测验证**：`node "scripts/mindmap-treeOps.test.mjs"` Exit 0、`pnpm check` Exit 0。

- [x] **Task 2: 新建 Xmind 风格弹层与紧凑排版原语库 `MindMapStylePrimitives.tsx` (`style:popover-primitives`)**
  - **范围**：新建 `src/components/mindmap/MindMapStylePrimitives.tsx`。
  - **内容**：实现 `StylePopoverPortal`（防滚动裁剪 `fixed` 定位 + 外部点击/`Escape` 关闭）、`ColorWell`（单胶囊触发 + 向左弹出 9 列色板/无色/Hex/自定义色 + `mixed` 指示）、`ShapeGroupPopover`、`QuickStylePopover`、`UpdateStylePopover`、`SectionCollapse`、`PanelField`、`DividerLine`。
  - **实测验证**：`pnpm check` Exit 0。

- [x] **Task 3: 按 Xmind `268px` 架构全面重构 `MindMapStylePanel.tsx` 与 `MindMapView.tsx` 右栏双模分权 (`style:panel-xmind-overhaul`)**
  - **范围**：`src/components/mindmap/MindMapStylePanel.tsx`、`src/components/MindMapView.tsx`。
  - **内容**：
    1. `MindMapStylePanel` 升宽至 `268px`，全量使用 `MindMapStylePrimitives` 替换内联色块/形状/快速样式墙，底部统一 `更新样式 ▾` + `重设样式`；
    2. 彻底移除样式栏内的「任务」Tab 与 `<details>内容附加</details>`，保留含图时的 `图片尺寸` 条件样式调节；无选区直接落入「画布主题」，消除死灰 Tab；多选模式接入 `resolveMultiSelectionStyleSummary` 混合态提示；
    3. `MindMapView` 将 `isInspectorOpen` + `isMarkerMenuOpen` 统一为 `rightPanelMode: 'closed' | 'format' | 'marker'`，删除右上角重叠悬浮的 Marker 抽屉，在右侧 `268px` 栏互斥呈现纯「格式」与纯「标记」视图。
  - **实测验证**：`pnpm check` Exit 0、`pnpm build` Exit 0、`node "scripts/mindmap-treeOps.test.mjs"` Exit 0。

- [x] **Task 4: 实机/渲染回归验证、VS Code 原生 Diff 检阅与发布更新 (`style:verify-and-release`)**
  - **实测验证**：`pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0（如用户需要更新 `.exe`），确认运行零报错，完成 OpenSpec 校验并归档。

- [x] **Task 5: 依据 Xmind `2475.js` + `vana.css` 深度逆向实测清除全部剩余横向分段按钮墙 (`style:xmind-select-parity`)**
  - **实测验证**：`node "scripts/mindmap-treeOps.test.mjs"` (`26 passed, 0 failed`)、`pnpm check` Exit 0、`pnpm tauri build --no-bundle` Exit 0、`openspec validate --strict` Exit 0。
