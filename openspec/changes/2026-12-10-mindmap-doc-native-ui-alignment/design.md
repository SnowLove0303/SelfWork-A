# Design: Native BlockEditor UI Alignment & Storage-Layer Lazy Persistence

## 1. Architectural Principle (AIstudy-Public Parity + Zero Second UI)
In `SnowLove0303/AIstudy-Public`:
- The split/document pane **always** mounts the real document editor regardless of whether the selected MindMap node has saved content yet.
- Empty-document suppression (`isBlankDocumentSnapshot`) lives strictly in the **persistence layer**, never as a fake UI placeholder screen.

## 2. Deterministic Virtual Draft -> Seamless Materialization (Zero Remount)
1. **L2 Pure Function (`mindmapDocSynergyEngine.ts`)**:
   - `buildDeterministicNodeDocPageId(mindmapDocId, sheetId, nodeId)`: produces a deterministic, URL/SQLite-safe page ID (FNV-1a 64-bit / dual-32-bit hex digest of `buildMindMapNodeLinkKey(...)`, prefixed `page_mm_`).
   - Universality proof (Axiom 85):
     - Context-stripped: pure hash over any 3 string identifiers; zero business/sample literals.
     - Cannot be externalized to L1: deterministic identity primitive required for React key stability across virtual->persisted transition.
     - Invariant: identical `(mindmapDocId, sheetId, nodeId)` always yields identical `pageId`; distinct tuples collide with probability < 10^-15.
     - >= 2 orthogonal scenarios: (a) unbound MindMap node virtual draft -> persisted DocPage with zero unmount/IME disruption; (b) offline/re-imported MindMap node idempotent lookup without duplicate page IDs.
2. **`BlockEditor.tsx` Unified Save Gate (`persistDocBlocks`)**:
   - Add optional backwards-compatible props:
     - `isVirtualDraft?: boolean` (when `true`, `fetchBlocks` initializes one blank `p` block in memory without querying/writing DB).
     - `onBeforePersistBlocks?: (pageId: string, blocks: DocBlock[]) => Promise<boolean>` (invoked by `persistDocBlocks` before `saveDocBlocks`; returning `false` suppresses persistence of blank drafts).
     - `headerActions?: React.ReactNode` (rendered inside the existing 49px header right action group — single bar, zero stacking).
   - Route all `saveDocBlocks(...)` calls inside `BlockEditor.tsx` through `persistDocBlocks(page.id, nextBlocks)`.
3. **`useMindMapDocSynergy.ts` Materialization Flow**:
   - Exposes `activeEditorPage: DocPage | null` and `isActivePageVirtualDraft: boolean`:
     - If `selectedBoundPage` exists -> `activeEditorPage = selectedBoundPage`, `isVirtualDraft = false`.
     - Otherwise -> `activeEditorPage = { id: buildDeterministicNodeDocPageId(...), title: selectedNode.title, icon: '📄', partitionId: MINDMAP_DOC_PARTITION_ID, ... }`, `isVirtualDraft = true`.
   - `beforePersistBlocks(pageId, blocks)`:
     - If `pageId` is already persisted (`pagesById.has(pageId)`) -> return `true`.
     - Check `summarizeDocBlocksContent(blocks).hasMeaningfulContent`:
       - If `false` -> return `false` (empty browse/erase never writes junk rows!).
       - If `true` -> materialize `DocPage` (`id = pageId`) + `mindmap_doc_links` row via serialized `persistQueueRef`, update `allDocPages` & `docLinks` in memory, and return `true` so `BlockEditor` immediately writes `doc_blocks` under the exact same `pageId`!
   - Because `activeEditorPage.id` stays identical before and after materialization, `<BlockEditor key={activeEditorPage.id}>` **never unmounts**, preserving cursor position, IME composition, and undo stack!

## 3. Single-Header Synergy UI & Option A `文档` Tab
- `MindMapDocSynergyPane.tsx` becomes a razor-thin host (<160 lines) rendering `<BlockEditor>` directly at 100% height with compact `headerActions` (`关联已有/换绑` popover, `解绑`, `并排↔文档` toggle) inside `BlockEditor`'s single 49px header bar.
- In `MindMapView.tsx`:
  - Switching to `viewMode === 'doc'` automatically opens `isOutlineOpen = true` (left MindMap outline tree + right full-width native `BlockEditor`, matching Screenshot 2's visual grammar with the MindMap tree as the live directory) and closes `rightPanelMode = 'closed'`.
  - Left outline tree rows show a compact sky-blue `FileText` indicator when `docSynergy.nodeDocBadges.has(node.id)`.
  - Switching to `viewMode === 'split'` auto-collapses `isOutlineOpen = false` and `rightPanelMode = 'closed'` for clean 60:40 left-map / right-doc workspace.
