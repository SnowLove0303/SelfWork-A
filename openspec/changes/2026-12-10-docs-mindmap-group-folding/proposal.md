# Change: Per-MindMap Collapsible Grouping in DocsView Sidebar

## Why
Under `文档表格` -> `导图关联文档`, all linked node documents are currently listed beneath flat non-collapsible map title labels. When multiple MindMaps accumulate dozens of node documents, expanding `导图关联文档` floods the sidebar. Users need each MindMap to act as an independently collapsible folder.

## What Changes
- Add pure L2 grouping helper `groupMindMapLinkedPages` in `src/components/mindmap/mindmapDocSynergyEngine.ts` (keyed by immutable `mindmapDocId` with fallback key, sorted by latest `updatedAt`).
- Upgrade `DocsView.tsx` `导图关联文档` section so each MindMap group renders as a collapsible folder row (`ChevronDown` + icon + title + doc count), **collapsed by default** (persisted in `localStorage`), and auto-expanded when searching or when the currently active page belongs to that MindMap.
- Add L2 unit tests in `scripts/test-mindmap-engines.mjs`.

## Impact
- Affected specs: `docs-mindmap-group-folding`
- Affected code: `src/components/mindmap/mindmapDocSynergyEngine.ts`, `src/components/DocsView.tsx`, `scripts/test-mindmap-engines.mjs`
