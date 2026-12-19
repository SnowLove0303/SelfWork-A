# Design: Docs Context Menu, Docked AI Panel & Toggleable Format Toolbar

## 1. L0–L4 Layering & Tri-Partite Allocation

| Layer | File | Responsibility |
| :--- | :--- | :--- |
| **L1 (Policy)** | `src/components/docs/editor/docEditorPolicies.ts` | `DOC_FORMAT_TOOLBAR_POLICY` (storage key, default collapsed, command types) |
| **L4 (AI Dock)** | `src/components/DocsView.tsx`, `src/components/docs/ai/DocsAiPanel.tsx` | Flex-docked side-by-side stage (`flex-1 min-w-0` + `w-[372px] shrink-0 border-l`), zero overlap on document content |
| **L4 (Editor & Menus)** | `MilkdownDocSurface.tsx`, `MilkdownFloatingUi.tsx`, `DocEditorContextMenu.tsx`, `DocEditorControlsBar.tsx`, `BlockEditor.tsx` | Unified `MilkdownEditorCommand` execution via `MilkdownDocSurfaceHandle.execCommand`, rich selection/canvas context menus with viewport clamp, and collapsible formatting toolbar |
