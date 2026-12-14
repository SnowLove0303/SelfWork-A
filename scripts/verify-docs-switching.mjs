/**
 * L2 Real-User Headless Chromium CDP Verification Gate for Docs Instant Switching & Progressive Rendering (`pnpm run verify:docs`).
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

async function clickElementByText(cdp, selector, textNeedle, label) {
  const pt = await cdp.evalJson(`(() => {
    const nodes = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
    const el = nodes.find((n) => (n.textContent || '').includes(${JSON.stringify(textNeedle)}));
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  if (!pt) throw new Error(`Target not found: ${label} (${selector} ~ "${textNeedle}")`);
  await cdp.mouseClick(pt.x, pt.y);
}

async function main() {
  const result = await withHeadlessCdpSession(
    { distDir: DIST_DIR, profilePrefix: 'selfwork-docs-verify-', minNavButtons: 4 },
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
          // Ignore non-JSON frame
        }
      });

      await cdp.setViewport(1440, 900);

      // Seed realistic workspace: regular doc, 240-block long doc (headings + code + mermaid), backlink source doc, and table collection
      await cdp.evalJson(`(() => {
        const now = Date.now();
        localStorage.setItem('selfwork_docs_placeholder_purged_v1', 'true');
        localStorage.setItem('selfwork_doc_partitions', JSON.stringify([
          { id: 'part_private', name: '私人', type: 'private', sortOrder: 1, isCollapsed: false, createdAt: now, updatedAt: now },
          { id: 'part_recent', name: '最近', type: 'recent', sortOrder: 2, isCollapsed: false, createdAt: now, updatedAt: now },
          { id: 'part_favorite', name: '收藏', type: 'favorite', sortOrder: 3, isCollapsed: false, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_doc_pages', JSON.stringify([
          { id: 'doc_alpha', partitionId: 'part_private', title: 'Alpha 常规文档', icon: '📄', isFavorite: false, isArchived: false, createdAt: now - 3000, updatedAt: now - 1000 },
          { id: 'doc_long', partitionId: 'part_private', title: 'Beta 240块长文档', icon: '📚', isFavorite: false, isArchived: false, createdAt: now - 2000, updatedAt: now - 2000 },
          { id: 'doc_ref', partitionId: 'part_private', title: 'Gamma 双向引用源', icon: '🔗', isFavorite: false, isArchived: false, createdAt: now - 1000, updatedAt: now - 3000 }
        ]));
        localStorage.setItem('selfwork_doc_blocks_doc_alpha', JSON.stringify([
          { id: 'alpha_b1', pageId: 'doc_alpha', blockType: 'h1', content: 'Alpha 第一章', sortOrder: 1, createdAt: now, updatedAt: now },
          { id: 'alpha_b2', pageId: 'doc_alpha', blockType: 'p', content: 'UNIQUE_ALPHA_BODY_TOKEN_9876', sortOrder: 2, createdAt: now, updatedAt: now }
        ]));
        const longBlocks = [];
        for (let i = 0; i < 240; i++) {
          if (i % 30 === 0) {
            longBlocks.push({
              id: 'long_b_' + i,
              pageId: 'doc_long',
              blockType: i === 0 ? 'h1' : 'h2',
              content: 'Section_' + i + (i === 210 ? ' DEEP_TARGET_HEADING' : ''),
              sortOrder: i + 1,
              createdAt: now,
              updatedAt: now
            });
          } else if (i % 45 === 10) {
            longBlocks.push({
              id: 'long_b_' + i,
              pageId: 'doc_long',
              blockType: 'code',
              content: 'def compute_' + i + '(items):\\n    return [x * 2 for x in items if x > 0]',
              properties: { language: 'python', lineNumbers: true },
              sortOrder: i + 1,
              createdAt: now,
              updatedAt: now
            });
          } else {
            longBlocks.push({
              id: 'long_b_' + i,
              pageId: 'doc_long',
              blockType: 'p',
              content: 'LONG_DOC_PARAGRAPH_ROW_' + i + ' 内容流水线压测段落。',
              sortOrder: i + 1,
              createdAt: now,
              updatedAt: now
            });
          }
        }
        localStorage.setItem('selfwork_doc_blocks_doc_long', JSON.stringify(longBlocks));
        localStorage.setItem('selfwork_doc_blocks_doc_ref', JSON.stringify([
          { id: 'ref_b1', pageId: 'doc_ref', blockType: 'p', content: '指向 <a data-page-link="true" href="#/page/doc_alpha">Alpha 常规文档</a>', sortOrder: 1, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_db_collections', JSON.stringify([
          { id: 'col_perf', partitionId: 'part_private', name: 'Delta 性能指标表', schema: { col_title: { id: 'col_title', name: '名称', type: 'text', width: 280 } }, views: [{ id: 'v1', name: '全部', type: 'table' }], isFavorite: false, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_db_rows_col_perf', JSON.stringify([
          { id: 'row_perf_1', collectionId: 'col_perf', cells: { col_title: 'TABLE_CACHE_ROW_READY' }, sortOrder: 1, createdAt: now, updatedAt: now }
        ]));
        return true;
      })()`);

      await cdp.send('Page.reload', { ignoreCache: false });
      await sleep(300);

      // 1. Enter 文档表格 module
      await clickElementByText(cdp, 'aside nav button', '文档表格', 'Docs nav button');
      await sleep(120);

      const initialDocState = await cdp.evalJson(`(() => {
        const loadingText = document.body.innerText.includes('加载中...');
        const editorText = document.querySelector('[data-testid="doc-block-editor"]')?.innerText || '';
        return { loadingText, hasAlphaBody: editorText.includes('UNIQUE_ALPHA_BODY_TOKEN_9876'), hasBacklink: editorText.includes('Gamma 双向引用源') };
      })()`);
      assert.equal(initialDocState.loadingText, false, 'DocsView must hydrate from cache without showing 加载中...');
      assert.equal(initialDocState.hasAlphaBody, true, 'Alpha doc body must be visible immediately');
      assert.equal(initialDocState.hasBacklink, true, 'BacklinksPanel must resolve indexed backlinks');

      // 2. Switch to 240-block doc and verify ZERO stale Alpha flash + progressive chunk mounting + deep outline jump
      const switchTiming = await cdp.evalJson(`(() => {
        const items = Array.from(document.querySelectorAll('[role="button"]'));
        const target = items.find((el) => (el.textContent || '').includes('Beta 240块长文档'));
        if (!target) return { error: 'Beta item not found' };
        const t0 = performance.now();
        target.click();
        return { t0 };
      })()`);
      assert.equal(Boolean(switchTiming.error), false, switchTiming.error || 'Beta click ok');

      // Immediately after click (~16ms), verify new title and first batch appear with ZERO stale Alpha token
      await sleep(24);
      const immediateLong = await cdp.evalJson(`(() => {
        const canvas = document.querySelector('[data-testid="doc-block-editor-canvas"]');
        const titleInput = document.querySelector('[data-testid="doc-block-editor"] input[placeholder="无标题文档"]');
        const mountedBlocks = canvas ? canvas.querySelectorAll('[id^="block-"]').length : 0;
        const text = canvas ? canvas.innerText : '';
        return {
          title: titleInput ? titleInput.value : '',
          mountedBlocks,
          hasStaleAlpha: text.includes('UNIQUE_ALPHA_BODY_TOKEN_9876'),
          hasFirstLong: text.includes('Section_0')
        };
      })()`);
      assert.equal(immediateLong.title, 'Beta 240块长文档', 'Title must switch cleanly');
      assert.equal(immediateLong.hasStaleAlpha, false, 'Old Alpha blocks must NEVER flash under Beta title');
      assert.equal(immediateLong.hasFirstLong, true, 'Initial chunk of Beta doc must render immediately');

      // Click deep outline heading (Section_210 DEEP_TARGET_HEADING) even while progressive slices run or right after
      await clickElementByText(cdp, '[data-testid="doc-block-editor"] [role="button"]', 'DEEP_TARGET_HEADING', 'Deep outline heading');
      await sleep(120);
      const deepJumpState = await cdp.evalJson(`(() => {
        const targetEl = document.getElementById('block-long_b_210');
        return { exists: Boolean(targetEl) };
      })()`);
      assert.equal(deepJumpState.exists, true, 'Deep outline jump must synchronously expand progressive render limit to target block');

      // Wait for progressive mounting to finish all 240 blocks
      await sleep(300);
      const fullLongCount = await cdp.evalJson(`(() => {
        const canvas = document.querySelector('[data-testid="doc-block-editor-canvas"]');
        return canvas ? canvas.querySelectorAll('[id^="block-"]').length : 0;
      })()`);
      assert.equal(fullLongCount, 240, 'All 240 blocks must complete progressive mounting cleanly');

      // 3. Switch to TableDatabaseView collection
      await clickElementByText(cdp, '[role="button"]', 'Delta 性能指标表', 'Delta collection');
      await sleep(80);
      const tableCheck = await cdp.evalJson(`document.body.innerText.includes('TABLE_CACHE_ROW_READY')`);
      assert.equal(tableCheck, true, 'TableDatabaseView must hydrate cached rows immediately');

      // 4. Rapid round-trip switch back to Alpha and Beta without horizontal overflow or console errors
      await clickElementByText(cdp, '[role="button"]', 'Alpha 常规文档', 'Alpha return');
      await sleep(30);
      const backToAlpha = await cdp.evalJson(`(() => {
        const text = document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '';
        const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        return { hasAlpha: text.includes('UNIQUE_ALPHA_BODY_TOKEN_9876'), overflow };
      })()`);
      assert.equal(backToAlpha.hasAlpha, true, 'Switching back to Alpha renders immediately');
      assert.equal(backToAlpha.overflow, false, 'No horizontal overflow allowed');

      assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
      assert.deepEqual(pageExceptions, [], `Unexpected page exceptions: ${pageExceptions.join('; ')}`);

      return { immediateLongMounted: immediateLong.mountedBlocks, fullLongCount };
    }
  );

  console.log('PASS: verify-docs-switching CDP probe succeeded:', JSON.stringify(result));
}

main().catch((err) => {
  console.error('FAIL: verify-docs-switching:', err);
  process.exit(1);
});
