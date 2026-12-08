#!/usr/bin/env node
/**
 * L2 Zero-Dependency Real-Mouse & Full-Tool Headless CDP Smoke Gate for Memo WYSIWYG Editing.
 *
 * Covers real WebView2/Chromium interactive invariants impossible to catch in Node-only unit tests:
 *  1. Handle-scoped card drag (`draggable="false"` on card) + real mouse drag releasing past editor edge.
 *  2. Computed Italic font synthesis (`fontStyle === 'italic'` & `fontSynthesisStyle !== 'none'`).
 *  3. Race-free link popover confirmation via `Enter` (zero line split) + single-step `Ctrl+Z` / `Ctrl+Y`.
 *  4. Empty-memo collapsed-caret `Ctrl+E` & `Ctrl+Shift+H` formatting without carrier erasure.
 *  5. Lossless `转为勾选清单` conservation of bare first-line content + checkbox hitbox toggle & `Ctrl+Z`.
 *  6. Deterministic 5-format semantic stacking (zero `style=`), simultaneous active pills, partial-range clear.
 *  7. Native `beforeinput` char-by-char `- [ ] ` checklist trigger + `Enter` continuation (exact 2 rows, 0 `&nbsp;`).
 *
 * Usage:
 *   node scripts/verify-memo-editing.mjs
 *   node scripts/verify-memo-editing.mjs --adversarial-test
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

async function openTasksModule(cdp) {
  const ok = await cdp.evalJson(`(() => {
    const btns = Array.from(document.querySelectorAll('aside nav button'));
    const target = btns[1];
    if (!target) return false;
    target.click();
    return true;
  })()`);
  if (!ok) throw new Error('Tasks module nav button (index 1) not found.');
  await cdp.waitLayoutSettle(200);
}

async function createBlankMemoAndFocus(cdp) {
  const prevCount = await cdp.evalJson(`document.querySelectorAll('[data-memo-wysiwyg-editor]').length`);
  const clicked = await cdp.evalJson(`(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').includes('新建便签'));
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  if (!clicked) throw new Error('New memo button not found.');

  // Wait for new blank editor to mount & focus
  for (let i = 0; i < 30; i += 1) {
    const ready = await cdp.evalJson(`(() => {
      const eds = Array.from(document.querySelectorAll('[data-memo-wysiwyg-editor]'));
      if (eds.length <= ${prevCount}) return false;
      const blank = eds.find((el) => (el.textContent || '').trim() === '' && !el.querySelector('[data-memo-todo]'));
      if (!blank) return false;
      blank.focus();
      return blank.getAttribute('data-memo-wysiwyg-editor');
    })()`);
    if (ready) {
      await cdp.waitLayoutSettle(60);
      return ready;
    }
    await sleep(50);
  }
  throw new Error('Newly created blank memo editor did not appear.');
}

async function selectSubstringInEditor(cdp, memoId, needle) {
  const rect = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    if (!el) return null;
    el.focus();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const fullNodes = [];
    let fullText = '';
    let cur;
    while ((cur = walker.nextNode()) !== null) {
      const val = cur.nodeValue || '';
      fullNodes.push({ node: cur, start: fullText.length, end: fullText.length + val.length });
      fullText += val;
    }
    const idx = fullText.indexOf(${JSON.stringify(needle)});
    if (idx === -1) return null;
    const endIdx = idx + ${JSON.stringify(needle)}.length;
    const startEntry = fullNodes.find((n) => idx >= n.start && idx < n.end);
    const endEntry = fullNodes.find((n) => endIdx > n.start && endIdx <= n.end);
    if (!startEntry || !endEntry) return null;
    const range = document.createRange();
    range.setStart(startEntry.node, idx - startEntry.start);
    range.setEnd(endEntry.node, endIdx - endEntry.start);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    const r = range.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  })()`);
  if (!rect) {
    throw new Error(`Could not select substring "${needle}" in memo ${memoId}.`);
  }
  await cdp.waitLayoutSettle(80);
  return rect;
}

async function clickToolbarButton(cdp, ariaLabel) {
  const pt = await cdp.evalJson(`(() => {
    const btn = document.querySelector('[data-memo-format-toolbar] [aria-label="' + ${JSON.stringify(ariaLabel)} + '"]');
    if (!btn) return null;
    const r = btn.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  if (!pt) {
    throw new Error(`Floating format toolbar button "${ariaLabel}" not visible.`);
  }
  await cdp.mouseClick(pt.x, pt.y);
  await cdp.waitLayoutSettle(60);
}

async function runProbe01MouseDrag(cdp, memoId) {
  const info = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    if (!el) return null;
    const card = el.parentElement;
    const r = el.getBoundingClientRect();
    return {
      draggableAttr: card ? card.getAttribute('draggable') : null,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
    };
  })()`);

  if (!info) return { id: 'probe-01-mouse-drag-padding', passed: false, detail: 'editor missing' };
  if (info.draggableAttr === 'true') {
    return {
      id: 'probe-01-mouse-drag-padding',
      passed: false,
      detail: `card draggable="${info.draggableAttr}" (must be "false" when handle not held)`,
    };
  }

  // Real mouse drag from inside text PAST right edge into card padding
  await cdp.mouseDrag(info.x + 12, info.y + 10, info.x + info.width + 12, info.y + 10, 10);
  await cdp.waitLayoutSettle(120);

  const res = await cdp.evalJson(`(() => {
    const selText = (window.getSelection()?.toString() || '').trim();
    const toolbar = document.querySelector('[data-memo-format-toolbar]');
    return { selText, toolbarOpen: Boolean(toolbar) };
  })()`);

  const passed = Boolean(res?.selText) && Boolean(res?.toolbarOpen);
  return {
    id: 'probe-01-mouse-drag-padding',
    passed,
    detail: `draggable=${info.draggableAttr} selLen=${res?.selText?.length ?? 0} toolbarOpen=${res?.toolbarOpen}`,
  };
}

async function runProbe02ItalicComputed(cdp, memoId) {
  await selectSubstringInEditor(cdp, memoId, '中文斜体 ItalicTest');
  await clickToolbarButton(cdp, '斜体');

  const res = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    const em = el?.querySelector('em');
    const btn = document.querySelector('[data-memo-format-toolbar] [aria-label="斜体"]');
    if (!em) return { hasEm: false };
    const cs = getComputedStyle(em);
    return {
      hasEm: true,
      emText: em.textContent,
      pressed: btn?.getAttribute('aria-pressed'),
      fontStyle: cs.fontStyle,
      fontSynthesisStyle: cs.fontSynthesisStyle || cs.fontSynthesis || '',
    };
  })()`);

  const passed =
    Boolean(res?.hasEm) &&
    res?.pressed === 'true' &&
    res?.fontStyle === 'italic' &&
    res?.fontSynthesisStyle !== 'none';

  return {
    id: 'probe-02-italic-computed-synthesis',
    passed,
    detail: `fontStyle=${res?.fontStyle} fontSynthesisStyle=${res?.fontSynthesisStyle} pressed=${res?.pressed}`,
  };
}

async function runProbe03LinkEnterUndo(cdp, memoId) {
  await selectSubstringInEditor(cdp, memoId, '参考文档');
  await clickToolbarButton(cdp, '插入链接');
  await sleep(60);

  const inputPt = await cdp.evalJson(`(() => {
    const inp = document.querySelector('[data-memo-format-toolbar] [aria-label="链接地址"]');
    if (!inp) return null;
    inp.focus();
    const r = inp.getBoundingClientRect();
    return { x: r.x + 12, y: r.y + r.height / 2 };
  })()`);
  if (!inputPt) {
    return { id: 'probe-03-link-enter-single-undo', passed: false, detail: 'link input missing' };
  }

  await cdp.typeCharByChar('example.com', 10);
  await cdp.pressEnter();
  await cdp.waitLayoutSettle(100);

  const afterLink = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    const a = el?.querySelector('a');
    return {
      aCount: el?.querySelectorAll('a').length ?? 0,
      divCount: el?.querySelectorAll('div').length ?? 0,
      aText: a?.textContent || '',
      href: a?.getAttribute('href') || '',
    };
  })()`);

  await cdp.pressShortcut('z');
  await cdp.waitLayoutSettle(80);
  const afterUndo = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    return { aCount: el?.querySelectorAll('a').length ?? -1 };
  })()`);

  await cdp.pressShortcut('y');
  await cdp.waitLayoutSettle(80);
  const afterRedo = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    return {
      aCount: el?.querySelectorAll('a').length ?? -1,
      divCount: el?.querySelectorAll('div').length ?? -1,
    };
  })()`);

  const passed =
    afterLink?.aCount === 1 &&
    afterLink?.divCount === 0 &&
    afterLink?.aText === '参考文档' &&
    afterLink?.href === 'https://example.com' &&
    afterUndo?.aCount === 0 &&
    afterRedo?.aCount === 1 &&
    afterRedo?.divCount === 0;

  return {
    id: 'probe-03-link-enter-single-undo',
    passed,
    detail: `linkA=${afterLink?.aCount} div=${afterLink?.divCount} undoA=${afterUndo?.aCount} redoA=${afterRedo?.aCount}`,
  };
}

async function runProbe04EmptyMemoShortcuts(cdp) {
  const memoId = await createBlankMemoAndFocus(cdp);
  await cdp.pressShortcut('e');
  await cdp.typeCharByChar('pnpm check', 10);
  // Toggle inline code OFF at collapsed caret before moving to next line
  await cdp.pressShortcut('e');
  await cdp.pressEnter();
  await cdp.pressShortcut('h', { shift: true });
  await cdp.typeCharByChar('高亮重点', 10);
  await cdp.waitLayoutSettle(80);

  const res = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    const codeText = (el?.querySelector('code')?.textContent || '').replace(/\\u200B/g, '');
    const markText = (el?.querySelector('mark')?.textContent || '').replace(/\\u200B/g, '');
    const raw = el?.textContent || '';
    return { codeText, markText, hasRawSyntax: /[\`]|==/.test(raw) };
  })()`);

  const passed =
    res?.codeText === 'pnpm check' && res?.markText === '高亮重点' && res?.hasRawSyntax === false;
  return {
    id: 'probe-04-empty-memo-shortcuts',
    passed,
    detail: `code="${res?.codeText}" mark="${res?.markText}" raw=${res?.hasRawSyntax}`,
  };
}

async function runProbe05ChecklistConservation(cdp) {
  const memoId = await createBlankMemoAndFocus(cdp);
  await cdp.typeCharByChar('第一行核心', 10);
  await cdp.pressEnter();
  await cdp.typeCharByChar('第二行任务', 10);
  await cdp.waitLayoutSettle(80);

  const clicked = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    const card = el?.parentElement;
    const btn = Array.from(card?.querySelectorAll('button') || []).find((b) => (b.title || '').includes('转为勾选清单'));
    if (!btn) return false;
    btn.click();
    return true;
  })()`);
  if (!clicked) {
    return { id: 'probe-05-checklist-line-conservation', passed: false, detail: 'checklist button missing' };
  }
  await cdp.waitLayoutSettle(100);

  const afterConvert = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    const rows = Array.from(el?.querySelectorAll('[data-memo-todo]') || []);
    const r0 = rows[0]?.getBoundingClientRect();
    return {
      count: rows.length,
      texts: rows.map((r) => (r.textContent || '').trim()),
      row0Box: r0 ? { x: r0.x, y: r0.y } : null,
    };
  })()`);

  // Click left CSS checkbox hitbox on row 1, then Ctrl+Z to revert check, then Ctrl+Z to revert checklist
  let checkedAfterClick = null;
  let checkedAfterUndo1 = null;
  let countAfterUndo2 = -1;
  if (afterConvert?.row0Box) {
    await cdp.mouseClick(afterConvert.row0Box.x + 7, afterConvert.row0Box.y + 10);
    await cdp.waitLayoutSettle(80);
    checkedAfterClick = await cdp.evalJson(`document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"] [data-memo-todo]')?.getAttribute('data-memo-todo')`);
    await cdp.evalJson(`document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]')?.focus()`);
    await cdp.pressShortcut('z');
    await cdp.waitLayoutSettle(80);
    checkedAfterUndo1 = await cdp.evalJson(`document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"] [data-memo-todo]')?.getAttribute('data-memo-todo')`);
    await cdp.pressShortcut('z');
    await cdp.waitLayoutSettle(80);
    countAfterUndo2 = await cdp.evalJson(`document.querySelectorAll('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"] [data-memo-todo]').length`);
  }

  const passed =
    afterConvert?.count === 2 &&
    afterConvert?.texts?.[0] === '第一行核心' &&
    afterConvert?.texts?.[1] === '第二行任务' &&
    checkedAfterClick === 'true' &&
    checkedAfterUndo1 === 'false' &&
    countAfterUndo2 === 0;

  return {
    id: 'probe-05-checklist-line-conservation',
    passed,
    detail: `rows=${afterConvert?.count} texts=${JSON.stringify(afterConvert?.texts)} toggle=${checkedAfterClick}->${checkedAfterUndo1} undoList=${countAfterUndo2}`,
  };
}

async function runProbe06StackedPartialClear(cdp) {
  const memoId = await createBlankMemoAndFocus(cdp);
  await cdp.typeCharByChar('核心测试重点', 10);
  await selectSubstringInEditor(cdp, memoId, '核心测试重点');

  for (const label of ['加粗', '斜体', '下划线', '删除线', '荧光高亮']) {
    await clickToolbarButton(cdp, label);
  }

  const stacked = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    const tb = document.querySelector('[data-memo-format-toolbar]');
    const pressed = ['加粗', '斜体', '下划线', '删除线', '荧光高亮'].every(
      (l) => tb?.querySelector('[aria-label="' + l + '"]')?.getAttribute('aria-pressed') === 'true'
    );
    return {
      pressed,
      hasStyle: (el?.innerHTML || '').includes('style='),
      strong: el?.querySelectorAll('strong').length ?? 0,
      em: el?.querySelectorAll('em').length ?? 0,
      u: el?.querySelectorAll('u').length ?? 0,
      s: el?.querySelectorAll('s').length ?? 0,
      mark: el?.querySelectorAll('mark').length ?? 0,
    };
  })()`);

  // Partial selection of middle 2 chars -> Clear Format MUST split without stripping neighbors
  await selectSubstringInEditor(cdp, memoId, '测试');
  await clickToolbarButton(cdp, '清除格式');

  const partial = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    return {
      strong: el?.querySelectorAll('strong').length ?? 0,
      mark: el?.querySelectorAll('mark').length ?? 0,
      text: el?.textContent || '',
    };
  })()`);

  await cdp.pressShortcut('z');
  await cdp.waitLayoutSettle(80);
  const restored = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    return {
      strong: el?.querySelectorAll('strong').length ?? 0,
      mark: el?.querySelectorAll('mark').length ?? 0,
    };
  })()`);

  const passed =
    stacked?.pressed === true &&
    stacked?.hasStyle === false &&
    stacked?.strong === 1 &&
    stacked?.em === 1 &&
    stacked?.u === 1 &&
    stacked?.s === 1 &&
    stacked?.mark === 1 &&
    partial?.strong === 2 &&
    partial?.mark === 2 &&
    partial?.text === '核心测试重点' &&
    restored?.strong === 1 &&
    restored?.mark === 1;

  return {
    id: 'probe-06-stacked-partial-clear',
    passed,
    detail: `all5Pressed=${stacked?.pressed} styleLeak=${stacked?.hasStyle} splitStrong=${partial?.strong} undoStrong=${restored?.strong}`,
  };
}

async function runProbe07BeforeInputChecklistEnter(cdp) {
  const memoId = await createBlankMemoAndFocus(cdp);
  await cdp.typeCharByChar('- [ ] ', 20);
  await cdp.typeCharByChar('核对哈希', 12);
  await cdp.pressEnter();
  await cdp.typeCharByChar('同步代码', 12);
  await cdp.waitLayoutSettle(80);

  const res = await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    const rows = Array.from(el?.querySelectorAll('[data-memo-todo="false"]') || []);
    return {
      count: rows.length,
      texts: rows.map((r) => r.textContent || ''),
      ulCount: el?.querySelectorAll('ul').length ?? -1,
      spanCheckCount: el?.querySelectorAll('[data-memo-check]').length ?? -1,
      hasNbsp: (el?.innerHTML || '').includes('&nbsp;'),
    };
  })()`);

  const passed =
    res?.count === 2 &&
    res?.texts?.[0] === '核对哈希' &&
    res?.texts?.[1] === '同步代码' &&
    res?.ulCount === 0 &&
    res?.spanCheckCount === 0 &&
    res?.hasNbsp === false;

  return {
    id: 'probe-07-beforeinput-checklist-enter',
    passed,
    detail: `rows=${res?.count} texts=${JSON.stringify(res?.texts)} nbsp=${res?.hasNbsp} spanCheck=${res?.spanCheckCount}`,
  };
}

async function runAdversarialTest(cdp) {
  await openTasksModule(cdp);
  const memoId = await createBlankMemoAndFocus(cdp);
  await cdp.typeCharByChar('中文斜体 ItalicTest 与 参考文档', 10);

  // Adversarial mutation 1: Re-inject card draggable="true" -> Probe 01 MUST fail
  await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    el?.parentElement?.setAttribute('draggable', 'true');
  })()`);
  const mut1 = await runProbe01MouseDrag(cdp, memoId);
  await cdp.evalJson(`(() => {
    const el = document.querySelector('[data-memo-wysiwyg-editor="' + ${JSON.stringify(memoId)} + '"]');
    el?.parentElement?.setAttribute('draggable', 'false');
  })()`);

  // Adversarial mutation 2: Re-inject font-synthesis: none on editor -> Probe 02 MUST fail
  await cdp.evalJson(`(() => {
    const st = document.createElement('style');
    st.id = '__adv_italic_kill__';
    st.textContent = '.vk-memo-editor, .vk-memo-editor em { font-synthesis: none !important; }';
    document.head.appendChild(st);
  })()`);
  const mut2 = await runProbe02ItalicComputed(cdp, memoId);
  await cdp.evalJson(`document.getElementById('__adv_italic_kill__')?.remove()`);

  if (mut1.passed || mut2.passed) {
    console.error('=== L2 CDP Memo Editing Adversarial Test FAILED ===');
    console.error(`  mut1 (draggable=true): ${JSON.stringify(mut1)}`);
    console.error(`  mut2 (font-synthesis:none): ${JSON.stringify(mut2)}`);
    process.exit(1);
  }

  console.log(
    `[PASS] L2 CDP Memo Editing Adversarial Falsification: caught card draggable="true" (${mut1.detail}) AND italic font-synthesis:none (${mut2.detail}).`
  );
}

async function main() {
  const isAdversarial = process.argv.includes('--adversarial-test');

  await withHeadlessCdpSession(
    { distDir: DIST_DIR, profilePrefix: 'memo-cdp-', minNavButtons: 4 },
    async (cdp) => {
      if (isAdversarial) {
        await runAdversarialTest(cdp);
        return;
      }

      await openTasksModule(cdp);
      const memoA = await createBlankMemoAndFocus(cdp);
      await cdp.typeCharByChar('中文斜体 ItalicTest 与 参考文档', 10);

      const results = [
        await runProbe01MouseDrag(cdp, memoA),
        await runProbe02ItalicComputed(cdp, memoA),
        await runProbe03LinkEnterUndo(cdp, memoA),
        await runProbe04EmptyMemoShortcuts(cdp),
        await runProbe05ChecklistConservation(cdp),
        await runProbe06StackedPartialClear(cdp),
        await runProbe07BeforeInputChecklistEnter(cdp),
      ];

      const failures = [];
      for (const r of results) {
        if (r.passed) {
          console.log(`[PASS] ${r.id} -> ${r.detail}`);
        } else {
          failures.push(`${r.id}: ${r.detail}`);
          console.error(`[FAIL] ${r.id} -> ${r.detail}`);
        }
      }

      if (failures.length > 0) {
        console.error(`\n=== L2 CDP Memo Editing Smoke Gate FAILED (${failures.length}/${results.length}) ===`);
        process.exit(1);
      }

      console.log(
        `\n=== L2 CDP Memo Editing Smoke Gate PASSED (${results.length}/${results.length} real-mouse & DOM probes, 0 regressions) ===`
      );
    }
  );
}

main().catch((err) => {
  console.error(`FATAL: ${err?.message || err}`);
  process.exit(1);
});
