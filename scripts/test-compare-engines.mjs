import assert from 'node:assert/strict';
import {
  buildBoundFolderQueue,
  normalizeDirPathKey,
  parseDirectoryBreadcrumbs,
  resolveChildDrillTarget,
  resolveParentDirectoryPath,
  resolveSiblingFolders,
  selectFolderQueueIndex,
  stepFolderQueue,
  stripOuterPathQuotes,
} from '../src/utils/folderQueueEngine.ts';
import {
  collectSyncTargetPaneIndices,
  createInitialComparePanes,
  createInitialExplorerSlots,
  normalizePersistedCompareStorage,
  patchExplorerSlot,
  reconcileExternalFileStats,
  resolveAutoRoutePaneIndex,
  serializeCompareSnapshot,
  serializePaneExplorerDirs,
} from '../src/utils/compareSessionEngine.ts';
import {
  computeInlineWordDiff,
  computeTextDiff,
  diffTabularSheetsByKey,
} from '../src/utils/compareDiffEngine.ts';
import { searchAcrossComparePanes } from '../src/utils/compareSearchEngine.ts';
import {
  computeEqualWeights,
  dragSplitBoundary,
  normalizeSplitWeights,
} from '../src/utils/splitLayoutEngine.ts';
import { createChannelCoalescer, createKeyedCircuitBreaker } from '../src/utils/switchCoalesceEngine.ts';
import {
  clampZoomPercent,
  computeFitWidthZoomPercent,
  resetPaneZoomFitWidth,
  resolveEffectiveZoomPercent,
  stepPaneZoom,
} from '../src/utils/compareZoomEngine.ts';
import { COMPARE_ZOOM_POLICY } from '../src/components/compare/formatRegistry.ts';

async function runTests() {
  // 1. Folder Queue filtering, Office temp lock exclusion & < > carousel stepping (3 files)
  const dirEntries = [
    { name: '~$合同.docx', path: 'D:\\docs\\~$合同.docx', parentDir: 'D:\\docs', ext: 'docx', isDir: false, sizeBytes: 120, modifiedMs: 500, sourceKind: 'local_file' },
    { name: '03_物料表.xlsx', path: 'D:\\docs\\03_物料表.xlsx', parentDir: 'D:\\docs', ext: 'xlsx', isDir: false, sizeBytes: 400, modifiedMs: 300, sourceKind: 'local_file' },
    { name: '01_协议.docx', path: 'D:\\docs\\01_协议.docx', parentDir: 'D:\\docs', ext: 'docx', isDir: false, sizeBytes: 300, modifiedMs: 100, sourceKind: 'local_file' },
    { name: '02_标准.pdf', path: 'D:\\docs\\02_标准.pdf', parentDir: 'D:\\docs', ext: 'pdf', isDir: false, sizeBytes: 900, modifiedMs: 200, sourceKind: 'local_file' },
    { name: 'diagram.png', path: 'D:\\docs\\diagram.png', parentDir: 'D:\\docs', ext: 'png', isDir: false, sizeBytes: 500, modifiedMs: 250, sourceKind: 'local_file' },
    { name: '子文件夹', path: 'D:\\docs\\子文件夹', parentDir: 'D:\\docs', ext: '', isDir: true, sizeBytes: 0, modifiedMs: 100, sourceKind: 'local_file' },
  ];

  const queue = buildBoundFolderQueue({
    dirPath: 'D:\\docs',
    entries: dirEntries,
    filterGroup: 'supported',
    sortOrder: 'name_asc',
  });
  assert.equal(queue.dirLabel, 'docs');
  assert.equal(queue.entries.length, 3);
  assert.equal(queue.subFolders?.length, 1);
  assert.equal(queue.subFolders?.[0].name, '子文件夹');
  assert.equal(stripOuterPathQuotes('  "F:\\Guanzhi\\PU-1001"  '), 'F:\\Guanzhi\\PU-1001');
  assert.equal(stripOuterPathQuotes(" 'F:\\Guocai\\EC-1802' "), 'F:\\Guocai\\EC-1802');
  assert.equal(queue.currentIndex, 0);
  assert.equal(queue.entries[0].name, '01_协议.docx');

  const step1 = stepFolderQueue(queue, 1, true);
  assert.equal(step1.queue.currentIndex, 1);
  assert.equal(step1.selectedFile.name, '02_标准.pdf');

  const step2 = stepFolderQueue(step1.queue, 1, true);
  assert.equal(step2.queue.currentIndex, 2);
  assert.equal(step2.selectedFile.name, '03_物料表.xlsx');

  const stepWrap = stepFolderQueue(step2.queue, 1, true);
  assert.equal(stepWrap.queue.currentIndex, 0);

  const clampedPrev = stepFolderQueue(queue, -1, false);
  assert.equal(clampedPrev.queue.currentIndex, 0);

  const jumped = selectFolderQueueIndex(queue, 99);
  assert.equal(jumped.queue.currentIndex, 2);
  console.log('PASS: folder queue filters Office lockfiles, handles natural order, and steps 1/3 -> 2/3 -> 3/3 cleanly');

  // 2. Negative empty folder queue + Blind Schema-Swap test (custom YAML/LOG format registry)
  const emptyQueue = buildBoundFolderQueue({
    dirPath: 'D:\\empty',
    entries: [{ name: 'photo.png', path: 'D:\\empty\\photo.png', parentDir: 'D:\\empty', ext: 'png', isDir: false, sizeBytes: 10, modifiedMs: 1, sourceKind: 'local_file' }],
    filterGroup: 'supported',
  });
  assert.equal(emptyQueue.entries.length, 0);
  assert.equal(emptyQueue.currentIndex, -1);
  assert.equal(stepFolderQueue(emptyQueue, 1).selectedFile, null);

  const customSpecs = [
    { ext: 'yaml', label: 'YAML Config', badgeText: 'YAML', family: 'text', decoderKind: 'text', capabilities: { visualView: true, outline: false, textExtract: true, tabular: false, textDiff: true, tabularDiff: false } },
  ];
  const customFilters = [{ id: 'supported', label: 'YAML Only', families: ['text'] }];
  const blindQueue = buildBoundFolderQueue({
    dirPath: '/configs',
    entries: [
      { name: 'app.yaml', path: '/configs/app.yaml', parentDir: '/configs', ext: 'yaml', isDir: false, sizeBytes: 50, modifiedMs: 1, sourceKind: 'local_file' },
      { name: 'notes.docx', path: '/configs/notes.docx', parentDir: '/configs', ext: 'docx', isDir: false, sizeBytes: 50, modifiedMs: 1, sourceKind: 'local_file' },
    ],
    filterPolicies: customFilters,
    formatSpecs: customSpecs,
  });
  assert.equal(blindQueue.entries.length, 1);
  assert.equal(blindQueue.entries[0].ext, 'yaml');
  console.log('PASS: empty folder boundary and blind custom L1 schema swap pass with zero engine edits');

  // 3. Pin Lock pane routing, P2 session persistence normalization & P3 external file modification detection
  const panes = createInitialComparePanes(3);
  panes[0].isPinned = true;
  panes[0].activeFile = { id: 'f1', sourceKind: 'local_file', name: 'base.docx', ext: 'docx', path: 'D:\\base.docx', parentDir: 'D:\\', sizeBytes: 100, modifiedMs: 1000 };
  const route = resolveAutoRoutePaneIndex(panes, 2, 'pane-1');
  assert.deepEqual(route, { status: 'ok', paneIndex: 1 });

  panes[1].isPinned = true;
  assert.deepEqual(resolveAutoRoutePaneIndex(panes, 2, 'pane-1'), { status: 'all_pinned', paneIndex: -1 });

  const modifiedPanes = reconcileExternalFileStats(panes, [
    { path: 'D:\\base.docx', exists: true, sizeBytes: 100, modifiedMs: 2500 },
  ]);
  assert.equal(modifiedPanes[0].externallyModified, true);

  const snap = serializeCompareSnapshot({
    id: 's1',
    name: '合同核查',
    layoutMode: '3-cols',
    syncScroll: true,
    diffMode: 'text',
    diffLeftPaneId: 'pane-1',
    diffRightPaneId: 'pane-2',
    autoReDiffOnStep: true,
    panes: modifiedPanes,
  });
  const normalized = normalizePersistedCompareStorage({
    explorerCollapsed: true,
    pinnedDirectories: [{ path: 'D:\\docs', label: '' }],
    activeSession: snap,
    savedSessions: [snap],
  });
  assert.equal(normalized.activeSession.layoutMode, '3-cols');
  assert.equal(normalized.pinnedDirectories[0].label, 'docs');
  assert.equal(normalizePersistedCompareStorage(null).activeSession.layoutMode, '2-cols');
  console.log('PASS: Pin Lock protection, P2 session serialization/healing, and P3 external change detection pass');

  // 4. Text Diff + Inline Word Diff + Tabular Key-Column Diff
  const diffRes = computeTextDiff('pane-1', 'pane-2', '第一条 付款周期 30 天\n第二条 保留条\n', '第一条 付款周期 45 天\n第二条 保留条\n第三条 新增违约金\n');
  assert.ok(diffRes.addedCount >= 2);
  assert.ok(diffRes.removedCount >= 1);
  assert.ok(diffRes.changeHunkIndices.length >= 2);
  assert.equal(computeTextDiff('pane-1', 'pane-2', 'same\n', 'same\n').changeHunkIndices.length, 0);
  const inlineSegs = computeInlineWordDiff('周期 30 天', '周期 45 天');
  assert.ok(inlineSegs.some((s) => s.type === 'removed' && s.value.includes('30')));
  assert.ok(inlineSegs.some((s) => s.type === 'added' && s.value.includes('45')));

  const tabularDiff = diffTabularSheetsByKey(
    'pane-1',
    'pane-2',
    'BOM',
    { name: 'BOM', headers: ['编号', '名称', '含量'], rows: [['A01', '乙醇', '99%'], ['A02', '丙酮', '1%']], totalRows: 2, totalCols: 3 },
    { name: 'BOM', headers: ['编号', '名称', '含量'], rows: [['A02', '丙酮', '1%'], ['A01', '乙醇', '98%'], ['A03', '水', '1%']], totalRows: 3, totalCols: 3 },
    0
  );
  assert.deepEqual(tabularDiff.counts, { added: 1, removed: 0, modified: 1, unchanged: 1 });
  const modRow = tabularDiff.rows.find((r) => r.key === 'A01');
  assert.deepEqual(modRow.changedColIndices, [2]);
  console.log('PASS: text diff anchors, inline word diff, and order-independent Excel Key-Column diff pass');

  // 5. Cross-pane search across Markdown, PDF & Excel + invalid regex guard (negative)
  const searchPanes = createInitialComparePanes(3);
  const docs = {
    'pane-1': {
      decoderKind: 'markdown',
      textBlocks: [{ index: 0, id: 'b0', text: '测试配方含有 64-17-5 乙醇溶液。' }],
    },
    'pane-2': {
      decoderKind: 'pdf',
      textBlocks: [{ index: 0, id: 'p2', pageNumber: 2, text: 'CAS No: 64-17-5 (Ethanol)' }],
    },
    'pane-3': {
      decoderKind: 'tabular',
      textBlocks: [],
      sheets: [{ name: '成分表', headers: ['CAS', '名称'], rows: [['64-17-5', '乙醇'], ['67-64-1', '丙酮']], totalRows: 2, totalCols: 2 }],
    },
  };
  const found = searchAcrossComparePanes(searchPanes, 3, docs, '64-17-5');
  assert.equal(found.compiled.ok, true);
  assert.equal(found.totalHits, 3);
  assert.equal(found.results[1].matches[0].pageNumber, 2);
  assert.equal(found.results[2].matches[0].sheetName, '成分表');

  const badRegex = searchAcrossComparePanes(searchPanes, 3, docs, '[unclosed(', { isRegex: true });
  assert.equal(badRegex.compiled.ok, false);
  assert.equal(badRegex.totalHits, 0);
  console.log('PASS: cross-pane multi-format search & malformed regex guard pass');

  // 6. Per-pane independent Explorer directory slots, Pin-respecting sync targets & P2 paneExplorerDirs persistence
  const slotPanes = createInitialComparePanes(3);
  slotPanes[0].isPinned = true;
  let slots = createInitialExplorerSlots(slotPanes, { 'pane-1': 'F:\\Guanzhi\\PU-1001', 'pane-2': 'F:\\Guocai\\PU-1001' }, 'F:\\Fallback', 'supported');
  assert.equal(slots['pane-1'].currentDir, 'F:\\Guanzhi\\PU-1001');
  assert.equal(slots['pane-2'].currentDir, 'F:\\Guocai\\PU-1001');
  assert.equal(slots['pane-3'].currentDir, 'F:\\Fallback');

  slots = patchExplorerSlot(slots, 'pane-2', { currentDir: 'F:\\Guocai\\EC-1802', filterGroup: 'word' });
  assert.equal(slots['pane-1'].currentDir, 'F:\\Guanzhi\\PU-1001');
  assert.equal(slots['pane-2'].currentDir, 'F:\\Guocai\\EC-1802');
  assert.equal(slots['pane-2'].filterGroup, 'word');

  assert.deepEqual(collectSyncTargetPaneIndices(slotPanes, 2), [1]);
  assert.deepEqual(collectSyncTargetPaneIndices([], 2), []);
  assert.deepEqual(collectSyncTargetPaneIndices(slotPanes, 0), []);
  const dirsMap = serializePaneExplorerDirs(slots);
  assert.equal(dirsMap['pane-2'], 'F:\\Guocai\\EC-1802');

  const persistedWithSlots = normalizePersistedCompareStorage({
    explorerDualMode: true,
    paneExplorerDirs: dirsMap,
    activeSession: snap,
  });
  assert.equal(persistedWithSlots.explorerDualMode, true);
  assert.equal(persistedWithSlots.paneExplorerDirs?.['pane-1'], 'F:\\Guanzhi\\PU-1001');
  assert.equal(persistedWithSlots.paneExplorerDirs?.['pane-2'], 'F:\\Guocai\\EC-1802');
  assert.deepEqual(
    normalizePersistedCompareStorage({ paneExplorerDirs: ['malformed_array'] }).paneExplorerDirs,
    {}
  );
  console.log('PASS: per-pane independent Explorer slots, Pin-safe sync targets & P2 persistence pass');

  // 7. Split Layout Engine conservation, min clamping, L3 legacy 4-cols migration & blind 5-pane test
  const eq3 = computeEqualWeights(3);
  assert.equal(eq3.length, 3);
  assert.ok(Math.abs(eq3.reduce((s, v) => s + v, 0) - 1) < 1e-9);

  const dragged = dragSplitBoundary([0.34, 0.33, 0.33], 0, 0.12, 0.16);
  assert.ok(Math.abs(dragged[0] - 0.46) < 1e-6);
  assert.ok(Math.abs(dragged[1] - 0.21) < 1e-6);
  assert.ok(Math.abs(dragged[2] - 0.33) < 1e-6); // untouched non-adjacent col
  assert.ok(Math.abs(dragged.reduce((s, v) => s + v, 0) - 1) < 1e-9);

  const clampedMax = dragSplitBoundary([0.5, 0.5], 0, 0.9, 0.16);
  assert.ok(Math.abs(clampedMax[0] - 0.84) < 1e-6);
  assert.ok(Math.abs(clampedMax[1] - 0.16) < 1e-6);

  const healedWeights = normalizeSplitWeights([-1, NaN, 0.5, 99, 2], 5, 0.08);
  assert.equal(healedWeights.length, 5);
  assert.ok(healedWeights.every((w) => w >= 0.08 - 1e-9));
  assert.ok(Math.abs(healedWeights.reduce((s, v) => s + v, 0) - 1) < 1e-9);

  const blind5 = dragSplitBoundary(healedWeights, 3, -0.5, 0.08);
  assert.equal(blind5.length, 5);
  assert.ok(Math.abs(blind5.reduce((s, v) => s + v, 0) - 1) < 1e-9);

  const legacy4Cols = normalizePersistedCompareStorage({
    activeSession: { ...snap, layoutMode: '4-cols' },
  });
  assert.equal(legacy4Cols.activeSession.layoutMode, '2x2-grid');
  console.log('PASS: split layout ratio conservation, min clamp, L3 4-cols->2x2 migration & 5-slot blind test pass');

  // 8. Directory Breadcrumbs & Parent Directory Resolution (Windows, UNC, POSIX, browser://, roots & empty)
  assert.deepEqual(parseDirectoryBreadcrumbs('F:\\App Location\\Guanzhi\\PU-202B'), [
    { label: 'F:', path: 'F:\\' },
    { label: 'App Location', path: 'F:\\App Location' },
    { label: 'Guanzhi', path: 'F:\\App Location\\Guanzhi' },
    { label: 'PU-202B', path: 'F:\\App Location\\Guanzhi\\PU-202B' },
  ]);
  assert.equal(resolveParentDirectoryPath('F:\\App Location\\Guanzhi\\PU-202B'), 'F:\\App Location\\Guanzhi');
  assert.equal(resolveParentDirectoryPath('F:\\'), null);
  assert.equal(resolveParentDirectoryPath('F:'), null);
  // Regression: double-slash Windows drive paths must NOT be misclassified as URI scheme (C://)
  assert.deepEqual(parseDirectoryBreadcrumbs('C://Users/docs'), [
    { label: 'C:', path: 'C:\\' },
    { label: 'Users', path: 'C:\\Users' },
    { label: 'docs', path: 'C:\\Users\\docs' },
  ]);
  assert.equal(resolveParentDirectoryPath('C://Users'), 'C:\\');
  assert.deepEqual(parseDirectoryBreadcrumbs('C://'), [{ label: 'C:', path: 'C:\\' }]);
  assert.equal(resolveParentDirectoryPath('C://'), null);

  assert.deepEqual(parseDirectoryBreadcrumbs('\\\\filesrv\\docs\\brand\\model'), [
    { label: '\\\\filesrv\\docs', path: '\\\\filesrv\\docs' },
    { label: 'brand', path: '\\\\filesrv\\docs\\brand' },
    { label: 'model', path: '\\\\filesrv\\docs\\brand\\model' },
  ]);
  assert.equal(resolveParentDirectoryPath('\\\\filesrv\\docs'), null);

  assert.deepEqual(parseDirectoryBreadcrumbs('/Users/test/sub'), [
    { label: '/', path: '/' },
    { label: 'Users', path: '/Users' },
    { label: 'test', path: '/Users/test' },
    { label: 'sub', path: '/Users/test/sub' },
  ]);
  assert.equal(resolveParentDirectoryPath('/'), null);

  assert.deepEqual(parseDirectoryBreadcrumbs('browser://root/brand/PU-202B'), [
    { label: 'root', path: 'browser://root' },
    { label: 'brand', path: 'browser://root/brand' },
    { label: 'PU-202B', path: 'browser://root/brand/PU-202B' },
  ]);
  assert.equal(resolveParentDirectoryPath('browser://root/brand/PU-202B'), 'browser://root/brand');
  assert.equal(resolveParentDirectoryPath('browser://root'), null);
  assert.equal(resolveParentDirectoryPath(''), null);
  assert.equal(
    buildBoundFolderQueue({ dirPath: 'F:\\Docs\\PU-202B', entries: [] }).parentDir,
    'F:\\Docs'
  );
  console.log('PASS: directory breadcrumbs & root-guarded parent path resolution pass');

  // 9. Per-channel monotonic coalescing, AbortSignal supersession, dispose & Schema-Swap blind test
  let fakeNow = 10_000;
  const coalescer = createChannelCoalescer(() => fakeNow);
  const executed = [];
  const abortedSeqs = [];
  const leadingPolicy = { settleDelayMs: 40, burstWindowMs: 100, leadingWhenIdle: true };

  // First click on idle runs immediately
  const t1 = coalescer.issue('ch-a', (tk) => {
    executed.push(tk.seq);
  }, leadingPolicy);
  t1.signal.addEventListener('abort', () => abortedSeqs.push(t1.seq));
  assert.deepEqual(executed, [1]);

  // Burst clicks within burstWindowMs abort prior ticket and coalesce onto last
  fakeNow += 15;
  const t2 = coalescer.issue('ch-a', (tk) => executed.push(tk.seq), leadingPolicy);
  t2.signal.addEventListener('abort', () => abortedSeqs.push(t2.seq));
  fakeNow += 15;
  const t3 = coalescer.issue('ch-a', (tk) => executed.push(tk.seq), leadingPolicy);
  t3.signal.addEventListener('abort', () => abortedSeqs.push(t3.seq));
  fakeNow += 15;
  const t4 = coalescer.issue('ch-a', (tk) => executed.push(tk.seq), leadingPolicy);
  t4.signal.addEventListener('abort', () => abortedSeqs.push(t4.seq));

  assert.equal(t1.signal.aborted, true);
  assert.equal(t2.signal.aborted, true);
  assert.equal(t3.signal.aborted, true);
  assert.equal(t4.signal.aborted, false);
  assert.equal(coalescer.isCurrent('ch-a', t3.seq), false);
  assert.equal(coalescer.isCurrent('ch-a', t4.seq), true);

  // Orthogonal channel isolation
  const b1 = coalescer.issue('ch-b', (tk) => executed.push(`b:${tk.seq}`), leadingPolicy);
  assert.equal(coalescer.isCurrent('ch-b', b1.seq), true);
  assert.equal(coalescer.isCurrent('ch-a', t4.seq), true);

  // Wait for trailing settle of t4
  await new Promise((r) => setTimeout(r, 65));
  assert.deepEqual(executed, [1, 'b:1', 4]);
  assert.deepEqual(abortedSeqs, [1, 2, 3]);

  // Schema-Swap Blind Test: pure trailing-edge orthogonal telemetry policy (zero leading, settleDelayMs: 18)
  const blindPolicy = { settleDelayMs: 18, leadingWhenIdle: false };
  const blindRuns = [];
  coalescer.issue('telemetry', (tk) => blindRuns.push(`a:${tk.seq}`), blindPolicy);
  coalescer.issue('telemetry', (tk) => blindRuns.push(`b:${tk.seq}`), blindPolicy);
  assert.deepEqual(blindRuns, []);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(blindRuns, ['b:2']);

  // Dispose invalidates all active tickets cleanly
  const lateTicket = coalescer.issue('ch-c', (tk) => blindRuns.push(`c:${tk.seq}`), blindPolicy);
  coalescer.dispose();
  assert.equal(lateTicket.signal.aborted, true);
  assert.equal(coalescer.isCurrent('ch-c', lateTicket.seq), false);
  await new Promise((r) => setTimeout(r, 35));
  assert.deepEqual(blindRuns, ['b:2']);
  console.log('PASS: per-channel switch coalescing, AbortSignal supersession & Schema-Swap blind test pass');

  // 10. Keyed cooldown circuit breaker (trip, isolation, expiry, reset & Schema-Swap blind test)
  let breakerNow = 50_000;
  const breaker = createKeyedCircuitBreaker(() => breakerNow);
  breaker.trip('clsid-alpha', 60_000);
  breaker.trip('', 60_000);
  breaker.trip('clsid-zero', 0);
  breaker.trip('clsid-nan', Number.NaN);
  assert.equal(breaker.isOpen('clsid-alpha'), true);
  assert.equal(breaker.isOpen('clsid-beta'), false);
  assert.equal(breaker.isOpen('clsid-zero'), false);
  assert.equal(breaker.isOpen('clsid-nan'), false);
  assert.deepEqual(breaker.listTrippedKeys(), ['clsid-alpha']);

  // Orthogonal key reset leaves sibling keys intact
  breaker.trip('clsid-beta', 10_000);
  breaker.reset('clsid-alpha');
  assert.equal(breaker.isOpen('clsid-alpha'), false);
  assert.equal(breaker.isOpen('clsid-beta'), true);

  // Cooldown expiry closes automatically
  breakerNow += 10_000;
  assert.equal(breaker.isOpen('clsid-beta'), false);
  assert.deepEqual(breaker.listTrippedKeys(), []);

  // Schema-Swap Blind Test: custom orthogonal RPC gateway cooldown (30ms) with zero engine edits
  breaker.trip('rpc-gateway-east', 30);
  assert.equal(breaker.isOpen('rpc-gateway-east'), true);
  breakerNow += 29;
  assert.equal(breaker.isOpen('rpc-gateway-east'), true);
  breakerNow += 1;
  assert.equal(breaker.isOpen('rpc-gateway-east'), false);
  console.log('PASS: keyed cooldown circuit breaker & Schema-Swap blind test pass');

  // 11. Viewport-adaptive fit-width & continuous monotonic zoom-out engine + Schema-Swap blind test
  // Narrow pane (470px) vs 830px wide content -> fits cleanly at 53%
  const fittedNarrow = computeFitWidthZoomPercent(470, 830, COMPARE_ZOOM_POLICY);
  assert.equal(fittedNarrow, 53);
  assert.equal(resolveEffectiveZoomPercent({ zoomMode: 'fit_width', zoomPercent: 100 }, fittedNarrow, COMPARE_ZOOM_POLICY), 53);

  // Ultrawide pane (1400px) -> capped at fitMaxPercent (115%)
  assert.equal(computeFitWidthZoomPercent(1400, 830, COMPARE_ZOOM_POLICY), 115);
  // Boundary invalid viewport/content inputs stay safe inside bounds
  assert.equal(computeFitWidthZoomPercent(0, 830, COMPARE_ZOOM_POLICY), 100);
  assert.equal(computeFitWidthZoomPercent(470, Number.NaN, COMPARE_ZOOM_POLICY), 53);

  // Monotonic zoom-out from fit_width (e.g. fitted=56%) steps strictly downward (46 -> 36 -> 26 -> 25), never jumping up to 90%
  let zoomState = { zoomMode: 'fit_width', zoomPercent: 100 };
  zoomState = stepPaneZoom(zoomState, -COMPARE_ZOOM_POLICY.stepPercent, 56, COMPARE_ZOOM_POLICY);
  assert.deepEqual(zoomState, { zoomMode: 'manual', zoomPercent: 46 });
  zoomState = stepPaneZoom(zoomState, -COMPARE_ZOOM_POLICY.stepPercent, 56, COMPARE_ZOOM_POLICY);
  assert.deepEqual(zoomState, { zoomMode: 'manual', zoomPercent: 36 });
  zoomState = stepPaneZoom(zoomState, -COMPARE_ZOOM_POLICY.stepPercent, 56, COMPARE_ZOOM_POLICY);
  assert.deepEqual(zoomState, { zoomMode: 'manual', zoomPercent: 26 });
  zoomState = stepPaneZoom(zoomState, -COMPARE_ZOOM_POLICY.stepPercent, 56, COMPARE_ZOOM_POLICY);
  assert.deepEqual(zoomState, { zoomMode: 'manual', zoomPercent: 25 });
  // Additional zoom-out clamps cleanly at 25%
  zoomState = stepPaneZoom(zoomState, -COMPARE_ZOOM_POLICY.stepPercent, 56, COMPARE_ZOOM_POLICY);
  assert.deepEqual(zoomState, { zoomMode: 'manual', zoomPercent: 25 });
  // One-click fit-width reset restores automatic mode
  assert.deepEqual(resetPaneZoomFitWidth(), { zoomMode: 'fit_width', zoomPercent: 100 });
  assert.equal(clampZoomPercent(400, COMPARE_ZOOM_POLICY), 250);
  assert.equal(clampZoomPercent(5, COMPARE_ZOOM_POLICY), 25);

  // Session snapshot restoration preserves manual 25% & fit_width fallback on legacy snapshots
  const zoomNormalized = normalizePersistedCompareStorage({
    activeSession: {
      panes: [
        { id: 'pane-1', zoomPercent: 25, zoomMode: 'manual' },
        { id: 'pane-2', zoomPercent: 10 },
      ],
    },
  });
  assert.equal(zoomNormalized.activeSession.panes[0].zoomPercent, 25);
  assert.equal(zoomNormalized.activeSession.panes[0].zoomMode, 'manual');
  assert.equal(zoomNormalized.activeSession.panes[1].zoomPercent, 25);
  assert.equal(zoomNormalized.activeSession.panes[1].zoomMode, 'fit_width');

  // Schema-Swap Blind Test: synthetic CAD tile viewer policy [40..300], step 15, fitMax 100, pad 40, fallback 1000
  const blindZoomPolicy = {
    minPercent: 40,
    maxPercent: 300,
    stepPercent: 15,
    fitMaxPercent: 100,
    fitPaddingPx: 40,
    fallbackContentWidthPx: 1000,
  };
  assert.equal(computeFitWidthZoomPercent(540, 1000, blindZoomPolicy), 50);
  assert.equal(computeFitWidthZoomPercent(1600, 1000, blindZoomPolicy), 100);
  const blindStep = stepPaneZoom({ zoomMode: 'fit_width', zoomPercent: 100 }, -blindZoomPolicy.stepPercent, 50, blindZoomPolicy);
  assert.deepEqual(blindStep, { zoomMode: 'manual', zoomPercent: 35 + 5 }); // clamped cleanly to minPercent=40
  assert.equal(clampZoomPercent(290, blindZoomPolicy), 290);
  assert.equal(clampZoomPercent(500, blindZoomPolicy), 300);

  console.log('PASS: viewport fit-width, monotonic shrink to 25% & Schema-Swap blind test pass');

  // 12. 2D depth & sibling folder navigation (natural sort, Windows/POSIX path normalization, drill-down memory)
  assert.equal(normalizeDirPathKey('"F:\\Cat\\PU-2401\\"'), 'f:/cat/pu-2401');
  assert.equal(normalizeDirPathKey('C:\\'), 'c:/');
  const dirEntry = (name, path, isDir = true) => ({
    name,
    path,
    parentDir: 'F:/Cat',
    ext: '',
    isDir,
    sizeBytes: 0,
    modifiedMs: 1000,
    sourceKind: 'local_file',
  });
  const parentEntries = [
    dirEntry('notes.txt', 'F:/Cat/notes.txt', false),
    dirEntry('PU-10', 'F:/Cat/PU-10'),
    dirEntry('PU-2', 'F:/Cat/PU-2'),
    dirEntry('PU-1', 'F:/Cat/PU-1'),
  ];
  const sibRes = resolveSiblingFolders({
    parentEntries,
    currentDirPath: 'F:\\Cat\\pu-2\\',
  });
  assert.deepEqual(
    sibRes.siblings.map((d) => d.name),
    ['PU-1', 'PU-2', 'PU-10'],
    'Siblings must natural-sort numeric suffixes and exclude files'
  );
  assert.equal(sibRes.currentIndex, 1);
  assert.equal(sibRes.prevDir?.name, 'PU-1');
  assert.equal(sibRes.nextDir?.name, 'PU-10');

  // Boundary: single folder has no prev/next
  const singleRes = resolveSiblingFolders({
    parentEntries: [dirEntry('Only', 'F:/Cat/Only')],
    currentDirPath: 'F:/Cat/Only',
  });
  assert.equal(singleRes.currentIndex, 0);
  assert.equal(singleRes.prevDir, null);
  assert.equal(singleRes.nextDir, null);

  // Drill-down: prefers remembered child when present, otherwise falls back to first sorted child
  assert.equal(
    resolveChildDrillTarget({ entries: parentEntries, rememberedChildPath: 'F:\\Cat\\pu-10' })?.name,
    'PU-10'
  );
  assert.equal(
    resolveChildDrillTarget({ entries: parentEntries, rememberedChildPath: 'F:\\Other\\PU-99' })?.name,
    'PU-1'
  );
  assert.equal(resolveChildDrillTarget({ entries: [dirEntry('a.pdf', 'F:/Cat/a.pdf', false)] }), null);
  console.log('PASS: 2D depth & sibling folder resolution pass');
  console.log('ALL_COMPARE_ENGINE_TESTS_PASSED (12 suites)');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
