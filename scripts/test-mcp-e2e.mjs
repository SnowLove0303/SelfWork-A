#!/usr/bin/env node
/**
 * Real End-to-End Test for `mcp-server/index.ts` over JSON-RPC 2.0 stdio transport
 * using an isolated temporary SQLite WAL database (`SELFWORK_DB_PATH`).
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const serverEntry = path.join(rootDir, 'mcp-server', 'index.ts');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'selfwork-mcp-e2e-'));
const dbPath = path.join(tmpDir, 'test-selfwork.db');
const svgOutPath = path.join(tmpDir, 'snapshot.svg');

const child = spawn(process.execPath, [serverEntry], {
  cwd: rootDir,
  env: {
    ...process.env,
    SELFWORK_DB_PATH: dbPath,
  },
  stdio: ['pipe', 'pipe', 'pipe'],
});

const stderrLines = [];
child.stderr.setEncoding('utf-8');
child.stderr.on('data', (chunk) => stderrLines.push(chunk));

const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
const pending = new Map();
let nextId = 1;

rl.on('line', (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  const resolver = pending.get(msg.id);
  if (resolver) {
    pending.delete(msg.id);
    resolver(msg);
  }
});

function rpc(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timeout waiting for RPC "${method}". stderr:\n${stderrLines.join('')}`));
    }, 10000);
    pending.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}

async function callTool(name, args = {}) {
  const resp = await rpc('tools/call', { name, arguments: args });
  assert.ok(!resp.error, `JSON-RPC error on ${name}: ${JSON.stringify(resp.error)}`);
  const text = resp.result.content[0].text;
  return { isError: Boolean(resp.result.isError), data: JSON.parse(text) };
}

async function run() {
  console.log('[test-mcp-e2e] Starting real stdio MCP E2E suite...');

  const init = await rpc('initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'e2e-harness', version: '1.0.0' },
  });
  assert.equal(init.result.serverInfo.name, 'selfwork-mindmap');

  const toolsList = await rpc('tools/list');
  assert.equal(toolsList.result.tools.length, 24, 'Expected exactly 24 MCP tools');

  const resourcesList = await rpc('resources/list');
  assert.equal(resourcesList.result.resources.length, 4);
  const resRead = await rpc('resources/read', { uri: 'selfwork://graph/overview' });
  assert.ok(JSON.parse(resRead.result.contents[0].text).domains.length === 12);

  const promptsList = await rpc('prompts/list');
  assert.equal(promptsList.result.prompts.length, 2);

  // 1. Discover capability graph
  const disc = await callTool('mindmap_graph_discover', { intent: '重构分支 中文编号 纸感主题 外框 看图' });
  assert.equal(disc.isError, false);
  assert.ok(disc.data.matchedOperations.length >= 3);

  // 2. List catalogs
  const cats = await callTool('mindmap_list_catalogs', { sections: ['themes', 'skeletons', 'numberingPatterns'] });
  assert.equal(cats.isError, false);
  assert.ok(cats.data.themes.length >= 16);
  assert.ok(cats.data.numberingPatterns.length >= 7);

  // 3. Create document via workspace tool
  const created = await callTool('mindmap_manage_workspace', {
    action: 'create_document',
    title: 'MCP E2E 战略导图',
  });
  assert.equal(created.isError, false);
  const docId = created.data.affectedDocId;
  assert.ok(docId);

  // 4. Read compact outline + revision
  const outline = await callTool('mindmap_get_outline', { docId });
  assert.equal(outline.isError, false);
  const rev1 = outline.data.revision;
  assert.ok(outline.data.outline.includes('MCP E2E 战略导图'));

  // 5. Batch mutate with optimistic revision lock + auto-snapshot
  const mutated = await callTool('mindmap_batch_mutate', {
    docId,
    expectedRevision: rev1,
    snapshotLabel: 'E2E 深度重构前',
    ops: [
      {
        type: 'add_subtree',
        parentId: 'branch-topic-1',
        nodes: [
          {
            title: 'Agent 协同层',
            markers: ['p0'],
            note: '## 设计要点\n- 支持能力图谱自发现',
            children: [{ title: 'MCP 协议接入', todo: { checked: false } }],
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
        boundary: { rangeType: 'children', rangeStart: 0, rangeEnd: 1, title: '核心架构区', shape: 'rounded' },
      },
    ],
  });
  assert.equal(mutated.isError, false, `batch_mutate failed: ${JSON.stringify(mutated.data)}`);
  assert.equal(mutated.data.appliedCount, 3);
  assert.ok(mutated.data.snapshotId, 'Auto snapshot must be created');
  const snapId = mutated.data.snapshotId;

  // 5b. Dry-run must compute real non-empty diff WITHOUT advancing revision or mutating DB
  const dryRunRes = await callTool('mindmap_batch_mutate', {
    docId,
    dryRun: true,
    ops: [
      {
        type: 'add_subtree',
        parentId: 'branch-topic-2',
        nodes: [{ title: '仅预演节点' }],
      },
    ],
  });
  assert.equal(dryRunRes.isError, false);
  assert.equal(dryRunRes.data.dryRun, true);
  assert.equal(dryRunRes.data.diff.addedNodeIds.length, 1, 'dryRun must preview exact added nodes');
  const outlineAfterDry = await callTool('mindmap_get_outline', { docId });
  assert.ok(!outlineAfterDry.data.outline.includes('仅预演节点'), 'dryRun must not persist changes');

  // 6. Negative test: stale expectedRevision MUST be rejected with REVISION_CONFLICT
  const stale = await callTool('mindmap_batch_mutate', {
    docId,
    expectedRevision: rev1,
    ops: [{ type: 'update_node', nodeId: 'branch-topic-2', title: 'Should Reject' }],
  });
  assert.equal(stale.isError, true, 'Stale expectedRevision must fail');
  assert.ok(String(stale.data.error).includes('REVISION_CONFLICT'));

  // 7. Apply sheet design & batch style nodes
  const designed = await callTool('mindmap_apply_sheet_design', {
    docId,
    design: { layout: 'both', skeletonId: 'logic-underline', themeId: 'paper-ivory', taperedBranch: true },
  });
  assert.equal(designed.isError, false);

  const styled = await callTool('mindmap_batch_style_nodes', {
    docId,
    selector: { depth: 1 },
    style: { shape: 'octagon', lineStyle: 'double', borderWidth: 2 },
  });
  assert.equal(styled.isError, false);
  assert.equal(styled.data.matchedCount, 3);

  const resetStyled = await callTool('mindmap_batch_style_nodes', {
    docId,
    selector: { depth: 1 },
    reset: true,
  });
  assert.equal(resetStyled.isError, false);
  assert.equal(resetStyled.data.matchedCount, 3);

  const smartTheme = await callTool('mindmap_manage_custom_themes', {
    action: 'generate_smart',
    seedColor: '#0D9488',
    surfaceMode: 'light',
    label: '青瓷智能主题',
  });
  assert.equal(smartTheme.isError, false);
  assert.ok(smartTheme.data.themeId);

  // 8. Render high-fidelity SVG snapshot to disk for visual self-check
  const rendered = await callTool('mindmap_render_snapshot', {
    docId,
    outputPath: svgOutPath,
  });
  assert.equal(rendered.isError, false);
  assert.ok(fs.existsSync(svgOutPath));
  const svgText = fs.readFileSync(svgOutPath, 'utf-8');
  assert.ok(svgText.includes('<svg') && svgText.includes('Agent 协同层'));

  // 8b. Wave 3 MCP export/import codecs (docx, pptx, csv_tasks, mermaid, freemind)
  const docxPath = path.join(tmpDir, 'out.docx');
  const pptxPath = path.join(tmpDir, 'out.pptx');
  const expDocx = await callTool('mindmap_export', { docId, format: 'docx', outputPath: docxPath });
  assert.equal(expDocx.isError, false);
  assert.ok(fs.existsSync(docxPath) && fs.statSync(docxPath).size > 400);

  const expPptx = await callTool('mindmap_export', { docId, format: 'pptx', outputPath: pptxPath });
  assert.equal(expPptx.isError, false);
  assert.ok(fs.existsSync(pptxPath) && fs.statSync(pptxPath).size > 500);

  const expMmd = await callTool('mindmap_export', { docId, format: 'mermaid' });
  assert.equal(expMmd.isError, false);
  assert.ok(String(expMmd.data.content).startsWith('mindmap'));

  const impFm = await callTool('mindmap_import_content', {
    format: 'freemind',
    title: 'FreeMind MCP 导入',
    content: '<map version="1.0.1"><node TEXT="FreeMind 根"><node TEXT="分支一"/></node></map>',
  });
  assert.equal(impFm.isError, false);
  assert.ok(impFm.data.docId);

  // 9. Diff snapshot & restore snapshot
  const diffRes = await callTool('mindmap_diff_snapshots', { docId, snapshotId: snapId });
  assert.equal(diffRes.isError, false);
  assert.ok(diffRes.data.diff.addedNodeIds.length >= 2);

  const restored = await callTool('mindmap_restore_snapshot', { docId, snapshotId: snapId });
  assert.equal(restored.isError, false);
  const afterRestore = await callTool('mindmap_get_outline', { docId });
  assert.ok(!afterRestore.data.outline.includes('Agent 协同层'), 'Restored doc must revert added nodes');
  assert.ok(afterRestore.data.rootId, 'mindmap_get_outline must expose top-level rootId');

  // 10. [ISSUE-01..05] MCP Ergonomics: 1-call full graph, 2-call empty create + atomic design/balance/alias self-healing, actionable errors & dryRun isolation
  const fullOverview = await callTool('mindmap_graph_overview', { includeOperations: true, includeRecipes: true });
  assert.equal(fullOverview.isError, false);
  assert.equal(fullOverview.data.operations.length, 38, '1-call overview must return all 38 operations without truncation');
  assert.ok(fullOverview.data.recipes.length >= 4, '1-call overview must return all recipes');

  const fullGraphRes = await rpc('resources/read', { uri: 'selfwork://graph/full' });
  const fullGraphPayload = JSON.parse(fullGraphRes.result.contents[0].text);
  assert.equal(fullGraphPayload.operations.length, 38, 'selfwork://graph/full resource must include all 38 operations');

  const domainOnly = await callTool('mindmap_graph_discover', { domain: 'structure' });
  assert.equal(domainOnly.isError, false);
  assert.ok(domainOnly.data.matchedOperations.length >= 5, 'discover with domain only (no intent) must list all domain operations');

  // [ISSUE-01] Empty document creation returns unified docId/sheetId/rootId with 0 placeholder children
  const emptyDoc = await callTool('mindmap_manage_workspace', {
    action: 'create_document',
    title: '极速空白导图',
    empty: true,
  });
  assert.equal(emptyDoc.isError, false);
  assert.ok(emptyDoc.data.docId && emptyDoc.data.sheetId && emptyDoc.data.rootId, 'create_document must return unified docId/sheetId/rootId');
  const emptyHealth = await callTool('mindmap_analyze_structure', { docId: emptyDoc.data.docId });
  assert.equal(emptyHealth.data.totalNodes, 1, 'empty: true must produce exactly 1 root node with zero placeholder children');

  // [ISSUE-03 & ISSUE-04] dryRun isolation with sheetDesign + autoBalance + focusInDesktop
  const revBeforeDry = emptyDoc.data.revision;
  const dryOneShot = await callTool('mindmap_batch_mutate', {
    docId: emptyDoc.data.docId,
    sheetId: emptyDoc.data.sheetId,
    dryRun: true,
    sheetDesign: { structure: 'balanced', branchStyle: 'bezier', rainbowBranch: true },
    autoBalance: true,
    focusInDesktop: true,
    ops: [
      {
        op: 'add_subtree',
        parentId: emptyDoc.data.rootId,
        subtree: { id: 'erg-a', title: '分支A', style: { shape: 'rounded-rect' } },
      },
    ],
  });
  assert.equal(dryOneShot.isError, false);
  assert.equal(dryOneShot.data.dryRun, true);
  assert.equal(dryOneShot.data.revision, revBeforeDry, 'dryRun must not increment revision');
  assert.equal(dryOneShot.data.viewFocused, false, 'dryRun must not focus desktop viewport');
  assert.ok(Array.isArray(dryOneShot.data.normalizedNotes) && dryOneShot.data.normalizedNotes.length >= 3, 'L3 normalizer must report alias mappings');

  // [ISSUE-03 & ISSUE-04] Real 1-shot commit with alias self-healing + sheetDesign (structure->layout) + focusInDesktop (CRIT-01 & CRIT-02 regression!)
  const realOneShot = await callTool('mindmap_batch_mutate', {
    docId: emptyDoc.data.docId,
    sheetId: emptyDoc.data.sheetId,
    sheetDesign: { structure: 'org', branchStyle: 'bezier', themeId: 'midnight', rainbowBranch: true },
    focusInDesktop: true,
    ops: [
      {
        op: 'add_subtree',
        parentId: emptyDoc.data.rootId,
        nodes: [
          { id: 'erg-1', title: '架构层', style: { shape: 'rect' } },
          { id: 'erg-2', title: '协议层', style: { shape: 'stadium' } },
        ],
      },
      {
        op: 'upsert_relationship',
        relationship: { fromId: 'erg-1', toId: 'erg-2', label: '驱动' },
      },
      {
        type: 'style_nodes',
        selector: { role: 'root' },
        style: { shape: 'rounded-rect', fontSize: 18 },
      },
    ],
  });
  assert.equal(realOneShot.isError, false);
  assert.equal(realOneShot.data.revision, revBeforeDry + 1, '1-shot build+design+focus must increment revision exactly once');
  assert.equal(realOneShot.data.rootId, emptyDoc.data.rootId);
  assert.equal(typeof realOneShot.data.viewFocused, 'boolean', 'real focusInDesktop must invoke sendViewCommand without crashing');
  assert.ok(realOneShot.data.normalizedNotes.length >= 4);

  const outlineAfterDesign = await callTool('mindmap_get_outline', { docId: emptyDoc.data.docId });
  assert.equal(outlineAfterDesign.data.layout, 'org-down', 'sheetDesign { structure: "org" } must persist canonical layout="org-down"');

  const afterHealth = await callTool('mindmap_analyze_structure', { docId: emptyDoc.data.docId });
  assert.equal(afterHealth.data.totalNodes, 3, 'analyze_structure must expose top-level totalNodes');
  assert.equal(afterHealth.data.maxDepth, 1, 'analyze_structure must expose top-level maxDepth');
  assert.ok(Array.isArray(afterHealth.data.warnings), 'analyze_structure must expose top-level warnings array');

  // [ISSUE-03] Negative: invalid enum in batch_mutate, batch_style_nodes, sheetDesign & unknown tool must return actionable hints
  const badShape = await callTool('mindmap_batch_mutate', {
    docId: emptyDoc.data.docId,
    ops: [{ type: 'style_nodes', selector: { role: ['central'] }, style: { shape: 'banana' } }],
  });
  assert.equal(badShape.isError, true);
  assert.ok(badShape.data.error.includes('Valid shapes:'), 'Invalid shape error must include valid shape list');

  const badStyleTool = await callTool('mindmap_batch_style_nodes', {
    docId: emptyDoc.data.docId,
    selector: { role: ['central'] },
    style: { shape: 'banana' },
  });
  assert.equal(badStyleTool.isError, true);
  assert.ok(badStyleTool.data.error.includes('Valid shapes:'), 'batch_style_nodes must reject invalid shape with hint');

  const badDesign = await callTool('mindmap_apply_sheet_design', {
    docId: emptyDoc.data.docId,
    design: { branchStyle: 'zigzag' },
  });
  assert.equal(badDesign.isError, true);
  assert.ok(badDesign.data.error.includes('Valid branchStyles:'), 'apply_sheet_design must reject invalid branchStyle with hint');

  const badOpType = await callTool('mindmap_batch_mutate', {
    docId: emptyDoc.data.docId,
    ops: [{ type: 'nonexistent_op' }],
  });
  assert.equal(badOpType.isError, true);
  assert.ok(badOpType.data.error.includes('Valid batch op "type" values:'), 'Invalid op type must include valid op list');

  const badTool = await callTool('mindmap_get_capability_graph', {});
  assert.equal(badTool.isError, true);
  assert.ok(badTool.data.error.includes('Closest tools:') && badTool.data.error.includes('mindmap_graph_overview'), 'Unknown tool error must suggest closest real tools');

  console.log('[test-mcp-e2e] ALL 10 END-TO-END MCP STDIO CHECKS PASSED!');
}

run()
  .catch((err) => {
    console.error('[test-mcp-e2e] FAILED:', err);
    process.exitCode = 1;
  })
  .finally(() => {
    child.kill();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup failure on Windows handle close
    }
  });
