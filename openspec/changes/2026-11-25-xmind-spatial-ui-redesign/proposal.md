# Proposal: 参考 Xmind 空间区域与功能 UI 重规划（四区悬浮与右栏对齐）

## 1. 原始需求与事实指纹
> 参考Xmind重新做前面逆向的那些功能的位置区域与功能UI 规划

## 2. 1:1 需求物理对账矩阵 (RTM)

| 需求 ID | 需求描述 | 因果定位与实现落点 | 对应任务 |
| :--- | :--- | :--- | :--- |
| **REQ-UI-01** | 顶部居中悬浮插入胶囊（Xmind 红框对齐） | `[Consumer Sink]` 新建 `src/components/mindmap/MindMapFloatingToolbar.tsx`，在画布上方居中悬浮极简玻璃胶囊：包含 **联系 / 概要 / 外框 / 分区 / 标签 / 任务** 6 个状态感知图标按钮与 **`+ ▾` 插入菜单**（收口自由主题/标注/笔记/待办/内链/链接/图片/公式/附件），不放置任何基础编辑（增删改/撤销）或文件导入/导出按钮 | Task 1, Task 4 |
| **REQ-UI-02** | 右上角标记弹层与侧栏折叠控制 | `[State Transition / Consumer Sink]` `src/components/MindMapView.tsx` 托管 `isInspectorOpen` 状态并在画布右上角渲染极简悬浮控制组（快捷标记弹层 + 侧栏折叠/展开开关）；`Ctrl+F` 搜索浮层下移至 `top-14 right-3.5` 防碰撞 | Task 2, Task 4 |
| **REQ-UI-03** | 右侧「画布」配色方案升级与 UI 整理 | `[Root Source / Consumer Sink]` `src/types/mindmap.ts` 定义整图配色方案预设 `MINDMAP_COLOR_THEMES`；`src/components/mindmap/MindMapStylePanel.tsx` 支持未选节点时默认展示「画布」设置并呈现视觉色卡预设一键切换整图配色/底纹，选中辅助对象或节点时切换对应面板 | Task 3 |
| **REQ-UI-04** | 右下角极简主题计数与缩放角标 | `[Consumer Sink]` `src/components/MindMapView.tsx` 在画布右下角渲染紧凑药丸 `主题: N | 100%`，点击倍率触发 `handleResetViewAndRecenter`（`Ctrl+0` 同款）；不夹带多余按钮 | Task 4, Task 5 |

## 3. 法定双清单（施工图纸审批边界）

### 拟变文件清单（门禁 2 获批后执行）
1. `src/types/mindmap.ts` — `[Root Source]` 新增 `MindMapColorThemePreset` 与 `MINDMAP_COLOR_THEMES`（5 套整图配色方案预设）。
2. `src/components/mindmap/MindMapFloatingToolbar.tsx`（新建）— `[Consumer Sink]` 顶部居中悬浮插入胶囊（6 直达按钮 + `+ ▾` 分类插入浮层）。
3. `src/components/mindmap/MindMapStylePanel.tsx` — `[Consumer Sink]` 支持 `hasNodeSelection === false` 时默认显示「画布」Tab；新增视觉配色方案预设卡片组与零冗余布局。
4. `src/components/MindMapView.tsx` — `[State Transition / Consumer Sink]` 挂载 `MindMapFloatingToolbar`、右上角快捷标记弹层 + 侧栏开关、右下角 `主题: N | 100%` 极简 HUD、调整 `Ctrl+F` 搜索框定位避让并计算实时主题总数。

### 保持现状承诺清单 (Leave-as-is)
1. **底层引擎与数据逻辑**：`src/components/mindmap/treeOps.ts`、`layout.ts`、`MindMapCanvas.tsx`、`MindMapPopovers.tsx`、`MindMapContextMenu.tsx`、`MindMapIOModal.tsx`、`scripts/mindmap-treeOps.test.mjs` 保持稳定（不破坏任何既有功能与不变量）。
2. **文档内嵌块与存储层**：`src/components/docs/editor/MindMapEmbedBlock.tsx`、`src/services/db.ts`、`MindMapPartitionView.tsx` 与 `src-tauri/` 保持现状。
