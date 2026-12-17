import assert from 'node:assert/strict';

// Minimal in-memory localStorage & window for L3 store/docsDb modules in Node.
if (typeof globalThis.window === 'undefined') {
  globalThis.window = globalThis;
}
const origWarn = console.warn;
console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('outside Tauri runtime')) return;
  origWarn(...args);
};
const memStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => {
    memStore.set(k, String(v));
  },
  removeItem: (k) => {
    memStore.delete(k);
  },
  clear: () => memStore.clear(),
  key: (i) => Array.from(memStore.keys())[i] ?? null,
  get length() {
    return memStore.size;
  },
};

const {
  applyProposal,
  buildRuntimeDocumentDigest,
  createDocsAiToolExecutor,
  getProposal,
  rejectProposal,
  undoAppliedProposal,
} = await import('../src/services/docsAiTools.ts');
const { DOCS_AI_TOOLS, buildDocsAiRuntimeContext } = await import(
  '../src/components/docs/ai/docsAiCatalog.ts'
);
const { runDocsAiAgent } = await import('../src/utils/docsAiAgentEngine.ts');

let passed = 0;
async function testAsync(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

function makeHost(initialPages, initialBlocksByPage, initialActiveId) {
  let pages = initialPages.map((p) => ({ ...p }));
  const blocksByPage = new Map();
  for (const [pid, list] of Object.entries(initialBlocksByPage)) {
    blocksByPage.set(
      pid,
      list.map((b) => ({ ...b, properties: { ...(b.properties || {}) } }))
    );
  }
  let activePageId = initialActiveId;
  return {
    pagesRef: () => pages,
    blocksMap: blocksByPage,
    getPages: () => pages,
    getPartitions: () => [{ id: 'part_private', name: '私人', order: 0 }],
    getActivePageId: () => activePageId,
    getActiveBlocks: () => (activePageId ? blocksByPage.get(activePageId) || null : null),
    getSelection: () => null,
    navigateToPage: async (pageId) => {
      activePageId = pageId;
      return true;
    },
    navigateToBlock: async () => true,
    applyBlocksToActive: async (pageId, nextBlocks) => {
      blocksByPage.set(
        pageId,
        nextBlocks.map((b) => ({ ...b, properties: { ...(b.properties || {}) } }))
      );
      memStore.set(`selfwork_doc_blocks_${pageId}`, JSON.stringify(blocksByPage.get(pageId)));
      return { ok: true };
    },
    restoreBlocksToActive: async (pageId, blocks) => {
      blocksByPage.set(
        pageId,
        blocks.map((b) => ({ ...b, properties: { ...(b.properties || {}) } }))
      );
      memStore.set(`selfwork_doc_blocks_${pageId}`, JSON.stringify(blocksByPage.get(pageId)));
      return { ok: true };
    },
    onPagesChanged: () => {
      const raw = memStore.get('selfwork_doc_pages');
      if (raw) {
        try {
          pages = JSON.parse(raw);
        } catch {
          // ignore
        }
      }
    },
  };
}

function seedPage(id, title, extra = {}) {
  const now = 1700000000000;
  return {
    id,
    title,
    partitionId: 'part_private',
    createdAt: now,
    updatedAt: now,
    ...extra,
  };
}

function seedBlock(id, pageId, blockType, content = '', properties = {}) {
  const now = 1700000000000;
  return {
    id,
    pageId,
    blockType,
    content,
    properties,
    createdAt: now,
    updatedAt: now,
  };
}

await testAsync('harness: runtime digest detects empty placeholder vs outlined document', async () => {
  const emptyDigest = buildRuntimeDocumentDigest([seedBlock('b_empty', 'p1', 'p', '')]);
  assert.equal(emptyDigest.isEmpty, true);
  assert.equal(emptyDigest.firstBlockId, 'b_empty');
  const ctxEmpty = buildDocsAiRuntimeContext({
    pageId: 'p1',
    pageTitle: '未命名笔记',
    docDigest: emptyDigest,
  });
  assert.ok(ctxEmpty.includes('replaceBlockId=b_empty'));

  const richDigest = buildRuntimeDocumentDigest([
    seedBlock('b1', 'p2', 'h1', '架构设计'),
    seedBlock('b2', 'p2', 'p', '正文介绍与核心约束'),
    seedBlock('b3', 'p2', 'h2', '接口规范'),
  ]);
  assert.equal(richDigest.isEmpty, false);
  assert.equal(richDigest.outline.length, 2);
  assert.ok(richDigest.outline[0].includes('架构设计[b1]'));
});

await testAsync('tools: all 6 tools & L3 ACL normalization + proposal lifecycle (apply/undo/stale/reject)', async () => {
  const host = makeHost(
    [
      seedPage('p_main', '项目架构'),
      seedPage('p_dup_a', '周报模板'),
      seedPage('p_dup_b', '周报模板'),
      seedPage('p_trash', '废弃周报', { deletedAt: 1700000001000 }),
    ],
    {
      p_main: [
        seedBlock('b_h1', 'p_main', 'h1', '总览'),
        seedBlock('b_p1', 'p_main', 'p', '初始描述 旧词'),
        seedBlock('b_todo', 'p_main', 'todo', '完成测试', { checked: false }),
        seedBlock('b_tbl', 'p_main', 'table', '', {
          rows: [
            ['模块', '状态'],
            ['网关', '待办'],
          ],
        }),
      ],
      p_dup_a: [seedBlock('da1', 'p_dup_a', 'p', 'A内容')],
      p_dup_b: [seedBlock('db1', 'p_dup_b', 'p', 'B内容')],
      p_trash: [seedBlock('tr1', 'p_trash', 'p', '已删除')],
    },
    'p_main'
  );
  // Seed localStorage docsDb backing for non-active pages
  memStore.set('selfwork_doc_pages', JSON.stringify(host.getPages()));
  for (const [pid, blks] of host.blocksMap.entries()) {
    memStore.set(`selfwork_doc_blocks_${pid}`, JSON.stringify(blks));
  }

  const exec = createDocsAiToolExecutor(host, { autoApplyLowRisk: false });

  // 1. search_documents excludes trash and flags duplicate titles
  const searchRes = await exec({ id: 'c1', name: 'search_documents', arguments: '{}' }, { titleHint: '周报模板' });
  const searchData = JSON.parse(searchRes.content);
  assert.equal(searchData.ok, true);
  assert.equal(searchData.ambiguous, true);
  assert.ok(searchRes.choices.length >= 2);
  assert.ok(!searchData.candidates.some((c) => c.pageId === 'p_trash'));

  // 2. read_document + read_blocks
  const readRes = await exec({ id: 'c2', name: 'read_document', arguments: '{}' }, { pageId: 'p_main' });
  const readData = JSON.parse(readRes.content);
  assert.equal(readData.blockCount, 4);
  const aroundRes = await exec(
    { id: 'c3', name: 'read_blocks', arguments: '{}' },
    { pageId: 'p_main', aroundBlockId: 'b_todo', radius: 1 }
  );
  assert.equal(JSON.parse(aroundRes.content).count, 3);

  // 3. find_content by table colName
  const findTbl = await exec(
    { id: 'c4', name: 'find_content', arguments: '{}' },
    { pageId: 'p_main', colName: '状态', rowIndex: 1 }
  );
  const findTblData = JSON.parse(findTbl.content);
  assert.equal(findTblData.matches[0].blockId, 'b_tbl');
  assert.equal(findTblData.matches[0].col, 1);

  // 4. propose_doc_edits with L3 ACL normalization (single operation object + content alias)
  const aclPropRes = await exec(
    { id: 'c5', name: 'propose_doc_edits', arguments: '{}' },
    {
      pageId: 'p_main',
      summary: 'ACL 归一化插入',
      operations: { op: 'insert_blocks', content: '## 补充章节\n- 条目一\n- 条目二', afterBlockId: 'b_tbl' },
    }
  );
  assert.equal(aclPropRes.stopAgent, true);
  const aclPropId = aclPropRes.proposalId;
  assert.ok(aclPropId);
  const rejectAcl = await rejectProposal(aclPropId, host);
  assert.equal(rejectAcl.ok, true);
  assert.equal(getProposal(aclPropId).status, 'rejected');

  // 5. propose_doc_edits covering rich multi-op edit -> apply -> undo -> stale
  const multiOpRes = await exec(
    { id: 'c6', name: 'propose_doc_edits', arguments: '{}' },
    {
      pageId: 'p_main',
      summary: '多项原子编辑',
      operations: [
        { op: 'replace_text', blockId: 'b_p1', search: '旧词', replacement: '新词' },
        { op: 'insert_text', blockId: 'b_p1', position: 'end', text: '（已校验）' },
        { op: 'format_text', blockId: 'b_p1', search: '新词', style: 'bold' },
        { op: 'set_todo_checked', blockId: 'b_todo', checked: true },
        { op: 'update_table_cells', blockId: 'b_tbl', updates: [{ row: 1, col: 1, value: '完成' }] },
        { op: 'add_table_row', blockId: 'b_tbl', cells: ['引擎', '通过'] },
        { op: 'add_table_col', blockId: 'b_tbl', header: '负责人', defaultValue: 'AI' },
        { op: 'insert_page_link', blockId: 'b_p1', targetPageId: 'p_dup_a', label: '周报' },
        { op: 'change_block_type', blockId: 'b_p1', blockType: 'quote' },
        { op: 'add_comment', blockId: 'b_p1', quote: '新词', content: '已核对' },
      ],
    }
  );
  const multiId = multiOpRes.proposalId;
  assert.ok(multiId, `multiOpRes failed: ${multiOpRes.content}`);
  const applied = await applyProposal(multiId, host);
  assert.equal(applied.ok, true, `applyProposal failed: ${JSON.stringify(applied)}`);
  const activeAfter = host.getActiveBlocks();
  const editedP = activeAfter.find((b) => b.id === 'b_p1');
  assert.equal(editedP.blockType, 'quote');
  assert.ok(editedP.content.includes('<strong>新词</strong>'), `unexpected content: ${editedP.content}`);
  assert.equal(activeAfter.find((b) => b.id === 'b_todo').properties.checked, true);
  assert.equal(activeAfter.find((b) => b.id === 'b_tbl').properties.rows.length, 3);
  assert.equal(activeAfter.find((b) => b.id === 'b_tbl').properties.rows[0].length, 3);

  // Undo restores snapshot cleanly
  const undone = await undoAppliedProposal(multiId, host);
  assert.equal(undone.ok, true);
  assert.equal(host.getActiveBlocks().find((b) => b.id === 'b_p1').blockType, 'p');

  // Stale guard: mutate externally then try to apply another pending proposal
  const stalePropRes = await exec(
    { id: 'c7', name: 'propose_doc_edits', arguments: '{}' },
    { pageId: 'p_main', operations: [{ op: 'set_todo_checked', blockId: 'b_todo', checked: true }] }
  );
  await host.applyBlocksToActive('p_main', [
    ...host.getActiveBlocks(),
    seedBlock('b_ext', 'p_main', 'p', '外部新增'),
  ]);
  const staleApply = await applyProposal(stalePropRes.proposalId, host);
  assert.equal(staleApply.ok, false);
  assert.equal(staleApply.code, 'STALE_TARGET');

  // 6. propose_create_document
  const createRes = await exec(
    { id: 'c8', name: 'propose_create_document', arguments: '{}' },
    { title: '软考指南', markdown: '# 第一章\n- 要点 A\n| 科目 | 时长 |\n| --- | --- |\n| 中项 | 90天 |' }
  );
  assert.equal(createRes.stopAgent, true);
  const createApplied = await applyProposal(createRes.proposalId, host);
  assert.equal(createApplied.ok, true);
  assert.ok(host.getPages().some((p) => p.title === '软考指南'));
});

await testAsync('capacity: 80-doc search speed, 250-block doc & 50+ block markdown + agent loop', async () => {
  const pages = [];
  const blocksByPage = {};
  for (let i = 0; i < 80; i += 1) {
    const pid = `cap_page_${i}`;
    pages.push(seedPage(pid, `技术文档_${i}`, { updatedAt: 1700000000000 + i * 1000 }));
    blocksByPage[pid] = Array.from({ length: 12 }, (_, j) =>
      seedBlock(`b_${i}_${j}`, pid, j === 0 ? 'h1' : 'p', j === 0 ? `主题 ${i}` : `内容片段 ${i}-${j}`)
    );
  }
  const largeBlocks = Array.from({ length: 250 }, (_, idx) =>
    seedBlock(
      `lb_${idx}`,
      'cap_page_79',
      idx % 25 === 0 ? 'h2' : 'p',
      idx % 25 === 0 ? `第 ${idx / 25 + 1} 节` : `第 ${idx} 行压测正文内容：用于验证长文档在超过 8000 字符上限时的安全截断与结构保留。`
    )
  );
  blocksByPage.cap_page_79 = largeBlocks;
  memStore.set('selfwork_doc_pages', JSON.stringify(pages));
  for (const [pid, blks] of Object.entries(blocksByPage)) {
    memStore.set(`selfwork_doc_blocks_${pid}`, JSON.stringify(blks));
  }

  const host = makeHost(pages, blocksByPage, 'cap_page_79');
  const exec = createDocsAiToolExecutor(host, { autoApplyLowRisk: true });

  const t0 = performance.now();
  const sRes = await exec({ id: 'cap_s', name: 'search_documents', arguments: '{}' }, { query: '主题 79' });
  const elapsedMs = performance.now() - t0;
  assert.equal(JSON.parse(sRes.content).ok, true);
  assert.ok(elapsedMs < 500, `80-doc search took too long: ${elapsedMs}ms`);

  const rRes = await exec({ id: 'cap_r', name: 'read_document', arguments: '{}' }, { pageId: 'cap_page_79' });
  const rData = JSON.parse(rRes.content);
  assert.equal(rData.blockCount, 250);
  assert.equal(rData.truncated, true);

  // Complex 50+ block markdown + XSS protection via full agent loop
  const mdParts = ['# 压测总纲'];
  for (let s = 1; s <= 15; s += 1) {
    mdParts.push(`## 章节 ${s}\n- [ ] 任务 ${s} <script>alert(1)</script>\n> 引用 ${s}`);
  }
  mdParts.push('| 列A | 列B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |');
  mdParts.push('```ts\nconst ok = true;\n```');
  const bigMarkdown = mdParts.join('\n\n');

  let turn = 0;
  const loopResult = await runDocsAiAgent([{ role: 'user', content: '生成压测文档' }], {
    tools: DOCS_AI_TOOLS,
    maxSteps: 6,
    callModel: async () => {
      turn += 1;
      return {
        content: '',
        toolCalls: [
          {
            id: `call_cap_${turn}`,
            name: 'propose_doc_edits',
            arguments: JSON.stringify({
              pageId: 'cap_page_79',
              summary: '追加 50+ 块结构化内容',
              operations: [{ op: 'insert_blocks', markdown: bigMarkdown }],
            }),
          },
        ],
      };
    },
    executeTool: (call, args, ctx) => exec(call, args, ctx),
  });
  assert.equal(loopResult.status, 'awaiting_confirmation');
  assert.equal(loopResult.proposalIds.length, 1);
  const prop = getProposal(loopResult.proposalIds[0]);
  assert.equal(prop.autoApplied, true);
  assert.ok(host.getActiveBlocks().length >= 295, `actual len: ${host.getActiveBlocks().length}`);
  assert.ok(!host.getActiveBlocks().some((b) => (b.content || '').includes('<script>')));
});

console.log(`ALL_PASSED (${passed} tests)`);
