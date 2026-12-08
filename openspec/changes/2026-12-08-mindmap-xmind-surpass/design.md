# Design: MindMap Xmind-Surpass Architecture (L0–L4 & Tri-Ledger)

## 1. Architecture & Layer Separation (Axiom 84 / 97)

```mermaid
flowchart TD
    L0["L0 Protocol Constants (CRC32 poly, PKZIP signatures, ICS RFC5545 headers)"]
    L1["L1 Pluggable Schema & Catalogs (src/types/mindmap.ts, catalogs.ts: 8 marker groups, 8 templates, 15 structure specs)"]
    L2["L2 Cohesive Pure Engines (zipCodec, xmindCodec, structureLayout, focusAndFilter, treeOps, outlinerOps, ganttEngine, pitchEngine, canvasTools)"]
    L3["L3 ACL Boundary (src/services/db.ts sheet normalization, src/services/mindmapTaskSync.ts Tasks bridge)"]
    L4["L4 Modular Views (MindMapView orchestrator + Canvas, Outliner, Gantt, Pitch, IOModal, SheetTabs, FilterBar, KeyAssist, TemplateModal)"]

    L0 --> L2
    L1 --> L2
    L2 --> L3
    L2 --> L4
    L3 --> L4
```

### Tri-Ledger Separation
- **Engine Primitives (`L2`)**: Zero business/domain literals, zero DB imports, zero DOM access in pure engines (`zipCodec.ts`, `xmindCodec.ts`, `structureLayout.ts`, `focusAndFilter.ts`, `outlinerOps.ts`, `ganttEngine.ts`, `pitchEngine.ts`, `canvasTools.ts`).
- **Pluggable Schema (`L1`)**: `MINDMAP_MARKER_CATALOG`, `MINDMAP_TEMPLATES`, `MINDMAP_STRUCTURE_SPECS`, `MINDMAP_NODE_SHAPES` declared as pure data tables in `src/components/mindmap/catalogs.ts` and `src/types/mindmap.ts`. Replacing any template or marker set requires `git diff == 0` in all `L2` engines.
- **Sample Fixtures**: Test fixtures live solely in `scripts/test-mindmap-engines.mjs` and `scripts/mindmap-treeOps.test.mjs`.

## 2. Class A–D Classification & Axiom 85 Four-Part Universality Proofs
All new `L2` modules are **Class D (Missing Universal Primitives)**:

1. **`zipCodec.ts` & `xmindCodec.ts` (RFC 1951/PKZIP + Xmind/OPML/Markdown/SVG)**:
   - *Context Stripping*: Operates on arbitrary binary byte streams and recursive tree graphs with zero assumptions about user domain or filenames.
   - *Why Not Externalizable*: Binary PKZIP central directory parsing, CRC32 verification, and recursive tree serialization are algorithmic invariants, not static config.
   - *Universal Invariant*: `unzip(zip(entries))` preserves exact byte sequences and UTF-8 entry names; `xmindToDoc(docToXmind(doc))` preserves sheet count, node hierarchy, markers, notes, overlays, and image blobs; invalid signatures/truncated buffers deterministically return `{ ok: false }`.
   - *>= 2 Orthogonal Scenarios*: (a) Multi-sheet `.xmind` workbook with embedded PNG resources + relationships + boundaries; (b) OPML 2.0 outline from an unrelated RSS/outliner tool + malformed corrupt ZIP rejection.
2. **`structureLayout.ts` (Composable Multi-Structure Tree Geometry Engine)**:
   - *Context Stripping*: Computes relative bounding boxes `(x, y, width, height)` and SVG edge paths purely from node dimensions and declared `MindMapStructureType`.
   - *Why Not Externalizable*: Spatial packing (horizontal/vertical trees, alternating timelines, angled fishbone spines, curly braces, matrix grids) requires recursive geometric measurement.
   - *Universal Invariant*: Every node receives finite `(x, y, width, height)` coordinates; sibling bounding boxes never overlap; any subtree can override its local `structure` and compose inside any parent structure via a uniform `{ rootLayout, bounds, subtreeLayouts, pendingEdges }` contract.
   - *>= 2 Orthogonal Scenarios*: (a) Pure single-structure trees across all 15 structure types; (b) Mixed-structure tree (`both` root with `timeline-h` branch + `org-down` branch + `fishbone-l` branch).
3. **`focusAndFilter.ts` & `treeOps.ts` Extensions**:
   - *Context Stripping*: Pure tree traversal, predicate evaluation, and numbering radix conversion (`arabic`/`alpha`/`roman`).
   - *Why Not Externalizable*: Structural tree wrapping (`applyInsertParentTopic`), range index maintenance on sibling boundaries/summaries, and recursive predicate matching are graph invariants.
   - *Universal Invariant*: Tree parent-child acyclicity and boundary/summary range bounds remain valid after every mutation; numbering is purely derived (never mutates `node.title`).
   - *>= 2 Orthogonal Scenarios*: (a) Multi-sibling wrap with existing boundary index shift; (b) Multi-predicate spotlight filter (marker + task status) on a deep tree with floating topics.
4. **`outlinerOps.ts`, `ganttEngine.ts`, `pitchEngine.ts`, `canvasTools.ts`**:
   - *Context Stripping*: Generic tree-to-list indent/outdent, date-interval projection + RFC 5545 `.ics` formatting, tree-to-slide state machine, and 2D AABB alignment/snap math.
   - *Why Not Externalizable*: Graph transformations, interval arithmetic, and geometric alignment/snapping are universal algorithmic primitives.
   - *Universal Invariant*: Every outliner indent/outdent preserves total node count (conservation); Gantt date parsing rejects invalid dates without NaN; Pitch navigation stays strictly within `[0, slides.length - 1]`; AABB align/distribute preserves box dimensions.
   - *>= 2 Orthogonal Scenarios*: (a) Deeply nested tree indent/outdent + root protection; (b) Cross-year Gantt schedule + missing-date task filtering + floating-topic alignment/zone folding.

## 3. Concrete Examples (Axiom 92)
- **Positive Example (Mixed Structure)**: Input: Root (`both`) -> Child 1 (`timeline-h`, 3 milestones), Child 2 (`org-down`, 2 roles). Decision: Root dispatches Child 1 to horizontal timeline placer and Child 2 to top-down org placer, then shifts both returned boxes relative to root anchors. Output: Child 1 renders horizontal spine with alternating milestone cards; Child 2 renders top-down org bus; zero overlaps.
- **Heterogeneous Example (Tasks Bidirectional Sync)**: Input: MindMap node `"发布 v2.0"` with `task: { status: 'doing', priority: 1, endDate: '2026-12-20' }`. Decision: `syncMindMapTasksToWorkbench` checks `TasksStorageData` for tag `mm:<docId>:<nodeId>`; creates/updates `TaskItem` with mapped priority `p1` and `dueDate: '2026-12-20'`. Output: Task appears in SelfWork Tasks module; toggling it `done` in Tasks and clicking pull-back updates the MindMap node to `status: 'done', progress: 100`.
- **Boundary / Negative Example**: Input: `applyInsertParentTopic(snap, ['root'])` or `decodeZip(Uint8Array([0,1,2]))`. Decision: Root cannot be wrapped; invalid PKZIP magic fails fast. Output: `{ ok: false, reason: 'CANNOT_WRAP_ROOT' }` / `{ ok: false, error: 'INVALID_ZIP_ARCHIVE' }` with zero state mutation.

## 4. State Machine for View Modes & Focus
```mermaid
stateDiagram-v2
    [*] --> Partitions
    Partitions --> CanvasMap: openDocument / createFromTemplate / importFile
    CanvasMap --> Outliner: switchMode(outliner)
    Outliner --> CanvasMap: switchMode(map)
    CanvasMap --> Gantt: switchMode(gantt)
    Gantt --> CanvasMap: switchMode(map)
    CanvasMap --> Pitch: enterPitchMode
    Pitch --> CanvasMap: exitPitchMode / Escape
    CanvasMap --> MapShot: startMapShot
    MapShot --> CanvasMap: captureOrCancel
```

## 5. UI Hygiene & Anti-Monolith Rules
- Follow `ui-ux-design-engineering` (`operate` mode): 1–3 word labels, zero prose cards, `tabular-nums` for counts/dates/zoom, strict Tailwind scale opacity (`/5, /10, ..., /[0.xx]`), and zero viewport-locked header widths so `pnpm run verify:geometry` stays green across `960px..1600px`.
- Keep all new modals, views, and pure engines in dedicated modular files under `src/components/mindmap/` and `src/services/` rather than bloating `MindMapView.tsx` or `MindMapCanvas.tsx`.
