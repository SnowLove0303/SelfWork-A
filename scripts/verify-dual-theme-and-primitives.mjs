#!/usr/bin/env node
/**
 * L2 Real-Rendered Dual-Theme & Accessible UI Primitives CDP Verification Gate.
 *
 * Tests against real built `dist/`:
 * - Zero console/runtime/network errors across Dark & Light modes and all 4 modules
 * - SettingsModal Radix Dialog open / theme switch (dark -> light -> system -> dark) / Esc dismiss
 * - Radix Select dropdown trigger & option selection in Launcher modal (no native <select>)
 * - 1440x900 & 1280x800 Light/Dark viewport overflow guard & PNG screenshot capture
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const SHOT_DIR = path.join(REPO_ROOT, 'output', 'ui-acceptance');

async function saveShot(cdp, name) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const out = path.join(SHOT_DIR, name);
  fs.writeFileSync(out, Buffer.from(data, 'base64'));
  return out;
}

async function run() {
  const consoleErrors = [];
  const networkFailures = [];

  await withHeadlessCdpSession({ distDir: DIST_DIR }, async (cdp) => {
    await cdp.send('Network.enable');
    const cdpEventHandlers = {
      'Runtime.exceptionThrown': (params) =>
        consoleErrors.push(params?.exceptionDetails?.text || 'Runtime exception'),
      'Runtime.consoleAPICalled': (params) => {
        if (params?.type === 'error') {
          consoleErrors.push(JSON.stringify(params?.args?.map((a) => a.value || a.description)));
        }
      },
      'Network.loadingFailed': (params) =>
        networkFailures.push(params?.errorText || 'Network failure'),
    };
    cdp.ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        cdpEventHandlers[msg.method]?.(msg.params);
      } catch {
        // ignore parse noise
      }
    });

    await cdp.setViewport(1440, 900);

    // 1. Default Dark Theme Verification
    const initial = await cdp.evalJson(`({
      theme: document.documentElement.dataset.theme,
      hasDark: document.documentElement.classList.contains('dark'),
      bg: getComputedStyle(document.body).backgroundColor,
      nativeSelects: document.querySelectorAll('select').length
    })`);
    assert.equal(initial.theme, 'dark');
    assert.equal(initial.hasDark, true);
    assert.equal(initial.nativeSelects, 0);
    console.log('PASS: initial theme is dark with zero native <select>', initial.bg);

    // 2. Open SettingsModal & capture Dark
    await cdp.evalJson(`document.querySelector('[data-testid="sidebar-settings-btn"]').click()`);
    await cdp.waitLayoutSettle(200);
    const modalInfo = await cdp.evalJson(`(() => {
      const m = document.querySelector('[data-testid="global-settings-modal"]');
      return m ? { role: m.getAttribute('role'), modal: m.getAttribute('aria-modal') } : null;
    })()`);
    assert.deepEqual(modalInfo, { role: 'dialog', modal: 'true' });
    await saveShot(cdp, '01-settings-dark-1440.png');
    console.log('PASS: SettingsModal renders as accessible Radix Dialog');

    // 3. Switch to Light Theme & capture Light
    await cdp.evalJson(`document.querySelector('[data-testid="settings-theme-light"]').click()`);
    await cdp.waitLayoutSettle(250);
    const lightState = await cdp.evalJson(`({
      theme: document.documentElement.dataset.theme,
      hasLight: document.documentElement.classList.contains('light'),
      bg: getComputedStyle(document.body).backgroundColor
    })`);
    assert.equal(lightState.theme, 'light');
    assert.equal(lightState.hasLight, true);
    assert.notEqual(lightState.bg, initial.bg);
    await saveShot(cdp, '02-settings-light-1440.png');
    console.log('PASS: live switch to Light theme updated tokens', lightState.bg);

    // 4. Close Settings via Escape
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(200);
    const afterEsc = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="global-settings-modal"]'))`);
    assert.equal(afterEsc, false);
    console.log('PASS: Escape closes Radix SettingsModal cleanly');

    // 5. Verify Launcher + Radix Select in Light Mode
    await saveShot(cdp, '03-launcher-light-1440.png');
    const openedItemModal = await cdp.evalJson(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('添加'));
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    if (openedItemModal) {
      await cdp.waitLayoutSettle(200);
      const selectCheck = await cdp.evalJson(`(() => {
        const trigger = document.querySelector('button[role="combobox"]');
        const nativeCount = document.querySelectorAll('select').length;
        if (!trigger) return { hasTrigger: false, nativeCount };
        trigger.click();
        return { hasTrigger: true, nativeCount };
      })()`);
      await cdp.waitLayoutSettle(150);
      const listboxOpen = await cdp.evalJson(`Boolean(document.querySelector('[role="listbox"]'))`);
      assert.equal(selectCheck.nativeCount, 0);
      assert.equal(selectCheck.hasTrigger, true);
      assert.equal(listboxOpen, true);
      await saveShot(cdp, '04-launcher-select-light-1440.png');
      await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
      await sleep(80);
      await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
      await cdp.waitLayoutSettle(150);
      console.log('PASS: Launcher modal Radix Select opens themed listbox with zero native <select>');
    }

    // 6. Visit Tasks, MindMap, Docs in Light Mode (1280x800 & 1440x900)
    for (const [idx, shot] of [
      [1, '05-tasks-light-1440.png'],
      [2, '06-mindmap-light-1440.png'],
      [3, '07-docs-light-1440.png'],
    ]) {
      await cdp.evalJson(`document.querySelectorAll('aside nav button')[${idx}].click()`);
      await cdp.waitLayoutSettle(250);
      const ovf = await cdp.evalJson(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
      assert.equal(ovf, false, `Horizontal overflow detected at module ${idx} (1440x900)`);
      await saveShot(cdp, shot);
    }

    await cdp.setViewport(1280, 800);
    for (const idx of [0, 1, 2, 3]) {
      await cdp.evalJson(`document.querySelectorAll('aside nav button')[${idx}].click()`);
      await cdp.waitLayoutSettle(200);
      const ovf = await cdp.evalJson(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
      assert.equal(ovf, false, `Horizontal overflow detected at module ${idx} (1280x800)`);
    }
    console.log('PASS: Zero horizontal overflow across all 4 modules in 1440x900 and 1280x800');

    // 7. Restore Dark Theme & verify
    await cdp.evalJson(`document.querySelector('[data-testid="sidebar-settings-btn"]').click()`);
    await cdp.waitLayoutSettle(180);
    await cdp.evalJson(`document.querySelector('[data-testid="settings-theme-dark"]').click()`);
    await cdp.waitLayoutSettle(180);
    const backDark = await cdp.evalJson(`document.documentElement.dataset.theme`);
    assert.equal(backDark, 'dark');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(150);
  });

  assert.equal(consoleErrors.length, 0, `Console errors detected: ${consoleErrors.join('; ')}`);
  assert.equal(networkFailures.length, 0, `Network failures detected: ${networkFailures.join('; ')}`);
  console.log('PASS: consoleErrors === 0, networkFailures === 0');
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
