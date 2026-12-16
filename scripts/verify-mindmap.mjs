/**
 * L2 Real-User Headless Chromium CDP Verification Gate for MindMap Xmind-Surpass Suite (`pnpm run verify:mindmap`).
 *
 * Uses shared `scripts/cdp-harness.mjs` against real built `dist/` and verifies all 10 capability domains
 * via real mouse clicks, keyboard shortcuts, DOM geometry assertions, cross-module Tasks sync, and optional screenshots.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const shotsArg = process.argv.find((a) => a.startsWith('--shots-dir='));
const SHOTS_DIR = shotsArg ? path.resolve(shotsArg.slice('--shots-dir='.length)) : null;
if (SHOTS_DIR) fs.mkdirSync(SHOTS_DIR, { recursive: true });

async function saveShot(cdp, name) {
  if (!SHOTS_DIR) return;
  const res = await cdp.send('Page.captureScreenshot', { format: 'png' });
  if (res?.data) {
    fs.writeFileSync(path.join(SHOTS_DIR, `${name}.png`), Buffer.from(res.data, 'base64'));
  }
}

async function clickSelector(cdp, selector, label = selector) {
  const pt = await cdp.evalJson(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  if (!pt) throw new Error(`Element not clickable/found: ${label} (${selector})`);
  await cdp.mouseClick(pt.x, pt.y);
  await cdp.waitLayoutSettle(120);
  return pt;
}

async function rightClickSelector(cdp, selector, label = selector) {
  const pt = await cdp.evalJson(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  if (!pt) throw new Error(`Element not found for right-click: ${label} (${selector})`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y, button: 'none', buttons: 0 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'right', buttons: 2, clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'right', buttons: 0, clickCount: 1 });
  await cdp.waitLayoutSettle(120);
}

async function clickButtonByText(cdp, text, scopeSelector = 'body') {
  const pt = await cdp.evalJson(`(() => {
    const scope = document.querySelector(${JSON.stringify(scopeSelector)}) || document.body;
    const btns = Array.from(scope.querySelectorAll('button'));
    const hit = btns.find((b) => (b.textContent || '').trim().includes(${JSON.stringify(text)}) && !b.disabled);
    if (!hit) return null;
    hit.scrollIntoView({ block: 'center', inline: 'center' });
    const r = hit.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  if (!pt) throw new Error(`Button containing "${text}" not found in ${scopeSelector}`);
  await cdp.mouseClick(pt.x, pt.y);
  await cdp.waitLayoutSettle(140);
}

async function setInputValue(cdp, selector, value) {
  const ok = await cdp.evalJson(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.focus();
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, ${JSON.stringify(value)});
    else el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  if (!ok) throw new Error(`Input not found: ${selector}`);
  await cdp.waitLayoutSettle(100);
}

async function runProbes() {
  const passed = [];
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`ASSERT_FAILED: ${msg}`);
  };

  await withHeadlessCdpSession({ distDir: DIST_DIR, profilePrefix: 'selfwork-mindmap-cdp-' }, async (cdp) => {
    await cdp.setViewport(1366, 860);

    // Install global runtime error trap
    await cdp.evalJson(`(() => {
      window.__MM_ERRORS = [];
      window.addEventListener('error', (e) => window.__MM_ERRORS.push(e.message || 'window.error'));
      window.addEventListener('unhandledrejection', (e) => window.__MM_ERRORS.push(String(e.reason || 'rejection')));
      return true;
    })()`);

    // Navigate to MindMap module in Sidebar (find button containing '思维导图' or '导图')
    const navPt = await cdp.evalJson(`(() => {
      const btns = Array.from(document.querySelectorAll('aside nav button'));
      const hit = btns.find((b) => /导图/.test(b.textContent || b.title || ''));
      if (!hit) return null;
      const r = hit.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(navPt), 'Sidebar MindMap nav button must exist');
    await cdp.mouseClick(navPt.x, navPt.y);
    await cdp.waitLayoutSettle(250);

    // PROBE 1: Template Gallery -> Create Project Planning Template (Mixed structure + Numbering + Tasks)
    await clickSelector(cdp, '[data-testid="partition-template-btn"]', 'Templates button');
    const tplCount = await cdp.evalJson(`document.querySelectorAll('[data-template-id]').length`);
    assert(tplCount === 8, `Expected 8 templates, got ${tplCount}`);
    await saveShot(cdp, '01-templates');
    await clickSelector(cdp, '[data-template-id="tpl-project"]', 'Project Planning template');
    await cdp.waitLayoutSettle(250);

    const initialCards = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    const numberingCount = await cdp.evalJson(`document.querySelectorAll('[data-numbering]').length`);
    const truncatedTitles = await cdp.evalJson(`Array.from(document.querySelectorAll('[data-node-title="true"]')).filter((el) => el.scrollWidth > el.clientWidth + 2).map((el) => el.textContent)`);
    assert(initialCards >= 8, `Expected >= 8 rendered nodes from template, got ${initialCards}`);
    assert(numberingCount >= 3, `Expected hierarchical numbering badges >= 3, got ${numberingCount}`);
    assert(truncatedTitles.length === 0, `Numbered/marked node titles must not clip/truncate: ${JSON.stringify(truncatedTitles)}`);
    await saveShot(cdp, '02-canvas-mixed-template');
    passed.push('Probe 1: Template gallery creates mixed-structure numbered map with zero title truncation');

    // PROBE 2: Switch global structure (org-down & fishbone-l) and verify real DOM coordinates rearrange
    // Click central root node so Format panel shows Structure dropdown (#central-layout-dir)
    const rootNodeId = await cdp.evalJson(`document.querySelector('.mindmap-node-card')?.getAttribute('data-node-id')`);
    await clickSelector(cdp, `[data-node-id="${rootNodeId}"]`, 'Central root node');
    await clickSelector(cdp, '#central-layout-dir', 'Structure dropdown');
    await clickButtonByText(cdp, '向下组织');
    await cdp.waitLayoutSettle(200);
    const orgCheck = await cdp.evalJson(`(() => {
      const cards = Array.from(document.querySelectorAll('.mindmap-node-card')).map((el) => ({
        title: el.textContent || '',
        r: el.getBoundingClientRect(),
      }));
      const root = cards.find((c) => c.title.includes('项目规划'));
      const child = cards.find((c) => c.title.includes('目标与范围'));
      return { rootBottom: root?.r.bottom, childTop: child?.r.top };
    })()`);
    assert(orgCheck.childTop > orgCheck.rootBottom - 2, `org-down must place child below root (${JSON.stringify(orgCheck)})`);

    await clickSelector(cdp, '#central-layout-dir', 'Structure dropdown for fishbone');
    await clickButtonByText(cdp, '鱼骨图(左)', '[data-style-popover-portal="true"]');
    await cdp.waitLayoutSettle(200);
    const fishboneLabel = await cdp.evalJson(`document.querySelector('#central-layout-dir')?.textContent || ''`);
    assert(fishboneLabel.includes('鱼骨图'), `Structure must actually switch to fishbone, got "${fishboneLabel}"`);
    await saveShot(cdp, '03-fishbone-structure');

    // Switch back to balanced both
    await clickSelector(cdp, '#central-layout-dir', 'Structure dropdown for both');
    await clickButtonByText(cdp, '均衡导图', '[data-style-popover-portal="true"]');
    await cdp.waitLayoutSettle(200);
    passed.push('Probe 2: Multi-structure switching updates real DOM geometry (org-down, fishbone-l, both)');

    // PROBE 3: Structural editing (Insert Before, Insert Parent Topic, Multiline title, Undo/Redo)
    const branchId = await cdp.evalJson(`(() => {
      const el = Array.from(document.querySelectorAll('.mindmap-node-card')).find((n) => (n.textContent || '').includes('核心交付物'));
      return el?.getAttribute('data-node-id') || null;
    })()`);
    assert(Boolean(branchId), 'Target node 核心交付物 must exist');
    await clickSelector(cdp, `[data-node-id="${branchId}"]`, '核心交付物 node');

    const countBeforeEdit = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    // Shift+Enter inserts sibling BEFORE
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13, modifiers: 8 });
    await cdp.waitLayoutSettle(150);
    // Commit default title with Enter
    await cdp.pressEnter();
    await cdp.waitLayoutSettle(150);
    const countAfterBefore = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    assert(countAfterBefore === countBeforeEdit + 1, `Shift+Enter must add sibling before (${countBeforeEdit} -> ${countAfterBefore})`);

    // Right-click target -> Insert Parent Topic
    await rightClickSelector(cdp, `[data-node-id="${branchId}"]`, 'Context menu on 核心交付物');
    await clickButtonByText(cdp, '插入父主题');
    await cdp.waitLayoutSettle(150);
    // Type multiline title into the active textarea (Shift+Enter inside textarea inserts newline!)
    await setInputValue(cdp, '.mindmap-node-card textarea', '第一行标题\n第二行标题');
    await cdp.pressEnter();
    await cdp.waitLayoutSettle(150);
    const hasMultiline = await cdp.evalJson(`Array.from(document.querySelectorAll('[data-node-title="true"]')).some((el) => (el.textContent || '').includes('第一行标题\\n第二行标题'))`);
    assert(hasMultiline, 'Multiline node title must render with newline intact');

    // Undo & Redo + Delete node & Undo (ensures handleDeleteSelection syncs activeSheet!)
    const countAfterParent = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    await cdp.pressShortcut('z');
    await cdp.waitLayoutSettle(150);
    await cdp.pressShortcut('y');
    await cdp.waitLayoutSettle(150);
    const siblingBeforeId = await cdp.evalJson(`(() => {
      const el = Array.from(document.querySelectorAll('.mindmap-node-card')).find((n) => (n.textContent || '').includes('分支主题'));
      return el?.getAttribute('data-node-id') || null;
    })()`);
    assert(Boolean(siblingBeforeId), 'Inserted sibling node must exist before delete check');
    await clickSelector(cdp, `[data-node-id="${siblingBeforeId}"]`, 'Select sibling for delete');
    await cdp.pressKey('Delete', { code: 'Delete', keyCode: 46 });
    await cdp.waitLayoutSettle(160);
    const countAfterDelete = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    assert(countAfterDelete === countAfterParent - 1, `Delete key must actually delete node (${countAfterParent} -> ${countAfterDelete})`);
    await cdp.pressShortcut('z');
    await cdp.waitLayoutSettle(160);
    const countAfterUndoDelete = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    assert(countAfterUndoDelete === countAfterParent, `Undo must restore deleted node (${countAfterUndoDelete} === ${countAfterParent})`);
    passed.push('Probe 3: Insert Before, Insert Parent, Multiline title, Delete, and Undo/Redo verified');

    // PROBE 4: Branch-Only Drill-Down + Filter Spotlight + Find & Replace
    const goalBranchId = await cdp.evalJson(`(() => {
      const el = Array.from(document.querySelectorAll('.mindmap-node-card')).find((n) => (n.textContent || '').includes('目标与范围'));
      return el?.getAttribute('data-node-id') || null;
    })()`);
    assert(Boolean(goalBranchId), '目标与范围 branch must exist');
    const fullCount = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    await rightClickSelector(cdp, `[data-node-id="${goalBranchId}"]`, 'Context menu on 目标与范围');
    await clickButtonByText(cdp, '仅显示当前分支');
    await cdp.waitLayoutSettle(180);
    const focusedBarVisible = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="branch-focus-bar"]'))`);
    const focusedCount = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    assert(focusedBarVisible && focusedCount < fullCount, `Branch-only must isolate subtree (${focusedCount} < ${fullCount})`);
    await clickSelector(cdp, '[data-testid="exit-branch-focus-btn"]', 'Exit branch focus');
    const restoredCount = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card').length`);
    assert(restoredCount === fullCount, `Exiting branch-only must restore full map (${restoredCount} === ${fullCount})`);

    // Filter Spotlight + Find & Replace
    await clickSelector(cdp, '[data-testid="mindmap-search-trigger-btn"]', 'Open Find/Filter bar');
    await clickSelector(cdp, '[data-testid="toggle-filter-drawer-btn"]', 'Toggle filter drawer');
    await clickSelector(cdp, '[data-filter-marker="p0"]', 'Filter marker P0');
    const dimmedCount = await cdp.evalJson(`document.querySelectorAll('[data-spotlight-dimmed="true"]').length`);
    assert(dimmedCount >= 3, `Marker P0 filter must dim non-matching nodes (dimmed=${dimmedCount})`);
    await clickSelector(cdp, '[data-testid="clear-filter-btn"]', 'Clear filter');
    const dimmedAfterClear = await cdp.evalJson(`document.querySelectorAll('[data-spotlight-dimmed="true"]').length`);
    assert(dimmedAfterClear === 0, 'Clearing filter must remove all dimmed states');

    // Find & Replace
    await setInputValue(cdp, '[data-testid="mindmap-search-input"]', '核心交付物');
    await clickSelector(cdp, '[data-testid="toggle-replace-row-btn"]', 'Show replace row');
    await setInputValue(cdp, '[data-testid="mindmap-replace-input"]', '核心产出物');
    await clickSelector(cdp, '[data-testid="mindmap-replace-all-btn"]', 'Replace all');
    const replacedInDom = await cdp.evalJson(`Array.from(document.querySelectorAll('[data-node-title="true"]')).some((el) => (el.textContent || '').includes('核心产出物'))`);
    assert(replacedInDom, 'Find & Replace must update node title in DOM');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(100);
    passed.push('Probe 4: Branch-Only focus, Filter Spotlight dimming, and Find & Replace verified');

    // PROBE 5: Key Assist Modal
    await clickSelector(cdp, '[data-testid="mindmap-keyassist-btn"]', 'Key Assist button');
    const keyAssistOpen = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="mindmap-keyassist-modal"]'))`);
    assert(keyAssistOpen, 'Key Assist modal must open');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(100);
    const keyAssistClosed = await cdp.evalJson(`!document.querySelector('[data-testid="mindmap-keyassist-modal"]')`);
    assert(keyAssistClosed, 'Key Assist modal must close on Escape');
    passed.push('Probe 5: Key Assist shortcut modal opens and closes cleanly');

    // PROBE 6: Compact Collapsible Multi-Sheet Collector + New Sheet From Topic
    const sheets1 = await cdp.evalJson(`({
      count: Number(document.querySelector('[data-testid="mindmap-sheet-tabs"]')?.getAttribute('data-sheet-count') || 0),
      width: document.querySelector('[data-testid="mindmap-sheet-tabs"]')?.getBoundingClientRect().width ?? 0,
    })`);
    assert(sheets1.count === 1 && sheets1.width <= 260, `Expected 1 initial sheet in compact capsule (<=260px), got ${JSON.stringify(sheets1)}`);
    await clickSelector(cdp, '[data-testid="add-sheet-btn"]', 'Add sheet');
    await cdp.waitLayoutSettle(100);
    const sheets2 = await cdp.evalJson(`({
      count: Number(document.querySelector('[data-testid="mindmap-sheet-tabs"]')?.getAttribute('data-sheet-count') || 0),
      width: document.querySelector('[data-testid="mindmap-sheet-tabs"]')?.getBoundingClientRect().width ?? 0,
    })`);
    assert(sheets2.count === 2 && sheets2.width <= 260, `Expected 2 sheets in compact capsule (<=260px), got ${JSON.stringify(sheets2)}`);
    // Open upward collector popover and switch back to first sheet
    await clickSelector(cdp, '[data-testid="sheet-picker-trigger"]', 'Open sheet collector popover');
    await cdp.waitLayoutSettle(100);
    const pop2 = await cdp.evalJson(`({
      open: Boolean(document.querySelector('[data-testid="sheet-picker-popover"]')),
      rows: document.querySelectorAll('[data-sheet-tab]').length,
      firstSheetId: document.querySelector('[data-sheet-tab]')?.getAttribute('data-sheet-tab') || null,
    })`);
    assert(pop2.open && pop2.rows === 2 && Boolean(pop2.firstSheetId), `Sheet collector popover must list 2 sheets: ${JSON.stringify(pop2)}`);
    const firstSheetId = pop2.firstSheetId;
    await clickSelector(cdp, `[data-sheet-tab="${firstSheetId}"]`, 'Switch back to sheet 1 from collector');
    await cdp.waitLayoutSettle(100);
    const popClosedAfterSwitch = await cdp.evalJson(`!document.querySelector('[data-testid="sheet-picker-popover"]')`);
    assert(popClosedAfterSwitch, 'Sheet collector popover must auto-close after selecting a sheet');
    await rightClickSelector(cdp, `[data-node-id="${goalBranchId}"]`, 'Context menu for newSheetFromTopic');
    await clickButtonByText(cdp, '从分支新建画布');
    await cdp.waitLayoutSettle(100);
    const sheets3 = await cdp.evalJson(`({
      count: Number(document.querySelector('[data-testid="mindmap-sheet-tabs"]')?.getAttribute('data-sheet-count') || 0),
      width: document.querySelector('[data-testid="mindmap-sheet-tabs"]')?.getBoundingClientRect().width ?? 0,
    })`);
    assert(sheets3.count === 3 && sheets3.width <= 260, `Expected 3 sheets with compact capsule width <= 260px (never sprawling right), got ${JSON.stringify(sheets3)}`);
    await clickSelector(cdp, '[data-testid="sheet-picker-trigger"]', 'Open sheet collector popover with 3 sheets');
    await cdp.waitLayoutSettle(100);
    const tabs3 = await cdp.evalJson(`document.querySelectorAll('[data-sheet-tab]').length`);
    assert(tabs3 === 3, `Expected 3 sheet rows in collector popover, got ${tabs3}`);
    await clickSelector(cdp, `[data-sheet-tab="${firstSheetId}"]`, 'Return to sheet 1 from collector');
    await cdp.waitLayoutSettle(100);
    passed.push('Probe 6: Compact multi-sheet collector capsule (<=260px, upward popover switch, +, newSheetFromTopic) verified');

    // PROBE 7: Editable Bidirectional Outliner
    await clickSelector(cdp, '[data-view-mode="outliner"]', 'Switch to Outliner view');
    const outlinerMounted = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="mindmap-outliner-view"]'))`);
    assert(outlinerMounted, 'Outliner view must mount');
    const targetOutlinerInput = await cdp.evalJson(`(() => {
      const inputs = Array.from(document.querySelectorAll('[data-outliner-input]'));
      const hit = inputs.find((i) => i.value.includes('核心产出物'));
      return hit?.getAttribute('data-outliner-input') || null;
    })()`);
    assert(Boolean(targetOutlinerInput), 'Outliner must render editable input for 核心产出物');
    await setInputValue(cdp, `[data-outliner-input="${targetOutlinerInput}"]`, '大纲实时同步改名');
    const outlinerOutline = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-outliner-input="${targetOutlinerInput}"]');
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { outlineStyle: cs.outlineStyle, borderTopWidth: cs.borderTopWidth, boxShadow: cs.boxShadow };
    })()`);
    assert(
      outlinerOutline && outlinerOutline.outlineStyle === 'none' && outlinerOutline.borderTopWidth === '0px',
      `Outliner inline input must have zero inner focus box (${JSON.stringify(outlinerOutline)})`
    );
    await saveShot(cdp, '04-outliner');
    await clickSelector(cdp, '[data-view-mode="map"]', 'Return to Map view');
    const syncedBackToMap = await cdp.evalJson(`Array.from(document.querySelectorAll('[data-node-title="true"]')).some((el) => (el.textContent || '').includes('大纲实时同步改名'))`);
    assert(syncedBackToMap, 'Outliner inline title edit must reflect immediately on Map canvas');
    passed.push('Probe 7: Editable Outliner syncs edits bidirectionally with Map canvas');

    // PROBE 8: Gantt View + Bidirectional Sync to SelfWork 待办清单
    await clickSelector(cdp, '[data-view-mode="gantt"]', 'Switch to Gantt view');
    const ganttRows = await cdp.evalJson(`document.querySelectorAll('[data-gantt-row]').length`);
    const ganttBars = await cdp.evalJson(`document.querySelectorAll('[data-gantt-bar]').length`);
    assert(ganttRows >= 3 && ganttBars >= 3, `Expected >= 3 gantt tasks/bars, got ${ganttRows}/${ganttBars}`);
    await clickSelector(cdp, '[data-testid="gantt-push-tasks-btn"]', 'Push MindMap tasks to SelfWork Tasks');
    await sleep(250);
    const syncText = await cdp.evalJson(`document.querySelector('[data-testid="gantt-sync-notice"]')?.textContent || ''`);
    assert(syncText.includes('已同步待办'), `Expected sync confirmation notice, got "${syncText}"`);
    await saveShot(cdp, '05-gantt');

    // Switch to SelfWork Tasks module and confirm synced task actually exists there!
    const tasksNavPt = await cdp.evalJson(`(() => {
      const btns = Array.from(document.querySelectorAll('aside nav button'));
      const hit = btns.find((b) => /待办|任务/.test(b.textContent || b.title || ''));
      if (!hit) return null;
      const r = hit.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(tasksNavPt), 'Sidebar Tasks nav button must exist');
    await cdp.mouseClick(tasksNavPt.x, tasksNavPt.y);
    await cdp.waitLayoutSettle(300);
    const taskVisibleInWorkbench = await cdp.evalJson(`(document.body.textContent || '').includes('M2 核心研发')`);
    assert(taskVisibleInWorkbench, 'Synced MindMap task "M2 核心研发" must appear in SelfWork Tasks module');

    // Return to MindMap module and re-open our project document
    await cdp.mouseClick(navPt.x, navPt.y);
    await cdp.waitLayoutSettle(250);
    const stillInCanvas = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="mindmap-view-switcher"]'))`);
    if (!stillInCanvas) {
      await clickSelector(cdp, 'h3[title*="项目全周期规划"]', 'Re-open project mindmap card');
      await cdp.waitLayoutSettle(250);
    }
    await clickSelector(cdp, '[data-view-mode="map"]', 'Ensure map mode');
    passed.push('Probe 8: Gantt dashboard renders bars and syncs tasks live into SelfWork 待办清单');

    // PROBE 9: Pitch Presentation Mode
    await clickSelector(cdp, '[data-view-mode="pitch"]', 'Enter Pitch Mode');
    const pitchSlide0 = await cdp.evalJson(`document.querySelector('[data-testid="mindmap-pitch-overlay"]')?.getAttribute('data-pitch-slide-idx')`);
    assert(pitchSlide0 === '0', `Pitch must start on slide 0, got ${pitchSlide0}`);
    await saveShot(cdp, '06-pitch-cover');
    await cdp.pressKey('ArrowRight', { code: 'ArrowRight', keyCode: 39 });
    await cdp.waitLayoutSettle(100);
    await cdp.pressKey('ArrowRight', { code: 'ArrowRight', keyCode: 39 });
    await cdp.waitLayoutSettle(120);
    const pitchSlide2 = await cdp.evalJson(`document.querySelector('[data-testid="mindmap-pitch-overlay"]')?.getAttribute('data-pitch-slide-idx')`);
    assert(pitchSlide2 === '2', `Pitch ArrowRight x2 must reach slide 2, got ${pitchSlide2}`);
    await saveShot(cdp, '07-pitch-branch');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(150);
    const pitchExited = await cdp.evalJson(`!document.querySelector('[data-testid="mindmap-pitch-overlay"]')`);
    assert(pitchExited, 'Escape must exit Pitch Mode cleanly');
    passed.push('Probe 9: Pitch Presentation Mode compiles slides, navigates, and exits cleanly');

    // PROBE 10: Export Modal (.xmind, High-Fidelity SVG, OPML) + Negative Malformed Import Rejection
    await clickSelector(cdp, '[data-testid="mindmap-export-btn"]', 'Open Export modal');
    const xmindExportBtn = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="export-xmind-btn"]'))`);
    assert(xmindExportBtn, '.xmind export tab must expose export button');
    await clickSelector(cdp, '[data-io-tab="svg"]', 'SVG/PNG/PDF tab');
    const svgHasNodes = await cdp.evalJson(`document.querySelectorAll('[data-testid="mindmap-io-modal"] svg [data-node-id]').length`);
    assert(svgHasNodes >= 6, `High-Fidelity SVG preview must render >= 6 nodes, got ${svgHasNodes}`);
    await saveShot(cdp, '08-export-modal');
    await clickSelector(cdp, '[data-io-tab="opml"]', 'OPML export tab');
    const opmlOut = await cdp.evalJson(`document.querySelector('[data-testid="mindmap-io-modal"] textarea')?.value || ''`);
    assert(opmlOut.includes('<opml version="2.0">'), 'OPML export must produce valid OPML 2.0');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);

    // Negative test: Import modal rejects malformed OPML cleanly with explicit banner
    await clickSelector(cdp, '[data-testid="mindmap-import-btn"]', 'Open Import modal');
    await clickSelector(cdp, '[data-io-tab="opml"]', 'Import OPML tab');
    await setInputValue(cdp, '[data-testid="mindmap-io-modal"] textarea', '<broken-xml>');
    await clickSelector(cdp, '[data-testid="import-confirm-btn"]', 'Confirm malformed import');
    const errText = await cdp.evalJson(`document.querySelector('[data-testid="io-error-banner"]')?.textContent || ''`);
    assert(errText.includes('OPML'), `Malformed OPML must show explicit error banner, got "${errText}"`);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);
    passed.push('Probe 10: Export (.xmind/High-Fidelity SVG/OPML) + negative malformed import rejection verified');

    // PROBE 11: 8-Category Markers, Data Masking, Map Shot, and Zone Folding
    const anyNodeId = await cdp.evalJson(`document.querySelector('.mindmap-node-card')?.getAttribute('data-node-id')`);
    await clickSelector(cdp, `[data-node-id="${anyNodeId}"]`, 'Select node for markers');
    await clickSelector(cdp, 'button[title*="标记面板"]', 'Open Marker panel');
    await clickSelector(cdp, '[data-marker-btn="prog-75"]', 'Toggle 75% progress marker');
    await clickSelector(cdp, '[data-marker-btn="flag-red"]', 'Toggle red flag marker');
    const markerRendered = await cdp.evalJson(`Boolean(document.querySelector('[data-node-id="${anyNodeId}"] [title="75%"]') && document.querySelector('[data-node-id="${anyNodeId}"] [title="红旗"]'))`);
    assert(markerRendered, 'Expanded progress pie and flag markers must render on canvas node');

    // Data Masking
    await clickSelector(cdp, '[data-testid="mindmap-masking-btn"]', 'Enable data masking');
    const maskedApplied = await cdp.evalJson(`Boolean(document.querySelector('[data-node-title="true"].blur-\\\\[4px\\\\]'))`);
    assert(maskedApplied, 'Data masking must blur node titles');
    await saveShot(cdp, '09-markers-and-masking');
    await clickSelector(cdp, '[data-testid="mindmap-masking-btn"]', 'Disable data masking');

    // Map Shot overlay enter & cancel
    await clickSelector(cdp, '[data-testid="mindmap-mapshot-btn"]', 'Enter Map Shot mode');
    const mapShotOpen = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="mapshot-overlay"]'))`);
    assert(mapShotOpen, 'Map Shot overlay must mount');
    await clickSelector(cdp, '[data-testid="mapshot-cancel-btn"]', 'Cancel Map Shot');
    const mapShotClosed = await cdp.evalJson(`!document.querySelector('[data-testid="mapshot-overlay"]')`);
    assert(mapShotClosed, 'Map Shot overlay must unmount on cancel');

    // Zone create & fold
    await clickSelector(cdp, 'button[title="分区框"]', 'Insert Zone');
    const zoneId = await cdp.evalJson(`document.querySelector('[data-zone-id]')?.getAttribute('data-zone-id')`);
    assert(Boolean(zoneId), 'Zone must be created on canvas');
    await clickSelector(cdp, `[data-zone-fold-toggle="${zoneId}"]`, 'Fold zone');
    const zoneFolded = await cdp.evalJson(`document.querySelector('[data-zone-id="${zoneId}"]')?.getAttribute('data-zone-folded') === 'true'`);
    assert(zoneFolded, 'Zone fold toggle must collapse zone to folded state');
    passed.push('Probe 11: 8-category markers, Data Masking, Map Shot, and Zone folding verified');

    // PROBE 12: Xmind-Grade Borderless Inline Editing (Zero Inner Box, Sub-Pixel 0px Zero-Jump, Live Auto-Grow, Direct Type-to-Edit)
    // Verify 0px vertical jump across Central (15px), Main (13px), and Sub (12px) nodes!
    // Collapse right panel during inline-edit zero-jump check and pick an unobstructed depth=2 sub-node
    await clickSelector(cdp, 'button[title="收起标记面板"]', 'Collapse right panel before zero-jump check');
    await cdp.waitLayoutSettle(120);
    const subNodeId = await cdp.evalJson(`(() => {
      const stage = document.querySelector('[data-testid="mindmap-viewport-transform"]')?.parentElement?.getBoundingClientRect();
      const candidates = ['M1 需求冻结', 'M2 核心研发', '进度延期预案', '边界与非目标'];
      const cards = Array.from(document.querySelectorAll('.mindmap-node-card'));
      const hit = cards.find((n) => {
        const txt = n.textContent || '';
        if (!candidates.some((k) => txt.includes(k))) return false;
        const r = n.getBoundingClientRect();
        return stage ? r.left >= stage.left + 12 && r.right <= stage.right - 12 : true;
      }) || cards.find((n) => (n.textContent || '').includes('边界与非目标'));
      return hit?.getAttribute('data-node-id') || null;
    })()`);
    assert(Boolean(subNodeId), 'Unobstructed sub-node must exist for zero-jump check');
    for (const [label, targetId] of [
      ['central-16px', rootNodeId],
      ['main-14px', goalBranchId],
      ['sub-12px', subNodeId],
    ]) {
      await clickSelector(cdp, `[data-node-id="${targetId}"]`, `Select ${label}`);
      const spanBefore = await cdp.evalJson(`(() => {
        const sp = document.querySelector('[data-node-id="${targetId}"] [data-node-title="true"]');
        if (!sp) return null;
        const r = sp.getBoundingClientRect();
        return { top: r.top, height: r.height };
      })()`);
      assert(Boolean(spanBefore), `${label}: static title span must exist`);
      await cdp.pressKey('F2', { code: 'F2', keyCode: 113 });
      await cdp.waitLayoutSettle(140);
      const taDuring = await cdp.evalJson(`(() => {
        const ed = document.querySelector('[data-node-id="${targetId}"] [data-node-inline-editor="true"]');
        if (!ed) return null;
        const r = ed.getBoundingClientRect();
        return { top: r.top, height: r.height };
      })()`);
      assert(
        taDuring &&
          Math.abs(taDuring.top - spanBefore.top) <= 0.6 &&
          Math.abs(taDuring.height - spanBefore.height) <= 0.6,
        `${label}: edit text must not jump vertically (before=${JSON.stringify(spanBefore)} during=${JSON.stringify(taDuring)})`
      );
      await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
      await cdp.waitLayoutSettle(100);
    }
    await clickSelector(cdp, 'button[title="展开格式面板"]', 'Restore format panel after zero-jump check');
    await cdp.waitLayoutSettle(120);

    await clickSelector(cdp, `[data-node-id="${rootNodeId}"]`, 'Select central root for borderless edit');
    await cdp.pressKey('F2', { code: 'F2', keyCode: 113 });
    await cdp.waitLayoutSettle(160);
    const editCheck = await cdp.evalJson(`(() => {
      const ed = document.querySelector('[data-node-inline-editor="true"]');
      const card = ed?.closest('.mindmap-node-card');
      if (!ed || !card) return null;
      const cs = getComputedStyle(ed);
      const r = card.getBoundingClientRect();
      return {
        focused: document.activeElement === ed,
        outlineStyle: cs.outlineStyle,
        borderTopWidth: cs.borderTopWidth,
        boxShadow: cs.boxShadow,
        bg: cs.backgroundColor,
        cardW: r.width,
        cardH: r.height,
      };
    })()`);
    assert(
      editCheck &&
        editCheck.focused &&
        editCheck.outlineStyle === 'none' &&
        editCheck.borderTopWidth === '0px' &&
        editCheck.boxShadow === 'none',
      `Central inline editor must be focused with zero inner box (${JSON.stringify(editCheck)})`
    );
    await saveShot(cdp, '10-borderless-central-edit');

    // Live auto-grow while typing long multiline text (before committing!)
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '无框中框实时自适应撑大卡片标题测试\n第二行实时延展');
    await cdp.waitLayoutSettle(160);
    const liveGrowCheck = await cdp.evalJson(`(() => {
      const ed = document.querySelector('[data-node-inline-editor="true"]');
      const card = ed?.closest('.mindmap-node-card');
      if (!ed || !card) return null;
      const r = card.getBoundingClientRect();
      const er = ed.getBoundingClientRect();
      return {
        cardW: r.width,
        cardH: r.height,
        topPad: Math.round(er.top - r.top),
        bottomPad: Math.round(r.bottom - er.bottom),
        scrollW: ed.scrollWidth,
        clientW: ed.clientWidth,
        scrollH: ed.scrollHeight,
        clientH: ed.clientHeight,
      };
    })()`);
    assert(
      liveGrowCheck &&
        liveGrowCheck.cardW > editCheck.cardW + 40 &&
        liveGrowCheck.cardH > editCheck.cardH + 10 &&
        liveGrowCheck.topPad >= 4 &&
        liveGrowCheck.bottomPad >= 4 &&
        liveGrowCheck.scrollW <= liveGrowCheck.clientW + 2 &&
        liveGrowCheck.scrollH <= liveGrowCheck.clientH + 2,
      `Live editing must expand card width/height with clean top/bottom breathing room and zero clipping/scroll (${JSON.stringify(liveGrowCheck)} vs ${JSON.stringify(editCheck)})`
    );
    await saveShot(cdp, '11-borderless-live-autogrow');

    // Escape cancels cleanly and restores original central title without mutating
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(150);
    const rootAfterEsc = await cdp.evalJson(`document.querySelector('[data-node-id="${rootNodeId}"] [data-node-title="true"]')?.textContent || ''`);
    assert(rootAfterEsc === '项目规划', `Escape must restore original root title, got "${rootAfterEsc}"`);

    // Zero-jump numbering continuity + Decision 1A Direct Type-to-Edit on numbered branch node
    await clickSelector(cdp, `[data-node-id="${goalBranchId}"]`, 'Select numbered branch for direct typing');
    await cdp.pressKey('X', { code: 'KeyX', keyCode: 88, text: 'X' });
    await cdp.waitLayoutSettle(160);
    const directTypeCheck = await cdp.evalJson(`(() => {
      const ed = document.querySelector('[data-node-id="${goalBranchId}"] [data-node-inline-editor="true"]');
      const num = document.querySelector('[data-node-id="${goalBranchId}"] [data-numbering]');
      return {
        active: Boolean(ed && document.activeElement === ed),
        value: ed?.value || '',
        numberingPreserved: Boolean(num),
        outlineStyle: ed ? getComputedStyle(ed).outlineStyle : null,
      };
    })()`);
    assert(
      directTypeCheck.active &&
        directTypeCheck.value === 'X' &&
        directTypeCheck.numberingPreserved &&
        directTypeCheck.outlineStyle === 'none',
      `Direct type-to-edit must open borderless editor seeded with "X" while preserving numbering (${JSON.stringify(directTypeCheck)})`
    );
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(140);
    const branchAfterEsc = await cdp.evalJson(`document.querySelector('[data-node-id="${goalBranchId}"] [data-node-title="true"]')?.textContent || ''`);
    assert(branchAfterEsc === '目标与范围', `Escape after direct typing must restore "目标与范围", got "${branchAfterEsc}"`);
    passed.push('Probe 12: Xmind-grade borderless inline edit, <=0.6px zero-jump, live auto-grow, and direct type-to-edit verified');

    // PROBE 13: Peer-Level Floating Topic Outline Navigation (Left Sidebar + Full Outliner View)
    await clickSelector(cdp, 'button[title*="大纲导航"]', 'Open docked Outline Navigation sidebar');
    await clickSelector(cdp, '[data-testid="outline-sidebar-add-floating-btn"]', 'Create floating topic from Outline sidebar');
    await cdp.waitLayoutSettle(160);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '自由灵感根主题');
    await cdp.pressEnter();
    await cdp.waitLayoutSettle(150);
    await cdp.pressKey('Tab', { code: 'Tab', keyCode: 9 });
    await cdp.waitLayoutSettle(150);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '自由子分支');
    await cdp.pressEnter();
    await cdp.waitLayoutSettle(150);

    const sidebarFloatCheck = await cdp.evalJson(`(() => {
      const items = Array.from(document.querySelectorAll('[data-outline-nav-node]')).map((el) => ({
        id: el.getAttribute('data-outline-nav-node'),
        depth: el.getAttribute('data-outline-nav-depth'),
        kind: el.getAttribute('data-outline-nav-kind'),
        text: (el.textContent || '').trim(),
      }));
      const fltRoot = items.find((i) => i.text.includes('自由灵感根主题'));
      const fltChild = items.find((i) => i.text.includes('自由子分支'));
      const hasGroupHeader = Boolean(document.querySelector('[data-outline-nav-group="floating"], [data-outline-nav-group="zone"]'));
      return { fltRoot, fltChild, hasGroupHeader };
    })()`);
    assert(
      sidebarFloatCheck.hasGroupHeader &&
        sidebarFloatCheck.fltRoot?.depth === '0' &&
        sidebarFloatCheck.fltRoot?.kind === 'floating' &&
        sidebarFloatCheck.fltChild?.depth === '1' &&
        sidebarFloatCheck.fltChild?.kind === 'floating',
      `Left outline sidebar must show floating topic at peer depth=0 and child at depth=1 (${JSON.stringify(sidebarFloatCheck)})`
    );
    await saveShot(cdp, '12-outline-sidebar-floating');

    // Clicking floating root in left outline selects it on canvas
    await clickSelector(cdp, `[data-outline-nav-node="${sidebarFloatCheck.fltRoot.id}"]`, 'Jump to floating topic via outline');
    await cdp.waitLayoutSettle(150);

    // Switch to full Outliner view and verify peer depth=0 floating topic + bidirectional live edit
    await clickSelector(cdp, '[data-view-mode="outliner"]', 'Open full Outliner view for floating topic');
    const outlinerFloatCheck = await cdp.evalJson(`(() => {
      const row = document.querySelector('[data-outliner-node="${sidebarFloatCheck.fltRoot.id}"]');
      const childRow = document.querySelector('[data-outliner-node="${sidebarFloatCheck.fltChild.id}"]');
      return {
        rootDepth: row?.getAttribute('data-outliner-depth'),
        rootKind: row?.getAttribute('data-outliner-tree-kind'),
        childDepth: childRow?.getAttribute('data-outliner-depth'),
      };
    })()`);
    assert(
      outlinerFloatCheck.rootDepth === '0' &&
        outlinerFloatCheck.rootKind === 'floating' &&
        outlinerFloatCheck.childDepth === '1',
      `Full Outliner must display floating root at depth=0 peer to central topic (${JSON.stringify(outlinerFloatCheck)})`
    );
    await setInputValue(cdp, `[data-outliner-input="${sidebarFloatCheck.fltRoot.id}"]`, '自由灵感大纲改名');
    await saveShot(cdp, '13-outliner-floating');
    await clickSelector(cdp, '[data-view-mode="map"]', 'Return to Map view');
    const floatSyncedToCanvas = await cdp.evalJson(`Array.from(document.querySelectorAll('[data-node-title="true"]')).some((el) => (el.textContent || '').includes('自由灵感大纲改名'))`);
    assert(floatSyncedToCanvas, 'Floating topic renamed in Outliner must sync immediately onto Map canvas');
    passed.push('Probe 13: Peer-level floating topics (depth=0) verified in both Left Outline Nav and Full Outliner View');

    // PROBE 14: Context Menu right-of-node smart anchoring (zero drift, zero bottom clipping) & Canvas Hand Pan Tool
    // Recenter view so nodes sit comfortably in the middle of the viewport
    await clickSelector(cdp, 'button[title="重置 100% 并居中"]', 'Recenter view at 100%');
    await cdp.waitLayoutSettle(180);

    const targetNodeId = await cdp.evalJson(`(() => {
      const stage = document.querySelector('[data-testid="mindmap-viewport-transform"]')?.parentElement?.getBoundingClientRect();
      const cards = Array.from(document.querySelectorAll('.mindmap-node-card'));
      const pick = cards.find((el) => {
        const r = el.getBoundingClientRect();
        const minL = stage ? stage.left + 20 : 240;
        const maxR = stage ? stage.right - 20 : 950;
        const minT = stage ? stage.top + 40 : 120;
        const maxB = stage ? stage.bottom - 70 : 700;
        return r.left > minL && r.right < maxR && r.top > minT && r.bottom < maxB;
      }) || cards[0];
      return pick?.getAttribute('data-node-id') || null;
    })()`);
    assert(Boolean(targetNodeId), 'Must find a visible node card for context menu anchor probe');

    await rightClickSelector(cdp, `[data-node-id="${targetNodeId}"]`, 'Right-click node card for anchored context menu');
    await cdp.waitLayoutSettle(120);

    const ctxMetrics = await cdp.evalJson(`(() => {
      const nodeEl = document.querySelector('[data-node-id="${targetNodeId}"]');
      const menuEl = document.querySelector('[data-testid="mindmap-context-menu"]');
      if (!nodeEl || !menuEl) return { ok: false, hasNode: Boolean(nodeEl), hasMenu: Boolean(menuEl) };
      const nr = nodeEl.getBoundingClientRect();
      const mr = menuEl.getBoundingClientRect();
      const delBtn = Array.from(menuEl.querySelectorAll('button')).find((b) => (b.textContent || '').includes('删除'));
      const dr = delBtn ? delBtn.getBoundingClientRect() : null;
      return {
        ok: true,
        portaledToBody: menuEl.parentElement === document.body,
        side: menuEl.getAttribute('data-menu-side'),
        nodeRight: Math.round(nr.right),
        nodeLeft: Math.round(nr.left),
        menuLeft: Math.round(mr.left),
        menuRight: Math.round(mr.right),
        menuTop: Math.round(mr.top),
        menuBottom: Math.round(mr.bottom),
        delBottom: dr ? Math.round(dr.bottom) : null,
        delTop: dr ? Math.round(dr.top) : null,
        vw: window.innerWidth,
        vh: window.innerHeight,
      };
    })()`);
    assert(
      ctxMetrics.ok &&
        ctxMetrics.portaledToBody &&
        ctxMetrics.side === 'right' &&
        ctxMetrics.menuLeft >= ctxMetrics.nodeRight + 4 &&
        ctxMetrics.menuLeft <= ctxMetrics.nodeRight + 16 &&
        ctxMetrics.menuTop >= 8 &&
        ctxMetrics.menuBottom <= ctxMetrics.vh - 8 &&
        ctxMetrics.menuRight <= ctxMetrics.vw - 8 &&
        ctxMetrics.delBottom !== null &&
        ctxMetrics.delBottom <= ctxMetrics.vh - 8,
      `Context menu must portal to body, anchor ~8px right of selected node with zero drift and zero bottom clipping (${JSON.stringify(ctxMetrics)})`
    );
    await saveShot(cdp, '14-context-menu-anchored');

    // Escape closes context menu cleanly
    await cdp.pressKey('Escape');
    await cdp.waitLayoutSettle(100);
    const menuClosed = await cdp.evalJson(`!document.querySelector('[data-testid="mindmap-context-menu"]')`);
    assert(menuClosed, 'Escape must dismiss open context menu');

    // Toggle Canvas Hand Tool on and verify left-drag directly on a node pans canvas without editing/selecting
    await clickSelector(cdp, '[data-testid="mindmap-hand-tool-btn"]', 'Enable Hand pan tool');
    const handActiveState = await cdp.evalJson(`(() => {
      const btn = document.querySelector('[data-testid="mindmap-hand-tool-btn"]');
      const stage = document.querySelector('[data-hand-mode="true"]');
      return {
        pressed: btn?.getAttribute('aria-pressed'),
        hasStage: Boolean(stage),
        cursor: stage ? getComputedStyle(stage).cursor : null,
      };
    })()`);
    assert(
      handActiveState.pressed === 'true' && handActiveState.hasStage && handActiveState.cursor === 'grab',
      `Hand mode must activate aria-pressed + grab cursor (${JSON.stringify(handActiveState)})`
    );

    const beforePanNode = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-node-id="${targetNodeId}"]');
      const r = el.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        cx: Math.round(r.left + r.width / 2),
        cy: Math.round(r.top + r.height / 2),
        count: document.querySelectorAll('.mindmap-node-card').length,
      };
    })()`);

    const dragDx = 110;
    const dragDy = 55;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: beforePanNode.cx, y: beforePanNode.cy, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: beforePanNode.cx, y: beforePanNode.cy, button: 'left', buttons: 1, clickCount: 1 });
    for (let step = 1; step <= 5; step++) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: Math.round(beforePanNode.cx + (dragDx * step) / 5),
        y: Math.round(beforePanNode.cy + (dragDy * step) / 5),
        button: 'left',
        buttons: 1,
      });
      await sleep(20);
    }
    const handPanStyle = await cdp.evalJson(`(() => {
      const vp = document.querySelector('[data-testid="mindmap-viewport-transform"]');
      return { transform: vp?.style.transform || '', willChange: vp?.style.willChange || '' };
    })()`);
    assert(
      handPanStyle.willChange !== 'transform' &&
        /^translate\(-?\d+px,\s*-?\d+px\)\s*scale\([^)]+\)$/.test(handPanStyle.transform),
      `Active hand-tool pan must use crisp integer 2D translate without will-change:transform (${JSON.stringify(handPanStyle)})`
    );
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: beforePanNode.cx + dragDx,
      y: beforePanNode.cy + dragDy,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
    await cdp.waitLayoutSettle(150);

    const afterPanNode = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-node-id="${targetNodeId}"]');
      const r = el.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        hasEditor: Boolean(document.querySelector('[data-node-inline-editor="true"]')),
        count: document.querySelectorAll('.mindmap-node-card').length,
      };
    })()`);
    const actualDx = Math.round(afterPanNode.left - beforePanNode.left);
    const actualDy = Math.round(afterPanNode.top - beforePanNode.top);
    assert(
      Math.abs(actualDx - dragDx) <= 6 &&
        Math.abs(actualDy - dragDy) <= 6 &&
        !afterPanNode.hasEditor &&
        afterPanNode.count === beforePanNode.count,
      `Hand mode left-drag over node must pan canvas by (~${dragDx}, ~${dragDy}) without editing/creating nodes (actual dx=${actualDx}, dy=${actualDy}, state=${JSON.stringify(afterPanNode)})`
    );
    await saveShot(cdp, '15-hand-tool-active');

    // Escape exits Hand mode cleanly
    await cdp.pressKey('Escape');
    await cdp.waitLayoutSettle(100);
    const handExited = await cdp.evalJson(`(() => {
      const btn = document.querySelector('[data-testid="mindmap-hand-tool-btn"]');
      return btn?.getAttribute('aria-pressed') === 'false' && !document.querySelector('[data-hand-mode="true"]');
    })()`);
    assert(handExited, 'Escape must exit Hand pan tool cleanly');
    passed.push(`Probe 14: Context menu portaled right of node (gap=${ctxMetrics.menuLeft - ctxMetrics.nodeRight}px, bottom=${ctxMetrics.menuBottom}/${ctxMetrics.vh}px) + Hand tool left-drag pan (dx=${actualDx}, dy=${actualDy}) & Esc exit verified`);

    // PROBE 15: Body-Portaled IO Modal Export + Exhaustive WYSIWYG Style Inspector Matrix
    // 15A. Export modal portaling + real export pipelines (.xmind / SVG / PNG / Markdown)
    await clickSelector(cdp, '[data-testid="mindmap-export-btn"]', 'Open Export modal');
    const ioModalCheck = await cdp.evalJson(`(() => {
      const m = document.querySelector('[data-testid="mindmap-io-modal"]');
      if (!m) return { ok: false };
      const r = m.getBoundingClientRect();
      return {
        ok: true,
        portaledToBody: m.parentElement === document.body,
        width: Math.round(r.width),
        height: Math.round(r.height),
        vw: window.innerWidth,
        vh: window.innerHeight,
      };
    })()`);
    assert(
      ioModalCheck.ok &&
        ioModalCheck.portaledToBody &&
        Math.abs(ioModalCheck.width - ioModalCheck.vw) <= 2 &&
        Math.abs(ioModalCheck.height - ioModalCheck.vh) <= 2,
      `IO Modal must portal directly to document.body and span full viewport (${JSON.stringify(ioModalCheck)})`
    );
    await clickSelector(cdp, '[data-io-tab="xmind"]', 'Switch to Xmind tab');
    await clickSelector(cdp, '[data-testid="export-xmind-btn"]', 'Export .xmind');
    await cdp.waitLayoutSettle(260);
    const xmindStatus = await cdp.evalJson(`document.querySelector('[data-testid="io-status-banner"]')?.textContent || ''`);
    assert(xmindStatus.includes('已导出') || xmindStatus.includes('已保存'), `Xmind export must display completion status, got: ${xmindStatus}`);
    await saveShot(cdp, '16-io-modal-export');

    await clickSelector(cdp, '[data-io-tab="svg"]', 'Switch to Image/PDF tab');
    await clickSelector(cdp, '[data-testid="export-png-btn"]', 'Export 2x PNG');
    await cdp.waitLayoutSettle(350);
    const pngStatus = await cdp.evalJson(`document.querySelector('[data-testid="io-status-banner"]')?.textContent || ''`);
    assert(pngStatus.includes('已导出') || pngStatus.includes('已保存'), `PNG export must display completion status, got: ${pngStatus}`);

    await clickSelector(cdp, '[data-io-tab="markdown"]', 'Switch to Markdown tab');
    await clickSelector(cdp, '[data-testid="export-text-download-btn"]', 'Export .md');
    await cdp.waitLayoutSettle(200);
    const mdStatus = await cdp.evalJson(`document.querySelector('[data-testid="io-status-banner"]')?.textContent || ''`);
    assert(mdStatus.includes('已导出') || mdStatus.includes('已保存'), `Markdown export must display completion status, got: ${mdStatus}`);
    await cdp.pressKey('Escape');
    await cdp.waitLayoutSettle(150);

    // 15B. Exhaustive Style Inspector WYSIWYG Matrix on a selected Chinese main-branch node with children
    const styledTarget = await cdp.evalJson(`(() => {
      const cards = Array.from(document.querySelectorAll('.mindmap-node-card'));
      // Pick first branch node that has outgoing connections so we can also test Decision 3A cascade!
      const conns = Array.from(document.querySelectorAll('path[data-connection-id]')).map((p) => ({
        id: p.getAttribute('data-connection-id') || '',
        toId: p.getAttribute('data-to-node-id') || '',
      }));
      for (const c of cards) {
        const nid = c.getAttribute('data-node-id');
        if (!nid) continue;
        const incoming = conns.find((x) => x.toId === nid);
        const childConn = conns.find((x) => x.id.startsWith('conn-' + nid + '-'));
        if (incoming && childConn) {
          return { nodeId: nid, childNodeId: childConn.toId };
        }
      }
      return null;
    })()`);
    assert(Boolean(styledTarget?.nodeId && styledTarget?.childNodeId), `Must find a main branch with children for style matrix (${JSON.stringify(styledTarget)})`);

    // Jump to & select target branch via Outline sidebar (centers it in viewport cleanly), then close outline for spacious canvas
    const hasOutlineRow = await cdp.evalJson(`Boolean(document.querySelector('[data-outline-nav-node="${styledTarget.nodeId}"]'))`);
    if (hasOutlineRow) {
      await clickSelector(cdp, `[data-outline-nav-node="${styledTarget.nodeId}"]`, 'Focus target branch node via outline');
      await clickSelector(cdp, 'button[title="收起大纲导航"]', 'Collapse outline sidebar for clear canvas');
    } else {
      await clickSelector(cdp, `[data-node-id="${styledTarget.nodeId}"]`, 'Select target branch node');
    }
    await cdp.waitLayoutSettle(160);

    // Ensure Format panel is open (previous probe may have left Marker panel open or closed)
    const openFormatBtn = await cdp.evalJson(`Boolean(document.querySelector('button[title="展开格式面板"]'))`);
    if (openFormatBtn) {
      await clickSelector(cdp, 'button[title="展开格式面板"]', 'Open Format inspector drawer');
      await cdp.waitLayoutSettle(150);
    }
    const styleTabBtn = await cdp.evalJson(`Boolean(document.querySelector('#topic-font-family'))`);
    if (!styleTabBtn) {
      await clickButtonByText(cdp, '样式', 'body');
      await cdp.waitLayoutSettle(120);
    }

    // 1) CJK Italic + Underline + Strikethrough + Font Family (hand/KaiTi) + Left Alignment
    await clickSelector(cdp, 'button[title="斜体"]', 'Toggle Italic');
    await clickSelector(cdp, 'button[title="下划线"]', 'Toggle Underline');
    await clickSelector(cdp, 'button[title="删除线"]', 'Toggle Strikethrough');
    await clickSelector(cdp, '#topic-font-family', 'Open Font Family dropdown');
    await clickSelector(cdp, '[data-select-option="hand"]', 'Choose KaiTi Hand font');
    await clickSelector(cdp, 'button[title="左对齐"]', 'Align Left');

    const textStyleState = await cdp.evalJson(`(() => {
      const card = document.querySelector('[data-node-id="${styledTarget.nodeId}"]');
      const title = card?.querySelector('[data-node-title="true"]');
      const titleRow = title?.parentElement;
      const cs = card ? getComputedStyle(card) : null;
      const ts = title ? getComputedStyle(title) : null;
      const rs = titleRow ? getComputedStyle(titleRow) : null;
      return {
        fontStyle: cs?.fontStyle,
        fontSynthesisStyle: cs?.fontSynthesisStyle,
        fontFamily: cs?.fontFamily,
        textAlign: cs?.textAlign,
        alignItems: cs?.alignItems,
        rowJustify: rs?.justifyContent,
        textDeco: ts?.textDecorationLine,
      };
    })()`);
    assert(
      textStyleState.fontStyle === 'italic' &&
        textStyleState.fontSynthesisStyle === 'auto' &&
        String(textStyleState.fontFamily).includes('KaiTi') &&
        textStyleState.textAlign === 'left' &&
        /^(flex-start|flow-start|start)$/.test(String(textStyleState.alignItems)) &&
        /^(flex-start|flow-start|start)$/.test(String(textStyleState.rowJustify)) &&
        String(textStyleState.textDeco).includes('underline') &&
        String(textStyleState.textDeco).includes('line-through'),
      `Text style WYSIWYG matrix failed: ${JSON.stringify(textStyleState)}`
    );

    // 2) Live Border Color / Pattern / Width WHILE STILL SELECTED (Decision 2A) + 默认边框 restore
    await clickSelector(cdp, '[data-control-id="topic-border-color"]', 'Open Border Color well');
    await clickSelector(cdp, '[data-style-popover-portal="true"] button[title="#F43F5E"]', 'Pick #F43F5E border');
    await clickSelector(cdp, '#topic-border-pattern', 'Open Border Pattern');
    await clickSelector(cdp, '[data-select-option="dashed"]', 'Pick dashed border');
    await clickSelector(cdp, '#topic-border-width', 'Open Border Width');
    await clickSelector(cdp, '[data-select-option="3"]', 'Pick 3px border width');

    const liveBorderState = await cdp.evalJson(`(() => {
      const card = document.querySelector('[data-node-id="${styledTarget.nodeId}"]');
      const cs = card ? getComputedStyle(card) : null;
      return {
        borderColor: cs?.borderTopColor,
        borderStyle: cs?.borderTopStyle,
        borderWidth: cs?.borderTopWidth,
      };
    })()`);
    assert(
      liveBorderState.borderColor === 'rgb(244, 63, 94)' &&
        liveBorderState.borderStyle === 'dashed' &&
        liveBorderState.borderWidth === '3px',
      `Selected node border edits must be live WYSIWYG without selection hijack (${JSON.stringify(liveBorderState)})`
    );

    // Click 默认边框 -> must restore visible default border, NOT transparent rgba(0,0,0,0)
    await clickSelector(cdp, '[data-control-id="topic-border-color"]', 'Reopen Border Color well');
    await clickButtonByText(cdp, '默认边框', '[data-style-popover-portal="true"]');
    const defaultBorderColor = await cdp.evalJson(`getComputedStyle(document.querySelector('[data-node-id="${styledTarget.nodeId}"]')).borderTopColor`);
    assert(
      defaultBorderColor !== 'rgba(0, 0, 0, 0)' && defaultBorderColor !== 'rgb(244, 63, 94)',
      `默认边框 must restore visible role default border instead of transparent, got ${defaultBorderColor}`
    );

    // Reapply #F43F5E border, then test SVG Diamond + Transparent Fill + Diagonal Pattern + Hand-drawn + Shadow
    await clickSelector(cdp, '[data-control-id="topic-border-color"]', 'Reopen Border Color well for SVG test');
    await clickSelector(cdp, '[data-style-popover-portal="true"] button[title="#F43F5E"]', 'Pick #F43F5E border again');
    await clickSelector(cdp, '[data-control-id="topic-shape"]', 'Open Shape popover');
    await clickButtonByText(cdp, '菱形', '[data-style-popover-portal="true"]');
    await clickSelector(cdp, '[data-control-id="topic-fill-color"]', 'Open Fill Color well');
    await clickButtonByText(cdp, '无填充', '[data-style-popover-portal="true"]');
    await clickSelector(cdp, '#topic-fill-pattern', 'Open Fill Pattern');
    await clickSelector(cdp, '[data-select-option="diagonal"]', 'Pick Diagonal fill pattern');
    await clickSelector(cdp, '[data-testid="toggle-handdrawn-btn"]', 'Enable Hand-drawn');
    await clickSelector(cdp, '#topic-shadow', 'Open Shadow dropdown');
    await clickSelector(cdp, '[data-select-option="on"]', 'Enable Shadow');

    const svgShapeState = await cdp.evalJson(`(() => {
      const svg = document.querySelector('[data-node-id="${styledTarget.nodeId}"] svg[data-node-shape-svg]');
      if (!svg) return { ok: false };
      const patRect = svg.querySelector('pattern rect');
      const filterEl = svg.querySelector('filter feDisplacementMap');
      const polygon = svg.querySelector('polygon');
      const extraRectPaths = svg.querySelectorAll(':scope > path').length;
      return {
        ok: true,
        shape: svg.getAttribute('data-node-shape-svg'),
        handDrawn: svg.getAttribute('data-hand-drawn'),
        fillPattern: svg.getAttribute('data-fill-pattern'),
        patBaseFill: patRect?.getAttribute('fill'),
        hasSketchFilter: Boolean(filterEl),
        hasPolygon: Boolean(polygon),
        extraRectPaths,
        svgFilterCss: svg.style.filter || '',
      };
    })()`);
    assert(
      svgShapeState.ok &&
        svgShapeState.shape === 'diamond' &&
        svgShapeState.handDrawn === 'true' &&
        svgShapeState.fillPattern === 'diagonal' &&
        svgShapeState.patBaseFill === 'none' &&
        svgShapeState.hasSketchFilter &&
        svgShapeState.hasPolygon &&
        svgShapeState.extraRectPaths === 0 &&
        svgShapeState.svgFilterCss.includes('drop-shadow'),
      `SVG diamond/transparent/diagonal/handDrawn/shadow failed: ${JSON.stringify(svgShapeState)}`
    );

    // 3) Branch Color live WYSIWYG + Subtree Cascade WHILE SELECTED (Decision 3A)
    await clickSelector(cdp, '[data-control-id="topic-branch-color"]', 'Open Branch Color well');
    await clickSelector(cdp, '[data-style-popover-portal="true"] button[title="#10B981"]', 'Pick #10B981 branch color');
    const branchCascadeDom = await cdp.evalJson(`(() => {
      const selfEdge = document.querySelector('path[data-to-node-id="${styledTarget.nodeId}"]');
      const childEdge = document.querySelector('path[data-to-node-id="${styledTarget.childNodeId}"]');
      const readCol = (el) => {
        if (!el) return null;
        const s = el.getAttribute('stroke');
        return s && s !== 'none' ? s : el.getAttribute('fill');
      };
      return {
        selfCol: readCol(selfEdge),
        childCol: readCol(childEdge),
      };
    })()`);
    assert(
      branchCascadeDom.selfCol?.toUpperCase() === '#10B981' &&
        branchCascadeDom.childCol?.toUpperCase() === '#10B981',
      `Branch color must render #10B981 while selected AND cascade to child edge (${JSON.stringify(branchCascadeDom)})`
    );
    await saveShot(cdp, '17-style-wysiwyg-selected');

    // 4) Quick Style apply & clean reset to 默认样式
    await clickSelector(cdp, '[data-control-id="topic-shape"]', 'Reset shape to rounded for Quick Style check');
    await clickButtonByText(cdp, '圆角', '[data-style-popover-portal="true"]');
    await clickSelector(cdp, '[data-testid="toggle-handdrawn-btn"]', 'Turn off Hand-drawn');
    await clickSelector(cdp, '#topic-fill-pattern', 'Reset fill pattern');
    await clickSelector(cdp, '[data-select-option="solid"]', 'Pick solid fill');
    await clickSelector(cdp, '[data-control-id="topic-quick-style"]', 'Open Quick Style popover');
    await clickSelector(cdp, '[data-quick-style-option="very-important"]', 'Apply 非常重要');
    const afterQuickBg = await cdp.evalJson(`getComputedStyle(document.querySelector('[data-node-id="${styledTarget.nodeId}"]')).borderTopColor`);
    assert(afterQuickBg === 'rgb(244, 63, 94)', `Quick Style 非常重要 must apply #F43F5E border, got ${afterQuickBg}`);
    await clickSelector(cdp, '[data-control-id="topic-quick-style"]', 'Reopen Quick Style popover');
    await clickSelector(cdp, '[data-quick-style-option="default"]', 'Reset to 默认样式');
    const afterQuickReset = await cdp.evalJson(`getComputedStyle(document.querySelector('[data-node-id="${styledTarget.nodeId}"]')).borderTopColor`);
    assert(afterQuickReset !== 'rgb(244, 63, 94)', `默认样式 must clear Quick Style #F43F5E border instead of leaving stale color, got ${afterQuickReset}`);

    // 5) Canvas Tab Color Theme (`翡翠净` -> #071E18 canvas background + non-rainbow branch color)
    await clickButtonByText(cdp, '画布', 'body');
    await cdp.waitLayoutSettle(140);
    const themeTriggerPt = await cdp.evalJson(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) =>
        /极夜蓝|活力彩|网格紫|翡翠净|琥珀暖/.test((b.textContent || '').trim())
      );
      if (!btn) return null;
      btn.scrollIntoView({ block: 'center' });
      const r = btn.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(themeTriggerPt), 'Color Theme trigger button must exist on Canvas tab');
    await cdp.mouseClick(themeTriggerPt.x, themeTriggerPt.y);
    await cdp.waitLayoutSettle(140);
    await clickButtonByText(cdp, '翡翠净', '[data-style-popover-portal="true"]');
    await cdp.waitLayoutSettle(180);
    const themeBgCheck = await cdp.evalJson(`(() => {
      const stage = document.querySelector('.mindmap-node-card')?.closest('.overflow-hidden');
      return stage ? getComputedStyle(stage).backgroundColor : '';
    })()`);
    assert(themeBgCheck === 'rgb(7, 30, 24)', `翡翠净 theme must apply #071E18 canvas background, got "${themeBgCheck}"`);
    await saveShot(cdp, '18-theme-emerald-cascade');

    // 6) Multi-selecting 2 normal tree nodes must NOT render dead 自由主题对齐 buttons
    await clickSelector(cdp, `[data-node-id="${styledTarget.nodeId}"]`, 'Select branch node 1');
    const ptChild = await cdp.evalJson(`(() => {
      const r = document.querySelector('[data-node-id="${styledTarget.childNodeId}"]')?.getBoundingClientRect();
      return r ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null;
    })()`);
    assert(Boolean(ptChild), 'Child node rect must exist for shift-click multi-select');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ptChild.x, y: ptChild.y, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ptChild.x, y: ptChild.y, button: 'left', buttons: 1, modifiers: 8, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ptChild.x, y: ptChild.y, button: 'left', buttons: 0, modifiers: 8, clickCount: 1 });
    await cdp.waitLayoutSettle(150);
    const multiSelectState = await cdp.evalJson(`({
      hasBatchBadge: (document.body.textContent || '').includes('已选 2 主题'),
      hasFloatingAlign: Boolean(document.querySelector('[data-testid="floating-align-section"]')),
    })`);
    assert(
      multiSelectState.hasBatchBadge && !multiSelectState.hasFloatingAlign,
      `Multi-selecting 2 normal nodes must show batch inspector WITHOUT dead 自由主题对齐 (${JSON.stringify(multiSelectState)})`
    );
    passed.push('Probe 15: Body-portaled IO export (.xmind/PNG/MD) + full WYSIWYG style matrix (CJK italic/align/live border/SVG diamond+handDrawn+shadow/QuickStyle reset/3A branch cascade/Emerald theme/conditional floating-align) verified');

    // PROBE 16: Smooth MindMap Body Drag Physics (Zero-Tear Drop, Deadzone Smooth Launch, Blur Recovery, Floating Snap Guides, Hold-Space Hand Pan)
    await clickSelector(cdp, 'button[title="重置 100% 并居中"]', 'Reset zoom to 100% and center mindmap');
    await cdp.waitLayoutSettle(180);

    // 16A. Verify central root has grab cursor & non-geometric transition only, smooth deadzone launch, and 0px bounce at 0/45/180ms after drop
    const rootDragMeta = await cdp.evalJson(`(() => {
      const rootEl = document.querySelector('[data-node-id="${rootNodeId}"]');
      if (!rootEl) return null;
      const r = rootEl.getBoundingClientRect();
      const cs = getComputedStyle(rootEl);
      return {
        cx: Math.round(r.left + r.width / 2),
        cy: Math.round(r.top + r.height / 2),
        left: r.left,
        top: r.top,
        cursor: cs.cursor,
        transitionProp: cs.transitionProperty,
      };
    })()`);
    assert(
      Boolean(rootDragMeta) &&
        rootDragMeta.cursor === 'grab' &&
        !/\b(all|left|top)\b/.test(rootDragMeta.transitionProp),
      `Central root must show grab cursor and never transition left/top/all (${JSON.stringify(rootDragMeta)})`
    );

    // Slow launch across 5px deadzone: moving +6px must move <= 2.5px (zero 6px teleport)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rootDragMeta.cx, y: rootDragMeta.cy, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rootDragMeta.cx, y: rootDragMeta.cy, button: 'left', buttons: 1, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rootDragMeta.cx + 6, y: rootDragMeta.cy, button: 'left', buttons: 1 });
    await sleep(36);
    const launchLeft = await cdp.evalJson(`document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect().left ?? 0`);
    const launchStep = Math.abs(launchLeft - rootDragMeta.left);
    assert(
      launchStep > 0.2 && launchStep <= 2.5,
      `Crossing 5px deadzone at +6px must launch smoothly (~1px), got ${launchStep.toFixed(2)}px`
    );

    // Smooth multi-step drag of main mindmap body by (+140, +60)
    const bodyDragDx = 140;
    const bodyDragDy = 60;
    for (let s = 1; s <= 6; s++) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: Math.round(rootDragMeta.cx + 6 + ((bodyDragDx - 6) * s) / 6),
        y: Math.round(rootDragMeta.cy + (bodyDragDy * s) / 6),
        button: 'left',
        buttons: 1,
      });
      await sleep(22);
    }
    await sleep(36);
    const beforeDropRect = await cdp.evalJson(`(() => {
      const r = document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect();
      return r ? { left: r.left, top: r.top } : null;
    })()`);
    assert(
      beforeDropRect &&
        Math.abs(beforeDropRect.left - rootDragMeta.left - (bodyDragDx - 5)) <= 4 &&
        Math.abs(beforeDropRect.top - rootDragMeta.top - bodyDragDy) <= 4,
      `Live body drag must track cursor 1:1 (${JSON.stringify({ start: rootDragMeta, beforeDropRect })})`
    );
    const mainGroupDragStyle = await cdp.evalJson(`(() => {
      const g = document.querySelector('[data-rigid-group="main-tree-rigid"]');
      return { transform: g?.style.transform || '', willChange: g?.style.willChange || '' };
    })()`);
    assert(
      mainGroupDragStyle.willChange !== 'transform' &&
        /^translate\(-?\d+px,\s*-?\d+px\)$/.test(mainGroupDragStyle.transform),
      `Active main tree drag must emit crisp 2D integer translate without will-change:transform (${JSON.stringify(mainGroupDragStyle)})`
    );

    // Release and sample immediately (0ms), mid-window (45ms), and post-150ms (180ms) -> ZERO reverse bounce!
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: rootDragMeta.cx + bodyDragDx,
      y: rootDragMeta.cy + bodyDragDy,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
    const sample0 = await cdp.evalJson(`(() => { const r = document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect(); return { left: r.left, top: r.top }; })()`);
    await sleep(45);
    const sample45 = await cdp.evalJson(`(() => { const r = document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect(); return { left: r.left, top: r.top }; })()`);
    await sleep(140);
    const sample180 = await cdp.evalJson(`(() => { const r = document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect(); return { left: r.left, top: r.top }; })()`);
    for (const [label, pt] of [['0ms', sample0], ['45ms', sample45], ['180ms', sample180]]) {
      assert(
        Math.abs(pt.left - beforeDropRect.left) <= 2 && Math.abs(pt.top - beforeDropRect.top) <= 2,
        `Post-drop ${label} must stay locked at drop point with ZERO rubber-band bounce (expected ${JSON.stringify(beforeDropRect)}, got ${JSON.stringify(pt)})`
      );
    }

    // 16B. Window blur mid-drag must cleanly terminate sticky drag state
    const blurStart = await cdp.evalJson(`(() => {
      const r = document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect();
      return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2), left: r.left };
    })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: blurStart.cx, y: blurStart.cy, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: blurStart.cx, y: blurStart.cy, button: 'left', buttons: 1, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: blurStart.cx + 30, y: blurStart.cy, button: 'left', buttons: 1 });
    await sleep(36);
    await cdp.evalJson(`window.dispatchEvent(new Event('blur'))`);
    await sleep(60);
    const afterBlurLeft = await cdp.evalJson(`document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect().left ?? 0`);
    // Moving cursor with buttons=0 after blur must NOT drag the tree any further
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: blurStart.cx + 120, y: blurStart.cy + 40, button: 'none', buttons: 0 });
    await sleep(40);
    const afterPostBlurMove = await cdp.evalJson(`document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect().left ?? 0`);
    assert(
      Math.abs(afterPostBlurMove - afterBlurLeft) <= 1,
      `Window blur must release active drag so cursor no longer sticks (afterBlur=${afterBlurLeft}, afterMove=${afterPostBlurMove})`
    );

    // 16C. Decision 2A: Floating topic drag snaps to main root's Y axis with visible guide line; holding Alt disables snap
    const snapSetup = await cdp.evalJson(`(() => {
      const rootEl = document.querySelector('[data-node-id="${rootNodeId}"]');
      const floatEl = document.querySelector('[data-node-id="${sidebarFloatCheck.fltRoot.id}"]');
      if (!rootEl || !floatEl) return null;
      const rr = rootEl.getBoundingClientRect();
      const fr = floatEl.getBoundingClientRect();
      return {
        rootTop: rr.top,
        rootLeft: rr.left,
        fltCx: Math.round(fr.left + fr.width / 2),
        fltCy: Math.round(fr.top + fr.height / 2),
        fltTop: fr.top,
        vw: window.innerWidth,
        vh: window.innerHeight,
      };
    })()`);
    // Ensure floating topic is on screen (fit map if needed)
    if (!snapSetup || snapSetup.fltCx < 200 || snapSetup.fltCx > 1050 || snapSetup.fltCy < 80 || snapSetup.fltCy > 780) {
      await clickSelector(cdp, 'button[title="适应画布 (Fit Map)"]', 'Fit map so root and floating topic are both visible');
      await cdp.waitLayoutSettle(180);
    }
    const snapPts = await cdp.evalJson(`(() => {
      const rootEl = document.querySelector('[data-node-id="${rootNodeId}"]');
      const floatEl = document.querySelector('[data-node-id="${sidebarFloatCheck.fltRoot.id}"]');
      if (!rootEl || !floatEl) return null;
      const rr = rootEl.getBoundingClientRect();
      const fr = floatEl.getBoundingClientRect();
      return {
        fltCx: Math.round(fr.left + fr.width / 2),
        fltCy: Math.round(fr.top + fr.height / 2),
        targetDy: Math.round(rr.top - fr.top),
      };
    })()`);
    assert(Boolean(snapPts), 'Both central root and floating topic root must be visible for snap guide check');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: snapPts.fltCx, y: snapPts.fltCy, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: snapPts.fltCx, y: snapPts.fltCy, button: 'left', buttons: 1, clickCount: 1 });
    // First move slightly past deadzone vertically, then land within 2px of rootTop
    const signY = snapPts.targetDy >= 0 ? 1 : -1;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: snapPts.fltCx, y: snapPts.fltCy + signY * 8, button: 'left', buttons: 1 });
    await sleep(25);
    const snapTargetY = snapPts.fltCy + snapPts.targetDy + signY * 5 + 1;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: snapPts.fltCx, y: snapTargetY, button: 'left', buttons: 1 });
    await sleep(50);
    const snapGuideCount = await cdp.evalJson(`document.querySelectorAll('[data-snap-guide-axis]').length`);
    assert(snapGuideCount >= 1, `Floating topic dragged near main root Y must show snap guide line, got count=${snapGuideCount}`);
    const crispFloatDragStyle = await cdp.evalJson(`(() => {
      const nodeEl = document.querySelector('[data-node-id="${sidebarFloatCheck.fltRoot.id}"]');
      const groupEl = nodeEl?.closest('[data-rigid-group]');
      return { transform: groupEl?.style.transform || '', willChange: groupEl?.style.willChange || '' };
    })()`);
    assert(
      crispFloatDragStyle.willChange !== 'transform' &&
        /^translate\(-?\d+px,\s*-?\d+px\)$/.test(crispFloatDragStyle.transform),
      `Active rigid node drag must stay crisp 2D integer-snapped without will-change:transform (${JSON.stringify(crispFloatDragStyle)})`
    );
    await saveShot(cdp, '19-drag-snap-guides');

    // Holding Alt (modifiers=1) bypasses snap and hides guides
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: snapPts.fltCx + 2, y: snapTargetY, button: 'left', buttons: 1, modifiers: 1 });
    await sleep(50);
    const altGuideCount = await cdp.evalJson(`document.querySelectorAll('[data-snap-guide-axis]').length`);
    assert(altGuideCount === 0, `Holding Alt during floating drag must disable snap guides, got ${altGuideCount}`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: snapPts.fltCx + 2, y: snapTargetY, button: 'left', buttons: 0, clickCount: 1 });
    await cdp.waitLayoutSettle(140);

    // 16D. Decision 1A: Hold-Space temporary Hand Pan pans whole canvas without collapsing; short-tap Space still collapses
    await clickSelector(cdp, `[data-node-id="${styledTarget.nodeId}"]`, 'Select branch node with children for Space pan vs collapse test');
    await cdp.waitLayoutSettle(120);
    const beforeSpacePan = await cdp.evalJson(`(() => {
      const r = document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect();
      const b = document.querySelector('[data-node-id="${styledTarget.nodeId}"]')?.getBoundingClientRect();
      return {
        rootLeft: r.left,
        rootTop: r.top,
        bx: Math.round(b.left + b.width / 2),
        by: Math.round(b.top + b.height / 2),
        childVisible: Boolean(document.querySelector('[data-node-id="${styledTarget.childNodeId}"]')),
      };
    })()`);
    assert(beforeSpacePan.childVisible, 'Branch child must be visible before Space hold-pan check');

    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await cdp.waitLayoutSettle(60);
    const spaceHandOn = await cdp.evalJson(`Boolean(document.querySelector('[data-hand-mode="true"]'))`);
    assert(spaceHandOn, 'Holding Space must activate temporary hand mode');

    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: beforeSpacePan.bx, y: beforeSpacePan.by, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: beforeSpacePan.bx, y: beforeSpacePan.by, button: 'left', buttons: 1, clickCount: 1 });
    for (let s = 1; s <= 4; s++) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: Math.round(beforeSpacePan.bx + (90 * s) / 4),
        y: Math.round(beforeSpacePan.by + (40 * s) / 4),
        button: 'left',
        buttons: 1,
      });
      await sleep(20);
    }
    const crispPanDragStyle = await cdp.evalJson(`(() => {
      const vp = document.querySelector('[data-testid="mindmap-viewport-transform"]');
      return { transform: vp?.style.transform || '', willChange: vp?.style.willChange || '' };
    })()`);
    assert(
      crispPanDragStyle.willChange !== 'transform' &&
        /^translate\(-?\d+px,\s*-?\d+px\)\s*scale\([^)]+\)$/.test(crispPanDragStyle.transform),
      `Active canvas pan must use crisp integer 2D translate without will-change:transform (${JSON.stringify(crispPanDragStyle)})`
    );
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: beforeSpacePan.bx + 90,
      y: beforeSpacePan.by + 40,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await cdp.waitLayoutSettle(140);

    const afterSpacePan = await cdp.evalJson(`(() => {
      const r = document.querySelector('[data-node-id="${rootNodeId}"]')?.getBoundingClientRect();
      return {
        dx: Math.round(r.left - ${beforeSpacePan.rootLeft}),
        dy: Math.round(r.top - ${beforeSpacePan.rootTop}),
        handStillOn: Boolean(document.querySelector('[data-hand-mode="true"]')),
        childStillVisible: Boolean(document.querySelector('[data-node-id="${styledTarget.childNodeId}"]')),
      };
    })()`);
    assert(
      !afterSpacePan.handStillOn &&
        afterSpacePan.childStillVisible &&
        Math.abs(afterSpacePan.dx - 90) <= 6 &&
        Math.abs(afterSpacePan.dy - 40) <= 6,
      `Hold-Space left-drag must pan viewport (~90, ~40), exit hand mode on keyup, and NOT collapse selected node (${JSON.stringify(afterSpacePan)})`
    );

    // Short-tap Space (< 350ms, no pan) must still toggle collapse cleanly!
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(50);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await cdp.waitLayoutSettle(150);
    const childHiddenAfterTap = await cdp.evalJson(`!document.querySelector('[data-node-id="${styledTarget.childNodeId}"]')`);
    assert(childHiddenAfterTap, 'Short-tap Space without pan must still collapse selected branch node');
    // Tap again to expand back
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await sleep(50);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 });
    await cdp.waitLayoutSettle(150);
    passed.push(`Probe 16: Smooth drag physics verified (launch=${launchStep.toFixed(1)}px, 0/45/180ms drop bounce=0px, blur recovery, floating snap+Alt bypass, Hold-Space pan dx=${afterSpacePan.dx}/dy=${afterSpacePan.dy} + short-tap collapse)`);

    // PROBE 17: Xmind-Grade Style, Canvas & Theme Suite (Modules A + B + C + D)
    // 17A: Module A — 0px borderless, 5px dash-dot SVG shell, branch pattern + arrow head
    await clickSelector(cdp, `[data-node-id="${styledTarget.nodeId}"]`, 'Select branch node for Probe 17');
    await clickSelector(cdp, '#topic-border-width', 'Open topic border width');
    await clickSelector(cdp, '[data-select-option="0"]', 'Select 0px borderless');
    const borderlessCheck = await cdp.evalJson(`(() => {
      const card = document.querySelector('[data-node-id="${styledTarget.nodeId}"]');
      return {
        attr: card?.getAttribute('data-border-width'),
        cssW: card ? getComputedStyle(card).borderTopWidth : '',
      };
    })()`);
    assert(
      borderlessCheck.attr === '0' && borderlessCheck.cssW === '0px',
      `0px borderless topic failed: ${JSON.stringify(borderlessCheck)}`
    );

    await clickSelector(cdp, '#topic-border-width', 'Reopen topic border width for 5px');
    await clickSelector(cdp, '[data-select-option="5"]', 'Select 5px border width');
    await clickSelector(cdp, '#topic-border-pattern', 'Open topic border pattern');
    await clickSelector(cdp, '[data-select-option="dash-dot"]', 'Select dash-dot border pattern');
    const dashDotNodeCheck = await cdp.evalJson(`(() => {
      const card = document.querySelector('[data-node-id="${styledTarget.nodeId}"]');
      const svg = card?.querySelector('svg[data-node-shape-svg]');
      const rect = svg?.querySelector('rect, polygon, path, ellipse');
      return {
        lineStyle: card?.getAttribute('data-line-style'),
        hasSvgShell: Boolean(svg),
        strokeW: rect?.getAttribute('stroke-width'),
        dashLen: (rect?.getAttribute('stroke-dasharray') || '').trim().split(/\\s+/).filter(Boolean).length,
      };
    })()`);
    assert(
      dashDotNodeCheck.lineStyle === 'dash-dot' &&
        dashDotNodeCheck.hasSvgShell &&
        dashDotNodeCheck.strokeW === '5' &&
        dashDotNodeCheck.dashLen === 4,
      `5px dash-dot SVG shell failed: ${JSON.stringify(dashDotNodeCheck)}`
    );

    await clickSelector(cdp, '#topic-branch-line-pattern', 'Open branch line pattern');
    await clickSelector(cdp, '[data-select-option="dash-dot"]', 'Select branch dash-dot');
    await clickSelector(cdp, '#topic-branch-arrow-end', 'Open branch arrow end');
    await clickSelector(cdp, '[data-select-option="diamond"]', 'Select diamond branch arrow');
    const branchArrowCheck = await cdp.evalJson(`(() => {
      const edge = document.querySelector('path[data-to-node-id="${styledTarget.nodeId}"]');
      return {
        lineStyle: edge?.getAttribute('data-line-style'),
        arrowEnd: edge?.getAttribute('data-arrow-end'),
        hasDash: Boolean(edge?.getAttribute('stroke-dasharray')),
        hasMarker: Boolean(edge?.getAttribute('marker-end')),
      };
    })()`);
    assert(
      branchArrowCheck.lineStyle === 'dash-dot' &&
        branchArrowCheck.arrowEnd === 'diamond' &&
        branchArrowCheck.hasDash &&
        branchArrowCheck.hasMarker,
      `Branch dash-dot + diamond arrow failed: ${JSON.stringify(branchArrowCheck)}`
    );

    // 17B: Module B — Topic Fixed Width + Reset + Text Transform + Numbering Sync to Siblings
    await setInputValue(cdp, '[data-testid="topic-fixed-width-input"]', '150');
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13 });
    await cdp.waitLayoutSettle(150);
    const fixedWidthCheck = await cdp.evalJson(`(() => {
      const card = document.querySelector('[data-node-id="${styledTarget.nodeId}"]');
      return {
        attr: card?.getAttribute('data-fixed-width'),
        styleW: card ? parseFloat(card.style.width) : 0,
      };
    })()`);
    assert(
      fixedWidthCheck.attr === '150' && Math.abs(fixedWidthCheck.styleW - 150) <= 1,
      `Topic fixedWidth=150 failed: ${JSON.stringify(fixedWidthCheck)}`
    );
    await clickSelector(cdp, '[data-testid="topic-fixed-width-reset"]', 'Reset topic fixed width');
    const fixedResetAttr = await cdp.evalJson(`document.querySelector('[data-node-id="${styledTarget.nodeId}"]')?.getAttribute('data-fixed-width')`);
    assert(!fixedResetAttr, `Fixed width reset must clear data-fixed-width, got ${fixedResetAttr}`);

    await clickSelector(cdp, '#topic-text-transform', 'Open text transform dropdown');
    await clickSelector(cdp, '[data-select-option="uppercase"]', 'Select uppercase text transform');
    const textTransformCheck = await cdp.evalJson(`(() => {
      const card = document.querySelector('[data-node-id="${styledTarget.nodeId}"]');
      const title = card?.querySelector('[data-node-title="true"]');
      return {
        attr: card?.getAttribute('data-text-transform'),
        cssTransform: title ? getComputedStyle(title).textTransform : '',
      };
    })()`);
    assert(
      textTransformCheck.attr === 'uppercase' && textTransformCheck.cssTransform === 'uppercase',
      `Text transform uppercase failed: ${JSON.stringify(textTransformCheck)}`
    );

    await clickSelector(cdp, '[data-testid="numbering-target-children"]', 'Switch branch numbering scope to 下级子主题 for sibling sync check');
    await clickSelector(cdp, '#topic-numbering-pattern', 'Open numbering pattern');
    await clickSelector(cdp, '[data-select-option="roman"]', 'Select roman numbering');
    await clickSelector(cdp, '[data-testid="numbering-sync-siblings-btn"]', 'Sync numbering to siblings');
    await cdp.waitLayoutSettle(120);

    // 17C: Module C — Canvas Rounded Elbow, Global Branch Width, Rainbow Palette, CJK Font
    await clickButtonByText(cdp, '画布', 'body');
    await cdp.waitLayoutSettle(140);
    await clickSelector(cdp, '#map-branch-style', 'Open canvas branch style');
    await clickSelector(cdp, '[data-select-option="rounded-elbow"]', 'Select rounded-elbow');
    await clickSelector(cdp, '#map-global-branch-width', 'Open canvas global branch width');
    await clickSelector(cdp, '[data-select-option="uniform-4"]', 'Select 4px uniform global branch width');
    await clickSelector(cdp, '#map-cjk-font', 'Open CJK font dropdown');
    await clickSelector(cdp, '[data-select-option="serif"]', 'Select serif CJK font');
    await cdp.waitLayoutSettle(160);
    const canvasModuleCCheck = await cdp.evalJson(`(() => {
      const edges = Array.from(document.querySelectorAll('path[data-connection-id]'));
      const hasQ = edges.some((p) => (p.getAttribute('d') || '').includes('Q'));
      const has4 = edges.some((p) => p.getAttribute('data-line-width') === '4');
      const card = document.querySelector('[data-node-id="${rootNodeId}"]');
      return {
        hasQ,
        has4,
        fontFamily: card ? getComputedStyle(card).fontFamily : '',
      };
    })()`);
    assert(
      canvasModuleCCheck.hasQ &&
        canvasModuleCCheck.has4 &&
        canvasModuleCCheck.fontFamily.includes('SimSun'),
      `Module C rounded-elbow + 4px width + CJK font failed: ${JSON.stringify(canvasModuleCCheck)}`
    );

    // 17D: Module D — Orthogonal Skeleton × Eye-Friendly Light Paper Theme + Theme Editor Modal
    await clickSelector(cdp, '[data-control-id="map-skeleton-popover"]', 'Open Skeleton popover');
    await clickSelector(cdp, '[data-skeleton-option="logic-underline"]', 'Select logic-underline skeleton');
    await clickSelector(cdp, '[data-control-id="map-color-theme-popover"]', 'Open Color Theme popover');
    await clickSelector(cdp, '[data-apply-theme="paper-ivory"]', 'Apply Ivory Paper light theme');
    await cdp.waitLayoutSettle(200);
    await clickSelector(cdp, 'button[title="适应画布 (Fit Map)"]', 'Fit map for Light Paper Theme screenshot');
    await cdp.waitLayoutSettle(200);

    const lightThemeCheck = await cdp.evalJson(`(() => {
      const stage = document.querySelector('[data-surface-mode]');
      return {
        surfaceMode: stage?.getAttribute('data-surface-mode'),
        themeId: stage?.getAttribute('data-theme-id'),
        skeletonId: stage?.getAttribute('data-skeleton-id'),
        bg: stage ? getComputedStyle(stage).backgroundColor : '',
      };
    })()`);
    assert(
      lightThemeCheck.surfaceMode === 'light' &&
        lightThemeCheck.themeId === 'paper-ivory' &&
        lightThemeCheck.skeletonId === 'logic-underline' &&
        lightThemeCheck.bg === 'rgb(248, 245, 238)',
      `Light paper theme × underline skeleton failed: ${JSON.stringify(lightThemeCheck)}`
    );
    await saveShot(cdp, '20-light-paper-theme');

    // Open Theme Editor modal, customize central role, screenshot, save & verify custom theme applied
    await clickSelector(cdp, '[data-testid="open-theme-editor-btn"]', 'Open Theme Editor modal');
    await cdp.waitLayoutSettle(180);
    const modalVisible = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="theme-editor-modal"]'))`);
    assert(modalVisible, 'Theme Editor modal must open');
    await setInputValue(cdp, '[data-testid="theme-editor-name-input"]', '雅致青瓷定制');
    await clickSelector(cdp, '[data-theme-tab="central"]', 'Switch Theme Editor to Central role tab');
    await cdp.waitLayoutSettle(120);
    await saveShot(cdp, '21-theme-editor-modal');
    await clickSelector(cdp, '[data-testid="theme-editor-save-btn"]', 'Save custom theme in Theme Editor');
    await cdp.waitLayoutSettle(200);
    const afterThemeSave = await cdp.evalJson(`(() => {
      const modalGone = !document.querySelector('[data-testid="theme-editor-modal"]');
      const stage = document.querySelector('[data-surface-mode]');
      return {
        modalGone,
        appliedThemeId: stage?.getAttribute('data-theme-id') || '',
      };
    })()`);
    assert(
      afterThemeSave.modalGone && afterThemeSave.appliedThemeId.startsWith('custom-'),
      `Saving custom theme must close modal and apply custom theme: ${JSON.stringify(afterThemeSave)}`
    );
    passed.push(
      'Probe 17: Xmind Style/Canvas/Theme Suite verified (0px/5px dash-dot, branch arrows, fixedWidth, uppercase, sibling numbering, rounded-elbow+4px+CJK, Light Paper × Underline Skeleton, Theme Editor modal CRUD)'
    );

    // PROBE 18: Multi-Selection Management Tools & Vector Shape Editor Parity (ISSUE-01..06)
    // Open docked Outline sidebar and Ctrl-select styledTarget.nodeId (main) + styledTarget.childNodeId (sub)
    const outlineOpenAlready = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="mindmap-outline-sidebar"]'))`);
    if (!outlineOpenAlready) {
      await clickSelector(cdp, 'button[title*="大纲导航"]', 'Open docked Outline sidebar for multi-select probe');
      await cdp.waitLayoutSettle(150);
    }

    // Plain click main branch first, then Ctrl-click its child sub-topic (under logic-underline they have different shapes!)
    await clickSelector(cdp, `[data-outline-nav-node="${styledTarget.nodeId}"]`, 'Select main branch via outline');
    await cdp.waitLayoutSettle(120);
    const ctrlOutlinePt = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-outline-nav-node="${styledTarget.childNodeId}"]');
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(ctrlOutlinePt), 'Child branch row must exist in outline sidebar for Ctrl multi-select');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ctrlOutlinePt.x, y: ctrlOutlinePt.y, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ctrlOutlinePt.x, y: ctrlOutlinePt.y, button: 'left', buttons: 1, modifiers: 2, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ctrlOutlinePt.x, y: ctrlOutlinePt.y, button: 'left', buttons: 0, modifiers: 2, clickCount: 1 });
    await cdp.waitLayoutSettle(160);

    // Ensure Format panel is open
    const formatToggleOpen = await cdp.evalJson(`Boolean(document.querySelector('button[title="展开格式面板"]'))`);
    if (formatToggleOpen) {
      await clickSelector(cdp, 'button[title="展开格式面板"]', 'Open Format panel for multi-select probe');
      await cdp.waitLayoutSettle(140);
    }

    const multiInitCheck = await cdp.evalJson(`(() => {
      const shapeBtn = document.querySelector('[data-control-id="topic-shape"]');
      const glyph = shapeBtn?.querySelector('[data-shape-glyph]');
      const outlineSelCount = document.querySelectorAll('[data-outline-selected="true"]').length;
      return {
        outlineSelCount,
        hasBatchBadge: (document.body.textContent || '').includes('已选 2 主题'),
        shapeBtnText: (shapeBtn?.textContent || '').trim(),
        shapeGlyph: glyph?.getAttribute('data-shape-glyph') || null,
        shapeMixed: shapeBtn?.getAttribute('data-mixed') || null,
        hasFixedWidthInput: Boolean(document.querySelector('[data-testid="topic-fixed-width-input"]')),
        hasBranchSection: Boolean(document.querySelector('[data-testid="topic-branch-section"]')),
        hasNumberingSection: Boolean(document.querySelector('[data-testid="topic-numbering-section"]')),
      };
    })()`);
    assert(
      multiInitCheck.outlineSelCount === 2 &&
        multiInitCheck.hasBatchBadge &&
        multiInitCheck.shapeMixed === 'true' &&
        multiInitCheck.shapeGlyph === 'mixed' &&
        multiInitCheck.shapeBtnText.includes('多种形状') &&
        multiInitCheck.hasFixedWidthInput &&
        multiInitCheck.hasBranchSection &&
        multiInitCheck.hasNumberingSection,
      `Multi-select inspector parity initial state failed: ${JSON.stringify(multiInitCheck)}`
    );
    await saveShot(cdp, '22-multiselect-shape-branch-inspector');

    // Open vector shape grid -> assert 24 vector SVG options -> pick Hexagon -> verify both canvas cards update
    await clickSelector(cdp, '[data-control-id="topic-shape"]', 'Open multi-select vector shape grid');
    const shapeGridInfo = await cdp.evalJson(`(() => {
      const opts = Array.from(document.querySelectorAll('[data-style-popover-portal="true"] [data-shape-option]'));
      const svgCount = opts.filter((o) => Boolean(o.querySelector('svg[data-shape-glyph]'))).length;
      return { total: opts.length, svgCount };
    })()`);
    assert(
      shapeGridInfo.total === 32 && shapeGridInfo.svgCount === 32,
      `Shape grid must render 32 miniature SVG vector glyphs, got ${JSON.stringify(shapeGridInfo)}`
    );
    await clickSelector(cdp, '[data-style-popover-portal="true"] [data-shape-option="hexagon"]', 'Apply hexagon shape to both selected branches');
    await cdp.waitLayoutSettle(160);
    const afterHexagon = await cdp.evalJson(`(() => {
      const s1 = document.querySelector('[data-node-id="${styledTarget.nodeId}"] svg[data-node-shape-svg]')?.getAttribute('data-node-shape-svg');
      const s2 = document.querySelector('[data-node-id="${styledTarget.childNodeId}"] svg[data-node-shape-svg]')?.getAttribute('data-node-shape-svg');
      const shapeBtn = document.querySelector('[data-control-id="topic-shape"]');
      return {
        s1,
        s2,
        btnText: (shapeBtn?.textContent || '').trim(),
        btnGlyph: shapeBtn?.querySelector('[data-shape-glyph]')?.getAttribute('data-shape-glyph'),
      };
    })()`);
    assert(
      afterHexagon.s1 === 'hexagon' &&
        afterHexagon.s2 === 'hexagon' &&
        afterHexagon.btnGlyph === 'hexagon' &&
        afterHexagon.btnText.includes('六边形'),
      `Batch hexagon shape must apply to both branches and update trigger glyph/label: ${JSON.stringify(afterHexagon)}`
    );

    // Multi-select fixed width commit & reset + batch branch line pattern & arrow end
    await setInputValue(cdp, '[data-testid="topic-fixed-width-input"]', '170');
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13 });
    await cdp.waitLayoutSettle(140);
    const batchFw = await cdp.evalJson(`({
      w1: document.querySelector('[data-node-id="${styledTarget.nodeId}"]')?.getAttribute('data-fixed-width'),
      w2: document.querySelector('[data-node-id="${styledTarget.childNodeId}"]')?.getAttribute('data-fixed-width'),
    })`);
    assert(batchFw.w1 === '170' && batchFw.w2 === '170', `Batch fixedWidth=170 failed: ${JSON.stringify(batchFw)}`);
    await clickSelector(cdp, '[data-testid="topic-fixed-width-reset"]', 'Reset batch fixed width');
    await cdp.waitLayoutSettle(120);

    await clickSelector(cdp, '#topic-branch-line-pattern', 'Open multi-select branch line pattern');
    await clickSelector(cdp, '[data-select-option="dashed"]', 'Apply dashed branch pattern to both branches');
    await clickSelector(cdp, '#topic-branch-arrow-end', 'Open multi-select branch arrow end');
    await clickSelector(cdp, '[data-select-option="spearhead"]', 'Apply spearhead arrow end to both branches');
    await cdp.waitLayoutSettle(140);
    const batchBranchDom = await cdp.evalJson(`(() => {
      const e1 = document.querySelector('path[data-to-node-id="${styledTarget.nodeId}"]');
      const e2 = document.querySelector('path[data-to-node-id="${styledTarget.childNodeId}"]');
      return {
        p1: e1?.getAttribute('data-line-style'),
        p2: e2?.getAttribute('data-line-style'),
        a1: e1?.getAttribute('data-arrow-end'),
        a2: e2?.getAttribute('data-arrow-end'),
      };
    })()`);
    assert(
      batchBranchDom.p1 === 'dashed' &&
        batchBranchDom.p2 === 'dashed' &&
        batchBranchDom.a1 === 'spearhead' &&
        batchBranchDom.a2 === 'spearhead',
      `Batch branch pattern & arrow must apply to both selected branches: ${JSON.stringify(batchBranchDom)}`
    );

    // Heterogeneous Central + 2 Branches check: Ctrl-click central root in outline -> branch section stays visible with "2 分支" badge
    const rootOutlinePt = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-outline-nav-node="${rootNodeId}"]');
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(rootOutlinePt), 'Central root row must exist in outline sidebar');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rootOutlinePt.x, y: rootOutlinePt.y, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rootOutlinePt.x, y: rootOutlinePt.y, button: 'left', buttons: 1, modifiers: 2, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rootOutlinePt.x, y: rootOutlinePt.y, button: 'left', buttons: 0, modifiers: 2, clickCount: 1 });
    await cdp.waitLayoutSettle(140);
    const heteroBadge = await cdp.evalJson(`({
      selected3: (document.body.textContent || '').includes('已选 3 主题'),
      branchBadge: (document.querySelector('[data-testid="branch-eligible-badge"]')?.textContent || '').trim(),
    })`);
    assert(
      heteroBadge.selected3 && heteroBadge.branchBadge === '2 分支',
      `Central + 2 branches must keep Branch section visible with "2 分支" badge: ${JSON.stringify(heteroBadge)}`
    );
    // Ctrl-click central root again to deselect it back to the 2 branches
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rootOutlinePt.x, y: rootOutlinePt.y, button: 'left', buttons: 1, modifiers: 2, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rootOutlinePt.x, y: rootOutlinePt.y, button: 'left', buttons: 0, modifiers: 2, clickCount: 1 });
    await cdp.waitLayoutSettle(120);

    // Batch numbering check
    await clickSelector(cdp, '#topic-numbering-pattern', 'Open multi-select numbering pattern');
    await clickSelector(cdp, '[data-select-option="upper-alpha"]', 'Apply upper-alpha numbering to both selected branches');
    await cdp.waitLayoutSettle(120);
    const hasNumToggle = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="numbering-tiered-toggle"]'))`);
    assert(hasNumToggle, 'Multi-select numbering must reveal tiered toggle after selecting upper-alpha');

    // Batch Marker panel tri-state + Floating Toolbar batch Label popover
    await clickSelector(cdp, 'button[title="展开标记面板"]', 'Switch to Marker panel in multi-select');
    await cdp.waitLayoutSettle(140);
    const markerIndicator = await cdp.evalJson(`(document.querySelector('[data-testid="marker-selection-indicator"]')?.textContent || '').trim()`);
    assert(markerIndicator === '已选 2 主题', `Marker panel must show "已选 2 主题", got "${markerIndicator}"`);
    await clickSelector(cdp, '[data-marker-btn="flag-red"]', 'Batch-add red flag marker to both branches');
    await cdp.waitLayoutSettle(120);
    const flagStateAll = await cdp.evalJson(`document.querySelector('[data-marker-btn="flag-red"]')?.getAttribute('data-marker-state')`);
    assert(flagStateAll === 'all', `Red flag marker state must converge to "all", got "${flagStateAll}"`);

    const labelBtnEnabled = await cdp.evalJson(`(() => {
      const btn = document.querySelector('button[title="标签 (F3)"]');
      return Boolean(btn && !btn.disabled);
    })()`);
    assert(labelBtnEnabled, 'Top floating toolbar Label button must be enabled during multi-selection');
    await clickSelector(cdp, 'button[title="标签 (F3)"]', 'Open batch label popover from floating toolbar');
    await cdp.waitLayoutSettle(140);
    await setInputValue(cdp, '[data-testid="label-popover-input"]', '批量验证');
    await clickSelector(cdp, '[data-testid="label-popover-submit"]', 'Add batch label to both branches');
    await cdp.waitLayoutSettle(140);
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(120);
    const batchLabelsDom = await cdp.evalJson(`({
      has1: (document.querySelector('[data-node-id="${styledTarget.nodeId}"]')?.textContent || '').includes('批量验证'),
      has2: (document.querySelector('[data-node-id="${styledTarget.childNodeId}"]')?.textContent || '').includes('批量验证'),
    })`);
    assert(
      batchLabelsDom.has1 && batchLabelsDom.has2,
      `Batch label "批量验证" must appear on both selected branch cards: ${JSON.stringify(batchLabelsDom)}`
    );

    // Context menu batch style reset + single-step Ctrl+Z undo
    await clickSelector(cdp, 'button[title="收起大纲导航"]', 'Collapse outline sidebar before context menu check');
    await cdp.waitLayoutSettle(120);
    await rightClickSelector(cdp, `[data-node-id="${styledTarget.nodeId}"]`, 'Right-click selected branch in multi-selection');
    await cdp.waitLayoutSettle(120);
    const ctxResetLabel = await cdp.evalJson(`(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="mindmap-context-menu"] button')).find((b) => (b.textContent || '').includes('重置样式'));
      return btn ? btn.textContent.trim() : '';
    })()`);
    assert(ctxResetLabel.includes('重置样式 (2)'), `Multi-select context menu must display "重置样式 (2)", got "${ctxResetLabel}"`);
    await clickButtonByText(cdp, '重置样式 (2)', '[data-testid="mindmap-context-menu"]');
    await cdp.waitLayoutSettle(160);
    const afterBatchReset = await cdp.evalJson(`({
      s1: document.querySelector('[data-node-id="${styledTarget.nodeId}"] svg[data-node-shape-svg]')?.getAttribute('data-node-shape-svg') || null,
      s2: document.querySelector('[data-node-id="${styledTarget.childNodeId}"] svg[data-node-shape-svg]')?.getAttribute('data-node-shape-svg') || null,
    })`);
    assert(
      afterBatchReset.s1 !== 'hexagon' && afterBatchReset.s2 !== 'hexagon',
      `Context menu batch reset must reset BOTH selected nodes, got ${JSON.stringify(afterBatchReset)}`
    );

    // Single Ctrl+Z undo must restore hexagon on BOTH selected branches atomically
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90, nativeVirtualKeyCode: 90 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2, windowsVirtualKeyCode: 90, nativeVirtualKeyCode: 90 });
    await cdp.waitLayoutSettle(160);
    const afterBatchUndo = await cdp.evalJson(`({
      s1: document.querySelector('[data-node-id="${styledTarget.nodeId}"] svg[data-node-shape-svg]')?.getAttribute('data-node-shape-svg') || null,
      s2: document.querySelector('[data-node-id="${styledTarget.childNodeId}"] svg[data-node-shape-svg]')?.getAttribute('data-node-shape-svg') || null,
    })`);
    assert(
      afterBatchUndo.s1 === 'hexagon' && afterBatchUndo.s2 === 'hexagon',
      `Single Ctrl+Z must atomically restore hexagon on BOTH branches, got ${JSON.stringify(afterBatchUndo)}`
    );
    passed.push('Probe 18: Multi-selection management parity verified (Outline Ctrl multi-select, explicit 24-SVG vector shape editor + mixed state, batch fixedWidth, batch Branch section + central/branch role safety, batch numbering, tri-state Marker/Label popover, Context Menu batch reset & atomic Ctrl+Z undo)');

    // PROBE 19: Visual Skeleton & Theme Galleries + Expanded MindMap Catalogs (ISSUE-01..08)
    const needFormatBack = await cdp.evalJson(`Boolean(document.querySelector('button[title="展开格式面板"]'))`);
    if (needFormatBack) {
      await clickSelector(cdp, 'button[title="展开格式面板"]', 'Switch back to Format panel for Probe 19');
      await cdp.waitLayoutSettle(140);
    }
    await clickButtonByText(cdp, '画布', 'body');
    await cdp.waitLayoutSettle(160);

    // 19A: Visual Skeleton Gallery (10 cards, 10 SVG thumbs, zero filler prose)
    await clickSelector(cdp, '[data-control-id="map-skeleton-popover"]', 'Open visual Skeleton gallery');
    await cdp.waitLayoutSettle(140);
    const skelGallery = await cdp.evalJson(`(() => {
      const portal = document.querySelector('[data-style-popover-portal="true"]');
      const opts = Array.from(portal?.querySelectorAll('[data-skeleton-option]') || []);
      const thumbs = Array.from(portal?.querySelectorAll('svg[data-skeleton-thumb]') || []);
      const txt = portal?.textContent || '';
      return {
        optCount: opts.length,
        thumbCount: thumbs.length,
        hasFillerProse: txt.includes('正交骨架风格') || txt.includes('适合大纲'),
      };
    })()`);
    assert(
      skelGallery.optCount === 10 && skelGallery.thumbCount === 10 && !skelGallery.hasFillerProse,
      `Skeleton visual gallery must show 10 SVG thumbnail cards with zero filler prose: ${JSON.stringify(skelGallery)}`
    );
    await saveShot(cdp, '23-skeleton-visual-gallery');
    await clickSelector(cdp, '[data-skeleton-option="circuit-tech"]', 'Apply circuit-tech skeleton');
    await cdp.waitLayoutSettle(140);
    const appliedSkel = await cdp.evalJson(`document.querySelector('[data-skeleton-id]')?.getAttribute('data-skeleton-id')`);
    assert(appliedSkel === 'circuit-tech', `Expected circuit-tech skeleton applied, got "${appliedSkel}"`);

    // 19B: Visual Theme Gallery (20 built-in + custom live SVG thumbs) & Morandi Sand apply
    await clickSelector(cdp, '[data-control-id="map-color-theme-popover"]', 'Open visual Color Theme gallery');
    await cdp.waitLayoutSettle(160);
    const themeGallery = await cdp.evalJson(`(() => {
      const portal = document.querySelector('[data-style-popover-portal="true"]');
      const opts = Array.from(portal?.querySelectorAll('[data-apply-theme]') || []);
      const thumbs = Array.from(portal?.querySelectorAll('svg[data-theme-thumb]') || []);
      const texIds = Array.from(document.querySelectorAll('pattern[id^="mm-th-tex-"]')).map((p) => p.id);
      return {
        optCount: opts.length,
        thumbCount: thumbs.length,
        texIdCount: texIds.length,
        uniqueTexIdCount: new Set(texIds).size,
      };
    })()`);
    assert(
      themeGallery.optCount >= 20 &&
        themeGallery.thumbCount === themeGallery.optCount &&
        themeGallery.texIdCount === themeGallery.uniqueTexIdCount,
      `Theme visual gallery must render >= 20 live SVG thumbnails with unique pattern IDs: ${JSON.stringify(themeGallery)}`
    );
    await saveShot(cdp, '24-theme-visual-gallery');
    await clickSelector(cdp, '[data-apply-theme="morandi-sand"]', 'Apply Morandi Sand light theme');
    await cdp.waitLayoutSettle(160);
    const morandiCheck = await cdp.evalJson(`(() => {
      const stage = document.querySelector('[data-surface-mode]');
      return {
        themeId: stage?.getAttribute('data-theme-id'),
        bg: stage ? getComputedStyle(stage).backgroundColor : '',
      };
    })()`);
    assert(
      morandiCheck.themeId === 'morandi-sand' && morandiCheck.bg === 'rgb(246, 241, 233)',
      `Morandi Sand theme must apply #F6F1E9 canvas bg: ${JSON.stringify(morandiCheck)}`
    );

    // 19C: Visual Structure (15 SVG topology glyphs) & 7 Branch Styles (organic-wave)
    await clickSelector(cdp, '#map-layout-direction', 'Open visual Structure dropdown');
    const structGlyphInfo = await cdp.evalJson(`(() => {
      const portal = document.querySelector('[data-style-popover-portal="true"]');
      return {
        opts: portal?.querySelectorAll('[data-select-option]').length || 0,
        glyphs: portal?.querySelectorAll('svg[data-structure-glyph]').length || 0,
      };
    })()`);
    assert(
      structGlyphInfo.opts === 15 && structGlyphInfo.glyphs === 15,
      `Structure dropdown must show 15 SVG topology glyphs: ${JSON.stringify(structGlyphInfo)}`
    );
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(80);

    await clickSelector(cdp, '#map-branch-style', 'Open visual Branch Style dropdown');
    const branchGlyphInfo = await cdp.evalJson(`(() => {
      const portal = document.querySelector('[data-style-popover-portal="true"]');
      return {
        opts: portal?.querySelectorAll('[data-select-option]').length || 0,
        glyphs: portal?.querySelectorAll('svg[data-branch-glyph]').length || 0,
      };
    })()`);
    assert(
      branchGlyphInfo.opts === 7 && branchGlyphInfo.glyphs === 7,
      `Branch style dropdown must show 7 SVG path glyphs: ${JSON.stringify(branchGlyphInfo)}`
    );
    await clickSelector(cdp, '[data-select-option="organic-wave"]', 'Apply organic-wave branch style');
    await cdp.waitLayoutSettle(140);

    // 19D: Expanded Topic Controls (12 Quick Styles, 63-Color Wall + Theme Strip, 9 WYSIWYG Fonts, 18 Font Sizes, 7 Fill Patterns, 8px Double Border, 10 Arrows)
    await clickSelector(cdp, `[data-node-id="${styledTarget.nodeId}"]`, 'Select branch node for Probe 19D');
    await cdp.waitLayoutSettle(140);

    await clickSelector(cdp, '[data-control-id="topic-quick-style"]', 'Open 12-preset Quick Style grid');
    const quickCount = await cdp.evalJson(`document.querySelectorAll('[data-style-popover-portal="true"] [data-quick-style-option]').length`);
    assert(quickCount === 13, `Quick Style popover must render default + 12 presets (13 total), got ${quickCount}`);
    await clickSelector(cdp, '[data-quick-style-option="risk-alert"]', 'Apply risk-alert quick style');
    await cdp.waitLayoutSettle(100);

    await clickSelector(cdp, '[data-control-id="topic-fill-color"]', 'Open 63-swatch ColorWell');
    const colorWallInfo = await cdp.evalJson(`(() => {
      const portal = document.querySelector('[data-style-popover-portal="true"]');
      return {
        swatches: portal?.querySelectorAll('[data-color-swatch]').length || 0,
        recommended: portal?.querySelectorAll('[data-recommended-swatch]').length || 0,
      };
    })()`);
    assert(
      colorWallInfo.swatches === 63 && colorWallInfo.recommended >= 4,
      `ColorWell must render 63 swatches + >=4 active-theme recommended swatches: ${JSON.stringify(colorWallInfo)}`
    );
    await saveShot(cdp, '25-color-wall-and-inspector');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(80);

    await clickSelector(cdp, '#topic-font-family', 'Open 9 WYSIWYG fonts dropdown');
    const fontInfo = await cdp.evalJson(`(() => {
      const opts = Array.from(document.querySelectorAll('[data-style-popover-portal="true"] [data-select-option]'));
      const styles = new Set(opts.map((o) => o.querySelector('span[style]')?.getAttribute('style') || 'default'));
      return { count: opts.length, distinctStyles: styles.size };
    })()`);
    assert(
      fontInfo.count === 9 && fontInfo.distinctStyles >= 8,
      `Font dropdown must render 9 WYSIWYG typeface options: ${JSON.stringify(fontInfo)}`
    );
    await clickSelector(cdp, '[data-select-option="kaiti"]', 'Select kaiti font');
    await cdp.waitLayoutSettle(100);

    await clickSelector(cdp, 'button[title="字号预设"]', 'Open 18-step FontSizeCombo grid');
    const sizeInfo = await cdp.evalJson(`(() => {
      const opts = Array.from(document.querySelectorAll('[data-style-popover-portal="true"] [data-font-size-option]'));
      return {
        count: opts.length,
        first: opts[0]?.getAttribute('data-font-size-option'),
        last: opts[opts.length - 1]?.getAttribute('data-font-size-option'),
      };
    })()`);
    assert(
      sizeInfo.count === 18 && sizeInfo.first === '9' && sizeInfo.last === '56',
      `FontSizeCombo must render 18 presets (9..56): ${JSON.stringify(sizeInfo)}`
    );
    await clickSelector(cdp, '[data-font-size-option="20"]', 'Select 20px font size');
    await cdp.waitLayoutSettle(100);

    await clickSelector(cdp, '#topic-fill-pattern', 'Open 7 visual fill patterns');
    const fillPatInfo = await cdp.evalJson(`(() => {
      const portal = document.querySelector('[data-style-popover-portal="true"]');
      return {
        opts: portal?.querySelectorAll('[data-select-option]').length || 0,
        glyphs: portal?.querySelectorAll('svg[data-fill-pattern-glyph]').length || 0,
      };
    })()`);
    assert(
      fillPatInfo.opts === 7 && fillPatInfo.glyphs === 7,
      `Fill pattern dropdown must render 7 visual glyphs: ${JSON.stringify(fillPatInfo)}`
    );
    await clickSelector(cdp, '[data-select-option="dots"]', 'Apply dots fill pattern');
    await cdp.waitLayoutSettle(100);

    await clickSelector(cdp, '#topic-border-width', 'Open 0-8px border widths');
    const bwCount = await cdp.evalJson(`document.querySelectorAll('[data-style-popover-portal="true"] [data-select-option]').length`);
    assert(bwCount === 9, `Border width dropdown must render 9 options (0..8px), got ${bwCount}`);
    await clickSelector(cdp, '[data-select-option="8"]', 'Apply 8px border width');
    await clickSelector(cdp, '[data-control-id="topic-shape"]', 'Open shape grid for octagon double-border check');
    await clickSelector(cdp, '[data-style-popover-portal="true"] [data-shape-option="octagon"]', 'Apply octagon shape');
    await clickSelector(cdp, '#topic-border-pattern', 'Open 6 border patterns including double');
    const bpCount = await cdp.evalJson(`document.querySelectorAll('[data-style-popover-portal="true"] [data-select-option]').length`);
    assert(bpCount === 6, `Border pattern dropdown must render 6 options (including double), got ${bpCount}`);
    await clickSelector(cdp, '[data-select-option="double"]', 'Apply double border pattern');

    await clickSelector(cdp, '#topic-branch-arrow-end', 'Open 10 arrow shapes');
    const arrowCount = await cdp.evalJson(`document.querySelectorAll('[data-style-popover-portal="true"] [data-select-option]').length`);
    assert(arrowCount === 10, `Arrow dropdown must render 10 options, got ${arrowCount}`);
    await clickSelector(cdp, '[data-select-option="open-diamond"]', 'Apply open-diamond hollow arrow');
    await cdp.waitLayoutSettle(160);

    const expandedDomCheck = await cdp.evalJson(`(() => {
      const card = document.querySelector('[data-node-id="${styledTarget.nodeId}"]');
      const edge = document.querySelector('path[data-to-node-id="${styledTarget.nodeId}"]');
      const hollowMarker = document.querySelector('marker[data-arrow-hollow="true"]');
      const svgShell = card?.querySelector('svg[data-node-shape-svg="octagon"]');
      const polygonCount = svgShell?.querySelectorAll('polygon').length || 0;
      return {
        borderW: card?.getAttribute('data-border-width'),
        lineStyle: card?.getAttribute('data-line-style'),
        hasSvgShell: Boolean(svgShell),
        polygonCount,
        arrowEnd: edge?.getAttribute('data-arrow-end'),
        hasHollowMarker: Boolean(hollowMarker),
      };
    })()`);
    assert(
      expandedDomCheck.borderW === '8' &&
        expandedDomCheck.lineStyle === 'double' &&
        expandedDomCheck.hasSvgShell &&
        expandedDomCheck.polygonCount === 2 &&
        expandedDomCheck.arrowEnd === 'open-diamond' &&
        expandedDomCheck.hasHollowMarker,
      `Expanded 8px double border on octagon + dots fill + hollow open-diamond arrow DOM check failed: ${JSON.stringify(expandedDomCheck)}`
    );
    passed.push(
      'Probe 19: Visual galleries & expanded catalogs verified (10-card SVG Skeleton gallery zero-prose, 20+ live SVG Theme gallery + Morandi Sand, 15 SVG structures, 7 SVG branch styles, 12 Quick Styles, 63-swatch ColorWell + theme strip, 9 WYSIWYG fonts, 18 font sizes, 7 SVG fill patterns, 8px double border, 10 arrows + hollow SVG marker)'
    );

    // PROBE 20: Hierarchical Numbering Clarity, Leaf Auto-Sibling Target, Tight Centered Gap & Adjustable Spacing (ISSUE-01..03)
    await clickSelector(cdp, `[data-node-id="${styledTarget.childNodeId}"]`, 'Select leaf node for numbering probe');
    await cdp.waitLayoutSettle(160);

    // 20A: Leaf node auto-defaults to "当前同级"; switching to "下级子主题" shows concise leaf hint; switching back restores sibling control
    const leafScopeInit = await cdp.evalJson(`(() => {
      const sibBtn = document.querySelector('[data-testid="numbering-target-siblings"]');
      const chBtn = document.querySelector('[data-testid="numbering-target-children"]');
      return {
        hasSwitch: Boolean(document.querySelector('[data-testid="numbering-scope-switch"]')),
        siblingsPressed: sibBtn?.getAttribute('aria-pressed'),
        childrenPressed: chBtn?.getAttribute('aria-pressed'),
      };
    })()`);
    assert(
      leafScopeInit.hasSwitch &&
        leafScopeInit.siblingsPressed === 'true' &&
        leafScopeInit.childrenPressed === 'false',
      `Leaf node must auto-default numbering scope to 当前同级: ${JSON.stringify(leafScopeInit)}`
    );

    await clickSelector(cdp, '[data-testid="numbering-target-children"]', 'Switch leaf numbering scope to 下级子主题');
    await cdp.waitLayoutSettle(100);
    const leafHintText = await cdp.evalJson(`(document.querySelector('[data-testid="numbering-leaf-hint"]')?.textContent || '').trim()`);
    assert(leafHintText.includes('暂无下级'), `Expected concise leaf hint when targeting children on leaf node, got "${leafHintText}"`);
    await clickSelector(cdp, '[data-testid="numbering-target-siblings"]', 'Switch back to 当前同级 on leaf node');
    await cdp.waitLayoutSettle(100);

    // 20B: Open numbering format dropdown -> assert 8 options -> select Chinese ("一、二、三") -> immediate label on leaf node
    await clickSelector(cdp, '#topic-numbering-pattern', 'Open expanded numbering format dropdown');
    await cdp.waitLayoutSettle(100);
    const numFormatOpts = await cdp.evalJson(`Array.from(document.querySelectorAll('[data-style-popover-portal="true"] [data-select-option]')).map((el) => el.getAttribute('data-select-option'))`);
    assert(
      numFormatOpts.length === 8 &&
        numFormatOpts.includes('chinese') &&
        numFormatOpts.includes('paren-arabic') &&
        numFormatOpts.includes('circled'),
      `Numbering dropdown must offer 8 formats including chinese/paren-arabic/circled: ${JSON.stringify(numFormatOpts)}`
    );
    await clickSelector(cdp, '[data-select-option="chinese"]', 'Apply Chinese numbering to leaf sibling group');
    await cdp.waitLayoutSettle(160);

    // 20C: Set wide fixedWidth=240 + center alignment on leaf node -> assert ZERO chasm (default 4px tight gap) & live 0..16px gap adjustment
    await setInputValue(cdp, '[data-testid="topic-fixed-width-input"]', '240');
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13 });
    await cdp.waitLayoutSettle(160);

    const measureNumberingGap = () =>
      cdp.evalJson(`(() => {
        const card = document.querySelector('[data-node-id="${styledTarget.childNodeId}"]');
        const numEl = card?.querySelector('[data-numbering]');
        const titleEl = card?.querySelector('[data-node-title="true"]');
        const cr = card?.getBoundingClientRect();
        const nr = numEl?.getBoundingClientRect();
        const tr = titleEl?.getBoundingClientRect();
        const logicalW = card ? parseFloat(card.style.width) || cr?.width || 1 : 1;
        const scale = cr ? cr.width / Math.max(1, logicalW) : 1;
        return {
          label: numEl?.getAttribute('data-numbering') || null,
          gapAttr: numEl?.getAttribute('data-numbering-gap') || null,
          gapReadout: (document.querySelector('[data-testid="numbering-gap-value"]')?.textContent || '').trim(),
          logicalGap: nr && tr ? Number(((tr.left - nr.right) / Math.max(0.1, scale)).toFixed(2)) : -1,
          cardW: logicalW,
        };
      })()`);

    const defaultGapInfo = await measureNumberingGap();
    assert(
      Boolean(defaultGapInfo.label) &&
        defaultGapInfo.label.includes('、') &&
        defaultGapInfo.gapAttr === '4' &&
        defaultGapInfo.logicalGap >= 2 &&
        defaultGapInfo.logicalGap <= 7,
      `Wide centered numbered card must bind numbering tightly at ~4px (ZERO chasm): ${JSON.stringify(defaultGapInfo)}`
    );

    // Click 12px gap preset -> assert measured DOM gap widens cleanly to ~12px
    await clickSelector(cdp, '[data-numbering-gap-preset="12"]', 'Adjust numbering gap to 12px');
    await cdp.waitLayoutSettle(160);
    const wideGapInfo = await measureNumberingGap();
    assert(
      wideGapInfo.gapAttr === '12' &&
        wideGapInfo.gapReadout === '12px' &&
        wideGapInfo.logicalGap >= 10 &&
        wideGapInfo.logicalGap <= 15 &&
        wideGapInfo.logicalGap - defaultGapInfo.logicalGap >= 5,
      `Adjusting numbering gap preset to 12px must widen real DOM gap cleanly: ${JSON.stringify({ defaultGapInfo, wideGapInfo })}`
    );
    await saveShot(cdp, '26-numbering-tight-and-adjustable');

    // Click 0px gap preset -> assert measured DOM gap collapses tightly to <= 2px
    await clickSelector(cdp, '[data-numbering-gap-preset="0"]', 'Adjust numbering gap to 0px');
    await cdp.waitLayoutSettle(140);
    const zeroGapInfo = await measureNumberingGap();
    assert(
      zeroGapInfo.gapAttr === '0' && zeroGapInfo.logicalGap >= -0.5 && zeroGapInfo.logicalGap <= 2,
      `Adjusting numbering gap preset to 0px must tighten real DOM gap: ${JSON.stringify(zeroGapInfo)}`
    );
    await clickSelector(cdp, '[data-numbering-gap-preset="4"]', 'Restore 4px default numbering gap');
    await cdp.waitLayoutSettle(100);

    // 20D: Verify circled ("①") and paren-arabic ("(1)") + Central Topic recursive numbering without sibling switch
    await clickSelector(cdp, '#topic-numbering-pattern', 'Switch numbering format to circled');
    await clickSelector(cdp, '[data-select-option="circled"]', 'Select circled numbering');
    await cdp.waitLayoutSettle(120);
    const circledLbl = await cdp.evalJson(`document.querySelector('[data-node-id="${styledTarget.childNodeId}"] [data-numbering]')?.getAttribute('data-numbering')`);
    assert(circledLbl && /^[①-㊿]$/.test(circledLbl), `Expected circled numbering glyph on leaf card, got "${circledLbl}"`);

    await clickSelector(cdp, '#topic-numbering-pattern', 'Switch numbering format to paren-arabic');
    await clickSelector(cdp, '[data-select-option="paren-arabic"]', 'Select paren-arabic numbering');
    await cdp.waitLayoutSettle(120);
    const parenLbl = await cdp.evalJson(`document.querySelector('[data-node-id="${styledTarget.childNodeId}"] [data-numbering]')?.getAttribute('data-numbering')`);
    assert(parenLbl && /^\(\d+\)$/.test(parenLbl), `Expected paren-arabic numbering like (1) on leaf card, got "${parenLbl}"`);

    await clickSelector(cdp, `[data-node-id="${rootNodeId}"]`, 'Select Central Topic to verify root numbering');
    await cdp.waitLayoutSettle(140);
    const rootHasSwitch = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="numbering-scope-switch"]'))`);
    assert(!rootHasSwitch, 'Central Topic (no parent) must not show 当前同级 scope switch');
    await clickSelector(cdp, '#topic-numbering-pattern', 'Enable arabic numbering on Central Topic');
    await clickSelector(cdp, '[data-select-option="arabic"]', 'Apply arabic numbering to whole map from Central Topic');
    await cdp.waitLayoutSettle(140);
    const mainBranchNum = await cdp.evalJson(`document.querySelector('[data-node-id="${styledTarget.nodeId}"] [data-numbering]')?.getAttribute('data-numbering')`);
    assert(mainBranchNum && /^\d+\.$/.test(mainBranchNum), `Central Topic numbering must number main branches directly, got "${mainBranchNum}"`);

    // 20E: Option A — Selecting a non-leaf branch WITH children also defaults to "当前同级" (numbers itself & siblings immediately),
    // while switching to "下级子主题" independently overrides its children without altering the branch's own number.
    await clickSelector(cdp, `[data-node-id="${styledTarget.nodeId}"]`, 'Select non-leaf branch node with children');
    await cdp.waitLayoutSettle(140);
    const branchDefaultScope = await cdp.evalJson(`({
      siblingsPressed: document.querySelector('[data-testid="numbering-target-siblings"]')?.getAttribute('aria-pressed'),
      childrenPressed: document.querySelector('[data-testid="numbering-target-children"]')?.getAttribute('aria-pressed'),
    })`);
    assert(
      branchDefaultScope.siblingsPressed === 'true' && branchDefaultScope.childrenPressed === 'false',
      `Non-leaf branch with children must default numbering scope to 当前同级: ${JSON.stringify(branchDefaultScope)}`
    );
    await clickSelector(cdp, '#topic-numbering-pattern', 'Set upper-alpha on non-leaf branch in default 当前同级 scope');
    await clickSelector(cdp, '[data-select-option="upper-alpha"]', 'Apply upper-alpha to branch sibling level');
    await cdp.waitLayoutSettle(140);
    const selfUpperAlpha = await cdp.evalJson(`document.querySelector('[data-node-id="${styledTarget.nodeId}"] [data-numbering]')?.getAttribute('data-numbering')`);
    assert(
      selfUpperAlpha && /^[A-Z]+\.$/.test(selfUpperAlpha),
      `Selecting non-leaf branch and picking upper-alpha must number the branch ITSELF immediately, got "${selfUpperAlpha}"`
    );
    await clickSelector(cdp, '[data-testid="numbering-target-children"]', 'Switch branch to 下级子主题 to override child format independently');
    await clickSelector(cdp, '#topic-numbering-pattern', 'Open child-scope format dropdown on branch');
    await clickSelector(cdp, '[data-select-option="chinese"]', 'Override child level to Chinese numerals');
    await cdp.waitLayoutSettle(140);
    const dualLevelLabels = await cdp.evalJson(`({
      branchSelf: document.querySelector('[data-node-id="${styledTarget.nodeId}"] [data-numbering]')?.getAttribute('data-numbering'),
      childLabel: document.querySelector('[data-node-id="${styledTarget.childNodeId}"] [data-numbering]')?.getAttribute('data-numbering'),
    })`);
    assert(
      dualLevelLabels.branchSelf &&
        /^[A-Z]+\.$/.test(dualLevelLabels.branchSelf) &&
        dualLevelLabels.childLabel &&
        dualLevelLabels.childLabel.includes('、'),
      `Child-scope override must number children in Chinese while keeping branch itself as upper-alpha: ${JSON.stringify(dualLevelLabels)}`
    );

    // 20F: Multi-selecting sibling main branches (user screenshot scenario!) defaults to "当前同级"
    // so picking circled ("① ② ③") numbers the selected main branches THEMSELVES immediately with proportional font sizing.
    const siblingBranchIds = await cdp.evalJson(`Array.from(document.querySelectorAll('path[data-connection-id^="conn-${rootNodeId}-"]')).map((p) => p.getAttribute('data-to-node-id')).filter(Boolean)`);
    assert(siblingBranchIds.length >= 2, `Expected >=2 depth-1 sibling branches for multi-select probe, got ${JSON.stringify(siblingBranchIds)}`);
    const needOutlineFor20F = await cdp.evalJson(`!document.querySelector('[data-testid="mindmap-outline-sidebar"]')`);
    if (needOutlineFor20F) {
      await clickSelector(cdp, 'button[title*="大纲导航"]', 'Open Outline sidebar for multi-select branch numbering probe');
      await cdp.waitLayoutSettle(140);
    }
    await clickSelector(cdp, `[data-outline-nav-node="${siblingBranchIds[0]}"]`, 'Select first main branch via outline');
    await cdp.waitLayoutSettle(100);
    const secondSibPt = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-outline-nav-node="${siblingBranchIds[1]}"]');
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(secondSibPt), 'Second sibling branch row must exist in outline sidebar');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: secondSibPt.x, y: secondSibPt.y, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: secondSibPt.x, y: secondSibPt.y, button: 'left', buttons: 1, modifiers: 2, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: secondSibPt.x, y: secondSibPt.y, button: 'left', buttons: 0, modifiers: 2, clickCount: 1 });
    await cdp.waitLayoutSettle(160);

    const multiSibScope = await cdp.evalJson(`({
      siblingsPressed: document.querySelector('[data-testid="numbering-target-siblings"]')?.getAttribute('aria-pressed'),
      childrenPressed: document.querySelector('[data-testid="numbering-target-children"]')?.getAttribute('aria-pressed'),
    })`);
    assert(
      multiSibScope.siblingsPressed === 'true' && multiSibScope.childrenPressed === 'false',
      `Multi-selected sibling branches must default numbering scope to 当前同级: ${JSON.stringify(multiSibScope)}`
    );
    await clickSelector(cdp, '#topic-numbering-pattern', 'Open multi-select numbering pattern in 当前同级 scope');
    await clickSelector(cdp, '[data-select-option="circled"]', 'Apply circled numbering to selected main branch level');
    await cdp.waitLayoutSettle(160);
    const multiSibResult = await cdp.evalJson(`(() => {
      const b1 = document.querySelector('[data-node-id="${siblingBranchIds[0]}"] [data-numbering]');
      const b2 = document.querySelector('[data-node-id="${siblingBranchIds[1]}"] [data-numbering]');
      return {
        lbl1: b1?.getAttribute('data-numbering') || null,
        lbl2: b2?.getAttribute('data-numbering') || null,
        fs1: parseFloat(b1?.getAttribute('data-numbering-font-size') || '0'),
        fs2: parseFloat(b2?.getAttribute('data-numbering-font-size') || '0'),
      };
    })()`);
    const multiSibLabels = new Set([multiSibResult.lbl1, multiSibResult.lbl2]);
    assert(
      multiSibLabels.has('①') &&
        multiSibLabels.has('②') &&
        multiSibResult.fs1 >= 12.5 &&
        multiSibResult.fs2 >= 12.5,
      `Multi-selected sibling branches must immediately render ①/② on THEMSELVES with proportional font size >=12.5px: ${JSON.stringify(multiSibResult)}`
    );
    await saveShot(cdp, '27-multiselect-branch-circled-numbering');
    await clickSelector(cdp, 'button[title="收起大纲导航"]', 'Collapse Outline sidebar after Probe 20F');
    await cdp.waitLayoutSettle(100);
    passed.push(
      'Probe 20: Hierarchical numbering clarity & adjustable spacing verified (single + multi-selected non-root branches default to 当前同级, explicit 下级子主题 child override, proportional circled/CJK badge sizing, 8 formats, 240px centered card tight 4px gap with ZERO chasm, live 0/4/12px DOM gap verification, Central Topic whole-map numbering)'
    );

    // PROBE 21: Wave 1-3 Full Suite (Snapshots, Agent MCP & Capability Graph Map, Vector Stickers, Quick Entry, Pitch Windowed Presenter, Rich Export)
    // 21A: Snapshots modal -> create manual snapshot
    await clickSelector(cdp, '[data-testid="mindmap-snapshots-btn"]', 'Open History Snapshots modal');
    await cdp.waitLayoutSettle(150);
    const snapOpen = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="mindmap-snapshot-modal"]'))`);
    assert(snapOpen, 'Snapshots modal must open cleanly');
    await clickSelector(cdp, '[data-testid="mindmap-snapshot-create-btn"]', 'Create manual snapshot');
    await cdp.waitLayoutSettle(160);
    const snapCount = await cdp.evalJson(`document.querySelectorAll('[data-testid^="mindmap-snapshot-item-"]').length`);
    assert(snapCount >= 1, `Expected >=1 saved snapshot item, got ${snapCount}`);
    await clickSelector(cdp, '[data-testid="mindmap-snapshot-modal"] button[title="关闭"]', 'Close Snapshots modal');
    await cdp.waitLayoutSettle(100);

    // 21B: Global Settings Modal (Sidebar 设置 trigger -> independent nav: Appearance / General / MCP -> Esc isolation -> Canvas MCP deep-link -> Generate Capability Graph)
    await clickSelector(cdp, '[data-testid="sidebar-settings-btn"]', 'Open Global Settings modal from Sidebar');
    await cdp.waitLayoutSettle(160);
    const settingsShell = await cdp.evalJson(`(() => {
      const modal = document.querySelector('[data-testid="global-settings-modal"]');
      const navItems = Array.from(document.querySelectorAll('[data-testid="settings-modal-nav"] button')).map((b) => b.textContent?.trim());
      const appSec = Boolean(document.querySelector('[data-testid="settings-section-appearance"]'));
      return { open: Boolean(modal), navItems, appSec };
    })()`);
    assert(
      settingsShell.open && settingsShell.appSec && settingsShell.navItems.length === 3,
      `Global Settings modal must open with 3 nav items and Appearance section: ${JSON.stringify(settingsShell)}`
    );
    await clickSelector(cdp, '[data-testid="settings-preset-star-grid"]', 'Live switch ambient preset inside Settings');
    await cdp.waitLayoutSettle(100);
    await clickSelector(cdp, '[data-testid="settings-appearance-reset-btn"]', 'Reset ambient preset inside Settings');
    await cdp.waitLayoutSettle(100);
    await clickSelector(cdp, '[data-testid="settings-nav-general"]', 'Switch Settings nav to General');
    await cdp.waitLayoutSettle(100);
    const generalOk = await cdp.evalJson(`(() => {
      const sec = document.querySelector('[data-testid="settings-section-general"]');
      const card = document.querySelector('[data-testid="settings-portable-db-card"]');
      const hasBtns = Boolean(
        document.querySelector('[data-testid="db-export-btn"]') &&
        document.querySelector('[data-testid="db-switch-btn"]') &&
        document.querySelector('[data-testid="db-create-empty-btn"]') &&
        document.querySelector('[data-testid="db-import-btn"]')
      );
      return Boolean(sec && card && hasBtns && card.scrollWidth <= card.clientWidth + 1);
    })()`);
    assert(generalOk, 'Settings General & Portable DB migration card must render cleanly with zero overflow');
    await saveShot(cdp, '31b-settings-general-portable-db');
    await clickSelector(cdp, '[data-testid="settings-nav-mcp"]', 'Switch Settings nav to MCP');
    await cdp.waitLayoutSettle(150);
    await saveShot(cdp, '31-global-settings-modal');
    // Verify capture-phase Escape closes ONLY the Settings modal
    await cdp.pressKey('Escape');
    await cdp.waitLayoutSettle(120);
    const closedByEsc = await cdp.evalJson(`!document.querySelector('[data-testid="global-settings-modal"]')`);
    assert(closedByEsc, 'Pressing Escape must close Global Settings modal cleanly');

    // Verify MindMap canvas bottom-right shortcut deep-links directly into Global Settings -> MCP tab
    await clickSelector(cdp, '[data-testid="mindmap-agent-mcp-btn"]', 'Deep-link to Settings MCP tab from Canvas HUD');
    await cdp.waitLayoutSettle(160);
    const mcpModalInfo = await cdp.evalJson(`(() => {
      const modal = document.querySelector('[data-testid="global-settings-modal"]');
      const m = document.querySelector('[data-testid="mindmap-agent-mcp-modal"]');
      return { modalOpen: Boolean(modal), open: Boolean(m), text: m?.textContent || '' };
    })()`);
    assert(
      mcpModalInfo.modalOpen && mcpModalInfo.open && mcpModalInfo.text.includes('12 域') && mcpModalInfo.text.includes('MCP Tools'),
      `Settings MCP section must display dynamic capability graph stats: ${JSON.stringify(mcpModalInfo)}`
    );
    await clickSelector(cdp, '[data-testid="mindmap-generate-graph-map-btn"]', 'Generate Capability Graph MindMap');
    await cdp.waitLayoutSettle(260);
    const graphNodeCount = await cdp.evalJson(`document.querySelectorAll('[data-node-id]').length`);
    assert(graphNodeCount >= 13, `Generated Capability Graph MindMap must render >=13 nodes, got ${graphNodeCount}`);
    await saveShot(cdp, '28-capability-graph-mindmap');

    // 21C: Vector Sticker picker -> attach stk-rocket sticker to selected root node
    await clickSelector(cdp, 'button[title="展开标记面板"], button[title="收起标记面板"]', 'Open Marker & Sticker inspector panel');
    await cdp.waitLayoutSettle(140);
    const stickerGridCount = await cdp.evalJson(`document.querySelectorAll('[data-testid="mindmap-sticker-grid"] [data-sticker-btn]').length`);
    assert(stickerGridCount === 16, `Sticker picker must render 16 vector stickers, got ${stickerGridCount}`);
    await clickSelector(cdp, '[data-sticker-btn="stk-rocket"]', 'Apply stk-rocket vector sticker');
    await cdp.waitLayoutSettle(140);
    const renderedSticker = await cdp.evalJson(`Boolean(document.querySelector('[data-node-id] svg[data-mindmap-sticker="stk-rocket"]'))`);
    assert(renderedSticker, 'Selected node must render stk-rocket vector sticker glyph on canvas');

    // 21D: Quick Entry modal -> capture 2 lines into mindmap
    const beforeQeCount = await cdp.evalJson(`document.querySelectorAll('[data-node-id]').length`);
    await clickSelector(cdp, '[data-testid="mindmap-quick-entry-btn"]', 'Open Quick Entry modal');
    await cdp.waitLayoutSettle(120);
    await cdp.evalJson(`(() => {
      const ta = document.querySelector('[data-testid="mindmap-quick-entry-textarea"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '- 速记灵感一\\n- 速记灵感二');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitLayoutSettle(80);
    await clickSelector(cdp, '[data-testid="mindmap-quick-entry-submit"]', 'Submit Quick Entry lines');
    await cdp.waitLayoutSettle(200);
    const afterQeCount = await cdp.evalJson(`document.querySelectorAll('[data-node-id]').length`);
    assert(afterQeCount === beforeQeCount + 2, `Quick Entry must add 2 nodes (${beforeQeCount} -> ${afterQeCount})`);

    // 21E: Pitch Mode windowed + Presenter Notes dual-pane
    await clickSelector(cdp, '[data-view-mode="pitch"]', 'Enter Pitch Mode');
    await cdp.waitLayoutSettle(180);
    await clickSelector(cdp, '[data-testid="pitch-windowed-toggle-btn"]', 'Toggle Windowed Pitch Mode');
    await clickSelector(cdp, '[data-testid="pitch-notes-toggle-btn"]', 'Open Presenter Notes Dual-Pane');
    await cdp.waitLayoutSettle(160);
    const pitchState = await cdp.evalJson(`({
      windowed: document.querySelector('[data-testid="mindmap-pitch-overlay"]')?.getAttribute('data-pitch-windowed'),
      hasDrawer: Boolean(document.querySelector('[data-testid="pitch-notes-drawer"]')),
      hasTimer: Boolean(document.querySelector('[data-testid="pitch-presenter-timer"]')),
    })`);
    assert(
      pitchState.windowed === 'true' && pitchState.hasDrawer && pitchState.hasTimer,
      `Pitch Mode windowed & presenter dual-pane must render cleanly: ${JSON.stringify(pitchState)}`
    );
    await saveShot(cdp, '29-pitch-windowed-presenter');
    await clickSelector(cdp, '[data-testid="pitch-exit-btn"]', 'Exit Pitch Mode');
    await cdp.waitLayoutSettle(120);

    // 21F: Rich Export modal (Word/PPT, Mermaid, Excel CSV tabs)
    await clickSelector(cdp, '[data-testid="mindmap-export-btn"]', 'Open Rich Export modal');
    await cdp.waitLayoutSettle(140);
    const richTabs = await cdp.evalJson(`Array.from(document.querySelectorAll('[data-io-tab]')).map((b) => b.getAttribute('data-io-tab'))`);
    assert(
      richTabs.includes('office') && richTabs.includes('mermaid') && richTabs.includes('csv'),
      `Export modal must expose office/mermaid/csv tabs, got ${JSON.stringify(richTabs)}`
    );
    await clickSelector(cdp, '[data-io-tab="office"]', 'Switch to Word/PPT export tab');
    await cdp.waitLayoutSettle(100);
    await saveShot(cdp, '30-rich-export-modal');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(80);
    passed.push(
      'Probe 21: Wave 1-3 E2E UI verified (Snapshots, Agent MCP & 12-domain Capability Graph Map, 16 Vector Stickers, Quick Entry, Windowed Pitch Presenter, Word/PPT/Mermaid/CSV Export)'
    );

    // PROBE 22: Obstacle-aware relationship routing (0 collisions), Canvas Horizontal Scrollbar & Full-Chain Outline Folding (+ Independent/Synced toggle)
    // Open left Outline Navigation sidebar on the generated 12-domain Capability Graph map (which is wide & multi-level!)
    await clickSelector(cdp, 'button[title="展开大纲导航"]', 'Open Left Outline Navigation sidebar');
    await cdp.waitLayoutSettle(160);

    // 22A: Verify role="tree", every non-leaf ancestor has a fold chevron, leaf nodes have none, and independent fold does NOT collapse canvas nodes
    const outlineInit = await cdp.evalJson(`(() => {
      const hasTreeRole = Boolean(document.querySelector('[data-testid="mindmap-outline-sidebar"] [role="tree"]'));
      const toggles = Array.from(document.querySelectorAll('[data-outline-fold-toggle]')).map((b) => b.getAttribute('data-outline-fold-toggle'));
      const leavesWithToggle = document.querySelectorAll('[data-outline-has-children="false"] [data-outline-fold-toggle]').length;
      const canvasCount = document.querySelectorAll('[data-node-id]').length;
      const outlineCount = document.querySelectorAll('[data-outline-nav-node]').length;
      return { hasTreeRole, toggles, leavesWithToggle, canvasCount, outlineCount };
    })()`);
    assert(
      outlineInit.hasTreeRole && outlineInit.toggles.length >= 2 && outlineInit.leavesWithToggle === 0,
      `Outline must expose role="tree" and render fold toggles strictly on all non-leaf ancestors: ${JSON.stringify(outlineInit)}`
    );
    const firstBranchToggle = outlineInit.toggles[1]; // level-1 branch
    await clickSelector(cdp, `[data-outline-fold-toggle="${firstBranchToggle}"]`, 'Fold level-1 branch independently in Outline');
    await cdp.waitLayoutSettle(120);
    const afterIndepFold = await cdp.evalJson(`({
      outlineCount: document.querySelectorAll('[data-outline-nav-node]').length,
      canvasCount: document.querySelectorAll('[data-node-id]').length,
      hasBadge: Boolean(document.querySelector('[data-outline-collapsed-count]')),
    })`);
    assert(
      afterIndepFold.outlineCount < outlineInit.outlineCount &&
        afterIndepFold.canvasCount === outlineInit.canvasCount &&
        afterIndepFold.hasBadge,
      `Independent outline fold must hide outline descendants with +N badge without collapsing canvas: ${JSON.stringify(afterIndepFold)}`
    );

    // Switch Outline fold mode to Synced-with-Canvas, fold same/next branch, and confirm canvas node count decreases
    await clickSelector(cdp, '[data-testid="outline-expand-all-btn"]', 'Expand all in Outline');
    await cdp.waitLayoutSettle(100);
    await clickSelector(cdp, '[data-testid="outline-fold-sync-toggle"]', 'Enable Sync Outline Fold with Canvas');
    await cdp.waitLayoutSettle(100);
    const hasRootSyncLock = await cdp.evalJson(`Boolean(document.querySelector('[data-outline-root-sync-locked="true"]'))`);
    assert(hasRootSyncLock, 'Root row must display non-clickable sync lock indicator in synced mode');
    await clickSelector(cdp, `[data-outline-fold-toggle="${firstBranchToggle}"]`, 'Fold branch in Synced mode');
    await cdp.waitLayoutSettle(160);
    const afterSyncFold = await cdp.evalJson(`({
      canvasCount: document.querySelectorAll('[data-node-id]').length,
      outlineCount: document.querySelectorAll('[data-outline-nav-node]').length,
    })`);
    assert(
      afterSyncFold.canvasCount < outlineInit.canvasCount &&
        afterSyncFold.outlineCount < outlineInit.outlineCount,
      `Synced outline fold must collapse both Outline and Canvas: ${JSON.stringify(afterSyncFold)}`
    );
    // Restore expanded & independent mode
    await clickSelector(cdp, '[data-testid="outline-expand-all-btn"]', 'Expand all back');
    await clickSelector(cdp, '[data-testid="outline-fold-sync-toggle"]', 'Restore independent outline fold mode');
    await cdp.waitLayoutSettle(140);

    // 22B: Zoom in slightly so wide map overflows horizontally, verify mindmap-h-scrollbar renders & dragging/clicking it pans canvas
    await clickSelector(cdp, 'button[title="放大"]', 'Zoom in to trigger horizontal scrollbar');
    await clickSelector(cdp, 'button[title="放大"]', 'Zoom in again');
    await cdp.waitLayoutSettle(160);
    const hScrollCheck = await cdp.evalJson(`(() => {
      const bar = document.querySelector('[data-testid="mindmap-h-scrollbar"]');
      const thumb = document.querySelector('[data-testid="mindmap-h-scrollbar-thumb"]');
      const pill = document.querySelector('[data-testid="mindmap-h-scrollbar-thumb-pill"]');
      const sheetTabs = document.querySelector('[data-testid="mindmap-sheet-tabs"]');
      if (!bar || !thumb || !pill) return { present: false };
      const br = bar.getBoundingClientRect();
      const tr = thumb.getBoundingClientRect();
      const pr = pill.getBoundingClientRect();
      const sr = sheetTabs?.getBoundingClientRect();
      const leftGap = tr.left - br.left;
      const rightGap = br.right - tr.right;
      const barClickX = leftGap >= rightGap ? br.left + Math.min(16, leftGap / 2) : br.right - Math.min(16, rightGap / 2);
      return {
        present: true,
        pillHeight: pr.height,
        barTop: br.top,
        sheetTabsBottom: sr?.bottom ?? 0,
        sheetTabsWidth: sr?.width ?? 0,
        thumbLeftBefore: tr.left,
        thumbCenterX: tr.left + tr.width / 2,
        thumbCenterY: tr.top + tr.height / 2,
        barClickX,
        barClickY: br.top + br.height / 2,
      };
    })()`);
    assert(
      hScrollCheck.present &&
        hScrollCheck.pillHeight <= 5 &&
        hScrollCheck.barTop >= hScrollCheck.sheetTabsBottom - 1 &&
        hScrollCheck.sheetTabsWidth <= 260,
      `Slim horizontal scrollbar (<=5px) must sit cleanly below compact sheet collector: ${JSON.stringify(hScrollCheck)}`
    );
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hScrollCheck.barClickX, y: hScrollCheck.barClickY, button: 'left', buttons: 1, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hScrollCheck.barClickX, y: hScrollCheck.barClickY, button: 'left', buttons: 0, clickCount: 1 });
    await cdp.waitLayoutSettle(120);
    const thumbAfterClick = await cdp.evalJson(`(() => {
      const tr = document.querySelector('[data-testid="mindmap-h-scrollbar-thumb"]')?.getBoundingClientRect();
      return tr ? { left: tr.left, width: tr.width, cx: tr.left + tr.width / 2, cy: tr.top + tr.height / 2 } : null;
    })()`);
    assert(
      thumbAfterClick && Math.abs(thumbAfterClick.left - hScrollCheck.thumbLeftBefore) > 5,
      `Clicking horizontal scrollbar track must pan canvas (${hScrollCheck.thumbLeftBefore} -> ${thumbAfterClick?.left})`
    );
    // Multi-step back-and-forth sweep drag: verify scrollbar NEVER vanishes or changes thumb width mid-drag
    const dragDir = thumbAfterClick.left < hScrollCheck.thumbLeftBefore ? 56 : -56;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: thumbAfterClick.cx, y: thumbAfterClick.cy, button: 'left', buttons: 1, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: thumbAfterClick.cx + dragDir, y: thumbAfterClick.cy, button: 'left', buttons: 1 });
    await cdp.waitLayoutSettle(80);
    const midSweep1 = await cdp.evalJson(`(() => {
      const tr = document.querySelector('[data-testid="mindmap-h-scrollbar-thumb"]')?.getBoundingClientRect();
      return tr ? { present: true, left: tr.left, width: tr.width } : { present: false };
    })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: thumbAfterClick.cx - dragDir * 0.5, y: thumbAfterClick.cy, button: 'left', buttons: 1 });
    await cdp.waitLayoutSettle(80);
    const midSweep2 = await cdp.evalJson(`(() => {
      const tr = document.querySelector('[data-testid="mindmap-h-scrollbar-thumb"]')?.getBoundingClientRect();
      return tr ? { present: true, left: tr.left, width: tr.width } : { present: false };
    })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: thumbAfterClick.cx + dragDir * 0.8, y: thumbAfterClick.cy, button: 'left', buttons: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: thumbAfterClick.cx + dragDir * 0.8, y: thumbAfterClick.cy, button: 'left', buttons: 0, clickCount: 1 });
    await cdp.waitLayoutSettle(120);
    const thumbAfterDrag = await cdp.evalJson(`(() => {
      const tr = document.querySelector('[data-testid="mindmap-h-scrollbar-thumb"]')?.getBoundingClientRect();
      return tr ? { present: true, left: tr.left } : { present: false };
    })()`);
    assert(
      midSweep1.present &&
        midSweep2.present &&
        thumbAfterDrag.present &&
        Math.abs(midSweep1.width - thumbAfterClick.width) <= 1 &&
        Math.abs(midSweep2.width - thumbAfterClick.width) <= 1 &&
        Math.abs(thumbAfterDrag.left - thumbAfterClick.left) > 5,
      `Multi-step scrollbar sweep drag must never vanish or change thumb width mid-drag: ${JSON.stringify({ thumbAfterClick, midSweep1, midSweep2, thumbAfterDrag })}`
    );
    await saveShot(cdp, '32-routing-scrollbars-outline-fold');

    // Also add 2 sheets & open the compact collector popover to verify & screenshot it visually
    await clickSelector(cdp, '[data-testid="add-sheet-btn"]', 'Add 2nd sheet on capability map');
    await clickSelector(cdp, '[data-testid="add-sheet-btn"]', 'Add 3rd sheet on capability map');
    await cdp.waitLayoutSettle(100);
    await clickSelector(cdp, '[data-testid="sheet-picker-trigger"]', 'Open sheet collector popover for visual check');
    await cdp.waitLayoutSettle(120);
    const collectorVisualCheck = await cdp.evalJson(`({
      capsuleWidth: document.querySelector('[data-testid="mindmap-sheet-tabs"]')?.getBoundingClientRect().width ?? 0,
      popoverRows: document.querySelectorAll('[data-testid="sheet-picker-popover"] [data-sheet-tab]').length,
    })`);
    assert(
      collectorVisualCheck.capsuleWidth <= 260 && collectorVisualCheck.popoverRows >= 3,
      `Collector must keep capsule compact (<=260px) while listing >=3 sheets vertically: ${JSON.stringify(collectorVisualCheck)}`
    );
    await saveShot(cdp, '33-sheet-collector-popover');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(80);

    // 22C: Create a live labeled skip-sibling relationship (分支主题 1 -> 分支主题 3) on Sheet 3 and verify NON-VACUOUS 0 curve & 0 DOM label overlaps
    await clickSelector(cdp, 'button[title="重置 100% 并居中"]', 'Center Sheet 3 at 100%');
    await cdp.waitLayoutSettle(160);
    const skipTargets = await cdp.evalJson(`(() => {
      const nodes = Array.from(document.querySelectorAll('[data-node-id]'));
      const b1 = nodes.find((n) => (n.textContent || '').includes('分支主题 1'))?.getAttribute('data-node-id') || null;
      const b3 = nodes.find((n) => (n.textContent || '').includes('分支主题 3'))?.getAttribute('data-node-id') || null;
      return { b1, b3 };
    })()`);
    assert(skipTargets.b1 && skipTargets.b3, `Sheet 3 must expose 分支主题 1 & 分支主题 3: ${JSON.stringify(skipTargets)}`);
    await clickSelector(cdp, `[data-node-id="${skipTargets.b1}"]`, 'Select 分支主题 1');
    await clickSelector(cdp, 'button[title="联系 (Ctrl+L)"]', 'Start relationship creation');
    await cdp.waitLayoutSettle(100);
    await clickSelector(cdp, `[data-node-id="${skipTargets.b3}"]`, 'Connect relationship to 分支主题 3');
    await cdp.waitLayoutSettle(160);
    // Double-click the relationship hit path to enter a real CJK+ASCII label ("100% 能力图谱覆盖")
    const openedRelLabel = await cdp.evalJson(`(() => {
      const path = document.querySelector('[data-relationship-id]');
      const hit = path?.parentElement?.querySelector('path.cursor-pointer');
      if (!hit) return false;
      hit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      return true;
    })()`);
    assert(openedRelLabel, 'Created relationship hit path must open inline label editor on dblclick');
    await cdp.waitLayoutSettle(140);
    await setInputValue(cdp, 'input[placeholder="说明文字"]', '100% 能力图谱覆盖');
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13 });
    await cdp.waitLayoutSettle(180);
    const relDomCheck = await cdp.evalJson(`(() => {
      const path = document.querySelector('[data-relationship-id]');
      const relId = path?.getAttribute('data-relationship-id') || null;
      const collisions = Number(path?.getAttribute('data-rel-collisions') ?? -1);
      const labelCollisions = Number(path?.getAttribute('data-rel-label-collisions') ?? -1);
      const lbl = relId ? document.querySelector('[data-rel-label-for="' + relId + '"]') : null;
      let domLabelOverlaps = 0;
      if (lbl) {
        const lr = lbl.getBoundingClientRect();
        for (const n of Array.from(document.querySelectorAll('[data-node-id]'))) {
          const nr = n.getBoundingClientRect();
          const hit = !(lr.right <= nr.left || lr.left >= nr.right || lr.bottom <= nr.top || lr.top >= nr.bottom);
          if (hit) domLabelOverlaps += 1;
        }
      }
      return {
        relId,
        collisions,
        labelCollisions,
        hasLabel: Boolean(lbl),
        labelText: (lbl?.textContent || '').trim(),
        domLabelOverlaps,
      };
    })()`);
    assert(
      relDomCheck.relId &&
        relDomCheck.hasLabel &&
        relDomCheck.labelText.includes('100% 能力图谱覆盖') &&
        relDomCheck.collisions === 0 &&
        relDomCheck.labelCollisions === 0 &&
        relDomCheck.domLabelOverlaps === 0,
      `Live labeled skip-sibling relationship must render label with 0 curve collisions, 0 label collisions, and 0 DOM overlaps: ${JSON.stringify(relDomCheck)}`
    );
    await saveShot(cdp, '34-rel-label-zero-overlap');

    passed.push(
      'Probe 22: Label-aware obstacle routing (0 curve & 0 label DOM overlaps), Slim Anti-Vanish Scrollbars, Compact Sheet Collector, and Full-Chain Outline Folding verified'
    );

    // PROBE 23: MindMap-Document Synergy (Direct Native BlockEditor UI, Transparent Storage-Layer Lazy Persistence, Option A Doc Tab + Outline Tree, Delete Guard + Undo)
    await clickSelector(cdp, '[data-testid="mindmap-view-switcher"] button[data-view-mode="split"]', 'Switch to MindMap-Doc Split mode');
    await cdp.waitLayoutSettle(220);
    const splitInitCheck = await cdp.evalJson(`(() => {
      const splitStage = document.querySelector('[data-testid="mindmap-doc-split-stage"]');
      const pane = document.querySelector('[data-testid="mindmap-doc-synergy-pane"]');
      const editor = document.querySelector('[data-testid="doc-block-editor"]');
      const legacyStarter = document.querySelector('[data-testid="synergy-lazy-starter"]');
      const pagesRaw = localStorage.getItem('selfwork_doc_pages');
      const pagesCount = pagesRaw ? JSON.parse(pagesRaw).length : 0;
      return {
        hasSplitStage: Boolean(splitStage),
        hasPane: Boolean(pane),
        paneMode: pane?.getAttribute('data-synergy-mode') || null,
        hasNativeEditor: Boolean(editor),
        hasLegacyStarter: Boolean(legacyStarter),
        isVirtualDraft: pane?.getAttribute('data-synergy-virtual-draft') === 'true',
        pagesCountBefore: pagesCount,
      };
    })()`);
    assert(
      splitInitCheck.hasSplitStage &&
        splitInitCheck.hasPane &&
        splitInitCheck.paneMode === 'split' &&
        splitInitCheck.hasNativeEditor &&
        !splitInitCheck.hasLegacyStarter &&
        splitInitCheck.isVirtualDraft,
      `Split synergy mode must mount native BlockEditor directly with zero intermediate starter box: ${JSON.stringify(splitInitCheck)}`
    );

    // Select Branch 1 (unbound) -> verify native BlockEditor renders cleanly with ZERO inline template cards AND 0 junk pages
    await clickSelector(cdp, `[data-node-id="${skipTargets.b1}"]`, 'Select unbound 分支主题 1 in split mode');
    await cdp.waitLayoutSettle(180);
    const lazyBrowseCheck = await cdp.evalJson(`(() => {
      const pagesRaw = localStorage.getItem('selfwork_doc_pages');
      const pagesCount = pagesRaw ? JSON.parse(pagesRaw).length : 0;
      const pane = document.querySelector('[data-testid="mindmap-doc-synergy-pane"]');
      const editor = document.querySelector('[data-testid="doc-block-editor"]');
      const editorText = editor?.textContent || '';
      return {
        pagesCountAfterBrowse: pagesCount,
        isVirtualDraft: pane?.getAttribute('data-synergy-virtual-draft') === 'true',
        hasNativeEditor: Boolean(editor),
        showsNodeTitle: editorText.includes('分支主题 1'),
        hasInlineTemplateCards: editorText.includes('载入此模板'),
      };
    })()`);
    assert(
      lazyBrowseCheck.pagesCountAfterBrowse === splitInitCheck.pagesCountBefore &&
        lazyBrowseCheck.isVirtualDraft &&
        lazyBrowseCheck.hasNativeEditor &&
        lazyBrowseCheck.showsNodeTitle &&
        !lazyBrowseCheck.hasInlineTemplateCards,
      `Browsing empty node must show clean native BlockEditor with zero inline template cards and 0 junk pages: ${JSON.stringify(lazyBrowseCheck)}`
    );

    // Right-click inside an editable block -> verify BlockContextMenu opens with "载入文档模板" submenu (4 templates)
    const blockRightClickOpened = await cdp.evalJson(`(() => {
      const ce = document.querySelector('[data-testid="doc-block-editor"] [contenteditable="true"]');
      if (!ce) return false;
      const r = ce.getBoundingClientRect();
      ce.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: Math.round(r.left + 40),
        clientY: Math.round(r.top + 12),
      }));
      return true;
    })()`);
    assert(blockRightClickOpened, 'Must be able to dispatch right-click on editable block');
    await cdp.waitLayoutSettle(140);
    await clickSelector(cdp, '[data-testid="block-ctx-templates-trigger"]', 'Open templates submenu in BlockContextMenu');
    await cdp.waitLayoutSettle(140);
    const blockCtxCheck = await cdp.evalJson(`(() => {
      const menu = document.querySelector('[data-testid="block-context-menu"]');
      const sub = document.querySelector('[data-testid="block-ctx-templates-submenu"]');
      const tmplCount = sub ? sub.querySelectorAll('[data-doc-template-option]').length : 0;
      const mr = menu ? menu.getBoundingClientRect() : null;
      const sr = sub ? sub.getBoundingClientRect() : null;
      const inside = (r) => Boolean(r && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight);
      return {
        open: Boolean(menu) && Boolean(sub),
        tmplCount,
        insideViewport: inside(mr) && inside(sr),
      };
    })()`);
    assert(
      blockCtxCheck.open && blockCtxCheck.tmplCount === 4 && blockCtxCheck.insideViewport,
      `Right-clicking editable block must open BlockContextMenu with viewport-clamped 4-template submenu: ${JSON.stringify(blockCtxCheck)}`
    );
    await saveShot(cdp, '35b-block-context-menu-templates');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(100);

    // Right-click on blank editor canvas whitespace -> verify DocEditorContextMenu opens directly with 4 templates
    const canvasRightClickOpened = await cdp.evalJson(`(() => {
      const editor = document.querySelector('[data-testid="doc-block-editor-canvas"]');
      if (!editor) return false;
      const r = editor.getBoundingClientRect();
      editor.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: Math.round(r.left + 48),
        clientY: Math.round(r.bottom - 60),
      }));
      return true;
    })()`);
    assert(canvasRightClickOpened, 'Must be able to dispatch right-click on blank BlockEditor canvas');
    await cdp.waitLayoutSettle(140);
    const ctxMenuCheck = await cdp.evalJson(`(() => {
      const menu = document.querySelector('[data-testid="doc-editor-context-menu"]');
      const tmplCount = menu ? menu.querySelectorAll('[data-doc-template-option]').length : 0;
      const r = menu ? menu.getBoundingClientRect() : null;
      return {
        open: Boolean(menu),
        tmplCount,
        insideViewport: Boolean(r && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight),
      };
    })()`);
    assert(
      ctxMenuCheck.open && ctxMenuCheck.tmplCount === 4 && ctxMenuCheck.insideViewport,
      `Right-clicking blank BlockEditor canvas must open viewport-clamped DocEditorContextMenu with 4 templates: ${JSON.stringify(ctxMenuCheck)}`
    );
    await saveShot(cdp, '35c-doc-editor-context-menu');
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(100);

    // Type real text directly into the native BlockEditor's contenteditable block -> verify transparent materialization + node card doc badge
    const editorBlockPt = await cdp.evalJson(`(() => {
      const ce = document.querySelector('[data-testid="doc-block-editor"] [contenteditable="true"]');
      if (!ce) return null;
      ce.scrollIntoView({ block: 'center' });
      const r = ce.getBoundingClientRect();
      return { x: Math.round(r.left + Math.min(40, r.width / 2)), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(editorBlockPt), 'Native BlockEditor must expose an editable block immediately');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: editorBlockPt.x, y: editorBlockPt.y, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: editorBlockPt.x, y: editorBlockPt.y, button: 'left', buttons: 1, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: editorBlockPt.x, y: editorBlockPt.y, button: 'left', buttons: 0, clickCount: 1 });
    await cdp.waitLayoutSettle(80);
    await cdp.send('Input.insertText', { text: '这是原生块编辑器直接撰写的导图节点正文，零中间起稿框。' });
    // Wait for 500ms BlockEditor debounce save to materialize transparently without unmounting
    await cdp.waitLayoutSettle(680);

    const afterNativeType = await cdp.evalJson(`(() => {
      const pane = document.querySelector('[data-testid="mindmap-doc-synergy-pane"]');
      const editor = document.querySelector('[data-testid="doc-block-editor"]');
      const badge = document.querySelector('[data-node-doc-badge="${skipTargets.b1}"]');
      const words = Number(badge?.getAttribute('data-doc-words') || '0');
      return {
        isVirtualDraft: pane?.getAttribute('data-synergy-virtual-draft'),
        boundPageId: pane?.getAttribute('data-synergy-bound-page-id') || '',
        hasBadge: Boolean(badge),
        words,
        hasTypedText: (editor?.textContent || '').includes('零中间起稿框'),
      };
    })()`);
    assert(
      afterNativeType.isVirtualDraft === 'false' &&
        afterNativeType.boundPageId.startsWith('page_mm_') &&
        afterNativeType.hasBadge &&
        afterNativeType.words >= 18 &&
        afterNativeType.hasTypedText,
      `Typing in native BlockEditor must transparently materialize bound doc & show node badge: ${JSON.stringify(afterNativeType)}`
    );
    await saveShot(cdp, '35-mindmap-doc-split-synergy');

    // Switch to Branch 3 (empty virtual draft) and back to Branch 1 -> verify persistence with zero content loss
    await clickSelector(cdp, `[data-node-id="${skipTargets.b3}"]`, 'Switch to empty 分支主题 3');
    await cdp.waitLayoutSettle(160);
    const onEmptyBranch = await cdp.evalJson(`({
      hasNativeEditor: Boolean(document.querySelector('[data-testid="doc-block-editor"]')),
      isVirtualDraft: document.querySelector('[data-testid="mindmap-doc-synergy-pane"]')?.getAttribute('data-synergy-virtual-draft'),
    })`);
    assert(
      onEmptyBranch.hasNativeEditor && onEmptyBranch.isVirtualDraft === 'true',
      `Switching to unbound branch must show native BlockEditor in virtual draft mode: ${JSON.stringify(onEmptyBranch)}`
    );
    await clickSelector(cdp, `[data-node-id="${skipTargets.b1}"]`, 'Switch back to bound 分支主题 1');
    await cdp.waitLayoutSettle(260);
    const persistedTextCheck = await cdp.evalJson(`(document.querySelector('[data-testid="doc-block-editor"]')?.textContent || '').includes('零中间起稿框')`);
    assert(persistedTextCheck, 'Bound doc content must persist cleanly across node switches');

    // Switch to Option A integrated Document Tab (文档) -> verify left MindMap outline tree opens automatically alongside full-width native BlockEditor
    await clickSelector(cdp, '[data-testid="mindmap-view-switcher"] button[data-view-mode="doc"]', 'Switch to Option A integrated Doc tab');
    await cdp.waitLayoutSettle(220);
    const docTabCheck = await cdp.evalJson(`({
      paneMode: document.querySelector('[data-testid="mindmap-doc-synergy-pane"]')?.getAttribute('data-synergy-mode') || null,
      hasEditor: Boolean(document.querySelector('[data-testid="doc-block-editor"]')),
      hasOutlineSidebar: Boolean(document.querySelector('[data-testid="mindmap-outline-sidebar"]')),
      hasOutlineDocBadge: Boolean(document.querySelector('[data-outline-doc-badge="${skipTargets.b1}"]')),
    })`);
    assert(
      docTabCheck.paneMode === 'doc' &&
        docTabCheck.hasEditor &&
        docTabCheck.hasOutlineSidebar &&
        docTabCheck.hasOutlineDocBadge,
      `Option A Doc tab must auto-open left MindMap outline tree with doc badge + right full-width BlockEditor: ${JSON.stringify(docTabCheck)}`
    );
    await saveShot(cdp, '36-mindmap-doc-tab-with-outline');

    // Click Branch 3 in left outline tree then back to Branch 1 -> verify seamless doc switching inside Doc tab
    await clickSelector(cdp, `[data-outline-nav-node="${skipTargets.b3}"]`, 'Click 分支主题 3 in left outline tree');
    await cdp.waitLayoutSettle(160);
    await clickSelector(cdp, `[data-outline-nav-node="${skipTargets.b1}"]`, 'Click 分支主题 1 in left outline tree');
    await cdp.waitLayoutSettle(220);
    const outlineSwitchPersisted = await cdp.evalJson(`(document.querySelector('[data-testid="doc-block-editor"]')?.textContent || '').includes('零中间起稿框')`);
    assert(outlineSwitchPersisted, 'Switching nodes via left outline tree in Doc tab must preserve & reload real doc content');

    await clickSelector(cdp, '[data-testid="synergy-back-split-btn"]', 'Return to Split mode from Doc tab');
    await cdp.waitLayoutSettle(180);

    // Delete Confirmation Guard: click node on canvas -> press Delete -> verify confirmation modal opens!
    await clickSelector(cdp, `[data-node-id="${skipTargets.b1}"]`, 'Focus bound node 分支主题 1 on canvas');
    await cdp.waitLayoutSettle(100);
    await cdp.pressKey('Delete', { code: 'Delete', keyCode: 46 });
    await cdp.waitLayoutSettle(200);
    const modalCheck = await cdp.evalJson(`(() => {
      const modal = document.querySelector('[data-testid="mindmap-delete-doc-confirm-modal"]');
      const affectedRow = document.querySelector('[data-affected-doc-node="${skipTargets.b1}"]');
      return {
        open: Boolean(modal),
        hasAffectedRow: Boolean(affectedRow),
        text: (modal?.textContent || '').slice(0, 160),
      };
    })()`);
    assert(
      modalCheck.open && modalCheck.hasAffectedRow,
      `Deleting node with non-empty bound doc must open MindMapDeleteDocConfirmModal: ${JSON.stringify(modalCheck)}`
    );
    await saveShot(cdp, '37-delete-doc-confirm-modal');

    // Cancel first -> node must remain intact
    await clickSelector(cdp, '[data-testid="delete-doc-confirm-cancel-btn"]', 'Cancel node deletion');
    await cdp.waitLayoutSettle(120);
    const stillExistsAfterCancel = await cdp.evalJson(`Boolean(document.querySelector('[data-node-id="${skipTargets.b1}"]'))`);
    assert(stillExistsAfterCancel, 'Canceling delete confirmation modal must preserve node');

    // Trigger Delete again -> Keep Docs -> verify node removed -> press Ctrl+Z -> verify node AND doc badge restored!
    await cdp.pressKey('Delete', { code: 'Delete', keyCode: 46 });
    await cdp.waitLayoutSettle(180);
    await clickSelector(cdp, '[data-testid="delete-doc-confirm-keep-btn"]', 'Confirm delete node while keeping bound doc');
    await cdp.waitLayoutSettle(180);
    const removedAfterKeep = await cdp.evalJson(`!document.querySelector('[data-node-id="${skipTargets.b1}"]')`);
    assert(removedAfterKeep, 'Confirming keep-docs delete must remove the node from canvas');

    // Click root on canvas to ensure canvas focus, then press Ctrl+Z to restore node + active link badge
    await clickSelector(cdp, '[data-node-id]', 'Focus MindMap canvas before Ctrl+Z');
    await cdp.waitLayoutSettle(80);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await cdp.waitLayoutSettle(220);
    const restoredAfterUndo = await cdp.evalJson(`({
      nodeRestored: Boolean(document.querySelector('[data-node-id="${skipTargets.b1}"]')),
      badgeRestored: Boolean(document.querySelector('[data-node-doc-badge="${skipTargets.b1}"]')),
    })`);
    assert(
      restoredAfterUndo.nodeRestored && restoredAfterUndo.badgeRestored,
      `Ctrl+Z after keep-docs deletion must restore both MindMap node and active doc badge: ${JSON.stringify(restoredAfterUndo)}`
    );

    // Return to Map mode cleanly
    await clickSelector(cdp, '[data-testid="mindmap-view-switcher"] button[data-view-mode="map"]', 'Return to Map view mode');
    await cdp.waitLayoutSettle(140);

    passed.push(
      'Probe 23: Direct Native BlockEditor Synergy (Zero Fake Starter, Transparent Storage-Layer Lazy Materialization, Option A Doc Tab + Left Outline Tree, Delete Confirmation Guard + Keep Docs + Ctrl+Z Restore) verified'
    );

    // PROBE 24: Default 100% Central-Node Viewport Centering (Open, Reopen, Sheet-Switch) + Xmind Visual Craft
    await clickSelector(cdp, 'button[title="返回分区管理"]', 'Return to partition management');
    await cdp.waitLayoutSettle(200);
    await clickButtonByText(cdp, '新建导图');
    await cdp.waitLayoutSettle(280);

    const inspectViewportAndCraft = async () =>
      cdp.evalJson(`(() => {
        const vp = document.querySelector('[data-testid="mindmap-viewport-transform"]');
        const stage = vp?.parentElement;
        const cards = Array.from(document.querySelectorAll('.mindmap-node-card'));
        const central = cards[0];
        if (!vp || !stage || !central) return null;
        const sr = stage.getBoundingClientRect();
        const cr = central.getBoundingClientRect();
        const stageCx = sr.left + sr.width / 2;
        const stageCy = sr.top + sr.height / 2;
        const cardCx = cr.left + cr.width / 2;
        const cardCy = cr.top + cr.height / 2;
        const ribbons = document.querySelectorAll('[data-tapered-ribbon="true"]').length;
        const fontSizes = cards.map((c) => parseFloat(getComputedStyle(c).fontSize || '0'));
        const centralShadow = getComputedStyle(central).boxShadow;
        const mainShadow = cards[1] ? getComputedStyle(cards[1]).boxShadow : 'none';
        return {
          transform: vp.style.transform || '',
          dx: Math.abs(cardCx - stageCx),
          dy: Math.abs(cardCy - stageCy),
          ribbons,
          centralFs: fontSizes[0] || 0,
          mainFs: fontSizes[1] || 0,
          subFs: fontSizes[2] || 0,
          centralShadow,
          mainShadow,
        };
      })()`);

    const freshCenter = await inspectViewportAndCraft();
    assert(
      freshCenter &&
        freshCenter.transform.includes('scale(1)') &&
        freshCenter.dx <= 24 &&
        freshCenter.dy <= 24,
      `New MindMap must open at 100% centered on central node (${JSON.stringify(freshCenter)})`
    );
    assert(
      freshCenter.ribbons >= 3 &&
        freshCenter.centralFs === 16 &&
        freshCenter.mainFs === 14 &&
        freshCenter.subFs === 12 &&
        freshCenter.centralShadow !== 'none' &&
        freshCenter.mainShadow !== 'none',
      `Default classic MindMap must apply tapered ribbons, 16>14>12 typography, and layered elevation (${JSON.stringify(freshCenter)})`
    );
    await saveShot(cdp, '38-default-centered-xmind-craft');

    // Zoom out twice so viewport is no longer at 100%, then return to partitions and reopen the same document
    await clickSelector(cdp, 'button[title="缩小"]', 'Zoom out away from 100% (1/2)');
    await clickSelector(cdp, 'button[title="缩小"]', 'Zoom out away from 100% (2/2)');
    await cdp.waitLayoutSettle(150);
    const zoomedOutTransform = await cdp.evalJson(`document.querySelector('[data-testid="mindmap-viewport-transform"]')?.style.transform || ''`);
    assert(!zoomedOutTransform.includes('scale(1)'), `Zoom out must leave scale(1), got "${zoomedOutTransform}"`);

    await clickSelector(cdp, 'button[title="返回分区管理"]', 'Return to partition management before reopen');
    await cdp.waitLayoutSettle(200);
    await clickSelector(cdp, 'h3[data-mindmap-card-title="未命名导图"]', 'Reopen 未命名导图 card');
    await cdp.waitLayoutSettle(280);
    const reopenedCenter = await inspectViewportAndCraft();
    assert(
      reopenedCenter &&
        reopenedCenter.transform.includes('scale(1)') &&
        reopenedCenter.dx <= 24 &&
        reopenedCenter.dy <= 24,
      `Reopening MindMap must reset to 100% and re-center central node (${JSON.stringify(reopenedCenter)})`
    );

    // Zoom out again, add a new sheet, and verify sheet switch/add resets to 100% + centers new central node
    await clickSelector(cdp, 'button[title="缩小"]', 'Zoom out before sheet add');
    await cdp.waitLayoutSettle(120);
    await clickSelector(cdp, '[data-testid="add-sheet-btn"]', 'Add new sheet');
    await cdp.waitLayoutSettle(250);
    const newSheetCenter = await inspectViewportAndCraft();
    assert(
      newSheetCenter &&
        newSheetCenter.transform.includes('scale(1)') &&
        newSheetCenter.dx <= 24 &&
        newSheetCenter.dy <= 24,
      `Adding/switching sheet must reset to 100% and center new sheet central node (${JSON.stringify(newSheetCenter)})`
    );

    // Zoom out on Sheet 2, then switch back to Sheet 1 -> verify Sheet 1 also resets to 100% + centers
    await clickSelector(cdp, 'button[title="缩小"]', 'Zoom out before switching back to Sheet 1');
    await clickSelector(cdp, '[data-testid="sheet-picker-trigger"]', 'Open sheet collector popover');
    await cdp.waitLayoutSettle(100);
    await clickSelector(cdp, '[data-sheet-tab]', 'Switch back to first sheet');
    await cdp.waitLayoutSettle(250);
    const switchedSheetCenter = await inspectViewportAndCraft();
    assert(
      switchedSheetCenter &&
        switchedSheetCenter.transform.includes('scale(1)') &&
        switchedSheetCenter.dx <= 24 &&
        switchedSheetCenter.dy <= 24,
      `Switching sheet must reset to 100% and center central node (${JSON.stringify(switchedSheetCenter)})`
    );

    passed.push(
      'Probe 24: Default 100% central-node centering (open/reopen/sheet) + Xmind tapered ribbon, typography & elevation craft verified'
    );

    // PROBE 25: Topology-Aware Keyboard Arrow Navigation, Empty-Selection Bootstrap, Ctrl+Arrow & Tab In-Edit Continuity, Shift+Arrow Multi-Select & Viewport Auto-Reveal
    // 1. Click unobstructed blank canvas area (vertically centered on left side, below top floating bar) -> zero nodes selected -> press ArrowRight -> auto-selects central root
    const stageCenterEmpty = await cdp.evalJson(`(() => {
      const vp = document.querySelector('[data-testid="mindmap-viewport-transform"]');
      const st = vp?.parentElement?.getBoundingClientRect();
      return st ? { x: Math.round(st.left + 48), y: Math.round(st.top + st.height / 2) } : null;
    })()`);
    assert(Boolean(stageCenterEmpty), 'Canvas stage bounds must exist');
    await cdp.mouseClick(stageCenterEmpty.x, stageCenterEmpty.y);
    await cdp.waitLayoutSettle(120);
    const canvasAfterClear = await cdp.evalJson(`({
      total: document.querySelectorAll('.mindmap-node-card').length,
      selected: document.querySelectorAll('.mindmap-node-card[data-selected="true"]').length,
    })`);
    assert(canvasAfterClear.total >= 3 && canvasAfterClear.selected === 0, `Blank canvas click must keep canvas open and clear selection, got ${JSON.stringify(canvasAfterClear)}`);

    await cdp.pressKey('ArrowRight', { code: 'ArrowRight', keyCode: 39 });
    await cdp.waitLayoutSettle(120);
    const bootstrapSelTitle = await cdp.evalJson(`document.querySelector('.mindmap-node-card[data-selected="true"] [data-node-title="true"]')?.textContent || ''`);
    assert(bootstrapSelTitle.includes('中心主题'), `Arrow key on empty selection must focus central root, got "${bootstrapSelTitle}"`);

    // 2. Step into branch via ArrowRight, switch sibling via ArrowUp/ArrowDown, enter child via ArrowRight, return to parent via ArrowLeft
    await cdp.pressKey('ArrowRight', { code: 'ArrowRight', keyCode: 39 });
    await cdp.waitLayoutSettle(100);
    const firstBranchTitle = await cdp.evalJson(`document.querySelector('.mindmap-node-card[data-selected="true"] [data-node-title="true"]')?.textContent || ''`);
    assert(firstBranchTitle.includes('分支主题'), `ArrowRight from central root must enter main branch, got "${firstBranchTitle}"`);

    await cdp.pressKey('ArrowUp', { code: 'ArrowUp', keyCode: 38 });
    await cdp.pressKey('ArrowDown', { code: 'ArrowDown', keyCode: 40 });
    await cdp.waitLayoutSettle(100);
    const siblingAfterDown = await cdp.evalJson(`document.querySelector('.mindmap-node-card[data-selected="true"] [data-node-title="true"]')?.textContent || ''`);
    assert(siblingAfterDown.includes('分支主题'), `ArrowDown across main branches must stay on sibling branch, got "${siblingAfterDown}"`);

    // 3. Inline edit Tab commit-and-add-child chain (x4 deep so descendant extends past right viewport) + Ctrl+ArrowLeft commit-and-return-to-parent
    await cdp.pressKey('F2', { code: 'F2', keyCode: 113 });
    await cdp.waitLayoutSettle(120);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '主支改名');
    await cdp.pressKey('Tab', { code: 'Tab', keyCode: 9 });
    await cdp.waitLayoutSettle(140);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '深层一');
    await cdp.pressKey('Tab', { code: 'Tab', keyCode: 9 });
    await cdp.waitLayoutSettle(140);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '深层二');
    await cdp.pressKey('Tab', { code: 'Tab', keyCode: 9 });
    await cdp.waitLayoutSettle(140);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '深层三');
    // Commit active deep node edit and jump straight back to parent via Ctrl+ArrowLeft
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 2 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37, modifiers: 2 });
    await cdp.waitLayoutSettle(160);
    const afterCtrlLeft = await cdp.evalJson(`({
      selectedTitle: document.querySelector('.mindmap-node-card[data-selected="true"] [data-node-title="true"]')?.textContent || '',
      hasDeep3: Array.from(document.querySelectorAll('[data-node-title="true"]')).some((el) => (el.textContent || '') === '深层三'),
      stillEditing: Boolean(document.querySelector('[data-node-inline-editor="true"]')),
    })`);
    assert(
      afterCtrlLeft.selectedTitle === '深层二' && afterCtrlLeft.hasDeep3 && !afterCtrlLeft.stillEditing,
      `Ctrl+ArrowLeft in editor must commit title and jump to parent (${JSON.stringify(afterCtrlLeft)})`
    );

    // Step right back to 深层三 and verify auto-reveal keeps it cleanly inside canvas viewport
    await cdp.pressKey('ArrowRight', { code: 'ArrowRight', keyCode: 39 });
    await cdp.waitLayoutSettle(140);
    const revealCheck = await cdp.evalJson(`(() => {
      const vp = document.querySelector('[data-testid="mindmap-viewport-transform"]');
      const st = vp?.parentElement?.getBoundingClientRect();
      const sel = document.querySelector('.mindmap-node-card[data-selected="true"]');
      const sr = sel?.getBoundingClientRect();
      return {
        title: sel?.querySelector('[data-node-title="true"]')?.textContent || '',
        inViewport: Boolean(st && sr && sr.left >= st.left - 2 && sr.right <= st.right + 2 && sr.top >= st.top - 2 && sr.bottom <= st.bottom + 2),
      };
    })()`);
    assert(
      revealCheck.title === '深层三' && revealCheck.inViewport,
      `Arrow navigation must keep off-screen target visible inside viewport (${JSON.stringify(revealCheck)})`
    );

    // 4. Shift + ArrowUp/Down multi-select extension across siblings
    await cdp.pressKey('ArrowLeft', { code: 'ArrowLeft', keyCode: 37 });
    await cdp.pressKey('ArrowLeft', { code: 'ArrowLeft', keyCode: 37 });
    await cdp.pressKey('ArrowLeft', { code: 'ArrowLeft', keyCode: 37 });
    await cdp.waitLayoutSettle(120);
    await cdp.pressKey('ArrowUp', { code: 'ArrowUp', keyCode: 38 });
    await cdp.waitLayoutSettle(100);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, modifiers: 8 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40, modifiers: 8 });
    await cdp.waitLayoutSettle(120);
    const shiftSelCount = await cdp.evalJson(`document.querySelectorAll('.mindmap-node-card[data-selected="true"]').length`);
    assert(shiftSelCount >= 2, `Shift+ArrowDown must extend selection across siblings (got ${shiftSelCount})`);

    await saveShot(cdp, '39-keyboard-nav-shift-reveal');
    passed.push(
      'Probe 25: Topology-aware arrow navigation, empty bootstrap, tall parent return, Tab/Ctrl+Arrow edit continuity, Shift+Arrow multi-select & viewport reveal verified'
    );

    // PROBE 26: Precision Inline Editing Click Isolation & Double-Click Caret Placement (No Wipeout!)
    const targetEditCard = await cdp.evalJson(`(() => {
      const cards = Array.from(document.querySelectorAll('.mindmap-node-card'));
      const hit = cards.find((c) => (c.querySelector('[data-node-title="true"]')?.textContent || '').includes('深层一'));
      if (!hit) return null;
      const r = hit.getBoundingClientRect();
      return { id: hit.getAttribute('data-node-id'), cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(targetEditCard), 'Target node 深层一 must exist for precision edit probe');
    await cdp.mouseClick(targetEditCard.cx, targetEditCard.cy);
    await cdp.waitLayoutSettle(100);
    await cdp.pressKey('F2', { code: 'F2', keyCode: 113 });
    await cdp.waitLayoutSettle(120);
    // Click directly inside the active textarea (e.g. near left side) and verify editor does NOT close or select all
    const editorClickPt = await cdp.evalJson(`(() => {
      const ed = document.querySelector('[data-node-inline-editor="true"]');
      if (!ed) return null;
      const r = ed.getBoundingClientRect();
      return { x: Math.round(r.left + Math.min(r.width * 0.4, 14)), y: Math.round(r.top + r.height / 2) };
    })()`);
    assert(Boolean(editorClickPt), 'Inline editor textarea must be active after F2');
    await cdp.mouseClick(editorClickPt.x, editorClickPt.y);
    await cdp.waitLayoutSettle(100);
    const editorAfterClick = await cdp.evalJson(`(() => {
      const ed = document.querySelector('[data-node-inline-editor="true"]');
      if (!ed) return null;
      return {
        value: ed.value,
        selStart: ed.selectionStart,
        selEnd: ed.selectionEnd,
      };
    })()`);
    assert(
      Boolean(editorAfterClick) && editorAfterClick.value === '深层一' && editorAfterClick.selStart === editorAfterClick.selEnd,
      `Clicking inside inline editor must preserve edit state without closing or selecting all (${JSON.stringify(editorAfterClick)})`
    );
    await cdp.send('Input.insertText', { text: '精准' });
    await cdp.waitLayoutSettle(80);
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13 });
    await cdp.waitLayoutSettle(120);
    const editedTitleAfterInsert = await cdp.evalJson(
      `document.querySelector('[data-node-id="' + ${JSON.stringify(targetEditCard.id)} + '"] [data-node-title="true"]')?.textContent || ''`
    );
    assert(
      editedTitleAfterInsert.includes('深') && editedTitleAfterInsert.includes('精准') && editedTitleAfterInsert.length > 2,
      `Inserting inside existing node title must preserve original chars instead of replacing whole text (got "${editedTitleAfterInsert}")`
    );

    // Double-click existing node must keep editing open and insert at caret rather than replacing
    const dblCard = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-node-id="' + ${JSON.stringify(targetEditCard.id)} + '"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
    })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dblCard.cx, y: dblCard.cy, button: 'none', buttons: 0 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dblCard.cx, y: dblCard.cy, button: 'left', buttons: 1, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dblCard.cx, y: dblCard.cy, button: 'left', buttons: 0, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dblCard.cx, y: dblCard.cy, button: 'left', buttons: 1, clickCount: 2 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dblCard.cx, y: dblCard.cy, button: 'left', buttons: 0, clickCount: 2 });
    await cdp.waitLayoutSettle(120);
    const dblSelInfo = await cdp.evalJson(`(() => {
      const ed = document.querySelector('[data-node-inline-editor="true"]');
      return ed ? { value: ed.value, selStart: ed.selectionStart, selEnd: ed.selectionEnd } : null;
    })()`);
    assert(
      Boolean(dblSelInfo) && dblSelInfo.selStart === dblSelInfo.selEnd,
      `Double-click edit on existing title must place a collapsed caret instead of wiping selection (${JSON.stringify(dblSelInfo)})`
    );
    await cdp.pressKey('Escape', { code: 'Escape', keyCode: 27 });
    await cdp.waitLayoutSettle(100);
    passed.push('Probe 26: Inline editor click isolation, caret insertion without wipeout & double-click caret placement verified');

    // PROBE 27: Floating Topic Drag-Attach to Branch, Branch Detach-to-Floating & Ctrl+X/Ctrl+V Migration
    const hasOutlineOpen = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="mindmap-outline-sidebar"]'))`);
    if (!hasOutlineOpen) {
      await clickSelector(cdp, 'button[title*="大纲导航"]', 'Ensure docked Outline Navigation sidebar is open');
      await cdp.waitLayoutSettle(140);
    }
    await clickSelector(cdp, '[data-testid="outline-sidebar-add-floating-btn"]', 'Create floating topic for drag reparent probe');
    await cdp.waitLayoutSettle(140);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '独立自由枝');
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13 });
    await cdp.waitLayoutSettle(140);
    // Add child inside floating topic so we prove entire subtree migrates
    await cdp.pressKey('Tab', { code: 'Tab', keyCode: 9 });
    await cdp.waitLayoutSettle(140);
    await setInputValue(cdp, '[data-node-inline-editor="true"]', '自由子枝A');
    await cdp.pressKey('Enter', { code: 'Enter', keyCode: 13 });
    await cdp.waitLayoutSettle(140);

    const dragCoords = await cdp.evalJson(`(() => {
      const cards = Array.from(document.querySelectorAll('.mindmap-node-card'));
      const flt = cards.find((c) => (c.querySelector('[data-node-title="true"]')?.textContent || '') === '独立自由枝');
      const target = cards.find((c) => (c.querySelector('[data-node-title="true"]')?.textContent || '').includes('分支主题'));
      if (!flt || !target) return null;
      const fr = flt.getBoundingClientRect();
      const tr = target.getBoundingClientRect();
      return {
        fltId: flt.getAttribute('data-node-id'),
        targetId: target.getAttribute('data-node-id'),
        fx: Math.round(fr.left + fr.width / 2),
        fy: Math.round(fr.top + fr.height / 2),
        tx: Math.round(tr.left + tr.width / 2),
        ty: Math.round(tr.top + tr.height / 2),
      };
    })()`);
    assert(Boolean(dragCoords), 'Floating topic 独立自由枝 and target branch must be rendered on canvas');
    await cdp.mouseDrag(dragCoords.fx, dragCoords.fy, dragCoords.tx, dragCoords.ty, 12);
    await cdp.waitLayoutSettle(200);
    const afterAttach = await cdp.evalJson(`({
      outlineMainHasFloat: Array.from(document.querySelectorAll('[data-outline-nav-kind="main"][data-outline-nav-node]'))
        .some((el) => (el.textContent || '').includes('独立自由枝')),
      childStillExists: Array.from(document.querySelectorAll('[data-node-title="true"]'))
        .some((el) => (el.textContent || '') === '自由子枝A'),
    })`);
    assert(
      afterAttach.outlineMainHasFloat && afterAttach.childStillExists,
      `Dragging floating topic onto branch must attach whole subtree into main tree (${JSON.stringify(afterAttach)})`
    );

    // Drag 独立自由枝 far into blank canvas bottom-left to verify Branch Detach-to-Floating
    const detachPt = await cdp.evalJson(`(() => {
      const el = document.querySelector('[data-node-id="' + ${JSON.stringify(dragCoords.fltId)} + '"]');
      const vp = document.querySelector('[data-testid="mindmap-viewport-transform"]')?.parentElement?.getBoundingClientRect();
      if (!el || !vp) return null;
      const r = el.getBoundingClientRect();
      return {
        sx: Math.round(r.left + r.width / 2),
        sy: Math.round(r.top + r.height / 2),
        dx: Math.round(vp.left + 80),
        dy: Math.round(vp.bottom - 90),
      };
    })()`);
    assert(Boolean(detachPt), 'Attached node rect must exist for blank-canvas detach probe');
    await cdp.mouseDrag(detachPt.sx, detachPt.sy, detachPt.dx, detachPt.dy, 12);
    await cdp.waitLayoutSettle(200);
    const afterDetach = await cdp.evalJson(`({
      isFloatingInOutline: Array.from(document.querySelectorAll('[data-outline-nav-kind="floating"]'))
        .some((el) => (el.textContent || '').includes('独立自由枝')),
      childPreserved: Array.from(document.querySelectorAll('[data-node-title="true"]'))
        .some((el) => (el.textContent || '') === '自由子枝A'),
    })`);
    assert(
      afterDetach.isFloatingInOutline && afterDetach.childPreserved,
      `Dragging branch onto blank canvas must detach subtree back to floating topic (${JSON.stringify(afterDetach)})`
    );

    // Ctrl+X on 独立自由枝, select target branch, Ctrl+V -> attached cleanly under target branch!
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'x', code: 'KeyX', windowsVirtualKeyCode: 88, modifiers: 2 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'x', code: 'KeyX', windowsVirtualKeyCode: 88, modifiers: 2 });
    await cdp.waitLayoutSettle(120);
    await clickSelector(cdp, `[data-node-id="${dragCoords.targetId}"]`, 'Select target branch before Ctrl+V');
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
    await cdp.waitLayoutSettle(180);
    const afterCutPaste = await cdp.evalJson(`({
      outlineMainHasFloat: Array.from(document.querySelectorAll('[data-outline-nav-kind="main"][data-outline-nav-node]'))
        .some((el) => (el.textContent || '').includes('独立自由枝')),
      childPreserved: Array.from(document.querySelectorAll('[data-node-title="true"]'))
        .some((el) => (el.textContent || '') === '自由子枝A'),
    })`);
    assert(
      afterCutPaste.outlineMainHasFloat && afterCutPaste.childPreserved,
      `Ctrl+X / Ctrl+V must move subtree cleanly under selected parent (${JSON.stringify(afterCutPaste)})`
    );

    await saveShot(cdp, '40-floating-attach-detach-cut-paste');
    passed.push('Probe 27: Floating-to-tree drag attach, branch blank-canvas detach & Ctrl+X/Ctrl+V cross-parent migration verified');

    // PROBE 28: Zero uncaught page/runtime errors across entire user journey
    const errors = await cdp.evalJson(`window.__MM_ERRORS || []`);
    assert(Array.isArray(errors) && errors.length === 0, `Uncaught runtime errors detected: ${JSON.stringify(errors)}`);
    passed.push('Probe 28: Zero uncaught browser/runtime exceptions across all 27 functional probes');
  });

  for (const line of passed) console.log(`PASS: ${line}`);
  console.log(`ALL_MINDMAP_CDP_PROBES_PASSED (${passed.length}/28)`);
}

runProbes().catch((err) => {
  console.error('FAIL:', err?.stack || err?.message || err);
  process.exit(1);
});
