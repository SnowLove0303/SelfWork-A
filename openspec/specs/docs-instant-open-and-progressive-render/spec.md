# docs-instant-open-and-progressive-render Specification

## Purpose
TBD - created by archiving change 2026-12-14-docs-instant-open-and-progressive-render. Update Purpose after archive.

## Requirements

### Requirement: Instant Existing-Document Switching Without Stale Content Flash
Switching between existing documents or table collections in the `文档表格` module and reopening the module MUST hydrate immediately from coherent session cache with zero stale-block flash under the incoming document title and zero redundant blocking reloads.

#### Scenario: Switching between previously loaded or prefetched documents renders synchronously
- **WHEN** the user clicks an existing document in `DocsView` whose blocks are present in session cache or `localStorage`
- **THEN** `BlockEditor` flushes any pending edits for the outgoing document, hydrates the incoming document's title, blocks, and outline in the same render cycle without showing a blocking `"加载中..."` state or flashing the previous document's blocks
- **AND** background persistence verification reconciles silently without disrupting cursor or scroll state if unchanged

#### Scenario: Switching to a cold uncached document never displays outgoing page blocks
- **WHEN** the user clicks an existing document that is not yet cached and asynchronous SQLite loading is pending
- **THEN** `BlockEditor` clears outgoing page blocks immediately before paint and displays a quiet minimal skeleton only after the configured deferred threshold (`60ms`)
- **AND** portable database replacement, import, switch, or reset invalidates all frontend and backend initialization caches so zero stale data from a previous database is served

### Requirement: Progressive Rendering and Incremental Indexing for Long Documents
Opening long or rich-media documents MUST render the toolbar, header, outline, and initial viewport-covering blocks in the first frame while incrementally scheduling remaining blocks, off-screen diagrams, syntax highlighting, and backlink indexing without dropping frames.

#### Scenario: Long document mounts progressively and expands immediately on deep heading jump
- **WHEN** the user opens a document whose block count exceeds `initialChunkSize` (e.g., 300 blocks)
- **THEN** `BlockEditor` renders the initial batch (`initialChunkSize` blocks) immediately on first paint and appends subsequent `chunkStepSize` slices across animation frames
- **AND** clicking an outline heading or search target located beyond the currently mounted slice synchronously expands the rendered slice past that target before scrolling to it

#### Scenario: Backlinks, syntax highlighting, and off-screen Mermaid diagrams do not block switching
- **WHEN** opening a document inside a workspace with many documents, code blocks, or Mermaid diagrams
- **THEN** `backlinks.ts` resolves backlinks via an incremental inverted index rather than synchronously parsing all workspace documents from `localStorage` on every switch
- **AND** `codeHighlight.ts` uses precompiled regex matchers with cached output, `BlockItem` is memoized against unrelated editor state changes, ScrollSpy is `rAF`-throttled, and off-screen `MermaidPreview` diagrams defer rendering until approaching the viewport while caching rendered SVGs
