# Design: 移除思维导图画布顶栏方案

```mermaid
flowchart TB
  CanvasView["MindMapView (canvas mode)"] --> TopBreadcrumb["左上角极简返回与路径胶囊"]
  CanvasView --> Canvas["MindMapCanvas (全高全宽占满画布)"]
  CanvasView --> StylePanel["MindMapStylePanel (右侧 样式/画布 属性区)"]
  CanvasView --> SearchBar["Ctrl+F 悬浮搜索框 (按需呼出)"]
  CanvasView --> CtxMenu["MindMapContextMenu (节点右键呼出)"]
```

- **全空间释放**：去除原 `h-11` 的 `<MindMapToolbar>`，让 `MindMapCanvas` 直接占据完整工作区高度。
- **零编译残留**：遵循 `tsconfig.json` `noUnusedLocals: true`，同步清理 `MindMapView.tsx` 内不再消费的 `ioModalState`、`handleImportTree`、`handleZoomStep`，保留 `handleRecenter` 与 `handleResetView` 供 `Ctrl+0`（恢复 100% 并居中）使用。
- **文件维度收口预留**：`MindMapIOModal.tsx` 不删除，后续接入 `MindMapPartitionView` 文件卡片菜单即可零成本复用。
