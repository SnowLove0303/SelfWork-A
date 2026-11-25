# Design: 参考 Xmind 四区空间悬浮布局

```mermaid
flowchart TB
  CanvasContainer["全幅画布容器 (relative flex-1)"] --> TopLeft["top-3.5 left-3.5: 返回分区 / 面包屑"]
  CanvasContainer --> TopCenter["top-3.5 left-1/2: MindMapFloatingToolbar (6+1 悬浮胶囊)"]
  CanvasContainer --> TopRight["top-3.5 right-3.5: 快捷标记弹层 + 侧栏折叠开关"]
  CanvasContainer --> SearchBar["top-14 right-3.5: Ctrl+F 搜索浮层 (避让胶囊)"]
  CanvasContainer --> BottomRight["bottom-3.5 right-3.5: 主题数 | 缩放%"]
  RootFlex["主横向容器"] --> CanvasContainer
  RootFlex --> RightPanel["MindMapStylePanel (isInspectorOpen 受控，未选节点默认进画布 Tab)"]
```

- **精准避让与分层**：`top-3.5` 三段悬浮控件（左、中、右）全部放在画布容器内部，因此当右侧面板展开/收起时，居中的插入胶囊和右上角的侧栏开关会**自动跟随画布净宽度居中与对齐**，绝不遮挡或溢出。
- **状态驱动禁用态**：`MindMapFloatingToolbar` 与右上角标记按钮均严格消费当前选中节点的类型判定（复用 `findNodeInSnapshot` 返回的 `isTreeRoot` / `isSummaryTopic`），杜绝点出无效报错。
