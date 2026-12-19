#!/usr/bin/env node
/**
 * L2 Real-Rendered Multi-Pane Compare Reader CDP Verification Gate.
 *
 * Tests real `dist/` against programmatic valid `.docx`, `.pdf`, `.xlsx`, `.md`, and `.doc` binaries:
 * - Zero console/network errors across Dark & Light modes and 1440x900 / 1280x800 viewports
 * - Pin Lock protection on Pane 1
 * - Folder binding + < Prev / Next > carousel stepping (`1/4 -> 2/4 -> 3/4 -> 4/4`) excluding `~$` lockfiles
 * - Real PDF canvas rendering, real .docx mammoth HTML rendering, real .xlsx multi-sheet rendering
 * - Cross-pane multi-format search & P1 auto-re-diff on folder step
 * - Tabular Key-Column Row/Cell Diff (`+1 added`, `~1 modified`)
 * - Graceful `.doc` unavailable fallback + P2 session persistence across reload
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import * as XLSX from 'xlsx';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const SHOT_DIR = path.join(REPO_ROOT, 'output', 'ui-acceptance');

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
  const zip = buildMinimalZip([
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', rels],
    ['word/document.xml', docXml],
  ]);
  return zip.toString('base64');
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
  XLSX.utils.book_append_sheet(wb, ws, 'BOM');
  return XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
}

async function saveShot(cdp, name) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(data, 'base64'));
}

async function run() {
  const consoleErrors = [];
  const networkFailures = [];

  const fixtures = {
    baseDocx: buildMinimalDocxBase64('基准合同协议 V1', '付款条款 30 天内结清，CAS 64-17-5 含量合格。'),
    revDocx: buildMinimalDocxBase64('修订合同协议 V2', '付款条款 45 天内结清，CAS 64-17-5 含量合格。'),
    pdf: buildMinimalPdfBase64('Inspection Spec CAS 64-17-5 Pass'),
    xlsxA: buildXlsxBase64([
      ['PartNo', 'Substance', 'Ratio'],
      ['A01', 'Ethanol 64-17-5', '99%'],
      ['A02', 'Water', '1%'],
    ]),
    xlsxB: buildXlsxBase64([
      ['PartNo', 'Substance', 'Ratio'],
      ['A01', 'Ethanol 64-17-5', '98%'],
      ['A02', 'Water', '1%'],
      ['A03', 'Additive', '1%'],
    ]),
    md: Buffer.from('# 审核笔记\n\n核心比对物：`64-17-5` 乙醇溶剂标准。\n', 'utf8').toString('base64'),
    doc: Buffer.from('\u00d0\u00cf\u0011\u00e0legacy binary mock', 'latin1').toString('base64'),
    lock: Buffer.from('lock', 'utf8').toString('base64'),
  };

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
        // ignore parse noise
      }
    });

    await cdp.setViewport(1440, 900);

    // 1. Navigate to Module 5: 多栏阅览
    await cdp.evalJson(`document.querySelectorAll('aside nav button')[4].click()`);
    await cdp.waitLayoutSettle(300);

    const hooksReady = await cdp.evalJson(`Boolean(window.__SELFWORK_COMPARE_TEST_HOOKS__)`);
    assert.equal(hooksReady, true);

    // 2. Inject virtual multi-format directory + baseline folder
    await cdp.evalJson(`(async () => {
      const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const f = ${JSON.stringify(fixtures)};
      const hooks = window.__SELFWORK_COMPARE_TEST_HOOKS__;
      hooks.registerVirtualDirectory('browser://baseline_dir', [
        { name: '00_baseline.docx', bytes: b64ToBytes(f.baseDocx), modifiedMs: 1000 },
        { name: '01_bom_base.xlsx', bytes: b64ToBytes(f.xlsxA), modifiedMs: 1000 },
      ]);
      hooks.registerVirtualDirectory('browser://review_folder', [
        { name: '~$temp_lock.docx', bytes: b64ToBytes(f.lock), modifiedMs: 1000 },
        { name: '01_contract_v2.docx', bytes: b64ToBytes(f.revDocx), modifiedMs: 1100 },
        { name: '02_inspection.pdf', bytes: b64ToBytes(f.pdf), modifiedMs: 1200 },
        { name: '03_bom_rev.xlsx', bytes: b64ToBytes(f.xlsxB), modifiedMs: 1300 },
        { name: '04_notes.md', bytes: b64ToBytes(f.md), modifiedMs: 1400 },
      ]);
      await hooks.navigateExplorer('browser://review_folder');
      await hooks.bindDirectoryToPane('browser://baseline_dir', 0);
      return true;
    })()`);
    await cdp.waitLayoutSettle(400);

    // Lock Pane 1 via Pin button
    await cdp.evalJson(`document.querySelector('[data-testid="pane-pin-pane-1"]').click()`);
    await cdp.waitLayoutSettle(150);

    // Bind review_folder to Pane 2
    await cdp.evalJson(`window.__SELFWORK_COMPARE_TEST_HOOKS__.bindDirectoryToPane('browser://review_folder', 1)`);
    await cdp.waitLayoutSettle(500);

    const step1State = await cdp.evalJson(`({
      pane1Text: document.querySelector('[data-testid="compare-pane-pane-1"]')?.textContent || '',
      pane1Carousel: document.querySelector('[data-testid="pane-queue-trigger-pane-1"]')?.textContent || '',
      pane2Carousel: document.querySelector('[data-testid="pane-queue-trigger-pane-2"]')?.textContent || '',
      pane2Text: document.querySelector('[data-testid="compare-pane-pane-2"]')?.textContent || '',
      hasDocxSection: Boolean(document.querySelector('[data-testid="compare-pane-pane-2"] .docx-wrapper section.docx')),
      hasExplorerTab2: Boolean(document.querySelector('[data-testid="compare-explorer-tab-pane-2"]')),
      hasPane2PathBtn: Boolean(document.querySelector('[data-testid="pane-path-popover-btn-pane-2"]'))
    })`);
    assert.ok(step1State.pane1Text.includes('00_baseline.docx'));
    assert.ok(step1State.pane1Carousel.includes('baseline_dir') && step1State.pane1Carousel.includes('1/2'));
    assert.ok(step1State.pane2Carousel.includes('review_folder') && step1State.pane2Carousel.includes('1/4'), `Expected review_folder 1/4, got ${step1State.pane2Carousel}`);
    assert.equal(step1State.hasDocxSection, true);
    assert.equal(step1State.hasExplorerTab2, true);
    assert.equal(step1State.hasPane2PathBtn, true);
    assert.ok(step1State.pane2Text.includes('45 天'));
    console.log('PASS: Pane 1 (baseline_dir) & Pane 2 (review_folder) bound independently; docx-preview rendered native Word paper section');

    // 2b. Verify per-pane Explorer directory memory tabs + Dual-Split Tree (拆分双树) + Pane Path Popover
    const dualBtnCheck = await cdp.evalJson(`(() => {
      document.querySelector('[data-testid="compare-explorer-tab-pane-1"]').click();
      return true;
    })()`);
    assert.equal(dualBtnCheck, true);
    await cdp.waitLayoutSettle(150);
    const tab1Remembered = await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-panel-pane-1"]')?.textContent || ''`);
    assert.ok(tab1Remembered.includes('00_baseline.docx'), 'Pane 1 tab must retain baseline_dir after Pane 2 bound review_folder');

    await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-tab-pane-2"]').click()`);
    await cdp.waitLayoutSettle(150);
    const tab2Remembered = await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-panel-pane-2"]')?.textContent || ''`);
    assert.ok(tab2Remembered.includes('01_contract_v2.docx'), 'Pane 2 tab must retain review_folder cleanly');

    await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-dual-toggle-btn"]').click()`);
    await cdp.waitLayoutSettle(200);
    const dualPanelsState = await cdp.evalJson(`({
      p1: document.querySelector('[data-testid="compare-explorer-panel-pane-1"]')?.textContent || '',
      p2: document.querySelector('[data-testid="compare-explorer-panel-pane-2"]')?.textContent || ''
    })`);
    assert.ok(dualPanelsState.p1.includes('00_baseline.docx'));
    assert.ok(dualPanelsState.p2.includes('01_contract_v2.docx'));

    // Open Pane 2 Path Popover & verify bound path input works on demand
    await cdp.evalJson(`document.querySelector('[data-testid="pane-path-popover-btn-pane-2"]').click()`);
    await cdp.waitLayoutSettle(150);
    const popoverPathP2 = await cdp.evalJson(`document.querySelector('[data-testid="pane-inline-path-input-pane-2"]')?.value || ''`);
    assert.equal(popoverPathP2, 'browser://review_folder');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);

    await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-dual-toggle-btn"]').click()`);
    await cdp.waitLayoutSettle(150);
    console.log('PASS: Per-pane Explorer tabs (栏 1 vs 栏 2), 拆分双树 dual-split mode, and Pane single-row Path Popover verified');

    // 3. Click Next > to 2/4 (.pdf) and verify Official Mozilla PDF.js TextLayer default + symmetrical 1-row headers + visible scrollbars + PDF mode inside ···
    await cdp.evalJson(`document.querySelector('[data-testid="pane-next-pane-2"]').click()`);
    await cdp.waitLayoutSettle(700);
    const step2Pdfjs = await cdp.evalJson(`({
      carousel: document.querySelector('[data-testid="pane-queue-trigger-pane-2"]')?.textContent || '',
      hasPdfjsPage: Boolean(document.querySelector('[data-testid="compare-pane-pane-2"] .pdfViewer [data-page-number="1"]')),
      textLayerCount: document.querySelectorAll('[data-testid="compare-pane-pane-2"] .textLayer span').length,
      hasVisibleScrollbarClass: Boolean(document.querySelector('[data-testid="compare-pdf-viewer-pane-2"] .vk-compare-scroll')),
      pane1BodyTop: Math.round(document.querySelector('[data-testid="compare-docx-viewer-pane-1"]')?.getBoundingClientRect().top || 0),
      pane2BodyTop: Math.round(document.querySelector('[data-testid="compare-pdf-viewer-pane-2"]')?.getBoundingClientRect().top || 0),
      explorerHeaderH: Math.round(document.querySelector('[data-testid="compare-explorer-sidebar"] .vk-header-bar')?.getBoundingClientRect().height || 0),
      toolbarHeaderH: Math.round(document.querySelector('[data-testid="compare-layout-2-cols"]')?.closest('.vk-header-bar')?.getBoundingClientRect().height || 0),
      pane1StillBase: (document.querySelector('[data-testid="compare-pane-pane-1"]')?.textContent || '').includes('00_baseline.docx')
    })`);
    assert.ok(step2Pdfjs.carousel.includes('2/4'));
    assert.equal(step2Pdfjs.hasPdfjsPage, true);
    assert.ok(step2Pdfjs.textLayerCount > 0, `Expected official PDF.js TextLayer spans > 0, got ${step2Pdfjs.textLayerCount}`);
    assert.equal(step2Pdfjs.hasVisibleScrollbarClass, true);
    assert.equal(step2Pdfjs.pane1BodyTop, step2Pdfjs.pane2BodyTop, `Mixed DOCX/PDF headers must align cleanly (${step2Pdfjs.pane1BodyTop} vs ${step2Pdfjs.pane2BodyTop})`);
    assert.equal(step2Pdfjs.explorerHeaderH, step2Pdfjs.toolbarHeaderH, `Explorer & Toolbar heights must match (${step2Pdfjs.explorerHeaderH} vs ${step2Pdfjs.toolbarHeaderH})`);
    assert.equal(step2Pdfjs.pane1StillBase, true);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-2"]').click()`);
    await cdp.waitLayoutSettle(150);
    const hasNativeOption = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="compare-pdf-mode-native-pane-2"]'))`);
    assert.equal(hasNativeOption, true);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);

    // 3b. Verify .docx default fit-width (no right-edge clipping) + monotonic shrink to 25% on both .docx and .pdf
    const docxFitCheck = await cdp.evalJson(`(() => {
      const scrollEl = document.querySelector('[data-testid="compare-docx-viewer-pane-1"]');
      const secEl = scrollEl?.querySelector('.docx-wrapper section.docx');
      if (!scrollEl || !secEl) return { ok: false };
      const scrollRect = scrollEl.getBoundingClientRect();
      const secRect = secEl.getBoundingClientRect();
      return {
        ok: true,
        scrollWidth: Math.round(scrollEl.clientWidth),
        sectionVisualWidth: Math.round(secRect.width),
        sectionRight: Math.round(secRect.right),
        scrollRight: Math.round(scrollRect.right),
      };
    })()`);
    assert.equal(docxFitCheck.ok, true);
    assert.ok(
      docxFitCheck.sectionRight <= docxFitCheck.scrollRight + 2,
      `DOCX page right edge (${docxFitCheck.sectionRight}) must fit inside pane viewport (${docxFitCheck.scrollRight})`
    );

    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-1"]').click()`);
    await cdp.waitLayoutSettle(150);
    const docxInitLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-1"]')?.textContent?.trim() || ''`);
    assert.ok(docxInitLabel.startsWith('适宽'), `Expected DOCX default fit-width label, got ${docxInitLabel}`);
    for (let s = 0; s < 10; s++) {
      await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-out-pane-1"]')?.click()`);
      await cdp.waitLayoutSettle(40);
    }
    const docxMinCheck = await cdp.evalJson(`({
      label: document.querySelector('[data-testid="compare-pane-zoom-label-pane-1"]')?.textContent?.trim() || '',
      minVisualW: Math.round(document.querySelector('[data-testid="compare-docx-viewer-pane-1"] .docx-wrapper section.docx')?.getBoundingClientRect().width || 0),
    })`);
    assert.equal(docxMinCheck.label, '25%', `DOCX zoom-out must reach 25%, got ${docxMinCheck.label}`);
    assert.ok(docxMinCheck.minVisualW < docxFitCheck.sectionVisualWidth, `DOCX at 25% (${docxMinCheck.minVisualW}px) must visually shrink below fit-width (${docxFitCheck.sectionVisualWidth}px)`);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-fit-pane-1"]')?.click()`);
    await cdp.waitLayoutSettle(120);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);

    // Verify Ctrl+Wheel zooms out DOCX cleanly and reset restores fit-width
    await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-testid="compare-docx-viewer-pane-1"]');
      el.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, bubbles: true, cancelable: true }));
    })()`);
    await cdp.waitLayoutSettle(120);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-1"]').click()`);
    await cdp.waitLayoutSettle(120);
    const docxWheelLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-1"]')?.textContent?.trim() || ''`);
    assert.ok(!docxWheelLabel.startsWith('适宽') && docxWheelLabel.endsWith('%'), `Ctrl+Wheel should transition to manual %, got ${docxWheelLabel}`);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-fit-pane-1"]')?.click()`);
    await cdp.waitLayoutSettle(120);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);

    // Verify PDF stepping '-' from 适宽 shrinks monotonically without jumping upward to 90%
    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-2"]').click()`);
    await cdp.waitLayoutSettle(150);
    const pdfInitLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-2"]')?.textContent?.trim() || ''`);
    const pdfFitMatch = pdfInitLabel.match(/(\d+)%/);
    assert.ok(pdfFitMatch, `Expected PDF fit-width readout to contain fitted percentage, got ${pdfInitLabel}`);
    const pdfFitPct = Number(pdfFitMatch[1]);
    assert.ok(pdfInitLabel.startsWith('适宽'), `Expected PDF default fit-width label, got ${pdfInitLabel}`);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-out-pane-2"]')?.click()`);
    await cdp.waitLayoutSettle(150);
    const pdfFirstStepLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-2"]')?.textContent?.trim() || ''`);
    const pdfFirstStepMatch = pdfFirstStepLabel.match(/(\d+)%/);
    const pdfFirstStepPct = pdfFirstStepMatch ? Number(pdfFirstStepMatch[1]) : 0;
    assert.ok(pdfFirstStepPct > 0 && pdfFirstStepPct < pdfFitPct, `PDF '-' from ${pdfInitLabel} must shrink strictly, got ${pdfFirstStepLabel}`);
    for (let s = 0; s < 10; s++) {
      await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-out-pane-2"]')?.click()`);
      await cdp.waitLayoutSettle(40);
    }
    const pdfMinLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-2"]')?.textContent?.trim() || ''`);
    assert.equal(pdfMinLabel, '25%', `PDF zoom-out must reach 25%, got ${pdfMinLabel}`);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-fit-pane-2"]')?.click()`);
    await cdp.waitLayoutSettle(150);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);
    console.log('PASS: DOCX & PDF default 适宽 (no right clipping), monotonic shrink to 25%, Ctrl+Wheel & reset verified');
    await cdp.waitLayoutSettle(120);
    console.log('PASS: Pane 2 Next > stepped cleanly to 2/4 (.pdf), symmetrical aligned headers & top bar alignment verified');

    // Cross-pane lazy search across unindexed .docx + .pdf
    await cdp.evalJson(`(() => {
      const inp = document.querySelector('[data-testid="compare-global-search-input"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '64-17-5');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitLayoutSettle(700);
    const searchHits = await cdp.evalJson(`({
      p1: document.querySelector('[data-testid="pane-hits-pane-1"]')?.textContent || '',
      p2: document.querySelector('[data-testid="pane-hits-pane-2"]')?.textContent || '',
      docxMarks: document.querySelectorAll('[data-testid="compare-pane-pane-1"] mark.vk-docx-search-mark').length,
      pdfHighlights: document.querySelectorAll('[data-testid="compare-pane-pane-2"] .textLayer .highlight').length
    })`);
    assert.ok(searchHits.p1.includes('1'));
    assert.ok(searchHits.p2.includes('1'));
    assert.ok(searchHits.docxMarks >= 1);
    assert.ok(searchHits.pdfHighlights >= 1, `Expected official PDFFindController .highlight spans >= 1, got ${searchHits.pdfHighlights}`);
    console.log('PASS: Lazy search indexed and highlighted inside both docx-preview & official PDF.js PDFFindController');

    // 4. Step to 3/4 (.xlsx) and verify @js-preview/excel mounted faithfully
    await cdp.evalJson(`document.querySelector('[data-testid="pane-next-pane-2"]').click()`);
    await cdp.waitLayoutSettle(600);
    const step3Xlsx = await cdp.evalJson(`({
      carousel: document.querySelector('[data-testid="pane-queue-trigger-pane-2"]')?.textContent || '',
      excelHostChildren: document.querySelector('[data-testid="compare-excel-viewer-pane-2"] .vk-excel-preview-host')?.children.length || 0
    })`);
    assert.ok(step3Xlsx.carousel.includes('3/4'));
    assert.ok(step3Xlsx.excelHostChildren > 0, 'Expected @js-preview/excel container to render grid DOM');
    await saveShot(cdp, 'compare-dark-1440.png');
    console.log('PASS: Pane 2 Next > stepped cleanly to 3/4 (.xlsx) rendered by @js-preview/excel');

    // 5. Switch Pane 1 to 01_bom_base.xlsx (index 1) and test Tabular Key-Column Diff
    await cdp.evalJson(`document.querySelector('[data-testid="pane-next-pane-1"]').click()`);
    await cdp.waitLayoutSettle(300);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-diff-mode-select"]').click()`);
    await cdp.waitLayoutSettle(150);
    await cdp.evalJson(`(() => {
      const opt = Array.from(document.querySelectorAll('[role="option"]')).find((o) => (o.textContent || '').includes('表格找差'));
      if (opt) opt.click();
    })()`);
    await cdp.waitLayoutSettle(600);
    const tabDiffText = await cdp.evalJson(`document.querySelector('[data-testid="compare-tabular-diff-view"]')?.textContent || ''`);
    assert.ok(tabDiffText.includes('+1 新增'));
    assert.ok(tabDiffText.includes('~1 变更'));
    assert.ok(tabDiffText.includes('=1 一致'));
    console.log('PASS: Spreadsheet Key-Column Diff verified (+1 added, ~1 modified, =1 unchanged)');

    // 6. Switch to Text Diff mode and step Pane 2 Next > to 4/4 (.md) verifying P1 Auto-Re-Diff
    await cdp.evalJson(`document.querySelector('[data-testid="compare-diff-mode-select"]').click()`);
    await cdp.waitLayoutSettle(150);
    await cdp.evalJson(`(() => {
      const opt = Array.from(document.querySelectorAll('[role="option"]')).find((o) => (o.textContent || '').includes('文本找差'));
      if (opt) opt.click();
    })()`);
    await cdp.waitLayoutSettle(400);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-diff-step-next-pane-2"]').click()`);
    await cdp.waitLayoutSettle(500);
    const textDiffView = await cdp.evalJson(`document.querySelector('[data-testid="compare-text-diff-view"]')?.textContent || ''`);
    assert.ok(textDiffView.includes('04_notes.md'));
    console.log('PASS: P1 Auto-Re-Diff updated live when stepping folder document in Diff mode');

    // Return to 阅览模式 first so full pane renderer mounts
    await cdp.evalJson(`document.querySelector('[data-testid="compare-diff-mode-select"]').click()`);
    await cdp.waitLayoutSettle(150);
    await cdp.evalJson(`(() => {
      const opt = Array.from(document.querySelectorAll('[role="option"]')).find((o) => (o.textContent || '').includes('阅览模式'));
      if (opt) opt.click();
    })()`);
    await cdp.waitLayoutSettle(200);

    // 6b. Pane 2 just switched from .pdf/.xlsx to 04_notes.md -> stale fittedZoomPercent must be cleared (never show old % on .md)
    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-2"]').click()`);
    await cdp.waitLayoutSettle(120);
    const mdZoomLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-2"]')?.textContent?.trim() || ''`);
    assert.equal(mdZoomLabel, '适宽', `Switching into .md must clear stale fitted % from previous PDF/DOCX, got ${mdZoomLabel}`);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(100);

    // 7. Test quoted path entry via popover, empty-dir in-pane fallback card, nonexistent error card, and Explorer auto-bind
    await cdp.evalJson(`(async () => {
      const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const hooks = window.__SELFWORK_COMPARE_TEST_HOOKS__;
      hooks.registerVirtualDirectory('browser://legacy_doc_dir', [
        { name: 'old_spec.doc', bytes: b64ToBytes(${JSON.stringify(fixtures.doc)}), modifiedMs: 1000 },
      ]);
      hooks.registerVirtualDirectory('browser://empty_dir', []);
      document.querySelector('[data-testid="pane-path-popover-btn-pane-2"]').click();
      return true;
    })()`);
    await cdp.waitLayoutSettle(120);
    await cdp.evalJson(`(() => {
      const inp = document.querySelector('[data-testid="pane-inline-path-input-pane-2"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '"browser://legacy_doc_dir"');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitLayoutSettle(80);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-inline-path-go-pane-2"]').click()`);
    await cdp.waitLayoutSettle(350);
    const docNotice = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-pane-2"]')?.textContent || ''`);
    assert.ok(docNotice.includes('old_spec.doc') && docNotice.includes('不支持'));

    // Empty folder must clear stale content and display in-pane recovery card
    await cdp.evalJson(`window.__SELFWORK_COMPARE_TEST_HOOKS__.bindDirectoryToPane('browser://empty_dir', 1)`);
    await cdp.waitLayoutSettle(250);
    const hasEmptyQueueCard = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="pane-empty-queue-pane-2"]'))`);
    assert.equal(hasEmptyQueueCard, true, 'Empty bound dir must display in-pane recovery card rather than leaving stale old doc');

    // Nonexistent path must surface clear in-pane error card cleanly
    await cdp.evalJson(`document.querySelector('[data-testid="pane-path-popover-btn-pane-2"]').click()`);
    await cdp.waitLayoutSettle(120);
    await cdp.evalJson(`(() => {
      const inp = document.querySelector('[data-testid="pane-inline-path-input-pane-2"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'browser://nonexistent_dir_999');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitLayoutSettle(80);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-inline-path-go-pane-2"]').click()`);
    await cdp.waitLayoutSettle(200);
    const hasErrCard = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="pane-error-card-pane-2"]'))`);
    assert.equal(hasErrCard, true, 'Invalid path must display inline error card inside target pane');

    // Verify Explorer 栏 2 interactive navigation via Directory Popover auto-binds Pane 2 immediately ("所选即所绑")
    await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-tab-pane-2"]').click()`);
    await cdp.waitLayoutSettle(120);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-dir-popover-btn"]').click()`);
    await cdp.waitLayoutSettle(120);
    await cdp.evalJson(`(() => {
      const inp = document.querySelector('[data-testid="compare-explorer-path-input"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, 'browser://review_folder');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    })()`);
    await cdp.waitLayoutSettle(450);
    const autoBoundP2 = await cdp.evalJson(`document.querySelector('[data-testid="pane-queue-trigger-pane-2"]')?.textContent || ''`);
    assert.ok(autoBoundP2.includes('review_folder') && autoBoundP2.includes('1/4'), `Explorer nav should auto-bind Pane 2, got ${autoBoundP2}`);

    await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-tab-pane-1"]').click()`);
    await cdp.waitLayoutSettle(150);
    const tab1StillIntact = await cdp.evalJson(`document.querySelector('[data-testid="compare-explorer-panel-pane-1"]')?.textContent || ''`);
    assert.ok(tab1StillIntact.includes('00_baseline.docx'), 'Pane 1 Explorer slot must remain untouched after Pane 2 auto-bind');
    console.log('PASS: Quoted paths, empty/error in-pane cards, and Explorer 栏 2 auto-bind verified while Pane 1 slot remains intact');

    // 8. Verify Boundary Splitters across 2-cols, 3-cols, and 4-pane 2x2 default grid + P2 persistence
    await cdp.evalJson(`window.__SELFWORK_COMPARE_TEST_HOOKS__.bindDirectoryToPane('browser://review_folder', 1)`);
    await cdp.waitLayoutSettle(350);

    // 8a. 2-cols draggable boundary preserving total width strictly
    const before2Col = await cdp.evalJson(`({
      w1: document.querySelector('[data-testid="compare-pane-pane-1"]').getBoundingClientRect().width,
      w2: document.querySelector('[data-testid="compare-pane-pane-2"]').getBoundingClientRect().width,
      handle: document.querySelector('[data-testid="compare-col-resizer-0"]').getBoundingClientRect()
    })`);
    await cdp.evalJson(`(() => {
      const h = document.querySelector('[data-testid="compare-col-resizer-0"]');
      const r = h.getBoundingClientRect();
      h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left, clientY: r.top + 40 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + 90, clientY: r.top + 40 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + 90, clientY: r.top + 40 }));
    })()`);
    await cdp.waitLayoutSettle(120);
    const after2Col = await cdp.evalJson(`({
      w1: document.querySelector('[data-testid="compare-pane-pane-1"]').getBoundingClientRect().width,
      w2: document.querySelector('[data-testid="compare-pane-pane-2"]').getBoundingClientRect().width
    })`);
    assert.ok(after2Col.w1 > before2Col.w1 + 60, `2-cols splitter must widen pane 1 (${before2Col.w1} -> ${after2Col.w1})`);
    assert.ok(Math.abs((after2Col.w1 + after2Col.w2) - (before2Col.w1 + before2Col.w2)) <= 2, 'Total width must stay fixed');
    await cdp.evalJson(`document.querySelector('[data-testid="compare-col-resizer-0"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await cdp.waitLayoutSettle(100);

    // 8b. 3-cols two boundary splitters
    await cdp.evalJson(`document.querySelector('[data-testid="compare-layout-3-cols"]').click()`);
    await cdp.waitLayoutSettle(180);
    const threeColsResizers = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="compare-col-resizer-0"]') && document.querySelector('[data-testid="compare-col-resizer-1"]'))`);
    assert.equal(threeColsResizers, true, '3-cols must expose both adjacent column splitters');

    // 8c. 4-pane button (四栏) defaults directly to 2x2 top-bottom/left-right grid with dual-axis resizers
    const hasLegacy4ColBtn = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="compare-layout-4-cols"]'))`);
    assert.equal(hasLegacy4ColBtn, false, 'Skinny 1x4 layout button should be removed');
    await cdp.evalJson(`document.querySelector('[data-testid="compare-layout-2x2-grid"]').click()`);
    await cdp.waitLayoutSettle(200);
    const grid2x2 = await cdp.evalJson(`(() => {
      const box = (sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
      };
      return {
        r1: box('[data-testid="compare-pane-pane-1"]'),
        r2: box('[data-testid="compare-pane-pane-2"]'),
        r3: box('[data-testid="compare-pane-pane-3"]'),
        r4: box('[data-testid="compare-pane-pane-4"]'),
        hasColResizer: Boolean(document.querySelector('[data-testid="compare-grid-col-resizer"]')),
        hasRowResizer: Boolean(document.querySelector('[data-testid="compare-grid-row-resizer"]'))
      };
    })()`);
    assert.ok(Math.abs(grid2x2.r1.top - grid2x2.r2.top) < 4, `Expected top row aligned: ${JSON.stringify(grid2x2)}`);
    assert.ok(grid2x2.r3.top >= grid2x2.r1.bottom - 2, `Expected bottom row below top row: ${JSON.stringify(grid2x2)}`);
    assert.ok(Math.abs(grid2x2.r1.left - grid2x2.r3.left) < 4, `Expected left column aligned: ${JSON.stringify(grid2x2)}`);
    assert.equal(grid2x2.hasColResizer, true);
    assert.equal(grid2x2.hasRowResizer, true);

    // Drag both 2x2 vertical & horizontal boundaries and assert conservation
    await cdp.evalJson(`(() => {
      const ch = document.querySelector('[data-testid="compare-grid-col-resizer"]');
      const cr = ch.getBoundingClientRect();
      ch.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cr.left, clientY: cr.top + 40 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cr.left + 80, clientY: cr.top + 40 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cr.left + 80, clientY: cr.top + 40 }));
      const rh = document.querySelector('[data-testid="compare-grid-row-resizer"]');
      const rr = rh.getBoundingClientRect();
      rh.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rr.left + 40, clientY: rr.top }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rr.left + 40, clientY: rr.top + 60 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: rr.left + 40, clientY: rr.top + 60 }));
    })()`);
    await cdp.waitLayoutSettle(150);
    const gridAfterDrag = await cdp.evalJson(`(() => {
      const box = (sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { width: r.width, height: r.height };
      };
      return { r1: box('[data-testid="compare-pane-pane-1"]'), r2: box('[data-testid="compare-pane-pane-2"]'), r3: box('[data-testid="compare-pane-pane-3"]') };
    })()`);
    assert.ok(gridAfterDrag.r1.width > grid2x2.r1.width + 50, '2x2 vertical resizer must widen left column');
    assert.ok(gridAfterDrag.r1.height > grid2x2.r1.height + 40, '2x2 horizontal resizer must heighten top row');
    assert.ok(Math.abs((gridAfterDrag.r1.width + gridAfterDrag.r2.width) - (grid2x2.r1.width + grid2x2.r2.width)) <= 2);
    assert.ok(Math.abs((gridAfterDrag.r1.height + gridAfterDrag.r3.height) - (grid2x2.r1.height + grid2x2.r3.height)) <= 2);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-grid-col-resizer"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); document.querySelector('[data-testid="compare-grid-row-resizer"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    await cdp.waitLayoutSettle(120);

    await cdp.evalJson(`document.querySelector('[data-testid="compare-sync-scroll-btn"]').click()`);
    await sleep(500);
    const savedStorageCheck = await cdp.evalJson(`JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')`);
    assert.equal(savedStorageCheck?.activeSession?.layoutMode, '2x2-grid');
    assert.equal(savedStorageCheck?.paneExplorerDirs?.['pane-1'], 'browser://baseline_dir');
    assert.equal(savedStorageCheck?.paneExplorerDirs?.['pane-2'], 'browser://review_folder');
    await cdp.evalJson(`document.querySelector('[data-testid="compare-layout-2-cols"]').click()`);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-sync-scroll-btn"]').click()`);
    await sleep(450);
    console.log('PASS: Fixed-width boundary splitters (2-cols, 3-cols, 2x2-grid col+row), 4-pane 2x2 default & P2 persistence verified');

    // 7. Multi-level directory up/down navigation (queue popover, path popover, empty overview, Explorer breadcrumbs, per-pane isolation)
    await cdp.evalJson(`(async () => {
      const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const hooks = window.__SELFWORK_COMPARE_TEST_HOOKS__;
      const mdA = btoa(unescape(encodeURIComponent('# PU-1001 Spec\\n\\nSolvent base A.')));
      const mdB1 = btoa(unescape(encodeURIComponent('# PU-202B MSDS\\n\\nSection 1-16.')));
      const mdB2 = btoa(unescape(encodeURIComponent('# PU-202B TDS\\n\\nViscosity & pH.')));
      hooks.registerVirtualDirectory('browser://nav_root/series_a/PU-1001', [
        { name: 'pu1001_spec.md', bytes: b64ToBytes(mdA), modifiedMs: 2100 },
      ]);
      hooks.registerVirtualDirectory('browser://nav_root/series_a/PU-202B', [
        { name: 'pu202b_msds.md', bytes: b64ToBytes(mdB1), modifiedMs: 2200 },
        { name: 'pu202b_tds.md', bytes: b64ToBytes(mdB2), modifiedMs: 2300 },
      ]);
      await hooks.bindDirectoryToPane('browser://nav_root/series_a/PU-202B', 1);
      return true;
    })()`);
    await cdp.waitLayoutSettle(400);

    // 7a. Pane 2 queue popover -> click Up (↑) to container folder series_a (0 direct docs, shows empty overview + subfolders)
    await cdp.evalJson(`document.querySelector('[data-testid="pane-queue-trigger-pane-2"]').click()`);
    await cdp.waitLayoutSettle(150);
    const queueUpEnabled = await cdp.evalJson(`!document.querySelector('[data-testid="pane-queue-nav-pane-2-up"]').disabled`);
    assert.equal(queueUpEnabled, true);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-queue-nav-pane-2-up"]').click()`);
    await cdp.waitLayoutSettle(350);

    const afterUpState = await cdp.evalJson(`({
      pane1Dir: JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-1'],
      pane2Dir: JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2'],
      emptyUpBtn: Boolean(document.querySelector('[data-testid="pane-empty-nav-pane-2-up"]')),
      hasPu1001Btn: Boolean(Array.from(document.querySelectorAll('[data-testid="compare-pane-pane-2"] button')).find((b) => (b.textContent || '').includes('PU-1001'))),
    })`);
    assert.equal(afterUpState.pane1Dir, 'browser://baseline_dir');
    assert.equal(afterUpState.pane2Dir, 'browser://nav_root/series_a');
    assert.equal(afterUpState.emptyUpBtn, true);
    assert.equal(afterUpState.hasPu1001Btn, true);

    // 7b. From series_a overview, drill down into child folder PU-1001 -> auto-loads 1st doc
    await cdp.evalJson(`Array.from(document.querySelectorAll('[data-testid="compare-pane-pane-2"] button')).find((b) => (b.textContent || '').includes('PU-1001')).click()`);
    await cdp.waitLayoutSettle(350);
    const afterDownState = await cdp.evalJson(`({
      pane2Dir: JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2'],
      queueLabel: document.querySelector('[data-testid="pane-queue-trigger-pane-2"]')?.textContent || '',
      pane1Dir: JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-1'],
    })`);
    assert.equal(afterDownState.pane2Dir, 'browser://nav_root/series_a/PU-1001');
    assert.equal(afterDownState.queueLabel.includes('PU-1001'), true);
    assert.equal(afterDownState.pane1Dir, 'browser://baseline_dir');

    // 7c. Pane 2 path popover (📁) -> click ancestor breadcrumb -> series_a -> drill into PU-202B
    await cdp.evalJson(`document.querySelector('[data-testid="pane-path-popover-btn-pane-2"]').click()`);
    await cdp.waitLayoutSettle(150);
    const pathPopoverNavOk = await cdp.evalJson(`({
      hasUp: Boolean(document.querySelector('[data-testid="pane-path-nav-pane-2-up"]')),
      crumb1Text: document.querySelector('[data-testid="pane-path-nav-pane-2-crumb-1"]')?.textContent?.trim() || '',
    })`);
    assert.equal(pathPopoverNavOk.hasUp, true);
    assert.equal(pathPopoverNavOk.crumb1Text, 'series_a');
    await cdp.evalJson(`document.querySelector('[data-testid="pane-path-nav-pane-2-crumb-1"]').click()`);
    await cdp.waitLayoutSettle(350);
    const seriesADir = await cdp.evalJson(`JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2']`);
    assert.equal(seriesADir, 'browser://nav_root/series_a');
    await cdp.evalJson(`document.querySelector('[data-testid="pane-path-popover-btn-pane-2"]').click()`);
    await cdp.waitLayoutSettle(150);
    const targetSubClicked = await cdp.evalJson(`(() => {
      const subs = Array.from(document.querySelectorAll('[data-testid^="pane-path-nav-pane-2-sub-"]'));
      const pu202 = subs.find((el) => (el.textContent || '').includes('PU-202B'));
      if (!pu202) return { ok: false, labels: subs.map((el) => el.textContent?.trim()) };
      pu202.click();
      return { ok: true, labels: subs.map((el) => el.textContent?.trim()) };
    })()`);
    assert.equal(targetSubClicked.ok, true, `Expected PU-202B in path popover subfolders, got: ${JSON.stringify(targetSubClicked.labels)}`);
    await cdp.waitLayoutSettle(350);
    const afterSub2State = await cdp.evalJson(`JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2']`);
    assert.equal(afterSub2State, 'browser://nav_root/series_a/PU-202B');

    // 7d. Explorer breadcrumb jump -> nav_root (select 栏 2 if single-slot Explorer mode is active)
    const explorerSwitchedToPane2 = await cdp.evalJson(`(() => {
      if (document.querySelector('[data-testid="compare-explorer-nav-pane-2-crumb-0"]')) return true;
      const tab2 = document.querySelector('[data-testid="compare-explorer-tab-pane-2"]');
      if (!tab2) return false;
      tab2.click();
      return true;
    })()`);
    assert.equal(explorerSwitchedToPane2, true);
    await cdp.waitLayoutSettle(150);
    const explorerCrumbReady = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-testid="compare-explorer-nav-pane-2-crumb-0"]') || document.querySelector('[data-testid="compare-explorer-nav-crumb-0"]');
      if (!el || el.disabled) return { ok: false, text: el?.textContent || '', disabled: Boolean(el?.disabled) };
      el.click();
      return { ok: true, text: el.textContent?.trim() || '' };
    })()`);
    assert.equal(explorerCrumbReady.ok, true, `Expected enabled Explorer crumb-0, got: ${JSON.stringify(explorerCrumbReady)}`);
    await cdp.waitLayoutSettle(350);
    const explorerRootCheck = await cdp.evalJson(`({
      pane2Dir: JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2'],
      pane1Dir: JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-1'],
    })`);
    assert.equal(explorerRootCheck.pane2Dir, 'browser://nav_root');
    assert.equal(explorerRootCheck.pane1Dir, 'browser://baseline_dir');

    // 7d-2. 2D Depth & Sibling Folder Navigation: drill down -> series_a -> drill down -> PU-1001 -> sibling next -> PU-202B -> up -> remembered drill down back to PU-202B
    const clickExplorerBtn = async (baseId) => {
      const ok = await cdp.evalJson(`(() => {
        const el = document.querySelector('[data-testid="' + ${JSON.stringify(baseId + '-pane-2')} + '"]') || document.querySelector('[data-testid="' + ${JSON.stringify(baseId)} + '"]');
        if (!el || el.disabled) return false;
        el.click();
        return true;
      })()`);
      assert.equal(ok, true, `Expected clickable ${baseId}`);
    };
    const readExplorerText = (baseId) =>
      cdp.evalJson(`(document.querySelector('[data-testid="' + ${JSON.stringify(baseId + '-pane-2')} + '"]') || document.querySelector('[data-testid="' + ${JSON.stringify(baseId)} + '"]'))?.textContent?.trim() || ''`);

    await clickExplorerBtn('compare-explorer-drill-down-btn');
    await cdp.waitLayoutSettle(350);
    await clickExplorerBtn('compare-explorer-drill-down-btn');
    await cdp.waitLayoutSettle(350);
    const drillLeaf = await cdp.evalJson(`JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2']`);
    assert.equal(drillLeaf, 'browser://nav_root/series_a/PU-202B');

    // Sibling next (▶) from PU-202B (1/2) -> PU-1001 (2/2) directly without going up!
    const siblingJumpTextBefore = await readExplorerText('compare-explorer-sibling-jump-btn');
    assert.equal(siblingJumpTextBefore, '1/2');
    await clickExplorerBtn('compare-explorer-next-sibling-btn');
    await cdp.waitLayoutSettle(400);
    const afterSiblingNextDir = await cdp.evalJson(`JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2']`);
    const afterSiblingJumpText = await readExplorerText('compare-explorer-sibling-jump-btn');
    const paneHeaderNextExists = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="pane-next-sibling-btn-pane-2"]'))`);
    assert.equal(afterSiblingNextDir, 'browser://nav_root/series_a/PU-1001');
    assert.equal(afterSiblingJumpText, '2/2');
    assert.equal(paneHeaderNextExists, true);

    // Up (↑) to series_a, then Down (↓) -> must remember PU-1001!
    await clickExplorerBtn('compare-explorer-parent-up-btn');
    await cdp.waitLayoutSettle(350);
    await clickExplorerBtn('compare-explorer-drill-down-btn');
    await cdp.waitLayoutSettle(350);
    const rememberedLeaf = await cdp.evalJson(`JSON.parse(localStorage.getItem('sw_compare_workspace_v1') || '{}')?.paneExplorerDirs?.['pane-2']`);
    assert.equal(rememberedLeaf, 'browser://nav_root/series_a/PU-1001');

    console.log('PASS: Multi-level directory up/down, 2D sibling stepping, drill-down memory & per-pane isolation verified');

    // 7e. Shrink pane-1 to manual 25%, wait for localStorage persist, reload app, and verify manual 25% survives hydration
    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-1"]').click()`);
    await cdp.waitLayoutSettle(120);
    for (let s = 0; s < 10; s++) {
      await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-out-pane-1"]')?.click()`);
      await cdp.waitLayoutSettle(30);
    }
    const preReloadLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-1"]')?.textContent?.trim() || ''`);
    assert.equal(preReloadLabel, '25%');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await sleep(500);
    await cdp.send('Page.reload', {});
    await sleep(900);
    await cdp.evalJson(`document.querySelectorAll('aside nav button')[4]?.click()`);
    await cdp.waitLayoutSettle(400);
    await cdp.evalJson(`document.querySelector('[data-testid="pane-more-btn-pane-1"]')?.click()`);
    await cdp.waitLayoutSettle(150);
    const postReloadLabel = await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-label-pane-1"]')?.textContent?.trim() || ''`);
    assert.equal(postReloadLabel, '25%', `Manual 25% zoomMode must persist across reload hydration, got ${postReloadLabel}`);
    await cdp.evalJson(`document.querySelector('[data-testid="compare-pane-zoom-fit-pane-1"]')?.click()`);
    await cdp.waitLayoutSettle(120);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);
    console.log('PASS: Stale fittedZoom clearing (.docx/.pdf -> .md) and manual 25% reload persistence verified');

    // Switch theme to Light briefly for visual capture & 1280x800 check
    await cdp.evalJson(`document.querySelector('[data-testid="sidebar-settings-btn"]').click()`);
    await cdp.waitLayoutSettle(180);
    await cdp.evalJson(`document.querySelector('[data-testid="settings-theme-light"]').click()`);
    await cdp.waitLayoutSettle(200);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(200);
    await saveShot(cdp, 'compare-light-1440.png');

    await cdp.setViewport(1280, 800);
    await cdp.waitLayoutSettle(200);
    const overflow1280 = await cdp.evalJson(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
    assert.equal(overflow1280, false);

    // Restore Dark mode cleanly
    await cdp.evalJson(`document.querySelector('[data-testid="sidebar-settings-btn"]').click()`);
    await cdp.waitLayoutSettle(150);
    await cdp.evalJson(`document.querySelector('[data-testid="settings-theme-dark"]').click()`);
    await cdp.waitLayoutSettle(150);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(150);
  });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(networkFailures.length, 0, `Network failures: ${networkFailures.join('; ')}`);
  console.log('ALL_COMPARE_CDP_PROBES_PASSED (6/6, consoleErrors=0, networkFailures=0)');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
