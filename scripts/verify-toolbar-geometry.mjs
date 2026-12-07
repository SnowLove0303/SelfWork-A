#!/usr/bin/env node
/**
 * L2 Zero-Dependency Real-Rendered Multi-Viewport Toolbar Geometry Regression Gate.
 *
 * - Serves `dist/` on an ephemeral localhost port (zero port conflicts).
 * - Drives local headless Chrome/Edge over native Node 24 WebSocket CDP (zero npm deps).
 * - Parameterized strictly by L1 contract JSON (`scripts/toolbar-layout-contract.json`).
 *
 * Usage:
 *   node scripts/verify-toolbar-geometry.mjs
 *   node scripts/verify-toolbar-geometry.mjs --adversarial-test
 */

import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const CONTRACT_PATH = path.join(__dirname, 'toolbar-layout-contract.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.json': 'application/json; charset=utf-8',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function findLocalBrowserBinary() {
  const envPath = process.env.CHROME_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;

  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = path.normalize(reqPath === '/' ? 'index.html' : reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(rootDir, safeRel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, port });
    });
  });
}

async function waitForPageWebSocketUrl(cdpPort, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const resp = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
      if (resp.ok) {
        const targets = await resp.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // Browser still starting up
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for headless browser CDP endpoint on port ${cdpPort}.`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (err) => reject(new Error(`CDP WebSocket error: ${err?.message || 'unknown'}`)));
      ws.addEventListener('message', (event) => {
        let msg;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (typeof msg.id === 'number' && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej, timer } = this.pending.get(msg.id);
          clearTimeout(timer);
          this.pending.delete(msg.id);
          if (msg.error) {
            rej(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          } else {
            res(msg.result);
          }
        }
      });
    });
  }

  send(method, params = {}, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error(`CDP socket not open for ${method}`));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJson(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res?.exceptionDetails) {
      throw new Error(
        `Runtime evaluation failed: ${res.exceptionDetails.text || res.exceptionDetails.exception?.description || 'error'}`
      );
    }
    return res?.result?.value;
  }

  close() {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new Error('CDP client closed'));
    }
    this.pending.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close race
      }
      this.ws = null;
    }
  }
}

function buildDomEvaluationScript(contract) {
  const payload = JSON.stringify({
    gutterRoles: contract.gutterRoles,
    headerHeightMarker: contract.headerHeightMarker || 'h-[49px]',
    minHeadingWidthPx: contract.minHeadingWidthPx ?? 28,
    overflowTolerancePx: contract.overflowTolerancePx ?? 1,
  });

  return `(() => {
    const cfg = ${payload};
    const roleMap = new Map(cfg.gutterRoles.map((r) => [r.className, r.minRightGapPx]));
    const selectors = cfg.gutterRoles.map((r) => '.' + r.className).join(', ');
    const candidates = Array.from(document.querySelectorAll(selectors));
    const headers = [];

    for (const el of candidates) {
      const cls = typeof el.className === 'string' ? el.className : '';
      const isHeader = el.classList.contains('vk-header-bar') || cls.includes(cfg.headerHeightMarker);
      if (!isHeader) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;

      let expectedMinRightGapPx = 0;
      let matchedRole = '';
      for (const [roleCls, minGap] of roleMap.entries()) {
        if (el.classList.contains(roleCls)) {
          expectedMinRightGapPx = minGap;
          matchedRole = roleCls;
          break;
        }
      }

      const overflow = el.scrollWidth > el.clientWidth + cfg.overflowTolerancePx;
      let maxChildRight = rect.left;
      const descendants = el.querySelectorAll('button, input, a, select, h2, span, svg');
      for (const node of descendants) {
        if (node.closest('.vk-surface-popover')) continue;
        const r = node.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.top >= rect.bottom - 2 || r.bottom <= rect.top + 2) continue;
        if (r.right > maxChildRight) maxChildRight = r.right;
      }

      const rightGapPx = Math.round(rect.right - maxChildRight);
      const headingIssues = [];
      for (const h2 of el.querySelectorAll('h2')) {
        const text = (h2.textContent || '').trim();
        if (!text) continue;
        const hr = h2.getBoundingClientRect();
        if (hr.width > 0 && Math.round(hr.width) < cfg.minHeadingWidthPx) {
          headingIssues.push({ text, width: Math.round(hr.width) });
        }
      }

      const passed =
        !overflow &&
        rightGapPx >= expectedMinRightGapPx - cfg.overflowTolerancePx &&
        headingIssues.length === 0;

      headers.push({
        role: matchedRole,
        width: Math.round(rect.width),
        scrollWidth: Math.round(el.scrollWidth),
        clientWidth: Math.round(el.clientWidth),
        overflow,
        rightGapPx,
        expectedMinRightGapPx,
        headingIssues,
        passed,
      });
    }

    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      headerCount: headers.length,
      passed: headers.length > 0 && headers.every((h) => h.passed),
      headers,
    };
  })()`;
}

async function waitLayoutSettle(cdp, extraMs = 120) {
  await cdp.evalJson(
    `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))`
  );
  if (extraMs > 0) await sleep(extraMs);
}

async function setViewport(cdp, width, height) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await waitLayoutSettle(cdp, 150);
}

async function selectModuleByIndex(cdp, navIndex) {
  const clicked = await cdp.evalJson(`(() => {
    const btns = document.querySelectorAll('aside nav button');
    const target = btns[${navIndex}];
    if (!target) return false;
    target.click();
    return true;
  })()`);
  if (!clicked) {
    throw new Error(`Navigation button at index ${navIndex} not found.`);
  }
  await waitLayoutSettle(cdp, 160);
}

async function runToggleProbe(cdp, toggleProbe, contract) {
  const openRes = await cdp.evalJson(`(() => {
    const needle = ${JSON.stringify(toggleProbe.openButtonTitleIncludes)};
    const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.title || '').includes(needle));
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  if (!openRes) {
    return {
      id: toggleProbe.id,
      passed: false,
      detail: `Toggle button matching "${toggleProbe.openButtonTitleIncludes}" not found.`,
    };
  }
  await waitLayoutSettle(cdp, 180);

  const tightAudit = await cdp.evalJson(buildDomEvaluationScript(contract));
  let popoverOk = true;
  let popoverDetail = '';

  if (toggleProbe.popoverTriggerTitleIncludes) {
    const popCheck = await cdp.evalJson(`(async () => {
      const triggerNeedle = ${JSON.stringify(toggleProbe.popoverTriggerTitleIncludes)};
      const expectedText = ${JSON.stringify(toggleProbe.expectedPopoverContains || '')};
      const trigger = Array.from(document.querySelectorAll('button')).find((b) => (b.title || '').includes(triggerNeedle));
      if (!trigger) return { ok: false, reason: 'overflow trigger not rendered' };
      trigger.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const pop = document.querySelector('.vk-surface-popover');
      if (!pop) return { ok: false, reason: 'popover element not rendered' };
      const r = pop.getBoundingClientRect();
      const inBounds = r.left >= 0 && r.right <= window.innerWidth + 1 && r.top >= 0 && r.bottom <= window.innerHeight + 1;
      const textOk = !expectedText || (pop.textContent || '').includes(expectedText);
      trigger.click();
      return {
        ok: inBounds && textOk,
        reason: inBounds && textOk ? 'unclipped' : 'bounds=' + JSON.stringify(r) + ' textOk=' + textOk,
      };
    })()`);
    popoverOk = Boolean(popCheck?.ok);
    popoverDetail = popCheck?.reason || '';
  }

  // Restore toggle state cleanly
  await cdp.evalJson(`(() => {
    const needle = ${JSON.stringify(toggleProbe.closeButtonTitleIncludes)};
    const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.title || '').includes(needle));
    if (btn) btn.click();
  })()`);
  await waitLayoutSettle(cdp, 120);

  return {
    id: toggleProbe.id,
    passed: Boolean(tightAudit?.passed) && popoverOk,
    detail: `headers=${tightAudit?.headerCount ?? 0} minGap=${Math.min(...(tightAudit?.headers || []).map((h) => h.rightGapPx))}px popover=${popoverDetail}`,
    audit: tightAudit,
  };
}

async function runAdversarialTest(cdp, contract) {
  await setViewport(cdp, 1120, 720);
  await selectModuleByIndex(cdp, 0);
  const evalScript = buildDomEvaluationScript(contract);

  // Baseline sanity check must pass first
  const baseline = await cdp.evalJson(evalScript);
  if (!baseline?.passed) {
    throw new Error(`Adversarial pre-check failed on clean baseline: ${JSON.stringify(baseline)}`);
  }

  // Mutation 1: Collapse right breathing gutter to 2px
  await cdp.evalJson(`(() => {
    const h = document.querySelector('.vk-stage-gutter-x.vk-header-bar');
    if (h) {
      h.dataset.origPr = h.style.paddingRight || '';
      h.style.paddingRight = '2px';
    }
  })()`);
  await waitLayoutSettle(cdp, 80);
  const mut1 = await cdp.evalJson(evalScript);
  const caughtGutterCollapse = mut1?.passed === false && mut1.headers.some((h) => h.rightGapPx < h.expectedMinRightGapPx);

  // Mutation 2: Restore paddingRight, inject wide non-shrinking overflow child
  await cdp.evalJson(`(() => {
    const h = document.querySelector('.vk-stage-gutter-x.vk-header-bar');
    if (h) {
      h.style.paddingRight = h.dataset.origPr || '';
      const spacer = document.createElement('div');
      spacer.id = '__adv_overflow_probe__';
      spacer.style.width = '640px';
      spacer.style.height = '16px';
      spacer.style.flexShrink = '0';
      h.appendChild(spacer);
    }
  })()`);
  await waitLayoutSettle(cdp, 80);
  const mut2 = await cdp.evalJson(evalScript);
  const caughtOverflow = mut2?.passed === false && mut2.headers.some((h) => h.overflow === true);

  // Clean up DOM mutation
  await cdp.evalJson(`(() => {
    const el = document.getElementById('__adv_overflow_probe__');
    if (el) el.remove();
  })()`);

  if (!caughtGutterCollapse || !caughtOverflow) {
    console.error('=== L2 CDP Geometry Adversarial Test FAILED ===');
    console.error(`  caughtGutterCollapse=${caughtGutterCollapse}, mut1=${JSON.stringify(mut1)}`);
    console.error(`  caughtOverflow=${caughtOverflow}, mut2=${JSON.stringify(mut2)}`);
    process.exit(1);
  }

  console.log(
    `[PASS] L2 CDP Geometry Adversarial Falsification: caught gutter collapse (rightGapPx=${mut1.headers[0]?.rightGapPx}px < ${mut1.headers[0]?.expectedMinRightGapPx}px) AND horizontal overflow (scrollWidth=${mut2.headers[0]?.scrollWidth} > clientWidth=${mut2.headers[0]?.clientWidth}).`
  );
}

async function main() {
  const isAdversarial = process.argv.includes('--adversarial-test');
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.error('ERROR: dist/index.html not found. Run "pnpm build" before running verify:geometry.');
    process.exit(1);
  }

  const browserBin = findLocalBrowserBinary();
  if (!browserBin) {
    console.error('ERROR: No local Chrome/Edge binary found. Set CHROME_PATH to a Chromium-based browser executable.');
    process.exit(1);
  }

  const contract = JSON.parse(fs.readFileSync(CONTRACT_PATH, 'utf8'));
  const { server, port: httpPort } = await startStaticServer(DIST_DIR);
  const cdpPort = await getFreePort();
  const tmpProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'toolbar-geom-'));
  let browserProc = null;
  let cdp = null;

  try {
    browserProc = spawn(
      browserBin,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-background-networking',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${tmpProfileDir}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    const wsUrl = await waitForPageWebSocketUrl(cdpPort);
    cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await setViewport(cdp, 1280, 840);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/` });

    // Wait for app root & sidebar nav to mount
    const mountDeadline = Date.now() + 15000;
    let mounted = false;
    while (Date.now() < mountDeadline) {
      mounted = await cdp.evalJson(
        `document.readyState === 'complete' && document.querySelectorAll('aside nav button').length >= ${contract.moduleProbes.length}`
      );
      if (mounted) break;
      await sleep(100);
    }
    if (!mounted) {
      throw new Error('Application failed to mount navigation buttons within 15s.');
    }
    await waitLayoutSettle(cdp, 200);

    if (isAdversarial) {
      await runAdversarialTest(cdp, contract);
      return;
    }

    const evalScript = buildDomEvaluationScript(contract);
    const failures = [];
    let totalChecks = 0;

    for (const vp of contract.viewports) {
      await setViewport(cdp, vp.width, vp.height);
      for (const probe of contract.moduleProbes) {
        await selectModuleByIndex(cdp, probe.navIndex);
        const res = await cdp.evalJson(evalScript);
        totalChecks += 1;
        const summary = (res?.headers || [])
          .map((h) => `${h.role}:gap=${h.rightGapPx}px/${h.expectedMinRightGapPx}px,ovf=${h.overflow}`)
          .join(' | ');
        if (!res?.passed) {
          failures.push(`${vp.name} (${vp.width}x${vp.height}) ${probe.id}: ${summary || 'no headers matched'}`);
          console.error(`[FAIL] ${vp.name} ${probe.id} -> ${summary || 'no headers matched'}`);
        } else {
          console.log(`[PASS] ${vp.name} (${vp.width}x${vp.height}) ${probe.id} -> ${summary}`);
        }

        for (const tp of probe.toggleProbes || []) {
          if (!tp.viewportNames.includes(vp.name)) continue;
          const tpRes = await runToggleProbe(cdp, tp, contract);
          totalChecks += 1;
          if (!tpRes.passed) {
            failures.push(`${vp.name} ${probe.id}/${tp.id}: ${tpRes.detail}`);
            console.error(`[FAIL] ${vp.name} ${probe.id}/${tp.id} -> ${tpRes.detail}`);
          } else {
            console.log(`[PASS] ${vp.name} ${probe.id}/${tp.id} -> ${tpRes.detail}`);
          }
        }
      }
    }

    if (failures.length > 0) {
      console.error(`\n=== L2 Multi-Viewport Toolbar Geometry Gate FAILED (${failures.length}/${totalChecks}) ===`);
      process.exit(1);
    }

    console.log(
      `\n=== L2 Multi-Viewport Toolbar Geometry Gate PASSED (${totalChecks}/${totalChecks} probes, 0 overflow, all right gutters conserved) ===`
    );
  } finally {
    if (cdp) cdp.close();
    if (browserProc && browserProc.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(browserProc.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        try {
          browserProc.kill('SIGKILL');
        } catch {
          // Process already exited
        }
      }
    }
    await new Promise((resolve) => server.close(() => resolve()));
    try {
      fs.rmSync(tmpProfileDir, { recursive: true, force: true });
    } catch {
      // Temp directory cleanup best-effort
    }
  }
}

main().catch((err) => {
  console.error(`FATAL: ${err?.message || err}`);
  process.exit(1);
});
