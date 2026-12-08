import assert from 'node:assert/strict';
import {
  isRichMemoHtml,
  memoContentToRichHtml,
  sanitizeMemoHtml,
  memoHtmlToPlainText,
  extractMemoChecklistItems,
  convertMemoHtmlChecklistMode,
  renderInlineMarkdownToHtml,
} from '../src/utils/memoRichContent.ts';
import {
  createMemoHistory,
  pushMemoHistory,
  undoMemoHistory,
  redoMemoHistory,
  canUndoMemoHistory,
  canRedoMemoHistory,
} from '../src/utils/memoHistory.ts';
import { filterMemos } from '../src/utils/memoChecklist.ts';
import { extractTasksFromMemo } from '../src/utils/tasksEngine.ts';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('renderInlineMarkdownToHtml supports layered bold+highlight, bold+italic, and rejects javascript links', () => {
  const layered = renderInlineMarkdownToHtml('**==核心高亮==** 与 ***粗斜重点*** 与 **含~~删除~~内容**');
  assert.equal(
    layered,
    '<strong><mark>核心高亮</mark></strong> 与 <strong><em>粗斜重点</em></strong> 与 <strong>含<del>删除</del>内容</strong>'
  );

  const xss = renderInlineMarkdownToHtml('[点击](javascript:alert(1))');
  assert.equal(xss.includes('<a '), false);
  assert.equal(xss.includes('javascript:'), true);
});

test('memoContentToRichHtml converts legacy Markdown losslessly including code blocks with HTML text', () => {
  const legacy = [
    '## 周五发版',
    '确认 **核心稳定性** 与 ==对比度==',
    '- [ ] 核对哈希',
    '- [x] 推送主干',
    '```html',
    '<div class="demo">hello</div>',
    '```',
  ].join('\n');

  assert.equal(isRichMemoHtml(legacy), false);
  const html = memoContentToRichHtml(legacy);
  assert.ok(html.includes('<h2>周五发版</h2>'));
  assert.ok(html.includes('<strong>核心稳定性</strong>'));
  assert.ok(html.includes('<mark>对比度</mark>'));
  assert.ok(html.includes('data-memo-todo="false"'));
  assert.ok(html.includes('data-memo-todo="true"'));
  assert.ok(html.includes('data-memo-code-block="true"'));
  assert.ok(html.includes('&lt;div'));
  assert.equal(html.includes('<div class="demo">'), false);
});

test('sanitizeMemoHtml strips XSS vectors, event handlers, and unsafe hrefs while keeping safe rich tags', () => {
  const dirty =
    '<div onclick="evil()"><strong>安全</strong><script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:evil()">坏链</a><a href="https://example.com">好链</a><mark style="background:red">高亮</mark></div>';
  const clean = sanitizeMemoHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('style='), false);
  assert.ok(clean.includes('<strong>安全</strong>'));
  assert.ok(clean.includes('href="https://example.com"'));
  assert.ok(clean.includes('<mark>高亮</mark>'));
});

test('rich HTML memos support clean plain-text search, checklist extraction, task conversion, and bidirectional checklist toggle', () => {
  const richHtml =
    '<div><strong>重要提醒</strong></div><div data-memo-todo="false"><span data-memo-check="false" contenteditable="false"></span><strong>核对</strong> 构建哈希</div><div data-memo-todo="true"><span data-memo-check="true" contenteditable="false"></span>已完成条目</div>';

  // Search must NOT falsely match HTML tag names like `strong` or `contenteditable`
  const memos = [
    { id: 'm1', title: '发版卡片', content: richHtml, isPinned: false, theme: 'purple', createdAt: 1, updatedAt: 1 },
  ];
  assert.equal(filterMemos(memos, 'strong', 'all').length, 0);
  assert.equal(filterMemos(memos, 'contenteditable', 'all').length, 0);
  assert.equal(filterMemos(memos, '构建哈希', 'all').length, 1);

  // Extract unchecked checklist items without HTML tag leakage
  const items = extractMemoChecklistItems(richHtml);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], { text: '核对 构建哈希', checked: false });
  assert.deepEqual(items[1], { text: '已完成条目', checked: true });

  const tasks = extractTasksFromMemo({ title: '发版卡片', content: richHtml });
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].title, '核对 构建哈希');

  // Bidirectional checklist conversion preserves inline <strong> formatting
  const plainBlocks = convertMemoHtmlChecklistMode(richHtml);
  assert.equal(extractMemoChecklistItems(plainBlocks).length, 0);
  assert.ok(plainBlocks.includes('<strong>核对</strong>'));

  const backToChecklist = convertMemoHtmlChecklistMode(plainBlocks);
  assert.equal(extractMemoChecklistItems(backToChecklist).length, 3);
  assert.ok(backToChecklist.includes('<strong>核对</strong>'));

  // Legacy span-based checklist HTML migrates cleanly to pure CSS checklist rows
  assert.equal(sanitizeMemoHtml(richHtml).includes('data-memo-check'), false);
  const pureRowHtml = memoContentToRichHtml('- [ ] 纯行任务\n- [x] 已完成');
  assert.equal(pureRowHtml.includes('data-memo-check'), false);
  assert.deepEqual(extractMemoChecklistItems(pureRowHtml), [
    { text: '纯行任务', checked: false },
    { text: '已完成', checked: true },
  ]);

  const plainText = memoHtmlToPlainText(richHtml);
  assert.ok(plainText.includes('- [ ] 核对 构建哈希'));
  assert.ok(plainText.includes('- [x] 已完成条目'));
  assert.equal(plainText.includes('<strong>'), false);
});

test('memoHistory supports discrete formatting checkpoints, typing coalescing, multi-step undo, and redo', () => {
  let h = createMemoHistory('<div>原始文本</div>', 1000);
  assert.equal(canUndoMemoHistory(h), false);
  assert.equal(canRedoMemoHistory(h), false);

  // Coalesced rapid typing pushes one entry then updates present within 550ms
  h = pushMemoHistory(h, '<div>原始文本A</div>', { start: 5, end: 5 }, { coalesce: true }, 1100);
  h = pushMemoHistory(h, '<div>原始文本AB</div>', { start: 6, end: 6 }, { coalesce: true }, 1250);
  assert.equal(h.past.length, 1);

  // Discrete toolbar actions (bold + highlight) ALWAYS create distinct undo steps even within 50ms
  h = pushMemoHistory(h, '<div><strong>原始文本AB</strong></div>', { start: 0, end: 6 }, { coalesce: false }, 1270);
  h = pushMemoHistory(h, '<div><strong><mark>原始文本AB</mark></strong></div>', { start: 0, end: 6 }, { coalesce: false }, 1290);
  assert.equal(h.past.length, 3);
  assert.equal(canUndoMemoHistory(h), true);

  // Multi-step Ctrl+Z
  const u1 = undoMemoHistory(h);
  assert.ok(u1);
  assert.equal(u1.snapshot.content, '<div><strong>原始文本AB</strong></div>');

  const u2 = undoMemoHistory(u1.nextState);
  assert.ok(u2);
  assert.equal(u2.snapshot.content, '<div>原始文本AB</div>');

  const u3 = undoMemoHistory(u2.nextState);
  assert.ok(u3);
  assert.equal(u3.snapshot.content, '<div>原始文本</div>');
  assert.equal(canUndoMemoHistory(u3.nextState), false);
  assert.equal(canRedoMemoHistory(u3.nextState), true);

  // Ctrl+Y Redo
  const r1 = redoMemoHistory(u3.nextState);
  assert.ok(r1);
  assert.equal(r1.snapshot.content, '<div>原始文本AB</div>');

  // New edit after undo clears redo branch
  const branched = pushMemoHistory(r1.nextState, '<div>新分支</div>', undefined, { coalesce: false }, 2000);
  assert.equal(canRedoMemoHistory(branched), false);

  // Rapid typing immediately after a sealed discrete checkpoint MUST NOT overwrite that checkpoint
  const afterDiscrete = pushMemoHistory(branched, '<div>新分支X</div>', { start: 4, end: 4 }, { coalesce: true }, 2050);
  assert.equal(afterDiscrete.past[afterDiscrete.past.length - 1].content, '<div>新分支</div>');
  const afterDiscrete2 = pushMemoHistory(afterDiscrete, '<div>新分支XY</div>', { start: 5, end: 5 }, { coalesce: true }, 2120);
  assert.equal(afterDiscrete2.past[afterDiscrete2.past.length - 1].content, '<div>新分支</div>');
  assert.equal(afterDiscrete2.present.content, '<div>新分支XY</div>');
});

test('convertMemoHtmlChecklistMode conserves bare first-line inline content + sibling divs and strips zero-width placeholders', () => {
  // Exact DOM shape produced when typing Line 1 then Enter then Line 2 in contentEditable
  const bareFirstLineHtml = '核心<strong><mark>测试重点</mark></strong><div><em>第二行斜体</em></div><div><u><s>第三行叠层</s></u></div>';
  const checklist = convertMemoHtmlChecklistMode(bareFirstLineHtml);
  const items = extractMemoChecklistItems(checklist);
  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((x) => x.text),
    ['核心测试重点', '第二行斜体', '第三行叠层']
  );
  assert.ok(checklist.includes('<strong><mark>测试重点</mark></strong>'));
  assert.ok(checklist.includes('<em>第二行斜体</em>'));
  assert.ok(checklist.includes('<u><s>第三行叠层</s></u>'));

  // Zero-width typing carriers (`\u200B`) MUST NOT leak into persisted sanitized HTML
  const dirtyCarrier = '<div><code>\u200Bpnpm check</code> 与 <mark>\u200B高亮</mark></div>';
  const cleaned = sanitizeMemoHtml(dirtyCarrier);
  assert.equal(cleaned.includes('\u200B'), false);
  assert.equal(cleaned, '<div><code>pnpm check</code> 与 <mark>高亮</mark></div>');
});

console.log(`ALL_PASSED (${passed} tests)`);
