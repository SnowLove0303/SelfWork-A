import assert from 'node:assert/strict';
import {
  htmlToPlainText,
  findTextMatches,
  replacePlainRange,
  replaceTextLiteral,
  applyInlineFormat,
  insertTextAt,
  buildPageLinkHtml,
  countOccurrencesBefore,
  getPlainRange,
} from '../src/utils/docInlineHtmlEngine.ts';
import { parseMarkdownToDocBlocks } from '../src/utils/docMarkdownBlockEngine.ts';
import { rankDocumentCandidates, buildDocumentSnippet } from '../src/utils/docSearchEngine.ts';
import { findContentMatches } from '../src/utils/docContentLocator.ts';
import {
  applyDocEditOperations,
  computeBlocksSignature,
  diffBlockSnapshots,
  shouldAutoApplyProposal,
} from '../src/utils/docEditEngine.ts';
import { runDocsAiAgent } from '../src/utils/docsAiAgentEngine.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}
async function testAsync(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// ========== Inline HTML engine ==========
test('inline: replace text inside strong preserves outer tags', () => {
  const html = '<strong>项目复盘报告</strong>';
  const res = replaceTextLiteral(html, '复盘', '回顾');
  assert.equal(res.ok, true);
  assert.equal(res.html, '<strong>项目回顾报告</strong>');
  assert.equal(htmlToPlainText(res.html), '项目回顾报告');
});

test('inline: replace across em boundaries and entities keeps outside text', () => {
  const html = 'A &amp; B <em>foo</em> bar';
  const res = replaceTextLiteral(html, 'B foo', 'Z');
  assert.equal(res.ok, true);
  assert.equal(htmlToPlainText(res.html), 'A & Z bar');
  assert.ok(res.html.includes('<em>') || res.html.includes('</em>') === false);
});

test('inline: entities decode in plain text and offset mapping', () => {
  assert.equal(htmlToPlainText('&lt;tag&gt; &amp; &#39;x&#39; &quot;y&quot;'), `<tag> & 'x' "y"`);
  const found = findTextMatches('<p>a &amp; b</p>', '& b');
  assert.equal(found.matches.length, 1);
  assert.equal(found.matches[0].start, 2);
  assert.equal(getPlainRange('<p>a &amp; b</p>', 2, 5), '& b');
});

test('inline: duplicate text rejects ambiguous unless occurrence/all given', () => {
  const html = 'foo bar foo baz foo';
  const ambiguous = replaceTextLiteral(html, 'foo', 'X');
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.code, 'TEXT_AMBIGUOUS');
  assert.equal(ambiguous.matchCount, 3);
  const second = replaceTextLiteral(html, 'foo', 'X', { occurrence: 2 });
  assert.equal(second.ok, true);
  assert.equal(second.html, 'foo bar X baz foo');
  const all = replaceTextLiteral(html, 'foo', 'X', { all: true });
  assert.equal(all.ok, true);
  assert.equal(all.html, 'X bar X baz X');
  const missing = replaceTextLiteral(html, 'nope', 'X');
  assert.equal(missing.ok, false);
  assert.equal(missing.code, 'TEXT_NOT_FOUND');
  assert.equal(countOccurrencesBefore('foo bar foo', 'foo', 5), 1);
});

test('inline: format wraps and clear strips inner tags', () => {
  const html = 'hello world';
  const bold = applyInlineFormat(html, 'world', 'bold');
  assert.equal(bold.ok, true);
  assert.equal(bold.html, 'hello <strong>world</strong>');
  const cleared = applyInlineFormat('hello <strong>world</strong>', 'world', 'clear');
  assert.equal(cleared.ok, true);
  assert.equal(cleared.html, 'hello world');
  const cross = applyInlineFormat('a<em>b</em>c', 'abc', 'underline');
  assert.equal(cross.ok, true);
  assert.equal(htmlToPlainText(cross.html), 'abc');
  assert.ok(cross.html.includes('<u>'));
});

test('inline: insertion and page link escape HTML safely', () => {
  const ins = insertTextAt('<strong>x</strong>', 'end', '<script>alert(1)</script>');
  assert.ok(ins.includes('&lt;script&gt;'));
  assert.ok(!ins.includes('<script>'));
  const link = buildPageLinkHtml('pg "1', '标题<b>', '📄');
  assert.ok(link.includes('data-page-link="true"'));
  assert.ok(link.includes('标题&lt;b&gt;'));
  assert.ok(!link.includes('标题<b>'));
  assert.ok(link.includes('pg &quot;1'));
});

test('inline: range replacement deletion removes text but keeps outside', () => {
  const html = 'abcd<strong>ef</strong>gh';
  const out = replacePlainRange(html, 2, 6, '');
  assert.equal(htmlToPlainText(out), 'abgh');
});

test('inline: custom replacement inside nested tags stays balanced for partial selection', () => {
  const html = 'a<b>bc</b>d';
  const res = replaceTextLiteral(html, 'bc', 'X');
  assert.equal(res.ok, true);
  assert.equal(res.html, 'a<b>X</b>d');
  const partial = replaceTextLiteral(html, 'b', 'Y');
  assert.equal(partial.ok, true);
  assert.equal(htmlToPlainText(partial.html), 'aYcd');
});

// ========== Markdown engine ==========
function makeMdOpts(overrides = {}) {
  let seq = 0;
  return {
    pageId: 'page_test',
    idFactory: () => `id_${++seq}`,
    now: 123456,
    ...overrides,
  };
}

test('markdown: headings todo ordered paragraph merge', () => {
  const md = `# 标题\n\n第一行\n第二行\n\n- [ ] 待办一\n- [x] 待办二\n1. 第一步\n2. 第二步\n## 小节\n### 三级`;
  const blocks = parseMarkdownToDocBlocks(md, makeMdOpts());
  const types = blocks.map((b) => b.blockType);
  assert.deepEqual(types, ['h1', 'p', 'todo', 'todo', 'numbered', 'numbered', 'h2', 'h3']);
  assert.equal(blocks[0].content, '标题');
  assert.equal(blocks[1].content, '第一行 第二行');
  assert.equal(blocks[2].properties.checked, false);
  assert.equal(blocks[3].properties.checked, true);
  assert.equal(blocks[4].content, '第一步');
  assert.equal(blocks[0].pageId, 'page_test');
  assert.equal(blocks[0].sortOrder, 1);
  assert.equal(blocks[7].sortOrder, 8);
  assert.equal(blocks[0].createdAt, 123456);
  assert.deepEqual(blocks.map((b) => b.id), ['id_1','id_2','id_3','id_4','id_5','id_6','id_7','id_8']);
});

test('markdown: fence code unterminated flush + raw script content', () => {
  const md = '```ts\nconst a = "<script>";\n```\n\n```python\nprint(1)';
  const blocks = parseMarkdownToDocBlocks(md, makeMdOpts());
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].blockType, 'code');
  assert.equal(blocks[0].properties.language, 'ts');
  assert.equal(blocks[0].content, 'const a = "<script>";');
  assert.equal(blocks[1].blockType, 'code');
  assert.equal(blocks[1].content, 'print(1)');
  assert.equal(blocks[1].properties.language, 'python');
});

test('markdown: GFM table rectangular, escaped pipe, math, quote, divider', () => {
  const md = `| 模块 | 负责人 | 备注 |\n| --- | --- | --- |\n| **文档** | 张三 | a \\| b |\n| 表格 | 李四 |\n\n> 引用一\n> 引用二\n\n---\n\n$$\nE = mc^2\n$$\n\n$$\na+b\n$$`;
  const blocks = parseMarkdownToDocBlocks(md, makeMdOpts());
  assert.deepEqual(blocks.map((b) => b.blockType), ['table', 'quote', 'divider', 'math', 'math']);
  const rows = blocks[0].properties.rows;
  assert.equal(blocks[0].properties.hasHeaderRow, true);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.length === 3));
  assert.equal(rows[0][0], '模块');
  assert.equal(rows[1][0], '文档');
  assert.equal(rows[1][2], 'a | b');
  assert.equal(rows[2][2], '');
  assert.equal(blocks[1].content, '引用一<br>引用二');
  assert.equal(blocks[3].content, 'E = mc^2');
  assert.equal(blocks[3].properties.latex, 'E = mc^2');
  assert.equal(blocks[4].content, 'a+b');
});

test('markdown: escapes model HTML and inline markers', () => {
  const md = 'Hello **world** with `<script>alert(1)</script>` and [link](https://example.com/a?b=1&c=2)\n\n<script>alert(2)</script>';
  const blocks = parseMarkdownToDocBlocks(md, makeMdOpts());
  assert.equal(blocks.length, 2);
  assert.ok(blocks[0].content.includes('<strong>world</strong>'));
  assert.ok(!blocks[0].content.includes('<script>'));
  assert.ok(blocks[0].content.includes('&lt;script&gt;'));
  assert.ok(blocks[0].content.includes('href="https://example.com/a?b=1&amp;c=2"'));
  assert.ok(!blocks[1].content.includes('<script>'));
  assert.ok(blocks[1].content.includes('&lt;script&gt;'));
  assert.deepEqual(parseMarkdownToDocBlocks('   \n  ', makeMdOpts()), []);
});

// ========== Search engine ==========
function makeSearchFixture() {
  const now = 1_700_000_000_000;
  const docs = [
    {
      page: { id: 'p1', title: '项目复盘', partitionId: 'part_a', isFavorite: false, isArchived: false, createdAt: now, updatedAt: now - 1000 },
      partitionName: '私人',
      blocks: [
        { id: 'b1', pageId: 'p1', blockType: 'h2', content: '风险与对策', sortOrder: 1, createdAt: now, updatedAt: now },
        { id: 'b2', pageId: 'p1', blockType: 'p', content: '风险需要提前准备备选供应商。', sortOrder: 2, createdAt: now, updatedAt: now },
      ],
    },
    {
      page: { id: 'p2', title: '项目复盘', partitionId: 'part_b', isFavorite: false, isArchived: false, createdAt: now, updatedAt: now - 500 },
      partitionName: '工作',
      blocks: [{ id: 'b3', pageId: 'p2', blockType: 'p', content: '另一份复盘记录', sortOrder: 1, createdAt: now, updatedAt: now }],
    },
    {
      page: { id: 'p3', title: '风险清单', partitionId: 'part_a', isFavorite: false, isArchived: false, properties: { tags: ['risk', 'ops'] }, createdAt: now, updatedAt: now - 5000 },
      blocks: [{ id: 'b4', pageId: 'p3', blockType: 'h1', content: '上线检查', sortOrder: 1, createdAt: now, updatedAt: now }],
    },
    {
      page: { id: 'p4', title: '项目复盘', isFavorite: false, isArchived: false, isDeleted: true, createdAt: now, updatedAt: now },
      blocks: [{ id: 'b5', pageId: 'p4', blockType: 'p', content: '已删除', sortOrder: 1, createdAt: now, updatedAt: now }],
    },
  ];
  return { docs, now };
}

test('search: duplicate titles ambiguous and deterministic tie-break', () => {
  const { docs, now } = makeSearchFixture();
  const res = rankDocumentCandidates({ titleHint: '项目复盘', now }, docs, { limit: 8, minScore: 35, ambiguousGapRatio: 0.25 });
  assert.equal(res.candidates.length, 2);
  assert.equal(res.ambiguous, true);
  assert.equal(res.notFound, false);
  assert.equal(res.candidates[0].pageId, 'p2');
  assert.ok(res.candidates[0].reasonCodes.includes('title_exact'));
  assert.equal(res.candidates[1].pageId, 'p1');
});

test('search: trash excluded, tags/body/heading reason codes, empty library notFound', () => {
  const { docs, now } = makeSearchFixture();
  const onlyTrash = rankDocumentCandidates({ query: '已删除', now }, [docs[3]], { limit: 5, minScore: 35, ambiguousGapRatio: 0.25 });
  assert.equal(onlyTrash.notFound, true);
  assert.equal(onlyTrash.candidates.length, 0);

  const tagRes = rankDocumentCandidates({ tags: ['risk'], now }, docs, { limit: 5, minScore: 35, ambiguousGapRatio: 0.25 });
  assert.equal(tagRes.candidates.length, 1);
  assert.equal(tagRes.candidates[0].pageId, 'p3');
  assert.ok(tagRes.candidates[0].reasonCodes.includes('tag_match'));
  assert.equal(tagRes.ambiguous, false);

  const bodyRes = rankDocumentCandidates({ contentHint: '备选供应商', now }, docs, { limit: 5, minScore: 35, ambiguousGapRatio: 0.25 });
  assert.equal(bodyRes.candidates.length, 1);
  assert.equal(bodyRes.candidates[0].pageId, 'p1');
  assert.ok(bodyRes.candidates[0].reasonCodes.includes('body_match'));
  assert.ok(bodyRes.candidates[0].snippet.includes('备选供应商'));

  const headRes = rankDocumentCandidates({ query: '风险与对策', now }, docs, { limit: 5, minScore: 35, ambiguousGapRatio: 0.25 });
  assert.ok(headRes.candidates.length >= 1);
  assert.ok(headRes.candidates[0].reasonCodes.includes('heading_match'));

  const empty = rankDocumentCandidates({ query: 'x', now }, [], { limit: 5, minScore: 35, ambiguousGapRatio: 0.25 });
  assert.equal(empty.notFound, true);
});

test('search: browse mode prioritizes current/recent and custom policy injectable', () => {
  const { docs, now } = makeSearchFixture();
  const browse = rankDocumentCandidates({ currentPageId: 'p1', recentWithinDays: 30, now }, docs, { limit: 2, minScore: 35, ambiguousGapRatio: 0.25 });
  assert.equal(browse.browseMode, true);
  assert.equal(browse.ambiguous, false);
  assert.equal(browse.candidates.length, 2);
  assert.equal(browse.candidates[0].pageId, 'p1');
  assert.ok(browse.candidates[0].reasonCodes.includes('current_page'));

  const strict = rankDocumentCandidates({ query: '风险', now }, docs, { limit: 5, minScore: 9999, ambiguousGapRatio: 0.25 });
  assert.equal(strict.notFound, true);
  assert.equal(buildDocumentSnippet(undefined, 'x'), '');
});

// ========== Content locator ==========
function makeLocatorBlocks() {
  const mk = (id, blockType, content, sortOrder, properties) => ({
    id, pageId: 'pg1', blockType, content, sortOrder, createdAt: 1, updatedAt: 1, ...(properties ? { properties } : {}),
  });
  return [
    mk('h1', 'h1', '项目复盘', 1),
    mk('h2', 'h2', '1.2 风险与对策', 2),
    mk('p1', 'p', '先介绍背景。', 3),
    mk('l1', 'numbered', '第一条：确认范围', 4),
    mk('l2', 'numbered', '第二条：提前准备备选供应商', 5),
    mk('t1', 'table', '', 6, {
      hasHeaderRow: true,
      rows: [
        ['负责人', '状态', '备注'],
        ['张三', '进行中', '等待评审'],
        ['李四', '阻塞', '阻塞于接口'],
      ],
    }),
    mk('h3', 'h2', '执行计划', 7),
    mk('q1', 'quote', '同一句引用出现', 8),
    mk('q2', 'p', '另一段也有同一句引用出现在这里', 9),
  ];
}

test('locator: heading path + list index + numbering normalization', () => {
  const blocks = makeLocatorBlocks();
  const res = findContentMatches({ blocks, locator: { headingPath: ['风险与对策'], listIndex: 2 } });
  assert.equal(res.notFound, false);
  assert.equal(res.ambiguous, false);
  assert.equal(res.matches.length, 1);
  assert.equal(res.matches[0].blockId, 'l2');
  assert.equal(res.matches[0].listIndex, 2);
  assert.deepEqual(res.matches[0].headingPath, ['项目复盘', '1.2 风险与对策']);
  const missing = findContentMatches({ blocks, locator: { headingPath: ['风险与对策'], listIndex: 9 } });
  assert.equal(missing.notFound, true);
});

test('locator: table colName/row/col and cellText ambiguity', () => {
  const blocks = makeLocatorBlocks();
  const cell = findContentMatches({ blocks, locator: { colName: '负责人', rowIndex: 1 } });
  assert.equal(cell.matches.length, 1);
  assert.equal(cell.matches[0].blockId, 't1');
  assert.equal(cell.matches[0].row, 1);
  assert.equal(cell.matches[0].col, 0);
  assert.ok(cell.matches[0].preview.includes('张三'));

  const hits = findContentMatches({ blocks, locator: { cellText: '阻塞' } });
  assert.equal(hits.matches.length, 2);
  assert.equal(hits.ambiguous, true);
  assert.deepEqual(hits.matches.map((m) => [m.row, m.col]), [[2, 1], [2, 2]]);

  const oob = findContentMatches({ blocks, locator: { rowIndex: 9 } });
  assert.equal(oob.notFound, true);
  const colOob = findContentMatches({ blocks, locator: { rowIndex: 1, colIndex: 8 } });
  assert.equal(colOob.notFound, true);
});

test('locator: duplicate quote returns candidates, occurrence/blockId narrows', () => {
  const blocks = makeLocatorBlocks();
  const all = findContentMatches({ blocks, locator: { quote: '同一句引用出现' } });
  assert.equal(all.matches.length, 2);
  assert.equal(all.ambiguous, true);
  assert.ok(all.matches[0].range);
  const second = findContentMatches({ blocks, locator: { quote: '同一句引用出现', occurrence: 2 } });
  assert.equal(second.matches.length, 1);
  assert.equal(second.matches[0].blockId, 'q2');
  const byBlock = findContentMatches({ blocks, locator: { blockId: 'q1', quote: '同一句' } });
  assert.equal(byBlock.matches.length, 1);
  assert.equal(byBlock.matches[0].blockId, 'q1');
  const none = findContentMatches({ blocks, locator: { blockId: 'nope' } });
  assert.equal(none.notFound, true);
  const quoteMissing = findContentMatches({ blocks, locator: { quote: '不存在的文本' } });
  assert.equal(quoteMissing.notFound, true);
});

test('locator: hetero raw code block text search works without HTML parsing', () => {
  const blocks = [
    { id: 'c1', pageId: 'pg1', blockType: 'code', content: 'if (a < b) return "<ok>";', sortOrder: 1, createdAt: 1, updatedAt: 1, properties: { language: 'ts' } },
  ];
  const res = findContentMatches({ blocks, locator: { quote: '<ok>' } });
  assert.equal(res.matches.length, 1);
  assert.equal(res.matches[0].blockId, 'c1');
  assert.deepEqual(res.matches[0].range, { start: 19, end: 23 });
});

test('locator & edit: numeric headingPath does not wildcard-match and replacing populated non-text block stays high risk', () => {
  const blocks = [
    { id: 'h1', pageId: 'p1', blockType: 'h1', content: '概述', sortOrder: 1, createdAt: 1, updatedAt: 1 },
    { id: 'p1', pageId: 'p1', blockType: 'p', content: '目标内容', sortOrder: 2, createdAt: 1, updatedAt: 1 },
    { id: 'h2', pageId: 'p1', blockType: 'h1', content: '2026', sortOrder: 3, createdAt: 1, updatedAt: 1 },
    { id: 'p2', pageId: 'p1', blockType: 'p', content: '目标内容', sortOrder: 4, createdAt: 1, updatedAt: 1 },
    { id: 'img1', pageId: 'p1', blockType: 'image', content: '', properties: { url: 'https://example.com/a.png' }, sortOrder: 5, createdAt: 1, updatedAt: 1 },
  ];
  const loc = findContentMatches({ blocks, locator: { headingPath: ['2026'], quote: '目标内容' } });
  assert.equal(loc.matches.length, 1);
  assert.equal(loc.matches[0].blockId, 'p2');

  const rep = applyDocEditOperations(
    blocks,
    [{ op: 'insert_blocks', replaceBlockId: 'img1', markdown: '替代段落' }],
    { pageId: 'p1', now: 6000, idFactory: () => 'new_x' }
  );
  assert.equal(rep.ok, true);
  assert.equal(rep.risk, 'high');
});

// ========== Edit engine ==========
function makeEditFixture() {
  return [
    { id: 'b1', pageId: 'p1', blockType: 'p', content: '旧文本 <strong>重点</strong> 旧文本', sortOrder: 1, createdAt: 1, updatedAt: 1 },
    { id: 'b2', pageId: 'p1', blockType: 'todo', content: '待办', properties: { checked: false }, sortOrder: 2, createdAt: 1, updatedAt: 1 },
    { id: 'b3', pageId: 'p1', blockType: 'table', content: '', properties: { hasHeaderRow: true, rows: [['列A', '列B'], ['1', '2']] }, sortOrder: 3, createdAt: 1, updatedAt: 1 },
    { id: 'b4', pageId: 'p1', blockType: 'p', content: '末尾段落', sortOrder: 4, createdAt: 1, updatedAt: 1 },
  ];
}
let idSeq = 0;
function editCtx(overrides = {}) {
  return { pageId: 'p1', now: 5000, idFactory: () => `new_${++idSeq}`, ...overrides };
}

test('edit: replace+insert markdown+todo toggle updates immutably with diff', () => {
  idSeq = 0;
  const before = makeEditFixture();
  const snapshot = JSON.stringify(before);
  const res = applyDocEditOperations(before, [
    { op: 'replace_text', blockId: 'b1', search: '重点', replacement: '核心' },
    { op: 'insert_blocks', afterBlockId: 'b2', markdown: '- [ ] 新待办' },
    { op: 'set_todo_checked', blockId: 'b2', checked: true },
  ], editCtx());
  assert.equal(res.ok, true);
  assert.equal(res.risk, 'medium');
  assert.equal(JSON.stringify(before), snapshot, 'input must not be mutated');
  assert.equal(res.nextBlocks.length, 5);
  assert.ok(res.nextBlocks[0].content.includes('<strong>核心</strong>'));
  assert.equal(res.nextBlocks[1].properties.checked, true);
  assert.equal(res.nextBlocks[2].blockType, 'todo');
  assert.equal(res.nextBlocks[2].properties.checked, false);
  assert.equal(res.nextBlocks[2].pageId, 'p1');
  assert.deepEqual(res.nextBlocks.map((b) => b.sortOrder), [1, 2, 3, 4, 5]);
  assert.equal(res.nextBlocks[0].updatedAt, 5000);
  assert.ok(res.diff.some((d) => d.kind === 'changed' && d.blockId === 'b1'));
  assert.ok(res.diff.some((d) => d.kind === 'added' && d.blockId === 'new_1'));
  assert.ok(res.diff.some((d) => d.kind === 'changed' && d.blockId === 'b2'));
  assert.notEqual(computeBlocksSignature(before), computeBlocksSignature(res.nextBlocks));
  assert.equal(computeBlocksSignature(before), computeBlocksSignature(before.slice().map((b) => ({ ...b }))));
});

test('edit: duplicate text ambiguous unless occurrence/all; replacement escapes', () => {
  idSeq = 0;
  const before = makeEditFixture();
  const amb = applyDocEditOperations(before, [{ op: 'replace_text', blockId: 'b1', search: '旧文本', replacement: '新' }], editCtx());
  assert.equal(amb.ok, false);
  assert.equal(amb.code, 'TEXT_AMBIGUOUS');
  const occ = applyDocEditOperations(before, [{ op: 'replace_text', blockId: 'b1', search: '旧文本', replacement: '新', occurrence: 2 }], editCtx());
  assert.equal(occ.ok, true);
  assert.equal(htmlToPlainText(occ.nextBlocks[0].content), '旧文本 重点 新');
  const esc = applyDocEditOperations(before, [{ op: 'replace_text', blockId: 'b1', search: '旧文本', replacement: '<img onerror=1>', all: true }], editCtx());
  assert.equal(esc.ok, true);
  assert.ok(!esc.nextBlocks[0].content.includes('<img'));
  assert.ok(esc.nextBlocks[0].content.includes('&lt;img'));
});

test('edit: table cells, add col, delete row risk high, bounds rejected', () => {
  idSeq = 0;
  const before = makeEditFixture();
  const upd = applyDocEditOperations(before, [
    { op: 'update_table_cells', blockId: 'b3', updates: [{ row: 1, col: 1, value: '已更新' }] },
    { op: 'add_table_col', blockId: 'b3', index: 2, header: '负责人', cells: ['张三'] },
  ], editCtx());
  assert.equal(upd.ok, true);
  const rows = upd.nextBlocks[2].properties.rows;
  assert.deepEqual(rows[0], ['列A', '列B', '负责人']);
  assert.deepEqual(rows[1], ['1', '已更新', '张三']);
  assert.equal(upd.risk, 'medium');

  const delRow = applyDocEditOperations(before, [{ op: 'delete_table_row', blockId: 'b3', row: 1 }], editCtx());
  assert.equal(delRow.ok, true);
  assert.equal(delRow.risk, 'high');
  assert.equal(delRow.nextBlocks[2].properties.rows.length, 1);

  const delCol = applyDocEditOperations(before, [{ op: 'delete_table_col', blockId: 'b3', col: 0 }], editCtx());
  assert.equal(delCol.ok, true);
  assert.equal(delCol.risk, 'high');
  assert.deepEqual(delCol.nextBlocks[2].properties.rows[0], ['列B']);

  const delLastCol = applyDocEditOperations(before, [
    { op: 'delete_table_col', blockId: 'b3', col: 1 },
    { op: 'delete_table_col', blockId: 'b3', col: 0 },
  ], editCtx());
  assert.equal(delLastCol.ok, false);
  assert.equal(delLastCol.code, 'TABLE_BOUNDS');

  const oob = applyDocEditOperations(before, [{ op: 'update_table_cells', blockId: 'b3', updates: [{ row: 5, col: 0, value: 'x' }] }], editCtx());
  assert.equal(oob.ok, false);
  assert.equal(oob.code, 'TABLE_BOUNDS');
});

test('edit: scope, last block protection, unknown op, empty ops', () => {
  const before = makeEditFixture();
  const allIds = before.map((b) => b.id);
  const delAll = applyDocEditOperations(before, [{ op: 'delete_blocks', blockIds: allIds }], editCtx());
  assert.equal(delAll.ok, false);
  assert.equal(delAll.code, 'LAST_BLOCK_PROTECTED');
  const delOne = applyDocEditOperations(before, [{ op: 'delete_blocks', blockIds: ['b1'] }], editCtx());
  assert.equal(delOne.ok, true);
  assert.equal(delOne.risk, 'high');
  assert.ok(!delOne.nextBlocks.some((b) => b.id === 'b1'));

  const wrongPage = before.map((b) => (b.id === 'b1' ? { ...b, pageId: 'other' } : b));
  const scope = applyDocEditOperations(wrongPage, [{ op: 'replace_text', blockId: 'b1', search: '旧文本', replacement: 'x', all: true }], editCtx());
  assert.equal(scope.ok, false);
  assert.equal(scope.code, 'BLOCK_NOT_IN_PAGE');

  const notFound = applyDocEditOperations(before, [{ op: 'replace_text', blockId: 'zzz', search: 'x', replacement: 'y' }], editCtx());
  assert.equal(notFound.ok, false);
  assert.equal(notFound.code, 'BLOCK_NOT_FOUND');

  const unsupported = applyDocEditOperations(before, [{ op: 'drop_everything' }], editCtx());
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.code, 'UNSUPPORTED_OP');

  const emptyOps = applyDocEditOperations(before, [], editCtx());
  assert.equal(emptyOps.ok, false);
  assert.equal(emptyOps.code, 'OPERATION_INVALID');
});

test('edit: move risk, replace risk high, comment side effect no block change', () => {
  const before = makeEditFixture();
  const moved = applyDocEditOperations(before, [{ op: 'move_block', blockId: 'b4', afterBlockId: 'b1' }], editCtx());
  assert.equal(moved.ok, true);
  assert.equal(moved.risk, 'medium');
  assert.deepEqual(moved.nextBlocks.map((b) => b.id), ['b1', 'b4', 'b2', 'b3']);
  assert.ok(moved.diff.some((d) => d.blockId === 'b4' && d.kind === 'changed'));

  const replaced = applyDocEditOperations(before, [{ op: 'insert_blocks', replaceBlockId: 'b4', markdown: '# 标题' }], editCtx());
  assert.equal(replaced.ok, true);
  assert.equal(replaced.risk, 'high');
  assert.equal(replaced.nextBlocks.length, 4);
  assert.equal(replaced.nextBlocks[3].blockType, 'h1');

  const appended = applyDocEditOperations(before, [{ op: 'insert_blocks', markdown: '追加' }], editCtx());
  assert.equal(appended.ok, true);
  assert.equal(appended.risk, 'low');
  assert.equal(shouldAutoApplyProposal(appended.risk, { autoApplyLowRisk: true }), true);
  assert.equal(shouldAutoApplyProposal(appended.risk, { autoApplyLowRisk: false }), false);
  assert.equal(shouldAutoApplyProposal('medium', { autoApplyLowRisk: true }), false);

  const comment = applyDocEditOperations(before, [{ op: 'add_comment', blockId: 'b1', quote: '重点', content: '请确认数据来源' }], editCtx());
  assert.equal(comment.ok, true);
  assert.equal(comment.diff.length, 0);
  assert.equal(comment.sideEffects.addComments.length, 1);
  assert.equal(computeBlocksSignature(before), computeBlocksSignature(comment.nextBlocks));
  assert.equal(comment.risk, 'medium');
});

test('edit: insert_page_link escapes and format_text works; custom maxBlocks injectable', () => {
  const before = makeEditFixture();
  const link = applyDocEditOperations(before, [{ op: 'insert_page_link', blockId: 'b4', targetPageId: 'p2', label: '目标<文档>', position: 'start' }], editCtx());
  assert.equal(link.ok, true);
  assert.ok(link.nextBlocks[3].content.includes('data-page-link="true"'));
  assert.ok(link.nextBlocks[3].content.includes('目标&lt;文档&gt;'));
  const fmt = applyDocEditOperations(before, [{ op: 'format_text', blockId: 'b4', search: '末尾', style: 'bold' }], editCtx());
  assert.equal(fmt.ok, true);
  assert.equal(fmt.nextBlocks[3].content, '<strong>末尾</strong>段落');
  const tooMany = applyDocEditOperations(before, [{ op: 'insert_blocks', markdown: 'a\n\nb\n\nc' }], editCtx({ maxBlocks: 5 }));
  assert.equal(tooMany.ok, false);
  assert.equal(tooMany.code, 'OPERATION_INVALID');
  const diffSelf = diffBlockSnapshots(before, before);
  assert.equal(diffSelf.length, 0);
});

// ========== Agent loop ==========
const SAMPLE_TOOLS = [
  {
    type: 'function',
    function: { name: 'search_documents', description: 's', parameters: { type: 'object', properties: {} } },
  },
];

await testAsync('agent: tool call loop appends assistant toolCalls then tool results in order', async () => {
  const calls = [];
  const responses = [
    { content: '', reasoning: 'think', toolCalls: [{ id: 'call_1', name: 'search_documents', arguments: '{"query":"x"}' }] },
    { content: '找到文档', toolCalls: [] },
  ];
  const events = [];
  const result = await runDocsAiAgent(
    [{ role: 'user', content: '找文档' }],
    {
      tools: SAMPLE_TOOLS,
      maxSteps: 4,
      callModel: async (input, handlers) => {
        calls.push(input.messages.map((m) => ({ ...m })));
        handlers.onDelta('flow');
        return responses.shift();
      },
      executeTool: async (call, args) => {
        assert.equal(call.name, 'search_documents');
        assert.equal(args.query, 'x');
        return { content: JSON.stringify({ ok: true, hits: 1 }), choices: [{ id: 'c1', kind: 'document', label: 'doc' }] };
      },
      onEvent: (e) => events.push(e.type),
    }
  );
  assert.equal(result.status, 'completed');
  assert.equal(result.finalText, '找到文档');
  assert.equal(result.steps, 2);
  assert.equal(calls.length, 2);
  const msgs = result.messages;
  assert.deepEqual(msgs.map((m) => m.role), ['user', 'assistant', 'tool', 'assistant']);
  assert.equal(msgs[1].toolCalls[0].id, 'call_1');
  assert.equal(msgs[1].reasoning, 'think');
  assert.equal(msgs[2].toolCallId, 'call_1');
  assert.equal(msgs[2].name, 'search_documents');
  assert.equal(result.choices.length, 1);
  assert.ok(events.includes('tool_start') && events.includes('tool_end') && events.includes('done'));
});

await testAsync('agent: proposal stop awaits confirmation and preserves paired tool results', async () => {
  let called = 0;
  const result = await runDocsAiAgent(
    [{ role: 'user', content: '改文档' }],
    {
      tools: SAMPLE_TOOLS,
      maxSteps: 5,
      callModel: async () => {
        called += 1;
        return {
          content: '已生成提案',
          toolCalls: [
            { id: 'c1', name: 'propose_doc_edits', arguments: '{}' },
            { id: 'c2', name: 'propose_doc_edits', arguments: '{}' },
          ],
        };
      },
      executeTool: async () => ({ content: '{"ok":true}', proposalId: 'prop_1', stopAgent: true }),
    }
  );
  assert.equal(called, 1);
  assert.equal(result.status, 'awaiting_confirmation');
  assert.deepEqual(result.proposalIds, ['prop_1']);
  const toolMsgs = result.messages.filter((m) => m.role === 'tool');
  assert.equal(toolMsgs.length, 2);
  assert.equal(toolMsgs[0].toolCallId, 'c1');
  assert.equal(toolMsgs[1].toolCallId, 'c2');
  assert.ok(toolMsgs[1].content.includes('SKIPPED_AFTER_STOP'));
});

await testAsync('agent: malformed args and throwing executor become structured tool errors', async () => {
  let executed = 0;
  const responses = [
    {
      content: '',
      toolCalls: [
        { id: 'bad', name: 'search_documents', arguments: '{not json' },
        { id: 'boom', name: 'search_documents', arguments: '{}' },
      ],
    },
    { content: 'done', toolCalls: [] },
  ];
  const result = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 3,
    callModel: async () => responses.shift(),
    executeTool: async () => {
      executed += 1;
      throw new Error('disk offline');
    },
  });
  assert.equal(executed, 1);
  assert.equal(result.status, 'completed');
  const toolMsgs = result.messages.filter((m) => m.role === 'tool');
  assert.equal(toolMsgs.length, 2);
  assert.ok(toolMsgs[0].content.includes('TOOL_ARGUMENT_INVALID'));
  assert.ok(toolMsgs[1].content.includes('TOOL_EXECUTION_FAILED'));
  assert.equal(result.stepsLog[0].argsValid, false);
  assert.equal(result.stepsLog[1].errorCode, 'TOOL_EXECUTION_FAILED');
});

await testAsync('agent: maxSteps enforced and cancellation short-circuits', async () => {
  let calls = 0;
  const loopRes = await runDocsAiAgent([{ role: 'user', content: 'loop' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    callModel: async () => {
      calls += 1;
      return { content: '', toolCalls: [{ id: `c${calls}`, name: 'search_documents', arguments: '{}' }] };
    },
    executeTool: async () => ({ content: '{"ok":true}' }),
  });
  assert.equal(calls, 2);
  assert.equal(loopRes.status, 'max_steps');
  assert.equal(loopRes.error.code, 'MAX_STEPS');

  let called = 0;
  const cancelRes = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    isCancelled: () => true,
    callModel: async () => {
      called += 1;
      return { content: '', toolCalls: [] };
    },
    executeTool: async () => ({ content: '' }),
  });
  assert.equal(called, 0);
  assert.equal(cancelRes.status, 'cancelled');
});

await testAsync('agent: model errors normalized, tool result truncated safely, generic tool names', async () => {
  const errRes = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    callModel: async () => {
      throw { code: 'rate_limited', message: 'slow down', retryable: true };
    },
    executeTool: async () => ({ content: '' }),
  });
  assert.equal(errRes.status, 'error');
  assert.equal(errRes.error.code, 'rate_limited');
  assert.equal(errRes.error.retryable, true);

  const big = 'x'.repeat(200);
  const responses = [
    { content: '', toolCalls: [{ id: 'g1', name: 'custom_generic_tool', arguments: '{"k":1}' }] },
    { content: 'ok', toolCalls: [] },
  ];
  const res = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: [],
    maxSteps: 2,
    maxToolResultChars: 30,
    callModel: async () => responses.shift(),
    executeTool: async (call, args) => {
      assert.equal(call.name, 'custom_generic_tool');
      assert.equal(args.k, 1);
      return { content: big };
    },
  });
  assert.equal(res.status, 'completed');
  const toolMsg = res.messages.find((m) => m.role === 'tool');
  assert.ok(toolMsg.content.length < 200);
  assert.equal(JSON.parse(toolMsg.content).truncated, true);
});

await testAsync('agent: consecutive failed turns trip loop breaker & sanitize invalid JSON in history', async () => {
  let calls = 0;
  const seenInvalidInHistory = [];
  const result = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 6,
    callModel: async (input) => {
      calls += 1;
      for (const msg of input.messages) {
        if (msg.role === 'assistant' && Array.isArray(msg.toolCalls)) {
          for (const tc of msg.toolCalls) {
            // Every toolCall argument sent back to model MUST parse as valid JSON.
            JSON.parse(tc.arguments);
            seenInvalidInHistory.push(tc.arguments);
          }
        }
      }
      return {
        content: 'retrying',
        finishReason: 'length',
        toolCalls: [{ id: `f${calls}`, name: 'propose_doc_edits', arguments: '{"pageId":"p1","operations":[{"op":"insert_blocks","markdown":"unterminated' }],
      };
    },
    executeTool: async () => ({ content: '{"ok":true}' }),
  });
  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'OUTPUT_TRUNCATED');
  assert.equal(calls, 2);
  assert.equal(seenInvalidInHistory.length, 1);
  assert.equal(JSON.parse(seenInvalidInHistory[0])._invalid_json, true);
});

console.log(`ALL_PASSED (${passed} tests)`);
