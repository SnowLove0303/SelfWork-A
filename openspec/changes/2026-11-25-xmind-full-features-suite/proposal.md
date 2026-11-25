# Proposal: 全量实装 Xmind 逆向核心导图功能体系（无顶栏快捷键与画布内收口）

## 1. 原始需求与事实指纹
> 接下来准备开发逆向出来的功能
> 全量开发，不分先后，直接使用/plan+/goal，结合Ps-openspec 体系

结合前序已冻结的画布架构铁律：
- 保持**画布零顶栏 UI**（不引入顶栏按钮堆砌），所有新增功能通过 **快捷键 + 节点/画布右键菜单 + 节点内徽章/就地浮层 + 右侧属性面板** 收口；
- 保持文档内嵌导图 `MindMapEmbedBlock.tsx` 与分区存储引擎 `db.ts` 完全向后兼容。

## 2. 1:1 需求物理对账矩阵 (RTM)

| 需求 ID | 模块名称 | 因果定位与实现落点 | 对应任务 |
| :--- | :--- | :--- | :--- |
| **REQ-XM-00** | 多选、框选、连续区间归并 (`wA`) 与整图文档级 Undo 快照底座 | `[Root Source]` `src/types/mindmap.ts` 定义全量文档扩展字段与 `MindMapHistorySnapshot`；`src/components/mindmap/treeOps.ts` 实现 `groupContiguousSiblingRanges`、`MindMapDocument` 全量快照撤销与多选/框选命中；`MindMapView.tsx` 托管 `selectedIds` 与全文档快照 Undo/Redo | Task 1, Task 2 |
| **REQ-XM-01** | 联系 / 关联线 (`Relationship`) | `[State Transition]` `MindMapView.tsx` 实现 3 态创建会话（双选直连/单选预览/空白自动生成自由主题连线）、控制点偏移、文字编辑与删除；`MindMapCanvas.tsx` 渲染可点击高亮曲线/直线与拖动控制手柄 | Task 3 |
| **REQ-XM-02** | 概要 (`Summary`) 与 外框 (`Boundary`) | `[State Transition]` `layout.ts` 计算兄弟连续区间括号路径与 `SummaryTopic` 递归子布局、`Boundary` 包围矩形（`children` 区间模式 + `parent` 自由/独立概要子树模式）；`MindMapCanvas.tsx` 渲染外框、括号与可编辑概要分支 | Task 4 |
| **REQ-XM-03** | 自由主题 (`Floating Topic`)、标注 (`Callout`) 与 分区框 (`Zone`) | `[State Transition]` `layout.ts` 支持脱离子树自由布局与拖拽坐标计算；`MindMapCanvas.tsx` 与 `MindMapView.tsx` 支持双击空白建自由主题、右键/快捷键加节点标注气泡与画布分区框拖拽缩放 | Task 5 |
| **REQ-XM-04** | 笔记 (`Notes`)、自由标签 (`Label`) 与 主题内链 (`Topic Link`) | `[Consumer Sink]` `src/components/mindmap/MindMapPopovers.tsx` 提供紧凑就地浮层（`F4` 笔记、`F3` 标签、`Ctrl+Shift+K` 主题内链跳转）；`NodeCardItem` 渲染小图标徽章与标签胶囊，点击标签筛选高亮，点击内链平滑聚焦目标节点 | Task 6 |
| **REQ-XM-05** | 待办 (`To-Do`) 与 扩展任务 (`Task`) 引擎 | `[State Transition / Consumer Sink]` `NodeCardItem` 渲染可点击前缀复选框（`Ctrl+T`）与父节点完成度汇总角标；`Ctrl+1..7` 快捷优先级；`MindMapStylePanel.tsx` 与浮层支持起止日期、工期/进度百分比与负责人设置 | Task 7 |
| **REQ-XM-06** | 图片 (`Image`)、公式 (`Equation` KaTeX) 与 本地附件 (`Attachment`) | `[State Transition / Consumer Sink]` `layout.ts` 计入图片/公式/徽章尺寸；`NodeCardItem` 接入本地图片预览、KaTeX 公式安全渲染与本地附件点击打开 | Task 8 |
| **REQ-XM-07** | 无顶栏操作总收口（右键层级菜单 + 快捷键矩阵 + `MindMapIOModal` 导出同步） | `[Consumer Sink]` 更新 `MindMapContextMenu.tsx` 分组子菜单、`MindMapStylePanel.tsx` 扩展选中关联线/外框/自由主题/标注/任务编辑能力，同步更新 `MindMapIOModal.tsx` SVG/Markdown 导出逻辑 | Task 9, Task 10 |

## 3. 法定双清单（施工图纸审批边界）

### 拟变文件清单（门禁 2 获批后按单焦点任务逐项实施）
1. `src/types/mindmap.ts` — `[Root Source]` 全量扩展 `MindMapNode`、`MindMapDocument`、`MindMapRelationship`、`MindMapSummary`、`MindMapBoundary`、`MindMapCallout`、`MindMapZone`、`MindMapFloatingNode`、`MindMapTask`、`MindMapAttachment`、`MindMapNodeImage`。
2. `src/components/mindmap/treeOps.ts`（新建）— `[Root Source / State Transition]` 抽离高内聚纯函数：树查找/克隆、环路校验与拖拽重挂载、`wA` 连续兄弟区间归并（`groupContiguousSiblingRanges`）、`insertSummary`、`insertBoundary`、防重复/防自环校验，便于单元测试直接验证！
3. `src/components/mindmap/layout.ts` — `[State Transition]` 计算节点自适应尺寸（含图片/公式/To-Do/标签/徽章）、普通树与自由主题双轨布局、概要括号与概要递归布局、外框联合包围盒计算。
4. `src/components/mindmap/MindMapCanvas.tsx` — `[Consumer Sink]` 渲染 `Zone`、`Boundary`、普通连线、`Summary` 括号、`Relationship` 贝塞尔/直线与控制柄、`Callout` 气泡、`To-Do` 复选框、`Label` 胶囊、`Note`/`Image`/`Equation`/`TopicLink`/`Attachment`、空白双击创建自由主题、`Shift+拖拽` 矩形框选、关联线交互橡皮筋预览。
5. `src/components/mindmap/MindMapPopovers.tsx`（新建）— `[Consumer Sink]` 轻量就地浮层组件集：`Notes` 多行编辑器（`F4`）、`Label` 胶囊输入（`F3`）、`TopicLink` 节点选择器、`Equation` LaTeX 实时预览输入、`Callout` / `Task` 快捷编辑浮窗。
6. `src/components/mindmap/MindMapContextMenu.tsx` — `[Consumer Sink]` 重构为紧凑分组菜单（基础编辑 + 结构：关联/概要/外框/标注 + 内容：笔记/标签/待办/任务/内链/图片/公式 + 空白画布右键：新建自由主题/分区框/居中视图）。
7. `src/components/mindmap/MindMapStylePanel.tsx` — `[Consumer Sink]` 按当前选中对象（节点 / 关联线 / 外框 / 分区）自适应呈现「样式 / 任务 / 画布」真实配置区。
8. `src/components/mindmap/MindMapIOModal.tsx` — `[Consumer Sink]` 同步支持 Markdown 导出附带备注/To-Do/标签，SVG 导出附带关联线/概要/外框/自由主题。
9. `src/components/MindMapView.tsx` — `[State Transition]` 全画布多选、整图 `MindMapHistorySnapshot` 撤销栈、完整快捷键表调度、全元素增删改协调。
10. `scripts/mindmap-treeOps.test.mjs` / `tests/`（新建）— `[Verification]` 针对 `treeOps.ts` 与 `layout.ts` 核心纯算法（`wA` 区间归并、概要/外框非法拦截、关联线防自环、拖拽防环、布局边界）的自动化回归断言脚本（含负向反例 >= 30%）。

### 保持现状承诺清单 (Leave-as-is)
1. **画布零顶栏禁令**：严格不再恢复任何顶部水平功能区 UI（`MindMapToolbar` 保持删除状态）。
2. **文档内嵌导图兼容隔离**：`src/components/docs/editor/MindMapEmbedBlock.tsx` 保持既有调用接口 100% 兼容，不破坏文档页交互。
3. **存储底层与非导图模块**：`src/services/db.ts`、`src-tauri/`、`MindMapPartitionView.tsx` 以及快速启动器/文档编辑器/任务备忘录/数据库模块保持现状。
