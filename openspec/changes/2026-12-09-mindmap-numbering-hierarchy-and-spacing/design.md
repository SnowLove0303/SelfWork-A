# Design: MindMap Hierarchical Numbering Clarity, Formats & Adjustable Spacing

## L0–L4 Layer Mapping
- **L1 (`src/types/mindmap.ts`, `src/components/mindmap/themeCatalog.ts`)**:
  - Expand `MindMapNumberingPattern` with `'chinese' | 'paren-arabic' | 'circled'`.
  - Add optional `gap?: number` to `MindMapNumberingConfig`.
  - Define SSOT constants `DEFAULT_NUMBERING_GAP = 4`, `MIN_NUMBERING_GAP = 0`, `MAX_NUMBERING_GAP = 16`, `NUMBERING_GAP_PRESETS = [0, 4, 8, 12, 16]`, and `NUMBERING_PATTERN_SPECS` (all 8 options).
- **L2 (`src/components/mindmap/focusAndFilter.ts`, `layout.ts`, `multiSelectEngine.ts`, `xmindCodec.ts`)**:
  - `focusAndFilter.ts`: export `clampNumberingGap`, `NodeNumberingEntry` (`{ label, gap, ownerNodeId }`), `computeNodeNumberingEntryMap`, and extend `formatNumberIndex` for `chinese`, `paren-arabic`, and `circled`. Keep `computeNodeNumberingMap` as a thin projection over `computeNodeNumberingEntryMap`.
  - `layout.ts`: accept `numberingEntryMap` on `MindMapDimensionContext`, compute accurate `numberingW` via `estimateTextWidth(label, 11, true) + gap + 4`, and pass `computeNodeNumberingEntryMap` in layout entrypoints.
  - `multiSelectEngine.ts`: include `gap` in `MultiSelectionNumberingSummary`, `BatchNumberingUpdate`, and `applyBatchNodeNumbering` with strict idempotence (`return false` when unchanged).
  - `xmindCodec.ts`: render numbered titles in `buildHighFidelitySvg` using `<tspan>` for the numbering badge + `<tspan dx="${gap}">` for the title so exported SVG/PNG matches canvas spacing 1:1; preserve `gap` & all 8 patterns across `.xmind` round-trip.
- **L4 (`MindMapCanvas.tsx`, `MindMapInspectorSections.tsx`, `MindMapStylePanel.tsx`, `MindMapView.tsx`, `MindMapOutlinerView.tsx`)**:
  - `MindMapCanvas.tsx`: wrap numbering badge + title/editor inside a single `flex-1 min-w-0 flex items-baseline ${justifyContentClass}` container with `style={{ columnGap: `${numberingGap}px` }}`, removing `flex-1` from the static title `<span>` so centered/right/left alignment binds numbering tightly to title while preserving `<= 0.6px` zero-jump inline edit.
  - `MindMapView.tsx` & `MindMapStylePanel.tsx` & `MindMapInspectorSections.tsx`: expose `parentId`, `parentNumbering`, `childCount`, `activeNumberingOwnerId`, and `activeNumberingOwnerConfig` on `SelectedNodeInspectorMeta`; add `当前同级` / `下级子主题` segmented target switch (defaulting all non-root nodes `parentId != null` to `当前同级`, and roots to `下级子主题`, with subtle active-dot indicator when the inactive scope already has numbering configured), all 8 format options, and the `0–16px` adjustable `编号间距` slider + preset readout (also directly accessible on inherited-numbered nodes).
  - `MindMapOutlinerView.tsx`: pass `numberingEntryMap` and apply `gap` cleanly to Outliner rows.
