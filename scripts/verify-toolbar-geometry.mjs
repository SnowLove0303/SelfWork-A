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
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const CONTRACT_PATH = path.join(__dirname, 'toolbar-layout-contract.json');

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
  await cdp.waitLayoutSettle(extraMs);
}

async function setViewport(cdp, width, height) {
  await cdp.setViewport(width, height);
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
  const contract = JSON.parse(fs.readFileSync(CONTRACT_PATH, 'utf8'));

  await withHeadlessCdpSession(
    { distDir: DIST_DIR, profilePrefix: 'toolbar-geom-', minNavButtons: contract.moduleProbes.length },
    async (cdp) => {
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
    }
  );
}

main().catch((err) => {
  console.error(`FATAL: ${err?.message || err}`);
  process.exit(1);
});
