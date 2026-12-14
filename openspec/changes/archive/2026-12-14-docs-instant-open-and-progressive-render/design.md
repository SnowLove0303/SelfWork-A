# Design: Instant Existing-Document Switching and Progressive Rendering

## 1. Three-Way Split & Class A–D Boundary
- **Engine Primitives (`L2`)**:
  - `src/utils/docRenderPipeline.ts`: Generic `DocRecordCache<T>` (bounded LRU with epoch invalidation), progressive block chunking math (`computeInitialBlockRenderCount`, `computeNextBlockRenderCount`, `resolveExpandedBlockRenderCount`), and incremental inverted backlink indexer (`createBacklinkIndexState`, `upsertBacklinkIndexPage`, `removeBacklinkIndexPage`, `queryBacklinksFromIndex`). Zero workspace/page IDs, zero UI labels, zero `localStorage`/Tauri calls.
  - `src/components/docs/editor/codeHighlight.ts`: Precompiled language `RegExp` cache + bounded highlight string cache (pure string transformation).
- **Pluggable Policy Schema (`L1`)**:
  - `DEFAULT_DOC_RENDER_POLICY` in `src/utils/docRenderPipeline.ts`: `{ initialChunkSize: 36, chunkStepSize: 40, blocksCacheCapacity: 48, rowsCacheCapacity: 24, highlightCacheCapacity: 120, mermaidCacheCapacity: 48, coldSkeletonDelayMs: 60 }`. Swapping any threshold or running unit tests with custom policy values requires zero edits to L2 algorithms.
- **Sample Fixtures (`L1` Tests)**:
  - Synthetic multi-page/multi-block fixtures inside `scripts/test-doc-render-pipeline.mjs` (orthogonal normal, long 300-block, deep heading jump, cross-page backlinks, DB epoch reset, empty/corrupt/negative edge cases).
- **Class Classification**: **Class D (Missing Universal Performance & Rendering Primitives)**. Approved for L2/L3/L4 with zero business literals.

## 2. Axiom 85 Four-Part Universality Proof
1. **Situational Detachment**: Removing any specific document (`02.3-02.5`, MindMap-linked docs, or any user collection) leaves every cache, progressive chunk planner, incremental backlink index, precompiled highlighter, and DB verified-path registry intact for arbitrary block documents and database collections.
2. **Non-Externalizable Rationale**: React commit batching, LRU epoch coherency, `RegExp` object precompilation, `IntersectionObserver` viewport gating, and SQLite init-check caching are runtime execution invariants that cannot be solved via static config files alone.
3. **Universal Invariants Declared**:
   - **Cache Coherence**: Every `save*`, `delete*`, `softDelete*`, `healDocumentBlocks`, and portable DB swap/import/reset updates or invalidates the corresponding cache entry and bumps epoch cleanly; stale reads from an older DB are impossible.
   - **Zero Stale-Content Flash**: Switching `page.id` in `BlockEditor` immediately sets `blocks` either from the synchronous cache hit for the *target* `page.id` or clears to empty/deferred skeleton while flushing pending edits for the *outgoing* `page.id`. Previous page blocks are never painted under the new page's title.
   - **Progressive Reachability**: Jumping to any heading/block index beyond the currently mounted progressive slice (`handleScrollToHeading`, `navigateToBlock`, search match) synchronously expands the rendered slice past that target before scrolling.
   - **Backlink Equivalence**: `queryBacklinksFromIndex` produces the exact same sorted `BacklinkItem[]` set as a full scan across all non-deleted pages.
4. **>= 2 Orthogonal Verification Scenarios**:
   - Standalone `DocsView` switching across regular pages, long code/Mermaid/table documents, and `TableDatabaseView` collections;
   - `MindMapDocSynergyPane` switching across MindMap-linked pages and virtual drafts (`key={activePage.id}`);
   - Cold vs. warm cache switches + portable DB `clearWorkbenchLocalStorageCache()` epoch invalidation + negative empty/missing-page tests.

## 3. Concrete Examples (Axiom 92)
- **Positive Example (Warm Cache Page Switch)**:
  - Input: User has opened `Doc A` (or hovered/prefetched `Doc B`) and clicks `Doc B` in `DocsView` sidebar.
  - Verdict: `getCachedDocBlocks(docB.id)` hits the in-memory `DocRecordCache` synchronously (`0ms`), `BlockEditor` flushes any pending `Doc A` debounce timer and swaps `blocks`, `title`, and `outlineHeadings` in the same frame with zero `"加载中..."` or old-block flash; background `loadDocBlocks(docB.id)` silently verifies DB parity only if cache wasn't marked fresh or mutated.
- **Heterogeneous Cross-Scenario Example (Long 300-Block Doc + Table Collection + MindMap Node Doc)**:
  - Input: User clicks a 300-block document containing Python code blocks, Mermaid diagrams, and 100+ headings, then switches to a `TableDatabaseView`, then opens a MindMap-linked document.
  - Verdict: Frame 1 mounts the title, toolbar, outline, and first `36` blocks (`< 16ms`); remaining blocks mount in `40`-block `rAF` slices; off-screen Mermaid blocks wait until within `400px` of viewport; clicking heading #150 in the outline synchronously expands `renderedLimit >= 151` and scrolls cleanly; `TableDatabaseView` hydrates cached rows immediately; `MindMapDocSynergyPane` shares the exact same `BlockEditor` and `docsDb` LRU acceleration without breaking `flushRef` or `isVirtualDraft`.
- **Boundary / Negative Example (Cold Miss & DB Hot-Swap Invalidation)**:
  - Input: User clicks an uncached large document over slow storage (`> 60ms`), OR imports/replaces a portable `.db` file (`clearWorkbenchLocalStorageCache()`).
  - Verdict: On cold miss, outgoing page edits flush cleanly, old blocks clear immediately (never shown under the new title), and a minimal quiet skeleton renders after `60ms` until IPC resolves; on DB replacement, `invalidateDocsCaches()` bumps the epoch and clears all in-memory caches + backlink index + verified DB paths so zero stale data from the prior DB leaks across.

## 4. Detailed Architecture Decisions
- **Rust SQLite Fast-Path (`src-tauri/src/db.rs` & `db_portable.rs`)**:
  - Maintain `static INITIALIZED_DB_PATHS: Mutex<HashSet<String>>` inside `db.rs`.
  - When `open_and_init_db(path)` completes `validate_sqlite_header` + `apply_pending_migrations`, record the normalized path in `INITIALIZED_DB_PATHS` (only for disk paths where `path.exists()`).
  - Subsequent `get_db_connection()` calls for an already-initialized existing disk path call `Connection::open(path)` + `conn.busy_timeout(Duration::from_millis(5000))` directly, skipping redundant `validate_sqlite_header`, `PRAGMA journal_mode=WAL`, `PRAGMA user_version`, and `sqlite_master` lookups while still closing the connection cleanly when each command returns.
  - Expose `pub fn invalidate_db_init_cache()` and invoke it in `db_portable.rs` inside `switch_active_database`, `create_empty_database`, `import_database_file`, and `reset_local_data`.
- **Frontend Cache & SWR (`src/services/docsDb.ts`)**:
  - Maintain in-memory caches: `partitionsCache`, `pagesCache`, `collectionsCache`, `blocksCache` (`DocRecordCache<DocBlock[]>`), `rowsCache` (`DocRecordCache<DbCollectionRow[]>`), plus `lastBlocksSerializedMap` to skip redundant `localStorage.setItem` writes when serialized JSON hasn't changed.
  - Export synchronous cache accessors (`getCachedDocPartitions`, `getCachedDocPages`, `getCachedDbCollections`, `getCachedDocBlocks`, `getCachedDbCollectionRows`), `prefetchDocBlocks(pageId)` (deduplicated in-flight promise map), and `invalidateAllDocsCaches()` (called by `clearWorkbenchLocalStorageCache()` in `src/services/db.ts`).
- **Incremental Backlink Index (`src/services/backlinks.ts`)**:
  - Maintain an incremental inverted index fed by `localStorage` in idle batches (`requestIdleCallback` / chunked `setTimeout`) on first lookup and incrementally updated whenever `saveDocBlocks` / `loadDocBlocks` runs. `scanBacklinksForPage(pageId, allPages)` returns cached backlinks immediately (`O(1)` once indexed, or synchronously indexing only missing pages in bounded passes if invoked directly in tests).
- **L4 Component Cleanliness (`BlockEditor.tsx`, `BlockItem.tsx`, `MermaidPreview.tsx`, `DocsView.tsx`, `TableDatabaseView.tsx`)**:
  - `BlockEditor` tracks `prevPageIdRef` to synchronously flush pending saves of the old page before adopting the new page, clears/hydrates `blocks` synchronously from `getCachedDocBlocks(page.id)`, passes stable callback dispatchers (`onUpdateBlockById` etc.) so `React.memo(BlockItem)` actually prevents re-renders on ScrollSpy/focus changes, isolates `allBlocks` exclusively to `blockType === 'toc'`, and uses `useMemo` + `requestAnimationFrame` chunked progressive mounting.
  - `MermaidPreview` uses an `IntersectionObserver` (`rootMargin: '400px'`, fallback to eager render if `IntersectionObserver` is unavailable) + module-level bounded SVG cache so revisited diagrams render instantaneously.
