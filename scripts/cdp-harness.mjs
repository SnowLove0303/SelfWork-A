/**
 * L2 Zero-Dependency Local Headless Chromium/Edge CDP Harness (SSOT).
 *
 * Shared by real-rendered regression gates (`verify-toolbar-geometry.mjs`, `verify-memo-editing.mjs`):
 * - Serves `dist/` on an ephemeral localhost port (zero port conflicts).
 * - Launches local Chrome/Edge headless with an isolated temp profile and guarantees cleanup.
 * - Provides native Node WebSocket CDP client + real mouse/keyboard input helpers.
 */

import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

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

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getFreePort() {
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

export function findLocalBrowserBinary() {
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
      : [
          '/usr/bin/google-chrome',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/usr/bin/microsoft-edge',
        ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = path
        .normalize(reqPath === '/' ? 'index.html' : reqPath)
        .replace(/^(\.\.[/\\])+/, '');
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

export class CdpClient {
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
      ws.addEventListener('error', (err) =>
        reject(new Error(`CDP WebSocket error: ${err?.message || 'unknown'}`))
      );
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

  async waitLayoutSettle(extraMs = 100) {
    await this.evalJson(
      `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))`
    );
    if (extraMs > 0) await sleep(extraMs);
  }

  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await this.waitLayoutSettle(150);
  }

  async mouseClick(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }

  async mouseDrag(x1, y1, x2, y2, steps = 8) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x1, y: y1, button: 'none', buttons: 0 });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', buttons: 1, clickCount: 1 });
    for (let s = 1; s <= steps; s += 1) {
      const mx = x1 + ((x2 - x1) * s) / steps;
      const my = y1 + ((y2 - y1) * s) / steps;
      await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: mx, y: my, button: 'left', buttons: 1 });
    }
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', buttons: 0, clickCount: 1 });
  }

  async pressKey(key, options = {}) {
    const { code = key, keyCode = 0, text = '', modifiers = 0 } = options;
    await this.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers,
    });
    if (text) {
      await this.send('Input.dispatchKeyEvent', {
        type: 'char',
        text,
        unmodifiedText: text,
        modifiers,
      });
    }
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers,
    });
  }

  async pressShortcut(letter, { shift = false } = {}) {
    const upper = letter.toUpperCase();
    const key = shift ? upper : letter.toLowerCase();
    const keyCode = upper.charCodeAt(0);
    // CDP modifier bitmask: 2 = Ctrl, 8 = Shift
    const modifiers = 2 | (shift ? 8 : 0);
    await this.pressKey(key, { code: `Key${upper}`, keyCode, modifiers });
  }

  async pressEnter() {
    await this.pressKey('Enter', { code: 'Enter', keyCode: 13, text: '\r' });
  }

  async typeCharByChar(str, delayMs = 15) {
    for (const ch of str) {
      if (ch === ' ') {
        await this.pressKey(' ', { code: 'Space', keyCode: 32, text: ' ' });
      } else if (ch === '\n') {
        await this.pressEnter();
      } else {
        await this.send('Input.insertText', { text: ch });
      }
      if (delayMs > 0) await sleep(delayMs);
    }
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

export async function withHeadlessCdpSession({ distDir, profilePrefix = 'selfwork-cdp-', minNavButtons = 4 }, fn) {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html not found. Run "pnpm build" first.');
  }

  const browserBin = findLocalBrowserBinary();
  if (!browserBin) {
    throw new Error('No local Chrome/Edge binary found. Set CHROME_PATH to a Chromium executable.');
  }

  const { server, port: httpPort } = await startStaticServer(distDir);
  const cdpPort = await getFreePort();
  const tmpProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), profilePrefix));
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
    await cdp.setViewport(1280, 840);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/` });

    const mountDeadline = Date.now() + 15000;
    let mounted = false;
    while (Date.now() < mountDeadline) {
      mounted = await cdp.evalJson(
        `document.readyState === 'complete' && document.querySelectorAll('aside nav button').length >= ${minNavButtons}`
      );
      if (mounted) break;
      await sleep(100);
    }
    if (!mounted) {
      throw new Error(`Application failed to mount ${minNavButtons} navigation buttons within 15s.`);
    }
    await cdp.waitLayoutSettle(200);

    return await fn(cdp);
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
      // Best-effort temp cleanup
    }
  }
}
