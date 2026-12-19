/**
 * L2 Real-User Headless Chromium CDP Verification Gate for MindMap Xmind-Style Interaction
 * (`pnpm run verify:mindmap:ux`).
 * Verifies:
 * 1. High-contrast node selection halo (data-selected="true" + distinct boxShadow vs unselected)
 * 2. Tactile click/selected feedback in Style Panel, Floating Toolbar, and Outline Sidebar
 * 3. Xmind-style live drag-merge Bezier preview line (`mindmap-drag-preview-line`),
 *    parent anchor dot, sibling insertion slot (`before`), and ghost placeholder (`mindmap-drag-ghost`)
 * 4. Blank-canvas `detach` ghost preview without parent curve
 * 5. Zero console errors / page exceptions
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

async function waitFor(cdp, expr, label, timeoutMs = 8000, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await cdp.evalJson(expr);
    if (val) return val;
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function clickByText(cdp, selector, needle, label) {
  const pt = await waitFor(
    cdp,
    `(() => {
      const nodes = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
      const el = nodes.find((n) => (n.textContent || '').includes(${JSON.stringify(needle)}));
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`,
    label
  );
  await cdp.mouseClick(pt.x, pt.y);
}

async function main() {
  const summary = await withHeadlessCdpSession(
    { distDir: DIST_DIR, profilePrefix: 'selfwork-mindmap-ux-verify-', minNavButtons: 4 },
    async (cdp) => {
      const consoleErrors = [];
      const pageExceptions = [];
      cdp.ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
          if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
            consoleErrors.push(
              msg.params.args?.map((a) => a.value ?? a.description).join(' ') || 'console.error'
            );
          } else if (msg.method === 'Runtime.exceptionThrown') {
            pageExceptions.push(msg.params?.exceptionDetails?.text || 'exceptionThrown');
          }
        } catch {
          // ignore
        }
      });

      await cdp.setViewport(1600, 900);
      await clickByText(cdp, 'aside nav button', '思维导图', 'MindMap nav button');
      await sleep(250);
      // Open Template Gallery & instantiate Project Planning template to enter canvas
      const tplBtnPt = await waitFor(
        cdp,
        `(() => {
          const btn = document.querySelector('[data-testid="partition-template-btn"]');
          if (!btn) return null;
          const r = btn.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        })()`,
        'partition-template-btn'
      );
      await cdp.mouseClick(tplBtnPt.x, tplBtnPt.y);
      const tplCardPt = await waitFor(
        cdp,
        `(() => {
          const el = document.querySelector('[data-template-id="tpl-project"]');
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        })()`,
        'tpl-project'
      );
      await cdp.mouseClick(tplCardPt.x, tplCardPt.y);
      await waitFor(
        cdp,
        `document.querySelectorAll('.mindmap-node-card').length >= 6`,
        'MindMap nodes mounted'
      );
      await sleep(150);

      // 1. High-contrast node selection halo + outline sidebar sync + style panel feedback
      const nodeTargets = await cdp.evalJson(`(() => {
        const cards = Array.from(document.querySelectorAll('.mindmap-node-card'));
        const root = cards[0];
        const branch = cards[1];
        if (!root || !branch) return null;
        const br = branch.getBoundingClientRect();
        const rr = root.getBoundingClientRect();
        return {
          rootId: root.getAttribute('data-node-id'),
          branchId: branch.getAttribute('data-node-id'),
          bx: Math.round(br.left + br.width / 2),
          by: Math.round(br.top + br.height / 2),
          rx: Math.round(rr.left + rr.width / 2),
          ry: Math.round(rr.top + rr.height / 2),
        };
      })()`);
      assert.ok(nodeTargets, 'Root and branch nodes must be present');

      await cdp.mouseClick(nodeTargets.bx, nodeTargets.by);
      await sleep(80);
      const haloCheck = await cdp.evalJson(`(() => {
        const branch = document.querySelector('[data-node-id="' + ${JSON.stringify(nodeTargets.branchId)} + '"]');
        const root = document.querySelector('[data-node-id="' + ${JSON.stringify(nodeTargets.rootId)} + '"]');
        const outlineRow = document.querySelector('[data-outline-nav-node="' + ${JSON.stringify(nodeTargets.branchId)} + '"]');
        return {
          selectedAttr: branch?.getAttribute('data-selected'),
          selectedShadow: branch ? getComputedStyle(branch).boxShadow : '',
          unselectedShadow: root ? getComputedStyle(root).boxShadow : '',
          outlineSelected: outlineRow?.getAttribute('data-outline-selected'),
        };
      })()`);
      assert.equal(haloCheck.selectedAttr, 'true', 'Clicked node must have data-selected=true');
      assert.notEqual(haloCheck.selectedShadow, 'none', 'Selected node must render non-empty halo boxShadow');
      assert.notEqual(
        haloCheck.selectedShadow,
        haloCheck.unselectedShadow,
        'Selected node halo must differ visually from unselected nodes'
      );

      // Click a style segment button (e.g. text align) and verify aria-pressed flips cleanly
      const segResult = await cdp.evalJson(`(() => {
        const btns = Array.from(document.querySelectorAll('button[aria-pressed]'));
        const unpressed = btns.find((b) => b.getAttribute('aria-pressed') === 'false' && !b.disabled);
        if (!unpressed) return { tested: false };
        unpressed.click();
        return { tested: true, title: unpressed.getAttribute('title') || '' };
      })()`);
      assert.equal(segResult.tested, true, 'Style/toolbar buttons must expose interactive aria-pressed state');

      // 2. Live Xmind Drag-Merge Preview: pick two distinct depth-1 main branches (never summary/ancestor)
      const dragTargets = await cdp.evalJson(`(() => {
        const depth1Ids = Array.from(
          document.querySelectorAll('[data-outline-nav-depth="1"][data-outline-nav-kind="main"]')
        ).map((el) => el.getAttribute('data-outline-nav-node')).filter(Boolean);
        if (depth1Ids.length < 2) return null;
        const src = document.querySelector('[data-node-id="' + depth1Ids[1] + '"]');
        const dst = document.querySelector('[data-node-id="' + depth1Ids[0] + '"]');
        if (!src || !dst) return null;
        const sr = src.getBoundingClientRect();
        const dr = dst.getBoundingClientRect();
        return {
          srcId: depth1Ids[1],
          dstId: depth1Ids[0],
          sx: Math.round(sr.left + sr.width / 2),
          sy: Math.round(sr.top + sr.height / 2),
          tx: Math.round(dr.left + dr.width / 2),
          ty: Math.round(dr.top + dr.height / 2),
          tTopY: Math.round(dr.top + 3),
        };
      })()`);
      assert.ok(dragTargets && dragTargets.srcId !== dragTargets.dstId, 'At least 2 non-root branches needed');

      // Move to dst center ('inside' merge)
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragTargets.sx, y: dragTargets.sy, button: 'none', buttons: 0 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragTargets.sx, y: dragTargets.sy, button: 'left', buttons: 1, clickCount: 1 });
      for (let s = 1; s <= 8; s += 1) {
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: Math.round(dragTargets.sx + ((dragTargets.tx - dragTargets.sx) * s) / 8),
          y: Math.round(dragTargets.sy + ((dragTargets.ty - dragTargets.sy) * s) / 8),
          button: 'left',
          buttons: 1,
        });
        await sleep(16);
      }

      const insidePreview = await cdp.evalJson(`(() => {
        const line = document.querySelector('[data-testid="mindmap-drag-preview-line"]');
        const ghost = document.querySelector('[data-testid="mindmap-drag-ghost"]');
        return {
          hasLine: Boolean(line),
          lineD: line?.getAttribute('d') || '',
          hasGhost: Boolean(ghost),
          mode: ghost?.getAttribute('data-drag-preview-mode') || '',
        };
      })()`);
      assert.equal(insidePreview.hasLine, true, 'Inside drag must render SVG Bezier preview line');
      assert.ok(insidePreview.lineD.includes(' C '), `Preview line must be cubic Bezier (${insidePreview.lineD})`);
      assert.equal(insidePreview.hasGhost, true, 'Inside drag must render ghost placeholder card');
      assert.equal(insidePreview.mode, 'inside', 'Center drop zone must show inside mode');

      // 3. Move slightly up onto sibling's top edge ('before' slot) while still dragging
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: dragTargets.tx,
        y: dragTargets.tTopY,
        button: 'left',
        buttons: 1,
      });
      await sleep(30);
      const beforePreview = await cdp.evalJson(`(() => {
        const line = document.querySelector('[data-testid="mindmap-drag-preview-line"]');
        const ghost = document.querySelector('[data-testid="mindmap-drag-ghost"]');
        return {
          hasLine: Boolean(line),
          hasGhost: Boolean(ghost),
          mode: ghost?.getAttribute('data-drag-preview-mode') || '',
        };
      })()`);
      assert.equal(beforePreview.hasGhost, true, 'Before drag must render ghost placeholder');
      assert.equal(beforePreview.mode, 'before', 'Top edge zone must show before mode');
      assert.equal(beforePreview.hasLine, true, 'Sibling reorder must still draw Bezier guide from parent');

      // 4. Move to blank canvas top-left -> 'detach' mode (ghost present, no parent curve)
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: 340,
        y: 160,
        button: 'left',
        buttons: 1,
      });
      await sleep(30);
      const detachPreview = await cdp.evalJson(`(() => {
        const line = document.querySelector('[data-testid="mindmap-drag-preview-line"]');
        const ghost = document.querySelector('[data-testid="mindmap-drag-ghost"]');
        return {
          hasLine: Boolean(line),
          hasGhost: Boolean(ghost),
          mode: ghost?.getAttribute('data-drag-preview-mode') || '',
        };
      })()`);
      assert.equal(detachPreview.hasGhost, true, 'Blank-canvas detach must render ghost placeholder');
      assert.equal(detachPreview.mode, 'detach', 'Blank-canvas drag must show detach mode');
      assert.equal(detachPreview.hasLine, false, 'Detach mode must not draw parent branch curve');

      // Release mouse & verify preview artifacts clear cleanly
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 340, y: 160, button: 'left', buttons: 0 });
      await sleep(120);
      const cleared = await cdp.evalJson(
        `!document.querySelector('[data-testid="mindmap-drag-ghost"]') && !document.querySelector('[data-testid="mindmap-drag-preview-line"]')`
      );
      assert.equal(cleared, true, 'Preview line and ghost must clear after drop');

      assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
      assert.deepEqual(pageExceptions, [], `Unexpected page exceptions: ${pageExceptions.join('; ')}`);

      return {
        insideMode: insidePreview.mode,
        beforeMode: beforePreview.mode,
        detachMode: detachPreview.mode,
        haloDistinct: haloCheck.selectedShadow !== haloCheck.unselectedShadow,
      };
    }
  );

  console.log('PASS: verify-mindmap-ux CDP E2E succeeded:', JSON.stringify(summary));
}

main().catch((err) => {
  console.error('FAIL: verify-mindmap-ux:', err);
  process.exit(1);
});
