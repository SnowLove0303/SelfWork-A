# Change: Align MindMap-Document Synergy with Native BlockEditor UI & AIstudy-Public Transparent Lazy Persistence

## Why
Phase 1 (`d87168b`) placed a custom `<textarea>` lazy-starter screen and an extra 40px header bar in front of SelfWork's existing `BlockEditor` whenever a MindMap node had no persisted document yet. Compared directly against `SnowLove0303/AIstudy-Public` (`KnowledgeSplitWorkspace.tsx` + `KnowledgeDocumentWorkspace.tsx`) and SelfWork's native Docs UI, this introduced a redundant second UI layer and stacked double headers instead of mounting the real native `BlockEditor` immediately.

## What Changes
- **R1 Direct Native `BlockEditor` UI (Zero Fake Starter)**: Remove the custom `<textarea>` starter card completely. Selecting any MindMap node in `并排` or `文档` mode immediately mounts SelfWork's native `BlockEditor` UI (same 49px header bar, icon/cover/H1 title, block canvas, `/` slash menu, outline/backlinks drawer, and bottom word-count/reading-time bar).
- **R2 Storage-Layer Transparent Lazy Materialization (Zero Unmount / Zero Cursor Loss)**: Unbound nodes receive a deterministic in-memory virtual draft `DocPage` whose stable ID (`buildDeterministicNodeDocPageId`) matches the ID persisted upon first meaningful edit. Browsing empty nodes writes 0 rows to `doc_pages` / `doc_blocks` / `mindmap_doc_links`; the first real content/block/meta edit transparently materializes the page & link without remounting `BlockEditor` or losing cursor/IME state.
- **R3 Single Native 49px Header Bar**: Remove the duplicate 40px top synergy bar above `BlockEditor`; inject compact link/unbind/mode-toggle actions directly into `BlockEditor`'s existing 49px header via an optional `headerActions` slot.
- **R4 Option A Integrated `文档` Tab (Left MindMap Outline Tree + Right Native `BlockEditor`)**: Switching to `文档` mode auto-opens the left docked MindMap outline navigation tree (with subtle doc indicators on nodes that have written docs) alongside full-width native `BlockEditor`, matching SelfWork's native Docs visual layout while keeping the MindMap tree as the live directory.
- **R5 Preserve Verified Synergy Infrastructure**: Keep 60:40 draggable split + narrow-screen auto-degrade, compact node card doc badge, strict bidirectional title sync, non-empty bound doc deletion confirmation guard + `Ctrl+Z` restore, and `DocsView`'s collapsed 「导图关联文档」 accordion.

## Impact
- Affected specs: `mindmap-doc-native-ui-alignment` (new delta aligning MindMap-Doc synergy UI & lazy storage).
- Affected code:
  - L2 Pure Engine: `src/components/mindmap/mindmapDocSynergyEngine.ts` (add deterministic `buildDeterministicNodeDocPageId`)
  - L4 Editor Reuse: `src/components/docs/editor/BlockEditor.tsx` (unified `persistDocBlocks` hook with `isVirtualDraft` + `onBeforePersistBlocks` + optional `headerActions` slot)
  - L4 Synergy Hook & Thin Host: `src/components/mindmap/useMindMapDocSynergy.ts`, `src/components/mindmap/MindMapDocSynergyPane.tsx`, `src/components/MindMapView.tsx`
  - Tests: `scripts/test-mindmap-engines.mjs`, `scripts/verify-mindmap.mjs`
