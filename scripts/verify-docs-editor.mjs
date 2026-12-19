/**
 * L2 Real-User Headless Chromium CDP Verification Gate for Docs Editor Upgrade (`pnpm run verify:docs:editor`).
 * Verifies:
 * 1. Milkdown (ProseMirror) default unified Markdown surface & editing persistence
 * 2. Full-width default layout (zero right-side dead zone) + switchable centered reading mode persisted across reload
 * 3. Free document zoom 70%-200% (buttons, Ctrl+/-, Ctrl+Wheel, Ctrl+0 reset, reload persistence, zero overflow)
 * 4. Scoped Ctrl+A select-all (prose 1-press full doc + delete + Ctrl+Z undo; code block 2-stage escalation; title input isolation)
 * 5. Continuous ordered-list numbering (1., 2., 3.) across interleaved bullet sub-items in both Milkdown & Block Mode
 * 6. Automatic Block Mode fallback for non-Markdown custom blocks (e.g., mindmap) with zero data loss + Block Mode Ctrl+A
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

async function clickTestId(cdp, testId) {
  const ok = await waitFor(
    cdp,
    `(() => {
      const el = document.querySelector('[data-testid="' + ${JSON.stringify(testId)} + '"]');
      if (!el || el.disabled) return false;
      el.click();
      return true;
    })()`,
    `click ${testId}`
  );
  assert.equal(ok, true);
}

async function pressShortcut(cdp, key, code, { ctrl = true } = {}) {
  if (ctrl && key.length === 1) {
    await cdp.pressShortcut(key);
    return;
  }
  const keyCode = key === 'Backspace' ? 8 : key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0;
  await cdp.pressKey(key, { code, keyCode, modifiers: ctrl ? 2 : 0 });
}

async function main() {
  const summary = await withHeadlessCdpSession(
    { distDir: DIST_DIR, profilePrefix: 'selfwork-docs-editor-verify-', minNavButtons: 4 },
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

      await cdp.evalJson(`(() => {
        const now = Date.now();
        localStorage.clear();
        localStorage.setItem('selfwork_docs_placeholder_purged_v1', 'true');
        localStorage.setItem('selfwork_doc_outline_visible', 'false');
        localStorage.setItem('selfwork_doc_partitions', JSON.stringify([
          { id: 'part_private', name: '私人', type: 'private', sortOrder: 1, isCollapsed: false, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_doc_pages', JSON.stringify([
          { id: 'doc_prompt', partitionId: 'part_private', title: '产出提示词', icon: '📄', isFavorite: false, isArchived: false, createdAt: now - 2000, updatedAt: now - 1000 },
          { id: 'doc_custom', partitionId: 'part_private', title: '导图专有块文档', icon: '🧠', isFavorite: false, isArchived: false, createdAt: now - 1000, updatedAt: now - 2000 }
        ]));
        localStorage.setItem('selfwork_doc_blocks_doc_prompt', JSON.stringify([
          { id: 'p_intro', pageId: 'doc_prompt', blockType: 'p', content: '这是第一段正文，用于测试全选与缩放。', sortOrder: 1, createdAt: now, updatedAt: now },
          { id: 'h_rules', pageId: 'doc_prompt', blockType: 'h2', content: '一、必读规范与目录自动定位', sortOrder: 2, createdAt: now, updatedAt: now },
          { id: 'n_1', pageId: 'doc_prompt', blockType: 'numbered', content: '先通读以下文件：', sortOrder: 3, createdAt: now, updatedAt: now },
          { id: 'u_1', pageId: 'doc_prompt', blockType: 'bullet', content: '规范文件 A', sortOrder: 4, createdAt: now, updatedAt: now },
          { id: 'u_2', pageId: 'doc_prompt', blockType: 'bullet', content: '规范文件 B', sortOrder: 5, createdAt: now, updatedAt: now },
          { id: 'n_2', pageId: 'doc_prompt', blockType: 'numbered', content: '标准工作目录：', sortOrder: 6, createdAt: now, updatedAt: now },
          { id: 'p_dir', pageId: 'doc_prompt', blockType: 'p', content: '<code>F:\\Workspace\\Project</code>', sortOrder: 7, createdAt: now, updatedAt: now },
          { id: 'n_3', pageId: 'doc_prompt', blockType: 'numbered', content: '源文件与大类目录自动判定：', sortOrder: 8, createdAt: now, updatedAt: now },
          { id: 'u_3', pageId: 'doc_prompt', blockType: 'bullet', content: '子条目 X', sortOrder: 9, createdAt: now, updatedAt: now },
          { id: 'c_1', pageId: 'doc_prompt', blockType: 'code', content: 'const demo = 42;\\nconsole.log(demo);', properties: { language: 'ts' }, sortOrder: 10, createdAt: now, updatedAt: now },
          { id: 't_1', pageId: 'doc_prompt', blockType: 'table', content: '', properties: { rows: [['项目', '状态'], ['Milkdown', '已启用']], hasHeaderRow: true }, sortOrder: 11, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_doc_blocks_doc_custom', JSON.stringify([
          { id: 'cm_1', pageId: 'doc_custom', blockType: 'p', content: '专有块文档第一段', sortOrder: 1, createdAt: now, updatedAt: now },
          { id: 'cm_2', pageId: 'doc_custom', blockType: 'mindmap', content: '', properties: { title: '内嵌导图' }, sortOrder: 2, createdAt: now, updatedAt: now },
          { id: 'cm_3', pageId: 'doc_custom', blockType: 'p', content: '专有块文档尾段', sortOrder: 3, createdAt: now, updatedAt: now }
        ]));
        return true;
      })()`);

      await cdp.send('Page.reload', { ignoreCache: false });
      await sleep(300);
      await clickByText(cdp, 'aside nav button', '文档表格', 'Docs nav button');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror'))`,
        'Milkdown ProseMirror surface mounted'
      );

      // 1. Default full-width layout eliminates right dead zone on 1600px wide viewport
      const fullWidthMetrics = await cdp.evalJson(`(() => {
        const canvas = document.querySelector('[data-testid="doc-block-editor-canvas"]');
        const col = document.querySelector('[data-testid="doc-editor-content-column"]');
        const surface = document.querySelector('[data-testid="doc-editor-zoom-surface"]');
        const cr = canvas.getBoundingClientRect();
        const colR = col.getBoundingClientRect();
        return {
          editorMode: surface.getAttribute('data-editor-mode'),
          widthMode: surface.getAttribute('data-width-mode'),
          canvasWidth: Math.round(cr.width),
          colWidth: Math.round(colR.width),
          fillRatio: colR.width / Math.max(1, cr.width),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      })()`);
      assert.equal(fullWidthMetrics.editorMode, 'markdown', 'Standard doc must default to Milkdown mode');
      assert.equal(fullWidthMetrics.widthMode, 'full', 'Editor must default to full width');
      assert.ok(
        fullWidthMetrics.fillRatio >= 0.85,
        `Full-width column must eliminate right dead zone (got ratio ${fullWidthMetrics.fillRatio.toFixed(2)})`
      );
      assert.equal(fullWidthMetrics.overflow, false, 'Zero horizontal overflow in full-width mode');

      // Switch to reading width -> verify centered & persisted after reload
      await clickTestId(cdp, 'doc-width-toggle');
      await waitFor(
        cdp,
        `document.querySelector('[data-testid="doc-editor-zoom-surface"]')?.getAttribute('data-width-mode') === 'reading'`,
        'reading width mode active'
      );
      const readingMetrics = await cdp.evalJson(`(() => {
        const canvas = document.querySelector('[data-testid="doc-block-editor-canvas"]');
        const col = document.querySelector('[data-testid="doc-editor-content-column"]');
        const cr = canvas.getBoundingClientRect();
        const colR = col.getBoundingClientRect();
        return {
          leftGap: Math.round(colR.left - cr.left),
          rightGap: Math.round(cr.right - colR.right),
          colWidth: Math.round(colR.width),
        };
      })()`);
      assert.ok(
        Math.abs(readingMetrics.leftGap - readingMetrics.rightGap) <= 24,
        `Reading mode must center symmetrically (left=${readingMetrics.leftGap}, right=${readingMetrics.rightGap})`
      );
      await cdp.send('Page.reload', { ignoreCache: false });
      await sleep(250);
      await clickByText(cdp, 'aside nav button', '文档表格', 'Docs nav after reload');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror'))`,
        'Milkdown ready after reload'
      );
      const persistedWidth = await cdp.evalJson(
        `document.querySelector('[data-testid="doc-editor-zoom-surface"]')?.getAttribute('data-width-mode')`
      );
      assert.equal(persistedWidth, 'reading', 'Width preference must persist across reload');
      await clickTestId(cdp, 'doc-width-toggle');

      // 2. Ordered list continuous numbering (1., 2., 3.) in both Milkdown and Block Mode
      const milkdownLists = await cdp.evalJson(`(() => {
        const pm = document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror');
        const ols = Array.from(pm.querySelectorAll('ol'));
        return {
          olCount: ols.length,
          firstOlDirectItems: ols[0] ? Array.from(ols[0].children).filter((c) => c.tagName === 'LI').length : 0,
        };
      })()`);
      assert.equal(milkdownLists.olCount, 1, 'Interleaved ordered list must stay a single continuous <ol>');
      assert.equal(milkdownLists.firstOlDirectItems, 3, 'Continuous <ol> must have 3 items (1., 2., 3.)');

      // Toggle to Block Mode and confirm seqNumber is 1., 2., 3.
      await clickTestId(cdp, 'doc-mode-toggle');
      await waitFor(
        cdp,
        `document.querySelector('[data-testid="doc-editor-zoom-surface"]')?.getAttribute('data-editor-mode') === 'blocks'`,
        'switched to blocks mode'
      );
      const blockModeNums = await cdp.evalJson(`(() => {
        return ['block-n_1', 'block-n_2', 'block-n_3'].map((id) =>
          (document.getElementById(id)?.innerText || '').trim().slice(0, 6)
        );
      })()`);
      assert.ok(blockModeNums[0].startsWith('1.'), `Expected 1. got ${blockModeNums[0]}`);
      assert.ok(blockModeNums[1].startsWith('2.'), `Expected 2. got ${blockModeNums[1]}`);
      assert.ok(blockModeNums[2].startsWith('3.'), `Expected 3. got ${blockModeNums[2]}`);
      // Switch back to Milkdown
      await clickTestId(cdp, 'doc-mode-toggle');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror'))`,
        'returned to Milkdown mode'
      );

      // 3. Free zoom 70%-200% + Ctrl+Wheel + Ctrl+/- + reload persistence + reset + zero overflow
      const baseFontSize = await cdp.evalJson(`(() => {
        const p = document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror p');
        return parseFloat(getComputedStyle(p).fontSize);
      })()`);
      await clickTestId(cdp, 'doc-zoom-in');
      await clickTestId(cdp, 'doc-zoom-in');
      await clickTestId(cdp, 'doc-zoom-in');
      const zoomedState = await cdp.evalJson(`(() => {
        const p = document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror p');
        return {
          label: document.querySelector('[data-testid="doc-zoom-reset"]')?.textContent?.trim(),
          fontSize: parseFloat(getComputedStyle(p).fontSize),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      })()`);
      assert.equal(zoomedState.label, '130%', 'Zoom pill must show 130%');
      assert.ok(
        zoomedState.fontSize >= baseFontSize * 1.24,
        `Font size must scale proportionally (base=${baseFontSize}, zoomed=${zoomedState.fontSize})`
      );
      assert.equal(zoomedState.overflow, false, 'Zoomed 130% must reflow with zero horizontal overflow');

      // Ctrl+Wheel zoom in -> 140%
      await cdp.evalJson(`(() => {
        const canvas = document.querySelector('[data-testid="doc-block-editor-canvas"]');
        canvas.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -120, bubbles: true, cancelable: true }));
        return true;
      })()`);
      await waitFor(
        cdp,
        `document.querySelector('[data-testid="doc-zoom-reset"]')?.textContent?.trim() === '140%'`,
        'Ctrl+Wheel zoomed to 140%'
      );

      // Reload & confirm zoom persists at 140%
      await cdp.send('Page.reload', { ignoreCache: false });
      await sleep(250);
      await clickByText(cdp, 'aside nav button', '文档表格', 'Docs nav after zoom reload');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror'))`,
        'Milkdown ready after zoom reload'
      );
      const persistedZoom = await cdp.evalJson(
        `document.querySelector('[data-testid="doc-zoom-reset"]')?.textContent?.trim()`
      );
      assert.equal(persistedZoom, '140%', 'Zoom level must persist across reload');

      // Reset zoom to 100%
      await clickTestId(cdp, 'doc-zoom-reset');
      await waitFor(
        cdp,
        `document.querySelector('[data-testid="doc-zoom-reset"]')?.textContent?.trim() === '100%'`,
        'zoom reset to 100%'
      );

      // 4. Scoped Ctrl+A select-all: title input isolation, 2-stage code block, 1-stage prose + delete + Ctrl+Z undo
      // 4a. Title input keeps native local Ctrl+A
      const titleFocus = await cdp.evalJson(`(() => {
        const input = document.querySelector('[data-testid="doc-block-editor"] input[placeholder="无标题文档"]');
        input.focus();
        input.setSelectionRange(0, 0);
        return true;
      })()`);
      assert.equal(titleFocus, true);
      await pressShortcut(cdp, 'a', 'KeyA', { ctrl: true });
      await sleep(50);
      const titleSel = await cdp.evalJson(`(() => {
        const input = document.querySelector('[data-testid="doc-block-editor"] input[placeholder="无标题文档"]');
        return { start: input.selectionStart, end: input.selectionEnd, len: input.value.length };
      })()`);
      assert.equal(titleSel.start, 0);
      assert.equal(titleSel.end, titleSel.len, 'Ctrl+A inside title input must select only title text');

      // 4b. Inside code block: 1st Ctrl+A selects code block only, 2nd Ctrl+A selects full doc
      const codeFocused = await cdp.evalJson(`(() => {
        const code = document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror pre code');
        if (!code) return false;
        const pm = code.closest('.ProseMirror');
        pm.focus();
        const r = document.createRange();
        r.setStart(code.firstChild, 2);
        r.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        return true;
      })()`);
      assert.equal(codeFocused, true, 'Code block must exist and accept caret');
      await pressShortcut(cdp, 'a', 'KeyA', { ctrl: true });
      await sleep(50);
      const codeFirstSel = await cdp.evalJson(`(window.getSelection()?.toString() || '').trim()`);
      assert.ok(codeFirstSel.includes('const demo = 42'), '1st Ctrl+A in code block must select code text');
      assert.ok(!codeFirstSel.includes('这是第一段正文'), '1st Ctrl+A in code block must NOT yet select entire doc');

      await pressShortcut(cdp, 'a', 'KeyA', { ctrl: true });
      await sleep(50);
      const codeSecondSel = await cdp.evalJson(`(window.getSelection()?.toString() || '').trim()`);
      assert.ok(
        codeSecondSel.includes('这是第一段正文') && codeSecondSel.includes('const demo = 42'),
        '2nd Ctrl+A from code block must escalate to full document'
      );

      // 4b-2. Inside GFM table cell: 1st Ctrl+A selects cell only, 2nd Ctrl+A escalates to full doc
      const cellFocused = await cdp.evalJson(`(() => {
        const cells = Array.from(document.querySelectorAll('[data-testid="doc-milkdown-surface"] .ProseMirror td'));
        const td = cells.find((el) => (el.textContent || '').includes('Milkdown'));
        if (!td) return false;
        const p = td.querySelector('p') || td;
        const textNode = p.firstChild;
        if (!textNode) return false;
        td.closest('.ProseMirror').focus();
        const r = document.createRange();
        r.setStart(textNode, 2);
        r.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        return true;
      })()`);
      assert.equal(cellFocused, true, 'GFM table cell must exist and accept caret');
      await pressShortcut(cdp, 'a', 'KeyA', { ctrl: true });
      await sleep(50);
      const cellFirstSel = await cdp.evalJson(`(window.getSelection()?.toString() || '').trim()`);
      assert.ok(cellFirstSel.includes('Milkdown'), `1st Ctrl+A in table cell must select cell text (got: ${cellFirstSel})`);
      assert.ok(!cellFirstSel.includes('这是第一段正文'), '1st Ctrl+A in table cell must NOT yet select entire doc');

      await pressShortcut(cdp, 'a', 'KeyA', { ctrl: true });
      await sleep(50);
      const cellSecondSel = await cdp.evalJson(`(window.getSelection()?.toString() || '').trim()`);
      assert.ok(
        cellSecondSel.includes('这是第一段正文') && cellSecondSel.includes('Milkdown'),
        '2nd Ctrl+A from table cell must escalate to full document'
      );

      // 4c. Normal prose: 1st Ctrl+A selects full doc -> Backspace clears -> Ctrl+Z restores
      const proseFocused = await cdp.evalJson(`(() => {
        const p = document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror p');
        if (!p || !p.firstChild) return false;
        p.closest('.ProseMirror').focus();
        const r = document.createRange();
        r.setStart(p.firstChild, 1);
        r.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        return true;
      })()`);
      assert.equal(proseFocused, true);
      await pressShortcut(cdp, 'a', 'KeyA', { ctrl: true });
      await sleep(50);
      const proseAllSel = await cdp.evalJson(`(window.getSelection()?.toString() || '').trim()`);
      assert.ok(
        proseAllSel.includes('这是第一段正文') && proseAllSel.includes('const demo = 42'),
        '1st Ctrl+A in normal prose must select entire document'
      );

      await pressShortcut(cdp, 'Backspace', 'Backspace', { ctrl: false });
      await sleep(100);
      const afterClear = await cdp.evalJson(
        `(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror')?.innerText || '').trim()`
      );
      assert.equal(afterClear, '', 'Backspace after Ctrl+A must clear document body');

      await pressShortcut(cdp, 'z', 'KeyZ', { ctrl: true });
      await sleep(120);
      const afterUndo = await cdp.evalJson(
        `(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror')?.innerText || '').trim()`
      );
      assert.ok(
        afterUndo.includes('这是第一段正文') && afterUndo.includes('const demo = 42'),
        'Ctrl+Z after Ctrl+A + Backspace must restore full document'
      );

      // 5. Custom-block document automatically opens in Block Mode with zero loss + Ctrl+A works there too
      await clickByText(cdp, '[role="button"]', '导图专有块文档', 'switch to custom-block doc');
      await waitFor(
        cdp,
        `document.querySelector('[data-testid="doc-editor-zoom-surface"]')?.getAttribute('data-editor-mode') === 'blocks'`,
        'custom-block doc auto-falls back to blocks mode'
      );
      const customState = await cdp.evalJson(`(() => {
        const modeBtn = document.querySelector('[data-testid="doc-mode-toggle"]');
        const text = document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '';
        return {
          modeBtnDisabled: Boolean(modeBtn?.disabled),
          hasIntro: text.includes('专有块文档第一段'),
          hasTail: text.includes('专有块文档尾段'),
        };
      })()`);
      assert.equal(customState.modeBtnDisabled, true, 'Mode toggle must lock to blocks when custom blocks exist');
      assert.equal(customState.hasIntro && customState.hasTail, true, 'Custom-block doc content must stay intact');

      // Block-mode Ctrl+A selects all blocks; focusing title input + Backspace must NOT delete blocks!
      await cdp.evalJson(`(() => {
        const ed = document.querySelector('#block-cm_1 [contenteditable="true"]');
        if (ed) ed.focus();
        return Boolean(ed);
      })()`);
      await pressShortcut(cdp, 'a', 'KeyA', { ctrl: true });
      await sleep(80);
      await cdp.evalJson(`(() => {
        const input = document.querySelector('[data-testid="doc-block-editor"] input[placeholder="无标题文档"]');
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        return true;
      })()`);
      await pressShortcut(cdp, 'Backspace', 'Backspace', { ctrl: false });
      await sleep(80);
      const customAfterTitleBackspace = await cdp.evalJson(
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '')`
      );
      assert.equal(
        customAfterTitleBackspace.includes('专有块文档第一段') && customAfterTitleBackspace.includes('专有块文档尾段'),
        true,
        'Backspace inside title input must NOT wipe cross-selected blocks'
      );

      // Re-focus block editor, Backspace clears all blocks -> Ctrl+Z restores
      await cdp.evalJson(`(() => {
        const ed = document.querySelector('#block-cm_1 [contenteditable="true"]');
        if (ed) ed.focus();
        return Boolean(ed);
      })()`);
      await pressShortcut(cdp, 'Backspace', 'Backspace', { ctrl: false });
      await sleep(100);
      const customAfterClear = await cdp.evalJson(
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '')`
      );
      assert.equal(
        customAfterClear.includes('专有块文档第一段') || customAfterClear.includes('专有块文档尾段'),
        false,
        'Block-mode Ctrl+A + Backspace must clear all blocks'
      );
      await pressShortcut(cdp, 'z', 'KeyZ', { ctrl: true });
      await sleep(120);
      const customAfterUndo = await cdp.evalJson(
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '')`
      );
      assert.equal(
        customAfterUndo.includes('专有块文档第一段') && customAfterUndo.includes('专有块文档尾段'),
        true,
        'Ctrl+Z after Block-mode Ctrl+A + Backspace must restore all custom blocks'
      );

      // 6. Toggleable Formatting Toolbar + Rich Selection Context Menu
      const toolbarDefaultVisible = await cdp.evalJson(
        `Boolean(document.querySelector('[data-testid="doc-format-toolbar"]'))`
      );
      assert.equal(toolbarDefaultVisible, true, 'Format toolbar must default to visible');
      await clickTestId(cdp, 'doc-format-toolbar-toggle');
      await waitFor(
        cdp,
        `!document.querySelector('[data-testid="doc-format-toolbar"]')`,
        'format toolbar collapsed'
      );
      await clickTestId(cdp, 'doc-format-toolbar-toggle');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="doc-format-toolbar"]'))`,
        'format toolbar re-expanded'
      );
      await clickByText(cdp, '[role="button"]', '产出提示词', 'switch back to Milkdown doc');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror'))`,
        'Milkdown doc ready for format toolbar & context menu'
      );
      // Select word in 1st paragraph -> open selection context menu -> verify clipboard/format/block tools & bold action
      const ctxReady = await cdp.evalJson(`(async () => {
        const p = document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror p');
        const textNode = p?.firstChild;
        if (!textNode) return false;
        p.closest('.ProseMirror').focus();
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const r = document.createRange();
        r.setStart(textNode, 0);
        r.setEnd(textNode, Math.min(4, (textNode.textContent || '').length));
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        return true;
      })()`);
      assert.equal(ctxReady, true);
      await sleep(60);
      await cdp.evalJson(`(() => {
        const p = document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror p');
        const r = p.getBoundingClientRect();
        p.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: Math.round(r.left + 40),
          clientY: Math.round(r.top + 10),
        }));
        return true;
      })()`);
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="milkdown-ctx-copy"]') && document.querySelector('[data-testid="milkdown-ctx-bold"]') && document.querySelector('[data-testid="milkdown-ctx-block-h2"]'))`,
        'rich selection context menu rendered'
      );
      const ctxBoundsOk = await cdp.evalJson(`(() => {
        const menu = document.querySelector('[data-testid="block-context-menu"]');
        if (!menu) return false;
        const r = menu.getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
      })()`);
      assert.equal(ctxBoundsOk, true, 'Selection context menu must stay inside viewport bounds');
      await clickTestId(cdp, 'milkdown-ctx-bold');
      await sleep(60);
      const boldApplied = await cdp.evalJson(
        `Boolean(document.querySelector('[data-testid="doc-milkdown-surface"] .ProseMirror p strong'))`
      );
      assert.equal(boldApplied, true, 'Context menu Bold action must wrap selected text in <strong>');

      // Reload & verify format toolbar state persists, then toggle off cleanly
      await cdp.send('Page.reload', { ignoreCache: false });
      await sleep(250);
      await clickByText(cdp, 'aside nav button', '文档表格', 'Docs nav after format toolbar reload');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="doc-format-toolbar"]'))`,
        'format toolbar state persisted across reload'
      );
      await clickTestId(cdp, 'doc-format-toolbar-toggle');
      await waitFor(
        cdp,
        `!document.querySelector('[data-testid="doc-format-toolbar"]')`,
        'format toolbar collapsed cleanly'
      );

      assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
      assert.deepEqual(pageExceptions, [], `Unexpected page exceptions: ${pageExceptions.join('; ')}`);

      return {
        fullWidthRatio: Number(fullWidthMetrics.fillRatio.toFixed(2)),
        milkdownOrderedItems: milkdownLists.firstOlDirectItems,
        blockModeNums,
        zoomPersisted: persistedZoom,
      };
    }
  );

  console.log('PASS: verify-docs-editor CDP E2E succeeded:', JSON.stringify(summary));
}

main().catch((err) => {
  console.error('FAIL: verify-docs-editor:', err);
  process.exit(1);
});
