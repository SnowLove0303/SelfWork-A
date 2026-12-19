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
  let stopResendAttempt = 0;
  let inlineAttempt = 0;
  let richAttempt = 0;
  let retryRecoverAttempt = 0;
  let streamCalls = 0;
  let lastSystem = '';
  const activeStreams = new Map();
  try {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(t) {
          window.__copiedText = String(t);
          return Promise.resolve();
        },
      },
    });
  } catch (err) {
    // Clipboard override is best-effort in headless Chromium.
  }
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
    customInstructions: '',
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
    getDebug() {
      return { streamCalls, lastSystem, customInstructions: configState.customInstructions || '' };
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
      if (typeof input.customInstructions === 'string') {
        configState.customInstructions = input.customInstructions.trim().slice(0, 4000);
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
      if (entry.delayedCancel) {
        setTimeout(() => entry.resolve(), 450);
      } else {
        entry.resolve();
      }
      return true;
    },
    streamChat({ requestId, request, onEvent }) {
      return new Promise((resolve) => {
        streamCalls += 1;
        const msgs = Array.isArray(request.messages) ? request.messages : [];
        const systemText = msgs[0]?.role === 'system' ? String(msgs[0].content || '') : '';
        lastSystem = systemText;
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

        // 0a. Phase 0: Milkdown inline /ai stream (check before docContext-matching handlers)
        if (lastUserText.includes('生成一行测试总结')) {
          setTimeout(() => {
            onEvent({ type: 'delta', requestId, content: '行内 AI 生成测试总结' });
            onEvent({
              type: 'done',
              requestId,
              message: { content: '行内 AI 生成测试总结', toolCalls: [] },
              finishReason: 'stop',
              usage: { totalTokens: 32 },
            });
            resolve();
          }, 10);
          return;
        }

        // 0b. Phase 0: TableDatabaseView AI Autofill
        if (lastUserText.includes('批量归纳状态标签')) {
          setTimeout(() => {
            const payload = JSON.stringify([{ rowId: 'db_row_1', value: '已完成' }]);
            onEvent({ type: 'delta', requestId, content: payload });
            onEvent({
              type: 'done',
              requestId,
              message: { content: payload, toolCalls: [] },
              finishReason: 'stop',
              usage: { totalTokens: 28 },
            });
            resolve();
          }, 10);
          return;
        }

        // 0. Inline selection rewrite (no tools, inline-review system prompt)
        if (systemText.includes('行内选区改写助手')) {
          inlineAttempt += 1;
          const rewrite = inlineAttempt === 1 ? '行内改写建议文本' : '行内改写建议 v2';
          setTimeout(() => {
            onEvent({ type: 'delta', requestId, content: rewrite.slice(0, 3) });
            setTimeout(() => {
              onEvent({ type: 'delta', requestId, content: rewrite.slice(3) });
              setTimeout(() => {
                onEvent({
                  type: 'done',
                  requestId,
                  message: { content: '', toolCalls: [] },
                  finishReason: 'stop',
                });
                resolve();
              }, 380);
            }, 20);
          }, 10);
          return;
        }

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

        // 2.1 Stop then immediate resend race (old cancelled run settles late)
        if (lastUserText.includes('停止后立即重发示例')) {
          stopResendAttempt += 1;
          if (stopResendAttempt === 1) {
            onEvent({ type: 'delta', requestId, content: '旧任务输出中…' });
            const timer = setTimeout(() => {
              activeStreams.delete(requestId);
              emitDone(onEvent, requestId, '旧任务迟到的输出', []);
              resolve();
            }, 3000);
            activeStreams.set(requestId, { onEvent, resolve, timer, delayedCancel: true });
            return;
          }
          onEvent({ type: 'delta', requestId, content: '新任务重新开始…' });
          const timer = setTimeout(() => {
            activeStreams.delete(requestId);
            emitDone(onEvent, requestId, '立即重发已完成', []);
            resolve();
          }, 900);
          activeStreams.set(requestId, { onEvent, resolve, timer });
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

        // 4.5 Rich markdown, citations & XSS sanitization verification
        if (lastUserText.includes('渲染富文本与引用示例')) {
          richAttempt += 1;
          setTimeout(() => {
            if (richAttempt === 1) {
              const NL = String.fromCharCode(10);
              const FENCE = String.fromCharCode(96).repeat(3);
              const md = [
                '## 富文本渲染验证',
                '',
                '| 项目 | 状态 |',
                '| --- | --- |',
                '| 表格 | 正常 |',
                '',
                FENCE + 'js',
                'const safe = 1 < 2 && "ok";',
                FENCE,
                '',
                '行内公式 $E = mc^2$ 与块公式：',
                '',
                '$$',
                'a^2 + b^2 = c^2',
                '$$',
                '',
                '<script>window.__aiXss = 99</script>',
                '<img src="x" onerror="window.__aiXss = 98">',
                '[危险链接](javascript:window.__aiXss=7)',
                '',
                '[引用文档](swdoc://' + activePageId + '#b_sel)',
                '[大写引用](SWDOC://' + activePageId + '#b_sel)',
                '[无效引用](swdoc://missing_page)',
                '[语法无效引用](swdoc://bad_page!)',
              ].join(NL);
              onEvent({ type: 'delta', requestId, content: md.slice(0, 24) });
              onEvent({ type: 'delta', requestId, content: md.slice(24) });
              onEvent({
                type: 'done',
                requestId,
                message: { content: md, toolCalls: [] },
                finishReason: 'stop',
                usage: { promptTokens: 120, completionTokens: 80, totalTokens: 200 },
              });
            } else {
              emitDone(onEvent, requestId, '重新生成后的回复：安全 Markdown 正常。', []);
            }
            resolve();
          }, 15);
          return;
        }

        // 4.6 Truncated output (finishReason=length)
        if (lastUserText.includes('触发长度截断示例')) {
          setTimeout(() => {
            onEvent({ type: 'delta', requestId, content: '截断输出内容…' });
            onEvent({
              type: 'done',
              requestId,
              message: { content: '截断输出内容…', toolCalls: [] },
              finishReason: 'length',
              usage: { totalTokens: 512 },
            });
            resolve();
          }, 10);
          return;
        }

        // 4.7 Auth failure error action card
        if (lastUserText.includes('触发认证失败示例')) {
          setTimeout(() => {
            onEvent({
              type: 'error',
              requestId,
              code: 'auth_failed',
              message: 'API Key 无效或已过期',
              retryable: false,
            });
            resolve();
          }, 10);
          return;
        }

        // 4.8 Context overflow error action card (agent may auto-compact once)
        if (lastUserText.includes('触发上下文溢出示例')) {
          setTimeout(() => {
            onEvent({
              type: 'error',
              requestId,
              code: 'context_overflow',
              message: '上下文超出模型窗口',
              retryable: false,
            });
            resolve();
          }, 10);
          return;
        }

        // 4.9 Retryable provider error auto-recovery
        if (lastUserText.includes('触发模型重试恢复示例')) {
          retryRecoverAttempt += 1;
          setTimeout(() => {
            if (retryRecoverAttempt === 1) {
              onEvent({
                type: 'error',
                requestId,
                code: 'provider_error',
                message: '上游服务暂时不可用',
                retryable: true,
              });
              resolve();
            } else {
              emitDone(onEvent, requestId, '模型重试后已恢复', []);
              resolve();
            }
          }, 10);
          return;
        }

        // 4.10b Phase 0: Wide Diff two-block edit, and DB Autofill

        if (lastUserText.includes('生成两块差异测试')) {
          if (!lastTool) {
            setTimeout(() => {
              emitDone(onEvent, requestId, '', [
                {
                  id: 'tc_widediff_' + Date.now(),
                  name: 'propose_doc_edits',
                  arguments: JSON.stringify({
                    pageId: activePageId,
                    summary: '两块差异提案',
                    operations: [
                      {
                        op: 'replace_text',
                        blockId: 'b_sel',
                        search: '持久化提案已应用',
                        replacement: '宽屏选择一已应用',
                      },
                      {
                        op: 'replace_text',
                        blockId: 'b_dup1',
                        search: '第一处',
                        replacement: '未勾选不应改',
                      },
                    ],
                  }),
                },
              ]);
              resolve();
            }, 10);
            return;
          }
          setTimeout(() => {
            emitDone(onEvent, requestId, '已生成两块差异提案。', []);
            resolve();
          }, 10);
          return;
        }

        // 4.10 Pending proposal for reload persistence verification
        if (lastUserText.includes('待持久化提案示例')) {
          if (!lastTool) {
            setTimeout(() => {
              emitDone(onEvent, requestId, '', [
                {
                  id: 'tc_persist_' + Date.now(),
                  name: 'propose_doc_edits',
                  arguments: JSON.stringify({
                    pageId: activePageId,
                    summary: '持久化待确认提案',
                    operations: [
                      {
                        op: 'replace_text',
                        blockId: 'b_sel',
                        search: '旧文案',
                        replacement: '持久化提案已应用',
                      },
                    ],
                  }),
                },
              ]);
              resolve();
            }, 10);
            return;
          }
          setTimeout(() => {
            emitDone(onEvent, requestId, '已生成待确认提案。', []);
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

async function setSelectValue(cdp, selector, value) {
  const ok = await waitFor(
    cdp,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      if (setter) setter.call(el, ${JSON.stringify(value)});
      else el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`,
    `set select value on ${selector}`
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
    `(async () => {
      const blockHost = document.getElementById('block-' + ${JSON.stringify(blockId)});
      const editor = blockHost?.querySelector('[contenteditable="true"]') || blockHost;
      if (!editor) return false;
      const focusTarget = editor.closest('[contenteditable="true"]') || editor;
      editor.scrollIntoView({ block: 'center' });
      focusTarget.focus();
      await new Promise((r) => requestAnimationFrame(() => r()));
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
          { id: 'doc_amb_b', partitionId: 'part_private', title: '项目复盘', icon: '📙', isFavorite: false, isArchived: false, createdAt: now - 2000, updatedAt: now - 2000 },
          { id: 'doc_db_phase0', partitionId: 'part_private', title: 'AI填充测试表', icon: '📊', isDatabase: true, dbCollectionId: 'col_phase0', isFavorite: false, isArchived: false, createdAt: now - 4000, updatedAt: now - 4000 }
        ]));
        localStorage.setItem('selfwork_db_collections', JSON.stringify([
          {
            id: 'col_phase0',
            name: 'AI填充测试表',
            format: 'table',
            schema: {
              c_title: { id: 'c_title', name: '任务名称', type: 'text', width: 180 },
              c_status: { id: 'c_status', name: 'AI状态', type: 'text', width: 160 }
            },
            views: [{ id: 'v1', name: '默认视图', type: 'table', filterRules: [], sortRules: [] }],
            createdAt: now,
            updatedAt: now
          }
        ]));
        localStorage.setItem('selfwork_db_rows_col_phase0', JSON.stringify([
          { id: 'db_row_1', collectionId: 'col_phase0', cells: { c_title: '发布清单', c_status: '' }, sortOrder: 1, createdAt: now, updatedAt: now }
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
      const dockMetrics = await cdp.evalJson(`(() => {
        const stage = document.querySelector('[data-testid="docs-main-stage"]');
        const panel = document.querySelector('[data-testid="docs-ai-panel"]');
        if (!stage || !panel) return null;
        const sr = stage.getBoundingClientRect();
        const pr = panel.getBoundingClientRect();
        return {
          stageRight: Math.round(sr.right),
          panelLeft: Math.round(pr.left),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      })()`);
      assert.ok(
        dockMetrics && dockMetrics.stageRight <= dockMetrics.panelLeft + 1 && !dockMetrics.overflow,
        `AI panel must dock side-by-side without overlapping editor stage: ${JSON.stringify(dockMetrics)}`
      );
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

      // 2.1 New settings affordances: default auto-apply off + opt-in warning + model hints
      const settingsDefaults = await cdp.evalJson(`({
        autoApplyChecked: Boolean(document.querySelector('[data-testid="ai-settings-auto-apply"]')?.checked),
        warning: document.querySelector('[data-testid="ai-settings-auto-apply-warning"]')?.textContent || '',
        hints: document.querySelector('[data-testid="ai-settings-model-hints"]')?.textContent || '',
        hasCustomInstructions: Boolean(document.querySelector('[data-testid="ai-settings-custom-instructions"]')),
        hasSkillTemplate: Boolean(document.querySelector('[data-testid="ai-settings-skill-template"]')),
      })`);
      assert.equal(settingsDefaults.autoApplyChecked, false, 'Auto-apply low risk must default off');
      assert.equal(settingsDefaults.warning.includes('默认关闭'), true, 'Auto-apply opt-in warning must be visible');
      assert.equal(settingsDefaults.hints.includes('muse-ember-1.1'), true, 'Model hints must show recommended model');
      assert.equal(settingsDefaults.hasCustomInstructions, true, 'Custom instructions textarea must exist');
      assert.equal(settingsDefaults.hasSkillTemplate, true, 'Skill template select must exist');

      await clickTestId(cdp, 'ai-settings-preset-custom');
      await waitFor(
        cdp,
        `(() => {
          const hints = document.querySelector('[data-testid="ai-settings-model-hints"]');
          return Boolean(hints && !hints.querySelector('[data-testid="ai-settings-model-hint-recommended"]'));
        })()`,
        'custom preset must hide empty recommended model button'
      );
      await clickTestId(cdp, 'ai-settings-preset-opencode_go');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-settings-model-hint-recommended"]'))`,
        'recommended model button restored for opencode_go preset'
      );

      await clickTestId(cdp, 'ai-settings-model-hint-recommended');
      const hintedModel = await cdp.evalJson(
        `document.querySelector('[data-testid="ai-settings-model"]')?.value || ''`
      );
      assert.equal(hintedModel, 'muse-ember-1.1', 'Clicking recommended model hint must fill model ID');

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

      // 2.2 Custom instructions + skill template + explicit opt-in toggle persist
      await setInputValue(cdp, '[data-testid="ai-settings-custom-instructions"]', '回复保持简洁。');
      await setSelectValue(cdp, '[data-testid="ai-settings-skill-template"]', 'meeting_minutes');
      await clickTestId(cdp, 'ai-settings-apply-template');
      const mergedInstructions = await waitFor(
        cdp,
        `(() => {
          const v = document.querySelector('[data-testid="ai-settings-custom-instructions"]')?.value || '';
          return v.includes('回复保持简洁。') && v.length > '回复保持简洁。'.length ? v : null;
        })()`,
        'skill template appended to custom instructions'
      );
      assert.equal(mergedInstructions.startsWith('回复保持简洁。'), true, 'Existing custom instructions must be kept');
      await clickTestId(cdp, 'ai-settings-save');
      await waitFor(
        cdp,
        `window.__SELFWORK_AI_TEST_HOOK__.getConfig().customInstructions.includes('回复保持简洁。')`,
        'custom instructions saved'
      );
      const savedInstructions = await cdp.evalJson(
        `window.__SELFWORK_AI_TEST_HOOK__.getConfig().customInstructions || ''`
      );
      assert.equal(savedInstructions.length > '回复保持简洁。'.length, true, 'Skill template must persist with instructions');

      await clickTestId(cdp, 'ai-settings-auto-apply');
      await clickTestId(cdp, 'ai-settings-save');
      await waitFor(
        cdp,
        `window.__SELFWORK_AI_TEST_HOOK__.getConfig().autoApplyLowRisk === true`,
        'explicit auto-apply opt-in persisted'
      );
      await clickTestId(cdp, 'ai-settings-auto-apply');
      await clickTestId(cdp, 'ai-settings-save');
      await waitFor(
        cdp,
        `window.__SELFWORK_AI_TEST_HOOK__.getConfig().autoApplyLowRisk === false`,
        'auto-apply reset to default off'
      );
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
        const host = document.getElementById('block-b_sel');
        const ed = host?.querySelector('[contenteditable="true"]') || host;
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
          const host = document.getElementById('block-b_empty');
          const ed = host?.querySelector('[contenteditable="true"]') || host;
          if (!ed) return false;
          ed.scrollIntoView({ block: 'center' });
          const focusTarget = ed.closest('[contenteditable="true"]') || ed;
          focusTarget.focus();
          const range = document.createRange();
          range.selectNodeContents(ed);
          range.collapse(false);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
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
        `Boolean(document.querySelector('[data-testid="milkdown-inline-ai-panel"]'))`,
        'inline /ai bar opened for slash'
      );
      await clickTestId(cdp, 'milkdown-inline-ai-panel');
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

      // 9.1 Return to doc_main & new session for harness feature verification
      await clickByText(cdp, '[role="button"]', '主文档 发布复盘', 'switch back to doc_main for harness checks');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('旧文案 需要润色')`,
        'doc_main ready for harness checks'
      );
      await clickTestId(cdp, 'ai-new-session');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-empty-hint"]'))`, 'new session for harness checks');

      // 9.1.1 Stop then immediate resend must not let the cancelled run clobber the new stream
      const blocksBeforeResend = JSON.stringify(await readBlocksStorage(cdp, 'doc_main'));
      await sendAiPrompt(cdp, '停止后立即重发示例');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-stop-btn"]'))`, 'stop button visible before resend race');
      await clickTestId(cdp, 'ai-stop-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-stopped-status"]'))`, 'stopped status visible before resend');
      await sendAiPrompt(cdp, '停止后立即重发示例');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-stop-btn"]'))`, 'second stream stop button visible');
      await sleep(650);
      const midResendRace = await cdp.evalJson(`(() => {
        const list = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]'));
        const last = list[list.length - 1];
        return {
          hasStopBtn: Boolean(document.querySelector('[data-testid="ai-stop-btn"]')),
          lastStatus: last ? last.getAttribute('data-status') || '' : '',
          lastText: last ? last.innerText || '' : '',
        };
      })()`);
      assert.equal(midResendRace.hasStopBtn, true, 'New stream must stay active after old cancelled run settles');
      assert.equal(midResendRace.lastStatus, 'streaming', 'New assistant message must remain streaming');
      await waitFor(
        cdp,
        `(() => {
          const list = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]'));
          const last = list[list.length - 1];
          return Boolean(last && last.getAttribute('data-status') === 'done' && (last.innerText || '').includes('立即重发已完成'));
        })()`,
        'resend completed cleanly'
      );
      const resendDone = await cdp.evalJson(`Boolean(document.querySelector('[data-testid="ai-stop-btn"]'))`);
      assert.equal(resendDone, false, 'Stop button must hide after resend completes');
      const blocksAfterResend = JSON.stringify(await readBlocksStorage(cdp, 'doc_main'));
      assert.equal(blocksAfterResend, blocksBeforeResend, 'Stop+resend race must not mutate document blocks');

      // 9.2 Rich markdown (table/code/math), XSS sanitization, citations & navigation
      await sendAiPrompt(cdp, '渲染富文本与引用示例');
      await waitFor(
        cdp,
        `(() => {
          const list = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]'));
          const last = list[list.length - 1];
          return Boolean(last && last.getAttribute('data-status') === 'done' && (last.innerText || '').includes('富文本渲染验证') && last.querySelector('[data-testid="ai-citation-link"]'));
        })()`,
        'rich markdown message done'
      );
      const richState = await cdp.evalJson(`(() => {
        const list = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]'));
        const last = list[list.length - 1];
        const md = last ? last.querySelector('[data-testid="ai-markdown"]') : null;
        const citationLink = md ? md.querySelector('[data-testid="ai-citation-link"]') : null;
        const citationLinkCount = md ? md.querySelectorAll('[data-testid="ai-citation-link"]').length : -1;
        const citationItems = Array.from(document.querySelectorAll('[data-testid="ai-citation-item"]')).map((el) => ({
          valid: el.getAttribute('data-valid'),
          page: el.getAttribute('data-citation-page'),
          block: el.getAttribute('data-citation-block'),
        }));
        const badAttrs = md ? Array.from(md.querySelectorAll('*')).some((el) =>
          Array.from(el.attributes).some((a) => a.name.toLowerCase().startsWith('on'))
        ) : true;
        const jsHrefs = md ? Array.from(md.querySelectorAll('a')).filter((a) => {
          const h = (a.getAttribute('href') || '').trim().toLowerCase();
          return h.startsWith('javascript:') || h.startsWith('data:') || h.startsWith('vbscript:');
        }).length : -1;
        return {
          hasMarkdown: Boolean(md),
          hasTable: Boolean(md && md.querySelector('table')),
          hasCode: Boolean(md && md.querySelector('pre code')),
          hasKatex: Boolean(md && md.querySelector('.katex')),
          hasCitationLink: Boolean(citationLink),
          citationLinkCount,
          citationPage: citationLink ? citationLink.getAttribute('data-swdoc-page') : '',
          citationBlock: citationLink ? citationLink.getAttribute('data-swdoc-block') : '',
          hasInvalidCitation: Boolean(md && md.querySelector('[data-testid="ai-citation-invalid"]')),
          scriptCount: md ? md.querySelectorAll('script').length : -1,
          badAttrs,
          jsHrefs,
          xss: window.__aiXss ?? null,
          citationItems,
        };
      })()`);
      assert.equal(richState.hasMarkdown, true, 'Assistant response must render markdown container');
      assert.equal(richState.hasTable, true, 'Markdown table must render');
      assert.equal(richState.hasCode, true, 'Fenced code block must render');
      assert.equal(richState.hasKatex, true, 'KaTeX math must render');
      assert.equal(richState.hasCitationLink, true, 'swdoc citation link must render');
      assert.ok(richState.citationLinkCount >= 2, `Uppercase SWDOC citation link must render too (got ${richState.citationLinkCount})`);
      assert.equal(richState.citationPage, 'doc_main', 'Citation link must target cited page');
      assert.equal(richState.citationBlock, 'b_sel', 'Citation link must target cited block');
      assert.equal(richState.hasInvalidCitation, true, 'Invalid citation must be marked');
      const invalidCitationClick = await cdp.evalJson(`(() => {
        const md = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]')).pop()?.querySelector('[data-testid="ai-markdown"]');
        const link = md?.querySelector('[data-testid="ai-citation-invalid"]');
        if (!link) return { found: false, defaultPrevented: false };
        const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
        link.dispatchEvent(ev);
        return { found: true, defaultPrevented: ev.defaultPrevented };
      })()`);
      assert.equal(invalidCitationClick.found, true, 'Invalid citation anchor must be present');
      assert.equal(invalidCitationClick.defaultPrevented, true, 'Clicking invalid citation anchor must prevent default');
      assert.equal(richState.scriptCount, 0, 'Script tags must be stripped');
      assert.equal(richState.badAttrs, false, 'Inline event handler attributes must be stripped');
      assert.equal(richState.jsHrefs, 0, 'Unsafe href schemes must be neutralized');
      assert.equal(richState.xss, null, 'XSS payload must never execute');
      assert.equal(
        richState.citationItems.some((c) => c.valid === 'true' && c.page === 'doc_main' && c.block === 'b_sel'),
        true,
        'Valid citation item must be listed'
      );
      assert.equal(
        richState.citationItems.some((c) => c.valid === 'false'),
        true,
        'Invalid citation item must be listed as invalid'
      );
      const customInSystem = await cdp.evalJson(
        `window.__SELFWORK_AI_TEST_HOOK__.getDebug().lastSystem.includes('回复保持简洁。')`
      );
      assert.equal(customInSystem, true, 'Custom instructions must be sent in system prompt');

      const citationClicked = await cdp.evalJson(`(() => {
        const md = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]')).pop()?.querySelector('[data-testid="ai-markdown"]');
        const link = md?.querySelector('[data-testid="ai-citation-link"]');
        if (!link) return false;
        link.click();
        return true;
      })()`);
      assert.equal(citationClicked, true, 'Citation link must be clickable');
      await waitFor(
        cdp,
        `Boolean(document.getElementById('block-b_sel')?.classList.contains('ring-2'))`,
        'citation navigation highlights target block'
      );

      // 9.3 Per-message copy & regenerate
      await cdp.evalJson(`(window.__copiedText = null, true)`);
      await clickTestId(cdp, 'ai-msg-copy', { last: true });
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-msg-copy-status"]'))`,
        'copy status shown'
      );
      const copiedText = await cdp.evalJson(`window.__copiedText || ''`);
      assert.equal(copiedText.includes('富文本渲染验证'), true, 'Copy must write assistant content to clipboard');

      await clickTestId(cdp, 'ai-msg-retry', { last: true });
      await waitFor(
        cdp,
        `(() => {
          const list = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]'));
          if (list.length < 2) return false;
          const last = list[list.length - 1];
          return last.getAttribute('data-status') === 'done' && (last.innerText || '').includes('重新生成后的回复');
        })()`,
        'per-message regenerate completed'
      );

      // 9.4 Output length truncation notice
      await sendAiPrompt(cdp, '触发长度截断示例');
      await waitFor(
        cdp,
        `(() => {
          const list = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]'));
          const last = list[list.length - 1];
          return Boolean(last && last.getAttribute('data-status') === 'done' && (last.innerText || '').includes('截断输出内容') && last.querySelector('[data-testid="ai-output-truncated"]'));
        })()`,
        'truncated output notice'
      );

      // 9.5 Error action cards & retryable recovery
      await sendAiPrompt(cdp, '触发认证失败示例');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-error-box"][data-error-code="auth_failed"]'))`,
        'auth failure error card'
      );
      const authCard = await cdp.evalJson(`(() => {
        const box = document.querySelector('[data-testid="ai-error-box"][data-error-code="auth_failed"]');
        return {
          action: box?.getAttribute('data-error-action') || '',
          hasSettingsBtn: Boolean(box?.querySelector('[data-testid="ai-error-open-settings"]')),
          hint: box?.querySelector('[data-testid="ai-error-hint"]')?.textContent || '',
        };
      })()`);
      assert.equal(authCard.action, 'open-settings', 'auth_failed card must direct to settings');
      assert.equal(authCard.hasSettingsBtn, true, 'auth_failed card must show open settings button');
      assert.equal(authCard.hint.length > 0, true, 'auth_failed card must show actionable hint');
      await clickTestId(cdp, 'ai-error-open-settings');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-settings-section"]'))`, 'error card opens AI settings');
      await clickTestId(cdp, 'settings-modal-close-btn');
      await waitFor(cdp, `!document.querySelector('[data-testid="global-settings-modal"]')`, 'settings closed after error card action');

      await sendAiPrompt(cdp, '触发上下文溢出示例');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-error-box"][data-error-code="context_overflow"]'))`,
        'context overflow error card',
        9000
      );
      const overflowCard = await cdp.evalJson(`(() => {
        const box = document.querySelector('[data-testid="ai-error-box"][data-error-code="context_overflow"]');
        return {
          action: box?.getAttribute('data-error-action') || '',
          hasCompactBtn: Boolean(box?.querySelector('[data-testid="ai-error-compact-btn"]')),
        };
      })()`);
      assert.equal(overflowCard.action, 'compact', 'context_overflow card must direct to compact');
      assert.equal(overflowCard.hasCompactBtn, true, 'context_overflow card must show compact button');
      await clickTestId(cdp, 'ai-error-compact-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-context-compacted-notice"]'))`, 'compact notice shown from error card');

      await sendAiPrompt(cdp, '触发模型重试恢复示例');
      await waitFor(
        cdp,
        `(() => {
          const list = Array.from(document.querySelectorAll('[data-testid="ai-msg-assistant"]'));
          const last = list[list.length - 1];
          return Boolean(last && last.getAttribute('data-status') === 'done' && (last.innerText || '').includes('模型重试后已恢复'));
        })()`,
        'retryable model error recovered after backoff',
        9000
      );

      // 9.6 Context telemetry & manual /compact (no model call)
      const meterBefore = await cdp.evalJson(`(() => {
        const el = document.querySelector('[data-testid="ai-context-meter"]');
        return el ? {
          ratio: el.getAttribute('data-usage-ratio'),
          saturated: el.getAttribute('data-saturated'),
          compacted: el.getAttribute('data-compacted'),
        } : null;
      })()`);
      assert.equal(Boolean(meterBefore && meterBefore.ratio !== null), true, 'Context telemetry meter must render');
      assert.equal(Number(meterBefore.ratio) > 0, true, 'Context usage ratio must be positive');
      const callsBeforeCompact = await cdp.evalJson(
        `window.__SELFWORK_AI_TEST_HOOK__.getDebug().streamCalls`
      );
      await sendAiPrompt(cdp, '/compact');
      await waitFor(
        cdp,
        `document.querySelector('[data-testid="ai-input"]')?.value === '' && (document.querySelector('[data-testid="ai-context-compacted-notice"]')?.textContent || '').includes('未调用模型') && !document.querySelector('[data-testid="ai-stop-btn"]')`,
        'manual /compact handled'
      );
      const compactState = await cdp.evalJson(`(() => {
        const meter = document.querySelector('[data-testid="ai-context-meter"]');
        return {
          notice: document.querySelector('[data-testid="ai-context-compacted-notice"]')?.textContent || '',
          compacted: meter?.getAttribute('data-compacted') || '',
          inputValue: document.querySelector('[data-testid="ai-input"]')?.value ?? null,
          calls: window.__SELFWORK_AI_TEST_HOOK__.getDebug().streamCalls,
        };
      })()`);
      assert.equal(compactState.calls, callsBeforeCompact, '/compact must not call the model');
      assert.equal(compactState.inputValue, '', '/compact must clear the input');
      assert.equal(compactState.notice.includes('未调用模型'), true, '/compact must show compaction notice');
      assert.equal(compactState.compacted, 'true', 'Telemetry must mark context compacted');

      // 9.7 Inline selection review: streaming preview, discard, try-again, accept, undo
      await selectBlockSubstring(cdp, 'b_sel', '需要润色');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="floating-ai-btn"]'))`, 'floating AI button for inline review');
      await clickTestId(cdp, 'floating-ai-btn');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="ai-selection-chip"]')?.textContent || '').includes('需要润色')`,
        'selection chip for inline review'
      );
      await clickTestId(cdp, 'ai-inline-review-btn');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-inline-review"][data-status="streaming"]'))`,
        'inline review streaming'
      );
      await waitFor(
        cdp,
        `(() => {
          const card = document.querySelector('[data-testid="ai-inline-review"]');
          return Boolean(card && card.getAttribute('data-status') === 'ready' && (card.querySelector('[data-testid="ai-inline-preview"]')?.textContent || '').includes('行内改写建议文本'));
        })()`,
        'inline review preview ready',
        9000
      );
      await clickTestId(cdp, 'ai-inline-discard');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-inline-review"][data-status="discarded"]') && document.querySelector('[data-testid="ai-inline-discarded"]'))`,
        'inline review discarded'
      );
      const blocksAfterInlineDiscard = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksAfterInlineDiscard.find((b) => b.id === 'b_sel')?.content,
        '旧文案 需要润色',
        'Discarding inline review must leave document untouched'
      );

      await clickTestId(cdp, 'ai-inline-retry');
      await waitFor(
        cdp,
        `(() => {
          const card = document.querySelector('[data-testid="ai-inline-review"]');
          return Boolean(card && card.getAttribute('data-status') === 'ready' && (card.querySelector('[data-testid="ai-inline-preview"]')?.textContent || '').includes('行内改写建议 v2'));
        })()`,
        'inline review retry ready with new suggestion',
        9000
      );
      await clickTestId(cdp, 'ai-inline-accept');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-inline-review"][data-status="applied"]') && document.querySelector('[data-testid="ai-inline-applied"]'))`,
        'inline review applied'
      );
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('行内改写建议 v2')`,
        'inline review accepted into canvas'
      );
      const blocksAfterInlineAccept = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksAfterInlineAccept.find((b) => b.id === 'b_sel')?.content.includes('行内改写建议 v2'),
        true,
        'Accepting inline review must update the selected block'
      );
      await clickTestId(cdp, 'ai-inline-undo');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-inline-review"][data-status="undone"]') && document.querySelector('[data-testid="ai-inline-undone"]'))`,
        'inline review undone'
      );
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('旧文案 需要润色')`,
        'inline review undo restored canvas'
      );
      const blocksAfterInlineUndo = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksAfterInlineUndo.find((b) => b.id === 'b_sel')?.content,
        '旧文案 需要润色',
        'Undo inline review must restore the selected block'
      );
      await clickTestId(cdp, 'ai-inline-close');
      await waitFor(cdp, `!document.querySelector('[data-testid="ai-inline-review"]')`, 'inline review closed');

      // 9.8 No-model preflight: notice, disabled send, Enter yields model_required without network
      const callsBeforeNoModel = await cdp.evalJson(
        `window.__SELFWORK_AI_TEST_HOOK__.getDebug().streamCalls`
      );
      await clickTestId(cdp, 'ai-settings-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-settings-section"]'))`, 'settings open for no-model test');
      await setInputValue(cdp, '[data-testid="ai-settings-model"]', '');
      await clickTestId(cdp, 'ai-settings-save');
      await waitFor(cdp, `window.__SELFWORK_AI_TEST_HOOK__.getConfig().model === ''`, 'empty model persisted');
      await clickTestId(cdp, 'settings-modal-close-btn');
      await waitFor(cdp, `!document.querySelector('[data-testid="global-settings-modal"]')`, 'settings closed for no-model test');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-no-model-notice"]'))`, 'no-model notice shown');
      await setInputValue(cdp, '[data-testid="ai-input"]', '没有模型时发送');
      const sendDisabledNoModel = await cdp.evalJson(
        `Boolean(document.querySelector('[data-testid="ai-send-btn"]')?.disabled)`
      );
      assert.equal(sendDisabledNoModel, true, 'Send must stay disabled without model');
      await cdp.evalJson(`(() => {
        const el = document.querySelector('[data-testid="ai-input"]');
        if (!el) return false;
        el.focus();
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        return true;
      })()`);
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-error-box"][data-error-code="model_required"]'))`,
        'model_required preflight error card'
      );
      const preflightState = await cdp.evalJson(`(() => {
        const box = document.querySelector('[data-testid="ai-error-box"][data-error-code="model_required"]');
        return {
          action: box?.getAttribute('data-error-action') || '',
          input: document.querySelector('[data-testid="ai-input"]')?.value ?? null,
          calls: window.__SELFWORK_AI_TEST_HOOK__.getDebug().streamCalls,
        };
      })()`);
      assert.equal(preflightState.action, 'open-settings', 'model_required must direct to settings');
      assert.equal(preflightState.input, '没有模型时发送', 'Preflight error must preserve user input');
      assert.equal(preflightState.calls, callsBeforeNoModel, 'Preflight error must not call the model');

      await clickTestId(cdp, 'ai-settings-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-settings-section"]'))`, 'settings open to restore model');
      await setInputValue(cdp, '[data-testid="ai-settings-model"]', 'mock-model');
      await clickTestId(cdp, 'ai-settings-save');
      await waitFor(cdp, `window.__SELFWORK_AI_TEST_HOOK__.getConfig().model === 'mock-model'`, 'model restored');
      await clickTestId(cdp, 'settings-modal-close-btn');
      await waitFor(cdp, `!document.querySelector('[data-testid="global-settings-modal"]')`, 'settings closed after restore');
      await waitFor(cdp, `!document.querySelector('[data-testid="ai-no-model-notice"]')`, 'no-model notice cleared');
      await setInputValue(cdp, '[data-testid="ai-input"]', '');

      // 9.9 Pending proposal survives reload and can still be applied
      await clickTestId(cdp, 'ai-new-session');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="ai-empty-hint"]'))`, 'new session before persistence test');
      await sendAiPrompt(cdp, '待持久化提案示例');
      await waitFor(
        cdp,
        `document.querySelectorAll('[data-testid="ai-proposal-card"][data-proposal-status="pending"]').length === 1`,
        'pending proposal created before reload'
      );
      const persistedProposalId = await cdp.evalJson(
        `document.querySelector('[data-testid="ai-proposal-card"][data-proposal-status="pending"]')?.getAttribute('data-proposal-id') || ''`
      );
      assert.equal(persistedProposalId.length > 0, true, 'Proposal id must exist');
      const blocksBeforeReloadApply = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksBeforeReloadApply.find((b) => b.id === 'b_sel')?.content.includes('持久化提案已应用'),
        false,
        'Pending proposal must not mutate document before apply'
      );

      await cdp.send('Page.reload', { ignoreCache: false });
      await waitFor(cdp, `document.querySelectorAll('aside nav button').length >= 4`, 'app remount before proposal restore');
      await clickByText(cdp, 'aside nav button', '文档表格', 'Docs nav after reload for proposal restore');
      await clickByText(cdp, '[role="button"]', '主文档 发布复盘', 'select doc_main after reload');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('旧文案 需要润色')`,
        'doc_main ready after reload'
      );
      await clickTestId(cdp, 'docs-ai-toggle-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="docs-ai-panel"]'))`, 'AI panel reopened after reload');
      await clickTestId(cdp, 'ai-history-btn');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-session-menu"]')) && document.querySelectorAll('[data-testid="ai-session-item"]').length >= 1`,
        'session list after reload'
      );
      await clickTestId(cdp, 'ai-session-item');
      const proposalSelector = `[data-testid="ai-proposal-card"][data-proposal-id="${persistedProposalId}"][data-proposal-status="pending"]`;
      await waitFor(
        cdp,
        `Boolean(document.querySelector(${JSON.stringify(proposalSelector)}))`,
        'pending proposal restored after reload'
      );
      await clickTestId(cdp, 'ai-proposal-apply', { withinSelector: proposalSelector });
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('持久化提案已应用')`,
        'restored proposal applied after reload'
      );
      const blocksAfterReloadApply = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksAfterReloadApply.find((b) => b.id === 'b_sel')?.content,
        '持久化提案已应用 需要润色',
        'Restored proposal apply must persist block update'
      );

      // 9b. Phase 0 Wide Diff Drawer selective apply (re-hydrate test hook key after step 9 reload)
      await cdp.evalJson(`window.__SELFWORK_AI_TEST_HOOK__.saveConfig({ apiKey: 'sk-test-1234', model: 'glm-4.7' })`);
      await clickTestId(cdp, 'docs-ai-toggle-btn');
      await waitFor(cdp, `!document.querySelector('[data-testid="docs-ai-panel"]')`, 'close AI panel to refresh config');
      await clickTestId(cdp, 'docs-ai-toggle-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="docs-ai-panel"]'))`, 'reopen AI panel with config');
      await sendAiPrompt(cdp, '生成两块差异测试');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-proposal-card"][data-proposal-status="pending"] [data-testid="ai-proposal-wide-diff-btn"]'))`,
        'wide diff button rendered for pending proposal'
      );
      await clickTestId(cdp, 'ai-proposal-wide-diff-btn', {
        withinSelector: '[data-testid="ai-proposal-card"][data-proposal-status="pending"]',
      });
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="ai-wide-diff-drawer"]'))`,
        'wide diff drawer opened'
      );
      await clickTestId(cdp, 'ai-wide-diff-check-b_dup1');
      await clickTestId(cdp, 'ai-wide-diff-apply-selected');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('宽屏选择一已应用')`,
        'selective wide diff applied b_sel'
      );
      const blocksAfterWideDiff = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksAfterWideDiff.find((b) => b.id === 'b_sel')?.content,
        '宽屏选择一已应用 需要润色',
        'Checked block b_sel must be updated'
      );
      assert.equal(
        blocksAfterWideDiff.find((b) => b.id === 'b_dup1')?.content,
        '第一处 重复提示',
        'Unchecked block b_dup1 must remain untouched'
      );

      // 9c. Phase 0 ProseMirror Inline /ai Decoration.widget (Discard zero Undo pollution + Accept)
      await clickTestId(cdp, 'docs-ai-toggle-btn');
      await waitFor(cdp, `!document.querySelector('[data-testid="docs-ai-panel"]')`, 'AI panel closed for inline /ai');
      await cdp.evalJson(`(() => {
        const pm = document.querySelector('[data-testid="milkdown-editor-content"]');
        if (!pm) return false;
        pm.focus();
        const target = document.getElementById('block-b_empty') || pm.lastElementChild;
        if (!target) return false;
        const range = document.createRange();
        range.selectNodeContents(target);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return true;
      })()`);
      await cdp.send('Input.insertText', { text: '/ai 生成一行测试总结' });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="milkdown-inline-ai-preview"]')) && Boolean(document.querySelector('[data-testid="milkdown-inline-ai-accept"]'))`,
        'inline /ai Decoration.widget preview rendered'
      );
      await clickTestId(cdp, 'milkdown-inline-ai-discard');
      await waitFor(
        cdp,
        `!document.querySelector('[data-testid="milkdown-inline-ai-preview"]')`,
        'inline /ai preview discarded'
      );
      const blocksAfterSlashInlineDiscard = await readBlocksStorage(cdp, 'doc_main');
      assert.equal(
        blocksAfterSlashInlineDiscard.some((b) => (b.content || '').includes('行内 AI 生成测试总结')),
        false,
        'Discarded inline /ai preview must leave zero doc/Undo pollution'
      );

      await cdp.evalJson(`(() => {
        const pm = document.querySelector('[data-testid="milkdown-editor-content"]');
        if (!pm) return false;
        pm.focus();
        const target = document.getElementById('block-b_empty') || pm.lastElementChild;
        if (!target) return false;
        const range = document.createRange();
        range.selectNodeContents(target);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return true;
      })()`);
      await cdp.send('Input.insertText', { text: '/ai 生成一行测试总结' });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="milkdown-inline-ai-accept"]'))`,
        'inline /ai accept ready'
      );
      await clickTestId(cdp, 'milkdown-inline-ai-accept');
      await waitFor(
        cdp,
        `(document.querySelector('[data-testid="doc-block-editor-canvas"]')?.innerText || '').includes('行内 AI 生成测试总结')`,
        'inline /ai accepted into document'
      );

      // 9d. Phase 0 TableDatabaseView column AI Autofill
      await clickByText(cdp, '[role="button"]', 'AI填充测试表', 'select db page');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="db-col-menu-c_status"]'))`,
        'db column menu ready'
      );
      await clickTestId(cdp, 'db-col-menu-c_status');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="db-col-ai-autofill-c_status"]'))`,
        'db AI autofill menu item visible'
      );
      await clickTestId(cdp, 'db-col-ai-autofill-c_status');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="db-ai-autofill-modal"]'))`,
        'db AI autofill modal opened'
      );
      await setInputValue(cdp, '[data-testid="db-ai-autofill-prompt"]', '批量归纳状态标签');
      await clickTestId(cdp, 'db-ai-autofill-generate');
      await waitFor(
        cdp,
        `Boolean(document.querySelector('[data-testid="db-ai-autofill-preview"]')) && !document.querySelector('[data-testid="db-ai-autofill-apply"]')?.disabled`,
        'db AI autofill preview generated'
      );
      await clickTestId(cdp, 'db-ai-autofill-apply');
      await waitFor(
        cdp,
        `!document.querySelector('[data-testid="db-ai-autofill-modal"]') && (document.body.innerText || '').includes('已完成')`,
        'db AI autofill written back to table'
      );

      // Return to doc_main and reopen AI panel for step 10
      await clickByText(cdp, '[role="button"]', '主文档 发布复盘', 'return to doc_main');
      await clickTestId(cdp, 'docs-ai-toggle-btn');
      await waitFor(cdp, `Boolean(document.querySelector('[data-testid="docs-ai-panel"]'))`, 'AI panel reopened for step 10');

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
