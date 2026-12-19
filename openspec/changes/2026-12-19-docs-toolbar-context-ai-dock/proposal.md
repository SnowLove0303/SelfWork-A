# Proposal: Docs Rich Context Menu, Docked AI Panel & Toggleable Format Toolbar (`2026-12-19-docs-toolbar-context-ai-dock`)

## Why
1. **Context menu lacks basic editing tools (`ISSUE-01`)**: Right-clicking selected text in Milkdown only shows AI actions and comment — missing Copy, Cut, Paste, Select All, inline formatting, and block-type transforms.
2. **AI Assistant occludes document content (`ISSUE-02`)**: `DocsAiPanel` uses `absolute right-3 top-[57px]` positioning, covering the right third of the document body and hiding long lines/paths.
3. **No toggleable formatting toolbar (`ISSUE-03`)**: Users who prefer click-based formatting need an optional, collapsible formatting toolbar in addition to `/` slash commands and keyboard shortcuts.

## What Changes
- **L1 Policy (`src/components/docs/editor/docEditorPolicies.ts`)**: Add `DOC_FORMAT_TOOLBAR_POLICY` (storage key, default collapsed, command catalog).
- **L4 AI Dock Layout (`src/components/DocsView.tsx`, `src/components/docs/ai/DocsAiPanel.tsx`)**: Replace `absolute` floating overlay with a flex-docked right panel (`w-[372px] shrink-0 border-l`) inside the horizontal stage container so editor content reflows without overlap.
- **L4 Context Menus & Format Toolbar (`MilkdownDocSurface.tsx`, `MilkdownFloatingUi.tsx`, `DocEditorContextMenu.tsx`, `DocEditorControlsBar.tsx`, `BlockEditor.tsx`)**:
  - Expose `execCommand(cmd)` on `MilkdownDocSurfaceHandle` and wire toolbar + context menu editing/formatting/block-conversion commands.
  - Upgrade `MilkdownSelectionContextMenu` (Copy/Cut/Paste/SelectAll + B/I/S/Code + block conversion + viewport clamp) and `DocEditorContextMenu` (Paste/SelectAll/Insert block).
  - Add toggleable formatting toolbar (`doc-format-toolbar-toggle` + `doc-format-toolbar`) persisted to `localStorage`.
- **Verification**: Add CDP E2E probes in `scripts/verify-docs-editor.mjs` & `scripts/verify-docs-ai.mjs`; run `pnpm check`, `pnpm build`, `verify:docs:editor`, `verify:docs:ai`, `verify:docs`, `verify:geometry`, and independent `/ortho-audit`.

## Impact
- **Strictly isolated to Docs module only**. Zero changes to MindMap, Tasks, Launcher, Compare, SQLite schema, or Rust backend.
