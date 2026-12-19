/**
 * L2 MindMap Engines Comprehensive Regression Suite (Positive + >=30% Negative/Adversarial Cases).
 */

import assert from 'node:assert/strict';
import { crc32, decodeZip, encodeZip } from '../src/components/mindmap/zipCodec.ts';
import {
  buildHighFidelitySvg,
  exportDocumentToJson,
  exportDocumentToXmindBytes,
  importDocumentFromJson,
  importXmindBytesToDocument,
  markdownToTree,
  opmlToSheet,
  sheetToOpml,
  treeToMarkdown,
} from '../src/components/mindmap/xmindCodec.ts';
import {
  getActiveSheet,
  MINDMAP_STRUCTURE_SPECS,
  DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  DEFAULT_MINDMAP_TRANSFORM_POLICY,
  DEFAULT_MINDMAP_VIEWPORT_POLICY,
  createDefaultMindMapSheet,
  normalizeDocumentSheets,
  syncActiveSheetToDocFields,
} from '../src/components/mindmap/catalogs.ts';
import { resolveMindMapKeyboardNavigation } from '../src/components/mindmap/keyboardNavEngine.ts';
import {
  buildBoundaryOutlinePath,
  buildBranchPath,
  buildCalloutOutlinePath,
  buildCloudBoundaryPath,
  calculateFullDocumentLayout,
  estimateTextWidth,
  getNodeDimensions,
} from '../src/components/mindmap/layout.ts';
import {
  estimateRelationshipLabelSize,
  routeRelationshipGeometry,
  segmentIntersectsRect,
} from '../src/components/mindmap/relationshipRouter.ts';
import {
  clampPanForScrollSpan,
  computeAxisScrollbar,
  computeCenterViewportOnRect,
  computePanDeltaFromThumbDelta,
  computePanFromTrackClick,
  computePanToRevealRect,
  formatCrispGroupTransform,
  formatCrispViewportTransform,
  snapViewportOffset,
} from '../src/components/mindmap/canvasViewportMath.ts';
import {
  clampNumberingGap,
  computeNodeNumberingEntryMap,
  computeNodeNumberingMap,
  evaluateFilterSpotlight,
  findAndReplaceInSnapshot,
  foldTreeToLevel,
  formatNumberIndex,
  resolveBranchFocusSubtree,
  resolveNumberingFontSize,
} from '../src/components/mindmap/focusAndFilter.ts';
import {
  applyInsertParentTopic,
  applyInsertTopicBefore,
  applyKeepTextOnly,
  applyTopicTextTransform,
} from '../src/components/mindmap/treeOps.ts';
import {
  applyOutlinerAddNext,
  applyOutlinerIndent,
  applyOutlinerOutdent,
  buildDocumentOutlineGroups,
  collectCollapsibleNodeIds,
  flattenTreeForOutliner,
} from '../src/components/mindmap/outlinerOps.ts';
import {
  collectGanttEntries,
  computeGanttSummary,
  computeGanttTimelineAxis,
  exportGanttEntriesToIcs,
  parseIsoDateMs,
  shiftIsoDate,
} from '../src/components/mindmap/ganttEngine.ts';
import {
  pullWorkbenchTasksToMindMapRoot,
  pushMindMapTasksToWorkbenchData,
} from '../src/components/mindmap/taskSyncEngine.ts';
import {
  buildPitchSlides,
  pitchBackParentTopic,
  pitchNextStep,
  pitchPreviousStep,
  pitchSkipCurrentBranch,
} from '../src/components/mindmap/pitchEngine.ts';
import {
  alignRectItems,
  applyZoneZOrder,
  computeContinuousDragDelta,
  computeDragPreviewGeometry,
  computePopoverPosition,
  computeSnapGuidelines,
  computeZoneFitRect,
  DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY,
  distributeRectItems,
  isRectInsideZone,
} from '../src/components/mindmap/canvasTools.ts';
import {
  EXPANDED_NODE_SHAPES,
  MINDMAP_MARKER_CATEGORIES,
  MINDMAP_TEMPLATES,
} from '../src/components/mindmap/catalogs.ts';
import {
  buildDeterministicNodeDocPageId,
  buildMindMapNodeLinkKey,
  buildDocBlocksFromChildOutline,
  buildParentChildOutlinePreview,
  collectSubtreeNodeIds,
  computeSplitPaneLayout,
  findBoundDocsAffectedByNodeDeletion,
  groupMindMapLinkedPages,
  reconcileLinksWithSnapshot,
  summarizeDocBlocksContent,
} from '../src/components/mindmap/mindmapDocSynergyEngine.ts';
import {
  applyNumberingToSiblings,
  buildQuickStylePatch,
  clampFontScale,
  clampTopicFixedWidth,
  composeFontStack,
  DEFAULT_NODE_FONT_SCALE_POLICY,
  DEFAULT_NODE_WIDTH_POLICY,
  findSameDepthNodeIds,
  FONT_FAMILY_OPTIONS,
  mergeNodeStylePatch,
  QUICK_STYLE_PRESETS,
  resolveArrowMarkerGeometry,
  resolveBranchStrokeWidth,
  resolveEffectiveNodeStyle,
  resolveEffectiveThemeProfile,
  resolveStrokeDashArray,
} from '../src/components/mindmap/styleEngine.ts';
import {
  applyBatchMutateLabels,
  applyBatchNodeImagePatch,
  applyBatchNodeNumbering,
  applyBatchNodeStructure,
  applyBatchToggleCollapse,
  applyBatchToggleMarker,
  applyBatchToggleTodo,
  computeLinearMultiSelection,
  resolveMultiSelectionInspectorSummary,
  summarizeBatchLabels,
  summarizeBatchMarkers,
  summarizeNodeNumbering,
  summarizeTriState,
} from '../src/components/mindmap/multiSelectEngine.ts';
import {
  ARROW_SHAPE_SPECS,
  BORDER_WIDTH_VALUES,
  BRANCH_STYLE_SPECS,
  DEFAULT_NUMBERING_GAP,
  FILL_PATTERN_SPECS,
  LINE_PATTERN_SPECS,
  LINE_WIDTH_VALUES,
  MAX_NUMBERING_GAP,
  MIN_NUMBERING_GAP,
  NUMBERING_GAP_PRESETS,
  NUMBERING_PATTERN_SPECS,
  MAX_STROKE_WIDTH,
  MINDMAP_SKELETON_PRESETS,
  RAINBOW_PALETTE_PRESETS,
  resolveRainbowPalette,
  XMIND_COLOR_WALL_SWATCHES,
  XMIND_FONT_SIZE_PRESETS,
} from '../src/components/mindmap/themeCatalog.ts';
import { MINDMAP_COLOR_THEMES } from '../src/types/mindmap.ts';

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

function makeRichDocument() {
  const sheet1 = {
    id: 'sheet-main',
    title: '架构总览',
    layout: 'both',
    branchStyle: 'curve',
    rainbowBranch: true,
    branchColor: '#4F87FF',
    canvasBg: 'dots',
    root: {
      id: 'root-1',
      title: '玄枢导图',
      isRoot: true,
      numbering: { pattern: 'arabic', tiered: true },
      children: [
        {
          id: 'b-1',
          title: '核心引擎',
          markers: ['p0', 'doing'],
          labels: ['架构', 'L2'],
          note: '这是第一行备注\n这是第二行备注',
          link: 'https://example.com/spec',
          todo: { checked: false },
          task: {
            status: 'doing',
            priority: 1,
            progress: 50,
            startDate: '2026-12-01',
            endDate: '2026-12-20',
            assignee: 'Snow',
          },
          equation: 'E = mc^2',
          image: { dataUrl: TINY_PNG_DATA_URL, width: 80, height: 60, rotation: 90, name: 'pixel.png' },
          callouts: [{ id: 'cal-1', title: '重点标注', offsetX: 12, offsetY: -8 }],
          children: [
            { id: 'c-1', title: '布局器', todo: { checked: true } },
            { id: 'c-2', title: '编解码器', topicLinkId: 'b-2' },
          ],
          summaries: [
            {
              id: 'sum-1',
              rangeStart: 0,
              rangeEnd: 1,
              topic: { id: 'sum-t-1', title: '双核能力' },
              bracketShape: 'brace',
            },
          ],
          boundaries: [
            {
              id: 'bnd-1',
              rangeStart: 0,
              rangeEnd: 1,
              rangeType: 'children',
              title: '核心域',
              shape: 'cloud',
            },
          ],
        },
        {
          id: 'b-2',
          title: '交互表现',
          structure: 'timeline-h',
          markers: ['star'],
        },
      ],
    },
    relationships: [
      { id: 'rel-1', sourceId: 'c-1', targetId: 'b-2', label: '驱动', style: 'curve', arrowEnd: 'arrow' },
    ],
    floatingTopics: [
      { id: 'flt-w-1', x: 640, y: 120, node: { id: 'flt-1', title: '独立灵感' } },
    ],
    zones: [
      { id: 'zone-1', x: 580, y: 80, width: 220, height: 140, title: '灵感区', color: '#38BDF8' },
    ],
  };

  const sheet2 = {
    id: 'sheet-sub',
    title: '排期画布',
    layout: 'org-down',
    branchStyle: 'elbow',
    root: {
      id: 'root-2',
      title: '里程碑',
      isRoot: true,
      children: [{ id: 'm-1', title: 'Phase 1' }],
    },
    relationships: [],
    floatingTopics: [],
    zones: [],
  };

  return syncActiveSheetToDocFields(
    {
      id: 'doc-rich',
      partitionId: 'default-partition-all',
      title: '玄枢测试全量文档',
      root: sheet1.root,
      sheets: [sheet1, sheet2],
      activeSheetId: sheet1.id,
      createdAt: 1,
      updatedAt: 2,
    },
    sheet1
  );
}

// === Wave 1 Tests: PKZIP, Xmind, OPML, Markdown, JSON, High-Fidelity SVG, Multi-Sheet ===

await test('zipCodec round-trips UTF-8 filenames and compressible + tiny binary payloads with CRC32 verification', async () => {
  const enc = new TextEncoder();
  const largeText = 'SelfWork MindMap ZIP payload '.repeat(200);
  const packed = await encodeZip([
    { name: 'content.json', data: enc.encode(largeText) },
    { name: 'resources/中文图标.bin', data: new Uint8Array([1, 2, 3, 4, 5]) },
  ]);
  assert.ok(packed.byteLength < largeText.length, 'Deflate should shrink compressible content');
  const decoded = await decodeZip(packed);
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.equal(new TextDecoder().decode(decoded.entries.get('content.json')), largeText);
  assert.deepEqual([...decoded.entries.get('resources/中文图标.bin')], [1, 2, 3, 4, 5]);
  assert.equal(crc32(enc.encode('123456789')), 0xcbf43926);
});

await test('zipCodec negative: rejects corrupt buffer, CRC tampering, and path traversal entries', async () => {
  const bad1 = await decodeZip(new Uint8Array([0, 1, 2, 3]));
  assert.equal(bad1.ok, false);
  if (!bad1.ok) assert.equal(bad1.error, 'INVALID_ZIP_ARCHIVE');

  const packed = await encodeZip([{ name: 'a.txt', data: new TextEncoder().encode('hello world') }]);
  const tampered = new Uint8Array(packed);
  tampered[35] ^= 0xff;
  const bad2 = await decodeZip(tampered);
  assert.equal(bad2.ok, false);

  const traversal = await encodeZip([{ name: '../evil.txt', data: new Uint8Array([65]) }]);
  const bad3 = await decodeZip(traversal);
  assert.equal(bad3.ok, false);
  if (!bad3.ok) assert.equal(bad3.error, 'UNSAFE_ZIP_ENTRY_PATH');
});

await test('xmindCodec round-trips multi-sheet .xmind archive preserving overlays, markers, tasks, images, zones', async () => {
  const doc = makeRichDocument();
  const bytes = await exportDocumentToXmindBytes(doc);
  const imported = await importXmindBytesToDocument(bytes);
  assert.equal(imported.ok, true);
  if (!imported.ok) return;

  assert.equal(imported.value.sheets.length, 2);
  const s1 = imported.value.sheets[0];
  assert.equal(s1.title, '架构总览');
  assert.equal(s1.layout, 'both');
  assert.equal(s1.relationships?.length, 1);
  assert.equal(s1.relationships?.[0].label, '驱动');
  assert.equal(s1.floatingTopics?.length, 1);
  assert.equal(s1.zones?.length, 1);

  const b1 = s1.root.children[0];
  assert.deepEqual(b1.markers, ['p0', 'doing']);
  assert.deepEqual(b1.labels, ['架构', 'L2']);
  assert.equal(b1.note, '这是第一行备注\n这是第二行备注');
  assert.equal(b1.equation, 'E = mc^2');
  assert.equal(b1.task?.progress, 50);
  assert.equal(b1.image?.dataUrl, TINY_PNG_DATA_URL);
  assert.equal(b1.image?.rotation, 90);
  assert.equal(b1.callouts?.[0].title, '重点标注');
  assert.equal(b1.summaries?.[0].topic.title, '双核能力');
  assert.equal(b1.boundaries?.[0].rangeStart, 0);
  assert.equal(s1.root.children[1].structure, 'timeline-h');
  assert.equal(imported.value.sheets[1].layout, 'org-down');
});

await test('xmindCodec negative: rejects non-xmind ZIP without content.json and malformed JSON', async () => {
  const emptyZip = await encodeZip([{ name: 'readme.txt', data: new TextEncoder().encode('nope') }]);
  const r1 = await importXmindBytesToDocument(emptyZip);
  assert.equal(r1.ok, false);
  if (!r1.ok) assert.equal(r1.error, 'MISSING_XMIND_CONTENT_JSON');

  const brokenJsonZip = await encodeZip([{ name: 'content.json', data: new TextEncoder().encode('{broken') }]);
  const r2 = await importXmindBytesToDocument(brokenJsonZip);
  assert.equal(r2.ok, false);
  if (!r2.ok) assert.equal(r2.error, 'INVALID_XMIND_CONTENT_JSON');
});

await test('OPML 2.0 round-trip preserves hierarchy, notes, links, todos and rejects malformed XML', async () => {
  const doc = makeRichDocument();
  const xml = sheetToOpml(getActiveSheet(doc));
  assert.ok(xml.includes('<opml version="2.0">'));
  const parsed = opmlToSheet(xml);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.value.root.title, '玄枢导图');
  assert.equal(parsed.value.root.children?.[0].note, '这是第一行备注\n这是第二行备注');
  assert.equal(parsed.value.root.children?.[0].link, 'https://example.com/spec');
  assert.equal(parsed.value.root.children?.[0].todo?.checked, false);

  const badOpml = opmlToSheet('<notopml></notopml>');
  assert.equal(badOpml.ok, false);
});

await test('Markdown round-trip preserves headings, todos, labels, links, and multiline notes', async () => {
  const doc = makeRichDocument();
  const md = treeToMarkdown(doc.root);
  const parsed = markdownToTree(md);
  assert.equal(parsed.title, '玄枢导图');
  const b1 = parsed.children[0];
  assert.equal(b1.title, '核心引擎');
  assert.equal(b1.todo?.checked, false);
  assert.deepEqual(b1.labels, ['架构', 'L2']);
  assert.equal(b1.link, 'https://example.com/spec');
  assert.equal(b1.note, '这是第一行备注\n这是第二行备注');
});

await test('Full-Document JSON round-trip preserves multi-sheet and rejects invalid JSON', async () => {
  const doc = makeRichDocument();
  const json = exportDocumentToJson(doc);
  const res = importDocumentFromJson(json);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.value.sheets.length, 2);
  assert.equal(res.value.sheets[0].zones?.length, 1);

  const bad = importDocumentFromJson('{not json');
  assert.equal(bad.ok, false);
});

await test('High-Fidelity SVG renders zones, relationships, callouts, boundaries, images, equations, and data masking', async () => {
  const doc = makeRichDocument();
  const sheet = getActiveSheet(doc);
  const numMap = new Map([['b-1', '1.'], ['c-1', '1.1.']]);
  const full = buildHighFidelitySvg({ sheet, numberingMap: numMap, dataMasking: false });
  assert.ok(full.svg.includes('灵感区'), 'SVG must render zone titles');
  assert.ok(full.svg.includes('驱动'), 'SVG must render relationship labels');
  assert.ok(full.svg.includes('重点标注'), 'SVG must render callouts');
  assert.ok(full.svg.includes('核心域'), 'SVG must render boundary titles');
  assert.ok(full.svg.includes('E = mc^2'), 'SVG must render equations');
  assert.ok(full.svg.includes('data:image/png;base64'), 'SVG must embed node images');
  assert.ok(full.svg.includes('data-svg-numbering="1."') && full.svg.includes('>1.</tspan>'), 'SVG must render hierarchical numbering');

  const masked = buildHighFidelitySvg({ sheet, dataMasking: true });
  assert.ok(masked.svg.includes('••••••'), 'Masked SVG must redact titles');
  assert.ok(!masked.svg.includes('核心引擎'), 'Masked SVG must not leak raw node title');
});

await test('Multi-sheet normalization hydrates legacy single-sheet MindMapDocument without data loss', async () => {
  const legacyDoc = {
    id: 'legacy-1',
    partitionId: 'default-partition-all',
    title: '旧版单画布',
    root: { id: 'r1', title: '根节点', isRoot: true, children: [{ id: 'c1', title: '子节点' }] },
    relationships: [{ id: 'rel-legacy', sourceId: 'r1', targetId: 'c1' }],
    createdAt: 1,
    updatedAt: 2,
  };
  const norm = normalizeDocumentSheets(legacyDoc);
  assert.equal(norm.sheets?.length, 1);
  assert.equal(norm.activeSheetId, 'sheet-1');
  assert.equal(norm.sheets?.[0].relationships?.length, 1);
});

// === Wave 2 Tests: All 15 Structures + Per-Branch Mixed Structures ===

await test('structureLayout computes finite non-overlapping geometry for all 15 Xmind structures', async () => {
  const sampleRoot = {
    id: 'r',
    title: 'Root',
    isRoot: true,
    children: [
      { id: 'a', title: 'Branch A', children: [{ id: 'a1', title: 'Sub A1' }, { id: 'a2', title: 'Sub A2' }] },
      { id: 'b', title: 'Branch B', children: [{ id: 'b1', title: 'Sub B1' }] },
      { id: 'c', title: 'Branch C' },
      { id: 'd', title: 'Branch D' },
    ],
  };

  for (const spec of MINDMAP_STRUCTURE_SPECS) {
    const res = calculateFullDocumentLayout({
      root: sampleRoot,
      layout: spec.id,
      branchStyle: 'curve',
      rainbowBranch: true,
    });
    assert.equal(res.layouts.length, 8, `${spec.id}: all 8 nodes laid out`);
    for (const l of res.layouts) {
      assert.ok(
        Number.isFinite(l.x) && Number.isFinite(l.y) && l.width > 0 && l.height > 0,
        `${spec.id}: finite coords for ${l.node.id}`
      );
    }
    assert.ok(res.connections.length >= 1, `${spec.id}: connections emitted`);
    // Pairwise non-overlap invariant across all placed nodes
    for (let i = 0; i < res.layouts.length; i++) {
      for (let j = i + 1; j < res.layouts.length; j++) {
        const u = res.layouts[i];
        const v = res.layouts[j];
        const overlapX = u.x < v.x + v.width - 1 && v.x < u.x + u.width - 1;
        const overlapY = u.y < v.y + v.height - 1 && v.y < u.y + u.height - 1;
        assert.ok(!(overlapX && overlapY), `${spec.id}: overlap between ${u.node.id} and ${v.node.id}`);
      }
    }
  }
});

await test('structureLayout composes per-branch mixed structures (both + timeline-h + org-down + fishbone-l) with zero overlap', async () => {
  const mixedRoot = {
    id: 'mx-root',
    title: '混排总图',
    isRoot: true,
    children: [
      {
        id: 'mx-tl',
        title: '里程碑',
        structure: 'timeline-h',
        children: [
          { id: 'mx-tl-1', title: 'Q1 启动' },
          { id: 'mx-tl-2', title: 'Q2 交付' },
          { id: 'mx-tl-3', title: 'Q3 迭代' },
        ],
      },
      {
        id: 'mx-org',
        title: '组织架构',
        structure: 'org-down',
        children: [
          { id: 'mx-org-1', title: '引擎组' },
          { id: 'mx-org-2', title: '体验组' },
        ],
      },
      {
        id: 'mx-fb',
        title: '根因分析',
        structure: 'fishbone-l',
        children: [
          { id: 'mx-fb-1', title: '人' },
          { id: 'mx-fb-2', title: '法' },
        ],
      },
    ],
  };

  const res = calculateFullDocumentLayout({
    root: mixedRoot,
    layout: 'both',
    branchStyle: 'curve',
    rainbowBranch: true,
  });
  assert.equal(res.layouts.length, 11);
  const byId = new Map(res.layouts.map((l) => [l.node.id, l]));
  assert.equal(byId.get('mx-tl').effectiveStructure, 'timeline-h');
  assert.equal(byId.get('mx-org').effectiveStructure, 'org-down');
  assert.equal(byId.get('mx-fb').effectiveStructure, 'fishbone-l');
  // Org children must be placed BELOW mx-org
  assert.ok(byId.get('mx-org-1').y > byId.get('mx-org').y + byId.get('mx-org').height);
  // Zero overlaps across entire mixed layout
  for (let i = 0; i < res.layouts.length; i++) {
    for (let j = i + 1; j < res.layouts.length; j++) {
      const u = res.layouts[i];
      const v = res.layouts[j];
      const overlapX = u.x < v.x + v.width - 1 && v.x < u.x + u.width - 1;
      const overlapY = u.y < v.y + v.height - 1 && v.y < u.y + u.height - 1;
      assert.ok(!(overlapX && overlapY), `mixed overlap between ${u.node.id} and ${v.node.id}`);
    }
  }
});

// === Wave 3 Tests: Focus, Folding, Filter Spotlight, Find & Replace, Structural Edits, Numbering ===

await test('focusAndFilter: foldTreeToLevel 1..9 and resolveBranchFocusSubtree with fallback on missing id', async () => {
  const tree = {
    id: 'r',
    title: 'Root',
    isRoot: true,
    children: [
      {
        id: 'l1',
        title: 'L1',
        children: [
          { id: 'l2', title: 'L2', children: [{ id: 'l3', title: 'L3' }] },
        ],
      },
    ],
  };

  const folded1 = foldTreeToLevel(tree, 1);
  assert.equal(folded1.collapsed, false);
  assert.equal(folded1.children[0].collapsed, true);

  const folded2 = foldTreeToLevel(tree, 2);
  assert.equal(folded2.children[0].collapsed, false);
  assert.equal(folded2.children[0].children[0].collapsed, true);

  const focused = resolveBranchFocusSubtree(tree, 'l2');
  assert.equal(focused.isFocused, true);
  assert.equal(focused.displayRoot.id, 'l2');
  assert.deepEqual(focused.breadcrumbs.map((b) => b.id), ['r', 'l1', 'l2']);

  const missing = resolveBranchFocusSubtree(tree, 'deleted-id');
  assert.equal(missing.isFocused, false);
  assert.equal(missing.displayRoot.id, 'r');
});

await test('focusAndFilter: multi-dimensional filter spotlight and Find & Replace', async () => {
  const doc = makeRichDocument();
  const snap = {
    root: doc.root,
    relationships: doc.relationships,
    floatingTopics: doc.floatingTopics,
    zones: doc.zones,
  };

  const spot = evaluateFilterSpotlight(snap, { markers: ['p0'], taskStatus: ['doing'] }, '2026-12-08');
  assert.equal(spot.active, true);
  assert.equal(spot.matchedIds.has('b-1'), true);
  assert.equal(spot.matchedIds.has('b-2'), false);
  assert.equal(spot.visiblePathIds.has('root-1'), true);

  const overdueSpot = evaluateFilterSpotlight(snap, { taskStatus: ['overdue'] }, '2026-12-25');
  assert.equal(overdueSpot.matchedIds.has('b-1'), true);

  const rep = findAndReplaceInSnapshot(snap, '核心', '底层', { replaceAll: true });
  assert.equal(rep.replacedCount, 1);
  assert.equal(rep.snapshot.root.children[0].title, '底层引擎');
  assert.equal(snap.root.children[0].title, '核心引擎', 'Source snapshot must remain immutable');
});

await test('focusAndFilter: computeNodeNumberingMap supports arabic tiered, alpha, roman, and startsHere', async () => {
  const tree = {
    id: 'r',
    title: 'Root',
    isRoot: true,
    numbering: { pattern: 'arabic', tiered: true },
    children: [
      {
        id: 'a',
        title: 'A',
        children: [
          { id: 'a1', title: 'A1' },
          { id: 'a2', title: 'A2' },
        ],
      },
      {
        id: 'b',
        title: 'B',
        numbering: { pattern: 'roman', tiered: false, startsHere: true },
        children: [
          { id: 'b1', title: 'B1' },
          { id: 'b2', title: 'B2' },
          { id: 'b3', title: 'B3' },
          { id: 'b4', title: 'B4' },
        ],
      },
    ],
  };

  const map = computeNodeNumberingMap(tree);
  assert.equal(map.get('a'), '1.');
  assert.equal(map.get('a1'), '1.1');
  assert.equal(map.get('a2'), '1.2');
  assert.equal(map.get('b'), '2.');
  assert.equal(map.get('b1'), 'I.');
  assert.equal(map.get('b4'), 'IV.');
  assert.equal(tree.children[0].title, 'A', 'Numbering must not mutate node.title');
});

await test('treeOps Wave 3: applyInsertParentTopic, applyInsertTopicBefore, applyKeepTextOnly, case transform + negative root rejections', async () => {
  const doc = makeRichDocument();
  const snap = {
    root: doc.root,
    relationships: doc.relationships,
    floatingTopics: doc.floatingTopics,
    zones: doc.zones,
  };

  // Negative: cannot insert before root or wrap root
  assert.equal(applyInsertTopicBefore(snap, 'root-1').ok, false);
  assert.equal(applyInsertParentTopic(snap, ['root-1']).ok, false);

  // Positive: insert before c-2 shifts boundary range
  const insBefore = applyInsertTopicBefore(snap, 'c-2', '新增前置');
  assert.equal(insBefore.ok, true);
  if (!insBefore.ok) return;
  assert.equal(insBefore.value.snapshot.root.children[0].children[1].title, '新增前置');
  assert.equal(insBefore.value.snapshot.root.children[0].boundaries[0].rangeEnd, 2);

  // Positive: wrap c-1 and c-2 under a new parent topic
  const wrapped = applyInsertParentTopic(snap, ['c-1', 'c-2'], '引擎包');
  assert.equal(wrapped.ok, true);
  if (!wrapped.ok) return;
  const b1Kids = wrapped.value.snapshot.root.children[0].children;
  assert.equal(b1Kids.length, 1);
  assert.equal(b1Kids[0].title, '引擎包');
  assert.equal(b1Kids[0].children.length, 2);

  // Positive: keepTextOnly strips attachments/markers/notes while preserving title
  const stripped = applyKeepTextOnly(snap, ['b-1']);
  assert.equal(stripped.ok, true);
  if (!stripped.ok) return;
  const strippedB1 = stripped.value.root.children[0];
  assert.equal(strippedB1.title, '核心引擎');
  assert.equal(strippedB1.markers, undefined);
  assert.equal(strippedB1.note, undefined);
  assert.equal(strippedB1.task, undefined);

  // Positive: case transform
  const upperSnap = applyTopicTextTransform(
    { ...snap, root: { id: 'r', title: 'hello world', isRoot: true } },
    ['r'],
    'capitalize'
  );
  assert.equal(upperSnap.ok, true);
  if (upperSnap.ok) assert.equal(upperSnap.value.root.title, 'Hello World');
});

// === Wave 4 Tests: Outliner, Gantt + ICS, MindMap<->Tasks Bidirectional Sync, Pitch ===

await test('outlinerOps: indent, outdent, addNext conserve node count and reject illegal root/first-sibling ops', async () => {
  const snap = {
    root: {
      id: 'r',
      title: 'Root',
      isRoot: true,
      children: [
        { id: 'n1', title: 'One' },
        { id: 'n2', title: 'Two' },
      ],
    },
    relationships: [],
    floatingTopics: [],
    zones: [],
  };

  // Negative: cannot indent root or first child; cannot outdent top-level branch
  assert.equal(applyOutlinerIndent(snap, 'r').ok, false);
  assert.equal(applyOutlinerIndent(snap, 'n1').ok, false);
  assert.equal(applyOutlinerOutdent(snap, 'n2').ok, false);

  // Positive: indent n2 under n1, then outdent back
  const indented = applyOutlinerIndent(snap, 'n2');
  assert.equal(indented.ok, true);
  if (!indented.ok) return;
  assert.equal(indented.value.root.children.length, 1);
  assert.equal(indented.value.root.children[0].children[0].id, 'n2');

  const rows = flattenTreeForOutliner(indented.value.root);
  assert.equal(rows.length, 3);
  assert.equal(rows[2].depth, 2);

  const outdented = applyOutlinerOutdent(indented.value, 'n2');
  assert.equal(outdented.ok, true);
  if (!outdented.ok) return;
  assert.equal(outdented.value.root.children.length, 2);
  assert.equal(outdented.value.root.children[1].id, 'n2');

  const added = applyOutlinerAddNext(outdented.value, 'n1', 'Inserted');
  assert.equal(added.ok, true);
  if (added.ok) assert.equal(added.value.snapshot.root.children[1].title, 'Inserted');
});

await test('ganttEngine: collects tasks, flags overdue, shifts dates safely, rejects invalid calendar dates, exports RFC 5545 ICS', async () => {
  const doc = makeRichDocument();
  const entries = collectGanttEntries(doc.root, '2026-12-25');
  assert.equal(entries.length, 2); // b-1 (task) and c-1 (todo)
  assert.equal(entries[0].isOverdue, true);
  const summary = computeGanttSummary(entries);
  assert.equal(summary.overdue, 1);
  assert.equal(summary.done, 1);

  const axis = computeGanttTimelineAxis(entries, '2026-12-25');
  assert.ok(axis.totalDays >= 14);
  assert.equal(parseIsoDateMs('2026-02-30'), null, 'Invalid calendar date must return null');
  assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');

  const ics = exportGanttEntriesToIcs(doc.title, entries);
  assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('BEGIN:VEVENT') && ics.includes('核心引擎'));
});

await test('mindmapTaskSync (L3): idempotent push to Workbench TasksStorageData and bidirectional pull-back', async () => {
  const doc = makeRichDocument();
  const baseTasksStorage = {
    lists: [{ id: 'list-inbox', name: '收集箱', color: 'blue', isDefault: true, createdAt: 1 }],
    activeScope: 'smart:all',
    tasks: [],
  };

  const push1 = pushMindMapTasksToWorkbenchData(doc.id, doc.title, doc.root, baseTasksStorage, 1000);
  assert.equal(push1.createdCount, 2);
  assert.equal(push1.updatedCount, 0);
  assert.equal(push1.nextTasksStorage.tasks.length, 2);

  // Re-pushing must be 100% idempotent (0 created, 2 updated, no duplicate tasks)
  const push2 = pushMindMapTasksToWorkbenchData(doc.id, doc.title, push1.nextRoot, push1.nextTasksStorage, 2000);
  assert.equal(push2.createdCount, 0);
  assert.equal(push2.updatedCount, 2);
  assert.equal(push2.nextTasksStorage.tasks.length, 2);

  // Simulate user completing b-1 task in SelfWork Tasks module -> pull back into MindMap
  const mutatedStorage = {
    ...push2.nextTasksStorage,
    tasks: push2.nextTasksStorage.tasks.map((t) =>
      t.title === '核心引擎' ? { ...t, status: 'done', dueDate: '2026-12-29' } : t
    ),
  };
  const pulled = pullWorkbenchTasksToMindMapRoot(doc.id, push2.nextRoot, mutatedStorage);
  assert.equal(pulled.updatedCount, 1);
  assert.equal(pulled.nextRoot.children[0].task.status, 'done');
  assert.equal(pulled.nextRoot.children[0].task.progress, 100);
  assert.equal(pulled.nextRoot.children[0].task.endDate, '2026-12-29');
});

await test('pitchEngine: compiles cover/overview/branch slides and bounds navigation state machine', async () => {
  const doc = makeRichDocument();
  const slides = buildPitchSlides(doc.root);
  assert.ok(slides.length >= 4);
  assert.equal(slides[0].kind, 'cover');
  assert.equal(slides[1].kind, 'overview');
  assert.equal(pitchPreviousStep(slides, 0), 0);
  assert.equal(pitchNextStep(slides, slides.length - 1), slides.length - 1);
  const branchSlideIdx = 2;
  assert.equal(pitchBackParentTopic(slides, branchSlideIdx), 1);
  const skipped = pitchSkipCurrentBranch(slides, branchSlideIdx);
  assert.ok(skipped > branchSlideIdx);
});

// === Wave 5 Tests: Alignment, Distribution, Snap Guidelines, Zone Superpowers, Catalogs ===

await test('canvasTools: alignRectItems & distributeRectItems preserve dimensions and reject undersized sets', async () => {
  const rects = [
    { id: 'a', x: 100, y: 50, width: 80, height: 30 },
    { id: 'b', x: 240, y: 120, width: 100, height: 40 },
    { id: 'c', x: 460, y: 20, width: 60, height: 30 },
  ];

  assert.equal(alignRectItems([rects[0]], 'left').size, 0, 'Align with < 2 items must no-op');
  assert.equal(distributeRectItems(rects.slice(0, 2), 'horizontal').size, 0, 'Distribute with < 3 items must no-op');

  const alignedLeft = alignRectItems(rects, 'left');
  assert.equal(alignedLeft.get('b').x, 100);
  assert.equal(alignedLeft.get('c').x, 100);

  const distH = distributeRectItems(rects, 'horizontal');
  // totalSpan = (460 + 60) - 100 = 420; totalWidth = 80+100+60 = 240; gap = 90 -> b.x = 100 + 80 + 90 = 270
  assert.equal(distH.get('a').x, 100);
  assert.equal(distH.get('b').x, 270);
  assert.equal(distH.get('c').x, 460);
});

await test('canvasTools: computeSnapGuidelines snaps within threshold and zone fit/z-order work cleanly', async () => {
  const peer = { id: 'p1', x: 200, y: 100, width: 100, height: 40 };
  const snapHit = computeSnapGuidelines({ x: 204, y: 180, width: 100, height: 40 }, [peer], 6);
  assert.equal(snapHit.x, 200);
  assert.equal(snapHit.guides.length, 1);
  assert.equal(snapHit.guides[0].axis, 'x');

  const zone = { id: 'z1', x: 0, y: 0, width: 500, height: 400 };
  assert.equal(isRectInsideZone(peer, zone), true);
  const fitted = computeZoneFitRect(zone, [peer], 20);
  assert.ok(fitted !== null && fitted.width < 500 && fitted.x === 180);
  assert.equal(computeZoneFitRect(zone, [], 20), null);

  const reordered = applyZoneZOrder(
    [{ id: 'z1', x: 0, y: 0, width: 100, height: 100, zIndex: 1 }, { id: 'z2', x: 0, y: 0, width: 100, height: 100, zIndex: 5 }],
    'z1',
    'front'
  );
  assert.ok(reordered[0].zIndex > reordered[1].zIndex);
});

await test('L1 catalogs: 8 marker categories (including legacy IDs) and 8 templates are structurally valid', async () => {
  assert.equal(MINDMAP_MARKER_CATEGORIES.length, 8);
  assert.equal(MINDMAP_TEMPLATES.length, 8);
  for (const tpl of MINDMAP_TEMPLATES) {
    const lay = calculateFullDocumentLayout({ root: tpl.root, layout: tpl.structure, rainbowBranch: tpl.rainbowBranch });
    assert.ok(lay.layouts.length >= 4, `Template ${tpl.id} must lay out cleanly`);
  }
});

await test('layout: liveTextOverrides expands dimensions live and matches committed geometry 1:1', async () => {
  const baseRoot = {
    id: 'r-live',
    title: '短题',
    isRoot: true,
    children: [{ id: 'c-live', title: '子分支' }],
  };
  const liveTitle = '实时输入自动撑大卡片并且支持多行\n第二行测试内容';
  const committedRoot = {
    ...baseRoot,
    children: [{ id: 'c-live', title: liveTitle }],
  };

  for (const struct of ['both', 'org-down', 'timeline-h']) {
    const baseLay = calculateFullDocumentLayout({ root: baseRoot, layout: struct });
    const liveLay = calculateFullDocumentLayout({
      root: baseRoot,
      layout: struct,
      liveTextOverrides: new Map([['c-live', liveTitle]]),
    });
    const commitLay = calculateFullDocumentLayout({ root: committedRoot, layout: struct });

    const baseNode = baseLay.layouts.find((l) => l.node.id === 'c-live');
    const liveNode = liveLay.layouts.find((l) => l.node.id === 'c-live');
    const commitNode = commitLay.layouts.find((l) => l.node.id === 'c-live');

    assert.ok(liveNode.width > baseNode.width, `${struct}: liveTextOverrides must widen node`);
    assert.ok(liveNode.height > baseNode.height, `${struct}: liveTextOverrides must grow height for multiline`);
    assert.equal(liveNode.width, commitNode.width, `${struct}: zero-jump width equality on commit`);
    assert.equal(liveNode.height, commitNode.height, `${struct}: zero-jump height equality on commit`);
  }
});

await test('outlinerOps: buildDocumentOutlineGroups places floating topics at peer depth=0 grouped by enclosing Zone and supports floating Enter sibling', async () => {
  const root = { id: 'c0', title: '中心主题', isRoot: true, children: [{ id: 'c1', title: '主分支' }] };
  const floatingTopics = [
    {
      id: 'flt-z',
      x: 120,
      y: 120,
      node: { id: 'fn-z', title: '分区内自由主题', children: [{ id: 'fn-z-1', title: '自由子项' }] },
    },
    {
      id: 'flt-u',
      x: 800,
      y: 800,
      node: { id: 'fn-u', title: '独立自由主题', children: [] },
    },
  ];
  const zones = [{ id: 'z1', title: '灵感区', x: 50, y: 50, width: 320, height: 240, color: '#38BDF8' }];

  const groups = buildDocumentOutlineGroups({ root, floatingTopics, zones });
  assert.equal(groups.length, 3, 'Expected main + zone + floating groups');
  assert.equal(groups[0].kind, 'main');
  assert.equal(groups[0].rows[0].depth, 0);
  assert.equal(groups[1].kind, 'zone');
  assert.equal(groups[1].label, '灵感区');
  assert.equal(groups[1].rows[0].node.id, 'fn-z');
  assert.equal(groups[1].rows[0].depth, 0, 'Zone-enclosed floating root must be peer depth=0');
  assert.equal(groups[1].rows[1].node.id, 'fn-z-1');
  assert.equal(groups[1].rows[1].depth, 1);
  assert.equal(groups[2].kind, 'floating');
  assert.equal(groups[2].rows[0].node.id, 'fn-u');
  assert.equal(groups[2].rows[0].depth, 0, 'Standalone floating root must be peer depth=0');

  // Search filters across both main and floating trees and omits non-matching empty groups
  const filtered = buildDocumentOutlineGroups({ root, floatingTopics, zones, searchQuery: '自由子项' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].kind, 'zone');
  assert.equal(filtered[0].rows.map((r) => r.node.id).join(','), 'fn-z,fn-z-1');

  // Empty floating topics emits only main group (zero empty-section clutter)
  const noFloat = buildDocumentOutlineGroups({ root, floatingTopics: [], zones });
  assert.equal(noFloat.length, 1);
  assert.equal(noFloat[0].kind, 'main');

  // Pressing Enter on floating topic root creates a peer floating topic
  const snap = { root, floatingTopics, relationships: [], zones };
  const addPeer = applyOutlinerAddNext(snap, 'fn-u');
  assert.equal(addPeer.ok, true);
  assert.equal(addPeer.value.snapshot.floatingTopics.length, 3);
});

await test('canvasTools: computePopoverPosition anchors right of object, flips left near right edge, clamps tall menus, and falls back to pointer', async () => {
  // 1. Positive: centered node anchors 8px to the right and clamps bottom inside viewport
  const rightPos = computePopoverPosition({
    pointX: 710,
    pointY: 358,
    anchorRect: { left: 660, top: 340, right: 760, bottom: 376, width: 100, height: 36 },
    menuWidth: 224,
    menuHeight: 580,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(rightPos.side, 'right');
  assert.equal(rightPos.left, 768);
  assert.equal(rightPos.top, 310);
  assert.ok(rightPos.top + 580 <= 890, 'menu bottom must never clip viewport');

  // 2. Counter-example (right edge): flips cleanly to left of object
  const leftFlip = computePopoverPosition({
    pointX: 1150,
    pointY: 218,
    anchorRect: { left: 1080, top: 200, right: 1200, bottom: 236, width: 120, height: 36 },
    menuWidth: 224,
    menuHeight: 580,
    viewportWidth: 1280,
    viewportHeight: 800,
  });
  assert.equal(leftFlip.side, 'left');
  assert.equal(leftFlip.left, 848);
  assert.ok(leftFlip.left + 224 <= 1080 - 8, 'flipped menu must not cover target node');

  // 3. Counter-example (short viewport): enforces maxHeight and keeps top >= margin
  const shortVp = computePopoverPosition({
    pointX: 300,
    pointY: 250,
    anchorRect: { left: 200, top: 230, right: 320, bottom: 266, width: 120, height: 36 },
    menuWidth: 224,
    menuHeight: 620,
    viewportWidth: 1280,
    viewportHeight: 500,
  });
  assert.equal(shortVp.top, 10);
  assert.equal(shortVp.maxHeight, 480);

  // 4. Orthogonal (no anchorRect): blank canvas pointer fallback + bottom-right edge clamp
  const pointerPos = computePopoverPosition({
    pointX: 500,
    pointY: 300,
    menuWidth: 176,
    menuHeight: 210,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(pointerPos.side, 'pointer');
  assert.equal(pointerPos.left, 504);
  assert.equal(pointerPos.top, 304);

  const pointerCorner = computePopoverPosition({
    pointX: 1400,
    pointY: 860,
    menuWidth: 176,
    menuHeight: 210,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(pointerCorner.side, 'pointer');
  assert.ok(pointerCorner.left + 176 <= 1430);
  assert.ok(pointerCorner.top + 210 <= 890);
});

await test('xmindCodec: bidirectional Xmind style.properties interop & legacy Xmind 8 XML rejection', async () => {
  const styledDoc = {
    id: 'doc-style-xmind',
    partitionId: 'p1',
    title: '样式互通测试',
    createdAt: 1,
    updatedAt: 1,
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: false,
    branchColor: '#10B981',
    root: {
      id: 'sx-root',
      title: '根节点',
      isRoot: true,
      children: [
        {
          id: 'sx-c1',
          title: '样式节点',
          style: {
            background: '#1E293B',
            borderColor: '#F43F5E',
            borderWidth: 3,
            lineStyle: 'dashed',
            color: '#FEF3C7',
            fontSize: 16,
            bold: true,
            italic: true,
            underline: true,
            strikethrough: true,
            textAlign: 'left',
            shape: 'diamond',
            branchColor: '#10B981',
            branchLineStyle: 'straight',
            branchLineWidth: 3,
          },
        },
      ],
    },
  };

  const bytes = await exportDocumentToXmindBytes(styledDoc);
  const unzipped = await decodeZip(bytes);
  assert.equal(unzipped.ok, true);
  const rawSheets = JSON.parse(new TextDecoder().decode(unzipped.entries.get('content.json')));
  const c1Props = rawSheets[0].rootTopic.children.attached[0].style?.properties;
  assert.equal(c1Props?.['svg:fill'], '#1E293B');
  assert.equal(c1Props?.['border-line-color'], '#F43F5E');
  assert.equal(c1Props?.['border-line-pattern'], 'dash');
  assert.equal(c1Props?.['fo:font-style'], 'italic');
  assert.equal(c1Props?.['fo:text-align'], 'left');
  assert.equal(c1Props?.['fo:text-decoration'], 'underline line-through');
  assert.equal(c1Props?.['shape-class'], 'org.xmind.topicShape.diamond');
  assert.equal(c1Props?.['line-color'], '#10B981');

  // External Xmind file with ONLY standard style.properties (no selfwork.style extension)
  const extXmindBytes = await encodeZip([
    {
      name: 'content.json',
      data: new TextEncoder().encode(
        JSON.stringify([
          {
            id: 'ext-s1',
            class: 'sheet',
            title: '外部Xmind',
            rootTopic: {
              id: 'ext-r',
              title: '外部根',
              children: {
                attached: [
                  {
                    id: 'ext-c1',
                    title: '外部样式子主题',
                    style: {
                      properties: {
                        'svg:fill': 'none',
                        'border-line-color': '#38BDF8',
                        'border-line-width': '2pt',
                        'border-line-pattern': 'dot',
                        'fo:color': '#FFFFFF',
                        'fo:font-size': '18pt',
                        'fo:font-weight': 'bold',
                        'fo:font-style': 'italic',
                        'fo:text-align': 'right',
                        'fo:text-decoration': 'underline',
                        'shape-class': 'org.xmind.topicShape.hexagon',
                        'line-color': '#F59E0B',
                        'line-width': '3pt',
                        'line-class': 'org.xmind.branchConnection.elbow',
                      },
                    },
                  },
                ],
              },
            },
          },
        ])
      ),
    },
  ]);
  const extImported = await importXmindBytesToDocument(extXmindBytes);
  assert.equal(extImported.ok, true);
  const extStyle = extImported.value.sheets[0].root.children[0].style;
  assert.equal(extStyle?.background, 'transparent');
  assert.equal(extStyle?.borderColor, '#38BDF8');
  assert.equal(extStyle?.borderWidth, 2);
  assert.equal(extStyle?.lineStyle, 'dotted');
  assert.equal(extStyle?.fontSize, 18);
  assert.equal(extStyle?.bold, true);
  assert.equal(extStyle?.italic, true);
  assert.equal(extStyle?.textAlign, 'right');
  assert.equal(extStyle?.underline, true);
  assert.equal(extStyle?.shape, 'hexagon');
  assert.equal(extStyle?.branchColor, '#F59E0B');
  assert.equal(extStyle?.branchLineStyle, 'elbow');
  assert.equal(extStyle?.branchLineWidth, 3);

  // Negative: legacy Xmind 8 XML archive returns dedicated error code
  const legacyXmlZip = await encodeZip([
    { name: 'content.xml', data: new TextEncoder().encode('<xmap-content version="2.0"></xmap-content>') },
  ]);
  const legacyRes = await importXmindBytesToDocument(legacyXmlZip);
  assert.equal(legacyRes.ok, false);
  assert.equal(legacyRes.error, 'LEGACY_XMIND_8_XML_UNSUPPORTED');
});

await test('xmindCodec: Markdown Tab/BOM normalization & high-fidelity SVG styles', async () => {
  const md = '\uFEFF# 根主题\n## 主干\n- 二级项\n\t- 三级Tab项\n\t\t- 四级双Tab项\n';
  const parsed = markdownToTree(md);
  assert.equal(parsed.title, '根主题');
  assert.equal(parsed.children?.[0]?.children?.[0]?.title, '二级项');
  assert.equal(parsed.children?.[0]?.children?.[0]?.children?.[0]?.title, '三级Tab项');
  assert.equal(parsed.children?.[0]?.children?.[0]?.children?.[0]?.children?.[0]?.title, '四级双Tab项');

  const { svg } = buildHighFidelitySvg({
    sheet: {
      id: 'svg-s1',
      title: 'SVG 保真',
      layout: 'right',
      branchStyle: 'curve',
      rainbowBranch: false,
      branchColor: '#10B981',
      canvasBgColor: '#071E18',
      globalFontFamily: 'serif',
      relationships: [{ id: 'r1', sourceId: 'r', targetId: 'c1', color: '#EC4899', arrowEnd: 'arrow' }],
      root: {
        id: 'r',
        title: '中心',
        isRoot: true,
        children: [
          {
            id: 'c1',
            title: '高保真节点',
            style: {
              background: 'transparent',
              borderColor: '#F43F5E',
              shape: 'diamond',
              fontFamily: 'hand',
              underline: true,
              strikethrough: true,
              fillPattern: 'diagonal',
              handDrawn: true,
              shadow: true,
              textAlign: 'left',
            },
          },
        ],
      },
    },
  });
  assert.ok(svg.includes('stroke="#10B981"'), 'SVG must honor sheet.branchColor when rainbowBranch=false');
  assert.ok(svg.includes('KaiTi'), 'SVG must emit node fontFamily');
  assert.ok(svg.includes('text-decoration="underline line-through"'), 'SVG must emit underline + strikethrough');
  assert.ok(svg.includes('filter="url(#mm-hand-drawn) url(#mm-node-shadow)"'), 'SVG must apply handDrawn + shadow filters');
  assert.ok(svg.includes('id="mm-pat-'), 'SVG must emit hatch pattern defs for diagonal fill');
  assert.ok(svg.includes('fill="#EC4899"'), 'SVG relationship arrow marker must match relationship color');
  assert.ok(svg.includes('text-anchor="start"'), 'SVG must honor left textAlign');
});

await test('styleEngine: 9 distinct font stacks, clean QuickStyle reset, undefined key deletion, and floating same-depth sync', async () => {
  const uniqueCss = new Set(FONT_FAMILY_OPTIONS.map((f) => f.css));
  assert.equal(uniqueCss.size, 9, 'All 9 font family presets must have distinct CSS font stacks');

  // Quick style switch & reset clears stale fields
  const afterQuestion = mergeNodeStylePatch({}, buildQuickStylePatch('question'));
  assert.equal(afterQuestion.lineStyle, 'dashed');
  const afterImportant = mergeNodeStylePatch(afterQuestion, buildQuickStylePatch('important'));
  assert.equal(afterImportant.lineStyle, undefined);
  assert.equal('lineStyle' in afterImportant, false, 'Switching quick style must delete stale lineStyle key');
  const afterReset = mergeNodeStylePatch(afterImportant, buildQuickStylePatch(undefined));
  assert.equal(Object.keys(afterReset).length, 0, 'Resetting to default quick style must clear all managed keys');

  // Floating topic same-depth peer detection
  const snap = {
    root: { id: 'main-root', title: '中心', isRoot: true, children: [{ id: 'm1', title: '主1' }] },
    floatingTopics: [
      { id: 'f1', x: 100, y: 100, node: { id: 'fn-1', title: '自由1', children: [{ id: 'fn-1a', title: '子1' }] } },
      { id: 'f2', x: 300, y: 100, node: { id: 'fn-2', title: '自由2', children: [{ id: 'fn-2a', title: '子2' }] } },
    ],
  };
  const sameDepthFloatRoots = findSameDepthNodeIds(snap, 'fn-1');
  assert.deepEqual(sameDepthFloatRoots.sort(), ['fn-1', 'fn-2']);
  const sameDepthFloatKids = findSameDepthNodeIds(snap, 'fn-1a');
  assert.deepEqual(sameDepthFloatKids.sort(), ['fn-1a', 'fn-2a']);
});

await test('layout & structureLayout: zero rainbow leak when off, subtree branch cascade (3A), and structure branchStyle/width fidelity', async () => {
  const cascadeTree = {
    id: 'r',
    title: 'Root',
    isRoot: true,
    children: [
      {
        id: 'a',
        title: 'Branch A',
        style: { branchColor: '#10B981', branchLineStyle: 'straight', branchLineWidth: 4 },
        children: [
          {
            id: 'a1',
            title: 'Child A1',
            children: [
              { id: 'a1a', title: 'Leaf A1a', style: { branchColor: '#F43F5E' } },
            ],
          },
        ],
      },
      {
        id: 'b',
        title: 'Branch B',
        children: [{ id: 'b1', title: 'Child B1' }],
      },
    ],
  };

  for (const struct of ['right', 'both', 'org-down', 'tree-right', 'matrix', 'treetable']) {
    const res = calculateFullDocumentLayout({
      root: cascadeTree,
      layout: struct,
      branchStyle: 'curve',
      rainbowBranch: false,
    });
    const byTo = new Map(res.connections.map((c) => [c.to.node.id, c]));
    assert.equal(byTo.get('a')?.color, '#10B981', `${struct}: A incoming edge must use #10B981`);
    assert.equal(byTo.get('a1')?.color, '#10B981', `${struct}: A1 must cascade #10B981 from A`);
    assert.equal(byTo.get('a1')?.branchStyle, 'straight', `${struct}: A1 must cascade straight from A`);
    assert.equal(byTo.get('a1')?.lineWidth, 4, `${struct}: A1 must cascade width=4 from A`);
    assert.equal(byTo.get('a1a')?.color, '#F43F5E', `${struct}: A1a explicit color override must win`);
    assert.equal(byTo.get('a1a')?.lineWidth, 4, `${struct}: A1a must still inherit width=4`);
    assert.equal(byTo.get('b')?.color, undefined, `${struct}: B must have undefined color when rainbowBranch=false (zero rainbow leak)`);
    assert.equal(byTo.get('b1')?.color, undefined, `${struct}: B1 must have undefined color when rainbowBranch=false`);
  }

  // Structure edge path must genuinely change between curve / elbow / straight on org-down and tree-right
  const simpleTree = {
    id: 'sr',
    title: 'Root',
    isRoot: true,
    children: [{ id: 's1', title: 'Left' }, { id: 's2', title: 'Right' }],
  };
  for (const struct of ['org-down', 'tree-right', 'matrix', 'treetable']) {
    const pCurve = calculateFullDocumentLayout({ root: simpleTree, layout: struct, branchStyle: 'curve', rainbowBranch: false }).connections.map((c) => c.path).join('|');
    const pElbow = calculateFullDocumentLayout({ root: simpleTree, layout: struct, branchStyle: 'elbow', rainbowBranch: false }).connections.map((c) => c.path).join('|');
    const pStraight = calculateFullDocumentLayout({ root: simpleTree, layout: struct, branchStyle: 'straight', rainbowBranch: false }).connections.map((c) => c.path).join('|');
    assert.notEqual(pCurve, pElbow, `${struct}: curve vs elbow paths must differ`);
    assert.notEqual(pElbow, pStraight, `${struct}: elbow vs straight paths must differ`);
    assert.notEqual(pCurve, pStraight, `${struct}: curve vs straight paths must differ`);
  }
});

await test('canvasTools: computeContinuousDragDelta launches smoothly without deadzone jump, preserves fast flicks, and scales sub-pixel with zoom', async () => {
  // 1. Inside 5px deadzone -> inactive (0, 0)
  const inside = computeContinuousDragDelta({
    startX: 100,
    startY: 100,
    clientX: 104,
    clientY: 101,
    zoom: 1,
    deadzonePx: 5,
    anchor: null,
  });
  assert.equal(inside.active, false);
  assert.equal(inside.anchor, null);
  assert.equal(inside.dx, 0);
  assert.equal(inside.dy, 0);

  // 2. Slow drag crossing 5px deadzone at +6px -> launches smoothly by 1px (zero 6px teleport!)
  const launch = computeContinuousDragDelta({
    startX: 100,
    startY: 100,
    clientX: 106,
    clientY: 100,
    zoom: 1,
    deadzonePx: 5,
    anchor: null,
  });
  assert.equal(launch.active, true);
  assert.ok(Math.abs(launch.dx - 1) < 1e-6, `Expected smooth 1px launch, got ${launch.dx}`);
  assert.equal(launch.dy, 0);

  // 3. Reversing across start with locked anchor stays continuous without stall
  const reversed = computeContinuousDragDelta({
    startX: 100,
    startY: 100,
    clientX: 95,
    clientY: 100,
    zoom: 1,
    deadzonePx: 5,
    anchor: launch.anchor,
  });
  assert.equal(reversed.active, true);
  assert.ok(Math.abs(reversed.dx - -10) < 1e-6);

  // 4. Single-frame fast flick (40px) preserves 35px (does not swallow motion)
  const flick = computeContinuousDragDelta({
    startX: 100,
    startY: 100,
    clientX: 140,
    clientY: 100,
    zoom: 1,
    deadzonePx: 5,
    anchor: null,
  });
  assert.equal(flick.active, true);
  assert.ok(Math.abs(flick.dx - 35) < 1e-6);

  // 5. High zoom (1.8x) keeps exact sub-pixel float precision (no integer stepping)
  const zoomed = computeContinuousDragDelta({
    startX: 100,
    startY: 100,
    clientX: 107,
    clientY: 100,
    zoom: 1.8,
    deadzonePx: 5,
    anchor: null,
  });
  assert.ok(Math.abs(zoomed.dx - 2 / 1.8) < 1e-6, `Expected sub-pixel float ${2 / 1.8}, got ${zoomed.dx}`);
  assert.notEqual(zoomed.dx, Math.round(zoomed.dx), 'Live drag delta must preserve sub-pixel precision');

  // 6. Negative/defensive: invalid zoom (0 / NaN) and deadzone=0 remain finite and safe
  const safeBadZoom = computeContinuousDragDelta({
    startX: 10,
    startY: 20,
    clientX: 30,
    clientY: 20,
    zoom: 0,
    deadzonePx: 0,
    anchor: null,
  });
  assert.equal(safeBadZoom.active, true);
  assert.equal(safeBadZoom.dx, 20);
  assert.equal(safeBadZoom.dy, 0);
});

await test('styleEngine: resolveStrokeDashArray & resolveArrowMarkerGeometry cover all 5 line patterns and 6 arrow shapes with defensive guards', async () => {
  assert.equal(resolveStrokeDashArray('solid', 2), undefined);
  assert.equal(resolveStrokeDashArray(undefined, 2), undefined);
  const dashed = resolveStrokeDashArray('dashed', 2);
  const dotted = resolveStrokeDashArray('dotted', 2);
  const dashDot = resolveStrokeDashArray('dash-dot', 3);
  const dashDotDot = resolveStrokeDashArray('dash-dot-dot', 3);
  assert.ok(dashed && dashed.split(' ').length === 2, `dashed must have 2 tokens: ${dashed}`);
  assert.ok(dotted && dotted.split(' ').length === 2, `dotted must have 2 tokens: ${dotted}`);
  assert.ok(dashDot && dashDot.split(' ').length === 4, `dash-dot must have 4 tokens: ${dashDot}`);
  assert.ok(dashDotDot && dashDotDot.split(' ').length === 6, `dash-dot-dot must have 6 tokens: ${dashDotDot}`);
  assert.notEqual(dashed, dotted);
  assert.notEqual(dashDot, dashDotDot);
  // Defensive: NaN / 0 strokeWidth never yields NaN tokens
  const safeNaN = resolveStrokeDashArray('dash-dot', Number.NaN);
  assert.ok(safeNaN && !safeNaN.includes('NaN'));

  assert.equal(resolveArrowMarkerGeometry('none'), null);
  assert.equal(resolveArrowMarkerGeometry(undefined), null);
  for (const shape of ['arrow', 'dot', 'diamond', 'square', 'spearhead']) {
    const geom = resolveArrowMarkerGeometry(shape);
    assert.ok(geom && geom.shape === shape, `Expected geometry for ${shape}`);
    assert.ok(geom.markerWidth > 0 && geom.markerHeight > 0);
  }
});

await test('styleEngine: composeFontStack separates Latin+CJK cleanly and clampTopicFixedWidth enforces the width policy bounds', async () => {
  assert.equal(composeFontStack('system', undefined), 'inherit');
  assert.equal(composeFontStack('sans', 'sans'), composeFontStack('sans', undefined));
  const systemCjk = composeFontStack('system', 'serif');
  assert.ok(systemCjk.includes('Inter') && systemCjk.includes('SimSun'), `system+CJK must preserve Latin prefix + CJK stack, got ${systemCjk}`);
  const paired = composeFontStack('mono', 'serif');
  assert.ok(paired.includes('JetBrains Mono') && paired.includes('SimSun'), `Expected Latin+CJK stack, got ${paired}`);
  assert.equal(clampTopicFixedWidth(undefined), undefined);
  assert.equal(clampTopicFixedWidth(0), undefined);
  assert.equal(clampTopicFixedWidth(-40), undefined);
  assert.equal(clampTopicFixedWidth(30), DEFAULT_NODE_WIDTH_POLICY.minFixedWidth);
  assert.equal(clampTopicFixedWidth(999), DEFAULT_NODE_WIDTH_POLICY.maxFixedWidth);
  assert.equal(clampTopicFixedWidth(185.6), 186);
});

await test('styleEngine: orthogonal resolveEffectiveThemeProfile composes Surface × Skeleton × ColorTheme × Custom overrides', async () => {
  assert.equal(MINDMAP_SKELETON_PRESETS.length, 10);
  assert.equal(RAINBOW_PALETTE_PRESETS.length, 12);
  const lightThemes = MINDMAP_COLOR_THEMES.filter((t) => t.surfaceMode === 'light');
  assert.equal(lightThemes.length, 10, 'Must ship 10 eye-friendly light/paper themes');

  const ivoryUnderline = resolveEffectiveThemeProfile({
    skeletonId: 'logic-underline',
    themeId: 'paper-ivory',
  });
  assert.equal(ivoryUnderline.surfaceMode, 'light');
  assert.equal(ivoryUnderline.roles.sub.shape, 'underline');
  assert.equal(ivoryUnderline.roles.main.color, '#1E293B');

  const customOverride = {
    id: 'custom-test-1',
    label: '测试自定义',
    surfaceMode: 'light',
    skeletonId: 'editorial-pill',
    rainbowBranch: false,
    branchColor: '#0D9488',
    canvasBg: 'plain',
    canvasBgColor: '#FAF7F0',
    swatches: ['#FAF7F0', '#0D9488', '#1E293B', '#0F766E'],
    roleOverrides: {
      central: { borderWidth: 4, lineStyle: 'dash-dot', borderColor: '#0D9488' },
    },
  };
  const customProfile = resolveEffectiveThemeProfile({
    themeId: customOverride.id,
    customThemes: [customOverride],
  });
  assert.equal(customProfile.roles.central.borderWidth, 4);
  assert.equal(customProfile.roles.central.lineStyle, 'dash-dot');
  assert.equal(customProfile.roles.main.shape, 'pill');

  // Local 0px borderWidth override must beat theme/skeleton default cleanly, and out-of-range widths clamp to [0, MAX_STROKE_WIDTH]
  const resolvedZeroBorder = resolveEffectiveNodeStyle(
    { id: 'n0', title: '无边框节点', style: { borderWidth: 0, textTransform: 'uppercase' } },
    { depth: 1, themeProfile: customProfile }
  );
  assert.equal(resolvedZeroBorder.borderWidth, 0);
  assert.equal(resolvedZeroBorder.textTransform, 'uppercase');
  assert.equal(
    resolveEffectiveNodeStyle({ id: 'n-neg', title: 'X', style: { borderWidth: -5 } }, { depth: 1 }).borderWidth,
    0
  );
  assert.equal(
    resolveEffectiveNodeStyle({ id: 'n-big', title: 'X', style: { borderWidth: 99 } }, { depth: 1 }).borderWidth,
    MAX_STROKE_WIDTH
  );

  // Zero-Source-Diff heterogeneous schema swap: custom skeleton/theme catalogs with zero built-in IDs
  const swappedProfile = resolveEffectiveThemeProfile({
    skeletonId: 'corp-skel',
    themeId: 'corp-paper',
    skeletonCatalog: [
      {
        id: 'corp-skel',
        label: 'Corp',
        description: 'Custom',
        branchStyle: 'elbow',
        globalBranchLineWidth: 3,
        taperedBranch: true,
        roles: { sub: { shape: 'underline' } },
      },
    ],
    themeCatalog: [
      {
        id: 'corp-paper',
        label: 'Corp Paper',
        surfaceMode: 'light',
        rainbowBranch: false,
        branchColor: '#0F766E',
        canvasBg: 'plain',
        swatches: ['#F8F5EE', '#0F766E'],
      },
    ],
  });
  assert.equal(swappedProfile.skeletonId, 'corp-skel');
  assert.equal(swappedProfile.themeId, 'corp-paper');
  assert.equal(swappedProfile.defaults.branchStyle, 'elbow');
  assert.equal(swappedProfile.defaults.taperedBranch, true);
  assert.equal(swappedProfile.roles.sub.shape, 'underline');
});

await test('layout: fixedWidth wraps height, applyJustifyLevelAlignment aligns columns, rounded-elbow generates Q, and rainbow palettes + multiBranchColors cascade', async () => {
  const longNode = {
    id: 'fw-1',
    title: '这是一段很长的思维导图节点文本用于验证固定宽度自动折行高度增长',
    style: { fixedWidth: 140 },
  };
  const autoNode = { id: 'fw-auto', title: '短节点' };
  const tree = {
    id: 'r-adv',
    title: '中心',
    isRoot: true,
    children: [
      {
        id: 'm1',
        title: '长主分支名称测试对齐',
        style: {
          multiBranchColors: true,
          branchLinePattern: 'dash-dot',
          branchArrowEnd: 'diamond',
        },
        children: [longNode, autoNode],
      },
      {
        id: 'm2',
        title: '短',
        children: [{ id: 's2', title: '二级子主题' }],
      },
    ],
  };

  const res = calculateFullDocumentLayout({
    root: tree,
    layout: 'right',
    branchStyle: 'rounded-elbow',
    globalBranchLineWidth: 4,
    rainbowBranch: true,
    rainbowPaletteId: 'morandi',
    justifyAlignment: true,
  });

  const lLong = res.layouts.find((l) => l.node.id === 'fw-1');
  const lM1 = res.layouts.find((l) => l.node.id === 'm1');
  const lM2 = res.layouts.find((l) => l.node.id === 'm2');
  const lS2 = res.layouts.find((l) => l.node.id === 's2');
  assert.equal(lLong?.width, 140, 'fixedWidth must lock exact node width');
  assert.ok(lLong && lLong.height > 44, `fixedWidth long text must wrap vertically, got h=${lLong?.height}`);
  assert.equal(lM1?.x, lM2?.x, 'justifyAlignment must align same-depth column start X');
  assert.equal(lLong?.x, lS2?.x, 'justifyAlignment must align depth=2 column X across uneven depth=1 widths');

  const morandi = resolveRainbowPalette('morandi');
  const connM1 = res.connections.find((c) => c.to.node.id === 'm1');
  const connFw1 = res.connections.find((c) => c.to.node.id === 'fw-1');
  const connAuto = res.connections.find((c) => c.to.node.id === 'fw-auto');
  assert.equal(connM1?.color, morandi[0]);
  // conn.lineWidth stays undefined when no local override so globalBranchLineWidth + taperedBranch scales per depth
  assert.equal(connM1?.lineWidth, undefined);
  assert.equal(
    resolveBranchStrokeWidth({ localWidth: connM1?.lineWidth, globalWidth: 4, tapered: false, depth: 1 }),
    4
  );
  const taperD1 = resolveBranchStrokeWidth({ localWidth: connM1?.lineWidth, globalWidth: 4, tapered: true, depth: 1 });
  const taperD2 = resolveBranchStrokeWidth({ localWidth: connFw1?.lineWidth, globalWidth: 4, tapered: true, depth: 2 });
  const taperD3 = resolveBranchStrokeWidth({ localWidth: undefined, globalWidth: 4, tapered: true, depth: 3 });
  assert.ok(taperD1 > taperD2 && taperD2 > taperD3, `Tapered globalBranchLineWidth=4 must taper strictly across depths (${taperD1} > ${taperD2} > ${taperD3})`);
  assert.equal(connM1?.lineStyle, 'dash-dot');
  assert.equal(connM1?.arrowEnd, 'diamond');
  assert.notEqual(connFw1?.color, connAuto?.color, 'multiBranchColors must color direct children distinctly');
  assert.ok(buildBranchPath(0, 0, 100, 60, 'rounded-elbow', false).includes(' Q '));
  assert.equal(buildBranchPath(0, 0, 100, 60, 'elbow', false).includes(' Q '), false);

  // Regression: multiBranchColors MUST work across structureLayout structures (left, org-down, timeline-h, fishbone-l)
  for (const st of ['left', 'org-down', 'timeline-h', 'fishbone-l']) {
    const stRes = calculateFullDocumentLayout({
      root: tree,
      layout: st,
      rainbowBranch: false,
      rainbowPaletteId: 'ocean',
    });
    const c1 = stRes.connections.find((c) => c.to.node.id === 'fw-1');
    const c2 = stRes.connections.find((c) => c.to.node.id === 'fw-auto');
    assert.ok(c1?.color && c2?.color && c1.color !== c2.color, `${st}: multiBranchColors must color direct children distinctly (${c1?.color} vs ${c2?.color})`);
  }

  // Regression: Skeleton underline shape anchors branch path to bottom underline (y + height - 1) across right & left+justifyAlignment
  const underlineProfile = resolveEffectiveThemeProfile({ skeletonId: 'logic-underline', themeId: 'paper-ivory' });
  const underlineLay = calculateFullDocumentLayout({
    root: { id: 'ur', title: '根', isRoot: true, children: [{ id: 'um', title: '主分支' }] },
    layout: 'right',
    branchStyle: 'straight',
    themeProfile: underlineProfile,
  });
  const umLayout = underlineLay.layouts.find((l) => l.node.id === 'um');
  const umConn = underlineLay.connections[0];
  assert.ok(umLayout && umConn.path.endsWith(`${umLayout.y + umLayout.height - 1}`), `logic-underline skeleton must anchor edge to bottom underline (${umConn.path})`);

  const leftJustifyUnderline = calculateFullDocumentLayout({
    root: {
      id: 'ulr',
      title: '根',
      isRoot: true,
      children: [{ id: 'ulm', title: '左主分支', children: [{ id: 'uls', title: '左子主题' }] }],
    },
    layout: 'left',
    branchStyle: 'straight',
    justifyAlignment: true,
    themeProfile: underlineProfile,
  });
  const ulsLayout = leftJustifyUnderline.layouts.find((l) => l.node.id === 'uls');
  const ulsConn = leftJustifyUnderline.connections.find((c) => c.to.node.id === 'uls');
  assert.ok(
    ulsLayout && ulsConn?.path.endsWith(`${ulsLayout.y + ulsLayout.height - 1}`),
    `left + justifyAlignment + logic-underline must preserve bottom underline anchor (${ulsConn?.path})`
  );

  // Regression: fishbone bone edges must NOT pre-bake lineWidth=2 so globalBranchLineWidth/taperedBranch work
  const fbRes = calculateFullDocumentLayout({
    root: { id: 'fbr', title: '鱼头', isRoot: true, children: [{ id: 'fb1', title: '主骨' }] },
    layout: 'fishbone-l',
    globalBranchLineWidth: 4,
  });
  const fbBone = fbRes.connections.find((c) => c.to.node.id === 'fb1');
  assert.equal(fbBone?.lineWidth, undefined, 'fishbone bone must leave lineWidth undefined when no local override');
});

await test('styleEngine: applyNumberingToSiblings propagates sibling numbering cleanly and no-ops on root/single child', async () => {
  const snap = {
    root: {
      id: 'nr',
      title: '根',
      isRoot: true,
      children: [
        { id: 'na', title: 'A', numbering: { pattern: 'roman', tiered: true } },
        { id: 'nb', title: 'B' },
        { id: 'nc', title: 'C' },
      ],
    },
    floatingTopics: [],
    relationships: [],
    zones: [],
  };
  const synced = applyNumberingToSiblings(snap, 'na');
  assert.equal(synced.root.children[1].numbering?.pattern, 'roman');
  assert.equal(synced.root.children[2].numbering?.tiered, true);
  // Original snapshot remains unmutated
  assert.equal(snap.root.children[1].numbering, undefined);
  // Root no-op safety
  const rootNoop = applyNumberingToSiblings(snap, 'nr');
  assert.equal(rootNoop, snap);
});

await test('xmindCodec: preserves 5 line patterns, 6 arrow shapes, rounded-elbow, borderWidth=0, fixedWidth, textTransform, and light-theme SVG fidelity', async () => {
  const doc = {
    id: 'doc-xmind-v2',
    partitionId: 'p1',
    title: '全量样式互通',
    createdAt: 1,
    updatedAt: 1,
    layout: 'right',
    branchStyle: 'rounded-elbow',
    globalBranchLineWidth: 4,
    rainbowBranch: true,
    rainbowPaletteId: 'ocean',
    themeId: 'paper-ivory',
    skeletonId: 'logic-underline',
    justifyAlignment: true,
    canvasBg: 'dots',
    canvasBgColor: '#FAF7F0',
    branchColor: '#2563EB',
    root: {
      id: 'r2',
      title: 'Root Title',
      isRoot: true,
      children: [
        {
          id: 'c2',
          title: 'hello world',
          image: {
            dataUrl: TINY_PNG_DATA_URL,
            width: 120,
            height: 80,
            rotation: 90,
            borderStyle: 'dash-dot',
            borderWidth: 3,
            borderColor: '#10B981',
            shadow: true,
            opacity: 0.75,
          },
          style: {
            borderWidth: 0,
            lineStyle: 'dash-dot-dot',
            fixedWidth: 160,
            textTransform: 'uppercase',
            branchLinePattern: 'dash-dot',
            branchArrowEnd: 'spearhead',
          },
        },
      ],
    },
    relationships: [
      {
        id: 'rel-ang',
        sourceId: 'r2',
        targetId: 'c2',
        style: 'angled',
        lineStyle: 'dash-dot',
        lineWidth: 3,
        arrowStart: 'dot',
        arrowEnd: 'diamond',
      },
    ],
  };

  const bytes = await exportDocumentToXmindBytes(doc);
  const imported = await importXmindBytesToDocument(bytes, 'roundtrip.xmind');
  assert.equal(imported.ok, true);
  const sh = imported.value.sheets[0];
  assert.equal(sh.branchStyle, 'rounded-elbow');
  assert.equal(sh.globalBranchLineWidth, 4);
  assert.equal(sh.rainbowPaletteId, 'ocean');
  assert.equal(sh.themeId, 'paper-ivory');
  assert.equal(sh.skeletonId, 'logic-underline');
  assert.equal(sh.justifyAlignment, true);
  const child = sh.root.children[0];
  assert.equal(child.style?.borderWidth, 0);
  assert.equal(child.style?.lineStyle, 'dash-dot-dot');
  assert.equal(child.style?.fixedWidth, 160);
  assert.equal(child.style?.textTransform, 'uppercase');
  assert.equal(child.style?.branchArrowEnd, 'spearhead');
  assert.equal(child.image?.borderStyle, 'dash-dot');
  assert.equal(child.image?.borderWidth, 3);
  assert.equal(child.image?.borderColor, '#10B981');
  assert.equal(child.image?.shadow, true);
  assert.equal(child.image?.opacity, 0.75);
  assert.equal(sh.relationships[0].style, 'angled');
  assert.equal(sh.relationships[0].arrowStart, 'dot');
  assert.equal(sh.relationships[0].arrowEnd, 'diamond');

  const { svg } = buildHighFidelitySvg({ sheet: sh });
  assert.ok(svg.includes('#FAF7F0'), 'SVG export must use light paper canvas background');
  assert.ok(svg.includes('HELLO WORLD'), 'SVG export must apply textTransform uppercase');
  assert.ok(svg.includes('marker-end='), 'SVG export must emit arrow markers');
  assert.ok(svg.includes('opacity="0.75"') && svg.includes('stroke="#10B981"'), 'SVG export must render image border & opacity');
});

// === Multi-Selection Inspector Parity & Batch Engine L2 Tests (Positive + >=30% Negative) ===

await test('multiSelectEngine: summarizes homogeneous & heterogeneous selections with role-safe branch/image partitioning', async () => {
  const doc = makeRichDocument();
  const sheet = getActiveSheet(doc);
  const root = sheet.root;
  const b1 = root.children[0];
  const b2 = root.children[1];
  const c1 = b1.children[0];
  const flt = sheet.floatingTopics[0].node;
  const sumTopic = b1.summaries[0].topic;
  const roleMap = new Map([
    [root.id, 'central'],
    [b1.id, 'main'],
    [b2.id, 'main'],
    [c1.id, 'sub'],
    [flt.id, 'floating'],
    [sumTopic.id, 'summary'],
  ]);
  const resolveRole = (n) => roleMap.get(n.id) ?? 'sub';
  const resolveCtx = (_n, role) => ({
    depth: role === 'central' ? 0 : role === 'main' ? 1 : 2,
    isRoot: role === 'central',
    isFloatingRoot: role === 'floating',
    isSummaryTopic: role === 'summary',
    branchColor: '#4F87FF',
  });

  // Scenario A: Homogeneous sibling main branches (b1, b2)
  b1.style = { shape: 'rounded', fillPattern: 'diagonal', handDrawn: true, fixedWidth: 160, branchLineStyle: 'elbow', branchLineWidth: 3 };
  b2.style = { shape: 'rounded', fillPattern: 'diagonal', handDrawn: true, fixedWidth: 160, branchLineStyle: 'elbow', branchLineWidth: 3 };
  const homo = resolveMultiSelectionInspectorSummary([b1, b2], resolveRole, resolveCtx);
  assert.ok(homo);
  assert.equal(homo.base.shape.mixed, false);
  assert.equal(homo.fillPattern.mixed, false);
  assert.equal(homo.fillPattern.value, 'diagonal');
  assert.equal(homo.handDrawn.mixed, false);
  assert.equal(homo.handDrawn.value, true);
  assert.equal(homo.fixedWidth.mixed, false);
  assert.equal(homo.fixedWidth.value, 160);
  assert.deepEqual(homo.branchEligibleIds, [b1.id, b2.id]);
  assert.equal(homo.branch.lineStyle.mixed, false);
  assert.equal(homo.branch.lineStyle.value, 'elbow');
  assert.equal(homo.branch.lineWidth.mixed, false);
  assert.equal(homo.branch.lineWidth.value, '3');
  assert.equal(homo.branch.structure.mixed, true); // b1 inherit vs b2 timeline-h
  assert.deepEqual(homo.imageNodeIds, [b1.id]);

  // Scenario B: Heterogeneous mix (central + main + sub + floating + summary)
  c1.style = { shape: 'underline' };
  const hetero = resolveMultiSelectionInspectorSummary(
    [root, b1, c1, flt, sumTopic],
    resolveRole,
    resolveCtx
  );
  assert.ok(hetero);
  assert.equal(hetero.count, 5);
  assert.deepEqual(hetero.branchEligibleIds, [b1.id, c1.id]);
  assert.equal(hetero.roleCounts.central, 1);
  assert.equal(hetero.roleCounts.main, 1);
  assert.equal(hetero.roleCounts.sub, 1);
  assert.equal(hetero.roleCounts.floating, 1);
  assert.equal(hetero.roleCounts.summary, 1);
  assert.equal(hetero.base.shape.mixed, true);
  assert.equal(hetero.fillPattern.mixed, true);
  assert.equal(hetero.handDrawn.mixed, true);
  assert.equal(hetero.fixedWidth.mixed, true);
  assert.equal(hetero.branch.lineStyle.mixed, true);
  assert.deepEqual(hetero.imageNodeIds, [b1.id]);
  assert.equal(hetero.numbering.anyActive, true);
  assert.equal(hetero.numbering.pattern.mixed, true);
});

await test('multiSelectEngine: batch structure, numbering, and image mutators preserve structural role safety', async () => {
  const doc = makeRichDocument();
  const s = getActiveSheet(doc);
  const snap0 = {
    root: s.root,
    relationships: s.relationships,
    floatingTopics: s.floatingTopics,
    zones: s.zones,
  };
  const allIds = [s.root.id, 'b-1', 'b-2', 'flt-1', 'sum-t-1'];

  // Batch structure: must update b-1 & b-2 AND summary child (IMP-04), never central root / floating root / summary root
  s.root.children[0].summaries[0].topic.children = [{ id: 'sum-c-1', title: '概要子节点' }];
  const snapStruct = applyBatchNodeStructure(snap0, [...allIds, 'sum-c-1'], 'org-down');
  assert.equal(snapStruct.root.structure, undefined);
  assert.equal(snapStruct.root.children[0].structure, 'org-down');
  assert.equal(snapStruct.root.children[1].structure, 'org-down');
  assert.equal(snapStruct.floatingTopics[0].node.structure, undefined);
  assert.equal(snapStruct.root.children[0].summaries[0].topic.structure, undefined);
  assert.equal(snapStruct.root.children[0].summaries[0].topic.children[0].structure, 'org-down');

  // Batch numbering: set pattern on both branches, idempotent repeat returns identical ref (IMP-01B), toggle startsHere preserving pattern, then clear
  let snapNum = applyBatchNodeNumbering(snap0, ['b-1', 'b-2'], { pattern: 'roman', tiered: true });
  assert.equal(snapNum.root.children[0].numbering?.pattern, 'roman');
  assert.equal(snapNum.root.children[1].numbering?.pattern, 'roman');
  assert.equal(applyBatchNodeNumbering(snapNum, ['b-1', 'b-2'], { pattern: 'roman', tiered: true }), snapNum);
  snapNum = applyBatchNodeNumbering(snapNum, ['b-1', 'b-2'], { startsHere: true });
  assert.equal(snapNum.root.children[0].numbering?.startsHere, true);
  assert.equal(snapNum.root.children[1].numbering?.pattern, 'roman');
  snapNum = applyBatchNodeNumbering(snapNum, ['b-1', 'b-2'], undefined);
  assert.equal(snapNum.root.children[0].numbering, undefined);
  assert.equal(snapNum.root.children[1].numbering, undefined);

  // Batch image patch: updates b-1 (has image), clamps extremes, preserves existing 5px border on b-2 while defaulting 0px on b-1 (IMP-02), idempotent repeat returns identical ref (IMP-01B), rotates 90°
  const snapWithTwoImgs = {
    ...snap0,
    root: {
      ...snap0.root,
      children: [
        snap0.root.children[0],
        {
          ...snap0.root.children[1],
          image: { dataUrl: TINY_PNG_DATA_URL, width: 100, height: 80, borderWidth: 5, borderStyle: 'solid' },
        },
      ],
    },
  };
  let snapImg = applyBatchNodeImagePatch(snapWithTwoImgs, ['b-1', 'b-2'], {
    width: 999,
    height: 10,
    borderStyle: 'dashed',
    borderColor: '#10B981',
    shadow: true,
    opacity: 0.5,
  });
  assert.equal(snapImg.root.children[0].image?.width, 360);
  assert.equal(snapImg.root.children[0].image?.height, 36);
  assert.equal(snapImg.root.children[0].image?.borderWidth, 2);
  assert.equal(snapImg.root.children[1].image?.borderWidth, 5);
  assert.equal(snapImg.root.children[0].image?.shadow, true);
  assert.equal(snapImg.root.children[0].image?.opacity, 0.5);
  assert.equal(
    applyBatchNodeImagePatch(snapImg, ['b-1', 'b-2'], { borderStyle: 'dashed', borderColor: '#10B981' }),
    snapImg
  );
  // Original snap0 has no image on b-2 -> never fabricates image
  const snapSingleImg = applyBatchNodeImagePatch(snap0, ['b-1', 'b-2'], { borderStyle: 'dashed' });
  assert.equal(snapSingleImg.root.children[1].image, undefined);

  snapImg = applyBatchNodeImagePatch(snapImg, ['b-1', 'b-2'], 'rotate-90');
  assert.equal(snapImg.root.children[0].image?.rotation, 180);

  snapImg = applyBatchNodeImagePatch(snapImg, ['b-1', 'b-2'], undefined);
  assert.equal(snapImg.root.children[0].image, undefined);
  assert.equal(snapImg.root.children[1].image, undefined);
});

await test('multiSelectEngine: tri-state marker, label, todo, and collapse batch toggles converge deterministically', async () => {
  const doc = makeRichDocument();
  const s = getActiveSheet(doc);
  const snap0 = {
    root: s.root,
    relationships: s.relationships,
    floatingTopics: s.floatingTopics,
    zones: s.zones,
  };

  // Markers: b-1 has 'p0', b-2 does not -> partial -> click 1 adds to b-2 (all) -> click 2 removes from both (none)
  assert.equal(summarizeTriState([s.root.children[0], s.root.children[1]], (n) => Boolean(n.markers?.includes('p0'))), 'partial');
  const mMap0 = summarizeBatchMarkers([s.root.children[0], s.root.children[1]]);
  assert.equal(mMap0.get('p0'), 'partial');
  assert.equal(mMap0.get('star'), 'partial');

  const snapM1 = applyBatchToggleMarker(snap0, ['b-1', 'b-2'], 'p0');
  assert.equal(summarizeBatchMarkers([snapM1.root.children[0], snapM1.root.children[1]]).get('p0'), 'all');
  const snapM2 = applyBatchToggleMarker(snapM1, ['b-1', 'b-2'], 'p0');
  assert.equal(summarizeBatchMarkers([snapM2.root.children[0], snapM2.root.children[1]]).has('p0'), false);

  // Labels: partial toggle -> all -> none; union add sanitizes #; clear wipes atomically
  const lbl0 = summarizeBatchLabels([s.root.children[0], s.root.children[1]]);
  assert.equal(lbl0.find((e) => e.label === '架构')?.state, 'partial');
  let snapL = applyBatchMutateLabels(snap0, ['b-1', 'b-2'], { kind: 'toggle', label: '架构' });
  assert.ok(snapL.root.children[1].labels?.includes('架构'));
  snapL = applyBatchMutateLabels(snapL, ['b-1', 'b-2'], { kind: 'add', labels: ['#重要', '重要', '  '] });
  assert.deepEqual(snapL.root.children[1].labels, ['架构', '重要']);
  snapL = applyBatchMutateLabels(snapL, ['b-1', 'b-2'], { kind: 'clear' });
  assert.equal(snapL.root.children[0].labels, undefined);
  assert.equal(snapL.root.children[1].labels, undefined);

  // Todo tri-state: c-1 has checked:true, c-2 has none -> toggle 1 attaches unchecked to c-2 while preserving c-1 checked:true -> toggle 2 clears both
  let snapT = applyBatchToggleTodo(snap0, ['c-1', 'c-2']);
  assert.equal(snapT.root.children[0].children[0].todo?.checked, true);
  assert.equal(snapT.root.children[0].children[1].todo?.checked, false);
  snapT = applyBatchToggleTodo(snapT, ['c-1', 'c-2']);
  assert.equal(snapT.root.children[0].children[0].todo, undefined);
  assert.equal(snapT.root.children[0].children[1].todo, undefined);

  // Collapse tri-state: skips main root & leaf-only b-2; collapses b-1 then expands b-1
  const snapC1 = applyBatchToggleCollapse(snap0, [s.root.id, 'b-1', 'b-2']);
  assert.equal(snapC1.root.collapsed, undefined);
  assert.equal(snapC1.root.children[0].collapsed, true);
  assert.equal(snapC1.root.children[1].collapsed, undefined);
  const snapC2 = applyBatchToggleCollapse(snapC1, [s.root.id, 'b-1', 'b-2']);
  assert.equal(snapC2.root.children[0].collapsed, false);
});

await test('multiSelectEngine: computeLinearMultiSelection supports plain, Ctrl toggle, Shift range, and Ctrl+Shift additive range', async () => {
  const ordered = ['r', 'a', 'a1', 'b', 'c', 'flt'];

  // Plain click sets single selection + anchor
  const s1 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: ['r'],
    anchorId: 'r',
    clickedId: 'a',
    ctrlOrMeta: false,
    shift: false,
  });
  assert.deepEqual(s1, { nextSelectedIds: ['a'], nextAnchorId: 'a' });

  // Ctrl click adds 'b'
  const s2 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: s1.nextSelectedIds,
    anchorId: s1.nextAnchorId,
    clickedId: 'b',
    ctrlOrMeta: true,
    shift: false,
  });
  assert.deepEqual(s2, { nextSelectedIds: ['a', 'b'], nextAnchorId: 'b' });

  // Ctrl click removes 'a'
  const s3 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: s2.nextSelectedIds,
    anchorId: s2.nextAnchorId,
    clickedId: 'a',
    ctrlOrMeta: true,
    shift: false,
  });
  assert.deepEqual(s3, { nextSelectedIds: ['b'], nextAnchorId: 'a' });

  // Shift click from anchor 'a' to 'c' selects contiguous ['a', 'a1', 'b', 'c'] and preserves anchor 'a'
  const s4 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: ['a'],
    anchorId: 'a',
    clickedId: 'c',
    ctrlOrMeta: false,
    shift: true,
  });
  assert.deepEqual(s4, { nextSelectedIds: ['a', 'a1', 'b', 'c'], nextAnchorId: 'a' });

  // Reverse Shift click to 'r' keeps anchor 'a' and selects ['r', 'a']
  const s5 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: s4.nextSelectedIds,
    anchorId: s4.nextAnchorId,
    clickedId: 'r',
    ctrlOrMeta: false,
    shift: true,
  });
  assert.deepEqual(s5, { nextSelectedIds: ['r', 'a'], nextAnchorId: 'a' });

  // Ctrl+Shift unions ['r', 'a'] with ['a', 'a1', 'b'] -> preserves existing selection
  const s6 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: ['flt'],
    anchorId: 'a',
    clickedId: 'b',
    ctrlOrMeta: true,
    shift: true,
  });
  assert.deepEqual(s6, { nextSelectedIds: ['flt', 'a', 'a1', 'b'], nextAnchorId: 'a' });
});

await test('multiSelectEngine negative: invalid/empty targets and ineligible role ops return identical snapshot ref (zero phantom undo)', async () => {
  const doc = makeRichDocument();
  const s = getActiveSheet(doc);
  const snap0 = {
    root: s.root,
    relationships: s.relationships,
    floatingTopics: s.floatingTopics,
    zones: s.zones,
  };

  assert.equal(resolveMultiSelectionInspectorSummary([], () => 'sub', () => ({ depth: 1 })), null);
  assert.equal(summarizeTriState([], () => true), 'none');
  assert.equal(applyBatchNodeStructure(snap0, [], 'org-down'), snap0);
  assert.equal(applyBatchNodeStructure(snap0, [s.root.id, 'flt-1', 'sum-t-1'], 'org-down'), snap0);
  assert.equal(applyBatchNodeNumbering(snap0, ['b-1', 'b-2'], { tiered: false }), snap0);
  assert.equal(applyBatchNodeImagePatch(snap0, ['b-2', 'c-1'], { width: 120 }), snap0);
  assert.equal(applyBatchToggleMarker(snap0, ['missing-id'], 'p0'), snap0);
  assert.equal(applyBatchToggleMarker(snap0, ['b-1'], ''), snap0);
  assert.equal(applyBatchMutateLabels(snap0, ['b-1'], { kind: 'add', labels: ['###', '  '] }), snap0);
  assert.equal(applyBatchMutateLabels(snap0, ['b-2'], { kind: 'clear' }), snap0);
  assert.equal(applyBatchToggleCollapse(snap0, [s.root.id, 'b-2', 'c-1']), snap0);
});

await test('multiSelectEngine negative: linear selection guards unknown clickedId, stale anchor, and last-item Ctrl unselect', async () => {
  const ordered = ['r', 'a', 'b'];

  // Unknown clickedId -> unchanged
  const r1 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: ['a'],
    anchorId: 'a',
    clickedId: 'ghost',
    ctrlOrMeta: true,
    shift: false,
  });
  assert.deepEqual(r1, { nextSelectedIds: ['a'], nextAnchorId: 'a' });

  // Ctrl-clicking the ONLY selected item must NOT empty selection
  const r2 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: ['a'],
    anchorId: 'a',
    clickedId: 'a',
    ctrlOrMeta: true,
    shift: false,
  });
  assert.deepEqual(r2.nextSelectedIds, ['a']);

  // Stale anchor not in orderedIds falls back cleanly to last valid selectedId
  const r3 = computeLinearMultiSelection({
    orderedIds: ordered,
    selectedIds: ['a'],
    anchorId: 'deleted-node',
    clickedId: 'b',
    ctrlOrMeta: false,
    shift: true,
  });
  assert.deepEqual(r3, { nextSelectedIds: ['a', 'b'], nextAnchorId: 'a' });
});

// === Visual Galleries & Expanded Catalogs L2 Tests (Positive + >=30% Negative) ===

await test('L1 expanded catalogs: 20 themes (10D+10L), 10 skeletons, 12 rainbow, 32 shapes, 12 quick styles, 63 swatches, 18 font sizes, 9 fonts', async () => {
  assert.equal(MINDMAP_COLOR_THEMES.length, 20);
  const darkThemes = MINDMAP_COLOR_THEMES.filter((t) => (t.surfaceMode ?? 'dark') === 'dark');
  const lightThemes = MINDMAP_COLOR_THEMES.filter((t) => t.surfaceMode === 'light');
  assert.equal(darkThemes.length, 10, 'Expected 10 dark themes');
  assert.equal(lightThemes.length, 10, 'Expected 10 light themes');
  assert.equal(new Set(MINDMAP_COLOR_THEMES.map((t) => t.id)).size, 20, 'Theme IDs must be unique');
  for (const theme of MINDMAP_COLOR_THEMES) {
    assert.ok(theme.label.trim().length > 0 && theme.swatches.length >= 3);
    const prof = resolveEffectiveThemeProfile({ themePreset: theme });
    assert.equal(prof.surfaceMode, theme.surfaceMode ?? 'dark');
  }

  assert.equal(MINDMAP_SKELETON_PRESETS.length, 10);
  assert.equal(new Set(MINDMAP_SKELETON_PRESETS.map((s) => s.id)).size, 10);
  assert.equal(RAINBOW_PALETTE_PRESETS.length, 12);
  assert.equal(new Set(RAINBOW_PALETTE_PRESETS.map((p) => p.id)).size, 12);
  for (const pal of RAINBOW_PALETTE_PRESETS) {
    assert.ok(pal.colors.length >= 6, `Rainbow palette ${pal.id} must have >= 6 colors`);
  }

  assert.equal(EXPANDED_NODE_SHAPES.length, 32);
  assert.equal(new Set(EXPANDED_NODE_SHAPES.map((s) => s.v)).size, 32);
  assert.equal(QUICK_STYLE_PRESETS.length, 12);
  assert.equal(new Set(QUICK_STYLE_PRESETS.map((q) => q.id)).size, 12);

  assert.equal(XMIND_COLOR_WALL_SWATCHES.length, 63);
  assert.equal(new Set(XMIND_COLOR_WALL_SWATCHES).size, 63, 'All 63 color wall swatches must be unique');
  for (const hex of XMIND_COLOR_WALL_SWATCHES) {
    assert.match(hex, /^#[0-9A-F]{6}$/, `Invalid color swatch ${hex}`);
  }

  assert.equal(XMIND_FONT_SIZE_PRESETS.length, 18);
  assert.equal(XMIND_FONT_SIZE_PRESETS[0], 9);
  assert.equal(XMIND_FONT_SIZE_PRESETS[XMIND_FONT_SIZE_PRESETS.length - 1], 56);
  for (let i = 1; i < XMIND_FONT_SIZE_PRESETS.length; i++) {
    assert.ok(XMIND_FONT_SIZE_PRESETS[i] > XMIND_FONT_SIZE_PRESETS[i - 1], 'Font sizes must be strictly ascending');
  }

  assert.equal(MAX_STROKE_WIDTH, 8);
  assert.deepEqual([...BORDER_WIDTH_VALUES], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([...LINE_WIDTH_VALUES], [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(LINE_PATTERN_SPECS.length, 6);
  assert.equal(LINE_PATTERN_SPECS.find((p) => p.id === 'double')?.isDouble, true);
  assert.equal(ARROW_SHAPE_SPECS.length, 10);
  assert.equal(BRANCH_STYLE_SPECS.length, 7);
  assert.equal(FILL_PATTERN_SPECS.length, 7);

  // Table-driven composeFontStack works cleanly for all 9 font families
  for (const font of FONT_FAMILY_OPTIONS) {
    const stack = composeFontStack(font.id, 'kaiti');
    assert.ok(stack.length > 0 && !stack.includes('undefined'), `Invalid stack for ${font.id}: ${stack}`);
  }
});

await test('layout parametric geometry: 7 branch paths & 8 boundary outlines (positive + degenerate negative guards)', async () => {
  const branchPaths = new Map();
  for (const spec of BRANCH_STYLE_SPECS) {
    const d = buildBranchPath(20, 40, 180, 120, spec.id, false);
    assert.ok(d.startsWith('M ') && !d.includes('NaN') && !d.includes('Infinity'), `Bad branch path for ${spec.id}: ${d}`);
    branchPaths.set(spec.id, d);
  }
  assert.equal(new Set(branchPaths.values()).size, 7, 'All 7 branch styles must generate distinct SVG path geometry');
  assert.ok(branchPaths.get('arc').includes(' Q '), 'arc branch must emit quadratic arc Q');
  assert.ok(
    branchPaths.get('organic-wave').includes(' C ') && branchPaths.get('organic-wave').includes(' S '),
    'organic-wave must emit C + S smooth wave segments'
  );

  // Negative/degenerate branch coordinates never produce NaN
  for (const spec of BRANCH_STYLE_SPECS) {
    for (const [sx, sy, tx, ty] of [
      [10, 50, 100, 50],
      [40, 40, 40, 40],
      [200, 150, 20, 30],
    ]) {
      const d = buildBranchPath(sx, sy, tx, ty, spec.id, true);
      assert.ok(d.startsWith('M ') && !d.includes('NaN') && !d.includes('Infinity'), `Degenerate ${spec.id} failed: ${d}`);
    }
  }

  // All 8 boundary outlines
  const boundaryShapes = ['rounded', 'rect', 'pill', 'cloud', 'chamfer', 'double', 'bracket', 'wave'];
  const outers = new Set();
  for (const shape of boundaryShapes) {
    const geom = buildBoundaryOutlinePath(shape, 180, 96);
    assert.ok(geom.outer.startsWith('M ') && !geom.outer.includes('NaN'), `Bad boundary path for ${shape}`);
    outers.add(geom.outer);
    if (shape === 'double') {
      assert.ok(Boolean(geom.inner) && geom.inner.startsWith('M '), 'double boundary must emit inset inner path');
    }
    if (shape === 'bracket') {
      assert.equal(geom.closed, false, 'bracket boundary must report closed=false');
    } else {
      assert.equal(geom.closed, true, `${shape} boundary must report closed=true`);
    }
  }
  assert.ok(outers.size >= 7, 'Distinct boundary shapes must generate distinct outer geometry');

  // Negative/degenerate boundary sizes clamp safely without NaN
  for (const shape of boundaryShapes) {
    for (const [w, h] of [
      [0, 0],
      [-50, -20],
      [Number.NaN, 40],
      [4, 4],
    ]) {
      const geom = buildBoundaryOutlinePath(shape, w, h);
      assert.ok(geom.outer.startsWith('M ') && !geom.outer.includes('NaN') && !geom.outer.includes('Infinity'), `Degenerate boundary ${shape}(${w},${h}) failed`);
    }
  }

  // IMP-04: Miniature cloud & wave scale amplitude proportionally without >200% overflow
  const miniCloud = buildCloudBoundaryPath(15, 7);
  const cloudNums = (miniCloud.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  assert.ok(Math.min(...cloudNums) >= -3 && Math.max(...cloudNums) <= 18, `Miniature cloud must scale amplitude cleanly, got bounds [${Math.min(...cloudNums)}, ${Math.max(...cloudNums)}]`);
  const miniWave = buildBoundaryOutlinePath('wave', 22, 11).outer;
  const waveNums = (miniWave.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  assert.ok(Math.min(...waveNums) >= -2.5 && Math.max(...waveNums) <= 24.5, `Miniature wave must scale amplitude cleanly, got bounds [${Math.min(...waveNums)}, ${Math.max(...waveNums)}]`);

  // IMP-03: All 6 SSOT callout outlines (positive + degenerate negative sizes)
  const calloutShapes = ['pill', 'rounded', 'rect', 'cloud', 'chamfer', 'flag'];
  const calloutPaths = new Set();
  for (const cShape of calloutShapes) {
    const p = buildCalloutOutlinePath(cShape, 96, 30);
    assert.ok(p.startsWith('M ') && !p.includes('NaN'), `Bad callout outline for ${cShape}`);
    calloutPaths.add(p);
    for (const [w, h] of [[0, 0], [-10, Number.NaN]]) {
      const dp = buildCalloutOutlinePath(cShape, w, h);
      assert.ok(dp.startsWith('M ') && !dp.includes('NaN') && !dp.includes('Infinity'), `Degenerate callout ${cShape}(${w},${h}) failed`);
    }
  }
  assert.equal(calloutPaths.size, 6, 'All 6 callout shapes must generate distinct outline geometry');
});

await test('styleEngine expanded arrows (10 hollow/solid), double stroke, and 8px width clamping with negative guards', async () => {
  assert.equal(resolveStrokeDashArray('double', 4), undefined, 'double line renders parallel strokes with undefined dasharray');

  const hollowSet = new Set(['open-arrow', 'open-dot', 'open-diamond']);
  for (const spec of ARROW_SHAPE_SPECS) {
    const geom = resolveArrowMarkerGeometry(spec.id);
    if (spec.id === 'none') {
      assert.equal(geom, null);
      continue;
    }
    assert.ok(geom && geom.shape === spec.id, `Missing arrow geometry for ${spec.id}`);
    assert.equal(Boolean(geom.hollow), hollowSet.has(spec.id), `Hollow flag mismatch for ${spec.id}`);
  }
  // Negative unknown arrow shape degrades gracefully to standard 'arrow' without throwing
  assert.equal(resolveArrowMarkerGeometry('invalid-arrow')?.shape, 'arrow');

  // Branch stroke width supports up to 8px and clamps out-of-range/NaN safely
  assert.equal(resolveBranchStrokeWidth({ localWidth: 8, depth: 1 }), 8);
  assert.equal(resolveBranchStrokeWidth({ globalWidth: 8, depth: 2 }), 8);
  assert.equal(resolveBranchStrokeWidth({ localWidth: 99, depth: 1 }), 8);
  assert.equal(resolveBranchStrokeWidth({ localWidth: -4, depth: 1 }), 2.4);
  assert.equal(resolveBranchStrokeWidth({ globalWidth: Number.NaN, depth: 1 }), 2.4);
});

await test('xmindCodec & High-Fidelity SVG: preserves expanded 24 shapes, 7 branches, 8px double borders, 10 hollow/bar arrows, and 8 boundaries', async () => {
  const doc = {
    id: 'doc-expanded-v3',
    partitionId: 'p1',
    title: '全量扩容互通',
    createdAt: 1,
    updatedAt: 1,
    layout: 'right',
    branchStyle: 'step-chamfer',
    globalBranchLineWidth: 7,
    rainbowBranch: true,
    rainbowPaletteId: 'nordic',
    themeId: 'morandi-sand',
    skeletonId: 'circuit-tech',
    canvasBg: 'dots',
    canvasBgColor: '#F6F1E9',
    branchColor: '#9A6B52',
    root: {
      id: 'exp-r',
      title: '中心节点',
      isRoot: true,
      boundaries: [
        {
          id: 'exp-b1',
          rangeType: 'children',
          rangeStart: 0,
          rangeEnd: 1,
          shape: 'double',
          lineStyle: 'double',
          lineWidth: 3,
          borderColor: '#9A6B52',
          background: 'rgba(154,107,82,0.10)',
          title: '双框范围',
        },
      ],
      children: [
        {
          id: 'exp-c1',
          title: '八边形双线节点',
          style: {
            shape: 'octagon',
            borderWidth: 8,
            lineStyle: 'double',
            fillPattern: 'dots',
            fontFamily: 'kaiti',
            branchLineStyle: 'organic-wave',
            branchLineWidth: 8,
            branchLinePattern: 'double',
            branchArrowEnd: 'open-diamond',
            quickStyleId: 'risk-alert',
          },
          callouts: [
            {
              id: 'exp-cal-1',
              title: '切角双线标注',
              shape: 'chamfer',
              lineStyle: 'double',
              lineWidth: 2,
              borderColor: '#9A6B52',
              background: 'rgba(154,107,82,0.14)',
            },
          ],
        },
        {
          id: 'exp-c2',
          title: '折角便签节点',
          style: {
            shape: 'folded-note',
            borderWidth: 2,
            fillPattern: 'cross-grid',
            branchLineStyle: 'arc',
            branchArrowEnd: 'bar',
          },
        },
        {
          id: 'exp-c3',
          title: '竖条双线卡片',
          style: {
            shape: 'accent-left',
            borderWidth: 2,
            lineStyle: 'double',
            borderColor: '#0D9488',
          },
        },
      ],
    },
    zones: [
      {
        id: 'exp-z1',
        title: '双线分区',
        x: -20,
        y: -20,
        width: 300,
        height: 200,
        color: '#9A6B52',
        lineStyle: 'double',
        lineWidth: 2,
      },
    ],
    relationships: [
      {
        id: 'exp-rel',
        sourceId: 'exp-c1',
        targetId: 'exp-c2',
        style: 'curve',
        lineStyle: 'double',
        lineWidth: 4,
        arrowStart: 'open-dot',
        arrowEnd: 'open-arrow',
        color: '#9A6B52',
      },
    ],
  };

  const bytes = await exportDocumentToXmindBytes(doc);
  const imported = await importXmindBytesToDocument(bytes, 'expanded-v3.xmind');
  assert.equal(imported.ok, true);
  const sh = imported.value.sheets[0];
  assert.equal(sh.branchStyle, 'step-chamfer');
  assert.equal(sh.globalBranchLineWidth, 7);
  assert.equal(sh.themeId, 'morandi-sand');
  assert.equal(sh.skeletonId, 'circuit-tech');
  assert.equal(sh.root.boundaries?.[0]?.shape, 'double');
  assert.equal(sh.root.boundaries?.[0]?.lineStyle, 'double');
  assert.equal(sh.root.children[0].style?.shape, 'octagon');
  assert.equal(sh.root.children[0].style?.borderWidth, 8);
  assert.equal(sh.root.children[0].style?.lineStyle, 'double');
  assert.equal(sh.root.children[0].style?.fillPattern, 'dots');
  assert.equal(sh.root.children[0].style?.fontFamily, 'kaiti');
  assert.equal(sh.root.children[0].style?.branchLineStyle, 'organic-wave');
  assert.equal(sh.root.children[0].style?.branchLineWidth, 8);
  assert.equal(sh.root.children[0].style?.branchArrowEnd, 'open-diamond');
  assert.equal(sh.root.children[1].style?.shape, 'folded-note');
  assert.equal(sh.root.children[1].style?.branchArrowEnd, 'bar');
  assert.equal(sh.relationships[0].arrowStart, 'open-dot');
  assert.equal(sh.relationships[0].arrowEnd, 'open-arrow');

  const { svg } = buildHighFidelitySvg({ sheet: sh });
  assert.ok(svg.includes('#F6F1E9'), 'SVG must render morandi-sand paper canvas bg');
  assert.ok(svg.includes('stroke-width="9.8"'), 'SVG must emit widened outer stroke for 8px double border/branch');
  assert.ok(svg.includes('stroke="#F6F1E9" stroke-width="3.6"'), 'SVG must emit bgColor cutout pass for double lines');
  assert.ok(svg.includes('KaiTi'), 'SVG must preserve kaiti font family');
  assert.ok(svg.includes('<polygon'), 'SVG must render octagon polygon geometry');
  assert.ok(svg.includes('切角双线标注') && svg.includes('stroke-linejoin="round"'), 'SVG must render expanded chamfer callout as vector path');
  assert.ok(svg.includes('fill="#F6F1E9" stroke='), 'SVG must render hollow arrow markers filled with canvas surface bg');
  // IMP-R2-1: double-line cutout on compound shape (accent-left) must NOT overpaint accent bar with bgColor
  assert.ok(svg.includes('width="5"') && svg.includes('fill="#0D9488"'), 'accent-left must keep its colored accent bar');
  assert.equal(/width="5"[^>]*fill="#F6F1E9"/.test(svg), false, 'double cutout pass must NOT overpaint accent-left bar with bgColor');
});

await test('focusAndFilter: 7 numbering formats, arbitrary-depth recursive vs direct-only hierarchy, gap inheritance & clamping', async () => {
  assert.equal(NUMBERING_PATTERN_SPECS.length, 8);
  assert.equal(DEFAULT_NUMBERING_GAP, 4);
  assert.equal(MIN_NUMBERING_GAP, 0);
  assert.equal(MAX_NUMBERING_GAP, 16);
  for (const preset of NUMBERING_GAP_PRESETS) {
    assert.ok(preset >= MIN_NUMBERING_GAP && preset <= MAX_NUMBERING_GAP);
  }

  // Positive: Chinese numerals (1..1005), paren-arabic, circled (1..50)
  assert.equal(formatNumberIndex(1, 'chinese'), '一');
  assert.equal(formatNumberIndex(10, 'chinese'), '十');
  assert.equal(formatNumberIndex(11, 'chinese'), '十一');
  assert.equal(formatNumberIndex(20, 'chinese'), '二十');
  assert.equal(formatNumberIndex(23, 'chinese'), '二十三');
  assert.equal(formatNumberIndex(105, 'chinese'), '一百零五');
  assert.equal(formatNumberIndex(1005, 'chinese'), '一千零五');
  assert.equal(formatNumberIndex(1, 'circled'), '①');
  assert.equal(formatNumberIndex(20, 'circled'), '⑳');
  assert.equal(formatNumberIndex(21, 'circled'), '㉑');
  assert.equal(formatNumberIndex(36, 'circled'), '㊱');
  assert.equal(formatNumberIndex(50, 'circled'), '㊿');
  // Negative / boundary: circled > 50 falls back safely; <= 0 returns ''
  assert.equal(formatNumberIndex(51, 'circled'), '(51)');
  assert.equal(formatNumberIndex(0, 'chinese'), '');
  assert.equal(formatNumberIndex(-4, 'circled'), '');
  assert.equal(formatNumberIndex(1, 'none'), '');

  // Proportional badge font sizing (SSOT resolveNumberingFontSize + circled optical boost + floor/invalid guard)
  assert.equal(resolveNumberingFontSize(12, '1.'), 11.5);
  assert.equal(resolveNumberingFontSize(12, '①'), 12.5);
  assert.equal(resolveNumberingFontSize(13, '①'), 14);
  assert.equal(resolveNumberingFontSize(20, '一、'), 19);
  assert.equal(resolveNumberingFontSize(20, '①'), 21);
  assert.equal(resolveNumberingFontSize(9, '1.'), 11);
  assert.equal(resolveNumberingFontSize(Number.NaN, '1.'), 11.5);

  // Gap clamping negative/boundary checks
  assert.equal(clampNumberingGap(undefined), DEFAULT_NUMBERING_GAP);
  assert.equal(clampNumberingGap(Number.NaN), DEFAULT_NUMBERING_GAP);
  assert.equal(clampNumberingGap(-12), MIN_NUMBERING_GAP);
  assert.equal(clampNumberingGap(0), 0);
  assert.equal(clampNumberingGap(5.6), 6);
  assert.equal(clampNumberingGap(99), MAX_NUMBERING_GAP);

  // Recursive multi-depth numbering from root + local subtree override + direct-only toggle
  const tree = {
    id: 'r-num',
    title: '中心',
    isRoot: true,
    numbering: { pattern: 'paren-arabic', tiered: true, gap: 8 },
    children: [
      {
        id: 'b1',
        title: '分支一',
        children: [
          { id: 'l1', title: '末级一', children: [{ id: 'g1', title: '深层一' }] },
          { id: 'l2', title: '末级二' },
        ],
      },
      {
        id: 'b2',
        title: '分支二',
        numbering: { pattern: 'chinese', tiered: true, gap: 12 },
        children: [
          { id: 'c1', title: '中文一', children: [{ id: 'c1-1', title: '中文子一' }] },
          { id: 'c2', title: '中文二' },
        ],
      },
      {
        id: 'b3',
        title: '分支三同系续编',
        numbering: { pattern: 'paren-arabic', tiered: true, startsHere: false, gap: 10 },
        children: [{ id: 'b3-1', title: '同系子一' }],
      },
    ],
  };
  const floatTree = [
    {
      id: 'flt-1',
      x: 200,
      y: 200,
      node: {
        id: 'f-root',
        title: '自由根',
        numbering: { pattern: 'circled', tiered: false, gap: 6 },
        children: [
          { id: 'f-c1', title: '自由子一', children: [{ id: 'f-g1', title: '自由孙一' }] },
        ],
      },
    },
  ];
  const entries = computeNodeNumberingEntryMap(tree, floatTree);
  assert.deepEqual(entries.get('b1'), { label: '(1)', gap: 8, ownerNodeId: 'r-num' });
  assert.deepEqual(entries.get('l1'), { label: '(1.1)', gap: 8, ownerNodeId: 'r-num' });
  assert.deepEqual(entries.get('g1'), { label: '(1.1.1)', gap: 8, ownerNodeId: 'r-num' });
  // Switching numeral system (paren-arabic -> chinese) resets prefix chain cleanly even without startsHere (never emits "(2.一)")
  assert.deepEqual(entries.get('c1'), { label: '一、', gap: 12, ownerNodeId: 'b2' });
  assert.deepEqual(entries.get('c1-1'), { label: '一.一', gap: 12, ownerNodeId: 'b2' });
  // Keeping same numeral system (paren-arabic -> paren-arabic) without startsHere continues parent chain "(3.1)" with local gap=10
  assert.deepEqual(entries.get('b3-1'), { label: '(3.1)', gap: 10, ownerNodeId: 'b3' });
  assert.deepEqual(entries.get('f-c1'), { label: '①', gap: 6, ownerNodeId: 'f-root' });
  // Direct-only (tiered: false) MUST NOT number grandchildren
  assert.equal(entries.get('f-g1'), undefined);
  // Thin projection map stays 1:1 with entry map
  const labels = computeNodeNumberingMap(tree, floatTree);
  assert.equal(labels.get('l1'), '(1.1)');
  assert.equal(labels.get('c1'), '一、');
  assert.equal(labels.get('f-c1'), '①');
});

await test('layout & multiSelectEngine: dynamic numbering gap widens card monotonically and batch numbering clamps gap idempotently', async () => {
  const makeTree = (gap) => ({
    id: 'g-r',
    title: '中心',
    isRoot: true,
    numbering: { pattern: 'chinese', tiered: true, gap },
    children: [{ id: 'g-c1', title: '子主题标题' }],
  });
  const lay0 = calculateFullDocumentLayout({ root: makeTree(0), layout: 'right' });
  const lay16 = calculateFullDocumentLayout({ root: makeTree(16), layout: 'right' });
  const w0 = lay0.layouts.find((l) => l.node.id === 'g-c1')?.width ?? 0;
  const w16 = lay16.layouts.find((l) => l.node.id === 'g-c1')?.width ?? 0;
  assert.ok(w16 - w0 >= 12, `Expected card width to expand with gap=16 vs gap=0 (w0=${w0}, w16=${w16})`);

  // Multi-select numbering summary + batch gap mutation + idempotency
  const snap = {
    root: {
      id: 'ms-r',
      title: '根',
      isRoot: true,
      children: [
        { id: 'ms-1', title: '一', numbering: { pattern: 'arabic', tiered: true, gap: 2 } },
        { id: 'ms-2', title: '二', numbering: { pattern: 'arabic', tiered: true, gap: 14 } },
        { id: 'ms-3', title: '三' },
      ],
    },
    floatingTopics: [],
    relationships: [],
    zones: [],
  };
  const mixedSummary = resolveMultiSelectionInspectorSummary(
    [snap.root.children[0], snap.root.children[1]],
    () => 'main',
    () => ({ depth: 1 })
  );
  assert.equal(mixedSummary.numbering.gap.mixed, true);
  assert.equal(mixedSummary.numbering.anyActive, true);

  const clampedSnap = applyBatchNodeNumbering(snap, ['ms-1', 'ms-2'], { gap: 99 });
  assert.equal(clampedSnap.root.children[0].numbering?.gap, MAX_NUMBERING_GAP);
  assert.equal(clampedSnap.root.children[1].numbering?.gap, MAX_NUMBERING_GAP);
  // Idempotency: re-applying identical gap returns same snapshot reference (zero phantom undo)
  const idemSnap = applyBatchNodeNumbering(clampedSnap, ['ms-1', 'ms-2'], { gap: MAX_NUMBERING_GAP });
  assert.equal(idemSnap, clampedSnap);
  // Negative: updating gap on node with no numbering config is a safe no-op
  const noopSnap = applyBatchNodeNumbering(snap, ['ms-3'], { gap: 10 });
  assert.equal(noopSnap, snap);
  // Legacy node with gap: undefined clicking default gap=4 must be idempotent (zero phantom undo)
  const legacySnap = {
    root: {
      id: 'lg-r',
      title: '根',
      isRoot: true,
      children: [{ id: 'lg-1', title: '旧节点', numbering: { pattern: 'arabic', tiered: true } }],
    },
    floatingTopics: [],
    relationships: [],
    zones: [],
  };
  assert.equal(
    applyBatchNodeNumbering(legacySnap, ['lg-1'], { gap: DEFAULT_NUMBERING_GAP }),
    legacySnap
  );
  // summarizeNodeNumbering on parent nodes powers multi-select "当前同级" cleanly
  const parentSummary = summarizeNodeNumbering([
    { id: 'p1', title: 'P1', numbering: { pattern: 'circled', tiered: true, gap: 6 } },
    { id: 'p2', title: 'P2', numbering: { pattern: 'circled', tiered: true, gap: 6 } },
  ]);
  assert.equal(parentSummary.pattern.mixed, false);
  assert.equal(parentSummary.pattern.value, 'circled');
  assert.equal(parentSummary.gap.value, 6);
  assert.equal(parentSummary.anyActive, true);
  const emptyParentSummary = summarizeNodeNumbering([{ id: 'p0', title: 'P0' }]);
  assert.equal(emptyParentSummary.anyActive, false);
  assert.equal(emptyParentSummary.pattern.value, 'none');
});

await test('xmindCodec: round-trips chinese/paren-arabic/circled + gap and emits SVG <tspan dx="{gap}">', async () => {
  const doc = {
    id: 'num-doc',
    title: '编号往返测试',
    createdAt: 1,
    updatedAt: 1,
    root: {
      id: 'nr',
      title: '中心',
      isRoot: true,
      numbering: { pattern: 'chinese', tiered: true, gap: 12 },
      children: [
        {
          id: 'nc1',
          title: '一章',
          style: { underline: true },
          numbering: { pattern: 'paren-arabic', tiered: true, startsHere: true, gap: 0 },
          children: [{ id: 'nc1-1', title: '括号节' }],
        },
        {
          id: 'nc2',
          title: '二章',
          numbering: { pattern: 'circled', tiered: false, gap: 16 },
          children: [{ id: 'nc2-1', title: '圆圈节' }],
        },
      ],
    },
    relationships: [],
    floatingTopics: [],
    zones: [],
    layout: 'right',
    branchStyle: 'curve',
  };

  const bytes = await exportDocumentToXmindBytes(doc);
  const imported = await importXmindBytesToDocument(bytes, 'numbering.xmind');
  assert.equal(imported.ok, true);
  const sh = imported.value.sheets[0];
  assert.deepEqual(sh.root.numbering, {
    pattern: 'chinese',
    tiered: true,
    startsHere: false,
    prefix: undefined,
    suffix: undefined,
    gap: 12,
  });
  assert.equal(sh.root.children[0].numbering?.pattern, 'paren-arabic');
  assert.equal(sh.root.children[0].numbering?.gap, 0);
  assert.equal(sh.root.children[1].numbering?.pattern, 'circled');
  assert.equal(sh.root.children[1].numbering?.gap, 16);

  const { svg } = buildHighFidelitySvg({ sheet: sh });
  assert.ok(svg.includes('data-svg-numbering="一、"'), 'SVG must render Chinese numbering tspan');
  assert.ok(svg.includes('<tspan dx="12" text-decoration="underline">一章</tspan>'), 'SVG must apply exact gap=12 and scope text-decoration strictly to title tspan');
  assert.ok(svg.includes('data-svg-numbering="(1)"') && svg.includes('<tspan dx="0">括号节</tspan>'), 'SVG must render paren-arabic with gap=0');
  assert.ok(svg.includes('data-svg-numbering="①"') && svg.includes('<tspan dx="16">圆圈节</tspan>'), 'SVG must render circled with gap=16');
});

await test('relationshipRouter: obstacle-aware bypass eliminates node crossings for vertical skip & cross-central pairs while honoring manual offsets', async () => {
  // 1. Vertical skip-sibling case (mirrors screenshot right box: middle obstacle sits directly between top & bottom nodes)
  const topNode = { x: 420, y: 80, width: 160, height: 42 };
  const midObstacle = { x: 420, y: 260, width: 170, height: 42 };
  const botNode = { x: 420, y: 440, width: 160, height: 42 };
  const routedVert = routeRelationshipGeometry({
    srcRect: topNode,
    dstRect: botNode,
    obstacles: [midObstacle],
    rel: { label: '100% 能力图谱覆盖' },
  });
  assert.equal(routedVert.collisionCount, 0, 'Vertical skip relationship must route around middle obstacle with 0 collisions');
  assert.equal(routedVert.usedAutoBypass, true);

  // 2. Cross-central diagonal case (mirrors screenshot left box: bottom-left -> top-right across central & left-mid obstacles)
  const leftBot = { x: 40, y: 440, width: 160, height: 42 };
  const leftMid = { x: 40, y: 260, width: 160, height: 42 };
  const centerNode = { x: 240, y: 260, width: 180, height: 46 };
  const rightTop = { x: 480, y: 80, width: 160, height: 42 };
  const routedDiag = routeRelationshipGeometry({
    srcRect: leftBot,
    dstRect: rightTop,
    obstacles: [leftMid, centerNode],
    rel: { label: '双向任务同步' },
  });
  assert.equal(routedDiag.collisionCount, 0, 'Cross-central relationship must avoid center & sibling obstacles cleanly');

  // 3. Orthogonal (angled) style also avoids middle obstacle
  const routedAngled = routeRelationshipGeometry({
    srcRect: topNode,
    dstRect: botNode,
    obstacles: [midObstacle],
    rel: { style: 'angled', label: '正交绕行' },
  });
  assert.equal(routedAngled.collisionCount, 0, 'Angled relationship must route around middle obstacle');

  // 4. Manual controlOffset preserved verbatim (never overridden by auto-bypass)
  const manual = routeRelationshipGeometry({
    srcRect: topNode,
    dstRect: botNode,
    obstacles: [midObstacle],
    rel: { controlOffset: { dx: 12, dy: 8 }, control2Offset: { dx: -10, dy: 4 } },
  });
  assert.equal(manual.usedAutoBypass, false);
  assert.equal(manual.c1x, manual.anchor1X + 12);
  assert.equal(manual.c2x, manual.anchor2X - 10);

  // 5. First-drag transition from auto-bypass to manual control preserves endpoints & opposite handle with 0px jump
  const frozenManual = routeRelationshipGeometry({
    srcRect: topNode,
    dstRect: botNode,
    obstacles: [midObstacle],
    rel: {
      sourceAnchor: routedVert.resolvedSourceAnchor,
      targetAnchor: routedVert.resolvedTargetAnchor,
      controlOffset: {
        dx: Math.round(routedVert.c1x - routedVert.anchor1X) + 5,
        dy: Math.round(routedVert.c1y - routedVert.anchor1Y),
      },
      control2Offset: {
        dx: Math.round(routedVert.c2x - routedVert.anchor2X),
        dy: Math.round(routedVert.c2y - routedVert.anchor2Y),
      },
    },
  });
  assert.equal(frozenManual.sx, routedVert.sx, 'First drag must keep source anchor exact');
  assert.equal(frozenManual.sy, routedVert.sy, 'First drag must keep source anchor Y exact');
  assert.equal(frozenManual.tx, routedVert.tx, 'First drag must keep target anchor exact');
  assert.equal(frozenManual.ty, routedVert.ty, 'First drag must keep target anchor Y exact');
  assert.ok(Math.abs(frozenManual.c2x - routedVert.c2x) <= 1, 'Sibling c2 handle must not teleport');
  assert.ok(Math.abs(frozenManual.c2y - routedVert.c2y) <= 1, 'Sibling c2 handle Y must not teleport');

  // 6. Exported SVG viewBox encloses outer-bypassed relationship curve & label bounds without clipping
  const bypassSheet = {
    id: 'sheet-bypass-svg',
    title: 'Bypass SVG',
    layout: 'right',
    root: {
      id: 'root',
      title: 'Root',
      isRoot: true,
      children: [
        { id: 'c1', title: 'Top Branch', children: [] },
        { id: 'c2', title: 'Middle Blocker Topic Very Wide Title', children: [] },
        { id: 'c3', title: 'Bottom Branch', children: [] },
      ],
    },
    relationships: [
      { id: 'rel-skip', sourceId: 'c1', targetId: 'c3', label: '外绕关联标签' },
    ],
  };
  const svgWithoutRel = buildHighFidelitySvg({
    sheet: { ...bypassSheet, relationships: [] },
  });
  const svgWithRel = buildHighFidelitySvg({ sheet: bypassSheet });
  assert.ok(
    svgWithRel.width >= svgWithoutRel.width,
    'SVG export width must expand (never clip) when outer-bypassed relationship extends past node bounds'
  );
  assert.ok(svgWithRel.svg.includes('外绕关联标签'));

  // 7. Exact screenshot corridor repro: central card left of vertical skip pair must NOT overlap relationship label
  const centralCard = { x: 120, y: 240, width: 260, height: 52 };
  const rightTopBranch = { x: 430, y: 40, width: 190, height: 44 };
  const rightMidBranch = { x: 430, y: 244, width: 190, height: 44 };
  const rightBotBranch = { x: 430, y: 450, width: 190, height: 44 };
  const corridorRouted = routeRelationshipGeometry({
    srcRect: rightTopBranch,
    dstRect: rightBotBranch,
    obstacles: [centralCard, rightMidBranch],
    rel: { label: '100% 能力图谱覆盖', fontSize: 10 },
  });
  assert.equal(corridorRouted.collisionCount, 0, 'Corridor curve must have 0 node collisions');
  assert.equal(corridorRouted.labelCollisionCount, 0, 'Corridor label must have 0 node collisions (must not overlap central card!)');
  const lblSize = estimateRelationshipLabelSize('100% 能力图谱覆盖', 10);
  const labelBox = {
    x: corridorRouted.labelX - lblSize.halfW,
    y: corridorRouted.labelY - lblSize.halfH,
    width: lblSize.halfW * 2,
    height: lblSize.halfH * 2,
  };
  for (const nodeRect of [centralCard, rightTopBranch, rightMidBranch, rightBotBranch]) {
    const overlaps = !(
      labelBox.x + labelBox.width <= nodeRect.x ||
      labelBox.x >= nodeRect.x + nodeRect.width ||
      labelBox.y + labelBox.height <= nodeRect.y ||
      labelBox.y >= nodeRect.y + nodeRect.height
    );
    assert.equal(overlaps, false, `Label box ${JSON.stringify(labelBox)} must not overlap node ${JSON.stringify(nodeRect)}`);
  }

  // 8. Large-font long CJK label scales estimated bounding box and avoids all cards
  const smallSize = estimateRelationshipLabelSize('短标签', 10);
  const bigSize = estimateRelationshipLabelSize('这是一个超长的跨模块双向同步验证说明标签', 15);
  assert.ok(bigSize.halfW > smallSize.halfW * 2, 'Estimated label width must scale monotonically with text & fontSize');
  const longLabelRouted = routeRelationshipGeometry({
    srcRect: rightTopBranch,
    dstRect: rightBotBranch,
    obstacles: [centralCard, rightMidBranch],
    rel: { label: '这是一个超长的跨模块双向同步验证说明标签', fontSize: 15 },
  });
  assert.equal(longLabelRouted.collisionCount, 0);
  assert.equal(longLabelRouted.labelCollisionCount, 0);

  // 8B. Diagonal asymmetric endpoints with long label (verifies exact closed-form midpoint bypass pull)
  const asymDiagRouted = routeRelationshipGeometry({
    srcRect: leftBot,
    dstRect: rightTop,
    obstacles: [leftMid, centerNode],
    rel: { label: '对角长标签跨模块双向同步验证', fontSize: 14 },
  });
  assert.equal(asymDiagRouted.collisionCount, 0, 'Asymmetric diagonal curve must avoid obstacles');
  assert.equal(asymDiagRouted.labelCollisionCount, 0, 'Asymmetric diagonal long label must achieve 0 collisions');

  // 8C. Vertically stacked pair with tight gap MUST NOT pick bottom/top same-side loop that pierces through dstRect or srcRect
  const stackedTop = { x: 180, y: 120, width: 120, height: 38 };
  const stackedBot = { x: 180, y: 200, width: 120, height: 38 };
  const stackedRouted = routeRelationshipGeometry({
    srcRect: stackedTop,
    dstRect: stackedBot,
    obstacles: [{ x: 350, y: 155, width: 150, height: 42 }],
    rel: { label: '100% 能力图谱覆盖', fontSize: 10 },
  });
  assert.equal(stackedRouted.collisionCount, 0, 'Stacked pair curve must NOT pierce through srcRect/dstRect or neighbor');
  assert.equal(stackedRouted.labelCollisionCount, 0, 'Stacked pair label must not overlap any card');
  assert.ok(
    !(stackedRouted.resolvedSourceAnchor === 'bottom' && stackedRouted.resolvedTargetAnchor === 'bottom') &&
      !(stackedRouted.resolvedSourceAnchor === 'top' && stackedRouted.resolvedTargetAnchor === 'top'),
    `Stacked vertical pair must not loop through its own endpoint (${stackedRouted.resolvedSourceAnchor}->${stackedRouted.resolvedTargetAnchor})`
  );

  // 8D. Tight 28px vertical sandwich flanked on both left (children) & right (central root) resolves 0 curve + 0 label collisions via outer-pole wrap
  const sandwichTop = { x: 292, y: 105, width: 120, height: 38 };
  const sandwichBot = { x: 292, y: 171, width: 120, height: 38 }; // only 28px vertical gap!
  const sandwichRouted = routeRelationshipGeometry({
    srcRect: sandwichTop,
    dstRect: sandwichBot,
    obstacles: [
      { x: 124, y: 80, width: 100, height: 35 },
      { x: 124, y: 133, width: 100, height: 35 },
      { x: 480, y: 140, width: 140, height: 44 },
    ],
    rel: { label: '100% 能力图谱覆盖', fontSize: 10 },
  });
  assert.equal(sandwichRouted.collisionCount, 0, 'Tightly sandwiched vertical pair must route cleanly without hitting children, root, or endpoints');
  assert.equal(sandwichRouted.labelCollisionCount, 0, 'Tightly sandwiched vertical pair label must achieve 0 collisions');

  // 9. Open unobstructed pair preserves exact midpoint labelT === 0.5
  const openRouted = routeRelationshipGeometry({
    srcRect: { x: 0, y: 0, width: 120, height: 40 },
    dstRect: { x: 400, y: 0, width: 120, height: 40 },
    obstacles: [],
    rel: { label: '居中稳态' },
  });
  assert.equal(openRouted.labelT, 0.5, 'Unobstructed relationship must keep label at exact midpoint t=0.5');
  assert.equal(openRouted.labelCollisionCount, 0);

  // 10. Degenerate segment-AABB check
  assert.equal(segmentIntersectsRect(0, 0, 100, 0, { x: 40, y: -10, width: 20, height: 20 }), true);
  assert.equal(segmentIntersectsRect(0, 50, 100, 50, { x: 40, y: -10, width: 20, height: 20 }), false);
});

await test('canvasViewportMath: scrollbar clamping, monotonicity and inverse thumb-to-pan kinematics', async () => {
  const fit = computeAxisScrollbar({
    contentMin: 100,
    contentMax: 500,
    viewMin: -200,
    viewMax: 900,
    trackPx: 800,
  });
  assert.equal(fit.needed, false, 'Content fitting inside viewport needs no scrollbar');

  const wide = computeAxisScrollbar({
    contentMin: -600,
    contentMax: 1400,
    viewMin: 0,
    viewMax: 800,
    trackPx: 760,
    paddingWorld: 100,
    minThumbPx: 40,
  });
  assert.equal(wide.needed, true);
  assert.ok(wide.thumbStartPx >= 0 && wide.thumbStartPx + wide.thumbLengthPx <= 760);

  const panDelta = computePanDeltaFromThumbDelta({
    deltaPx: 60,
    trackPx: 760,
    thumbLengthPx: wide.thumbLengthPx,
    scrollSpan: wide.scrollSpan,
    viewSpan: wide.viewSpan,
    zoom: 1,
  });
  assert.ok(panDelta < 0, 'Dragging thumb right (+deltaPx) must pan canvas left (-panDelta)');

  const clickedPan = computePanFromTrackClick({
    clickPx: 700,
    trackPx: 760,
    thumbLengthPx: wide.thumbLengthPx,
    scrollMin: wide.scrollMin,
    scrollSpan: wide.scrollSpan,
    viewSpan: wide.viewSpan,
    zoom: 1,
  });
  assert.ok(clickedPan < 0, 'Clicking right end of track must move pan to reveal right content');

  // Narrow track <= minThumbPx must not emit 1px overflow
  const tinyTrack = computeAxisScrollbar({
    contentMin: -600,
    contentMax: 1400,
    viewMin: 0,
    viewMax: 800,
    trackPx: 44,
    minThumbPx: 48,
  });
  assert.equal(tinyTrack.needed, false);
  assert.equal(tinyTrack.thumbStartPx, 0);
  assert.ok(tinyTrack.thumbStartPx + tinyTrack.thumbLengthPx <= 44);

  // Overshoot drag must clamp strictly inside frozen [scrollMin, scrollMax]
  const clampedRight = clampPanForScrollSpan({
    panPx: -99999,
    scrollMin: wide.scrollMin,
    scrollMax: wide.scrollMax,
    viewSpan: wide.viewSpan,
    zoom: 1,
  });
  const clampedLeft = clampPanForScrollSpan({
    panPx: 99999,
    scrollMin: wide.scrollMin,
    scrollMax: wide.scrollMax,
    viewSpan: wide.viewSpan,
    zoom: 1,
  });
  assert.equal(clampedRight, -(wide.scrollMax - wide.viewSpan));
  assert.equal(clampedLeft, -wide.scrollMin);

  // Overscan ratio (> 0.5) guarantees small centered zoomed-out maps never collapse scrollSpan to 0
  const centeredOverscan = computeAxisScrollbar({
    contentMin: -40,
    contentMax: 40,
    viewMin: -1500,
    viewMax: 1500,
    trackPx: 760,
    paddingWorld: 140,
    minThumbPx: 44,
    overscanRatio: 0.65,
  });
  assert.equal(
    centeredOverscan.needed,
    true,
    'Infinite-canvas overscan must keep scrollbar stably available even when tiny map is zoomed out & centered'
  );
  assert.ok(centeredOverscan.thumbLengthPx < 760 && centeredOverscan.thumbLengthPx >= 44);

  // Frozen range during active drag keeps needed===true, invariant thumbLengthPx & exact 1:1 cursor tracking
  const dragStart = computeAxisScrollbar({
    contentMin: 100,
    contentMax: 500,
    viewMin: -600,
    viewMax: 600,
    trackPx: 760,
    paddingWorld: 140,
    minThumbPx: 44,
    overscanRatio: 0,
  });
  assert.equal(dragStart.needed, true);
  // Sliding viewMin back to center (-300..900) WITHOUT frozenRange would collapse (content 100..500 fits in -300..900),
  // but WITH frozenRange it MUST stay mounted with identical thumbLengthPx!
  const midDragFrozen = computeAxisScrollbar({
    contentMin: 100,
    contentMax: 500,
    viewMin: -300,
    viewMax: 900,
    trackPx: 760,
    paddingWorld: 140,
    minThumbPx: 44,
    overscanRatio: 0,
    frozenRange: { scrollMin: dragStart.scrollMin, scrollMax: dragStart.scrollMax },
  });
  assert.equal(midDragFrozen.needed, true, 'Active drag with frozenRange must NEVER disappear mid-slide');
  assert.equal(midDragFrozen.thumbLengthPx, dragStart.thumbLengthPx, 'Thumb length must stay constant during drag');
  assert.ok(midDragFrozen.thumbStartPx > dragStart.thumbStartPx, 'Sliding right toward center must advance thumb monotonically');
});

await test('outlinerOps: full ancestor-chain foldability, independent vs synced fold predicate & descendantCount', async () => {
  const deepRoot = {
    id: 'r0',
    title: '根',
    isRoot: true,
    children: [
      {
        id: 'b1',
        title: '一级',
        children: [
          {
            id: 'b1-1',
            title: '二级',
            children: [{ id: 'leaf-1', title: '最末子级' }],
          },
        ],
      },
      { id: 'leaf-2', title: '直接末级' },
    ],
  };

  // Every ancestor above leaf nodes (r0, b1, b1-1) must be collapsible; leaves (leaf-1, leaf-2) must NOT
  const collapsibleAll = collectCollapsibleNodeIds(deepRoot);
  assert.deepEqual(collapsibleAll, ['r0', 'b1', 'b1-1']);
  const collapsibleBranches = collectCollapsibleNodeIds(deepRoot, [], { includeRoot: false });
  assert.deepEqual(collapsibleBranches, ['b1', 'b1-1']);

  // Independent fold set hides descendants & reports accurate descendantCount without mutating node.collapsed
  const independentSet = new Set(['b1-1']);
  const rowsFoldL2 = flattenTreeForOutliner(deepRoot, '', (n) => independentSet.has(n.id));
  assert.deepEqual(rowsFoldL2.map((r) => r.node.id), ['r0', 'b1', 'b1-1', 'leaf-2']);
  const b11Row = rowsFoldL2.find((r) => r.node.id === 'b1-1');
  assert.equal(b11Row?.collapsed, true);
  assert.equal(b11Row?.descendantCount, 1);

  // Folding b1 hides both b1-1 and leaf-1 (descendantCount = 2), while independentSet still remembers b1-1!
  independentSet.add('b1');
  const rowsFoldL1 = flattenTreeForOutliner(deepRoot, '', (n) => independentSet.has(n.id));
  assert.deepEqual(rowsFoldL1.map((r) => r.node.id), ['r0', 'b1', 'leaf-2']);
  assert.equal(rowsFoldL1.find((r) => r.node.id === 'b1')?.descendantCount, 2);

  // Re-expanding b1 restores b1-1 in its remembered folded state
  independentSet.delete('b1');
  const rowsAfterReexpand = flattenTreeForOutliner(deepRoot, '', (n) => independentSet.has(n.id));
  assert.deepEqual(rowsAfterReexpand.map((r) => r.node.id), ['r0', 'b1', 'b1-1', 'leaf-2']);
});

await test('mindmapDocSynergyEngine: content summary, subtree delete confirmation guard, parent outline preview, split layout & undo reconciliation', async () => {
  // 1. Canonical composite key & deterministic virtual-draft page ID
  assert.equal(buildMindMapNodeLinkKey('doc-1', 'sheet-1', 'node-9'), 'doc-1::sheet-1::node-9');
  const detIdA = buildDeterministicNodeDocPageId('doc-1', 'sheet-1', 'node-9');
  const detIdB = buildDeterministicNodeDocPageId('doc-1', 'sheet-1', 'node-9');
  const detIdGen1 = buildDeterministicNodeDocPageId('doc-1', 'sheet-1', 'node-9', 1);
  const detIdOther = buildDeterministicNodeDocPageId('doc-1', 'sheet-1', 'node-10');
  assert.equal(detIdA, detIdB, 'Deterministic page ID must be stable for identical node tuple');
  assert.notEqual(detIdA, detIdGen1, 'Incrementing generation after unbind/trash must rotate to a distinct deterministic page ID');
  assert.notEqual(detIdA, detIdOther, 'Distinct nodes must generate distinct deterministic page IDs');
  assert.ok(/^page_mm_[0-9a-f]{16}$/.test(detIdA), `Unexpected deterministic page ID format: ${detIdA}`);
  assert.ok(/^page_mm_[0-9a-f]{16}$/.test(detIdGen1), `Unexpected rotated page ID format: ${detIdGen1}`);

  // 2. summarizeDocBlocksContent: empty/whitespace/divider vs rich text/image/table/math/code
  const emptySum = summarizeDocBlocksContent([
    { id: 'b1', pageId: 'p1', blockType: 'p', content: '   \n\t  ', sortOrder: 1, createdAt: 1, updatedAt: 1 },
    { id: 'b2', pageId: 'p1', blockType: 'divider', content: '', sortOrder: 2, createdAt: 1, updatedAt: 1 },
  ]);
  assert.equal(emptySum.hasMeaningfulContent, false);
  assert.equal(emptySum.wordCount, 0);
  assert.equal(emptySum.preview, '');

  const richSum = summarizeDocBlocksContent([
    { id: 'b3', pageId: 'p1', blockType: 'h2', content: '架构设计 Core Design', sortOrder: 1, createdAt: 1, updatedAt: 1 },
    { id: 'b4', pageId: 'p1', blockType: 'p', content: '支持 <b>HTML</b> 与中英文统计 123', sortOrder: 2, createdAt: 1, updatedAt: 1 },
  ]);
  assert.equal(richSum.hasMeaningfulContent, true);
  assert.ok(richSum.wordCount >= 14, `Expected >=14 words, got ${richSum.wordCount}`);
  assert.ok(richSum.preview.includes('架构设计') && !richSum.preview.includes('<b>'));

  const mediaOnlySum = summarizeDocBlocksContent([
    { id: 'b5', pageId: 'p1', blockType: 'image', content: '', properties: { url: 'data:image/png;base64,abc' }, sortOrder: 1, createdAt: 1, updatedAt: 1 },
  ]);
  assert.equal(mediaOnlySum.hasMeaningfulContent, true);
  assert.equal(mediaOnlySum.hasRichArtifact, true);
  assert.equal(mediaOnlySum.wordCount, 1);

  // Adversarial FP: zero-width spaces from contentEditable MUST NOT count as content
  const zwspSum = summarizeDocBlocksContent([
    { id: 'b-zw', pageId: 'p1', blockType: 'p', content: '\u200B\uFEFF  \u200D', sortOrder: 1, createdAt: 1, updatedAt: 1 },
  ]);
  assert.equal(zwspSum.hasMeaningfulContent, false);
  assert.equal(zwspSum.wordCount, 0);

  // Adversarial FN #1: toggle block with blank summary & body in properties.children MUST count as content
  const toggleSum = summarizeDocBlocksContent([
    { id: 'b-tg', pageId: 'p1', blockType: 'toggle', content: '', properties: { children: '折叠块内部详细架构方案说明' }, sortOrder: 1, createdAt: 1, updatedAt: 1 },
  ]);
  assert.equal(toggleSum.hasMeaningfulContent, true);
  assert.ok(toggleSum.wordCount >= 10 && toggleSum.preview.includes('折叠块内部'));

  // Adversarial FN #2: code block containing JSX/HTML angle brackets MUST NOT be stripped to empty
  const codeJsxSum = summarizeDocBlocksContent([
    { id: 'b-code', pageId: 'p1', blockType: 'code', content: '<Component prop={1} />', sortOrder: 1, createdAt: 1, updatedAt: 1 },
  ]);
  assert.equal(codeJsxSum.hasMeaningfulContent, true);
  assert.ok(codeJsxSum.wordCount >= 2 && codeJsxSum.preview.includes('<Component'));

  // 3. Subtree deletion impact guard (positive: direct + nested child; negative: empty doc & orphaned link & root)
  const snap = {
    root: {
      id: 'r',
      title: '总纲',
      isRoot: true,
      children: [
        {
          id: 'p1',
          title: '一阶段',
          children: [
            { id: 'c1', title: '子模块 A' },
            { id: 'c2', title: '空文档节点' },
          ],
        },
        { id: 'p2', title: '二阶段' },
      ],
    },
    floatingTopics: [],
    relationships: [],
    zones: [],
  };
  assert.deepEqual(collectSubtreeNodeIds(snap, ['p1']), ['p1', 'c1', 'c2']);
  assert.deepEqual(collectSubtreeNodeIds(snap, ['r']), [], 'Root node must never be deletable');

  const linksByNode = new Map([
    [
      'c1',
      {
        id: 'lk1',
        mindmapDocId: 'd1',
        sheetId: 's1',
        nodeId: 'c1',
        docPageId: 'page-c1',
        status: 'active',
        wordCount: 42,
        preview: '子模块 A 的核心说明',
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    [
      'c2',
      {
        id: 'lk2',
        mindmapDocId: 'd1',
        sheetId: 's1',
        nodeId: 'c2',
        docPageId: 'page-c2',
        status: 'active',
        wordCount: 0,
        preview: '',
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    [
      'p2',
      {
        id: 'lk3',
        mindmapDocId: 'd1',
        sheetId: 's1',
        nodeId: 'p2',
        docPageId: 'page-p2',
        status: 'orphaned',
        wordCount: 88,
        preview: '已孤立不拦截',
        createdAt: 1,
        updatedAt: 1,
      },
    ],
  ]);

  const affectedParentDel = findBoundDocsAffectedByNodeDeletion(['p1'], snap, linksByNode);
  assert.equal(affectedParentDel.length, 1, 'Deleting p1 must catch non-empty child c1 and ignore empty c2');
  assert.equal(affectedParentDel[0].nodeId, 'c1');
  assert.equal(affectedParentDel[0].isDirectTarget, false);
  assert.equal(affectedParentDel[0].wordCount, 42);

  const affectedEmptyDel = findBoundDocsAffectedByNodeDeletion(['c2', 'p2'], snap, linksByNode);
  assert.equal(affectedEmptyDel.length, 0, 'Empty active doc & orphaned doc must NOT trigger delete modal');

  // 4. Parent child outline preview & opt-in draft blocks
  const outline = buildParentChildOutlinePreview(snap.root, 2);
  assert.equal(outline.length, 4);
  assert.equal(outline[0].title, '一阶段');
  assert.equal(outline[0].depth, 1);
  assert.equal(outline[1].depth, 2);

  const draftBlocks = buildDocBlocksFromChildOutline('page-r', snap.root);
  assert.ok(draftBlocks.length >= 4);
  assert.equal(draftBlocks[0].blockType, 'h2');
  assert.equal(draftBlocks[0].pageId, 'page-r');

  // 5. Split pane responsive layout & narrow-screen auto-degrade
  const wide = computeSplitPaneLayout({
    containerWidth: 1200,
    preferredMapRatio: 0.6,
    minMapPx: 360,
    minDocPx: 380,
    dividerPx: 8,
  });
  assert.equal(wide.splitAllowed, true);
  assert.equal(wide.mapWidthPx + wide.docWidthPx + 8, 1200);
  assert.ok(wide.mapWidthPx >= 360 && wide.docWidthPx >= 380);

  const narrow = computeSplitPaneLayout({
    containerWidth: 680,
    preferredMapRatio: 0.6,
    minMapPx: 360,
    minDocPx: 380,
    dividerPx: 8,
  });
  assert.equal(narrow.splitAllowed, false);
  assert.equal(narrow.docWidthPx, 680);

  // 6. Undo snapshot link reconciliation
  const rec = reconcileLinksWithSnapshot(
    [
      {
        id: 'lk-alive',
        mindmapDocId: 'd1',
        sheetId: 's1',
        nodeId: 'c1',
        docPageId: 'page-c1',
        status: 'orphaned',
        wordCount: 42,
        preview: '恢复节点',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'lk-gone',
        mindmapDocId: 'd1',
        sheetId: 's1',
        nodeId: 'deleted-node-99',
        docPageId: 'page-99',
        status: 'active',
        wordCount: 15,
        preview: '已删除节点',
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    's1',
    snap
  );
  assert.deepEqual(
    rec.changed.filter((l) => l.status === 'active').map((l) => l.id),
    ['lk-alive']
  );
  assert.deepEqual(
    rec.changed.filter((l) => l.status === 'orphaned').map((l) => l.id),
    ['lk-gone']
  );

  // 7. groupMindMapLinkedPages: stable mindmapDocId grouping, duplicate title isolation, deleted skip & unassigned fallback
  const grouped = groupMindMapLinkedPages([
    {
      id: 'pg-a1',
      title: 'A-旧',
      isFavorite: false,
      isArchived: false,
      createdAt: 1,
      updatedAt: 100,
      properties: { mindmapSource: { mindmapDocId: 'mm-1', mindmapTitle: '同名导图', sheetId: 's1', nodeId: 'n1' } },
    },
    {
      id: 'pg-a2',
      title: 'A-新',
      isFavorite: false,
      isArchived: false,
      createdAt: 1,
      updatedAt: 300,
      properties: { mindmapSource: { mindmapDocId: 'mm-1', mindmapTitle: '同名导图', sheetId: 's1', nodeId: 'n2' } },
    },
    {
      id: 'pg-b1',
      title: 'B-另一张同名导图',
      isFavorite: false,
      isArchived: false,
      createdAt: 1,
      updatedAt: 200,
      properties: { mindmapSource: { mindmapDocId: 'mm-2', mindmapTitle: '同名导图', sheetId: 's1', nodeId: 'n1' } },
    },
    {
      id: 'pg-del',
      title: '已删除不入组',
      isFavorite: false,
      isArchived: false,
      isDeleted: true,
      createdAt: 1,
      updatedAt: 999,
      properties: { mindmapSource: { mindmapDocId: 'mm-3', mindmapTitle: '已删导图', sheetId: 's1', nodeId: 'n1' } },
    },
    {
      id: 'pg-legacy',
      title: '无来源兜底',
      isFavorite: false,
      isArchived: false,
      createdAt: 1,
      updatedAt: 50,
    },
  ]);
  assert.equal(grouped.length, 3, 'Must isolate distinct mindmapDocId even with identical titles, skip deleted, and group unassigned');
  assert.equal(grouped[0].groupKey, 'doc:mm-1');
  assert.deepEqual(grouped[0].pages.map((p) => p.id), ['pg-a2', 'pg-a1']);
  assert.equal(grouped[1].groupKey, 'doc:mm-2');
  assert.equal(grouped[2].groupKey, '__unassigned__');
  assert.equal(grouped[2].mindmapTitle, '');
});

await test('Crisp pixel-aligned viewport & rigid-group transform engine + Schema-Swap blind test', () => {
  // Positive: integer pixel alignment & 2D crisp transforms under default L1 policy
  assert.deepEqual(
    snapViewportOffset({ x: 94.37, y: 110.62 }, DEFAULT_MINDMAP_TRANSFORM_POLICY),
    { x: 94, y: 111 }
  );
  assert.equal(
    formatCrispViewportTransform({ x: 94.37, y: 110.38 }, 0.85, DEFAULT_MINDMAP_TRANSFORM_POLICY),
    'translate(94px, 110px) scale(0.85)'
  );
  assert.equal(
    formatCrispGroupTransform({ dx: 23.48, dy: 11.79 }, DEFAULT_MINDMAP_TRANSFORM_POLICY),
    'translate(23px, 12px)'
  );

  // Negative/boundary: -0, NaN, Infinity, non-positive zoom sanitized safely
  const zeroSnap = snapViewportOffset({ x: -0.2, y: Number.NaN }, DEFAULT_MINDMAP_TRANSFORM_POLICY);
  assert.equal(Object.is(zeroSnap.x, -0), false);
  assert.deepEqual(zeroSnap, { x: 0, y: 0 });
  assert.equal(
    formatCrispViewportTransform({ x: Number.POSITIVE_INFINITY, y: -0.1 }, 0, DEFAULT_MINDMAP_TRANSFORM_POLICY),
    'translate(0px, 0px) scale(1)'
  );

  // Blind Schema-Swap test: sub-pixel 3D compositing policy with zero L2 edits
  const blindSubpixel3dPolicy = { snapToIntegerPx: false, use2dTransform: false };
  assert.equal(
    formatCrispViewportTransform({ x: 12.5, y: 4.25 }, 1.2, blindSubpixel3dPolicy),
    'translate3d(12.5px, 4.25px, 0) scale(1.2)'
  );
  assert.equal(
    formatCrispGroupTransform({ dx: -3.5, dy: 7.25 }, blindSubpixel3dPolicy),
    'translate3d(-3.5px, 7.25px, 0)'
  );
});

await test('Central-node 100% viewport centering math + Xmind default polish invariants + Schema-Swap', () => {
  // Default viewport policy locks 100% central focus
  assert.equal(DEFAULT_MINDMAP_VIEWPORT_POLICY.defaultZoom, 1);
  assert.equal(DEFAULT_MINDMAP_VIEWPORT_POLICY.focusTarget, 'central');

  // Centered balanced central node around (0, 0) in 1120x760 viewport at 100%
  assert.deepEqual(
    computeCenterViewportOnRect({
      rect: { x: -86, y: -24, width: 172, height: 48 },
      viewport: { width: 1120, height: 760 },
      zoom: DEFAULT_MINDMAP_VIEWPORT_POLICY.defaultZoom,
      policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
    }),
    { x: 560, y: 380 }
  );

  // Off-origin node in Sheet 2 centers cleanly
  assert.deepEqual(
    computeCenterViewportOnRect({
      rect: { x: 240, y: 180, width: 160, height: 52 },
      viewport: { width: 1000, height: 700 },
      zoom: 1,
      policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
    }),
    { x: 180, y: 144 }
  );

  // Unmeasured viewport / NaN guard returns {0, 0} safely
  assert.deepEqual(
    computeCenterViewportOnRect({
      rect: { x: 100, y: 50, width: 140, height: 40 },
      viewport: { width: 0, height: 0 },
      zoom: 1,
      policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
    }),
    { x: 0, y: 0 }
  );

  // Blind Schema-Swap test: subpixel unrounded centering at zoom 1.5 with zero L2 changes
  const unroundedPolicy = { snapToIntegerPx: false, use2dTransform: false };
  assert.deepEqual(
    computeCenterViewportOnRect({
      rect: { x: 10, y: 20, width: 100, height: 40 },
      viewport: { width: 800, height: 600 },
      zoom: 1.5,
      policy: unroundedPolicy,
    }),
    { x: 400 - 60 * 1.5, y: 300 - 40 * 1.5 }
  );

  // Xmind default polish: classic skeleton tapered branches + clear 16 > 14 > 12 hierarchy & default sheet rainbow+tapered
  const classicSkel = MINDMAP_SKELETON_PRESETS.find((s) => s.id === 'classic');
  assert.equal(classicSkel?.taperedBranch, true);
  assert.equal(classicSkel?.roles.main?.shadow, true);
  assert.ok(
    (classicSkel?.roles.central?.fontSize ?? 0) > (classicSkel?.roles.main?.fontSize ?? 0) &&
      (classicSkel?.roles.main?.fontSize ?? 0) > (classicSkel?.roles.sub?.fontSize ?? 0)
  );
  const freshSheet = createDefaultMindMapSheet('Demo');
  assert.equal(freshSheet.taperedBranch, true);
  assert.equal(freshSheet.rainbowBranch, true);
});

await test('keyboardNavEngine: tall trees, org-down vertical axis, leaf safety, empty bootstrap & viewport reveal + Schema-Swap', () => {
  const tallRoot = {
    id: 'r',
    title: '软考中项',
    isRoot: true,
    children: [
      {
        id: 'b1',
        title: '分支主题 1',
        children: [
          { id: 'c11', title: '子分支 1.1' },
          { id: 'c12', title: '子分支 1.2' },
          { id: 'c13', title: '子分支 1.3' },
          { id: 'c14', title: '子分支 1.4' },
          { id: 'c15', title: '子分支 1.5' },
        ],
      },
      {
        id: 'b2',
        title: '分支主题 2',
        children: [{ id: 'c21', title: '子分支 2.1' }],
      },
      { id: 'b3', title: '分支主题 3' },
    ],
  };
  const tallLay = calculateFullDocumentLayout({ root: tallRoot, layout: 'right', rainbowBranch: true });

  const emptyRes = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'right',
    currentSelectedIds: [],
    anchorId: null,
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.equal(emptyRes.targetId, 'r');

  const fromRootRight = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'right',
    currentSelectedIds: ['r'],
    anchorId: 'r',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.ok(['b1', 'b2', 'b3'].includes(fromRootRight.targetId));

  const fromB1Left = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'left',
    currentSelectedIds: ['b1'],
    anchorId: 'b1',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.equal(fromB1Left.targetId, 'r', 'Tall branch ArrowLeft must always return to root parent');

  const fromB1Down = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'down',
    currentSelectedIds: ['b1'],
    anchorId: 'b1',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.equal(fromB1Down.targetId, 'b2');

  const fromC15Down = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'down',
    currentSelectedIds: ['c15'],
    anchorId: 'c15',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.equal(fromC15Down.targetId, 'c21');

  const fromLeafRight = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'right',
    currentSelectedIds: ['b3'],
    anchorId: 'b3',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.equal(fromLeafRight.targetId, null, 'Leaf outward key must not jump diagonally across unrelated branches');

  const shift1 = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'down',
    currentSelectedIds: ['b1'],
    anchorId: 'b1',
    currentId: 'b1',
    shiftKey: true,
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.deepEqual(shift1.nextSelectedIds, ['b1', 'b2']);
  const shift2 = resolveMindMapKeyboardNavigation({
    layouts: tallLay.layouts,
    direction: 'down',
    currentSelectedIds: shift1.nextSelectedIds,
    anchorId: shift1.nextAnchorId,
    currentId: shift1.targetId,
    shiftKey: true,
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.deepEqual(shift2.nextSelectedIds, ['b1', 'b2', 'b3']);

  const orgRoot = {
    id: 'or',
    title: '总监',
    isRoot: true,
    children: [
      { id: 'oa', title: '研发组' },
      { id: 'ob', title: '设计组' },
    ],
  };
  const orgLay = calculateFullDocumentLayout({ root: orgRoot, layout: 'org-down', rainbowBranch: true });
  const orgDown = resolveMindMapKeyboardNavigation({
    layouts: orgLay.layouts,
    direction: 'down',
    currentSelectedIds: ['or'],
    anchorId: 'or',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.ok(orgDown.targetId === 'oa' || orgDown.targetId === 'ob');
  const orgSib = resolveMindMapKeyboardNavigation({
    layouts: orgLay.layouts,
    direction: 'right',
    currentSelectedIds: ['oa'],
    anchorId: 'oa',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.equal(orgSib.targetId, 'ob');
  const orgParent = resolveMindMapKeyboardNavigation({
    layouts: orgLay.layouts,
    direction: 'up',
    currentSelectedIds: ['ob'],
    anchorId: 'ob',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  });
  assert.equal(orgParent.targetId, 'or');

  const strictPolicy = {
    viewportMarginPx: 48,
    allowCrossBranchCousinFallback: false,
    allowFloatingSpatialFallback: false,
    autoSelectRootWhenEmpty: false,
    spatialCorridorRatio: 0.5,
    spatialCrossAxisSlackPx: 20,
    horizontalSpatialSlackPx: 12,
    cousinPerpSlackPx: 80,
  };
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: tallLay.layouts,
      direction: 'right',
      currentSelectedIds: [],
      anchorId: null,
      policy: strictPolicy,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    null
  );
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: tallLay.layouts,
      direction: 'down',
      currentSelectedIds: ['c15'],
      anchorId: 'c15',
      policy: strictPolicy,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    null
  );

  // OrthoAudit Counter-Example 1: org-down with wide multi-child subtrees (300px+)
  const wideOrgRoot = {
    id: 'wor',
    title: '总部',
    isRoot: true,
    children: [
      {
        id: 'woa',
        title: '研发中心',
        children: [
          { id: 'woa1', title: '前端架构与基础设施平台组' },
          { id: 'woa2', title: '后端高并发与引擎优化团队' },
        ],
      },
      {
        id: 'wob',
        title: '设计中心',
        children: [
          { id: 'wob1', title: '视觉设计与动效规范团队' },
          { id: 'wob2', title: '交互体验与无障碍审计组' },
        ],
      },
    ],
  };
  const wideOrgLay = calculateFullDocumentLayout({ root: wideOrgRoot, layout: 'org-down', rainbowBranch: true });
  const wideOrgDown = resolveMindMapKeyboardNavigation({
    layouts: wideOrgLay.layouts,
    direction: 'down',
    currentSelectedIds: ['wor'],
    anchorId: 'wor',
    policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
    structureSpecs: MINDMAP_STRUCTURE_SPECS,
  });
  assert.ok(wideOrgDown.targetId === 'woa' || wideOrgDown.targetId === 'wob', 'org-down wide subtrees must allow ArrowDown from root');
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: wideOrgLay.layouts,
      direction: 'up',
      currentSelectedIds: ['woa'],
      anchorId: 'woa',
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    'wor',
    'org-down wide subtree ArrowUp must return to root'
  );

  // OrthoAudit Counter-Example 2: Tall 2-branch horizontal tree (ArrowDown must go b1 -> b2, never hijack to root)
  const makeChildren = (prefix, count) =>
    Array.from({ length: count }, (_, idx) => ({ id: `${prefix}-${idx}`, title: `${prefix} 节点 ${idx}` }));
  const twoTallRoot = {
    id: 'ttr',
    title: '根',
    isRoot: true,
    children: [
      { id: 'tt1', title: '上巨分支', children: makeChildren('u', 12) },
      { id: 'tt2', title: '下巨分支', children: makeChildren('d', 12) },
    ],
  };
  const twoTallLay = calculateFullDocumentLayout({ root: twoTallRoot, layout: 'right', rainbowBranch: true });
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: twoTallLay.layouts,
      direction: 'down',
      currentSelectedIds: ['tt1'],
      anchorId: 'tt1',
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    'tt2',
    'Tall 2-branch right tree ArrowDown must step from tt1 to sibling tt2 instead of jumping back to root'
  );

  // OrthoAudit Counter-Example 3: timeline-h alternating top/bottom children must remain reachable across spine sides
  const tl2Lay = calculateFullDocumentLayout({
    root: {
      id: 'tl2r',
      title: '双期路线',
      isRoot: true,
      children: [
        { id: 'tl2_1', title: 'Q1 上方' },
        { id: 'tl2_2', title: 'Q2 下方' },
      ],
    },
    layout: 'timeline-h',
    rainbowBranch: true,
  });
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: tl2Lay.layouts,
      direction: 'right',
      currentSelectedIds: ['tl2_1'],
      anchorId: 'tl2_1',
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    'tl2_2'
  );
  const tlRoot = {
    id: 'tlr',
    title: '路线',
    isRoot: true,
    children: [
      { id: 'tl1', title: 'Q1 上方' },
      { id: 'tl2', title: 'Q2 下方' },
      { id: 'tl3', title: 'Q3 上方' },
    ],
  };
  const tlLay = calculateFullDocumentLayout({ root: tlRoot, layout: 'timeline-h', rainbowBranch: true });
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: tlLay.layouts,
      direction: 'right',
      currentSelectedIds: ['tl1'],
      anchorId: 'tl1',
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    'tl3'
  );
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: tlLay.layouts,
      direction: 'down',
      currentSelectedIds: ['tl1'],
      anchorId: 'tl1',
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    'tl2'
  );

  // OrthoAudit Counter-Example 4: tree-right with wide parent & mixed child widths (ArrowDown + Shift+ArrowDown + ArrowUp)
  const treeRoot = {
    id: 'trr',
    title: '这是一个非常宽的树形父主题标题示例用于测试中心偏移',
    isRoot: true,
    children: [
      { id: 'tr1', title: '短子' },
      { id: 'tr2', title: '这是一个与父节点等宽甚至更宽的树形子主题节点' },
    ],
  };
  const treeLay = calculateFullDocumentLayout({ root: treeRoot, layout: 'tree-right', rainbowBranch: true });
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: treeLay.layouts,
      direction: 'down',
      currentSelectedIds: ['tr1'],
      anchorId: 'tr1',
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    'tr2'
  );
  assert.deepEqual(
    resolveMindMapKeyboardNavigation({
      layouts: treeLay.layouts,
      direction: 'down',
      currentSelectedIds: ['tr1'],
      anchorId: 'tr1',
      shiftKey: true,
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).nextSelectedIds,
    ['tr1', 'tr2']
  );

  // OrthoAudit Counter-Example 5: matrix 2D grid Shift+ArrowRight stays in row 0 instead of slicing across rows
  const matrixRoot = {
    id: 'mxr',
    title: '矩阵',
    isRoot: true,
    children: [
      { id: 'm00', title: 'R0C0' },
      { id: 'm01', title: 'R0C1' },
      { id: 'm10', title: 'R1C0' },
      { id: 'm11', title: 'R1C1' },
    ],
  };
  const matrixLay = calculateFullDocumentLayout({ root: matrixRoot, layout: 'matrix', rainbowBranch: true });
  assert.deepEqual(
    resolveMindMapKeyboardNavigation({
      layouts: matrixLay.layouts,
      direction: 'right',
      currentSelectedIds: ['m00'],
      anchorId: 'm00',
      shiftKey: true,
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).nextSelectedIds,
    ['m00', 'm01']
  );

  // OrthoAudit Counter-Example 6: Stale anchorId/currentId when currentSelectedIds is empty bootstraps root cleanly
  assert.equal(
    resolveMindMapKeyboardNavigation({
      layouts: tallLay.layouts,
      direction: 'down',
      currentSelectedIds: [],
      anchorId: 'b2',
      currentId: 'b2',
      shiftKey: true,
      policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
      structureSpecs: MINDMAP_STRUCTURE_SPECS,
    }).targetId,
    'r'
  );

  const offscreenReveal = computePanToRevealRect({
    rect: { x: 1100, y: 50, width: 120, height: 40 },
    pan: { x: 0, y: 0 },
    viewport: { width: 900, height: 700 },
    zoom: 1,
    marginPx: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY.viewportMarginPx,
    policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
  });
  assert.equal(offscreenReveal.changed, true);
  assert.equal(offscreenReveal.pan.x, -(1220 - (900 - 48)));
  assert.equal(offscreenReveal.pan.y, 0);
  const secondReveal = computePanToRevealRect({
    rect: { x: 1100, y: 50, width: 120, height: 40 },
    pan: offscreenReveal.pan,
    viewport: { width: 900, height: 700 },
    zoom: 1,
    marginPx: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY.viewportMarginPx,
    policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
  });
  assert.equal(secondReveal.changed, false);
});

await test('Xmind Drag-Merge Preview Geometry: inside/before/after/detach + Schema-Swap blind test', async () => {
  const dragged = { x: 40, y: 40, width: 120, height: 32 };
  const target = { x: 300, y: 200, width: 140, height: 36 };
  const parent = { x: 60, y: 180, width: 120, height: 40 };

  // 1. Right-branch inside merge
  const insideRight = computeDragPreviewGeometry({
    draggedRect: dragged,
    targetRect: target,
    zone: 'inside',
    isLeftBranch: false,
    cursorCanvas: { x: 370, y: 218 },
  });
  assert.ok(insideRight);
  assert.equal(insideRight.mode, 'inside');
  assert.equal(insideRight.ghostRect.x, target.x + target.width + DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY.childOffsetX);
  assert.ok(insideRight.curvePath?.startsWith('M ') && insideRight.curvePath.includes(' C '));
  assert.equal(insideRight.slotLine, null);
  assert.equal(insideRight.anchorPoint?.x, target.x + target.width);

  // 2. Root target adapts left/right side based on cursorCanvas.x
  const insideRootLeft = computeDragPreviewGeometry({
    draggedRect: dragged,
    targetRect: target,
    zone: 'inside',
    isTargetRoot: true,
    cursorCanvas: { x: 310, y: 218 },
  });
  assert.ok(insideRootLeft && insideRootLeft.ghostRect.x + insideRootLeft.ghostRect.width < target.x);

  // 3. Sibling 'before' reorder emits both parent Bezier curve & sibling slot bar
  const beforeSib = computeDragPreviewGeometry({
    draggedRect: dragged,
    targetRect: target,
    parentRect: parent,
    zone: 'before',
    isLeftBranch: false,
  });
  assert.ok(beforeSib);
  assert.equal(beforeSib.mode, 'before');
  assert.ok(beforeSib.slotLine && beforeSib.slotLine.y1 === target.y - DEFAULT_MINDMAP_DRAG_PREVIEW_POLICY.slotGapY);
  assert.ok(beforeSib.curvePath?.startsWith(`M ${(parent.x + parent.width).toFixed(1)} `));

  // 4. Detach mode emits ghost at detachPos with null curvePath and null slotLine
  const detached = computeDragPreviewGeometry({
    draggedRect: dragged,
    targetRect: null,
    zone: null,
    detachPos: { x: 520, y: 410 },
  });
  assert.ok(detached);
  assert.equal(detached.mode, 'detach');
  assert.equal(detached.ghostRect.x, 520);
  assert.equal(detached.ghostRect.y, 410);
  assert.equal(detached.curvePath, null);
  assert.equal(detached.slotLine, null);

  // 5. Negative: neither target nor detachPos returns null
  assert.equal(
    computeDragPreviewGeometry({ draggedRect: dragged, targetRect: null, zone: null, detachPos: null }),
    null
  );

  // 6. Schema-Swap Blind Test: custom orthogonal L1 policy overrides offsets, bounds, bias & colors
  const customPolicy = {
    childOffsetX: 80,
    slotGapY: 28,
    curveTension: 0.4,
    ghostMinWidth: 160,
    ghostMaxWidth: 300,
    ghostMinHeight: 16,
    ghostHeight: 20,
    cursorBiasFactor: 0.5,
    maxCursorBiasY: 40,
    colors: { inside: '#111111', before: '#222222', after: '#333333', detach: '#444444' },
  };
  const customRes = computeDragPreviewGeometry({
    draggedRect: { x: 0, y: 0, width: 90, height: 30 },
    targetRect: target,
    zone: 'inside',
    cursorCanvas: { x: 400, y: target.y + target.height / 2 + 120 },
    policy: customPolicy,
  });
  assert.ok(customRes);
  assert.equal(customRes.ghostRect.width, 160);
  assert.equal(customRes.ghostRect.height, 20);
  assert.equal(customRes.ghostRect.x, target.x + target.width + 80);
  assert.equal(customRes.accentColor, '#111111');
});

// --- Node text wrapping / width policy / note height (MM-01..05) ---
{
  const leaf = (title, extra = {}) => ({ id: 'n1', title, style: {}, children: [], ...extra });
  const longTitle = '字'.repeat(120);
  const oneLineH = getNodeDimensions(2, '短标题', leaf('短标题')).height;
  const longAuto = getNodeDimensions(2, longTitle, leaf(longTitle));
  assert.ok(longAuto.width <= DEFAULT_NODE_WIDTH_POLICY.defaultMaxWidth, 'natural width capped by policy');
  assert.ok(longAuto.height > oneLineH, 'long title wraps to multiple lines and grows height');
  const explicit = getNodeDimensions(2, '第一行\n第二行\n第三行', leaf('第一行\n第二行\n第三行'));
  assert.ok(explicit.height > oneLineH, 'explicit line breaks increase height');
  const narrowProbe = { ...leaf(longTitle), style: { fixedWidth: 200 } };
  const narrow = getNodeDimensions(2, longTitle, narrowProbe);
  assert.equal(narrow.width, 200);
  assert.ok(narrow.height > longAuto.height, 'narrower fixed width wraps to more lines');
  const wideProbe = { ...leaf(longTitle), style: { fixedWidth: 500 } };
  const wide = getNodeDimensions(2, longTitle, wideProbe);
  assert.equal(wide.width, 500);
  assert.ok(wide.height < narrow.height, 'wider fixed width wraps to fewer lines');
  assert.equal(estimateTextWidth('字'.repeat(10), 12, false) > 0, true);
  // Clamp policy: min/max/rounding/invalid
  assert.equal(clampTopicFixedWidth(9000), DEFAULT_NODE_WIDTH_POLICY.maxFixedWidth);
  assert.equal(clampTopicFixedWidth(10), DEFAULT_NODE_WIDTH_POLICY.minFixedWidth);
  assert.equal(clampTopicFixedWidth(undefined), undefined);
  assert.equal(clampTopicFixedWidth(Number.NaN), undefined);
  // Note height derived from content, not a flat allowance
  const noteNode = leaf('标题', { note: Array(12).fill('备注行内容').join('\n') });
  const withNote = getNodeDimensions(2, '标题', noteNode, { expandAllNotes: true });
  const withoutNote = getNodeDimensions(2, '标题', noteNode, { expandAllNotes: false });
  assert.ok(withNote.height > withoutNote.height + 34, 'expanded note height exceeds the old flat 34px allowance');
  // MM-05 regression: short title + long note lines. The node must widen
  // to fit the note (capped by policy) and height must be measured at the
  // FINAL width -- the old ceiling estimate overflowed narrow cards.
  const longNote = Array(12).fill('鉴于项目长周期推进与多方协作细节繁杂，需要提前梳理全部注意事项').join('\n');
  const regNode = leaf('子分支', { note: longNote });
  const regOn = getNodeDimensions(2, '子分支', regNode, { expandAllNotes: true });
  const regOff = getNodeDimensions(2, '子分支', regNode, { expandAllNotes: false });
  assert.ok(regOn.width > regOff.width, 'expanded note widens a short-title node instead of overflowing it');
  assert.ok(regOn.width > 300, 'expanded note node is wide enough to hold its lines');
  assert.ok(regOn.height > regOff.height + 100, 'expanded note height is measured at final width');
  const regFixed = getNodeDimensions(2, '子分支', { ...regNode, style: { fixedWidth: 200 } }, { expandAllNotes: true });
  assert.equal(regFixed.width, 200);
  assert.ok(regFixed.height > regOn.height, 'fixed narrow width wraps expanded note to more lines');
  passed += 1;
  console.log('PASS: node wrapping, width policy clamp and note-height derivation (MM-01..05)');
}

// --- Global font scale (display factor, stored sizes untouched) ---
{
  const leaf = (title, extra = {}) => ({ id: 'fs1', title, style: {}, children: [], ...extra });
  const probe = leaf('全局字号缩放探针标题');
  const base = getNodeDimensions(2, probe.title, probe);
  const scale1 = getNodeDimensions(2, probe.title, probe, { fontScale: 1 });
  assert.equal(scale1.width, base.width, 'scale 1 equals no-scale width (regression)');
  assert.equal(scale1.height, base.height, 'scale 1 equals no-scale height (regression)');
  const big = getNodeDimensions(2, probe.title, probe, { fontScale: 1.5 });
  assert.ok(big.width > base.width, 'scale 1.5 widens measured node');
  assert.ok(big.height > base.height, 'scale 1.5 grows measured height');
  const small = getNodeDimensions(2, probe.title, probe, { fontScale: 0.7 });
  assert.ok(small.width < base.width, 'scale 0.7 narrows measured node');
  assert.equal(clampFontScale(3), DEFAULT_NODE_FONT_SCALE_POLICY.maxScale, 'over-max clamped');
  assert.equal(clampFontScale(0.2), DEFAULT_NODE_FONT_SCALE_POLICY.minScale, 'under-min clamped');
  assert.equal(clampFontScale(undefined), 1, 'absent scale ≡ 1');
  assert.equal(clampFontScale(Number.NaN), 1, 'NaN scale ≡ 1');
  const invScale = getNodeDimensions(2, probe.title, probe, { fontScale: Number.NaN });
  assert.equal(invScale.width, base.width, 'invalid scale measures as 1');
  const overScale = getNodeDimensions(2, probe.title, probe, { fontScale: 9 });
  const maxScale = getNodeDimensions(2, probe.title, probe, { fontScale: DEFAULT_NODE_FONT_SCALE_POLICY.maxScale });
  assert.equal(overScale.width, maxScale.width, 'over-max scale measures as policy max');
  assert.equal(overScale.height, maxScale.height, 'over-max scale height measures as policy max');
  const stored = getNodeDimensions(2, probe.title, { ...probe, style: { fontSize: 20 } }, { fontScale: 0.5 });
  const atMin = getNodeDimensions(2, probe.title, { ...probe, style: { fontSize: 20 } }, { fontScale: DEFAULT_NODE_FONT_SCALE_POLICY.minScale });
  assert.equal(stored.width, atMin.width, 'stored size still drives the product (ratio preserved)');
  passed += 1;
  console.log('PASS: global font scale multiplies measured size, clamps to policy, invalid ≡ 1');
  // Full-document path (canvas entry): the same factor must reach
  // getNodeDimensions through calculateFullDocumentLayout, under either
  // the doc-field key or the layout-option key.
  const titledNode = (id, title) => ({ id, title, style: {}, children: [] });
  const docRoot = {
    ...titledNode('fs-root', '全局字号全文档探针根节点'),
    isRoot: true,
    children: [titledNode('fs-leaf', '全文档探针叶子节点标题文字')],
  };
  const docBase = calculateFullDocumentLayout({ root: docRoot, layout: 'right' });
  const docScaled = calculateFullDocumentLayout({ root: docRoot, layout: 'right', globalFontScale: 1.5 });
  const docScaledOpt = calculateFullDocumentLayout({ root: docRoot, layout: 'right', fontScale: 1.5 });
  const leafW = (res, id) => res.layouts.find((l) => l.node.id === id)?.width ?? 0;
  assert.ok(leafW(docScaled, 'fs-leaf') > leafW(docBase, 'fs-leaf'), 'full-document layout honors globalFontScale');
  assert.equal(leafW(docScaledOpt, 'fs-leaf'), leafW(docScaled, 'fs-leaf'), 'layout-option fontScale matches doc-field scale');
  assert.equal(leafW(docScaledOpt, 'fs-root'), leafW(docScaled, 'fs-root'), 'root node also scaled via full-document path');
}

console.log(`ALL_MINDMAP_ENGINE_TESTS_PASSED (${passed} tests)`);
