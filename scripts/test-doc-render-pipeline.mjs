import assert from 'node:assert/strict';
import {
  DEFAULT_DOC_RENDER_POLICY,
  DocRecordCache,
  computeInitialBlockRenderCount,
  computeNextBlockRenderCount,
  resolveExpandedBlockRenderCount,
  createBacklinkIndexState,
  upsertBacklinkIndexPage,
  removeBacklinkIndexPage,
  queryBacklinksFromIndex,
  extractReferencedPageIdsFromContent,
} from '../src/utils/docRenderPipeline.ts';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('DocRecordCache enforces bounded LRU eviction, promotion, and epoch clear', () => {
  const cache = new DocRecordCache(2);
  assert.equal(cache.getEpoch(), 0);
  cache.set('p1', ['a']);
  cache.set('p2', ['b']);
  assert.equal(cache.size, 2);

  // Promoting p1 makes p2 the least recently used
  assert.deepEqual(cache.get('p1'), ['a']);
  cache.set('p3', ['c']);
  assert.equal(cache.has('p2'), false);
  assert.equal(cache.has('p1'), true);
  assert.equal(cache.has('p3'), true);

  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(cache.getEpoch(), 1);
  assert.equal(cache.get('p1'), undefined);
});

test('DocRecordCache handles zero/negative capacity and undefined/delete safely', () => {
  const zeroCache = new DocRecordCache(0);
  zeroCache.set('p1', [1]);
  assert.equal(zeroCache.size, 0);
  assert.equal(zeroCache.get('p1'), undefined);
  assert.equal(zeroCache.delete('missing'), false);
});

test('Progressive chunk math mounts initial batch, advances cleanly, and handles schema swap', () => {
  assert.equal(computeInitialBlockRenderCount(0), 0);
  assert.equal(computeInitialBlockRenderCount(-5), 0);
  assert.equal(computeInitialBlockRenderCount(Number.NaN), 0);
  assert.equal(computeInitialBlockRenderCount(12), 12);
  assert.equal(
    computeInitialBlockRenderCount(300, DEFAULT_DOC_RENDER_POLICY),
    DEFAULT_DOC_RENDER_POLICY.initialChunkSize
  );

  // Schema swap blind test with custom policy
  const compactPolicy = { initialChunkSize: 10, chunkStepSize: 25 };
  assert.equal(computeInitialBlockRenderCount(100, compactPolicy), 10);
  assert.equal(computeNextBlockRenderCount(10, 100, compactPolicy), 35);
  assert.equal(computeNextBlockRenderCount(90, 100, compactPolicy), 100);
  assert.equal(computeNextBlockRenderCount(100, 100, compactPolicy), 100);
});

test('resolveExpandedBlockRenderCount expands past deep heading/search jumps and ignores missing targets', () => {
  const blocks = Array.from({ length: 200 }, (_, i) => ({ id: `blk_${i}` }));
  assert.equal(resolveExpandedBlockRenderCount(36, blocks, 'blk_140', 6), 147);
  assert.equal(resolveExpandedBlockRenderCount(36, blocks, 'blk_10', 6), 36);
  assert.equal(resolveExpandedBlockRenderCount(36, blocks, 'blk_198', 6), 200);
  assert.equal(resolveExpandedBlockRenderCount(36, blocks, 'non_existent', 6), 36);
  assert.equal(resolveExpandedBlockRenderCount(36, blocks, null, 6), 36);
});

test('Backlink incremental index extracts links, updates single page cleanly, and excludes deleted/self refs', () => {
  const state = createBacklinkIndexState();
  const pages = [
    { id: 'p_target', title: 'Target', icon: '🎯', isFavorite: false, isArchived: false, createdAt: 1, updatedAt: 100 },
    { id: 'p_src_new', title: 'New Ref', icon: '📄', isFavorite: false, isArchived: false, createdAt: 1, updatedAt: 500 },
    { id: 'p_src_old', title: 'Old Ref', icon: '📝', isFavorite: false, isArchived: false, createdAt: 1, updatedAt: 200 },
    { id: 'p_deleted', title: 'Deleted', icon: '🗑️', isFavorite: false, isArchived: false, isDeleted: true, createdAt: 1, updatedAt: 999 },
  ];

  upsertBacklinkIndexPage(state, 'p_target', [
    { id: 'b0', content: '<a data-page-link="true" href="#/page/p_target">self</a>', updatedAt: 10 },
  ]);
  upsertBacklinkIndexPage(state, 'p_src_old', [
    { id: 'b1', content: 'See <a data-page-link="true" href="#/page/p_target">Target</a> here', updatedAt: 200 },
  ]);
  upsertBacklinkIndexPage(state, 'p_src_new', [
    { id: 'b2', content: 'Referencing <a href="#/page/p_target">Target</a> and <a href="#/page/p_other">Other</a>', updatedAt: 500 },
  ]);
  upsertBacklinkIndexPage(state, 'p_deleted', [
    { id: 'b3', content: '<a href="#/page/p_target">Ghost</a>', updatedAt: 999 },
  ]);

  const res = queryBacklinksFromIndex(state, 'p_target', pages);
  assert.equal(res.length, 2);
  assert.equal(res[0].sourcePageId, 'p_src_new');
  assert.equal(res[1].sourcePageId, 'p_src_old');
  assert.equal(res[0].contextPreview.includes('Referencing'), true);

  // Updating single source page removes obsolete backlink edge without rescanning workspace
  upsertBacklinkIndexPage(state, 'p_src_new', [
    { id: 'b2', content: 'Updated text without link', updatedAt: 600 },
  ]);
  const afterUpdate = queryBacklinksFromIndex(state, 'p_target', pages);
  assert.equal(afterUpdate.length, 1);
  assert.equal(afterUpdate[0].sourcePageId, 'p_src_old');

  removeBacklinkIndexPage(state, 'p_src_old');
  assert.deepEqual(queryBacklinksFromIndex(state, 'p_target', pages), []);
});

test('extractReferencedPageIdsFromContent deduplicates multiple refs and rejects empty/no-link strings', () => {
  assert.deepEqual(extractReferencedPageIdsFromContent('plain text'), []);
  assert.deepEqual(extractReferencedPageIdsFromContent(''), []);
  assert.deepEqual(
    extractReferencedPageIdsFromContent('#/page/a and #/page/b and #/page/a'),
    ['a', 'b']
  );
});

test('queryBacklinksFromIndex keeps raw empty title/icon free of L2 UI prose defaults', () => {
  const state = createBacklinkIndexState();
  const pages = [
    { id: 'p_target', title: 'T', icon: '🎯', isFavorite: false, isArchived: false, createdAt: 1, updatedAt: 10 },
    { id: 'p_untitled', title: '', icon: '', isFavorite: false, isArchived: false, createdAt: 1, updatedAt: 20 },
  ];
  upsertBacklinkIndexPage(state, 'p_untitled', [
    { id: 'b_u', content: '<a href="#/page/p_target">link</a>', updatedAt: 20 },
  ]);
  const res = queryBacklinksFromIndex(state, 'p_target', pages);
  assert.equal(res.length, 1);
  assert.equal(res[0].sourcePageTitle, '');
  assert.equal(res[0].sourcePageIcon, '');
});

console.log(`ALL ${passed} docRenderPipeline tests passed!`);
