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
  assert.equal(resourcesList.result.resources.length, 3);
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

  console.log('[test-mcp-e2e] ALL 9 END-TO-END MCP STDIO CHECKS PASSED!');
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
