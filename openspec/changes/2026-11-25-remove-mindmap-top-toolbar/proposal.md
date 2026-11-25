# Proposal: 移除思维导图画布顶部冗余功能区 UI

## 1. 原始需求与事实指纹
> 顶上的功能区UI去掉，上述功能我已经能在思维导图内操作并且后续会引入快捷键，你在顶上搞这些功能是多余的；包括居中、导入、导出也不要，后续我会按思维导图文件维度做功能收口；然后去逆向出Xmind上面这排功能的具体功能逻辑，至于是否开发需要依照你的逆向结果由我来决定

## 2. 1:1 需求物理对账矩阵 (RTM)

| 需求 ID | 需求描述 | 因果定位与实现落点 | 对应任务 |
| :--- | :--- | :--- | :--- |
| **REQ-01** | 移除导图画布顶部整条工具栏 UI | `[Consumer Sink]` `src/components/MindMapView.tsx` 移除 `<MindMapToolbar>` 渲染及相关引用，清理多余顶栏占用区域；删除不再被引用的 `src/components/mindmap/MindMapToolbar.tsx` | Task 1 |
| **REQ-02** | 保留画布内与快捷交互能力，补充 `Ctrl+0` 隐式重置居中 | `[State Transition]` `src/components/MindMapView.tsx` 保留右键菜单、指针拖拽重组、滚轮缩放、`Ctrl+F` 搜索、所有键盘快捷键及右侧「样式 / 画布」面板，并接入 `Ctrl+0`（100% 缩放 + 包围盒居中）隐式快捷键 | Task 1 |
| **REQ-03** | 移除居中、导入、导出顶栏触发，保留底层 IO 模块待文件维度收口 | `[Consumer Sink]` `src/components/MindMapView.tsx` 移除 `<MindMapIOModal>` 挂载及 `ioModalState`；保留 `src/components/mindmap/MindMapIOModal.tsx` 内部导出/解析能力供后续文件维度统一收口复用 | Task 1 |
| **REQ-04** | Xmind 顶部工具栏源码级逆向报告 | 已基于本地 `Xmind\resources\app.asar` 完成源码逆向并呈报，严禁本期擅自新增 Xmind 扩展 UI | 已完成（只读逆向） |

## 3. 法定双清单（施工图纸审批边界）

### 拟变文件清单（门禁 2 获批后执行）
1. `src/components/MindMapView.tsx` — `[Consumer Sink / State Transition]` 移除 `<MindMapToolbar>`、`<MindMapIOModal>` 及其无用状态/导入；新增 `Ctrl+0` 隐式重置缩放与包围盒居中。
2. `src/components/mindmap/MindMapToolbar.tsx` — `[Consumer Sink]` 删除已下线的画布顶部冗余工具栏组件，消除死代码。

### 保持现状承诺清单 (Leave-as-is)
1. **画布与内嵌块核心引擎**：`src/components/mindmap/MindMapCanvas.tsx`、`src/components/mindmap/layout.ts`、`src/components/mindmap/MindMapStylePanel.tsx`、`src/components/mindmap/MindMapContextMenu.tsx`、`src/components/docs/editor/MindMapEmbedBlock.tsx` 保持不变。
2. **文件维度收口预留资产**：`src/components/mindmap/MindMapIOModal.tsx`（含 `treeToMarkdown`、`markdownToTree`、`buildMindMapSvgString` 与 PNG 导出）保留不变，供后续文件维度收口直接接入。
3. **分区大盘与数据存储**：`src/components/mindmap/MindMapPartitionView.tsx`、`src/services/db.ts`、`src-tauri/` 及其他工作台模块严格不触碰。
