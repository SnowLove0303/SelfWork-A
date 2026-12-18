/**
 * L2 Unit & Schema-Swap Blind Tests for Docs Milkdown Editor, Viewport Zoom/Width,
 * Scoped Ctrl+A Select-All, Continuous Ordered-List Numbering, and Bidirectional Markdown Codec.
 */
import assert from 'node:assert/strict';

import {
  DOC_EDITOR_MODE_POLICY,
  DOC_EDITOR_SELECT_ALL_POLICY,
  DOC_EDITOR_WIDTH_POLICY,
  DOC_EDITOR_ZOOM_POLICY,
  DOC_ORDERED_LIST_POLICY,
} from '../src/components/docs/editor/docEditorPolicies.ts';
import {
  clampZoom,
  findUnsupportedCustomBlockTypes,
  formatZoomPercent,
  resolveEditorMode,
  resolveWidthMode,
  stepZoom,
  toggleWidthMode,
} from '../src/utils/docViewportEngine.ts';
import {
  decideSelectAllAction,
  isIgnoredSelectAllTarget,
  serializeBlocksForClipboard,
} from '../src/utils/docSelectAllEngine.ts';
import { computeOrderedListNumbers } from '../src/utils/docListNumberingEngine.ts';
import {
  docBlocksToMilkdownMarkdown,
  inlineHtmlToMarkdown,
  markdownInlineToBlockHtml,
  milkdownMarkdownToDocBlocks,
} from '../src/utils/docMilkdownCodec.ts';
import { exportBlocksToMarkdown } from '../src/services/markdownExport.ts';
import { parseMarkdownToBlocks } from '../src/services/markdownImport.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const now = 1766000000000;
function blk(id, blockType, content = '', properties = undefined) {
  return {
    id,
    pageId: 'p_test',
    blockType,
    content,
    ...(properties ? { properties } : {}),
    sortOrder: 1,
    createdAt: now,
    updatedAt: now,
  };
}

// ==================== Viewport Zoom, Width & Mode Engine ====================

test('viewport: zoom clamps bounds, handles invalid values, and avoids float drift', () => {
  assert.equal(clampZoom(1.0, DOC_EDITOR_ZOOM_POLICY), 1);
  assert.equal(clampZoom(5.0, DOC_EDITOR_ZOOM_POLICY), 2);
  assert.equal(clampZoom(-1, DOC_EDITOR_ZOOM_POLICY), 0.7);
  assert.equal(clampZoom(NaN, DOC_EDITOR_ZOOM_POLICY), 1);
  assert.equal(clampZoom('bad', DOC_EDITOR_ZOOM_POLICY), 1);
  assert.equal(clampZoom('1.35', DOC_EDITOR_ZOOM_POLICY), 1.35);

  let z = 1.0;
  z = stepZoom(z, 1, DOC_EDITOR_ZOOM_POLICY);
  assert.equal(z, 1.1);
  z = stepZoom(z, 2, DOC_EDITOR_ZOOM_POLICY);
  assert.equal(z, 1.3, '1.1 + 0.2 must not drift to 1.3000000000000003');
  assert.equal(formatZoomPercent(z), '130%');
  assert.equal(stepZoom(2.0, 3, DOC_EDITOR_ZOOM_POLICY), 2.0);
  assert.equal(stepZoom(0.7, -3, DOC_EDITOR_ZOOM_POLICY), 0.7);
});

test('viewport: width mode defaults to full, toggles cleanly, and rejects invalid inputs', () => {
  assert.equal(resolveWidthMode(null, DOC_EDITOR_WIDTH_POLICY), 'full');
  assert.equal(resolveWidthMode('invalid', DOC_EDITOR_WIDTH_POLICY), 'full');
  assert.equal(resolveWidthMode('reading', DOC_EDITOR_WIDTH_POLICY), 'reading');
  assert.equal(toggleWidthMode('full', DOC_EDITOR_WIDTH_POLICY), 'reading');
  assert.equal(toggleWidthMode('reading', DOC_EDITOR_WIDTH_POLICY), 'full');
});

test('viewport: editor mode defaults to markdown and falls back to blocks when custom blocks exist', () => {
  const mdBlocks = [blk('b1', 'h1', '标题'), blk('b2', 'p', '正文'), blk('b3', 'table', '', { rows: [['a']] })];
  const r1 = resolveEditorMode(mdBlocks, undefined, DOC_EDITOR_MODE_POLICY);
  assert.equal(r1.effectiveMode, 'markdown');
  assert.equal(r1.forcedReason, null);
  assert.deepEqual(r1.unsupportedTypes, []);

  const customBlocks = [blk('b1', 'p', '正文'), blk('b2', 'mindmap', ''), blk('b3', 'synced', '')];
  const r2 = resolveEditorMode(customBlocks, 'markdown', DOC_EDITOR_MODE_POLICY);
  assert.equal(r2.effectiveMode, 'blocks');
  assert.equal(r2.forcedReason, 'custom_blocks');
  assert.deepEqual(r2.unsupportedTypes, ['mindmap', 'synced']);

  const calloutAndMath = [blk('b1', 'callout', '提示'), blk('b2', 'math', 'E=mc^2')];
  const r3 = resolveEditorMode(calloutAndMath, 'markdown', DOC_EDITOR_MODE_POLICY);
  assert.equal(r3.effectiveMode, 'blocks');
  assert.equal(r3.forcedReason, 'custom_blocks');
  assert.deepEqual(r3.unsupportedTypes, ['callout', 'math']);
});

test('viewport: schema-swap blind test with orthogonal zoom bounds and custom block whitelist', () => {
  const customZoom = { min: 0.5, max: 3.0, step: 0.25, defaultZoom: 1.25, precision: 2, storageKey: 'k' };
  assert.equal(clampZoom(undefined, customZoom), 1.25);
  assert.equal(stepZoom(1.25, 1, customZoom), 1.5);
  assert.equal(clampZoom(4.0, customZoom), 3.0);

  const customModePolicy = {
    modes: ['markdown', 'blocks'],
    defaultMode: 'markdown',
    customBlockTypes: ['chart', 'kanban'],
    storageKey: 'm',
  };
  assert.deepEqual(findUnsupportedCustomBlockTypes([blk('b1', 'mindmap'), blk('b2', 'chart')], customModePolicy.customBlockTypes), ['chart']);
  const res = resolveEditorMode([blk('b1', 'kanban')], 'markdown', customModePolicy);
  assert.equal(res.effectiveMode, 'blocks');
  assert.deepEqual(res.unsupportedTypes, ['kanban']);
});

// ==================== Scoped Ctrl+A Select-All Engine ====================

test('select-all: prose selects full doc on 1st press; code/table uses 2-stage escalation; inputs ignored', () => {
  assert.equal(
    decideSelectAllAction({ targetTag: 'DIV', insideEditor: true, scopeNodeType: 'paragraph', isScopeFullySelected: false }, DOC_EDITOR_SELECT_ALL_POLICY),
    'select_document'
  );
  assert.equal(
    decideSelectAllAction({ targetTag: 'CODE', insideEditor: true, scopeNodeType: 'code_block', isScopeFullySelected: false }, DOC_EDITOR_SELECT_ALL_POLICY),
    'select_scope'
  );
  assert.equal(
    decideSelectAllAction({ targetTag: 'CODE', insideEditor: true, scopeNodeType: 'code_block', isScopeFullySelected: true }, DOC_EDITOR_SELECT_ALL_POLICY),
    'select_document'
  );
  assert.equal(
    decideSelectAllAction({ targetTag: 'TD', insideEditor: true, scopeNodeType: 'table_cell', isScopeFullySelected: false }, DOC_EDITOR_SELECT_ALL_POLICY),
    'select_scope'
  );
  assert.equal(
    decideSelectAllAction({ targetTag: 'INPUT', insideEditor: true, scopeNodeType: 'paragraph' }, DOC_EDITOR_SELECT_ALL_POLICY),
    'ignore'
  );
  assert.equal(
    decideSelectAllAction({ targetTag: 'textarea', insideEditor: true, scopeNodeType: 'paragraph' }, DOC_EDITOR_SELECT_ALL_POLICY),
    'ignore'
  );
  assert.equal(
    decideSelectAllAction({ targetTag: 'DIV', insideEditor: false, scopeNodeType: 'paragraph' }, DOC_EDITOR_SELECT_ALL_POLICY),
    'ignore'
  );
  assert.equal(isIgnoredSelectAllTarget('INPUT', DOC_EDITOR_SELECT_ALL_POLICY), true);
  assert.equal(isIgnoredSelectAllTarget('textarea', DOC_EDITOR_SELECT_ALL_POLICY), true);
  assert.equal(isIgnoredSelectAllTarget('SELECT', DOC_EDITOR_SELECT_ALL_POLICY), true);
  assert.equal(isIgnoredSelectAllTarget('DIV', DOC_EDITOR_SELECT_ALL_POLICY), false);
});

test('select-all: schema-swap blind test with orthogonal scoped node types and clipboard serialization', () => {
  const customPolicy = { scopedNodeTypes: ['callout', 'footnote'], ignoredTags: ['INPUT'] };
  assert.equal(
    decideSelectAllAction({ targetTag: 'DIV', insideEditor: true, scopeNodeType: 'callout', isScopeFullySelected: false }, customPolicy),
    'select_scope'
  );
  assert.equal(
    decideSelectAllAction({ targetTag: 'DIV', insideEditor: true, scopeNodeType: 'code_block', isScopeFullySelected: false }, customPolicy),
    'select_document'
  );

  const blocks = [
    blk('b1', 'h1', '标题'),
    blk('b2', 'numbered', '第一项'),
    blk('b3', 'bullet', '子项 <strong>加粗</strong>'),
    blk('b4', 'numbered', '第二项'),
    blk('b5', 'code', 'const x = 1;', { language: 'ts' }),
  ];
  const nums = computeOrderedListNumbers(blocks, DOC_ORDERED_LIST_POLICY);
  const clip = serializeBlocksForClipboard(blocks, nums);
  assert.ok(clip.includes('# 标题'));
  assert.ok(clip.includes('1. 第一项'));
  assert.ok(clip.includes('- 子项 加粗'));
  assert.ok(clip.includes('2. 第二项'));
  assert.ok(clip.includes('```ts\nconst x = 1;\n```'));
  assert.ok(!clip.includes('<strong>'));
});

// ==================== Continuous Ordered-List Numbering Engine ====================

test('list numbering: preserves 1, 2, 3 across interleaved bullets/paragraphs and resets at headings', () => {
  const blocks = [
    blk('h', 'h2', '一、必读规范'),
    blk('n1', 'numbered', '先通读以下文件：'),
    blk('u1', 'bullet', 'file A'),
    blk('u2', 'bullet', 'file B'),
    blk('n2', 'numbered', '标准工作目录：'),
    blk('p1', 'p', 'path/to/dir'),
    blk('n3', 'numbered', '源文件判定：'),
    blk('u3', 'bullet', 'item'),
    blk('h2', 'h2', '二、下一章节'),
    blk('n4', 'numbered', '重新开始'),
  ];
  const nums = computeOrderedListNumbers(blocks, DOC_ORDERED_LIST_POLICY);
  assert.equal(nums.get('n1'), 1);
  assert.equal(nums.get('n2'), 2);
  assert.equal(nums.get('n3'), 3);
  assert.equal(nums.get('n4'), 1, 'heading must reset ordered list sequence');

  // Markdown export must also emit 1., 2., 3. and 1.
  const exported = exportBlocksToMarkdown('测试', undefined, blocks);
  assert.ok(exported.includes('1. 先通读以下文件：'));
  assert.ok(exported.includes('2. 标准工作目录：'));
  assert.ok(exported.includes('3. 源文件判定：'));
  assert.ok(exported.includes('1. 重新开始'));
});

test('list numbering: schema-swap blind test & markdown import preserves listNumber/indent', () => {
  const customPolicy = { continuableBlockTypes: ['quote'], resetBlockTypes: ['p'] };
  const blocks = [
    blk('a', 'numbered', 'one'),
    blk('q', 'quote', 'detail'),
    blk('b', 'numbered', 'two'),
    blk('p', 'p', 'break'),
    blk('c', 'numbered', 'restart'),
  ];
  const nums = computeOrderedListNumbers(blocks, customPolicy);
  assert.equal(nums.get('a'), 1);
  assert.equal(nums.get('b'), 2);
  assert.equal(nums.get('c'), 1);

  const imported = parseMarkdownToBlocks('1. 第一项\n  - 子项\n2. 第二项\n', 'p_imp', '标题');
  const numBlocks = imported.blocks.filter((b) => b.blockType === 'numbered');
  assert.equal(numBlocks.length, 2);
  assert.equal(numBlocks[0].properties?.listNumber, 1);
  assert.equal(numBlocks[1].properties?.listNumber, 2);
  const bulletBlock = imported.blocks.find((b) => b.blockType === 'bullet');
  assert.equal(bulletBlock?.properties?.indent, 1);
});

// ==================== Bidirectional Milkdown Codec ====================

test('milkdown codec: round-trips rich document, nests bullets under ordered list, and preserves block IDs', () => {
  const original = [
    blk('id_h1', 'h1', '产出提示词'),
    blk('id_p1', 'p', '包含 <strong>加粗</strong>、<em>斜体</em>、<code>code</code> 与 <a data-page-link="true" href="#/page/doc_alpha">Alpha 文档</a>'),
    blk('id_n1', 'numbered', '先通读以下文件：'),
    blk('id_b1', 'bullet', '文件 A'),
    blk('id_b2', 'bullet', '文件 B'),
    blk('id_n2', 'numbered', '标准工作目录：'),
    blk('id_c1', 'code', 'const a = 1;', { language: 'ts' }),
    blk('id_t1', 'table', '', { rows: [['列1', '列2'], ['值1', '值2']], hasHeaderRow: true }),
    blk('id_td', 'todo', '完成验证', { checked: true }),
  ];

  const { markdown, hasCustomBlocks } = docBlocksToMilkdownMarkdown(original, {
    orderedListPolicy: DOC_ORDERED_LIST_POLICY,
    customBlockTypes: DOC_EDITOR_MODE_POLICY.customBlockTypes,
  });
  assert.equal(hasCustomBlocks, false);
  assert.ok(markdown.includes('# 产出提示词'));
  assert.ok(markdown.includes('1. 先通读以下文件：'));
  assert.ok(markdown.includes('   - 文件 A'), 'bullets between ordered items should nest under ordered list');
  assert.ok(markdown.includes('2. 标准工作目录：'));
  assert.ok(markdown.includes('[Alpha 文档](#/page/doc_alpha)'));

  let seq = 0;
  const restored = milkdownMarkdownToDocBlocks(markdown, original, {
    pageId: 'p_test',
    now: now + 10,
    idFactory: () => `new_${++seq}`,
  });

  assert.equal(restored.length, original.length);
  for (let i = 0; i < original.length; i += 1) {
    assert.equal(restored[i].id, original[i].id, `block #${i} (${original[i].blockType}) must preserve ID`);
    assert.equal(restored[i].blockType, original[i].blockType);
  }
  assert.ok(restored[1].content.includes('data-page-link="true"'), 'internal page link must round-trip for backlinks');
  assert.equal(restored[8].properties?.checked, true);
});

test('milkdown codec: neutralizes unsafe javascript: links, image URIs, and raw script tags; preserves double-backtick code', () => {
  const safeHtml = markdownInlineToBlockHtml('点击 [危险](javascript:alert(1)) <script>evil()</script>');
  assert.ok(!safeHtml.includes('<script>'));
  assert.ok(!safeHtml.includes('javascript:'));
  assert.equal(inlineHtmlToMarkdown('<strong>ok</strong> &amp; <code>x</code>'), '**ok** & `x`');
  assert.equal(
    inlineHtmlToMarkdown('<a href="javascript:alert(1)">bad</a> <a href="https://example.com">good</a>'),
    'bad [good](https://example.com)'
  );

  // Double-backtick inline code containing a single backtick must round-trip cleanly
  const backtickHtml = markdownInlineToBlockHtml('示例 ``a ` b`` 结束');
  assert.ok(backtickHtml.includes('>a ` b</code>'), `Expected code tag wrapping inner backtick, got: ${backtickHtml}`);
  assert.equal(inlineHtmlToMarkdown(backtickHtml), '示例 ``a ` b`` 结束');

  // Unsafe image URIs must be rejected and fall back to escaped paragraph; safe https/png data URIs pass
  const parsedImg = milkdownMarkdownToDocBlocks(
    '![bad](javascript:alert(1))\n\n![svg](data:image/svg+xml;base64,PHN2Zz4=)\n\n![ok](https://example.com/a.png)\n\n![png](data:image/png;base64,AAAA)',
    [],
    { pageId: 'p_img', now, idFactory: () => `img_${Math.random()}` }
  );
  assert.equal(parsedImg[0].blockType, 'p');
  assert.ok(!parsedImg[0].content.includes('javascript:'));
  assert.equal(parsedImg[1].blockType, 'p');
  assert.equal(parsedImg[2].blockType, 'image');
  assert.equal(parsedImg[2].properties?.src, 'https://example.com/a.png');
  assert.equal(parsedImg[3].blockType, 'image');
  assert.equal(parsedImg[3].properties?.src, 'data:image/png;base64,AAAA');
});

test('list numbering & codec: separate ordered lists keep separate sequences and 2-digit markers use dynamic CommonMark indent', () => {
  const twoLists = [
    blk('a1', 'numbered', '列表一第一项', { listNumber: 1 }),
    blk('a2', 'numbered', '列表一第二项', { listNumber: 2 }),
    blk('sep', 'p', '独立的中间段落'),
    blk('b1', 'numbered', '列表二第一项', { listNumber: 1 }),
    blk('b2', 'numbered', '列表二第二项', { listNumber: 2 }),
  ];
  const nums = computeOrderedListNumbers(twoLists, DOC_ORDERED_LIST_POLICY);
  assert.equal(nums.get('a1'), 1);
  assert.equal(nums.get('a2'), 2);
  assert.equal(nums.get('b1'), 1, 'explicit listNumber=1 after unindented paragraph starts a fresh ordered list');
  assert.equal(nums.get('b2'), 2);

  const mdTwo = docBlocksToMilkdownMarkdown(twoLists, {
    orderedListPolicy: DOC_ORDERED_LIST_POLICY,
    customBlockTypes: DOC_EDITOR_MODE_POLICY.customBlockTypes,
  }).markdown;
  assert.ok(mdTwo.includes('\n\n独立的中间段落\n\n1. 列表二第一项'), 'separating paragraph must remain top-level');

  // 10-item ordered list with nested bullet under item 10 uses 4-space CommonMark indent
  const tenItems = [];
  for (let i = 1; i <= 10; i += 1) {
    tenItems.push(blk(`n_${i}`, 'numbered', `第 ${i} 项`));
  }
  tenItems.push(blk('u_10', 'bullet', '第十项子条'));
  tenItems.push(blk('n_11', 'numbered', '第 11 项'));
  const mdTen = docBlocksToMilkdownMarkdown(tenItems, {
    orderedListPolicy: DOC_ORDERED_LIST_POLICY,
    customBlockTypes: DOC_EDITOR_MODE_POLICY.customBlockTypes,
  }).markdown;
  assert.ok(mdTen.includes('10. 第 10 项\n    - 第十项子条\n11. 第 11 项'));
});

test('milkdown codec: editing one paragraph in-place preserves all IDs and blank markdown yields 1 empty paragraph', () => {
  const original = [
    blk('b_1', 'h1', '标题'),
    blk('b_2', 'p', '旧正文'),
    blk('b_3', 'p', '尾段'),
  ];
  const edited = milkdownMarkdownToDocBlocks('# 标题\n\n新正文内容\n\n尾段', original, {
    pageId: 'p_test',
    now: now + 50,
    idFactory: () => 'fresh_id',
  });
  assert.deepEqual(edited.map((b) => b.id), ['b_1', 'b_2', 'b_3']);
  assert.equal(edited[1].content, '新正文内容');

  const cleared = milkdownMarkdownToDocBlocks('   ', original, {
    pageId: 'p_test',
    now: now + 60,
    idFactory: () => 'fresh_blank',
  });
  assert.equal(cleared.length, 1);
  assert.equal(cleared[0].blockType, 'p');
  assert.equal(cleared[0].content, '');
});

console.log(`ALL_PASSED (${passed} tests)`);
