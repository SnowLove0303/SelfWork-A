import assert from 'node:assert/strict';

import {
  estimateTextTokens,
  estimateMessagesTokens,
  computeContextTelemetry,
  detectContextOverflow,
  sanitizeHistoryMessages,
  pruneToolResults,
  compactMessages,
  prepareContextMessages,
  mergeUsage,
  mergeContextSummaries,
  HISTORY_SUMMARY_PREFIX,
} from '../src/utils/docsAiContextEngine.ts';
import { normalizeToolArguments } from '../src/utils/docsAiArgsEngine.ts';
import {
  extractDocumentCitations,
  parseDocCitationHref,
  buildCitationHref,
} from '../src/utils/docsAiCitationEngine.ts';
import {
  tokenizeSearchText,
  buildChunksForDocument,
  rankRetrievalSources,
  focusSnippet,
} from '../src/utils/docRetrievalEngine.ts';
import { rankDocumentCandidates } from '../src/utils/docSearchEngine.ts';
import { runDocsAiAgent, sanitizeToolCallArgumentsForHistory } from '../src/utils/docsAiAgentEngine.ts';
import { applyDocEditOperations, computeBlocksSignature, shouldAutoApplyProposal } from '../src/utils/docEditEngine.ts';
import {
  DOCS_AI_SYSTEM_PROMPT,
  DOCS_AI_TOOLS,
  AI_ERROR_LABELS,
  buildDocsAiSystemPrompt,
  buildDocsAiRuntimeContext,
} from '../src/components/docs/ai/docsAiCatalog.ts';
import {
  DOCS_AI_CONTEXT_POLICY,
  DOCS_AI_AGENT_RETRY_POLICY,
  DOCS_AI_RUNTIME_PERSIST_POLICY,
  DOCS_AI_ARG_NORMALIZE_CONFIG,
  DOCS_AI_ERROR_ACTIONS,
  DOCS_AI_SKILL_TEMPLATES,
  DOCS_AI_CITATION_PROTOCOL,
  DOCS_AI_RETRIEVAL_POLICY,
  DOCS_AI_TOOL_META,
  DOCS_AI_INLINE_REVIEW_POLICY,
  DOCS_AI_TURN_INTENT_POLICY,
  classifyDocsAiTurnIntent,
  resolveDocsAiErrorAction,
  resolveModelHint,
  errorActionRequiresSettings,
  resolveSkillTemplate,
  sanitizeCustomInstructions,
  buildInlineReviewInstruction,
} from '../src/components/docs/ai/docsAiPolicies.ts';
import {
  streamDocsAiModelTurn,
  validateDocsAiCitations,
} from '../src/components/docs/ai/docsAiConversationStream.ts';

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

// ==================== Context Engine ====================

test('context: token estimation uses injected charsPerToken and message overhead', () => {
  assert.equal(estimateTextTokens('', 2), 0);
  assert.equal(estimateTextTokens('你好世界', 2), 2);
  assert.equal(estimateTextTokens('abc', 0), 3, 'invalid rate falls back safely');
  const a = estimateMessagesTokens([{ role: 'user', content: 'x'.repeat(40) }], 2);
  assert.ok(a >= 20 && a <= 30, `unexpected estimate ${a}`);
  const two = estimateMessagesTokens(
    [
      { role: 'user', content: 'x'.repeat(40) },
      { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'read_document', arguments: '{"pageId":"p1"}' }] },
    ],
    2
  );
  assert.ok(two > a);
});

test('context: telemetry thresholds nearLimit/saturated/higher ratio', () => {
  const policy = {
    budgetTokens: 100,
    charsPerToken: 2,
    pruneTriggerRatio: 0.5,
    compactTriggerRatio: 0.8,
  };
  const small = computeContextTelemetry([{ role: 'user', content: 'hello' }], policy);
  assert.equal(small.budgetTokens, 100);
  assert.equal(small.nearLimit, false);
  assert.equal(small.saturated, false);
  assert.equal(small.messageCount, 1);
  assert.equal(small.toolMessageCount, 0);

  const big = computeContextTelemetry([{ role: 'user', content: 'x'.repeat(180) }], policy);
  assert.equal(big.nearLimit, true);
  assert.ok(big.usageRatio > 0.8);
  assert.equal(big.saturated, true);
});

test('context: overflow detection uses injected patterns and ignores empty patterns', () => {
  assert.equal(detectContextOverflow('Error: Maximum Context Length exceeded', ['maximum context length']), true);
  assert.equal(detectContextOverflow('上下文长度超出限制', ['超出上下文', '上下文长度']), true);
  assert.equal(detectContextOverflow('rate limited', ['maximum context length']), false);
  assert.equal(detectContextOverflow('maximum context length', []), false);
  assert.equal(detectContextOverflow(null, ['maximum context length']), false);
});

test('context: sanitizeHistoryMessages synthesizes dangling tool results and drops orphans deterministically', () => {
  const input = [
    { role: 'user', content: '开始' },
    {
      role: 'assistant',
      content: '',
      toolCalls: [
        { id: 'c1', name: 'find_content', arguments: '{"pageId":"p1"}' },
        { id: 'c2', name: 'read_blocks', arguments: '{"blockIds":["b1"]}' },
      ],
    },
    { role: 'tool', toolCallId: 'c2', name: 'read_blocks', content: 'res2' },
    { role: 'tool', toolCallId: 'orphan', name: 'x', content: 'orphan' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c3', name: 'read_document', arguments: '{}' }] },
    { role: 'user', content: '插话' },
    { role: 'tool', toolCallId: 'c3', name: 'read_document', content: 'late' },
  ];
  const snapshot = JSON.stringify(input);
  const out = sanitizeHistoryMessages(input);
  assert.equal(JSON.stringify(input), snapshot, 'input must not be mutated');
  assert.deepEqual(
    out.map((m) => `${m.role}:${m.toolCallId || ''}`),
    ['user:', 'assistant:', 'tool:c1', 'tool:c2', 'assistant:', 'tool:c3', 'user:']
  );
  const c1 = out[2];
  assert.equal(c1.name, 'find_content');
  assert.equal(JSON.parse(c1.content).errorCode, 'TOOL_RESULT_MISSING');
  assert.equal(out[3].content, 'res2');
  const c3 = out[5];
  assert.equal(JSON.parse(c3.content).errorCode, 'TOOL_RESULT_MISSING');
});

test('context: pruneToolResults only shrinks old tool content and preserves pairing', () => {
  const policy = { maxToolResultChars: 100, keepRecentToolResults: 1 };
  const big = 'A'.repeat(500);
  const messages = [
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'old', name: 'read_document', arguments: '{}' }] },
    { role: 'tool', toolCallId: 'old', name: 'read_document', content: big },
    { role: 'assistant', content: '', toolCalls: [{ id: 'new', name: 'find_content', arguments: '{}' }] },
    { role: 'tool', toolCallId: 'new', name: 'find_content', content: 'B'.repeat(300) },
  ];
  const res = pruneToolResults(messages, policy);
  assert.equal(res.prunedCount, 2);
  assert.equal(messages[2].content, big, 'input untouched');
  const oldContent = res.messages[2].content;
  assert.ok(oldContent.length < big.length);
  assert.equal(JSON.parse(oldContent).pruned, true);
  const newContent = res.messages[4].content;
  assert.ok(newContent.length <= 100, `recent tool should clamp to max chars, got ${newContent.length}`);
  assert.equal(JSON.parse(newContent).truncated, true);
  assert.equal(res.messages[1].toolCalls[0].id, res.messages[2].toolCallId);
  assert.equal(res.messages[3].toolCalls[0].id, res.messages[4].toolCallId);

  const small = [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'x', arguments: '{}' }] },
    { role: 'tool', toolCallId: 'c1', name: 'x', content: 'short' },
  ];
  const noop = pruneToolResults(small, policy);
  assert.equal(noop.prunedCount, 0);
  assert.equal(noop.messages[2].content, 'short');
});

test('context: compactMessages keeps system prefix + complete recent tool group with deterministic summary', () => {
  const policy = { keepRecentMessages: 2, maxSummaryChars: 200 };
  const messages = [
    { role: 'system', content: 'base' },
    { role: 'user', content: '较早的问题'.repeat(10) },
    { role: 'assistant', content: '', toolCalls: [{ id: 'old_call', name: 'read_document', arguments: '{}' }] },
    { role: 'tool', toolCallId: 'old_call', name: 'read_document', content: '旧工具结果'.repeat(30) },
    { role: 'user', content: '最近问题' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c_recent', name: 'find_content', arguments: '{}' }] },
    { role: 'tool', toolCallId: 'c_recent', name: 'find_content', content: '最近工具结果' },
  ];
  const first = compactMessages(messages, policy);
  const second = compactMessages(messages, policy);
  assert.deepEqual(first, second, 'compaction must be deterministic');
  assert.equal(first.compacted, true);
  assert.ok(first.droppedCount > 0);
  assert.equal(first.messages[0].role, 'system');
  assert.equal(first.messages[0].content, 'base');
  assert.equal(first.messages[1].role, 'system');
  assert.ok(first.messages[1].content.startsWith('[历史上下文摘要]'));
  assert.ok(first.messages[1].content.includes('用户:'));
  assert.ok(first.messages[1].content.length <= 260);
  const keptAssistantIdx = first.messages.findIndex((m) => m.role === 'assistant' && m.toolCalls?.[0]?.id === 'c_recent');
  assert.ok(keptAssistantIdx > 0, 'recent assistant tool call kept');
  assert.equal(first.messages[keptAssistantIdx + 1].toolCallId, 'c_recent');
  assert.ok(!first.messages.some((m) => m.toolCallId === 'old_call'));

  const noop = compactMessages([{ role: 'system', content: 's' }, { role: 'user', content: 'u' }], { keepRecentMessages: 6, maxSummaryChars: 200 });
  assert.equal(noop.compacted, false);

  const forced = compactMessages(
    [
      { role: 'system', content: 's' },
      { role: 'user', content: 'u1' },
      { role: 'assistant', content: 'a1' },
      { role: 'user', content: 'u2' },
      { role: 'assistant', content: 'a2' },
    ],
    { keepRecentMessages: 10, maxSummaryChars: 200 },
    { force: true }
  );
  assert.equal(forced.compacted, true);
  assert.ok(forced.droppedCount >= 1);
});

test('context: prepareContextMessages no-op / prune+compact on saturation, forceCompact supported', () => {
  const bigPolicy = {
    ...DOCS_AI_CONTEXT_POLICY,
    budgetTokens: 400000,
  };
  const tiny = prepareContextMessages(
    [
      { role: 'system', content: 'sys' },
      { role: 'user', content: '你好' },
    ],
    bigPolicy
  );
  assert.equal(tiny.compacted, false);
  assert.equal(tiny.prunedCount, 0);
  assert.equal(tiny.telemetry.messageCount, 2);
  assert.equal(tiny.telemetry.nearLimit, false);

  const tightPolicy = {
    ...DOCS_AI_CONTEXT_POLICY,
    budgetTokens: 160,
    charsPerToken: 2,
    pruneTriggerRatio: 0.35,
    compactTriggerRatio: 0.55,
    maxToolResultChars: 120,
    keepRecentToolResults: 1,
    maxSummaryChars: 160,
    keepRecentMessages: 3,
  };
  const longText = '长文本工具结果'.repeat(80);
  const messages = [
    { role: 'system', content: 'sys' },
    { role: 'user', content: '第一轮问题' },
    { role: 'assistant', content: '', toolCalls: [{ id: 't1', name: 'read_document', arguments: '{}' }] },
    { role: 'tool', toolCallId: 't1', name: 'read_document', content: longText },
    { role: 'assistant', content: '第一轮回答' },
    { role: 'user', content: '第二轮问题' },
    { role: 'assistant', content: '', toolCalls: [{ id: 't2', name: 'find_content', arguments: '{}' }] },
    { role: 'tool', toolCallId: 't2', name: 'find_content', content: longText },
  ];
  const res = prepareContextMessages(messages, tightPolicy);
  assert.ok(res.prunedCount >= 1);
  assert.equal(res.compacted, true);
  assert.ok(res.droppedCount >= 1);
  assert.equal(res.telemetry.compacted, true);
  assert.ok((res.telemetry.compactionCount ?? 0) >= 1);
  assert.ok(res.summary.length > 0);
  assert.ok(res.messages.some((m) => m.role === 'system' && m.content.startsWith('[历史上下文摘要]')));
  for (let i = 0; i < res.messages.length; i += 1) {
    const m = res.messages[i];
    if (m.role === 'assistant' && m.toolCalls?.length) {
      for (const call of m.toolCalls) {
        const next = res.messages[i + 1];
        assert.ok(next && next.role === 'tool' && next.toolCallId === call.id, 'pairing preserved after compaction');
      }
    }
  }

  const forced = prepareContextMessages(messages, { ...tightPolicy, budgetTokens: 400000, compactTriggerRatio: 0.99, pruneTriggerRatio: 0.99 }, { forceCompact: true });
  assert.equal(forced.compacted, true);
});

test('context: mergeUsage sums token fields additively', () => {
  const a = mergeUsage(undefined, { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
  assert.deepEqual(a, { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
  const b = mergeUsage(a, { promptTokens: 2, completionTokens: 3, totalTokens: 5 });
  assert.deepEqual(b, { promptTokens: 12, completionTokens: 8, totalTokens: 20 });
  assert.deepEqual(mergeUsage(a, undefined), a);
});

// ==================== Args Engine ====================

test('args: snake_case aliases + numeric/boolean string coercion + nested repair', () => {
  const res = normalizeToolArguments(
    'find_content',
    {
      page_id: 'p1',
      block_id: 'b1',
      heading_path: ['风险与对策'],
      row_index: '2',
      col_name: '状态',
      case_sensitive: 'true',
      extra_unknown: 'keep',
    },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.args.pageId, 'p1');
  assert.equal(res.args.blockId, 'b1');
  assert.deepEqual(res.args.headingPath, ['风险与对策']);
  assert.equal(res.args.rowIndex, 2);
  assert.equal(res.args.colName, '状态');
  assert.equal(res.args.caseSensitive, true);
  assert.equal(res.args.extra_unknown, 'keep');
  assert.ok(res.repairs.some((r) => r.includes('page_id->pageId')));
  assert.ok(res.repairs.some((r) => r.includes('rowIndex:number')));
  assert.ok(res.repairs.some((r) => r.includes('caseSensitive:boolean')));
});

test('args: canonical key never overwritten by alias regardless of key order', () => {
  const res = normalizeToolArguments(
    'read_document',
    { pageId: 'canon', page_id: 'alias' },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(res.ok, true);
  assert.equal(res.args.pageId, 'canon');
  assert.ok(res.repairs.some((r) => r.includes('dropped_alias')));

  const res2 = normalizeToolArguments(
    'read_document',
    { page_id: 'alias', pageId: 'canon' },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(res2.ok, true);
  assert.equal(res2.args.pageId, 'canon');
});

test('args: single operation object, op alias, content alias and string blocks converted', () => {
  const single = normalizeToolArguments(
    'propose_doc_edits',
    {
      page_id: 'p1',
      summary: '插入',
      operations: { op: 'insert_blocks', content: '# 标题\n正文' },
    },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(single.ok, true, JSON.stringify(single));
  assert.equal(single.args.pageId, 'p1');
  assert.ok(Array.isArray(single.args.operations));
  assert.equal(single.args.operations.length, 1);
  assert.equal(single.args.operations[0].op, 'insert_blocks');
  assert.equal(single.args.operations[0].markdown, '# 标题\n正文');
  assert.equal(single.args.operations[0].content, undefined);

  const blocksRes = normalizeToolArguments(
    'propose_doc_edits',
    {
      pageId: 'p1',
      operations: [{ op: 'insert_blocks', blocks: ['段落一', '段落二'] }],
    },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(blocksRes.ok, true, JSON.stringify(blocksRes));
  assert.deepEqual(blocksRes.args.operations[0].blocks, [
    { blockType: 'p', content: '段落一' },
    { blockType: 'p', content: '段落二' },
  ]);

  const opAlias = normalizeToolArguments(
    'propose_doc_edits',
    { pageId: 'p1', operations: [{ op: 'delete', block_ids: ['b1'] }] },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(opAlias.ok, true, JSON.stringify(opAlias));
  assert.equal(opAlias.args.operations[0].op, 'delete_blocks');
  assert.deepEqual(opAlias.args.operations[0].blockIds, ['b1']);

  const nestedNum = normalizeToolArguments(
    'propose_doc_edits',
    {
      pageId: 'p1',
      operations: [{ op: 'update_table_cells', block_id: 't1', updates: [{ row: '1', col: '0', value: 'ok' }] }],
    },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(nestedNum.ok, true, JSON.stringify(nestedNum));
  assert.equal(nestedNum.args.operations[0].updates[0].row, 1);
  assert.equal(nestedNum.args.operations[0].updates[0].col, 0);
});

test('args: JSON-string operations parsed; malformed JSON returns structured error without mutation', () => {
  const raw = JSON.stringify({
    page_id: 'p1',
    operations: JSON.stringify([{ op: 'insert_blocks', markdown: 'hello', after_block_id: 'b1' }]),
  });
  const parsed = normalizeToolArguments('propose_doc_edits', JSON.parse(raw), DOCS_AI_ARG_NORMALIZE_CONFIG);
  assert.equal(parsed.ok, true, JSON.stringify(parsed));
  assert.equal(parsed.args.operations[0].afterBlockId, 'b1');
  assert.ok(parsed.repairs.some((r) => r.includes('parse_json')));

  const badRaw = { page_id: 'p1', operations: '[{"op":"insert_blocks"' };
  const before = JSON.stringify(badRaw);
  const bad = normalizeToolArguments('propose_doc_edits', badRaw, DOCS_AI_ARG_NORMALIZE_CONFIG);
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'TOOL_ARGUMENT_INVALID');
  assert.ok(bad.error.message.includes('operations'));
  assert.equal(JSON.stringify(badRaw), before, 'input untouched on failure');
});

test('args: invalid numeric/boolean/non-object rejected with field diagnostics', () => {
  const badNum = normalizeToolArguments('find_content', { page_id: 'p1', row_index: 'abc' }, DOCS_AI_ARG_NORMALIZE_CONFIG);
  assert.equal(badNum.ok, false);
  assert.ok(badNum.error.message.includes('rowIndex'));
  const badBool = normalizeToolArguments('find_content', { case_sensitive: 'maybe' }, DOCS_AI_ARG_NORMALIZE_CONFIG);
  assert.equal(badBool.ok, false);
  assert.ok(badBool.error.message.includes('caseSensitive'));
  const notObj = normalizeToolArguments('search_documents', ['x'], DOCS_AI_ARG_NORMALIZE_CONFIG);
  assert.equal(notObj.ok, false);
  assert.equal(notObj.error.code, 'TOOL_ARGUMENT_INVALID');
});

test('args: per-tool aliases only at root; nested properties untouched', () => {
  const res = normalizeToolArguments(
    'propose_create_document',
    {
      name: '新文档',
      body: '# 正文',
      blocks: [{ blockType: 'p', content: '', properties: { name: 'inner-name' } }],
    },
    DOCS_AI_ARG_NORMALIZE_CONFIG
  );
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.args.title, '新文档');
  assert.equal(res.args.markdown, '# 正文');
  assert.equal(res.args.blocks[0].properties.name, 'inner-name');

  const search = normalizeToolArguments('search_documents', { keyword: '复盘' }, DOCS_AI_ARG_NORMALIZE_CONFIG);
  assert.equal(search.ok, true);
  assert.equal(search.args.query, '复盘');
});

// ==================== Citation Engine ====================

test('citation: extracts/dedupes swdoc links and rejects unsafe or malformed links', () => {
  const md = [
    '参见 [项目复盘](swdoc://p1#b1) 与 [仅页面](swdoc://p2)，',
    '重复 [再次引用](swdoc://p1#b1) 与 [编码](swdoc://p_1%5F2#b%5F3)。',
    '恶意 [x](javascript:alert(1)) 与 [data](data:text/html,hi) 与 [外链](https://example.com/a)。',
    '畸形 [空格](swdoc://p1#b 2) 与 [空](swdoc://)。',
  ].join('\n');
  const cits = extractDocumentCitations(md, DOCS_AI_CITATION_PROTOCOL);
  assert.equal(cits.length, 3);
  assert.equal(cits[0].pageId, 'p1');
  assert.equal(cits[0].blockId, 'b1');
  assert.equal(cits[0].label, '项目复盘');
  assert.equal(cits[0].valid, true);
  assert.equal(cits[1].pageId, 'p2');
  assert.equal(cits[1].blockId, undefined);
  assert.equal(cits[2].pageId, 'p_1_2');
  assert.equal(cits[2].blockId, 'b_3');
  assert.ok(!cits.some((c) => c.href.toLowerCase().startsWith('javascript:') || c.href.includes('data:')));
});

test('citation: validation against known pages/blocks and max cap', () => {
  const md = '[A](swdoc://p1#b1) [B](swdoc://p2) [C](swdoc://p1#missing)';
  const cits = extractDocumentCitations(md, { scheme: 'swdoc', maxCitations: 10 }, {
    knownPages: ['p1', 'p2'],
    knownBlocks: ['b1'],
  });
  assert.equal(cits.length, 3);
  assert.equal(cits[0].valid, true);
  assert.equal(cits[0].known, true);
  assert.equal(cits[1].valid, true);
  assert.equal(cits[2].valid, false);
  assert.equal(cits[2].reason, 'block_not_found');
  const pageUnknown = extractDocumentCitations('[X](swdoc://p9#b1)', DOCS_AI_CITATION_PROTOCOL, { knownPages: ['p1'] });
  assert.equal(pageUnknown[0].valid, false);
  assert.equal(pageUnknown[0].reason, 'page_not_found');

  const capped = extractDocumentCitations('[A](swdoc://p1#b1) [B](swdoc://p2#b2)', { scheme: 'swdoc', maxCitations: 1 });
  assert.equal(capped.length, 1);
});

test('citation: href parse/build boundaries never throw', () => {
  assert.equal(buildCitationHref('p1', 'b1', 'swdoc'), 'swdoc://p1#b1');
  assert.equal(buildCitationHref('p1', undefined, 'swdoc'), 'swdoc://p1');
  assert.deepEqual(parseDocCitationHref('SWDOC://p1#b1', 'swdoc'), { pageId: 'p1', blockId: 'b1' });
  assert.deepEqual(parseDocCitationHref('swdoc://p1#', 'swdoc'), { pageId: 'p1' });
  assert.equal(parseDocCitationHref('javascript:alert(1)', 'swdoc'), null);
  assert.equal(parseDocCitationHref('swdoc://p1/path', 'swdoc'), null);
  assert.deepEqual(extractDocumentCitations('', DOCS_AI_CITATION_PROTOCOL), []);
  assert.deepEqual(extractDocumentCitations('[bad](swdoc://%E0%A4%A)', DOCS_AI_CITATION_PROTOCOL), []);
});

// ==================== Retrieval Engine ====================

const NOW = 1700000000000;
function retrievalDocs() {
  const p1 = {
    page: { id: 'p1', title: '项目复盘', partitionId: 'part_a', isFavorite: false, isArchived: false, createdAt: NOW, updatedAt: NOW },
    partitionName: '私人',
    blocks: [
      { id: 'h1', pageId: 'p1', blockType: 'h1', content: '总览', sortOrder: 1, createdAt: NOW, updatedAt: NOW },
      { id: 'b1', pageId: 'p1', blockType: 'p', content: '风险需要提前准备<strong>备选供应商</strong>。', sortOrder: 2, createdAt: NOW, updatedAt: NOW },
      { id: 'h2', pageId: 'p1', blockType: 'h2', content: '风险与对策', sortOrder: 3, createdAt: NOW, updatedAt: NOW },
      { id: 'b2', pageId: 'p1', blockType: 'p', content: '建立备选供应商清单并演练切换。', sortOrder: 4, createdAt: NOW, updatedAt: NOW },
      { id: 't1', pageId: 'p1', blockType: 'table', content: '', sortOrder: 5, createdAt: NOW, updatedAt: NOW, properties: { rows: [['模块', '状态'], ['网关', '待办']] } },
      { id: 'c1', pageId: 'p1', blockType: 'code', content: 'const retry = 3;', sortOrder: 6, createdAt: NOW, updatedAt: NOW, properties: { language: 'ts' } },
    ],
  };
  const p2 = {
    page: { id: 'p2', title: '上线检查清单', partitionId: 'part_b', isFavorite: false, isArchived: false, createdAt: NOW, updatedAt: NOW - 100 },
    partitionName: '工作',
    blocks: [
      { id: 'h3', pageId: 'p2', blockType: 'h1', content: '检查项', sortOrder: 1, createdAt: NOW, updatedAt: NOW },
      { id: 'b3', pageId: 'p2', blockType: 'p', content: '确认备选供应商可用。', sortOrder: 2, createdAt: NOW, updatedAt: NOW },
    ],
  };
  const deleted = {
    page: { id: 'p3', title: '项目复盘-旧', isFavorite: false, isArchived: false, isDeleted: true, createdAt: NOW, updatedAt: NOW },
    blocks: [{ id: 'd1', pageId: 'p3', blockType: 'p', content: '备选供应商已删除', sortOrder: 1, createdAt: NOW, updatedAt: NOW }],
  };
  return { p1, p2, deleted };
}

test('retrieval: heading-aware chunking keeps headingPath and references existing blocks only', () => {
  const { p1 } = retrievalDocs();
  const chunks = buildChunksForDocument(p1, DOCS_AI_RETRIEVAL_POLICY);
  assert.ok(chunks.length >= 3);
  const blockIds = new Set(p1.blocks.map((b) => b.id));
  assert.ok(chunks.every((c) => blockIds.has(c.blockId)), 'chunk blockId must exist');
  assert.deepEqual(chunks[0].headingPath, ['总览']);
  assert.ok(chunks.some((c) => c.headingPath.join(' > ') === '总览 > 风险与对策'));
  assert.ok(chunks.some((c) => c.text.includes('网关 | 待办')));
  assert.ok(chunks.some((c) => c.text.includes('const retry = 3;')));

  const hOnly = buildChunksForDocument(p1, { ...DOCS_AI_RETRIEVAL_POLICY, headingTypes: ['h1'] });
  assert.ok(hOnly.every((c) => c.headingPath.length <= 1));
});

test('retrieval: ranking favors title/heading/body matches, excludes deleted, deterministic', () => {
  const { p1, p2, deleted } = retrievalDocs();
  const docs = [p1, p2, deleted];
  const byBody = rankRetrievalSources('备选供应商清单', docs, DOCS_AI_RETRIEVAL_POLICY);
  assert.ok(byBody.length >= 1);
  assert.ok(byBody.every((s) => s.pageId !== 'p3'));
  assert.ok(byBody[0].snippet.includes('备选供应商'));
  assert.ok(byBody[0].reasonCodes.includes('chunk_match'));
  assert.ok(byBody[0].score >= DOCS_AI_RETRIEVAL_POLICY.minScore);

  const byTitle = rankRetrievalSources('上线检查清单', docs, DOCS_AI_RETRIEVAL_POLICY);
  assert.equal(byTitle[0].pageId, 'p2');
  assert.ok(byTitle[0].reasonCodes.includes('title_match'));

  const byHeading = rankRetrievalSources('风险与对策', docs, DOCS_AI_RETRIEVAL_POLICY);
  assert.equal(byHeading[0].pageId, 'p1');
  assert.ok(byHeading[0].reasonCodes.includes('heading_match'));

  const again = rankRetrievalSources('备选供应商清单', docs, DOCS_AI_RETRIEVAL_POLICY);
  assert.deepEqual(byBody, again);
  assert.deepEqual(rankRetrievalSources('   ', docs, DOCS_AI_RETRIEVAL_POLICY), []);
  assert.ok(tokenizeSearchText('甲、乙；丙 丁').length === 4);
  const snip = focusSnippet('前缀内容'.repeat(20) + '关键命中' + '后缀'.repeat(20), ['关键命中'], 30);
  assert.ok(snip.includes('关键命中'));
});

test('search: rankDocumentCandidates keeps ordering/ambiguity and adds deterministic retrieval sources', () => {
  const { p1, p2 } = retrievalDocs();
  const docs = [p1, p2];
  const basePolicy = { limit: 5, minScore: 35, ambiguousGapRatio: 0.25 };
  const withoutSources = rankDocumentCandidates({ contentHint: '备选供应商', now: NOW }, docs, basePolicy);
  assert.equal(withoutSources.sources, undefined);
  const withSources = rankDocumentCandidates(
    { contentHint: '备选供应商', now: NOW },
    docs,
    { ...basePolicy, retrieval: DOCS_AI_RETRIEVAL_POLICY }
  );
  assert.deepEqual(
    withSources.candidates.map((c) => c.pageId),
    withoutSources.candidates.map((c) => c.pageId)
  );
  assert.equal(withSources.ambiguous, withoutSources.ambiguous);
  assert.ok(Array.isArray(withSources.sources) && withSources.sources.length >= 1);
  assert.ok(withSources.sources.some((s) => s.pageId === 'p1' && s.blockId === 'b1'));
});

// ==================== Agent Engine Extensions ====================

const SAMPLE_TOOLS = [{ type: 'function', function: { name: 'search_documents', description: 's', parameters: { type: 'object', properties: {} } } }];

await testAsync('agent: completion contract forces one corrective required-tool turn and then fails promise-only turns', async () => {
  const calls = [];
  const events = [];
  const result = await runDocsAiAgent([{ role: 'user', content: '写一篇指南' }], {
    tools: SAMPLE_TOOLS,
    toolChoice: 'auto',
    requireToolEvidence: true,
    correctiveToolChoice: 'required',
    maxSteps: 4,
    callModel: async (input) => {
      calls.push(input.toolChoice);
      return { content: '我将为你生成指南。', toolCalls: [], finishReason: 'stop' };
    },
    executeTool: async () => ({ content: '{}' }),
    onEvent: (event) => events.push(event),
  });
  assert.deepEqual(calls, ['auto', 'required']);
  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'COMPLETION_CONTRACT_VIOLATION');
  assert.equal(result.proposalIds.length, 0);
  assert.ok(events.some((event) => event.type === 'completion_corrective'));
});

await testAsync('agent: completion contract accepts successful tool evidence and question turns remain text-only', async () => {
  let calls = 0;
  const production = await runDocsAiAgent([{ role: 'user', content: '修改文档' }], {
    tools: SAMPLE_TOOLS,
    requireToolEvidence: true,
    requireProposalEvidence: true,
    maxSteps: 3,
    callModel: async () => {
      calls += 1;
      return calls === 1
        ? {
            content: '',
            toolCalls: [{ id: 'c1', name: 'propose_doc_edits', arguments: '{}' }],
            finishReason: 'tool_calls',
          }
        : { content: '已整理结果', toolCalls: [], finishReason: 'stop' };
    },
    executeTool: async (call) => ({
      content: JSON.stringify({ ok: true }),
      proposalId: call.name === 'propose_doc_edits' ? 'prop-contract' : undefined,
      stopAgent: call.name === 'propose_doc_edits',
      summary: '已生成提案',
    }),
  });
  assert.equal(production.status, 'awaiting_confirmation');
  assert.deepEqual(production.proposalIds, ['prop-contract']);

  const question = await runDocsAiAgent([{ role: 'user', content: '请解释当前文档标题' }], {
    tools: SAMPLE_TOOLS,
    requireToolEvidence: false,
    maxSteps: 2,
    callModel: async () => ({ content: '标题在讨论……', toolCalls: [], finishReason: 'stop' }),
    executeTool: async () => ({ content: '{}' }),
  });
  assert.equal(question.status, 'completed');
});

await testAsync('agent: completion contract rejects readonly-tool success followed by promise-only text', async () => {
  const choices = [];
  let turn = 0;
  const result = await runDocsAiAgent([{ role: 'user', content: '帮我做一篇指南' }], {
    tools: SAMPLE_TOOLS,
    toolChoice: 'auto',
    requireToolEvidence: true,
    requireProposalEvidence: true,
    correctiveToolChoice: 'required',
    maxSteps: 5,
    callModel: async (input) => {
      choices.push(input.toolChoice);
      turn += 1;
      if (turn === 1) {
        return {
          content: '',
          toolCalls: [{ id: 'c1', name: 'search_documents', arguments: '{}' }],
          finishReason: 'tool_calls',
        };
      }
      return { content: '我已生成指南。', toolCalls: [], finishReason: 'stop' };
    },
    executeTool: async () => ({ content: JSON.stringify({ ok: true }) }),
  });
  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'COMPLETION_CONTRACT_VIOLATION');
  assert.equal(result.proposalIds.length, 0);
  assert.deepEqual(choices, ['auto', 'auto', 'required']);
});

await testAsync('agent: completion contract corrective required does not stick after a successful corrective tool turn', async () => {
  const choices = [];
  let turn = 0;
  const result = await runDocsAiAgent([{ role: 'user', content: '帮我做一篇指南' }], {
    tools: SAMPLE_TOOLS,
    toolChoice: 'auto',
    requireToolEvidence: true,
    requireProposalEvidence: true,
    correctiveToolChoice: 'required',
    maxSteps: 6,
    callModel: async (input) => {
      choices.push(input.toolChoice);
      turn += 1;
      if (turn === 1) return { content: '好的，马上生成。', toolCalls: [], finishReason: 'stop' };
      if (turn === 2) {
        return {
          content: '',
          toolCalls: [{ id: 'c1', name: 'propose_doc_edits', arguments: '{}' }],
          finishReason: 'tool_calls',
        };
      }
      if (turn === 3) {
        return {
          content: '',
          toolCalls: [{ id: 'c2', name: 'search_documents', arguments: '{}' }],
          finishReason: 'tool_calls',
        };
      }
      return { content: '已生成指南，请确认提案。', toolCalls: [], finishReason: 'stop' };
    },
    executeTool: async (call) => ({
      content: JSON.stringify({ ok: true }),
      proposalId: call.name === 'propose_doc_edits' ? 'prop-corrective' : undefined,
      stopAgent: false,
      summary: 'ok',
    }),
  });
  assert.deepEqual(choices, ['auto', 'required', 'auto', 'auto']);
  assert.equal(result.status, 'completed');
  assert.deepEqual(result.proposalIds, ['prop-corrective']);
  assert.equal(result.correctiveUsed, true);
});

await testAsync('agent: tools capability degradation hard-fails production turns before any evidence', async () => {
  const result = await runDocsAiAgent([{ role: 'user', content: '写一篇指南' }], {
    tools: SAMPLE_TOOLS,
    toolChoice: 'auto',
    requireToolEvidence: true,
    requireProposalEvidence: true,
    maxSteps: 3,
    callModel: async () => ({
      content: '我将为你生成指南。',
      toolCalls: [],
      degradedFeature: 'tools',
      finishReason: 'stop',
    }),
    executeTool: async () => ({ content: '{}' }),
  });
  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'CAPABILITY_DEGRADED_TOOLS');
  assert.equal(result.degradedFeature, 'tools');
});

await testAsync('agent: cancelled tool outcome returns cancelled instead of awaiting confirmation', async () => {
  const result = await runDocsAiAgent([{ role: 'user', content: '写一篇指南' }], {
    tools: SAMPLE_TOOLS,
    requireToolEvidence: true,
    requireProposalEvidence: true,
    maxSteps: 3,
    callModel: async () => ({
      content: '',
      toolCalls: [{ id: 'c1', name: 'propose_doc_edits', arguments: '{}' }],
      finishReason: 'tool_calls',
    }),
    executeTool: async () => ({
      content: JSON.stringify({ ok: false, errorCode: 'cancelled', message: '已停止' }),
      errorCode: 'cancelled',
      stopAgent: true,
    }),
  });
  assert.equal(result.status, 'cancelled');
  assert.equal(result.proposalIds.length, 0);
});

test('policy: turn intent classifier handles CN/EN explanation and production adversarial cases', () => {
  assert.equal(
    classifyDocsAiTurnIntent({ text: '解释一下这段选区是什么意思', hasSelection: true, hasPinned: false }),
    'question'
  );
  assert.equal(
    classifyDocsAiTurnIntent({ text: 'What is the difference between TCP and UDP?', hasSelection: false, hasPinned: false }),
    'question'
  );
  assert.equal(
    classifyDocsAiTurnIntent({ text: 'Explain how this chapter works', hasSelection: true, hasPinned: false }),
    'question'
  );
  assert.equal(
    classifyDocsAiTurnIntent({ text: '帮我写一篇软考中项的详细指南', hasSelection: false, hasPinned: false }),
    'production'
  );
  assert.equal(
    classifyDocsAiTurnIntent({ text: 'Create a detailed study guide for me', hasSelection: false, hasPinned: false }),
    'production'
  );
  assert.equal(
    classifyDocsAiTurnIntent({ text: '把选区改写成正式语气', hasSelection: true, hasPinned: false }),
    'production'
  );
  assert.ok(DOCS_AI_TURN_INTENT_POLICY.productionCues.length > 0);
  assert.ok(DOCS_AI_TURN_INTENT_POLICY.questionCues.length > 0);
});

await testAsync('agent: retries retryable model error before any delta with injected backoff and sleep', async () => {
  let calls = 0;
  const sleeps = [];
  const events = [];
  const result = await runDocsAiAgent(
    [{ role: 'system', content: 'sys' }, { role: 'user', content: '你好' }],
    {
      tools: SAMPLE_TOOLS,
      maxSteps: 3,
      retryPolicy: { ...DOCS_AI_AGENT_RETRY_POLICY, baseDelayMs: 10, maxDelayMs: 50, maxAttempts: 3 },
      sleep: async (ms, isCancelled) => {
        sleeps.push(ms);
        assert.equal(isCancelled(), false);
      },
      callModel: async (_input, handlers) => {
        calls += 1;
        if (calls === 1) throw { code: 'rate_limited', message: 'slow down', retryable: true };
        handlers.onDelta('成功');
        return { content: '成功', toolCalls: [], finishReason: 'stop', usage: { promptTokens: 5, completionTokens: 3, totalTokens: 8 } };
      },
      executeTool: async () => ({ content: '' }),
      onEvent: (e) => events.push(e),
    }
  );
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [10]);
  assert.equal(result.status, 'completed');
  assert.equal(result.finalText, '成功');
  assert.deepEqual(result.usage, { promptTokens: 5, completionTokens: 3, totalTokens: 8 });
  assert.equal(result.finishReason, 'stop');
  assert.equal(result.truncated, false);
  const retryEvent = events.find((e) => e.type === 'model_retry');
  assert.ok(retryEvent);
  assert.equal(retryEvent.attempt, 2);
  assert.equal(retryEvent.maxAttempts, 3);
  assert.equal(retryEvent.code, 'rate_limited');
  assert.equal(retryEvent.delayMs, 10);
});

await testAsync('agent: non-retryable auth_failed and partial-delta errors are never retried', async () => {
  let calls = 0;
  let sleeps = 0;
  const authRes = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    retryPolicy: DOCS_AI_AGENT_RETRY_POLICY,
    sleep: async () => {
      sleeps += 1;
    },
    callModel: async () => {
      calls += 1;
      throw { code: 'auth_failed', message: 'bad key', retryable: false };
    },
    executeTool: async () => ({ content: '' }),
  });
  assert.equal(calls, 1);
  assert.equal(sleeps, 0);
  assert.equal(authRes.status, 'error');
  assert.equal(authRes.error.code, 'auth_failed');

  let partialCalls = 0;
  let partialSleeps = 0;
  const events = [];
  const partialRes = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    retryPolicy: DOCS_AI_AGENT_RETRY_POLICY,
    sleep: async () => {
      partialSleeps += 1;
    },
    callModel: async (_input, handlers) => {
      partialCalls += 1;
      handlers.onDelta('已经输出一部分');
      throw { code: 'provider_error', message: 'upstream reset', retryable: true };
    },
    executeTool: async () => ({ content: '' }),
    onEvent: (e) => events.push(e.type),
  });
  assert.equal(partialCalls, 1);
  assert.equal(partialSleeps, 0);
  assert.equal(partialRes.status, 'error');
  assert.equal(partialRes.error.code, 'provider_error');
  assert.ok(events.includes('delta'));
  assert.ok(!events.includes('model_retry'));
});

await testAsync('agent: context overflow compacts once then succeeds; bounded by maxOverflowRecoveries', async () => {
  const contextPolicy = {
    ...DOCS_AI_CONTEXT_POLICY,
    budgetTokens: 500000,
    pruneTriggerRatio: 0.99,
    compactTriggerRatio: 0.999,
    keepRecentMessages: 2,
    maxSummaryChars: 200,
  };
  const history = [
    { role: 'system', content: 'sys' },
    { role: 'user', content: '较早的问题内容'.repeat(10) },
    { role: 'assistant', content: '', toolCalls: [{ id: 'old1', name: 'read_document', arguments: '{}' }] },
    { role: 'tool', toolCallId: 'old1', name: 'read_document', content: '旧结果'.repeat(30) },
    { role: 'user', content: '最近的问题' },
  ];
  const events = [];
  let calls = 0;
  const seenMessages = [];
  const recovered = await runDocsAiAgent(history, {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    contextPolicy,
    retryPolicy: { ...DOCS_AI_AGENT_RETRY_POLICY, maxOverflowRecoveries: 1 },
    callModel: async (input) => {
      calls += 1;
      seenMessages.push(input.messages);
      if (calls === 1) throw { code: 'provider_error', message: 'Maximum Context Length exceeded', retryable: false };
      return { content: '恢复成功', toolCalls: [], finishReason: 'stop' };
    },
    executeTool: async () => ({ content: '' }),
    onEvent: (e) => events.push(e),
  });
  assert.equal(calls, 2);
  assert.equal(recovered.status, 'completed');
  assert.equal(recovered.compacted, true);
  assert.ok(events.some((e) => e.type === 'context_compacted'));
  assert.ok(events.some((e) => e.type === 'context' && e.compacted === true));
  assert.ok(seenMessages[1].some((m) => m.role === 'system' && m.content.startsWith('[历史上下文摘要]')));

  let alwaysCalls = 0;
  const exhausted = await runDocsAiAgent(history, {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    contextPolicy,
    retryPolicy: { ...DOCS_AI_AGENT_RETRY_POLICY, maxOverflowRecoveries: 1 },
    callModel: async () => {
      alwaysCalls += 1;
      throw { code: 'context_overflow', message: '仍然超出', retryable: false };
    },
    executeTool: async () => ({ content: '' }),
  });
  assert.equal(alwaysCalls, 2, 'at most one overflow recovery per step');
  assert.equal(exhausted.status, 'error');
  assert.equal(exhausted.error.code, 'context_overflow');
});

await testAsync('agent: cancellation during backoff stops promptly without extra model call', async () => {
  let calls = 0;
  let cancelled = false;
  const events = [];
  const res = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    isCancelled: () => cancelled,
    retryPolicy: { ...DOCS_AI_AGENT_RETRY_POLICY, baseDelayMs: 1000, maxDelayMs: 1000, maxAttempts: 3 },
    sleep: async () => {
      cancelled = true;
    },
    callModel: async () => {
      calls += 1;
      throw { code: 'rate_limited', message: 'busy', retryable: true };
    },
    executeTool: async () => ({ content: '' }),
    onEvent: (e) => events.push(e.type),
  });
  assert.equal(calls, 1);
  assert.equal(res.status, 'cancelled');
  assert.ok(events.includes('model_retry'));
  assert.ok(events.includes('cancelled'));
});

await testAsync('agent: context telemetry events emitted and no-policy baseline unchanged', async () => {
  const events = [];
  const withCtx = await runDocsAiAgent([{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    contextPolicy: { ...DOCS_AI_CONTEXT_POLICY, budgetTokens: 500000 },
    callModel: async () => ({ content: 'ok', toolCalls: [] }),
    executeTool: async () => ({ content: '' }),
    onEvent: (e) => events.push(e),
  });
  assert.equal(withCtx.status, 'completed');
  assert.ok(withCtx.telemetry);
  assert.equal(withCtx.telemetry.budgetTokens, 500000);
  assert.ok(events.some((e) => e.type === 'context' && e.step === 1));
  assert.ok(!events.some((e) => e.type === 'context_compacted'));

  let baseCalls = 0;
  const baseline = await runDocsAiAgent([{ role: 'user', content: 'x' }], {
    tools: SAMPLE_TOOLS,
    maxSteps: 2,
    callModel: async () => {
      baseCalls += 1;
      throw { code: 'rate_limited', message: 'slow', retryable: true };
    },
    executeTool: async () => ({ content: '' }),
  });
  assert.equal(baseCalls, 1, 'without injected retry policy no implicit retry happens');
  assert.equal(baseline.status, 'error');
  assert.equal(baseline.telemetry, undefined);
  assert.equal(baseline.usage, undefined);
  assert.equal(JSON.parse(sanitizeToolCallArgumentsForHistory('{bad'))._invalid_json, true);
});

// ==================== Risk Aggregation ====================

test('edit: risk aggregation keeps highest risk across operations; high risk never auto-applies', () => {
  const blocks = [
    { id: 'b1', pageId: 'p1', blockType: 'p', content: '第一段', sortOrder: 1, createdAt: 1, updatedAt: 1 },
    { id: 'b2', pageId: 'p1', blockType: 'p', content: '第二段', sortOrder: 2, createdAt: 1, updatedAt: 1 },
  ];
  const ctx = { pageId: 'p1', now: 100, idFactory: () => 'n1' };
  const lowOnly = applyDocEditOperations(blocks, [{ op: 'insert_blocks', markdown: '追加' }], ctx);
  assert.equal(lowOnly.ok, true);
  assert.equal(lowOnly.risk, 'low');
  const mixed = applyDocEditOperations(
    blocks,
    [
      { op: 'insert_blocks', markdown: '追加' },
      { op: 'delete_blocks', blockIds: ['b2'] },
    ],
    ctx
  );
  assert.equal(mixed.ok, true);
  assert.equal(mixed.risk, 'high');
  const highFirst = applyDocEditOperations(
    blocks,
    [
      { op: 'delete_blocks', blockIds: ['b2'] },
      { op: 'insert_blocks', markdown: '追加' },
    ],
    ctx
  );
  assert.equal(highFirst.ok, true);
  assert.equal(highFirst.risk, 'high');
  assert.equal(shouldAutoApplyProposal('high', { autoApplyLowRisk: true }), false);
  assert.equal(shouldAutoApplyProposal('medium', { autoApplyLowRisk: true }), false);
  assert.equal(shouldAutoApplyProposal('low', { autoApplyLowRisk: true }), true);
  assert.equal(shouldAutoApplyProposal('low', { autoApplyLowRisk: false }), false);
});

// ==================== L1 Policies & Catalog ====================

test('policies/catalog: system prompt custom instructions, runtime context additions & labels preserved', () => {
  assert.equal(buildDocsAiSystemPrompt(''), DOCS_AI_SYSTEM_PROMPT);
  assert.ok(DOCS_AI_SYSTEM_PROMPT.includes('swdoc://'));
  const withCustom = buildDocsAiSystemPrompt('请始终用要点列表。');
  assert.ok(withCustom.includes('[用户自定义指令/技能]'));
  assert.ok(withCustom.includes('请始终用要点列表。'));
  assert.ok(withCustom.startsWith(DOCS_AI_SYSTEM_PROMPT));

  assert.equal(sanitizeCustomInstructions('  规则\u0000一\u0007  '), '规则一');
  assert.equal(sanitizeCustomInstructions('x'.repeat(5000)).length, 4000);

  const ctx = buildDocsAiRuntimeContext({
    pageId: 'p1',
    pageTitle: '标题',
    docDigest: { blockCount: 2, isEmpty: false, firstBlockId: 'b1', outline: ['h1:概述[b1]'], preview: ['- [b1] (h1) 概述'] },
    smallDocContext: '- [b1] 概述全文',
    contextSummary: '此前讨论了架构',
    customInstructions: '简洁',
    autoApplyLowRisk: false,
  });
  assert.ok(ctx.includes('[运行时上下文]'));
  assert.ok(ctx.includes('整篇小文档内容（自动注入，无需重复读取）'));
  assert.ok(ctx.includes('- [b1] 概述全文'));
  assert.ok(ctx.includes('历史会话摘要'));
  assert.ok(ctx.includes('用户自定义指令/技能：已附加'));
  assert.ok(ctx.trimEnd().endsWith('自动应用低风险提案：关闭'));

  assert.ok(AI_ERROR_LABELS.context_overflow);
  assert.equal(resolveDocsAiErrorAction('missing_api_key').action, 'open-settings');
  assert.equal(resolveDocsAiErrorAction('model_required').action, 'open-settings');
  assert.equal(resolveDocsAiErrorAction('context_overflow').action, 'compact');
  assert.equal(resolveDocsAiErrorAction('timeout').action, 'retry');
  assert.equal(resolveDocsAiErrorAction('unknown_xyz').action, 'retry');
  assert.equal(errorActionRequiresSettings('auth_failed'), true);
  assert.equal(errorActionRequiresSettings('network_error'), false);
  assert.ok(Object.keys(DOCS_AI_ERROR_ACTIONS).length >= 8);

  const toolNames = DOCS_AI_TOOLS.map((t) => t.function.name);
  for (const name of toolNames) {
    assert.ok(DOCS_AI_TOOL_META[name], `missing tool meta for ${name}`);
    assert.ok(DOCS_AI_TOOL_META[name].label);
  }
  assert.equal(DOCS_AI_TOOL_META.propose_doc_edits.tier, 'propose');
  assert.equal(DOCS_AI_TOOL_META.search_documents.tier, 'read');

  assert.ok(DOCS_AI_SKILL_TEMPLATES.length >= 3);
  const tmpl = resolveSkillTemplate('meeting_minutes');
  assert.ok(tmpl && tmpl.prompt.includes('议题'));
  assert.equal(resolveSkillTemplate('missing'), null);
  assert.ok(resolveModelHint('opencode_go').recommended.length > 0);
  assert.equal(resolveModelHint('opencode_go').recommended, 'muse-ember-1.1');
  assert.equal(DOCS_AI_CITATION_PROTOCOL.scheme, 'swdoc');
  assert.ok(DOCS_AI_INLINE_REVIEW_POLICY.actions.length >= 3);
  assert.ok(buildInlineReviewInstruction('concise', '').includes('精简'));
  assert.ok(buildInlineReviewInstruction('missing', '自定义改写').includes('自定义改写'));
  assert.equal(buildInlineReviewInstruction(undefined, undefined), DOCS_AI_INLINE_REVIEW_POLICY.actions[0].instruction);
});

// ==================== L3 Persistence & Store ====================

await testAsync('persistence: proposal mirror hydration/lifecycle, runtime state & store new fields sanitized', async () => {
  const mem = new Map();
  const prevLS = globalThis.localStorage;
  if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      mem.set(k, String(v));
    },
    removeItem: (k) => {
      mem.delete(k);
    },
    clear: () => mem.clear(),
    key: (i) => Array.from(mem.keys())[i] ?? null,
    get length() {
      return mem.size;
    },
  };
  try {
    const pers = await import('../src/services/docsAiPersistence.ts');
    const store = await import('../src/services/docsAiStore.ts');
    const now = 1700000000000;
    const proposal = {
      id: 'prop_hydr_1',
      kind: 'edit',
      pageId: 'p1',
      pageTitle: '测试文档',
      summary: '插入一段文字',
      operationsSummary: ['insert_blocks'],
      risk: 'low',
      diff: [{ kind: 'added', blockId: 'b1', blockType: 'p', before: '', after: '内容' }],
      beforeBlocks: [{ id: 'b0', pageId: 'p1', blockType: 'p', content: '旧', sortOrder: 1, createdAt: now, updatedAt: now }],
      nextBlocks: [{ id: 'b1', pageId: 'p1', blockType: 'p', content: '内容', sortOrder: 1, createdAt: now, updatedAt: now }],
      baseSignature: 'sig-base',
      nextSignature: 'sig-next',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    pers.persistProposal(proposal);
    const local = pers.loadLocalProposals();
    assert.equal(local.length, 1);
    assert.equal(local[0].id, proposal.id);
    assert.equal(local[0].beforeBlocks.length, 1);
    const rawMirror = globalThis.localStorage.getItem(pers.DOCS_AI_PROPOSALS_LOCAL_KEY);
    assert.ok(!rawMirror.includes('apiKey'));

    // Invalid mirror payloads are rejected during sanitize.
    assert.equal(pers.sanitizePersistedProposal({ id: 'x' }), null);
    assert.equal(pers.sanitizePersistedProposal({ id: '', kind: 'edit', status: 'pending', summary: 'x' }), null);

    // Module-level hydration picks up the localStorage mirror.
    const propStore = await import('../src/services/docsAiProposalStore.ts');
    assert.equal(propStore.getProposal('prop_hydr_1')?.status, 'pending');
    const dummyHost = {
      getPages: () => [],
      getPartitions: () => [],
      getActivePageId: () => null,
      getActiveBlocks: () => null,
      getSelection: () => null,
      navigateToPage: () => {},
      navigateToBlock: () => {},
      applyBlocksToActive: async () => ({ ok: true }),
      restoreBlocksToActive: async () => ({ ok: true }),
    };
    const rejected = await propStore.rejectProposal('prop_hydr_1', dummyHost);
    assert.equal(rejected.ok, true);
    assert.equal(pers.loadLocalProposals()[0].status, 'rejected');

    // Runtime state mirror sanitizes history pairing and caps.
    const history = [
      { role: 'system', content: 'sys' },
      { role: 'user', content: '问' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'read_document', arguments: '{}' }] },
      { role: 'tool', toolCallId: 'c1', name: 'read_document', content: '{"ok":true}' },
      { role: 'tool', toolCallId: 'orphan', name: 'x', content: 'drop' },
    ];
    pers.persistRuntimeState({
      sessionId: 's_loc',
      llmHistory: history,
      contextSummary: '摘要',
      usage: { totalTokens: 10 },
      policyVersion: 2,
      updatedAt: now,
    });
    const rts = pers.loadLocalRuntimeStates();
    assert.equal(rts.length, 1);
    assert.equal(rts[0].sessionId, 's_loc');
    assert.equal(rts[0].llmHistory.length, 4);
    assert.equal(rts[0].usage.totalTokens, 10);
    assert.equal(rts[0].contextSummary, '摘要');

    const citations = [
      { id: 'c_1', pageId: 'p1', blockId: 'b1', label: '测试文档', href: 'swdoc://p1#b1', valid: true },
    ];
    const telemetry = {
      estimatedTokens: 100,
      budgetTokens: 48000,
      usageRatio: 0.002,
      saturated: false,
      nearLimit: false,
      messageCount: 4,
      toolMessageCount: 1,
    };
    store.saveAiSession({
      id: 'sess_new',
      title: '新会话',
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: 'm1',
          role: 'assistant',
          content: '回答',
          createdAt: now,
          status: 'done',
          citations,
          usage: { promptTokens: 3, completionTokens: 4, totalTokens: 7 },
          finishReason: 'stop',
          contextTelemetry: telemetry,
          source: 'chat',
        },
      ],
      llmHistory: history,
      contextSummary: '会话摘要',
      usage: { totalTokens: 7 },
      contextTelemetry: telemetry,
      policyVersion: 2,
    });
    const loaded = store.loadAiSessions();
    const sessNew = loaded.find((s) => s.id === 'sess_new');
    assert.ok(sessNew);
    assert.equal(sessNew.messages[0].citations[0].href, 'swdoc://p1#b1');
    assert.equal(sessNew.messages[0].usage.totalTokens, 7);
    assert.equal(sessNew.messages[0].finishReason, 'stop');
    assert.equal(sessNew.messages[0].contextTelemetry.estimatedTokens, 100);
    assert.equal(sessNew.messages[0].source, 'chat');
    assert.equal(sessNew.llmHistory.length, 4);
    assert.equal(sessNew.contextSummary, '会话摘要');
    assert.equal(sessNew.policyVersion, 2);

    // Legacy sessions without new runtime fields still load cleanly.
    mem.set(
      'selfwork_docs_ai_sessions_v1',
      JSON.stringify([
        { id: 'legacy_s', title: '旧会话', createdAt: 1, updatedAt: 1, messages: [{ id: 'lm', role: 'user', content: '旧消息', createdAt: 1 }] },
      ])
    );
    const legacy = store.loadAiSessions();
    assert.equal(legacy.length, 1);
    assert.equal(legacy[0].id, 'legacy_s');
    assert.equal(legacy[0].messages[0].content, '旧消息');
    assert.equal(legacy[0].llmHistory, undefined);
  } finally {
    if (prevLS === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevLS;
    }
  }
});

// ==================== Upgrade Regression Suite ====================

await testAsync('persistence: desktop hydration sorts newest-first and enforces caps', async () => {
  const pers = await import('../src/services/docsAiPersistence.ts');
  const win = globalThis.window;
  assert.ok(win && typeof win === 'object');
  const hadTauri = Object.prototype.hasOwnProperty.call(win, '__TAURI_INTERNALS__');
  const prevTauri = win.__TAURI_INTERNALS__;
  const base = 1800000000000;
  const proposalRecords = [];
  for (let i = 0; i < 125; i += 1) {
    const updatedAt = base + i;
    const payload = {
      id: `hyd_prop_${i}`,
      kind: 'edit',
      summary: `proposal ${i}`,
      risk: 'low',
      diff: [],
      operationsSummary: [],
      status: 'pending',
      createdAt: updatedAt,
      updatedAt,
    };
    proposalRecords.push({ id: payload.id, payloadJson: JSON.stringify(payload), updatedAt });
  }
  const stateRecords = [];
  for (let i = 0; i < 25; i += 1) {
    const updatedAt = base + i;
    const payload = {
      sessionId: `hyd_sess_${i}`,
      llmHistory: [{ role: 'user', content: `msg ${i}` }],
      updatedAt,
    };
    stateRecords.push({ id: payload.sessionId, payloadJson: JSON.stringify(payload), updatedAt });
  }
  win.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      assert.equal(cmd, 'ai_store_load');
      if (args && args.kind === 'proposal') return proposalRecords;
      if (args && args.kind === 'session_state') return stateRecords;
      return [];
    },
  };
  try {
    const props = await pers.hydratePersistedProposalsAsync();
    assert.equal(props.length, DOCS_AI_RUNTIME_PERSIST_POLICY.maxProposals);
    assert.equal(props[0].id, 'hyd_prop_124');
    assert.equal(props[props.length - 1].id, 'hyd_prop_5');
    for (let i = 1; i < props.length; i += 1) {
      assert.ok(
        (props[i - 1].updatedAt || 0) >= (props[i].updatedAt || 0),
        'hydrated proposals must be sorted newest-first'
      );
    }
    const states = await pers.hydratePersistedRuntimeStatesAsync();
    assert.equal(states.length, DOCS_AI_RUNTIME_PERSIST_POLICY.maxRuntimeStates);
    assert.equal(states[0].sessionId, 'hyd_sess_24');
    assert.equal(states[states.length - 1].sessionId, 'hyd_sess_5');
    for (let i = 1; i < states.length; i += 1) {
      assert.ok(
        (states[i - 1].updatedAt || 0) >= (states[i].updatedAt || 0),
        'hydrated runtime states must be sorted newest-first'
      );
    }
  } finally {
    if (hadTauri) win.__TAURI_INTERNALS__ = prevTauri;
    else delete win.__TAURI_INTERNALS__;
  }
});

await testAsync('proposal store: registry trim evicts oldest entries and keeps newest', async () => {
  const propStore = await import('../src/services/docsAiProposalStore.ts');
  const base = 1800000000000;
  for (let i = 0; i < 121; i += 1) {
    propStore.registerProposal({
      id: `trim_p_${i}`,
      kind: 'edit',
      summary: `trim ${i}`,
      risk: 'low',
      diff: [],
      operationsSummary: [],
      status: 'pending',
      createdAt: base + i,
      updatedAt: base + i,
    });
  }
  assert.equal(propStore.getProposal('trim_p_0'), null, 'oldest trimmed entry must be evicted');
  assert.ok(propStore.getProposal('trim_p_1'), 'second entry must remain');
  assert.ok(propStore.getProposal('trim_p_120'), 'newest entry must remain');
});

await testAsync('proposal store: concurrent undo is rejected by applying lock and completes once', async () => {
  const propStore = await import('../src/services/docsAiProposalStore.ts');
  const beforeBlocks = [
    { id: 'bu1', pageId: 'p_undo_race', blockType: 'p', content: 'before', sortOrder: 1, createdAt: 1, updatedAt: 1 },
  ];
  const nextBlocks = [
    { id: 'bu1', pageId: 'p_undo_race', blockType: 'p', content: 'after', sortOrder: 1, createdAt: 2, updatedAt: 2 },
  ];
  const nextSignature = computeBlocksSignature(nextBlocks);
  propStore.registerProposal({
    id: 'undo_race_1',
    kind: 'edit',
    pageId: 'p_undo_race',
    pageTitle: '并发撤回',
    summary: 'undo race',
    risk: 'low',
    diff: [],
    operationsSummary: [],
    beforeBlocks,
    nextBlocks,
    nextSignature,
    status: 'applied',
    createdAt: 1000,
    updatedAt: 1000,
  });
  let restoreCalls = 0;
  let gateResolve = null;
  const host = {
    getPages: () => [
      {
        id: 'p_undo_race',
        title: '并发撤回',
        icon: '📄',
        partitionId: 'part_private',
        isFavorite: false,
        isArchived: false,
        createdAt: 1,
        updatedAt: 1,
      },
    ],
    getPartitions: () => [],
    getActivePageId: () => 'p_undo_race',
    getActiveBlocks: () => nextBlocks,
    getSelection: () => null,
    navigateToPage: () => {},
    navigateToBlock: () => {},
    applyBlocksToActive: async () => ({ ok: true }),
    restoreBlocksToActive: async () => {
      restoreCalls += 1;
      return new Promise((resolve) => {
        gateResolve = () => resolve({ ok: true });
      });
    },
  };
  const firstP = propStore.undoAppliedProposal('undo_race_1', host, { actor: 'human' });
  for (let i = 0; i < 20 && restoreCalls === 0; i += 1) await Promise.resolve();
  assert.equal(restoreCalls, 1, 'first undo should reach restoreBlocksToActive');
  const second = await propStore.undoAppliedProposal('undo_race_1', host, { actor: 'human' });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'INVALID_STATE');
  assert.equal(second.status, 'applied');
  assert.equal(restoreCalls, 1, 'second concurrent undo must not restore blocks again');
  gateResolve({ ok: true });
  const first = await firstP;
  assert.equal(first.ok, true);
  assert.equal(first.status, 'undone');
  assert.equal(propStore.getProposal('undo_race_1').status, 'undone');
});

test('context engine: mergeContextSummaries dedupes/joins and compactMessages keeps a single summary system message', () => {
  assert.equal(mergeContextSummaries('旧摘要', '旧摘要', 100), '旧摘要');
  assert.equal(mergeContextSummaries('旧摘要', '新摘要', 100), '旧摘要\n新摘要');
  assert.equal(mergeContextSummaries('旧摘要 包含', '包含', 100), '旧摘要 包含');
  assert.equal(mergeContextSummaries('包含', '旧摘要 包含', 100), '旧摘要 包含');
  assert.equal(mergeContextSummaries('a', 'b', 2).length, 2);
  assert.equal(mergeContextSummaries('a', 'b', 0), '');

  const policy = { keepRecentMessages: 2, maxSummaryChars: 500 };
  const firstInput = [
    { role: 'user', content: '第一轮问题 ALPHA' },
    { role: 'assistant', content: '第一轮回答 ALPHA' },
    { role: 'user', content: '第二轮问题 BETA' },
    { role: 'assistant', content: '第二轮回答 BETA' },
  ];
  const first = compactMessages(firstInput, policy, { force: true });
  assert.equal(first.compacted, true);
  assert.ok(first.summary.includes('ALPHA'));
  assert.equal(
    first.messages.filter((m) => m.role === 'system' && m.content.startsWith(HISTORY_SUMMARY_PREFIX)).length,
    1
  );

  const secondInput = [
    ...first.messages,
    { role: 'user', content: '第三轮问题 GAMMA' },
    { role: 'assistant', content: '第三轮回答 GAMMA' },
    { role: 'user', content: '第四轮问题 DELTA' },
    { role: 'assistant', content: '第四轮回答 DELTA' },
  ];
  const second = compactMessages(secondInput, policy, { force: true });
  assert.equal(second.compacted, true);
  const secondSummaryMsgs = second.messages.filter(
    (m) => m.role === 'system' && m.content.startsWith(HISTORY_SUMMARY_PREFIX)
  );
  assert.equal(secondSummaryMsgs.length, 1, 'compaction must merge into one summary system message');
  assert.ok(secondSummaryMsgs[0].content.includes('ALPHA'), 'summary should retain older summary content');
  assert.ok(secondSummaryMsgs[0].content.includes('GAMMA'), 'summary should include newly dropped turns');
  assert.equal(second.summary, secondSummaryMsgs[0].content.slice(HISTORY_SUMMARY_PREFIX.length + 1));

  const withPrefix = compactMessages(
    [
      { role: 'system', content: '核心系统提示' },
      ...first.messages,
      { role: 'user', content: '后续问题' },
      { role: 'assistant', content: '后续回答' },
    ],
    policy,
    { force: true }
  );
  assert.equal(withPrefix.messages[0].role, 'system');
  assert.equal(withPrefix.messages[0].content, '核心系统提示');
  assert.equal(
    withPrefix.messages.filter((m) => m.role === 'system' && m.content.startsWith(HISTORY_SUMMARY_PREFIX)).length,
    1
  );
});

await testAsync('agent engine: reasoning streamed before retryable failure suppresses duplicate retry', async () => {
  let calls = 0;
  let sleeps = 0;
  const events = [];
  const res = await runDocsAiAgent([{ role: 'user', content: 'hi' }], {
    tools: [],
    maxSteps: 2,
    retryPolicy: DOCS_AI_AGENT_RETRY_POLICY,
    sleep: async () => {
      sleeps += 1;
    },
    onEvent: (e) => events.push(e),
    callModel: async (_input, handlers) => {
      calls += 1;
      handlers.onReasoning('正在思考关键步骤');
      throw { code: 'provider_error', message: 'stream reset', retryable: true };
    },
    executeTool: async () => ({ content: '{"ok":true}' }),
  });
  assert.equal(calls, 1, 'must not retry after partial reasoning output was streamed');
  assert.equal(sleeps, 0);
  assert.equal(res.status, 'error');
  assert.equal(res.error.code, 'provider_error');
  assert.ok(events.some((e) => e.type === 'reasoning'));
  assert.ok(!events.some((e) => e.type === 'model_retry'));
});

await testAsync('stream adapter: single consolidated system, transport retry budget, and case-insensitive citation validation', async () => {
  const win = globalThis.window;
  const hadHook = Object.prototype.hasOwnProperty.call(win, '__SELFWORK_AI_TEST_HOOK__');
  const prevHook = win.__SELFWORK_AI_TEST_HOOK__;
  let captured = null;
  win.__SELFWORK_AI_TEST_HOOK__ = {
    streamChat: ({ requestId, request, onEvent }) => {
      captured = request;
      onEvent({ type: 'retry', requestId, attempt: 1, maxAttempts: 3, delayMs: 500, code: 'provider_error', message: 'busy' });
      onEvent({ type: 'error', requestId, code: 'provider_error', message: 'busy', retryable: true });
    },
  };
  try {
    await assert.rejects(
      () =>
        streamDocsAiModelTurn({
          requestId: 'r_stream_h',
          cfg: {
            providerPreset: 'custom',
            baseUrl: 'https://example.test/v1',
            model: 'm',
            hasApiKey: true,
            temperature: 0.7,
            maxTokens: 1024,
            timeoutMs: 1000,
            autoApplyLowRisk: false,
            defaultLanguage: 'zh-CN',
            customInstructions: '',
          },
          systemContent: '主系统提示',
          history: [
            { role: 'system', content: '[历史上下文摘要]\n行内上下文摘要' },
            { role: 'user', content: '你好' },
            { role: 'assistant', content: '回答', toolCalls: [{ id: 'tc1', name: 'read_document', arguments: '{"pageId":"p1"}' }] },
            { role: 'tool', toolCallId: 'tc1', name: 'read_document', content: '{"ok":true}' },
          ],
          tools: [],
          sessionId: null,
          isCancelled: () => false,
          handlers: {
            onDelta: () => {},
            onReasoning: () => {},
            isCancelled: () => false,
          },
        }),
      (err) => {
        assert.equal(err.code, 'provider_error');
        assert.equal(err.retryable, false, 'transport retry event must suppress higher-level retry');
        return true;
      }
    );
  } finally {
    if (hadHook) win.__SELFWORK_AI_TEST_HOOK__ = prevHook;
    else delete win.__SELFWORK_AI_TEST_HOOK__;
  }
  assert.ok(captured, 'stream request must be captured');
  const systemMsgs = captured.messages.filter((m) => m.role === 'system');
  assert.equal(systemMsgs.length, 1, 'only one system message should be sent on wire');
  assert.ok(systemMsgs[0].content.includes('主系统提示'));
  assert.ok(systemMsgs[0].content.includes('[历史上下文摘要]'));
  assert.ok(systemMsgs[0].content.includes('行内上下文摘要'));
  const assistantMsg = captured.messages.find((m) => m.role === 'assistant');
  assert.equal(assistantMsg.toolCalls.length, 1);
  const toolMsg = captured.messages.find((m) => m.role === 'tool');
  assert.equal(toolMsg.toolCallId, 'tc1');
  assert.equal(toolMsg.name, 'read_document');

  const citations = await validateDocsAiCitations(
    {
      getPages: () => [{ id: 'page_known', title: '已知' }],
      getActivePageId: () => 'page_known',
      getActiveBlocks: () => [
        { id: 'blk_1', blockType: 'p', pageId: 'page_known', content: 'x', sortOrder: 1, createdAt: 1, updatedAt: 1 },
      ],
    },
    '见 [引用](SWDOC://page_known#blk_1)'
  );
  assert.ok(Array.isArray(citations));
  assert.equal(citations.length, 1);
  assert.equal(citations[0].pageId, 'page_known');
  assert.equal(citations[0].blockId, 'blk_1');
  assert.equal(citations[0].valid, true);
});

await testAsync('agent engine: explicit retryable=false from stream adapter suppresses agent-level retry loop', async () => {
  const win = globalThis.window;
  const hadHook = Object.prototype.hasOwnProperty.call(win, '__SELFWORK_AI_TEST_HOOK__');
  const prevHook = win.__SELFWORK_AI_TEST_HOOK__;
  let streamChatCalls = 0;
  let sleeps = 0;
  const events = [];
  win.__SELFWORK_AI_TEST_HOOK__ = {
    streamChat: ({ requestId, onEvent }) => {
      streamChatCalls += 1;
      onEvent({ type: 'retry', requestId, attempt: 1, maxAttempts: 3, delayMs: 500, code: 'provider_error', message: 'busy' });
      onEvent({ type: 'error', requestId, code: 'provider_error', message: 'busy', retryable: true });
    },
  };
  try {
    const res = await runDocsAiAgent([{ role: 'user', content: 'hi' }], {
      tools: [],
      maxSteps: 2,
      retryPolicy: DOCS_AI_AGENT_RETRY_POLICY,
      sleep: async () => {
        sleeps += 1;
      },
      onEvent: (e) => events.push(e),
      callModel: (input, handlers) =>
        streamDocsAiModelTurn({
          requestId: 'r_agent_retry_integration',
          cfg: {
            providerPreset: 'custom',
            baseUrl: 'https://example.test/v1',
            model: 'm',
            hasApiKey: true,
            temperature: 0.7,
            maxTokens: 1024,
            timeoutMs: 1000,
            autoApplyLowRisk: false,
            defaultLanguage: 'zh-CN',
            customInstructions: '',
          },
          systemContent: '系统',
          history: input.messages,
          tools: input.tools,
          sessionId: null,
          handlers: { ...handlers },
        }),
      executeTool: async () => ({ content: '{"ok":true}' }),
    });
    assert.equal(streamChatCalls, 1, 'agent must not multiply transport-retried failures');
    assert.equal(sleeps, 0, 'agent-level backoff must not run after explicit retryable=false');
    assert.equal(res.status, 'error');
    assert.equal(res.error.code, 'provider_error');
    assert.equal(res.error.retryable, false);
    assert.equal(res.error.nonRetryable, undefined, 'internal flag must not leak in result');
    assert.ok(!events.some((e) => e.type === 'model_retry'));
  } finally {
    if (hadHook) win.__SELFWORK_AI_TEST_HOOK__ = prevHook;
    else delete win.__SELFWORK_AI_TEST_HOOK__;
  }
});

await testAsync('phase0: applySelectedDiffEntries selectively applies checked blocks and preserves unchecked', async () => {
  const { applySelectedDiffEntries } = await import('../src/services/docsAiEditProposal.ts');
  const baseBlocks = [
    { id: 'b1', pageId: 'p1', parentBlockId: null, sortOrder: 1, blockType: 'paragraph', content: '原文1', properties: {}, createdAt: 1, updatedAt: 1 },
    { id: 'b2', pageId: 'p1', parentBlockId: null, sortOrder: 2, blockType: 'paragraph', content: '原文2', properties: {}, createdAt: 1, updatedAt: 1 },
    { id: 'b3', pageId: 'p1', parentBlockId: null, sortOrder: 3, blockType: 'paragraph', content: '待删3', properties: {}, createdAt: 1, updatedAt: 1 },
  ];
  const nextBlocks = [
    { id: 'b1', pageId: 'p1', parentBlockId: null, sortOrder: 1, blockType: 'paragraph', content: '新文1', properties: {}, createdAt: 1, updatedAt: 2 },
    { id: 'b2', pageId: 'p1', parentBlockId: null, sortOrder: 2, blockType: 'paragraph', content: '新文2', properties: {}, createdAt: 1, updatedAt: 2 },
    { id: 'b4', pageId: 'p1', parentBlockId: null, sortOrder: 4, blockType: 'paragraph', content: '新增4', properties: {}, createdAt: 2, updatedAt: 2 },
  ];
  const proposal = {
    id: 'prop_sel_1',
    sessionId: 's1',
    pageId: 'p1',
    pageTitle: '测试',
    kind: 'edit',
    status: 'pending',
    summary: '批量修改',
    risk: 'medium',
    baseSignature: 'sig1',
    beforeBlocks: baseBlocks,
    nextBlocks,
    diff: [
      { kind: 'changed', blockId: 'b1', blockType: 'paragraph', before: '原文1', after: '新文1' },
      { kind: 'changed', blockId: 'b2', blockType: 'paragraph', before: '原文2', after: '新文2' },
      { kind: 'removed', blockId: 'b3', blockType: 'paragraph', before: '待删3', after: '' },
      { kind: 'added', blockId: 'b4', blockType: 'paragraph', before: '', after: '新增4' },
    ],
    createdAt: 1,
    updatedAt: 1,
  };

  // Select only b1 (changed) and b4 (added); leave b2 (changed) and b3 (removed) unselected
  const partial = applySelectedDiffEntries(baseBlocks, proposal, new Set(['b1', 'b4']));
  assert.equal(partial.find((b) => b.id === 'b1')?.content, '新文1');
  assert.equal(partial.find((b) => b.id === 'b2')?.content, '原文2');
  assert.equal(partial.find((b) => b.id === 'b3')?.content, '待删3');
  assert.equal(partial.find((b) => b.id === 'b4')?.content, '新增4');

  const emptySel = applySelectedDiffEntries(baseBlocks, proposal, new Set());
  assert.deepEqual(emptySel.map((b) => b.content), ['原文1', '原文2', '待删3']);
});

await testAsync('phase0: query_database tool schema & executor return structured result', async () => {
  const { createDocsAiToolExecutor } = await import('../src/services/docsAiToolExecutors.ts');
  const toolDef = DOCS_AI_TOOLS.find((t) => t.function?.name === 'query_database');
  assert.ok(toolDef, 'DOCS_AI_TOOLS must include query_database');
  assert.ok(DOCS_AI_TOOL_META.query_database, 'DOCS_AI_TOOL_META must include query_database');
  const exec = createDocsAiToolExecutor({
    getActivePageId: () => null,
    listPages: () => [],
    getBlocksForPage: async () => [],
    applyBlocksToActive: async () => ({ ok: true }),
    createPageWithBlocks: async () => ({ ok: true, page: { id: 'p', title: 't', parentId: null, isDatabase: false, icon: '', sortOrder: 1, createdAt: 1, updatedAt: 1 } }),
    navigateToPage: () => {},
    navigateToBlock: () => {},
    getCommentsForPage: () => [],
  });
  const res = await exec({ id: 'tc_qdb', name: 'query_database' }, {});
  const parsed = JSON.parse(res.content);
  assert.equal(parsed.ok, true);
  assert.ok(Array.isArray(parsed.collections));
});

await testAsync('issue02: propose_doc_edits normalizes top-level markdown and block type/text aliases via L1+L3 ACL', async () => {
  const { createDocsAiToolExecutor } = await import('../src/services/docsAiToolExecutors.ts');
  const pages = [
    { id: 'p_empty', partitionId: 'part_1', title: '未命名笔记', icon: '', isFavorite: false, isArchived: false, createdAt: 1, updatedAt: 1 },
  ];
  const emptyBlocks = [
    { id: 'b0', pageId: 'p_empty', blockType: 'p', content: '', sortOrder: 1, createdAt: 1, updatedAt: 1 },
  ];
  const exec = createDocsAiToolExecutor({
    getPages: () => pages,
    getPartitions: () => [{ id: 'part_1', name: '私人', type: 'private', sortOrder: 1, isCollapsed: false, createdAt: 1, updatedAt: 1 }],
    getActivePageId: () => 'p_empty',
    getActiveBlocks: () => emptyBlocks,
    getSelection: () => null,
    navigateToPage: () => {},
    navigateToBlock: () => {},
    applyBlocksToActive: async () => ({ ok: true }),
    restoreBlocksToActive: async () => ({ ok: true }),
  });

  // 1. Top-level markdown without operations wrapper
  const topMdRes = JSON.parse((await exec({ id: 'tc_md', name: 'propose_doc_edits' }, {
    pageId: 'p_empty',
    summary: '软考中项指南',
    markdown: '# 软考中项指南\n\n第一部分概述',
  })).content);
  assert.equal(topMdRes.ok, true, 'top-level markdown must normalize to insert_blocks');

  // 2. insert_blocks with type/text aliases + add_blocks op alias
  const aliasRes = JSON.parse((await exec({ id: 'tc_alias', name: 'propose_doc_edits' }, {
    pageId: 'p_empty',
    summary: '结构化写入',
    operations: [{
      op: 'add_blocks',
      replaceBlockId: 'b0',
      blocks: [
        { type: 'heading_1', text: '软考中项备考指南' },
        { type: 'paragraph', text: '核心考点梳理' },
        { type: 'bullet_list', text: '十大管理' },
      ],
    }],
  })).content);
  assert.equal(aliasRes.ok, true, 'block type/text aliases must normalize to valid DocBlock types');

  // 3. Negative case: unknown blockType still rejects with OPERATION_INVALID
  const badRes = JSON.parse((await exec({ id: 'tc_bad', name: 'propose_doc_edits' }, {
    pageId: 'p_empty',
    summary: '非法块',
    operations: [{
      op: 'insert_blocks',
      blocks: [{ type: 'unknown_widget', text: 'x' }],
    }],
  })).content);
  assert.equal(badRes.ok, false);
  assert.equal(badRes.errorCode, 'OPERATION_INVALID');
});

console.log(`ALL_PASSED (${passed} tests)`);
