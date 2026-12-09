#!/usr/bin/env node
/**
 * L2 Unit Tests: MindMap Capability Graph Engine & Atomic Batch Command Executor.
 * Includes >=30% negative/boundary tests (invalid op rejection, atomic rollback, root delete guard).
 */

import assert from 'node:assert/strict';
import { INITIAL_MINDMAP, DEFAULT_PARTITION_ID } from '../src/types/mindmap.ts';
import { createDefaultMindMapSheet } from '../src/components/mindmap/catalogs.ts';
import { MINDMAP_STICKERS } from '../src/components/mindmap/stickerCatalog.ts';
import {
  computeContrastRatio,
  generateSmartColorTheme,
} from '../src/components/mindmap/smartColorEngine.ts';
import {
  buildHighFidelitySvg,
  exportDocumentToXmindBytes,
  importXmindBytesToDocument,
} from '../src/components/mindmap/xmindCodec.ts';
import {
  exportSheetToCsvTasks,
  exportSheetToDocxBytes,
  exportSheetToPptxBytes,
  freemindXmlToTree,
  mermaidMindmapToTree,
  treeToMermaidMindmap,
} from '../src/components/mindmap/richExportCodec.ts';
import { decodeZip } from '../src/components/mindmap/zipCodec.ts';
import {
  BRANCH_STYLE_ALIAS_MAP,
  enhanceMindMapValidationError,
  normalizeBatchOps,
  normalizeSheetDesignPatch,
  SHAPE_ALIAS_MAP,
  STRUCTURE_ALIAS_MAP,
  suggestClosestTools,
  validateSheetDesignPatch,
} from '../mcp-server/normalizer.ts';
import { MINDMAP_STRUCTURE_SPECS } from '../src/components/mindmap/catalogs.ts';
import { XMIND_NODE_SHAPES } from '../src/components/mindmap/styleEngine.ts';
import { BRANCH_STYLE_SPECS } from '../src/components/mindmap/themeCatalog.ts';
import { MINDMAP_CAPABILITY_GRAPH } from '../src/components/mindmap/mindmapCapabilityGraph.ts';
import {
  buildCapabilityCatalogBundle,
  discoverCapabilities,
  explainCapability,
  exportCapabilityGraphAsMindMap,
  getCapabilityOverview,
  validateBatchOps,
} from '../src/components/mindmap/capabilityGraphEngine.ts';
import {
  analyzeMindMapHealth,
  applySheetDesignPatch,
  autoBalanceMainBranches,
  computeDocumentDiff,
  countSubtreeNodes,
  executeMindMapBatchOps,
  executeWorkspaceMutation,
  generateTocSheet,
  renderCompactOutline,
  resolveSemanticNodeSelector,
  sortNodeChildren,
  stripHeavyNodePayload,
} from '../src/components/mindmap/mindmapCommandExecutor.ts';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

function makeTestSheet() {
  return createDefaultMindMapSheet('测试画布', JSON.parse(JSON.stringify(INITIAL_MINDMAP)));
}

console.log('[test-capability-graph-and-executor] Running L2 tests...');

test('Capability Graph overview covers 12 domains and 29+ operations', () => {
  const ov = getCapabilityOverview(MINDMAP_CAPABILITY_GRAPH);
  assert.equal(ov.domains.length, 12);
  assert.ok(ov.totalOperations >= 29);
  assert.ok(ov.totalRecipes >= 4);
});

test('discoverCapabilities matches CJK + Latin intent and expands transitive requires', () => {
  const res = discoverCapabilities(
    MINDMAP_CAPABILITY_GRAPH,
    '重构分支 中文编号 纸感主题 外框 看图',
  );
  assert.ok(res.matchedOperations.length >= 3);
  assert.ok(res.prerequisiteChain.length >= 1);
  assert.ok(Object.keys(res.referencedCatalogs).length >= 1);
  assert.ok(res.matchedRecipes.length >= 1);
});

test('explainCapability returns operation detail and returns found:false for unknown ID (negative)', () => {
  const op = explainCapability(MINDMAP_CAPABILITY_GRAPH, 'overlay.upsert_boundary');
  assert.equal(op.found, true);
  assert.equal(op.kind, 'operation');
  const recipe = explainCapability(
    MINDMAP_CAPABILITY_GRAPH,
    'recipe.deep_restructure_and_polish',
  );
  assert.equal(recipe.found, true);
  assert.equal(recipe.kind, 'recipe');
  const missing = explainCapability(MINDMAP_CAPABILITY_GRAPH, 'nonexistent.op.id');
  assert.equal(missing.found, false);
});

test('exportCapabilityGraphAsMindMap builds valid navigable MindMapNode tree', () => {
  const root = exportCapabilityGraphAsMindMap(MINDMAP_CAPABILITY_GRAPH);
  assert.equal(root.isRoot, true);
  assert.equal(root.children?.length, 12);
  assert.ok(countSubtreeNodes(root) > 35);
});

test('validateBatchOps rejects empty/malformed/unknown ops (negative)', () => {
  assert.equal(validateBatchOps([]).valid, false);
  assert.equal(validateBatchOps([{ type: 'bogus_op_type' }]).valid, false);
  assert.equal(validateBatchOps([{ type: 'add_subtree', parentId: '', nodes: [] }]).valid, false);
  assert.equal(
    validateBatchOps([
      { type: 'add_subtree', parentId: 'root-mindmap-topic', nodes: [{ title: '合法子节点' }] },
    ]).valid,
    true,
  );
});

test('executeMindMapBatchOps executes complex multi-op transaction atomically', () => {
  const sheet = makeTestSheet();
  const res = executeMindMapBatchOps(sheet, [
    {
      type: 'add_subtree',
      parentId: 'branch-topic-1',
      nodes: [
        {
          title: '原子新增节点 A',
          markers: ['p0'],
          todo: { checked: false },
          children: [{ title: '叶子 A1' }],
        },
      ],
    },
    {
      type: 'set_numbering',
      targetId: 'root-mindmap-topic',
      scope: 'children',
      numbering: { pattern: 'chinese', tiered: true, gap: 6 },
    },
    {
      type: 'upsert_boundary',
      hostNodeId: 'root-mindmap-topic',
      boundary: { rangeType: 'children', rangeStart: 0, rangeEnd: 1, title: '核心区', shape: 'cloud' },
    },
    {
      type: 'upsert_relationship',
      relationship: {
        sourceId: 'sub-topic-1-1',
        targetId: 'sub-topic-2-1',
        label: '依赖',
        style: 'curve',
      },
    },
  ]);

  assert.equal(res.ok, true);
  assert.equal(res.appliedCount, 4);
  assert.equal(res.createdNodeIds.length, 2);
  assert.equal(res.sheet.root.numbering?.pattern, 'chinese');
  assert.equal(res.sheet.root.numbering?.gap, 6);
  assert.equal(res.sheet.root.boundaries?.length, 1);
  assert.equal(res.sheet.relationships?.length, 1);
});

test('executeMindMapBatchOps rolls back completely on mid-batch error & guards root deletion (negative)', () => {
  const sheet = makeTestSheet();
  const beforeCount = countSubtreeNodes(sheet.root);
  const res = executeMindMapBatchOps(sheet, [
    {
      type: 'add_subtree',
      parentId: 'branch-topic-1',
      nodes: [{ title: '临时节点' }],
    },
    {
      type: 'delete_nodes',
      nodeIds: ['root-mindmap-topic'],
    },
  ]);
  assert.equal(res.ok, false);
  assert.ok(Boolean(res.error));
  // Original sheet must remain untouched
  assert.equal(countSubtreeNodes(sheet.root), beforeCount);
});

test('executeMindMapBatchOps rolls back on missing target node ID (negative)', () => {
  const sheet = makeTestSheet();
  const res = executeMindMapBatchOps(sheet, [
    { type: 'update_node', nodeId: 'does-not-exist-999', title: 'Should Fail' },
  ]);
  assert.equal(res.ok, false);
});

test('sortNodeChildren, autoBalanceMainBranches, generateTocSheet & analyzeMindMapHealth', () => {
  const sheet = makeTestSheet();
  const root = sheet.root;
  root.children[0].markers = ['p2'];
  root.children[1].markers = ['p0'];
  root.children[2].markers = ['p1'];

  const sortedSnap = sortNodeChildren(
    { root, floatingTopics: [], relationships: [], zones: [] },
    root.id,
    'priority',
  );
  assert.equal(sortedSnap.root.children[0].id, 'branch-topic-2');
  assert.equal(sortedSnap.root.children[1].id, 'branch-topic-3');
  assert.equal(sortedSnap.root.children[2].id, 'branch-topic-1');

  const balanced = autoBalanceMainBranches(sortedSnap);
  assert.equal(balanced.root.children.length, 3);

  const doc = {
    id: 'doc-1',
    partitionId: DEFAULT_PARTITION_ID,
    title: '多画布文档',
    root: sheet.root,
    sheets: [sheet, createDefaultMindMapSheet('画布 2')],
    activeSheetId: sheet.id,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  const withToc = generateTocSheet(doc);
  assert.equal(withToc.sheets.length, 3);
  assert.equal(withToc.sheets[0].title, '目录画布');
  assert.equal(withToc.sheets[0].root.children.length, 2);

  const health = analyzeMindMapHealth(sheet);
  assert.equal(health.totalNodes, countSubtreeNodes(sheet.root));
  assert.ok(health.maxDepth >= 2);
});

test('resolveSemanticNodeSelector, applySheetDesignPatch, renderCompactOutline, stripHeavyNodePayload & computeDocumentDiff', () => {
  const sheet = makeTestSheet();
  const depth1 = resolveSemanticNodeSelector(sheet, { depth: 1 });
  assert.equal(depth1.length, 3);

  const styledSheet = applySheetDesignPatch(sheet, {
    layout: 'both',
    skeletonId: 'logic-underline',
    themeId: 'paper-ivory',
    taperedBranch: true,
  });
  assert.equal(styledSheet.layout, 'both');
  assert.equal(styledSheet.themeId, 'paper-ivory');

  const outline = renderCompactOutline(styledSheet);
  assert.ok(outline.includes('[root-mindmap-topic]'));
  assert.ok(outline.includes('[branch-topic-1]'));

  const nodeWithImg = {
    ...JSON.parse(JSON.stringify(sheet.root)),
    image: { dataUrl: 'data:image/png;base64,' + 'A'.repeat(2000), width: 100, height: 80, name: 'x.png' },
  };
  const stripped = stripHeavyNodePayload(nodeWithImg);
  assert.equal(stripped.image.dataUrl, undefined);

  const prevDoc = {
    id: 'd1',
    partitionId: DEFAULT_PARTITION_ID,
    title: 'A',
    root: sheet.root,
    sheets: [sheet],
    activeSheetId: sheet.id,
    createdAt: 1,
    updatedAt: 1,
  };
  const nextSheet = executeMindMapBatchOps(sheet, [
    { type: 'add_subtree', parentId: 'branch-topic-3', nodes: [{ title: '新增叶子' }] },
    { type: 'update_node', nodeId: 'branch-topic-1', title: '分支主题 1 已改名' },
  ]).sheet;
  const nextDoc = { ...prevDoc, root: nextSheet.root, sheets: [nextSheet] };
  const diff = computeDocumentDiff(prevDoc, nextDoc);
  assert.equal(diff.addedNodeIds.length, 1);
  assert.equal(diff.modifiedNodes.length, 1);
  assert.equal(diff.removedNodeIds.length, 0);
});

test('executeWorkspaceMutation creates, renames, soft-deletes, and restores document', () => {
  const base = {
    partitions: [{ id: DEFAULT_PARTITION_ID, name: '全部导图', createdAt: 1, isDefault: true }],
    documents: [],
    activePartitionId: DEFAULT_PARTITION_ID,
    activeDocumentId: null,
  };
  const c = executeWorkspaceMutation(base, { action: 'create_document', title: '架构图' });
  assert.equal(c.ok, true);
  assert.equal(c.storage.documents.length, 1);
  const docId = c.createdId;
  const r = executeWorkspaceMutation(c.storage, { action: 'rename_document', docId, title: '架构图 V2' });
  assert.equal(r.storage.documents[0].title, '架构图 V2');
  const d = executeWorkspaceMutation(r.storage, { action: 'soft_delete_document', docId });
  assert.equal(d.storage.documents[0].isDeleted, true);
  const u = executeWorkspaceMutation(d.storage, { action: 'restore_document', docId });
  assert.equal(u.storage.documents[0].isDeleted, false);
});

test('Wave 2: smartColorEngine generates WCAG-AA light & dark themes and rejects invalid hex (negative)', () => {
  const light = generateSmartColorTheme({ seedColor: '#0D9488', surfaceMode: 'light', label: '青瓷浅' });
  const dark = generateSmartColorTheme({ seedColor: '#3B82F6', surfaceMode: 'dark', label: '星海深' });
  assert.equal(light.surfaceMode, 'light');
  assert.equal(dark.surfaceMode, 'dark');
  assert.ok(computeContrastRatio(light.roleOverrides.central.background, light.roleOverrides.central.color) >= 4.5);
  assert.ok(computeContrastRatio(light.roleOverrides.main.background, light.roleOverrides.main.color) >= 4.5);
  assert.ok(computeContrastRatio(dark.roleOverrides.central.background, dark.roleOverrides.central.color) >= 4.5);
  assert.ok(computeContrastRatio(dark.roleOverrides.sub.background, dark.roleOverrides.sub.color) >= 4.5);
  assert.ok(light.roleOverrides.boundary.background.startsWith('rgba('));
  assert.ok(dark.roleOverrides.boundary.background.startsWith('rgba('));
  assert.throws(() => generateSmartColorTheme({ seedColor: 'not-a-color', surfaceMode: 'dark' }));
});

await test('Wave 2: 16 vector stickers + 8 new shapes render in SVG and round-trip via .xmind', async () => {
  assert.equal(MINDMAP_STICKERS.length, 16);
  const sheet = makeTestSheet();
  sheet.root.sticker = 'stk-rocket';
  sheet.root.localPath = 'D:\\Specs\\design.pdf';
  sheet.root.crossSheetLink = { sheetId: 'sheet-2', nodeId: 'root-2' };
  const newShapes = ['star', 'heart', 'shield', 'document', 'multi-doc', 'waterdrop', 'quote', 'curly-box'];
  sheet.root.children = newShapes.map((shape, idx) => ({
    id: `shape-${idx}`,
    title: `造型 ${shape}`,
    style: { shape },
    sticker: idx === 0 ? 'stk-target' : undefined,
  }));
  const svgRes = buildHighFidelitySvg({ sheet });
  assert.ok(svgRes.svg.includes('data-svg-sticker="stk-rocket"'));
  assert.ok(svgRes.svg.includes('data-svg-sticker="stk-target"'));
  const doc = {
    id: 'doc-w2',
    partitionId: DEFAULT_PARTITION_ID,
    title: 'Wave2 Roundtrip',
    root: sheet.root,
    sheets: [sheet],
    activeSheetId: sheet.id,
    createdAt: 1,
    updatedAt: 1,
  };
  const bytes = await exportDocumentToXmindBytes(doc);
  const imported = await importXmindBytesToDocument(bytes, 'fallback');
  assert.equal(imported.ok, true);
  const rtRoot = imported.value.sheets[0].root;
  assert.equal(rtRoot.sticker, 'stk-rocket');
  assert.equal(rtRoot.localPath, 'D:\\Specs\\design.pdf');
  assert.equal(rtRoot.crossSheetLink?.sheetId, 'sheet-2');
  for (let i = 0; i < newShapes.length; i += 1) {
    assert.equal(rtRoot.children[i].style?.shape, newShapes[i]);
  }
});

await test('Wave 3: OOXML .docx & .pptx generate valid PKZIP packages with ECMA-376 theme/rels & XML 1.0 sanitization', async () => {
  const sheet = makeTestSheet();
  sheet.root.labels = ['战略'];
  sheet.root.children[0].note = '第一阶段设计备注\u0000\u000B\n第二行备注';
  sheet.root.children[0].task = { status: 'doing', priority: 1, progress: 60, assignee: 'Alice' };

  const docxBytes = await exportSheetToDocxBytes(sheet, '架构规划\u0007');
  const docxDecoded = await decodeZip(docxBytes);
  assert.equal(docxDecoded.ok, true);
  const docxMap = docxDecoded.entries;
  assert.ok(docxMap.has('[Content_Types].xml'));
  assert.ok(docxMap.has('word/document.xml'));
  const docXml = new TextDecoder().decode(docxMap.get('word/document.xml'));
  assert.ok(docXml.includes('架构规划') && docXml.includes('战略') && docXml.includes('第一阶段设计备注') && docXml.includes('Alice'));
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(docXml), 'XML 1.0 illegal control chars must be stripped');
  const stylesXml = new TextDecoder().decode(docxMap.get('word/styles.xml'));
  assert.ok(stylesXml.includes('w:styleId="Normal"'));

  const pptxBytes = await exportSheetToPptxBytes(sheet, '年度汇报\n副标题\u0008');
  const pptxDecoded = await decodeZip(pptxBytes);
  assert.equal(pptxDecoded.ok, true);
  const pptxMap = pptxDecoded.entries;
  assert.ok(pptxMap.has('[Content_Types].xml'));
  assert.ok(pptxMap.has('ppt/presentation.xml'));
  assert.ok(pptxMap.has('ppt/theme/theme1.xml'));
  assert.ok(pptxMap.has('ppt/slideLayouts/_rels/slideLayout1.xml.rels'));
  assert.ok(pptxMap.has('ppt/slides/slide1.xml'));
  const masterXml = new TextDecoder().decode(pptxMap.get('ppt/slideMasters/slideMaster1.xml'));
  assert.ok(masterXml.includes('<p:clrMap '));
  const slide1Xml = new TextDecoder().decode(pptxMap.get('ppt/slides/slide1.xml'));
  assert.ok(slide1Xml.includes('年度汇报') && slide1Xml.includes('副标题'));
  assert.ok(!slide1Xml.includes('\u0008') && !/<a:t>[^<]*\n/.test(slide1Xml), 'PPTX <a:t> must not contain raw newlines or control chars');
});

await test('Wave 3: Excel BOM CSV (with leading-space formula guard), Mermaid edge cases & FreeMind linear XML scanner', async () => {
  const sheet = makeTestSheet();
  sheet.root.children[0].title = '  =CMD()危险公式';
  sheet.root.children[1].title = '-42.5';
  sheet.root.children[0].task = { status: 'doing', priority: 1, progress: 50 };
  const csv = exportSheetToCsvTasks(sheet);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM for Excel');
  assert.ok(csv.includes("'  =CMD()危险公式"), 'Leading-whitespace formula injection must be neutralized');
  assert.ok(csv.includes(',-42.5,'), 'Plain signed numbers must remain unquoted');

  const mmdSheet = makeTestSheet();
  mmdSheet.root.children[0].title = '%% 注释风格标题';
  const mmd = treeToMermaidMindmap(mmdSheet.root);
  assert.ok(mmd.startsWith('mindmap\n'));
  const parsedMmd = mermaidMindmapToTree(mmd);
  assert.equal(parsedMmd.ok, true);
  assert.equal(parsedMmd.value.title, '中心主题');
  assert.equal(parsedMmd.value.children.length, 3);
  assert.equal(parsedMmd.value.children[0].title, '%% 注释风格标题');
  const parsedBangAndQuoted = mermaidMindmapToTree('mindmap\n  root(("主标题 (2026)"))\n    ))紧急告警((\n    id["方括号引号"]');
  assert.equal(parsedBangAndQuoted.ok, true);
  assert.equal(parsedBangAndQuoted.value.title, '主标题 (2026)');
  assert.equal(parsedBangAndQuoted.value.children[0].title, '紧急告警');
  assert.equal(parsedBangAndQuoted.value.children[1].title, '方括号引号');
  assert.equal(mermaidMindmapToTree('   %% empty comment only\n').ok, false);

  const mmXml = `<map version="1.0.1"><node ID="dup" TEXT="项目蓝图"><node ID="dup" TEXT="A -> B &amp; 接口 &#x110000;" LINK="https://example.com"><richcontent TYPE="NOTE"><html><body><p>重要说明</p></body></html></richcontent><node><richcontent TYPE="NODE"><html><body><p>富文本子节点</p></body></html></richcontent></node></node></node></map>`;
  const parsedFm = freemindXmlToTree(mmXml);
  assert.equal(parsedFm.ok, true);
  assert.equal(parsedFm.value.title, '项目蓝图');
  assert.notEqual(parsedFm.value.id, parsedFm.value.children[0].id, 'Duplicate FreeMind IDs must be deduplicated');
  assert.equal(parsedFm.value.children[0].title, 'A -> B & 接口 ');
  assert.equal(parsedFm.value.children[0].link, 'https://example.com');
  assert.equal(parsedFm.value.children[0].note, '重要说明');
  assert.equal(parsedFm.value.children[0].children[0].title, '富文本子节点');
  assert.equal(freemindXmlToTree('<invalid/>').ok, false);
});

await test('MCP Ergonomics: L2 empty doc + full overview/discover & L3 alias normalizer + actionable errors', () => {
  const fullOv = getCapabilityOverview(MINDMAP_CAPABILITY_GRAPH, {
    includeOperations: true,
    includeRecipes: true,
  });
  assert.equal(fullOv.operations?.length, MINDMAP_CAPABILITY_GRAPH.operations.length);
  assert.equal(fullOv.recipes?.length, MINDMAP_CAPABILITY_GRAPH.recipes.length);

  const allDisc = discoverCapabilities(MINDMAP_CAPABILITY_GRAPH, '');
  assert.equal(allDisc.matchedOperations.length, MINDMAP_CAPABILITY_GRAPH.operations.length);
  assert.equal(allDisc.matchedRecipes.length, MINDMAP_CAPABILITY_GRAPH.recipes.length);

  const emptyDocRes = executeWorkspaceMutation(
    {
      partitions: [{ id: DEFAULT_PARTITION_ID, name: '默认分区', isDefault: true, createdAt: 1 }],
      documents: [],
      activePartitionId: DEFAULT_PARTITION_ID,
      activeDocumentId: null,
    },
    { action: 'create_document', title: '空白导图', empty: true },
  );
  assert.equal(emptyDocRes.ok, true);
  assert.ok(emptyDocRes.createdId && emptyDocRes.sheetId && emptyDocRes.rootId);
  assert.equal(emptyDocRes.storage.documents[0].root.children?.length ?? 0, 0);

  const norm = normalizeBatchOps([
    { op: 'add_subtree', parentId: 'root', subtree: { title: 'A', style: { shape: 'rounded-rect' } } },
    { op: 'upsert_relationship', relationship: { fromId: 'a', toId: 'b', label: 'link' } },
    { type: 'style_nodes', selector: { role: 'ROOT' }, style: { shape: 'rect' } },
    { type: 'style_nodes', selector: { role: ['central'] }, style: { shape: 'toString' } },
  ]);
  assert.equal(norm.ops[0].type, 'add_subtree');
  assert.equal(norm.ops[0].nodes[0].style.shape, 'rounded');
  assert.equal(norm.ops[1].relationship.sourceId, 'a');
  assert.equal(norm.ops[1].relationship.targetId, 'b');
  assert.deepEqual(norm.ops[2].selector.role, ['central']);
  assert.equal(norm.ops[2].style.shape, 'rect', 'Canonical "rect" must remain untouched');
  assert.equal(norm.ops[3].style.shape, 'toString', 'Object.prototype keys must NOT resolve as aliases');
  assert.ok(norm.normalizedNotes.length >= 5);

  // Verify every alias target in all L3 Maps is a canonical L1 catalog member
  const validShapes = new Set(XMIND_NODE_SHAPES.map((s) => s.v));
  const validStructures = new Set(MINDMAP_STRUCTURE_SPECS.map((s) => s.id));
  const validBranchStyles = new Set(BRANCH_STYLE_SPECS.map((s) => s.id));
  for (const [, target] of SHAPE_ALIAS_MAP) assert.ok(validShapes.has(target), `Invalid shape alias target: ${target}`);
  for (const [, target] of STRUCTURE_ALIAS_MAP) assert.ok(validStructures.has(target), `Invalid structure alias target: ${target}`);
  for (const [, target] of BRANCH_STYLE_ALIAS_MAP) assert.ok(validBranchStyles.has(target), `Invalid branchStyle alias target: ${target}`);

  const normDesign = normalizeSheetDesignPatch({ structure: 'org', branchStyle: 'bezier' });
  assert.equal(normDesign.design.layout, 'org-down', 'structure alias must normalize to canonical layout');
  assert.equal(normDesign.design.branchStyle, 'curve');
  assert.equal(validateSheetDesignPatch(normDesign.design).valid, true);
  assert.equal(validateSheetDesignPatch({ layout: 'banana' }).valid, false);

  const errHint = enhanceMindMapValidationError('Invalid shape "banana"');
  assert.ok(errHint.includes('Valid shapes:') && errHint.includes('rounded'));
  const opErrHint = enhanceMindMapValidationError('Unsupported batch operation type "foo"');
  assert.ok(opErrHint.includes('Valid batch op "type" values:') && opErrHint.includes('add_subtree'));
  const suggestions = suggestClosestTools('mindmap_get_capability_graph', [
    'mindmap_graph_overview',
    'mindmap_graph_discover',
    'mindmap_export',
  ]);
  assert.equal(suggestions[0], 'mindmap_graph_overview');
});

console.log(`[test-capability-graph-and-executor] ALL ${passed} TESTS PASSED!`);
