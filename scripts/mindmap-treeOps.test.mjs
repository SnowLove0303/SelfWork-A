import assert from 'node:assert/strict';
import {
  applyBatchReparentOrReorder,
  applyCreateRelationship,
  applyDeleteNodes,
  applyDetachToFloatingTopic,
  applyInsertBoundary,
  applyInsertParentTopic,
  applyInsertSummary,
  applyPasteSubtrees,
  applyReparentOrReorder,
  collectMoveTargetOptions,
  countDescendantTodos,
  deepCloneWithNewIds,
  extractSubtreesForClipboard,
  filterTopLevelSelectionIds,
  findNodeInSnapshot,
  groupContiguousSiblingRanges,
} from '../src/components/mindmap/treeOps.ts';
import {
  resolveCanvasDropHit,
  resolveVerticalDropZone,
  shouldDetachDragToFloating,
} from '../src/components/mindmap/canvasTools.ts';
import {
  buildBranchPath,
  buildCloudBoundaryPath,
  calculateFullDocumentLayout,
  getBranchAnchorY,
  getNodeDimensions,
} from '../src/components/mindmap/layout.ts';
import {
  applyBatchNodeStyle,
  applyResetNodeStyles,
  findSameDepthNodeIds,
  findSiblingNodeIds,
  pickVisualStyle,
  resolveEffectiveNodeStyle,
  resolveMultiSelectionStyleSummary,
} from '../src/components/mindmap/styleEngine.ts';

function makeSnapshot() {
  return {
    root: {
      id: 'root',
      title: 'Root',
      isRoot: true,
      children: [
        {
          id: 'b1',
          title: 'Branch 1',
          todo: { checked: true },
          children: [
            { id: 'c1', title: 'Child 1', todo: { checked: false } },
            { id: 'c2', title: 'Child 2', todo: { checked: true } },
            { id: 'c3', title: 'Child 3' },
            { id: 'c4', title: 'Child 4' },
          ],
        },
        { id: 'b2', title: 'Branch 2' },
        { id: 'b3', title: 'Branch 3' },
      ],
    },
    relationships: [],
    floatingTopics: [
      {
        id: 'flt-wrap-1',
        x: 500,
        y: 300,
        node: {
          id: 'flt-1',
          title: 'Floating Root',
          children: [{ id: 'flt-1-a', title: 'Floating Child' }],
        },
      },
    ],
    zones: [],
  };
}

let passed = 0;
const test = (_name, fn) => {
  fn();
  passed += 1;
};

// 1. Positive: contiguous range splitting (c1, c2 and c4 under b1 -> 2 segments: [0..1] & [3..3])
test('groupContiguousSiblingRanges splits non-contiguous sibling runs accurately', () => {
  const snap = makeSnapshot();
  const ranges = groupContiguousSiblingRanges(snap, ['c4', 'c1', 'c2']);
  assert.deepEqual(ranges, [
    { parentId: 'b1', rangeStart: 0, rangeEnd: 1 },
    { parentId: 'b1', rangeStart: 3, rangeEnd: 3 },
  ]);
});

// 2. Positive: insertSummary creates summary topic on valid contiguous range
test('applyInsertSummary creates summary on contiguous siblings', () => {
  const snap = makeSnapshot();
  const res = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const b1 = res.value.snapshot.root.children[0];
  assert.equal(b1.summaries?.length, 1);
  assert.equal(b1.summaries[0].rangeStart, 0);
  assert.equal(b1.summaries[0].rangeEnd, 1);
});

// 3. Negative: duplicate summary range must be rejected
test('applyInsertSummary rejects duplicate range on same parent', () => {
  const snap = makeSnapshot();
  const res1 = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(res1.ok, true);
  if (!res1.ok) return;
  const res2 = applyInsertSummary(res1.value.snapshot, ['c1', 'c2']);
  assert.equal(res2.ok, false);
  if (res2.ok) return;
  assert.equal(res2.reason, 'DUPLICATE_SUMMARY_RANGE');
});

// 4. Negative: floating root & main root cannot be summarized
test('applyInsertSummary rejects floating root and main root', () => {
  const snap = makeSnapshot();
  const rMain = applyInsertSummary(snap, ['root']);
  assert.equal(rMain.ok, false);
  const rFloat = applyInsertSummary(snap, ['flt-1']);
  assert.equal(rFloat.ok, false);
});

// 5. Positive: insertBoundary handles children range and floating root parent range
test('applyInsertBoundary supports both children range and floating parent wrap', () => {
  const snap = makeSnapshot();
  const rChildren = applyInsertBoundary(snap, ['c2', 'c3']);
  assert.equal(rChildren.ok, true);
  if (!rChildren.ok) return;
  assert.equal(rChildren.value.snapshot.root.children[0].boundaries?.[0].rangeType, 'children');

  const rFloat = applyInsertBoundary(snap, ['flt-1']);
  assert.equal(rFloat.ok, true);
  if (!rFloat.ok) return;
  assert.equal(rFloat.value.snapshot.floatingTopics[0].node.boundaries?.[0].rangeType, 'parent');
});

// 6. Negative: duplicate boundary rejected
test('applyInsertBoundary rejects duplicate boundary on identical range', () => {
  const snap = makeSnapshot();
  const r1 = applyInsertBoundary(snap, ['c1', 'c2']);
  assert.equal(r1.ok, true);
  if (!r1.ok) return;
  const r2 = applyInsertBoundary(r1.value.snapshot, ['c1', 'c2']);
  assert.equal(r2.ok, false);
});

// 7. Positive & Negative: relationship creation & self-loop rejection
test('applyCreateRelationship allows cross-tree links and rejects self-loops', () => {
  const snap = makeSnapshot();
  const okRes = applyCreateRelationship(snap, 'c1', 'flt-1');
  assert.equal(okRes.ok, true);
  if (!okRes.ok) return;
  assert.equal(okRes.value.snapshot.relationships.length, 1);

  const selfRes = applyCreateRelationship(snap, 'c1', 'c1');
  assert.equal(selfRes.ok, false);
  if (selfRes.ok) return;
  assert.equal(selfRes.reason, 'SELF_OR_EMPTY_RELATIONSHIP');

  const missingRes = applyCreateRelationship(snap, 'c1', 'nonexistent');
  assert.equal(missingRes.ok, false);
});

// 8. Negative & Positive: reparenting cycle protection & root drag rejection
test('applyReparentOrReorder prevents cycles, root dragging, and moves subtree validly', () => {
  const snap = makeSnapshot();
  const cycleRes = applyReparentOrReorder(snap, 'b1', 'c1', 'inside');
  assert.equal(cycleRes.ok, false);
  if (!cycleRes.ok) assert.equal(cycleRes.reason, 'CYCLE_DETECTED');

  const rootRes = applyReparentOrReorder(snap, 'root', 'b2', 'inside');
  assert.equal(rootRes.ok, false);

  const moveRes = applyReparentOrReorder(snap, 'c3', 'flt-1-a', 'inside');
  assert.equal(moveRes.ok, true);
  if (!moveRes.ok) return;
  const fltChild = moveRes.value.floatingTopics[0].node.children[0];
  assert.equal(fltChild.children?.some((c) => c.id === 'c3'), true);
});

// 9. Positive & Negative: delete prunes orphaned relationships & refuses deleting main root
test('applyDeleteNodes prunes orphaned relationships and blocks deleting main root', () => {
  const snap = makeSnapshot();
  const rMain = applyDeleteNodes(snap, ['root']);
  assert.equal(rMain.ok, false);

  const relRes = applyCreateRelationship(snap, 'c1', 'b2');
  assert.equal(relRes.ok, true);
  if (!relRes.ok) return;
  const delRes = applyDeleteNodes(relRes.value.snapshot, ['c1']);
  assert.equal(delRes.ok, true);
  if (!delRes.ok) return;
  assert.equal(delRes.value.snapshot.relationships.length, 0);
});

// 10. Positive: descendant To-Do rollup count
test('countDescendantTodos aggregates checked vs total across subtree', () => {
  const snap = makeSnapshot();
  const b1 = snap.root.children[0];
  assert.deepEqual(countDescendantTodos(b1), { done: 1, total: 2 });
  assert.deepEqual(countDescendantTodos(snap.root), { done: 2, total: 3 });
});

// 11. Positive: calculateFullDocumentLayout lays out summaries, boundaries, floating topics, and callouts
test('calculateFullDocumentLayout builds summary, boundary, floating tree, and callout geometries', () => {
  const snap = makeSnapshot();
  snap.root.children[0].callouts = [{ id: 'cal-1', title: 'Note bubble' }];
  const sumRes = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(sumRes.ok, true);
  if (!sumRes.ok) return;
  const bndRes = applyInsertBoundary(sumRes.value.snapshot, ['c1', 'c2', 'c3']);
  assert.equal(bndRes.ok, true);
  if (!bndRes.ok) return;

  const full = calculateFullDocumentLayout({
    root: bndRes.value.snapshot.root,
    floatingTopics: bndRes.value.snapshot.floatingTopics,
    layout: 'both',
    branchStyle: 'curve',
    rainbowBranch: true,
  });

  assert.equal(full.summaries.length, 1);
  assert.equal(full.boundaries.length, 1);
  assert.equal(full.callouts.length, 1);
  assert.equal(full.layouts.some((l) => l.isFloatingRoot && l.node.id === 'flt-1'), true);
  assert.equal(full.layouts.some((l) => l.isSummaryTopic), true);
});

// 12. Positive & Negative: floating root deletion prunes cross-tree relationships; empty boundary rejected
test('applyDeleteNodes removes floating root and linked relationships; empty boundary rejected', () => {
  const snap = makeSnapshot();
  const emptyBnd = applyInsertBoundary(snap, []);
  assert.equal(emptyBnd.ok, false);

  const relRes = applyCreateRelationship(snap, 'c1', 'flt-1');
  assert.equal(relRes.ok, true);
  if (!relRes.ok) return;

  const delFloat = applyDeleteNodes(relRes.value.snapshot, ['flt-1']);
  assert.equal(delFloat.ok, true);
  if (!delFloat.ok) return;
  assert.equal(delFloat.value.snapshot.floatingTopics.length, 0);
  assert.equal(delFloat.value.snapshot.relationships.length, 0);
});

// 13. Positive: findNodeInSnapshot locates summary topic; dimensions expand for media/equation/todo
test('findNodeInSnapshot finds summary topic and getNodeDimensions scales for equation/image/todo', () => {
  const snap = makeSnapshot();
  const sumRes = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(sumRes.ok, true);
  if (!sumRes.ok) return;
  const sumTopicId = sumRes.value.createdTopicIds[0];
  const hit = findNodeInSnapshot(sumRes.value.snapshot, sumTopicId);
  assert.equal(hit?.isSummaryTopic, true);

  const baseDim = getNodeDimensions(2, 'Eq');
  const richDim = getNodeDimensions(2, 'Eq', {
    id: 'eq',
    title: 'Eq',
    todo: { checked: false },
    equation: 'E=mc^2',
    labels: ['physics'],
    image: { dataUrl: 'data:image/png;base64,', width: 120, height: 80 },
  });
  assert.equal(richDim.width > baseDim.width, true);
  assert.equal(richDim.height > baseDim.height, true);
});

// 14. Negative: reject summary on SummaryTopic itself; reject duplicate parent boundary; reject floating/summary/before-root reparenting
test('invariant rejections: summary on summary topic, duplicate parent boundary, floating/summary drag, summary cycle', () => {
  const snap = makeSnapshot();
  const sumRes = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(sumRes.ok, true);
  if (!sumRes.ok) return;
  const sumTopicId = sumRes.value.createdTopicIds[0];

  // Reject summary on a summary topic
  const nestedSum = applyInsertSummary(sumRes.value.snapshot, [sumTopicId]);
  assert.equal(nestedSum.ok, false);

  // Parent boundary on summary topic succeeds once, rejects duplicate, and renders in layout
  const bnd1 = applyInsertBoundary(sumRes.value.snapshot, [sumTopicId]);
  assert.equal(bnd1.ok, true);
  if (!bnd1.ok) return;
  const bndDup = applyInsertBoundary(bnd1.value.snapshot, [sumTopicId]);
  assert.equal(bndDup.ok, false);
  const fullWithSumBnd = calculateFullDocumentLayout({
    root: bnd1.value.snapshot.root,
    floatingTopics: bnd1.value.snapshot.floatingTopics,
    layout: 'right',
  });
  assert.equal(fullWithSumBnd.boundaries.some((b) => b.hostNodeId === sumTopicId), true);

  // Reject dragging main root, floating self-cycle, summary topic, before/after root insertion, and summary subtree cycle
  assert.equal(applyReparentOrReorder(sumRes.value.snapshot, 'root', 'b2', 'inside').ok, false);
  assert.equal(applyReparentOrReorder(sumRes.value.snapshot, 'flt-1', 'flt-1-a', 'inside').ok, false);
  assert.equal(applyReparentOrReorder(sumRes.value.snapshot, sumTopicId, 'b2', 'inside').ok, false);
  assert.equal(applyReparentOrReorder(sumRes.value.snapshot, 'c1', 'root', 'before').ok, false);

  // Cycle via summary child: attach child under summary topic on b1, then try moving b1 into that child
  const b1Hit = findNodeInSnapshot(sumRes.value.snapshot, sumTopicId);
  b1Hit.node.children.push({ id: 'sum-child-1', title: 'SChild' });
  const sumCycle = applyReparentOrReorder(sumRes.value.snapshot, 'b1', 'sum-child-1', 'inside');
  assert.equal(sumCycle.ok, false);
  if (!sumCycle.ok) assert.equal(sumCycle.reason, 'CYCLE_DETECTED');
});

// 15. Regression: sibling delete remaps/prunes summary & boundary ranges, clears dangling topicLinkId, and deepCloneWithNewIds regenerates IDs
test('regression: range remap on delete, dangling topicLinkId cleanup, and clone boundary/callout ID regeneration', () => {
  const snap = makeSnapshot();
  // Set topicLinkId on b2 -> c2, boundary on c2..c4 [1..3], summary on c1..c1 [0..0]
  snap.root.children[1].topicLinkId = 'c2';
  const rSum = applyInsertSummary(snap, ['c1']);
  assert.equal(rSum.ok, true);
  if (!rSum.ok) return;
  const rBnd = applyInsertBoundary(rSum.value.snapshot, ['c2', 'c3', 'c4']);
  assert.equal(rBnd.ok, true);
  if (!rBnd.ok) return;

  // Delete c1 and c2: summary [0..0] must be pruned, boundary [1..3] must remap to [0..1] (covering remaining c3, c4), topicLinkId on b2 cleared
  const delRes = applyDeleteNodes(rBnd.value.snapshot, ['c1', 'c2']);
  assert.equal(delRes.ok, true);
  if (!delRes.ok) return;
  const b1 = delRes.value.snapshot.root.children[0];
  assert.equal(b1.summaries.length, 0);
  assert.equal(b1.boundaries.length, 1);
  assert.equal(b1.boundaries[0].rangeStart, 0);
  assert.equal(b1.boundaries[0].rangeEnd, 1);
  assert.equal(delRes.value.snapshot.root.children[1].topicLinkId, undefined);

  // Clone regeneration check
  const orig = rBnd.value.snapshot.root.children[0];
  orig.callouts = [{ id: 'cal-orig', title: 'C' }];
  const cloned = deepCloneWithNewIds(orig);
  assert.notEqual(cloned.boundaries[0].id, orig.boundaries[0].id);
  assert.notEqual(cloned.callouts[0].id, orig.callouts[0].id);
});

// 16. Partial marquee subset selection on siblings -> summary spans exact partial range & renders layout bracket
test('partial sibling selection creates summary over exact selected slice', () => {
  const snap = makeSnapshot();
  const res = applyInsertSummary(snap, ['b2', 'b3']);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.value.snapshot.root.summaries?.length, 1);
  assert.equal(res.value.snapshot.root.summaries[0].rangeStart, 1);
  assert.equal(res.value.snapshot.root.summaries[0].rangeEnd, 2);

  const layout = calculateFullDocumentLayout({
    root: res.value.snapshot.root,
    floatingTopics: res.value.snapshot.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
  });
  assert.equal(layout.summaries.length, 1);
});

// 17. Rigid main tree translation via rootOffset: shifts main tree + overlays while keeping floatingTopics fixed
test('calculateFullDocumentLayout translates main tree rigidly by rootOffset while preserving floating topic coords', () => {
  const snap = makeSnapshot();
  snap.root.children[0].callouts = [{ id: 'cal-main', title: 'Main Callout' }];
  const rSum = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(rSum.ok, true);
  if (!rSum.ok) return;
  const rBnd = applyInsertBoundary(rSum.value.snapshot, ['c1', 'c2']);
  assert.equal(rBnd.ok, true);
  if (!rBnd.ok) return;

  const base = calculateFullDocumentLayout({
    root: rBnd.value.snapshot.root,
    floatingTopics: rBnd.value.snapshot.floatingTopics,
    layout: 'both',
    branchStyle: 'curve',
    rainbowBranch: true,
  });
  const shifted = calculateFullDocumentLayout({
    root: rBnd.value.snapshot.root,
    floatingTopics: rBnd.value.snapshot.floatingTopics,
    layout: 'both',
    branchStyle: 'curve',
    rainbowBranch: true,
    rootOffset: { x: 150, y: 80 },
  });

  const baseRoot = base.layouts.find((l) => l.node.id === 'root');
  const shiftedRoot = shifted.layouts.find((l) => l.node.id === 'root');
  assert.equal(shiftedRoot.x - baseRoot.x, 150);
  assert.equal(shiftedRoot.y - baseRoot.y, 80);

  const baseC1 = base.layouts.find((l) => l.node.id === 'c1');
  const shiftedC1 = shifted.layouts.find((l) => l.node.id === 'c1');
  assert.equal(shiftedC1.x - baseC1.x, 150);
  assert.equal(shiftedC1.y - baseC1.y, 80);

  assert.equal(shifted.boundaries[0].x - base.boundaries[0].x, 150);
  assert.equal(shifted.boundaries[0].y - base.boundaries[0].y, 80);
  assert.equal(shifted.callouts[0].x - base.callouts[0].x, 150);
  assert.equal(shifted.callouts[0].y - base.callouts[0].y, 80);

  // Floating topic must stay untouched at original canvas coordinates
  const baseFloat = base.layouts.find((l) => l.node.id === 'flt-1');
  const shiftedFloat = shifted.layouts.find((l) => l.node.id === 'flt-1');
  assert.equal(shiftedFloat.x, baseFloat.x);
  assert.equal(shiftedFloat.y, baseFloat.y);
});

// 18. Callout free offset & multi-label vertical expansion
test('callout respects offsetX/offsetY displacement and multi-label nodes expand height dynamically', () => {
  const dimFew = getNodeDimensions(1, 'Node', { id: 'n1', title: 'Node', labels: ['A', 'B'] });
  const dimMany = getNodeDimensions(1, 'Node', {
    id: 'n1',
    title: 'Node',
    labels: ['L1', 'L2', 'L3', 'L4', 'L5'],
  });
  assert.equal(dimMany.height > dimFew.height, true);

  const snap = makeSnapshot();
  snap.root.children[0].callouts = [{ id: 'cal-1', title: 'Tip' }];
  const l0 = calculateFullDocumentLayout({
    root: snap.root,
    floatingTopics: snap.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
  });
  snap.root.children[0].callouts = [{ id: 'cal-1', title: 'Tip', offsetX: 60, offsetY: -45 }];
  const l1 = calculateFullDocumentLayout({
    root: snap.root,
    floatingTopics: snap.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
  });
  assert.equal(l1.callouts[0].x - l0.callouts[0].x, 60);
  assert.equal(l1.callouts[0].y - l0.callouts[0].y, -45);
});

// 19. Boundary ancestor deduplication: selecting branch + its children emits 1 single boundary around branch
test('applyInsertBoundary prunes covered descendants when ancestor is selected', () => {
  const snap = makeSnapshot();
  const res = applyInsertBoundary(snap, ['b1', 'c1', 'c2']);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.value.createdBoundaries.length, 1);
  assert.equal(res.value.snapshot.root.boundaries?.length, 1);
  assert.equal(res.value.snapshot.root.children[0].boundaries, undefined);
});

// 20. Scalloped cloud path & summary bracket pushes outward cleanly outside overlapping boundary
test('buildCloudBoundaryPath returns closed scalloped path and summary avoids overlapping boundary', () => {
  const path = buildCloudBoundaryPath(200, 120);
  assert.equal(path.startsWith('M 0 0'), true);
  assert.equal(path.includes(' Q '), true);
  assert.equal(path.endsWith('Z'), true);

  const snap = makeSnapshot();
  const sOnly = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(sOnly.ok, true);
  if (!sOnly.ok) return;
  const layoutNoBnd = calculateFullDocumentLayout({
    root: sOnly.value.snapshot.root,
    floatingTopics: sOnly.value.snapshot.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
  });

  const withBnd = applyInsertBoundary(sOnly.value.snapshot, ['c1', 'c2']);
  assert.equal(withBnd.ok, true);
  if (!withBnd.ok) return;
  const layoutWithBnd = calculateFullDocumentLayout({
    root: withBnd.value.snapshot.root,
    floatingTopics: withBnd.value.snapshot.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
  });

  assert.equal(
    layoutWithBnd.summaries[0].topicLayout.x > layoutNoBnd.summaries[0].topicLayout.x,
    true
  );
});

// 21. 4-tier style cascade resolution: global font -> role baseline -> quickStyle -> local override
test('resolveEffectiveNodeStyle follows 4-tier Xmind cascade hierarchy', () => {
  const node = {
    id: 'n1',
    title: 'Key Topic',
    style: { quickStyleId: 'cross-out', fontSize: 20 },
  };
  const resolved = resolveEffectiveNodeStyle(node, {
    depth: 1,
    globalFontFamily: 'serif',
    branchColor: '#10B981',
  });
  assert.equal(resolved.role, 'main');
  assert.equal(resolved.fontFamily, 'serif');
  assert.equal(resolved.strikethrough, true);
  assert.equal(resolved.fontSize, 20);
  assert.equal(resolved.hasLocalOverride, true);
});

// 22. Batch style paste & reset preserve markers, labels, todo, and note strictly
test('applyBatchNodeStyle and applyResetNodeStyles preserve content fields', () => {
  const snap = makeSnapshot();
  snap.root.children[0].markers = ['p0'];
  snap.root.children[0].labels = ['核心'];
  snap.root.children[0].note = 'important note';

  const copied = pickVisualStyle({
    id: 'src',
    title: 'Src',
    style: { background: '#FF6B6B', shape: 'diamond', strikethrough: true },
  });
  const pasted = applyBatchNodeStyle(snap, ['b1', 'b2'], copied, true);
  assert.equal(pasted.root.children[0].style.shape, 'diamond');
  assert.equal(pasted.root.children[1].style.background, '#FF6B6B');
  assert.deepEqual(pasted.root.children[0].markers, ['p0']);
  assert.deepEqual(pasted.root.children[0].labels, ['核心']);
  assert.equal(pasted.root.children[0].note, 'important note');

  const reset = applyResetNodeStyles(pasted, ['b1']);
  assert.deepEqual(reset.root.children[0].style, {});
  assert.deepEqual(reset.root.children[0].markers, ['p0']);
});

// 23. Sibling and same-depth discovery for Update Sync buttons
test('findSiblingNodeIds and findSameDepthNodeIds return exact peer sets', () => {
  const snap = makeSnapshot();
  const sibs = findSiblingNodeIds(snap, 'c1');
  assert.deepEqual(sibs, ['c1', 'c2', 'c3', 'c4']);
  const depth1 = findSameDepthNodeIds(snap, 'b1');
  assert.deepEqual(depth1, ['b1', 'b2', 'b3']);
  assert.deepEqual(findSiblingNodeIds(snap, 'root'), []);
});

// 24. compactLayout shrinks overall vertical and horizontal layout footprint
test('compactLayout tightens tree dimensions cleanly', () => {
  const snap = makeSnapshot();
  const normal = calculateFullDocumentLayout({
    root: snap.root,
    floatingTopics: snap.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
    compactLayout: false,
  });
  const compact = calculateFullDocumentLayout({
    root: snap.root,
    floatingTopics: snap.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
    compactLayout: true,
  });
  assert.equal(compact.bounds.width < normal.bounds.width, true);
  assert.equal(compact.bounds.height < normal.bounds.height, true);
});

// 25. Summary bracket shapes & diamond node dimensions
test('SummaryLayout supports square bracketShape and diamond shape expands dimensions', () => {
  const snap = makeSnapshot();
  const sRes = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(sRes.ok, true);
  if (!sRes.ok) return;
  sRes.value.snapshot.root.children[0].summaries[0].bracketShape = 'square';
  const res = calculateFullDocumentLayout({
    root: sRes.value.snapshot.root,
    floatingTopics: sRes.value.snapshot.floatingTopics,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
  });
  assert.equal(res.summaries[0].bracketShape, 'square');
  assert.equal(res.summaries[0].bracketPath.includes(' L '), true);

  const dRound = getNodeDimensions(2, 'Node', { id: 'x', title: 'Node', style: { shape: 'rounded' } });
  const dDiamond = getNodeDimensions(2, 'Node', { id: 'x', title: 'Node', style: { shape: 'diamond' } });
  assert.equal(dDiamond.width > dRound.width, true);
  assert.equal(dDiamond.height > dRound.height, true);
});

// 26. Multi-selection mixed-state detection (consistent, mixed conflicts, and empty guard)
test('resolveMultiSelectionStyleSummary detects uniform values, mixed conflicts, and empty input', () => {
  assert.equal(
    resolveMultiSelectionStyleSummary([], { depth: 2, branchColor: '#38BDF8' }),
    null
  );

  const uniform = resolveMultiSelectionStyleSummary(
    [
      { id: 'n1', title: 'A', style: { shape: 'pill', background: '#4F87FF', fontSize: 14 } },
      { id: 'n2', title: 'B', style: { shape: 'pill', background: '#4F87FF', fontSize: 14 } },
    ],
    { depth: 2, branchColor: '#38BDF8' }
  );
  assert.ok(uniform);
  assert.equal(uniform.shape.mixed, false);
  assert.equal(uniform.shape.value, 'pill');
  assert.equal(uniform.localBackground.mixed, false);
  assert.equal(uniform.localBackground.value, '#4F87FF');
  assert.equal(uniform.fontSize.mixed, false);
  assert.equal(uniform.fontSize.value, 14);

  const conflicted = resolveMultiSelectionStyleSummary(
    [
      { id: 'n1', title: 'A', style: { shape: 'pill', background: '#4F87FF', bold: true } },
      { id: 'n2', title: 'B', style: { shape: 'diamond', background: '#FF6B6B', bold: false } },
    ],
    { depth: 2, branchColor: '#38BDF8' }
  );
  assert.ok(conflicted);
  assert.equal(conflicted.shape.mixed, true);
  assert.equal(conflicted.localBackground.mixed, true);
  assert.equal(conflicted.bold.mixed, true);
  assert.equal(conflicted.italic.mixed, false);
});

// 27. Horizontal single-child center alignment, rounded-elbow Q, and underline baseline anchor
test('calculateFullDocumentLayout aligns single child center-to-center and generates flat/rounded-elbow/underline paths', () => {
  const singleSnap = {
    root: {
      id: 'root',
      title: '测试',
      isRoot: true,
      style: { fontSize: 28 },
      children: [{ id: 'only', title: '啊' }],
    },
    floatingTopics: [],
    relationships: [],
    zones: [],
  };
  const singleRes = calculateFullDocumentLayout({
    root: singleSnap.root,
    floatingTopics: [],
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
  });
  const rootL = singleRes.layouts.find((l) => l.node.id === 'root');
  const onlyL = singleRes.layouts.find((l) => l.node.id === 'only');
  assert.ok(rootL && onlyL);
  assert.equal(rootL.height > onlyL.height, true);
  const rootCy = rootL.y + rootL.height / 2;
  const onlyCy = onlyL.y + onlyL.height / 2;
  assert.equal(Math.abs(rootCy - onlyCy) < 0.01, true);
  assert.equal(singleRes.connections[0].path.includes(' L '), true);
  assert.equal(singleRes.connections[0].path.includes(' C '), false);

  const bothRes = calculateFullDocumentLayout({
    root: {
      id: 'root',
      title: 'Root',
      isRoot: true,
      children: [
        { id: 'l1', title: 'Left' },
        { id: 'r1', title: 'Right' },
      ],
    },
    floatingTopics: [],
    layout: 'both',
    branchStyle: 'curve',
    rainbowBranch: false,
  });
  const bRoot = bothRes.layouts.find((l) => l.node.id === 'root');
  const bLeft = bothRes.layouts.find((l) => l.node.id === 'l1');
  const bRight = bothRes.layouts.find((l) => l.node.id === 'r1');
  assert.ok(bRoot && bLeft && bRight);
  assert.equal(Math.abs((bRoot.y + bRoot.height / 2) - (bLeft.y + bLeft.height / 2)) < 0.01, true);
  assert.equal(Math.abs((bRoot.y + bRoot.height / 2) - (bRight.y + bRight.height / 2)) < 0.01, true);

  const sharpElbowPath = buildBranchPath(100, 100, 180, 180, 'elbow', false);
  assert.equal(sharpElbowPath.includes(' L '), true);
  assert.equal(sharpElbowPath.includes(' Q '), false);

  const roundedElbowPath = buildBranchPath(100, 100, 180, 180, 'rounded-elbow', false);
  assert.equal(roundedElbowPath.includes(' Q '), true);

  const underlineNode = { id: 'u1', title: 'U', style: { shape: 'underline' } };
  const uLayout = { node: underlineNode, y: 50, height: 32 };
  assert.equal(getBranchAnchorY(uLayout), 81);
});

// 28. Floating topic root attaches into main branch & branch detaches cleanly to floating topic
test('floating root reparents into tree branch and branch detaches to floating with range remap', () => {
  const snap = makeSnapshot();
  const rSum = applyInsertSummary(snap, ['c1', 'c2']);
  assert.equal(rSum.ok, true);
  if (!rSum.ok) return;

  // Floating root 'flt-1' (with child 'flt-1-a') attaches as child of 'b2'
  const attachRes = applyReparentOrReorder(rSum.value.snapshot, 'flt-1', 'b2', 'inside');
  assert.equal(attachRes.ok, true);
  if (!attachRes.ok) return;
  assert.equal(attachRes.value.floatingTopics.length, 0);
  const b2 = attachRes.value.root.children.find((c) => c.id === 'b2');
  assert.equal(b2?.children?.length, 1);
  assert.equal(b2?.children?.[0].id, 'flt-1');
  assert.equal(b2?.children?.[0].children?.[0].id, 'flt-1-a');

  // Detach 'c1' (covered by summary [0..1]) into floating topic -> summary remaps to [0..0] (old c2)
  const detachRes = applyDetachToFloatingTopic(attachRes.value, 'c1', { x: 720, y: 410 });
  assert.equal(detachRes.ok, true);
  if (!detachRes.ok) return;
  assert.equal(detachRes.value.snapshot.floatingTopics.length, 1);
  assert.equal(detachRes.value.snapshot.floatingTopics[0].x, 720);
  assert.equal(detachRes.value.snapshot.floatingTopics[0].y, 410);
  assert.equal(detachRes.value.snapshot.floatingTopics[0].node.id, 'c1');
  const b1After = detachRes.value.snapshot.root.children[0];
  assert.equal(b1After.children.length, 3);
  assert.equal(b1After.summaries?.[0].rangeStart, 0);
  assert.equal(b1After.summaries?.[0].rangeEnd, 0);

  // Main root cannot detach to floating
  assert.equal(applyDetachToFloatingTopic(snap, 'root', { x: 0, y: 0 }).ok, false);
});

// 29. Batch multi-selection reparenting with ancestor deduplication and sibling-order preservation
test('applyBatchReparentOrReorder deduplicates covered descendants and preserves sibling order', () => {
  const snap = makeSnapshot();
  assert.deepEqual(filterTopLevelSelectionIds(snap, ['b1', 'c1', 'c2', 'root']), ['b1']);

  const batchRes = applyBatchReparentOrReorder(snap, ['c1', 'c3', 'c2'], 'b2', 'inside');
  assert.equal(batchRes.ok, true);
  if (!batchRes.ok) return;
  const b1 = batchRes.value.root.children[0];
  const b2 = batchRes.value.root.children[1];
  assert.deepEqual(b1.children.map((c) => c.id), ['c4']);
  assert.deepEqual(b2.children.map((c) => c.id), ['c1', 'c3', 'c2']);

  // Cycle rejected when target is inside any dragged subtree
  assert.equal(applyBatchReparentOrReorder(snap, ['b1', 'b2'], 'c2', 'inside').ok, false);
});

// 30. Subtree clipboard, target enumeration, and L1-parameterized canvas drop/detach math
test('subtree clipboard paste, move target filtering, and L1 policy drop/detach geometry', () => {
  const snap = makeSnapshot();
  const clip = extractSubtreesForClipboard(snap, ['flt-1']);
  assert.equal(clip.subtrees.length, 1);
  assert.deepEqual(clip.movableSourceIds, ['flt-1']);

  // Simulated cut + paste preserves IDs once and re-IDs on second duplicate paste
  const afterDel = applyDeleteNodes(snap, clip.movableSourceIds);
  assert.equal(afterDel.ok, true);
  if (!afterDel.ok) return;
  const paste1 = applyPasteSubtrees(afterDel.value.snapshot, 'b3', clip.subtrees, {
    preserveIdsIfUnused: true,
  });
  assert.equal(paste1.ok, true);
  if (!paste1.ok) return;
  assert.deepEqual(paste1.value.insertedIds, ['flt-1']);

  const paste2 = applyPasteSubtrees(paste1.value.snapshot, 'b2', clip.subtrees, {
    preserveIdsIfUnused: true,
  });
  assert.equal(paste2.ok, true);
  if (!paste2.ok) return;
  assert.notEqual(paste2.value.insertedIds[0], 'flt-1');

  // Target options exclude dragged node and its descendants
  const targets = collectMoveTargetOptions(snap, ['b1']);
  assert.equal(targets.some((t) => t.id === 'b1' || t.id === 'c1'), false);
  assert.equal(targets.some((t) => t.id === 'b2'), true);

  // L1-swapped drop/detach policy blind test (zero hardcoded canvas thresholds)
  const customPolicy = {
    hitPadX: 2,
    hitPadY: 2,
    beforeZoneRatio: 0.4,
    afterZoneRatio: 0.6,
    detachMarginPx: 100,
  };
  const layouts = [
    { nodeId: 'root', title: 'Root', x: 0, y: 0, width: 100, height: 40, depth: 0 },
    { nodeId: 'b2', title: 'B2', x: 200, y: 100, width: 100, height: 50, depth: 1 },
  ];
  assert.equal(
    resolveCanvasDropHit({
      cx: 240,
      cy: 110,
      layouts,
      excludedTargetIds: new Set(['c1']),
      policy: customPolicy,
    })?.zone,
    'before'
  );
  assert.equal(
    shouldDetachDragToFloating({
      cx: 280,
      cy: 180,
      origRect: { x: 200, y: 100, width: 100, height: 40 },
      hasDropTarget: false,
      isFloatingRoot: false,
      isMainRoot: false,
      policy: customPolicy,
    }),
    false
  );
  assert.equal(
    shouldDetachDragToFloating({
      cx: 410,
      cy: 120,
      origRect: { x: 200, y: 100, width: 100, height: 40 },
      hasDropTarget: false,
      isFloatingRoot: false,
      isMainRoot: false,
      policy: customPolicy,
    }),
    true
  );
  assert.equal(
    resolveVerticalDropZone({ relY: 0.35, isRootLevel: false, policy: customPolicy }),
    'before'
  );
  assert.equal(
    resolveVerticalDropZone({ relY: 0.1, isRootLevel: true, policy: customPolicy }),
    'inside'
  );
});

console.log(`mindmap-treeOps.test.mjs: ${passed} passed, 0 failed`);
