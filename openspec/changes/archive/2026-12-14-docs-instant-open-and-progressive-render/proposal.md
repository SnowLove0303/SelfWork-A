# Change: Instant Existing-Document Switching and Progressive Rendering in Docs Module

## Why
Users switching existing documents in the `文档表格` (`DocsView`) module experience perceptible loading stalls, stale-content/blank flicker, and main-thread frame drops across body blocks, outline, and toolbar. Read-only exploration across the full pipeline identified three distinct bottlenecks:
1. **`[ISSUE-01]` Uncached Switching & Stale Content Flash**:
   - `DocsView` initializes with `loading = true` (`"加载中..."`) on every module visit without hydrating from existing cache, and renders `<BlockEditor>` without resetting or synchronously hydrating `blocks` on `page.id` change—briefly displaying the previous document's blocks beneath the new document's header until `loadDocBlocks()` resolves.
   - `docsDb.ts` lacks an in-memory bounded cache, always awaits full Tauri IPC + synchronous `localStorage.setItem(JSON.stringify(...))`, and `src-tauri/src/db.rs` re-runs `validate_sqlite_header` + `apply_pending_migrations` (`PRAGMA journal_mode=WAL`, `sqlite_master`, `db_metadata`) on every `get_db_connection()` query.
2. **`[ISSUE-02]` Synchronous Full-Workspace Backlink Scan & Main-Thread Render Stalls**:
   - `BacklinksPanel.tsx` synchronously calls `scanBacklinksForPage()` on every page switch, iterating all pages in the workspace and calling `JSON.parse` on every `selfwork_doc_blocks_*` entry in `localStorage`.
   - `BlockEditor.tsx` mounts all `BlockItem` children in one synchronous commit with inline arrow closures and `allBlocks={blocks}` passed to every block, without `React.memo`, causing every state change (e.g., `activeHeadingId` during ScrollSpy) to re-render the entire document.
   - `codeHighlight.ts` allocates `new RegExp(...)` for every language rule inside its inner character loop without caching, and `MermaidPreview.tsx` eagerly invokes `mermaid.render()` simultaneously for all off-screen diagrams.
3. **`[ISSUE-03]` Uncached Collection Switches & Deferred Transition Jitter**:
   - `TableDatabaseView.tsx` resets to `loading = true` on every collection switch without reading cached rows, and `BlockEditor.tsx` applies `transition-all duration-200` on the body wrapper while calling unthrottled ScrollSpy DOM geometry reads on every scroll frame.

## What Changes
- **L1 Policy Schema + L2 Pure Primitives (`src/utils/docRenderPipeline.ts`)**:
  - Add bounded epoch-aware `DocRecordCache<T>`, `DEFAULT_DOC_RENDER_POLICY` (configurable L1 policy thresholds), progressive chunk planner (`computeInitialBlockRenderCount`, `computeNextBlockRenderCount`, `resolveExpandedBlockRenderCount`), and incremental inverted backlink index (`buildBacklinkIndexFromPages`, `updateBacklinkIndexEntry`, `queryBacklinksFromIndex`).
- **L3 Cache, Fast-Path DB Init & Incremental Backlinks (`src/services/docsDb.ts`, `src/services/backlinks.ts`, `src/services/db.ts`, `src-tauri/src/db.rs`, `src-tauri/src/db_portable.rs`)**:
  - Add bounded LRU memory caches (`blocksCache`, `collectionRowsCache`, `partitionsCache`, `pagesCache`, `collectionsCache`) with synchronous cache readers (`getCachedDoc*`), stale-while-revalidate refresh, redundant `localStorage.setItem` skip, hover/idle `prefetchDocBlocks`, and `invalidateDocsCaches()` wired into `clearWorkbenchLocalStorageCache()`.
  - Replace full-workspace synchronous `localStorage` `JSON.parse` in `backlinks.ts` with the incremental `O(1)` cached index warmed cleanly in idle slices.
  - Cache verified DB paths in Rust (`db.rs`) after initial `open_and_init_db` verification (invalidated whenever `db_portable.rs` switches, imports, or resets the active database) so repeated read queries avoid redundant header/WAL/migration roundtrips without holding open Windows file handles.
- **L4 Smooth Instant Switching & Progressive Editor Rendering (`DocsView.tsx`, `BlockEditor.tsx`, `BlockItem.tsx`, `MermaidPreview.tsx`, `codeHighlight.ts`, `TableDatabaseView.tsx`)**:
  - Hydrate `DocsView`, `BlockEditor`, and `TableDatabaseView` synchronously from cache on switch (preventing `"加载中..."` and stale-block flash; flushing pending debounced saves for the outgoing `page.id` before switching; showing lightweight deferred skeleton only if cold fetch exceeds threshold).
  - Memoize `BlockItem`, isolate `allBlocks` to `toc` blocks only, stabilize per-block handlers, mount long documents progressively across `requestAnimationFrame` chunks (auto-expanding immediately on outline/search jump), precompile/cache `codeHighlight` regexes, viewport-gate & cache `MermaidPreview` SVG renders, and `rAF`-throttle ScrollSpy.

## Impact
- Affected specs: `docs-instant-open-and-progressive-render`
- Affected code:
  - `src/utils/docRenderPipeline.ts` (new L1/L2 module)
  - `src/services/docsDb.ts`, `src/services/backlinks.ts`, `src/services/db.ts`
  - `src-tauri/src/db.rs`, `src-tauri/src/db_portable.rs`
  - `src/components/DocsView.tsx`, `src/components/docs/editor/BlockEditor.tsx`, `src/components/docs/editor/BlockItem.tsx`, `src/components/docs/editor/MermaidPreview.tsx`, `src/components/docs/editor/codeHighlight.ts`, `src/components/docs/database/TableDatabaseView.tsx`
  - `scripts/test-doc-render-pipeline.mjs`, `scripts/verify-docs-switching.mjs`, `package.json`
