/**
 * Real-User Headless Chromium CDP E2E Verification Gate for Docs AI Automation (`pnpm run verify:docs:ai`).
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, withHeadlessCdpSession } from './cdp-harness.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const TEST_SECRET = 'sk-test-secret-docs-ai-9999';

const HOOK_SOURCE = `(() => {
  let apiKeyMemory = '';
  let slowAttempt = 0;
  const activeStreams = new Map();
  let configState = {
    providerPreset: 'opencode_go',
    baseUrl: 'https://opencode.ai/zen/go/v1',
    model: 'mock-model',
    hasApiKey: false,
    temperature: 0.7,
    maxTokens: 2048,
    timeoutMs: 60000,
    autoApplyLowRisk: false,
    defaultLanguage: 'zh-CN',
  };

  function publicConfig() {
    return { ...configState };
  }

  function emitDone(onEvent, requestId, content, toolCalls = []) {
    if (content) {
      onEvent({ type: 'delta', requestId, content });
    }
    onEvent({
      type: 'done',
      requestId,
      message: { content, toolCalls },
      finishReason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
    });
  }

  function parseActivePageId(systemText) {
    const m = systemText.match(/当前文档：pageId=([^，\\n]+)/);
    return m ? m[1].trim() : '';
  }

  function parseSelection(systemText) {
    const m = systemText.match(/当前选区：blockId=([^，\\n]+)，occurrence=(\\d+)，文本=(\\S.*)/);
    if (!m) return null;
    let selectedText = '';
    try {
      selectedText = JSON.parse(m[3].trim());
    } catch {
      selectedText = m[3].trim();
    }
    return {
      blockId: m[1].trim(),
      occurrence: Number(m[2]) || 1,
      selectedText,
    };
  }

  function readPageBlocks(pageId) {
    try {
      const raw = localStorage.getItem('selfwork_doc_blocks_' + pageId);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  window.__SELFWORK_AI_TEST_HOOK__ = {
    getConfig() {
      return publicConfig();
    },
    saveConfig(input) {
      if (input.clearApiKey) {
        apiKeyMemory = '';
        configState.hasApiKey = false;
      }
      if (typeof input.providerPreset === 'string' && input.providerPreset) {
        configState.providerPreset = input.providerPreset;
      }
      if (typeof input.baseUrl === 'string' && input.baseUrl) {
        configState.baseUrl = input.baseUrl;
      }
      if (typeof input.model === 'string') {
        configState.model = input.model;
      }
      if (typeof input.temperature === 'number') {
        configState.temperature = input.temperature;
      }
      if (typeof input.maxTokens === 'number') {
        configState.maxTokens = input.maxTokens;
      }
      if (typeof input.timeoutMs === 'number') {
        configState.timeoutMs = input.timeoutMs;
      }
      if (typeof input.autoApplyLowRisk === 'boolean') {
        configState.autoApplyLowRisk = input.autoApplyLowRisk;
      }
      if (typeof input.defaultLanguage === 'string' && input.defaultLanguage) {
        configState.defaultLanguage = input.defaultLanguage;
      }
      if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
        apiKeyMemory = input.apiKey.trim();
        configState.hasApiKey = Boolean(apiKeyMemory);
      }
      return publicConfig();
    },
    listModels() {
      return [{ id: 'glm-4.7' }, { id: 'mock-model' }];
    },
    testConnection() {
      if (!configState.hasApiKey) {
        return {
          ok: false,
          status: 401,
          latencyMs: 5,
          modelCount: 0,
          sampleModels: [],
          errorCode: 'missing_api_key',
          message: 'missing api key',
        };
      }
      return {
        ok: true,
        status: 200,
        latencyMs: 12,
        modelCount: 2,
        sampleModels: ['glm-4.7', 'mock-model'],
        errorCode: null,
        message: null,
      };
    },
    cancelStream(requestId) {
      const entry = activeStreams.get(requestId);
      if (!entry) return false;
      clearTimeout(entry.timer);
      activeStreams.delete(requestId);
      entry.onEvent({
        type: 'error',
        requestId,
        code: 'cancelled',
        message: '已停止生成',
        retryable: false,
      });
      entry.resolve();
      return true;
    },
    streamChat({ requestId, request, onEvent }) {
      return new Promise((resolve) => {
        const msgs = Array.isArray(request.messages) ? request.messages : [];
        const systemText = msgs[0]?.role === 'system' ? String(msgs[0].content || '') : '';
        const nonSystem = msgs.slice(1);
        let lastUserIdx = -1;
        for (let i = nonSystem.length - 1; i >= 0; i -= 1) {
          if (nonSystem[i]?.role === 'user') {
            lastUserIdx = i;
            break;
          }
        }
        const lastUserText = lastUserIdx >= 0 ? String(nonSystem[lastUserIdx].content || '') : '';
        const toolsAfterUser = lastUserIdx >= 0 ? nonSystem.slice(lastUserIdx + 1).filter((m) => m?.role === 'tool') : [];
        const lastTool = toolsAfterUser.length > 0 ? toolsAfterUser[toolsAfterUser.length - 1] : null;
        const activePageId = parseActivePageId(systemText);
        const sel = parseSelection(systemText);

        // 1. Slash generation (no tools passed)
        if (!request.tools || request.tools.length === 0) {
          const md = [
            '## 待办清单',
            '',
            '- [ ] 确认发布范围',
            '- [ ] 完成回归验证',
            '',
            '| 项目 | 状态 |',
            '| --- | --- |',
            '| 待办清单 | 已生成 |',
            '| 对比表 | 已生成 |',
          ].join('\\n');
          setTimeout(() => {
            emitDone(onEvent, requestId, md, []);
            resolve();
          }, 10);
          return;
        }

        // 2. Slow stream stop & retry test
        if (lastUserText.includes('慢速生成示例')) {
          slowAttempt += 1;
          if (slowAttempt === 1) {
            onEvent({ type: 'delta', requestId, content: '正在生成…' });
            const timer = setTimeout(() => {
              activeStreams.delete(requestId);
              emitDone(onEvent, requestId, '正在生成…（超时兜底完成）', []);
              resolve();
            }, 3000);
            activeStreams.set(requestId, { onEvent, resolve, timer });
            return;
          }
          setTimeout(() => {
            emitDone(onEvent, requestId, '慢速生成已完成', []);
            resolve();
          }, 10);
          return;
        }

        // 3. Hidden follow-up: user picked a candidate document
        const docChoiceMatch = lastUserText.match(/^用户已选择目标文档：pageId=([^，。]+)/);
        if (docChoiceMatch) {
          const chosenPageId = docChoiceMatch[1].trim();
          const blocks = readPageBlocks(chosenPageId);
          const target = blocks.find((b) => String(b.content || '').includes('待改进项'));
          const blockId = target ? target.id : blocks[0]?.id || '';
          setTimeout(() => {
            emitDone(onEvent, requestId, '', [
              {
                id: 'tc_doc_edit_' + Date.now(),
                name: 'propose_doc_edits',
                arguments: JSON.stringify({
                  pageId: chosenPageId,
                  summary: '修改风险第二条',
                  operations: [
                    {
                      op: 'replace_text',
                      blockId,
                      search: '待改进项',
                      replacement: '提前准备备选供应商',
                    },
                  ],
                }),
              },
            ]);
            resolve();
          }, 10);
          return;
        }

        // 4. Hidden follow-up: user picked a candidate content block
        const contentChoiceMatch = lastUserText.match(/^用户已选择目标内容：pageId=([^，。]+)，blockId=([^，。]+)/);
        if (contentChoiceMatch) {
          const chosenPageId = contentChoiceMatch[1].trim();
          const chosenBlockId = contentChoiceMatch[2].trim();
          setTimeout(() => {
            emitDone(onEvent, requestId, '', [
              {
                id: 'tc_content_edit_' + Date.now(),
                name: 'propose_doc_edits',
                arguments: JSON.stringify({
                  pageId: chosenPageId,
                  summary: '修改重复提示',
                  operations: [
                    {
                      op: 'replace_text',
                      blockId: chosenBlockId,
                      search: '重复提示',
                      replacement: '唯一提示',
                    },
                  ],
                }),
              },
            ]);
            resolve();
          }, 10);
          return;
        }

        // 5. Selection quick action (floating toolbar / context menu)
        if (sel && sel.blockId && sel.selectedText) {
          setTimeout(() => {
            emitDone(onEvent, requestId, '', [
              {
                id: 'tc_sel_' + Date.now(),
                name: 'propose_doc_edits',
                arguments: JSON.stringify({
                  pageId: activePageId,
                  summary: '润色选区文本',
                  operations: [
                    {
                      op: 'replace_text',
                      blockId: sel.blockId,
                      search: sel.selectedText,
                      replacement: '需要精炼',
                      occurrence: sel.occurrence || 1,
                    },
                  ],
                }),
              },
            ]);
            resolve();
          }, 10);
          return;
        }

        // 6. Content ambiguity prompt
        if (lastUserText.includes('修改重复提示')) {
          if (!lastTool) {
            setTimeout(() => {
              emitDone(onEvent, requestId, '', [
                {
                  id: 'tc_find_' + Date.now(),
                  name: 'find_content',
                  arguments: JSON.stringify({ pageId: activePageId, quote: '重复提示' }),
                },
              ]);
              resolve();
            }, 10);
            return;
          }
          setTimeout(() => {
            emitDone(onEvent, requestId, '找到两处匹配内容，请选择要修改的位置。', []);
            resolve();
          }, 10);
          return;
        }

        // 7. Table cell fill prompt
        if (lastUserText.includes('把表格数据第一行第一列改成已确认')) {
          const blocks = readPageBlocks(activePageId);
          const tbl = blocks.find((b) => b.blockType === 'table');
          setTimeout(() => {
            emitDone(onEvent, requestId, '', [
              {
                id: 'tc_tbl_' + Date.now(),
                name: 'propose_doc_edits',
                arguments: JSON.stringify({
                  pageId: activePageId,
                  summary: '更新表格单元格',
                  operations: [
                    {
                      op: 'update_table_cells',
                      blockId: tbl ? tbl.id : 'b_tbl',
                      updates: [{ row: 1, col: 0, value: '已确认' }],
                    },
                  ],
                }),
              },
            ]);
            resolve();
          }, 10);
          return;
        }

        // 8. Document ambiguity search prompt
        if (lastUserText.includes('把风险第二条改成提前准备备选供应商')) {
          if (!lastTool) {
            setTimeout(() => {
              emitDone(onEvent, requestId, '', [
                {
                  id: 'tc_search_' + Date.now(),
                  name: 'search_documents',
                  arguments: JSON.stringify({ titleHint: '项目复盘' }),
                },
              ]);
              resolve();
            }, 10);
            return;
          }
          setTimeout(() => {
            emitDone(onEvent, requestId, '找到两篇同名文档，请选择要编辑的文档。', []);
            resolve();
          }, 10);
          return;
        }

        // 9. Create document prompt
        if (lastUserText.includes('新建文档记录发布检查')) {
          setTimeout(() => {
            emitDone(onEvent, requestId, '', [
              {
                id: 'tc_create_' + Date.now(),
                name: 'propose_create_document',
                arguments: JSON.stringify({
                  title: 'AI 发布检查',
                  markdown: '# 发布检查\\n\\n- [ ] 备份\\n- [ ] 验证',
                  reason: '用户请求新建发布检查文档',
                }),
              },
            ]);
            resolve();
          }, 10);
          return;
        }

        setTimeout(() => {
          emitDone(onEvent, requestId, '已处理完成。', []);
          resolve();
        }, 10);
      });
    },
  };
})();`;

async function waitFor(cdp, expr, label, timeoutMs = 6000, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await cdp.evalJson(expr);
    if (val) return val;
    await sleep(intervalMs);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function clickByText(cdp, selector, textNeedle, label) {
  const pt = await waitFor(
    cdp,
    `(() => {
      const nodes = Array.from(document.querySelectorAll(${JSON.stringify(selector)}));
      const el = nodes.find((n) => (n.textContent || '').includes(${JSON.stringify(textNeedle)}));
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

async function clickTestId(cdp, testId, { last = false, withinSelector = '' } = {}) {
  const ok = await waitFor(
    cdp,
    `(() => {
      const root = ${withinSelector ? `document.querySelector(${JSON.stringify(withinSelector)})` : 'document'};
      if (!root) return false;
      const list = Array.from(root.querySelectorAll('[data-testid="' + ${JSON.stringify(testId)} + '"]'));
      const el = ${last ? 'list[list.length - 1]' : 'list[0]'};
      if (!el || el.disabled) return false;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      el.click();
      return true;
    })()`,
    `click ${testId}`
  );
  assert.equal(ok, true, `Failed to click ${testId}`);
}

async function setInputValue(cdp, selector, value) {
  const ok = await waitFor(
    cdp,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`,
    `set value on ${selector}`
  );
  assert.equal(ok, true);
}

async function sendAiPrompt(cdp, text) {
  await setInputValue(cdp, '[data-testid="ai-input"]', text);
  await clickTestId(cdp, 'ai-send-btn');
}

async function readBlocksStorage(cdp, pageId) {
  return cdp.evalJson(`(() => {
    const raw = localStorage.getItem('selfwork_doc_blocks_' + ${JSON.stringify(pageId)});
    return raw ? JSON.parse(raw) : [];
  })()`);
}

async function selectBlockSubstring(cdp, blockId, needle) {
  const ok = await waitFor(
    cdp,
    `(() => {
      const editor = document.querySelector('#block-' + ${JSON.stringify(blockId)} + ' [contenteditable="true"]');
      if (!editor) return false;
      editor.scrollIntoView({ block: 'center' });
      editor.focus();
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent || '';
        const idx = text.indexOf(${JSON.stringify(needle)});
        if (idx >= 0) {
          const range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, idx + ${JSON.stringify(needle)}.length);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
          return true;
        }
      }
      return false;
    })()`,
    `select "${needle}" in ${blockId}`
  );
  assert.equal(ok, true);
}

async function assertNoSecretLeak(cdp) {
  const leaked = await cdp.evalJson(`(() => {
    const secret = ${JSON.stringify(TEST_SECRET)};
    const inText = (document.body?.innerText || '').includes(secret);
    const inHtml = (document.documentElement?.innerHTML || '').includes(secret);
    const storageHits = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      const v = k ? localStorage.getItem(k) || '' : '';
      if (v.includes(secret)) storageHits.push(k);
    }
    return { inText, inHtml, storageHits };
  })()`);
  assert.equal(leaked.inText, false, 'Secret must never appear in document.body.innerText');
  assert.equal(leaked.inHtml, false, 'Secret must never appear in DOM HTML');
  assert.deepEqual(leaked.storageHits, [], 'Secret must never appear in localStorage');
}

async function main() {
  const summary = await withHeadlessCdpSession(
    { distDir: DIST_DIR, profilePrefix: 'selfwork-docs-ai-verify-', minNavButtons: 4 },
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
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK_SOURCE });

      await cdp.evalJson(`(() => {
        const now = Date.now();
        localStorage.setItem('selfwork_docs_placeholder_purged_v1', 'true');
        localStorage.setItem('selfwork_doc_partitions', JSON.stringify([
          { id: 'part_private', name: '私人', type: 'private', sortOrder: 1, isCollapsed: false, createdAt: now, updatedAt: now },
          { id: 'part_recent', name: '最近', type: 'recent', sortOrder: 2, isCollapsed: false, createdAt: now, updatedAt: now },
          { id: 'part_favorite', name: '收藏', type: 'favorite', sortOrder: 3, isCollapsed: false, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_doc_pages', JSON.stringify([
          { id: 'doc_main', partitionId: 'part_private', title: '主文档 发布复盘', icon: '📄', isFavorite: false, isArchived: false, createdAt: now - 3000, updatedAt: now - 1000 },
          { id: 'doc_amb_a', partitionId: 'part_private', title: '项目复盘', icon: '📘', isFavorite: false, isArchived: false, createdAt: now - 2000, updatedAt: now - 2000 },
          { id: 'doc_amb_b', partitionId: 'part_private', title: '项目复盘', icon: '📙', isFavorite: false, isArchived: false, createdAt: now - 2000, updatedAt: now - 2000 }
        ]));
        localStorage.setItem('selfwork_doc_blocks_doc_main', JSON.stringify([
          { id: 'b_h1', pageId: 'doc_main', blockType: 'h1', content: '发布复盘', sortOrder: 1, createdAt: now, updatedAt: now },
          { id: 'b_sel', pageId: 'doc_main', blockType: 'p', content: '旧文案 需要润色', sortOrder: 2, createdAt: now, updatedAt: now },
          { id: 'b_dup1', pageId: 'doc_main', blockType: 'p', content: '第一处 重复提示', sortOrder: 3, createdAt: now, updatedAt: now },
          { id: 'b_dup2', pageId: 'doc_main', blockType: 'p', content: '第二处 重复提示', sortOrder: 4, createdAt: now, updatedAt: now },
          { id: 'b_tbl', pageId: 'doc_main', blockType: 'table', content: '', properties: { rows: [['项目', '状态'], ['旧状态', '进行中']], hasHeaderRow: true }, sortOrder: 5, createdAt: now, updatedAt: now },
          { id: 'b_empty', pageId: 'doc_main', blockType: 'p', content: '', sortOrder: 6, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_doc_blocks_doc_amb_a', JSON.stringify([
          { id: 'amb_a_1', pageId: 'doc_amb_a', blockType: 'p', content: '风险第二条：待改进项', sortOrder: 1, createdAt: now, updatedAt: now }
        ]));
        localStorage.setItem('selfwork_doc_blocks_doc_amb_b', JSON.stringify([
          { id: 'amb_b_1', pageId: 'doc_amb_b', blockType: 'p', content: '风险第二条：待改进项', sortOrder: 1, createdAt: now, updatedAt: now }
        ]));
        return true;
      })()`);

      await cdp.send('Page.reload', { ignoreCache: false });
      await waitFor(cdp, `document.querySelectorAll('aside nav button').length >= 4`, 'app mount after reload');
      await cdp.waitLayoutSettle(120);

      // 1. Open Docs and AI panel -> verify no-key state
      await clickByText(cdp, 'aside nav button', '文档表格', 'Docs nav button');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('旧文案 需要润色')`,
        'doc_main editor ready'
      );

      await clickTestId(cdp, 'docs-ai-toggle-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="docs-ai-panel"]'))`, 'AI panel open');
      const noKeyState = await cdp.evalJson(`({
        hasNotice: Boolean(document.querySelector('[data-testid="ai-no-key-notice"]')),
        sendDisabled: Boolean(document.querySelector('[data-testid="ai-send-btn"]')?.disabled),
      })`);
      assert.equal(noKeyState.hasNotice, true, 'Panel must show no-key prompt before config');
      assert.equal(noKeyState.sendDisabled, true, 'Send button must stay disabled without key');

      // 2. Open Settings -> AI, fetch models, save key, test connection, verify no secret leak
      await clickTestId(cdp, 'ai-open-settings-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-settings-section"]'))`, 'AI settings section');
      const navCurrent = await cdp.evalJson(
        `document.querySelector('[data-testid="settings-nav-ai"]')?.getAttribute('aria-current')`
      );
      assert.equal(navCurrent, 'page', 'AI settings nav item should be active');

      await clickTestId(cdp, 'ai-settings-fetch-models');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-model-option"]').length >= 2`,
        'fetched model options'
      );
      await clickTestId(cdp, 'ai-model-option');
      await setInputValue(cdp, '[data-testid="ai-settings-api-key"]', TEST_SECRET);
      await clickTestId(cdp, 'ai-settings-save');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="ai-settings-status"]')?.textContent || '').includes('已保存配置') && (document.querySelector('[data-testid="ai-settings-key-status"]')?.textContent || '').includes('已保存 API Key')`,
        'config saved status'
      );
      const keyInputAfterSave = await cdp.evalJson(
        `document.querySelector('[data-testid="ai-settings-api-key"]')?.value ?? null`
      );
      assert.equal(keyInputAfterSave, '', 'API key input must be cleared after save');
      await assertNoSecretLeak(cdp);

      await clickTestId(cdp, 'ai-settings-test');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="ai-settings-status"]')?.textContent || '').includes('连接成功')`,
        'connection test status'
      );
      await clickTestId(cdp, 'settings-modal-close-btn');
      await waitFor(cdp, `!document.querySelector('[data-testid="global-settings-modal"]')`, 'settings closed');
      await waitFor(cdp, `!document.querySelector('[data-testid="ai-no-key-notice"]')`, 'no-key notice cleared');

      // 3. Selection floating button -> quick action -> reject (0 writes) -> context menu AI -> apply -> undo
      await selectBlockSubstring(cdp, 'b_sel', '需要润色');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="floating-ai-btn"]'))`, 'floating AI button');
      await clickTestId(cdp, 'floating-ai-btn');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="ai-selection-chip"]')?.textContent || '').includes('需要润色')`,
        'selection chip visible'
      );
      await clickTestId(cdp, 'ai-quick-polish');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="pending"]').length === 1`,
        'selection polish pending proposal'
      );
      const blocksBeforeReject = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksBeforeReject.find((b) => b.id === 'b_sel')?.content.includes('需要润色'),
        true,
        'Block must remain unchanged while proposal is pending'
      );
      await clickTestId(cdp, 'ai-proposal-reject', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="rejected"]').length === 1`,
        'selection proposal rejected'
      );
      const blocksAfterReject = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksAfterReject.find((b) => b.id === 'b_sel')?.content.includes('需要润色'),
        true,
        'Rejecting proposal must perform zero document writes'
      );

      // Context menu AI quick action on selection
      await selectBlockSubstring(cdp, 'b_sel', '需要润色');
      const ctxOpened = await cdp.evalJson(`(() => {
        const ed = document.querySelector('#block-b_sel [contenteditable="true"]');
        if (!ed) return false;
        const r = ed.getBoundingClientRect();
        ed.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: Math.round(r.left + 30),
          clientY: Math.round(r.top + 10),
        }));
        return true;
      })()`);
      assert.equal(ctxOpened, true);
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="block-ctx-ai-polish"]'))`, 'context menu AI polish');
      await clickTestId(cdp, 'block-ctx-ai-polish');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="pending"]').length === 1`,
        'context menu polish pending proposal'
      );
      await clickTestId(cdp, 'ai-proposal-apply', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('需要精炼')`,
        'selection edit applied to canvas'
      );
      const blocksAfterApply = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(blocksAfterApply.find((b) => b.id === 'b_sel')?.content.includes('需要精炼'), true);

      await clickTestId(cdp, 'ai-proposal-undo', { last: true });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('旧文案 需要润色')`,
        'selection edit undone on canvas'
      );

      // 4. Content ambiguity candidates -> pick b_dup2 -> apply
      await sendAiPrompt(cdp, '修改重复提示');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-choice-content"]').length === 2`,
        '2 ambiguous content choices'
      );
      const chosenContent = await cdp.evalJson(`(() => {
        const btns = Array.from(document.querySelectorAll('[data-testid="ai-choice-content"]'));
        const b = btns.find((el) => (el.getAttribute('data-choice-id') || '').includes('b_dup2'));
        if (!b) return false;
        b.click();
        return true;
      })()`);
      assert.equal(chosenContent, true, 'Must click b_dup2 content candidate');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="pending"]').length === 1`,
        'content candidate proposal pending'
      );
      await clickTestId(cdp, 'ai-proposal-apply', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('第二处 唯一提示')`,
        'b_dup2 updated in canvas'
      );
      const blocksAfterContentChoice = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(blocksAfterContentChoice.find((b) => b.id === 'b_dup1')?.content.includes('重复提示'), true);
      assert.equal(blocksAfterContentChoice.find((b) => b.id === 'b_dup2')?.content.includes('唯一提示'), true);

      // 5. Table cell edit
      await sendAiPrompt(cdp, '把表格数据第一行第一列改成已确认');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="pending"]').length === 1`,
        'table cell edit proposal pending'
      );
      await clickTestId(cdp, 'ai-proposal-apply', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('已确认')`,
        'table cell updated in canvas'
      );
      const blocksAfterTable = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(blocksAfterTable.find((b) => b.id === 'b_tbl')?.properties?.rows?.[1]?.[0], '已确认');

      // 6. Document ambiguity search -> select doc_amb_b -> apply -> return to doc_main
      await sendAiPrompt(cdp, '把风险第二条改成提前准备备选供应商');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-choice-document"]').length === 2`,
        '2 ambiguous document choices'
      );
      const chosenDoc = await cdp.evalJson(`(() => {
        const btns = Array.from(document.querySelectorAll('[data-testid="ai-choice-document"]'));
        const b = btns.find((el) => (el.getAttribute('data-choice-id') || '').includes('doc_amb_b'));
        if (!b) return false;
        b.click();
        return true;
      })()`);
      assert.equal(chosenDoc, true, 'Must click doc_amb_b candidate');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="pending"]').length === 1`,
        'doc_amb_b edit proposal pending'
      );
      await clickTestId(cdp, 'ai-proposal-apply', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('提前准备备选供应商')`,
        'doc_amb_b updated in canvas'
      );
      const ambABlocks = await readBlocksStorage(cdp, 'doc_amb_a');
      const ambBBlocks = await readBlocksStorage(cdp, 'doc_amb_b');
      assert.equal(ambABlocks[0]?.content.includes('待改进项'), true, 'Unselected doc_amb_a must remain untouched');
      assert.equal(ambBBlocks[0]?.content.includes('提前准备备选供应商'), true, 'Selected doc_amb_b must update');

      // Navigate back to doc_main for /ai slash test
      await clickByText(cdp, '[role="button"]', '主文档 发布复盘', 'switch back to doc_main');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('发布复盘')`,
        'doc_main restored'
      );

      // 7. `/ai <instruction>` + Enter structured block generation
      const focusedEmpty = await waitFor(
        cdp,
        `(() => {
          const ed = document.querySelector('#block-b_empty [contenteditable="true"]');
          if (!ed) return false;
          ed.scrollIntoView({ block: 'center' });
          ed.focus();
          return true;
        })()`,
        'focus b_empty'
      );
      assert.equal(focusedEmpty, true);
      await cdp.send('Input.insertText', { text: '/ai 生成待办清单和对比表' });
      await sleep(30);
      await cdp.pressEnter();
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="pending"]').length === 1`,
        'slash /ai proposal pending'
      );
      await clickTestId(cdp, 'ai-proposal-apply', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('确认发布范围')`,
        'slash generated todo & table rendered'
      );
      const blocksAfterSlash = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(blocksAfterSlash.some((b) => b.blockType === 'todo'), true, 'Slash must generate todo block');
      assert.equal(blocksAfterSlash.some((b) => b.blockType === 'table' && JSON.stringify(b.properties).includes('对比表')), true);

      // 8. Create document: reject (0 pages created) -> re-request & apply (new page navigated + blocks persisted)
      await sendAiPrompt(cdp, '新建文档记录发布检查');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-kind="create"][data-proposal-status="pending"]').length === 1`,
        'create proposal pending'
      );
      await clickTestId(cdp, 'ai-proposal-reject', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-kind="create"][data-proposal-status="pending"]',
      });
      const pagesAfterReject = await cdp.evalJson(`JSON.parse(localStorage.getItem('selfwork_doc_pages') || '[]')`);
      assert.equal(pagesAfterReject.some((p) => p.title === 'AI 发布检查'), false, 'Rejected create must not add page');

      await sendAiPrompt(cdp, '新建文档记录发布检查');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-kind="create"][data-proposal-status="pending"]').length === 1`,
        'second create proposal pending'
      );
      await clickTestId(cdp, 'ai-proposal-apply', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-kind="create"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor"] input[placeholder="无标题文档"]')?.value || '') === 'AI 发布检查'`,
        'navigated to newly created page'
      );
      const pagesAfterCreate = await cdp.evalJson(`JSON.parse(localStorage.getItem('selfwork_doc_pages') || '[]')`);
      const createdPage = pagesAfterCreate.find((p) => p.title === 'AI 发布检查');
      assert.equal(Boolean(createdPage), true, 'Created page must persist in localStorage');
      const createdBlocks = await readBlocksStorage(cdp, createdPage.id);
      assert.equal(createdBlocks.some((b) => b.blockType === 'todo' && b.content.includes('备份')), true);

      // 9. Stop streaming & retry without mutating blocks
      const blocksBeforeStop = JSON.stringify(await readBlocksStorage(cdp, createdPage.id));
      await sendAiPrompt(cdp, '慢速生成示例');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-stop-btn"]'))`, 'stop button visible');
      await clickTestId(cdp, 'ai-stop-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-stopped-status"]'))`, 'stopped status visible');
      const blocksAfterStop = JSON.stringify(await readBlocksStorage(cdp, createdPage.id));
      assert.equal(blocksAfterStop, blocksBeforeStop, 'Stopping stream must not mutate document blocks');

      await clickTestId(cdp, 'ai-retry-btn', { last: true });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="ai-message-list"]')?.innerText || '').includes('慢速生成已完成')`,
        'retry completed cleanly'
      );

      // 10. Session history, audit log, secret check, reload persistence
      const auditActions = await cdp.evalJson(
        `JSON.parse(localStorage.getItem('selfwork_docs_ai_audit_v1') || '[]').map((a) => a.action)`
      );
      for (const expectedAction of ['proposal_rejected', 'proposal_applied', 'proposal_undone', 'create_rejected', 'create_applied']) {
        assert.equal(auditActions.includes(expectedAction), true, `Audit log must contain ${expectedAction}`);
      }

      await clickTestId(cdp, 'ai-history-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-session-menu"]'))`, 'session history menu');
      const sessionCountBefore = await cdp.evalJson(`document.querySelectorAll('[data-testid="ai-session-item"]').length`);
      assert.equal(sessionCountBefore >= 1, true, 'Session history must contain saved sessions');
      await clickTestId(cdp, 'ai-new-session');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-empty-hint"]'))`, 'new empty session');
      await assertNoSecretLeak(cdp);

      // Reload & verify session persists across reload
      await cdp.send('Page.reload', { ignoreCache: false });
      await waitFor(cdp, `document.querySelectorAll('aside nav button').length >= 4`, 'remount after final reload');
      await clickByText(cdp, 'aside nav button', '文档表格', 'Docs nav after reload');
      await clickTestId(cdp, 'docs-ai-toggle-btn');
      await clickTestId(cdp, 'ai-history-btn');
      const sessionCountAfterReload = await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-session-item"]').length`,
        'session restored after reload'
      );
      assert.equal(sessionCountAfterReload >= 1, true, 'Session history must survive page reload');

      await assertNoSecretLeak(cdp);
      assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join('; ')}`);
      assert.deepEqual(pageExceptions, [], `Unexpected page exceptions: ${pageExceptions.join('; ')}`);

      return {
        sessionCountAfterReload,
        auditCount: auditActions.length,
        createdPageId: createdPage.id,
      };
    }
  );

  console.log('PASS: verify-docs-ai CDP E2E succeeded:', JSON.stringify(summary));
}

main().catch((err) => {
  console.error('FAIL: verify-docs-ai:', err);
  process.exit(1);
});
