import assert from 'node:assert/strict';
import {
  isSafeHttpUrl,
  normalizeSafeLinkUrl,
  parseMemoBlocks,
  parseMemoInline,
  applyMemoInlineFormat,
  continueMemoListOnEnter,
} from '../src/utils/memoMarkdown.ts';
import { toggleMemoLineCheckbox } from '../src/utils/memoChecklist.ts';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('parseMemoBlocks parses mixed headings, checklists, bullets, numbers, quotes, dividers, and fenced code', () => {
  const md = [
    '## 周五发版检查',
    '核心关注 **稳定性** 与 ==对比度==',
    '- [ ] 核对哈希',
    '- [x] 同步主干',
    '• 兼容圆点条目',
    '1. 第一步验证',
    '2. 第二步封包',
    '> 保持离线零依赖',
    '> 持续守卫边界',
    '---',
    '```powershell',
    'pnpm build',
    '```',
  ].join('\n');

  const blocks = parseMemoBlocks(md);
  assert.equal(blocks.length, 10);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].level, 2);
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'checkbox');
  assert.equal(blocks[2].checked, false);
  assert.equal(blocks[2].lineIndex, 2);
  assert.equal(blocks[3].type, 'checkbox');
  assert.equal(blocks[3].checked, true);
  assert.equal(blocks[3].lineIndex, 3);
  assert.equal(blocks[4].type, 'bullet');
  assert.equal(blocks[4].text, '兼容圆点条目');
  assert.equal(blocks[5].type, 'numbered');
  assert.equal(blocks[5].order, 1);
  assert.equal(blocks[6].type, 'numbered');
  assert.equal(blocks[6].order, 2);
  assert.equal(blocks[7].type, 'quote');
  assert.deepEqual(blocks[7].lines, ['保持离线零依赖', '持续守卫边界']);
  assert.equal(blocks[8].type, 'divider');
  assert.equal(blocks[9].type, 'code');
  assert.equal(blocks[9].language, 'powershell');
  assert.equal(blocks[9].code, 'pnpm build');

  // Verify lineIndex compatibility with toggleMemoLineCheckbox on mixed content
  const toggled = toggleMemoLineCheckbox(md, blocks[2].lineIndex);
  const reBlocks = parseMemoBlocks(toggled);
  assert.equal(reBlocks[2].type, 'checkbox');
  assert.equal(reBlocks[2].checked, true);
  assert.equal(reBlocks[9].type, 'code');
  assert.equal(reBlocks[9].code, 'pnpm build');
});

test('parseMemoBlocks recovers gracefully from unterminated fenced code blocks at EOF', () => {
  const md = '```ts\nconst x = 1;\nconsole.log(x);';
  const blocks = parseMemoBlocks(md);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'code');
  assert.equal(blocks[0].language, 'ts');
  assert.equal(blocks[0].code, 'const x = 1;\nconsole.log(x);');
});

test('parseMemoInline handles bold, italic, strike, highlight, inline code, safe links, and blocks XSS schemes', () => {
  const tokens = parseMemoInline(
    '看 **重点**、*斜体*、~~废弃~~、==高亮==、`**字面量**` 与 [官网](https://example.com) 及 https://docs.local/a。'
  );
  assert.ok(tokens.some((t) => t.type === 'bold' && t.text === '重点'));
  assert.ok(tokens.some((t) => t.type === 'italic' && t.text === '斜体'));
  assert.ok(tokens.some((t) => t.type === 'strike' && t.text === '废弃'));
  assert.ok(tokens.some((t) => t.type === 'highlight' && t.text === '高亮'));
  assert.ok(tokens.some((t) => t.type === 'code' && t.text === '**字面量**'));
  assert.ok(tokens.some((t) => t.type === 'link' && t.label === '官网' && t.href === 'https://example.com'));
  assert.ok(tokens.some((t) => t.type === 'link' && t.href === 'https://docs.local/a'));
  assert.ok(tokens[tokens.length - 1].type === 'text' && tokens[tokens.length - 1].text === '。');

  // Arithmetic spaces must NOT trigger italic
  const mathTokens = parseMemoInline('面积 3 * 4 * 5 平方');
  assert.equal(mathTokens.length, 1);
  assert.equal(mathTokens[0].type, 'text');

  // Unsafe javascript: scheme MUST stay inert plain text
  const xssTokens = parseMemoInline('[点击](javascript:alert(1))');
  assert.equal(xssTokens.some((t) => t.type === 'link'), false);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(normalizeSafeLinkUrl('javascript:alert(1)'), null);
  assert.equal(normalizeSafeLinkUrl('example.com/docs'), 'https://example.com/docs');
});

test('applyMemoInlineFormat wraps, unwraps without double-wrapping, links safely, and clears formatting', () => {
  const wrap = applyMemoInlineFormat('部署核心模块', 2, 4, 'bold');
  assert.equal(wrap.nextText, '部署**核心**模块');
  assert.equal(wrap.nextStart, 4);
  assert.equal(wrap.nextEnd, 6);

  // Calling bold again on same selection unwraps cleanly
  const unwrap = applyMemoInlineFormat(wrap.nextText, wrap.nextStart, wrap.nextEnd, 'bold');
  assert.equal(unwrap.nextText, '部署核心模块');
  assert.equal(unwrap.nextStart, 2);
  assert.equal(unwrap.nextEnd, 4);

  // Highlight + clear roundtrip
  const hi = applyMemoInlineFormat('关键路径', 0, 4, 'highlight');
  assert.equal(hi.nextText, '==关键路径==');
  const cleared = applyMemoInlineFormat(hi.nextText, 0, hi.nextText.length, 'clear');
  assert.equal(cleared.nextText, '关键路径');

  // Link formatting normalizes bare domain and rejects javascript:
  const linked = applyMemoInlineFormat('参考手册', 0, 4, 'link', 'github.com/test');
  assert.equal(linked.nextText, '[参考手册](https://github.com/test)');
  const badLink = applyMemoInlineFormat('参考手册', 0, 4, 'link', 'javascript:void(0)');
  assert.equal(badLink.nextText, '参考手册');
});

test('continueMemoListOnEnter continues checklists, numbered lists, bullets, quotes, and exits on empty marker', () => {
  const chkNext = continueMemoListOnEnter('- [x] 完成校验', '- [x] 完成校验'.length);
  assert.ok(chkNext);
  assert.equal(chkNext.nextText, '- [x] 完成校验\n- [ ] ');

  const numNext = continueMemoListOnEnter('1. 准备数据', '1. 准备数据'.length);
  assert.ok(numNext);
  assert.equal(numNext.nextText, '1. 准备数据\n2. ');

  const quoteNext = continueMemoListOnEnter('> 第一句引用', '> 第一句引用'.length);
  assert.ok(quoteNext);
  assert.equal(quoteNext.nextText, '> 第一句引用\n> ');

  // Empty marker exits list mode
  const exitChk = continueMemoListOnEnter('- [ ] 第一项\n- [ ] ', '- [ ] 第一项\n- [ ] '.length);
  assert.ok(exitChk);
  assert.equal(exitChk.nextText, '- [ ] 第一项\n');

  // Plain prose returns null (browser default newline)
  assert.equal(continueMemoListOnEnter('普通正文段落', 6), null);
});

console.log(`ALL_PASSED (${passed} tests)`);
