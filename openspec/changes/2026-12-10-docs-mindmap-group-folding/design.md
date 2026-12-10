# Design: Per-MindMap Collapsible Grouping in DocsView

## L2 Pure Grouping Primitive (`mindmapDocSynergyEngine.ts`)
- `groupMindMapLinkedPages(pages: readonly DocPage[]): MindMapLinkedPageGroup[]`:
  - Keyed by `p.properties?.mindmapSource?.mindmapDocId` (fallback to normalized title or `'__unassigned__'` — zero UI prose literals in L2).
  - Returns `{ groupKey: string; mindmapDocId: string | null; mindmapTitle: string; pages: DocPage[]; latestUpdatedAt: number }[]` sorted by `latestUpdatedAt` descending, with pages inside each group sorted by `updatedAt` descending.
  - Axiom 85 4-part proof: zero business/sample literals; pure deterministic grouping invariant over any set of pages with optional source metadata; reusable across Docs sidebar, search results, and export selectors.

## L4 Sidebar UI (`DocsView.tsx`)
- Maintain `expandedMindMapGroups: Set<string>` (default empty -> every MindMap folder starts collapsed; persisted in `localStorage` under `sw_docs_expanded_mindmap_groups_v1`).
- Effective expansion for a group: `Boolean(searchFilter.trim()) || expandedMindMapGroups.has(group.groupKey) || group.pages.some((p) => activeType === 'page' && p.id === activeId)`.
- Clicking a MindMap group header toggles `group.groupKey` in `expandedMindMapGroups` (clicking when auto-expanded solely via active page toggles explicitly cleanly).
- Render consistent folder styling matching `私人` sub-partitions (`ChevronDown` rotating `-90deg`, `Network`/`Folder` icon, truncated map title, right-aligned tabular count badge, indented child doc list when expanded).
