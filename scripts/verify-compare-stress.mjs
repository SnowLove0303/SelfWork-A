#!/usr/bin/env node
/**
 * High-Frequency Rapid File-Switching Stress Gate (`verify:compare:stress`).
 *
 * Stresses real `dist/` under headless Chromium CDP with:
 * - Phase A: 25 rapid cross-format steps (20ms interval) across .docx, .pdf, .xlsx, .md, .doc
 * - Phase B: 10 synchronous zero-delay steps in a single frame verifying synchronous queue tracking
 * - Phase C: Rapid Explorer clicks + Diff mode churn + main-thread frame responsiveness check
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import * as XLSX from 'xlsx';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : (c >>> 1);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildMinimalZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, content] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);

    localParts.push(localHeader, nameBuf, compBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compBuf.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function buildMinimalDocxBase64(heading, bodyLine) {
  const xmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${xmlEsc(heading)}</w:t></w:r></w:p>
    <w:p><w:r><w:t>${xmlEsc(bodyLine)}</w:t></w:r></w:p>
  </w:body>
</w:document>`;
  return buildMinimalZip([
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', rels],
    ['word/document.xml', docXml],
  ]).toString('base64');
}

function buildMinimalPdfBase64(textLine) {
  const safe = textLine.replace(/[()\\]/g, '');
  const streamBody = `BT\n/F1 14 Tf\n50 740 Td\n(${safe}) Tj\nET\n`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'ascii')} >>\nstream\n${streamBody}endstream\nendobj\n`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, 'ascii'));
    out += obj;
  }
  const xrefPos = Buffer.byteLength(out, 'ascii');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'ascii').toString('base64');
}

function buildXlsxBase64(rows) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
}

async function runStress() {
  const consoleErrors = [];
  const networkFailures = [];
  const stressEntries = [
    { name: '01_alpha.docx', kind: 'docx', data: buildMinimalDocxBase64('DOCX_01', 'STRESS_TOKEN_01') },
    { name: '02_beta.pdf', kind: 'pdf', data: buildMinimalPdfBase64('PDF_02_STRESS_TOKEN') },
    { name: '03_gamma.xlsx', kind: 'xlsx', data: buildXlsxBase64([['Code', 'Val'], ['K03', 'STRESS_03']]) },
    { name: '04_delta.md', kind: 'md', data: Buffer.from('# MD_04\n\nSTRESS_TOKEN_04', 'utf8').toString('base64') },
    { name: '05_epsilon.doc', kind: 'doc', data: Buffer.from('\u00d0\u00cf\u0011\u00e0legacy05', 'latin1').toString('base64') },
    { name: '06_zeta.docx', kind: 'docx', data: buildMinimalDocxBase64('DOCX_06', 'STRESS_TOKEN_06') },
    { name: '07_eta.pdf', kind: 'pdf', data: buildMinimalPdfBase64('PDF_07_STRESS_TOKEN') },
    { name: '08_theta.xlsx', kind: 'xlsx', data: buildXlsxBase64([['Code', 'Val'], ['K08', 'STRESS_08']]) },
    { name: '09_iota.md', kind: 'md', data: Buffer.from('# MD_09\n\nSTRESS_TOKEN_09', 'utf8').toString('base64') },
    { name: '10_kappa.docx', kind: 'docx', data: buildMinimalDocxBase64('DOCX_10', 'STRESS_TOKEN_10') },
    { name: '11_lambda.pdf', kind: 'pdf', data: buildMinimalPdfBase64('PDF_11_STRESS_TOKEN') },
    { name: '12_omega.xlsx', kind: 'xlsx', data: buildXlsxBase64([['Code', 'Val'], ['K12', 'STRESS_12']]) },
  ];
  const baseDocx = buildMinimalDocxBase64('BASELINE_PINNED', 'PINNED_INVARIANT_TOKEN');

  await withHeadlessCdpSession({ distDir: DIST_DIR }, async (cdp) => {
    await cdp.send('Network.enable');
    const cdpHandlers = {
      'Runtime.exceptionThrown': (p) => consoleErrors.push(p?.exceptionDetails?.text || 'Runtime exception'),
      'Runtime.consoleAPICalled': (p) => {
        if (p?.type === 'error') consoleErrors.push(JSON.stringify(p?.args?.map((a) => a.value || a.description)));
      },
      'Network.loadingFailed': (p) => networkFailures.push(p?.errorText || 'Network failure'),
    };
    cdp.ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        cdpHandlers[msg.method]?.(msg.params);
      } catch {
        // ignore CDP noise
      }
    });

    await cdp.setViewport(1440, 900);
    await cdp.evalJson(`document.querySelectorAll('aside nav button')[4].click()`);
    await cdp.waitLayoutSettle(300);

    await cdp.evalJson(`(async () => {
      const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const hooks = window.__SELFWORK_COMPARE_TEST_HOOKS__;
      hooks.registerVirtualDirectory('browser://stress_base', [
        { name: '00_pinned.docx', bytes: b64ToBytes(${JSON.stringify(baseDocx)}), modifiedMs: 1000 },
      ]);
      const items = ${JSON.stringify(stressEntries.map((e, i) => ({ name: e.name, data: e.data, modifiedMs: 1100 + i })))};
      hooks.registerVirtualDirectory('browser://stress_queue', items.map((it) => ({
        name: it.name,
        bytes: b64ToBytes(it.data),
        modifiedMs: it.modifiedMs,
      })));
      await hooks.bindDirectoryToPane('browser://stress_base', 0);
      await hooks.bindDirectoryToPane('browser://stress_queue', 1);
      return true;
    })()`);
    await cdp.waitLayoutSettle(400);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-pin-pane-1"]').click()`);
    await cdp.waitLayoutSettle(100);

    // Phase A: 25 rapid step clicks across 12 mixed-format documents at 20ms interval (index 0 -> 25 % 12 = 1 -> 02_beta.pdf)
    const tStartA = Date.now();
    for (let i = 0; i < 25; i++) {
      await cdp.evalJson(`document.querySelector('[data-testid="pane-next-pane-2"]').click()`);
      await sleep(20);
    }
    const burstDurationA = Date.now() - tStartA;

    const immediateQueueA = await cdp.evalJson(`({
      queueText: document.querySelector('[data-testid="pane-queue-trigger-pane-2"]')?.textContent || '',
      paneTitle: document.querySelector('[data-testid="compare-pane-pane-2"]')?.textContent || '',
    })`);
    assert.ok(immediateQueueA.queueText.includes('2/12'), `Expected queue 2/12 immediately after 25 steps, got: ${immediateQueueA.queueText}`);

    // Wait for trailing coalesced render (02_beta.pdf) to settle completely
    await sleep(900);
    const settledA = await cdp.evalJson(`({
      hasPdfViewer: Boolean(document.querySelector('[data-testid="compare-pdf-viewer-pane-2"]')),
      pdfPageCount: document.querySelectorAll('[data-testid="compare-pdf-viewer-pane-2"] .page').length,
      hasDocxViewer: Boolean(document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')),
      hasExcelViewer: Boolean(document.querySelector('[data-testid="compare-excel-viewer-pane-2"]')),
      pinnedStillIntact: (document.querySelector('[data-testid="compare-docx-viewer-pane-1"]')?.textContent || '').includes('PINNED_INVARIANT_TOKEN'),
    })`);
    assert.equal(settledA.hasPdfViewer, true, 'Expected settled final file 02_beta.pdf to mount PDF viewer');
    assert.ok(settledA.pdfPageCount >= 1, 'Expected PDF page DOM to render');
    assert.equal(settledA.hasDocxViewer, false);
    assert.equal(settledA.hasExcelViewer, false);
    assert.equal(settledA.pinnedStillIntact, true);
    console.log(`PASS: Stress Phase A (25 rapid steps in ${burstDurationA}ms -> settled cleanly on 2/12 02_beta.pdf)`);

    // Phase B: 10 zero-delay synchronous clicks inside ONE JS frame (index 1 -> (1 + 10) % 12 = 11 -> 12_omega.xlsx)
    await cdp.evalJson(`(() => {
      const btn = document.querySelector('[data-testid="pane-next-pane-2"]');
      for (let i = 0; i < 10; i++) btn.click();
    })()`);
    await sleep(900);
    const settledB = await cdp.evalJson(`({
      queueText: document.querySelector('[data-testid="pane-queue-trigger-pane-2"]')?.textContent || '',
      hasExcelViewer: Boolean(document.querySelector('[data-testid="compare-excel-viewer-pane-2"]')),
      excelChildren: document.querySelector('[data-testid="compare-excel-viewer-pane-2"] .vk-excel-preview-host')?.children.length || 0,
      hasPdfViewer: Boolean(document.querySelector('[data-testid="compare-pdf-viewer-pane-2"]')),
    })`);
    assert.ok(settledB.queueText.includes('12/12'), `Expected queue 12/12 after 10 sync steps, got: ${settledB.queueText}`);
    assert.equal(settledB.hasExcelViewer, true, 'Expected 12_omega.xlsx viewer to mount');
    assert.ok(settledB.excelChildren > 0, 'Expected @js-preview/excel grid host children > 0');
    assert.equal(settledB.hasPdfViewer, false);
    console.log('PASS: Stress Phase B (10 synchronous same-frame clicks -> settled cleanly on 12/12 12_omega.xlsx)');

    // Phase C: Rapid Explorer clicks + Diff mode churn + frame responsiveness probe
    await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-tab-pane-2"]').click()`);
    await cdp.waitLayoutSettle(100);
    await cdp.evalJson(`window.__SELFWORK_COMPARE_TEST_HOOKS__.navigateExplorerForPane(1, 'browser://stress_queue')`);
    await cdp.waitLayoutSettle(250);

    // Click 8 files rapidly in Explorer ending on 10_kappa.docx (index 9)
    for (const targetName of ['01_alpha.docx', '02_beta.pdf', '03_gamma.xlsx', '04_delta.md', '06_zeta.docx', '07_eta.pdf', '08_theta.xlsx', '10_kappa.docx']) {
      await cdp.evalJson(`(() => {
        const el = Array.from(document.querySelectorAll('[data-testid^="compare-explorer-panel-"] button')).find((b) => (b.textContent || '').includes(${JSON.stringify(targetName)}));
        if (el) el.click();
      })()`);
      await sleep(25);
    }
    await sleep(900);

    const settledC = await cdp.evalJson(`({
      hasDocxViewer: Boolean(document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')),
      docxText: document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')?.textContent || '',
      pinnedStillIntact: (document.querySelector('[data-testid="compare-docx-viewer-pane-1"]')?.textContent || '').includes('PINNED_INVARIANT_TOKEN'),
    })`);
    assert.equal(settledC.hasDocxViewer, true, 'Expected settled 10_kappa.docx viewer');
    assert.ok(settledC.docxText.includes('STRESS_TOKEN_10'), `Expected STRESS_TOKEN_10, got: ${settledC.docxText}`);
    assert.equal(settledC.pinnedStillIntact, true);

    // Measure main-thread responsiveness via rAF latency
    const rafGapMs = await cdp.evalJson(`new Promise((resolve) => {
      const t0 = performance.now();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.round(performance.now() - t0))));
    })`);
    assert.ok(rafGapMs < 300, `Expected responsive main thread rAF < 300ms, got ${rafGapMs}ms`);
    console.log(`PASS: Stress Phase C (8 rapid Explorer file clicks -> settled on 10_kappa.docx, rAF=${rafGapMs}ms)`);

    // Phase D: Same-format rapid bursts (DOCX-only & XLSX-only at 5ms intervals verifying private runHost isolation)
    for (const targetName of ['01_alpha.docx', '06_zeta.docx', '10_kappa.docx', '01_alpha.docx', '06_zeta.docx']) {
      await cdp.evalJson(`(() => {
        const el = Array.from(document.querySelectorAll('[data-testid^="compare-explorer-panel-"] button')).find((b) => (b.textContent || '').includes(${JSON.stringify(targetName)}));
        if (el) el.click();
      })()`);
      await sleep(5);
    }
    await sleep(600);
    const sameDocxRes = await cdp.evalJson(`document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')?.textContent || ''`);
    assert.ok(sameDocxRes.includes('STRESS_TOKEN_06'), `Expected same-format DOCX burst to retain STRESS_TOKEN_06, got: ${sameDocxRes}`);

    for (const targetName of ['03_gamma.xlsx', '08_theta.xlsx', '12_omega.xlsx', '03_gamma.xlsx', '08_theta.xlsx']) {
      await cdp.evalJson(`(() => {
        const el = Array.from(document.querySelectorAll('[data-testid^="compare-explorer-panel-"] button')).find((b) => (b.textContent || '').includes(${JSON.stringify(targetName)}));
        if (el) el.click();
      })()`);
      await sleep(5);
    }
    await sleep(700);
    const sameXlsxRes = await cdp.evalJson(`({
      hasExcel: Boolean(document.querySelector('[data-testid="compare-excel-viewer-pane-2"]')),
      hostChildren: document.querySelector('[data-testid="compare-excel-viewer-pane-2"] .vk-excel-preview-host')?.children.length || 0,
    })`);
    assert.equal(sameXlsxRes.hasExcel, true);
    assert.equal(sameXlsxRes.hostChildren, 1, `Expected exactly 1 private runHost inside excel host, got ${sameXlsxRes.hostChildren}`);
    console.log('PASS: Stress Phase D (same-format DOCX/XLSX 5ms bursts -> zero DOM clobbering)');

    // Phase E: Simulated hung native COM preview timeout -> auto-fallback to built-in docx-preview -> breaker bypass -> manual reset
    const timeoutDoc1 = buildMinimalDocxBase64('NATIVE_TIMEOUT_01', 'TIMEOUT_PROBE_01');
    const timeoutDoc2 = buildMinimalDocxBase64('NATIVE_BYPASS_02', 'BYPASS_PROBE_02');
    await cdp.evalJson(`(async () => {
      const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      window.__SIM_NATIVE_ATTACH_CALLS__ = 0;
      const hooks = window.__SELFWORK_COMPARE_TEST_HOOKS__;
      hooks.resetNativeBreaker();
      hooks.setNativePreviewTestDouble({
        async getCapability(ext) {
          if (ext === 'docx' || ext === 'doc' || ext === 'xlsx') {
            return { supported: true, handlerName: '模拟WPS预览器', clsid: '{SIM-HUNG-HANDLER}' };
          }
          return { supported: false };
        },
        async attach() {
          window.__SIM_NATIVE_ATTACH_CALLS__ += 1;
          await new Promise((r) => setTimeout(r, 80));
          return {
            attached: false,
            timedOut: true,
            handlerName: '模拟WPS预览器',
            clsid: '{SIM-HUNG-HANDLER}',
            reason: '原生预览器挂载超时 (2200ms)，已自动切换内置视图防止界面卡死',
          };
        },
      });
      hooks.registerVirtualDirectory('browser://native_timeout_probe', [
        { name: '01_timeout_test.docx', bytes: b64ToBytes(${JSON.stringify(timeoutDoc1)}), modifiedMs: 3100 },
        { name: '02_bypass_test.docx', bytes: b64ToBytes(${JSON.stringify(timeoutDoc2)}), modifiedMs: 3200 },
      ]);
      await hooks.bindDirectoryToPane('browser://native_timeout_probe', 1);
      return true;
    })()`);
    await sleep(600);
    const afterTimeoutFallback = await cdp.evalJson(`({
      attachCalls: window.__SIM_NATIVE_ATTACH_CALLS__,
      hasDocxViewer: Boolean(document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')),
      docxText: document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')?.textContent || '',
    })`);
    assert.equal(afterTimeoutFallback.attachCalls, 1, 'Expected initial native attach attempt on 01_timeout_test.docx');
    assert.equal(afterTimeoutFallback.hasDocxViewer, true, 'Expected automatic fallback to docx-preview after timeout');
    assert.ok(afterTimeoutFallback.docxText.includes('TIMEOUT_PROBE_01'), `Expected TIMEOUT_PROBE_01 after timeout fallback, got: ${afterTimeoutFallback.docxText}`);

    // Next .docx must bypass tripped native handler immediately (attachCalls stays 1)
    await cdp.evalJson(`document.querySelector('[data-testid="pane-next-pane-2"]').click()`);
    await sleep(450);
    const afterBreakerBypass = await cdp.evalJson(`({
      attachCalls: window.__SIM_NATIVE_ATTACH_CALLS__,
      hasDocxViewer: Boolean(document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')),
      docxText: document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')?.textContent || '',
    })`);
    assert.equal(afterBreakerBypass.attachCalls, 1, 'Expected tripped breaker to skip hung native handler');
    assert.equal(afterBreakerBypass.hasDocxViewer, true);
    assert.ok(afterBreakerBypass.docxText.includes('BYPASS_PROBE_02'));

    // Switching back to 01_timeout_test.docx and manually clicking "切回原生视图" must reset ONLY that CLSID and re-probe
    await cdp.evalJson(`document.querySelector('[data-testid="pane-prev-pane-2"]').click()`);
    await sleep(300);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-2"]').click()`);
    await sleep(150);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-switch-oss-view-pane-2"]').click()`);
    await sleep(550);
    const afterManualRetry = await cdp.evalJson(`({
      attachCalls: window.__SIM_NATIVE_ATTACH_CALLS__,
      hasDocxViewer: Boolean(document.querySelector('[data-testid="compare-docx-viewer-pane-2"]')),
    })`);
    assert.equal(afterManualRetry.attachCalls, 2, 'Expected manual toggle back to native view to clear breaker and re-probe');
    assert.equal(afterManualRetry.hasDocxViewer, true);

    // Cleanup test double cleanly
    await cdp.evalJson(`(() => {
      const hooks = window.__SELFWORK_COMPARE_TEST_HOOKS__;
      hooks.setNativePreviewTestDouble(null);
      hooks.resetNativeBreaker();
    })()`);
    console.log('PASS: Stress Phase E (hung native COM timeout -> automatic fallback, breaker bypass & manual retry verified)');
  });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(networkFailures.length, 0, `Network failures: ${networkFailures.join('; ')}`);
  console.log('ALL_COMPARE_STRESS_PROBES_PASSED (3 phases, 43 rapid switches, consoleErrors=0, networkFailures=0)');
}

runStress().catch((err) => {
  console.error('STRESS_FAIL:', err);
  process.exit(1);
});
