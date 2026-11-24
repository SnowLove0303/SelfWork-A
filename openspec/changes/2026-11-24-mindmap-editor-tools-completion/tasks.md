# Tasks: 补齐思维导图核心编辑工具与虚设控件闭环

> **单焦点执行锁纪律**: 同一时刻最多只有 1 个任务处于 `[-]` 状态，每项必须通过真实命令验证后方可 `[x]`。

- [x] **Task 1: 扩展 `MindMapNodeStyle` 与 `MindMapDocument` 类型契约，补齐基础排版引擎连线样式与自适应尺寸 (`mindmap:types-and-layout`)**
  - 涉及文件：`src/types/mindmap.ts`、`src/components/mindmap/layout.ts`
  - 要点：`bold`/`italic`/`branchStyle`/`canvasBg`/预设标记常量；`curve`/`elbow`/`straight` 路径生成；`getNodeDimensions` 联动 `fontSize`/`bold`/`markers`/`link` 并保持旧签名向后兼容。
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 2: 实装 `MindMapCanvas.tsx` 字体粗斜体、标记/链接渲染、右键与缩放交互底座 (`mindmap:canvas-render-and-zoom`)**
  - 涉及文件：`src/components/mindmap/MindMapCanvas.tsx`
  - 要点：渲染 `fontWeight`/`fontStyle`、`markers` 状态角标与可点击 `link` 按钮；接入指针锚定滚轮缩放与自适应背景纹理；透传节点右键上下文菜单事件；保持 `MindMapEmbedBlock.tsx` 100% 兼容。
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 3: 改造 `MindMapStylePanel.tsx` 为「样式 / 画布」双真实 Tab 并补齐文字色、标记与链接控件 (`mindmap:style-panel-completion`)**
  - 涉及文件：`src/components/mindmap/MindMapStylePanel.tsx`
  - 要点：移除永久禁用假 Tab「演说」，清理 `as` 类型绕过；在「样式」补齐文字颜色选择、`markers` 快速切换、`link` 链接编辑；「画布」承载布局方向、连线样式、彩虹分支与画布背景；遵循 `ui-ux-design-engineering` 少字高密去噪准则。
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 4: 扩展 `MindMapIOModal.tsx` 真实文件下载与 SVG / PNG 导出能力 (`mindmap:io-export-svg-png`)**
  - 涉及文件：`src/components/mindmap/MindMapIOModal.tsx`
  - 要点：保留既有 Markdown/JSON 导入与文本复制，新增基于纯几何布局生成的自包含 `.svg`、高清 `.png` 以及 `.md`/`.json` 本地文件下载。
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 5: 打通 `MindMapView.tsx` 与 `MindMapToolbar.tsx` 调度总线（IO 接线、文档配置持久化、缩放与包围盒真居中）(`mindmap:view-wiring-and-zoom`)**
  - 涉及文件：`src/components/MindMapView.tsx`、`src/components/mindmap/MindMapToolbar.tsx`
  - 要点：挂载并接线 `MindMapIOModal`；随文档保存与恢复 `layout`/`branchStyle`/`rainbowBranch`/`branchColor`/`canvasBg`；工具栏接入紧凑缩放组（`- / 100% / +`）与搜索开关；实现基于 `bounds` 与视口尺寸的真居中。
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 6: 实装节点右键上下文菜单与 `Ctrl+F` 节点搜索高亮定位 (`mindmap:context-menu-and-search`)**
  - 涉及文件：`src/components/MindMapView.tsx`、`src/components/mindmap/MindMapCanvas.tsx`（及按需抽离 `src/components/mindmap/MindMapContextMenu.tsx`）
  - 要点：视口防溢出节点右键菜单（全项接入 Undo 栈，根节点正确禁用破坏性选项）；`Ctrl+F` 搜索浮层（上下切换、自动展开祖先并居中高亮）。
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 7: 实装节点拖拽换父与同级插序（含防环校验与可视化落放指示）(`mindmap:drag-reparent-reorder`)**
  - 涉及文件：`src/components/MindMapView.tsx`、`src/components/mindmap/MindMapCanvas.tsx`
  - 要点：6px 移动阈值起拖；区分上插/子级挂载/下插三区域高亮；强制拦截根节点拖动与自我/子孙环路拖放；落放后入撤销栈。
  - **实测验证**: `pnpm check` Exit 0。

- [x] **Task 8: 全量构建、真实界面回归审计（含 `MindMapEmbedBlock` 兼容性与 UI 少字审查）、部署发布 (`mindmap:verify-and-release`)**
  - **实测验证**: `pnpm check` Exit 0、`pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0，并已热替换部署 `SelfWork.exe`。
  - **实测验证**: `pnpm check` Exit 0、`pnpm build` Exit 0、`pnpm tauri build --no-bundle` Exit 0（零警告、零错误），并在用户检阅确认后热替换部署 `SelfWork.exe`。
