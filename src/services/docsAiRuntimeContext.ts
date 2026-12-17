/**
 * L3 Service helper: Docs AI runtime context, error shaping and small-document auto context.
 * No L2 algorithm policy lives here; values come from L1 `docsAiPolicies`.
 */
import type { DocBlock, DocPage } from '../types/docs.ts';
import type { DocsAiEngineToolResult, DocsAiHost, DocsAiRisk } from '../types/docsAi.ts';
import { AI_ERROR_LABELS, type RuntimeDocumentDigest } from '../components/docs/ai/docsAiCatalog.ts';
import {
  DOCS_AI_RUNTIME_DIGEST_POLICY,
  DOCS_AI_SMALL_DOC_AUTO_CONTEXT,
  resolveDocsAiErrorAction,
} from '../components/docs/ai/docsAiPolicies.ts';
import { blockToPlainText, htmlToPlainText } from '../utils/docInlineHtmlEngine.ts';
import { loadDocBlocks } from './docsDb.ts';
import { appendAiAudit } from './docsAiStore.ts';

export interface ToolOutcome extends DocsAiEngineToolResult {
  errorCode?: string;
  summary?: string;
  argsRepaired?: string[];
}

let idCounter = 0;

export function genId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

export function cloneBlocks(blocks: readonly DocBlock[]): DocBlock[] {
  return JSON.parse(JSON.stringify(blocks || [])) as DocBlock[];
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

export function asObject(args: unknown): Record<string, unknown> | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  return args as Record<string, unknown>;
}

export function strArg(obj: Record<string, unknown>, key: string): string | undefined {
  const v = obj[key];
  return typeof v === 'string' ? v : undefined;
}

export function numArg(obj: Record<string, unknown>, key: string): number | undefined {
  const v = obj[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export function toolError(code: string, message?: string): ToolOutcome {
  const label = AI_ERROR_LABELS[code] || code;
  const detail = message || label;
  const action = resolveDocsAiErrorAction(code);
  const baseHint =
    code === 'OPERATION_INVALID'
      ? '按 message 修正 operations 后重试一次；仍失败就停止调用工具，直接向用户说明失败原因。新建正文优先用单个 insert_blocks + markdown，不要用 replace_text/insert_text 改空白块。'
      : '根据 message 修正参数后最多重试一次；仍失败就停止调用工具，直接向用户说明失败原因，不要重复同样的调用。';
  return {
    content: JSON.stringify({
      ok: false,
      errorCode: code,
      label,
      message: detail,
      action: action.action,
      actionLabel: action.label,
      hint: `${baseHint} ${action.description}`,
    }),
    errorCode: code,
    summary: label,
  };
}

export function toolOk(
  payload: Record<string, unknown>,
  extra?: Partial<ToolOutcome>
): ToolOutcome {
  return { content: JSON.stringify({ ok: true, ...payload }), ...(extra || {}) };
}

export function sortBlocks(blocks: readonly DocBlock[]): DocBlock[] {
  return blocks
    .map((b, idx) => ({ b, idx }))
    .sort((x, y) => {
      const d = (x.b.sortOrder ?? 0) - (y.b.sortOrder ?? 0);
      return d !== 0 ? d : x.idx - y.idx;
    })
    .map((x) => x.b);
}

export function blockPlainText(block: DocBlock): string {
  if (block.blockType === 'table') {
    const rows = Array.isArray(block.properties?.rows) ? (block.properties?.rows as unknown[][]) : [];
    return rows
      .map((row) => (Array.isArray(row) ? row.map((c) => htmlToPlainText(String(c ?? ''))).join(' | ') : ''))
      .join('\n');
  }
  if (block.blockType === 'code' || block.blockType === 'math') return block.content || '';
  if (block.blockType === 'divider') return '';
  return htmlToPlainText(block.content || '');
}

export function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

export function buildRuntimeDocumentDigest(
  blocks: readonly DocBlock[] | null | undefined
): RuntimeDocumentDigest | null {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  const first = blocks[0];
  const firstPlain = blockToPlainText(first).trim();
  const isEmpty =
    blocks.length === 1 &&
    firstPlain === '' &&
    !first.properties?.url &&
    !first.properties?.latex &&
    !Array.isArray(first.properties?.rows) &&
    !Array.isArray(first.properties?.columns);
  if (isEmpty) {
    return {
      blockCount: 1,
      isEmpty: true,
      firstBlockId: first.id,
      outline: [],
      preview: [],
    };
  }
  const outline: string[] = [];
  const preview: string[] = [];
  let previewChars = 0;
  const headingTypes = new Set<string>(DOCS_AI_RUNTIME_DIGEST_POLICY.headingTypes);
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const text = blockToPlainText(b).replace(/\s+/g, ' ').trim();
    if (
      headingTypes.has(b.blockType) &&
      text &&
      outline.length < DOCS_AI_RUNTIME_DIGEST_POLICY.maxOutlineEntries
    ) {
      outline.push(
        `${b.blockType}:${text.slice(0, DOCS_AI_RUNTIME_DIGEST_POLICY.outlineSnippetChars)}[${b.id}]`
      );
    }
    if (
      preview.length < DOCS_AI_RUNTIME_DIGEST_POLICY.maxPreviewLines &&
      previewChars < DOCS_AI_RUNTIME_DIGEST_POLICY.previewTotalChars &&
      text
    ) {
      const line = `- [${b.id}] (${b.blockType}) ${text.slice(0, DOCS_AI_RUNTIME_DIGEST_POLICY.previewSnippetChars)}`;
      preview.push(line);
      previewChars += line.length;
    }
  }
  return {
    blockCount: blocks.length,
    isEmpty: false,
    ...(first ? { firstBlockId: first.id } : {}),
    outline,
    preview,
  };
}

export function buildSmallDocAutoContext(
  blocks: readonly DocBlock[]
): { text: string; blockCount: number } | null {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  if (blocks.length > DOCS_AI_SMALL_DOC_AUTO_CONTEXT.maxBlocks) return null;
  const lines: string[] = [];
  let totalChars = 0;
  for (const b of sortBlocks(blocks)) {
    const text = blockPlainText(b).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const line = `${b.blockType}: ${text}`;
    if (totalChars + line.length > DOCS_AI_SMALL_DOC_AUTO_CONTEXT.maxChars) return null;
    lines.push(line);
    totalChars += line.length + 1;
  }
  if (lines.length === 0) return null;
  return { text: lines.join('\n'), blockCount: blocks.length };
}

export async function resolvePageBlocks(host: DocsAiHost, pageId: string): Promise<DocBlock[]> {
  const activeId = host.getActivePageId();
  if (activeId === pageId) {
    const active = host.getActiveBlocks();
    if (active) return active;
  }
  return loadDocBlocks(pageId);
}

export function findLivePage(host: DocsAiHost, pageId: string): DocPage | null {
  const page = host.getPages().find((p) => p.id === pageId && !p.isDeleted);
  return page || null;
}

export function audit(entry: {
  action: string;
  actor: 'human' | 'agent-proxy' | 'auto-policy';
  pageId?: string;
  proposalId?: string;
  summary: string;
  risk?: DocsAiRisk;
  ok: boolean;
}): void {
  try {
    appendAiAudit(entry);
  } catch (err) {
    console.warn('[docsAiTools] failed to append audit:', err);
  }
}
