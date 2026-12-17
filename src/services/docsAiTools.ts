/**
 * L3 Services: Docs AI tool execution + proposal registry + confirm/apply/reject/undo/create flows.
 * Scope checks, snapshots, audit and docsDb persistence live here (L2 engines stay pure).
 */
import type { DocBlock, DocPage } from '../types/docs.ts';
import type {
  AiToolCall,
  DocsAiChoice,
  DocsAiContentCandidate,
  DocsAiDocumentCandidate,
  DocsAiEngineToolResult,
  DocsAiHost,
  DocsAiProposal,
  DocsAiRisk,
} from '../types/docsAi.ts';
import {
  AI_ERROR_LABELS,
  AI_REASON_LABELS,
  DOCS_AI_POLICY,
  type RuntimeDocumentDigest,
} from '../components/docs/ai/docsAiCatalog.ts';
import {
  applyDocEditOperations,
  computeBlocksSignature,
  diffBlockSnapshots,
  shouldAutoApplyProposal,
} from '../utils/docEditEngine.ts';
import { findContentMatches, type ContentLocator } from '../utils/docContentLocator.ts';
import { rankDocumentCandidates, type DocCandidate, type SearchableDoc } from '../utils/docSearchEngine.ts';
import { parseMarkdownToDocBlocks } from '../utils/docMarkdownBlockEngine.ts';
import { blockToPlainText, htmlToPlainText } from '../utils/docInlineHtmlEngine.ts';
import { loadDocBlocks, saveDocBlocks, saveDocPage } from './docsDb.ts';
import { saveDocSnapshot } from './docHistory.ts';
import { addComment, removeComment } from './docComments.ts';
import { DOC_TEMPLATES } from './docTemplates.ts';
import { appendAiAudit } from './docsAiStore.ts';

export interface ToolOutcome extends DocsAiEngineToolResult {
  errorCode?: string;
  summary?: string;
}

export interface DocsAiToolExecutorOptions {
  autoApplyLowRisk?: boolean;
}

export type DocsAiToolExecutor = (
  call: AiToolCall,
  args: unknown,
  ctx: { step: number; toolCallId: string }
) => Promise<ToolOutcome>;

export interface ProposalActionResult {
  ok: boolean;
  status?: DocsAiProposal['status'];
  code?: string;
  message?: string;
  proposal?: DocsAiProposal;
  pageId?: string;
  createdCommentIds?: string[];
}

const proposalRegistry = new Map<string, DocsAiProposal>();
const applyingProposalIds = new Set<string>();
let idCounter = 0;

function genId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

function cloneBlocks(blocks: readonly DocBlock[]): DocBlock[] {
  return JSON.parse(JSON.stringify(blocks || [])) as DocBlock[];
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function asObject(args: unknown): Record<string, unknown> | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return null;
  return args as Record<string, unknown>;
}

function strArg(obj: Record<string, unknown>, key: string): string | undefined {
  const v = obj[key];
  return typeof v === 'string' ? v : undefined;
}

function numArg(obj: Record<string, unknown>, key: string): number | undefined {
  const v = obj[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function toolError(code: string, message?: string): ToolOutcome {
  const label = AI_ERROR_LABELS[code] || code;
  const detail = message || label;
  return {
    content: JSON.stringify({
      ok: false,
      errorCode: code,
      label,
      message: detail,
      hint:
        code === 'OPERATION_INVALID'
          ? '按 message 修正 operations 后重试一次；仍失败就停止调用工具，直接向用户说明失败原因。新建正文优先用单个 insert_blocks + markdown，不要用 replace_text/insert_text 改空白块。'
          : '根据 message 修正参数后最多重试一次；仍失败就停止调用工具，直接向用户说明失败原因，不要重复同样的调用。',
    }),
    errorCode: code,
    summary: label,
  };
}

function toolOk(payload: Record<string, unknown>, extra?: Partial<ToolOutcome>): ToolOutcome {
  return { content: JSON.stringify({ ok: true, ...payload }), ...extra };
}

export function buildRuntimeDocumentDigest(blocks: readonly DocBlock[] | null | undefined): RuntimeDocumentDigest | null {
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
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const text = blockToPlainText(b).replace(/\s+/g, ' ').trim();
    if ((b.blockType === 'h1' || b.blockType === 'h2' || b.blockType === 'h3') && text && outline.length < 12) {
      outline.push(`${b.blockType}:${text.slice(0, 40)}[${b.id}]`);
    }
    if (preview.length < 8 && previewChars < 600 && text) {
      const line = `- [${b.id}] (${b.blockType}) ${text.slice(0, 90)}`;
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

export function getProposal(id: string): DocsAiProposal | null {
  return proposalRegistry.get(id) ?? null;
}

export function registerProposal(proposal: DocsAiProposal): DocsAiProposal {
  proposalRegistry.set(proposal.id, proposal);
  if (proposalRegistry.size > 120) {
    const oldestKey = proposalRegistry.keys().next().value;
    if (typeof oldestKey === 'string' && oldestKey !== proposal.id) {
      proposalRegistry.delete(oldestKey);
    }
  }
  return proposal;
}

function sortBlocks(blocks: readonly DocBlock[]): DocBlock[] {
  return blocks
    .map((b, idx) => ({ b, idx }))
    .sort((x, y) => {
      const d = (x.b.sortOrder ?? 0) - (y.b.sortOrder ?? 0);
      return d !== 0 ? d : x.idx - y.idx;
    })
    .map((x) => x.b);
}

function blockPlainText(block: DocBlock): string {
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

function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

async function resolvePageBlocks(host: DocsAiHost, pageId: string): Promise<DocBlock[]> {
  const activeId = host.getActivePageId();
  if (activeId === pageId) {
    const active = host.getActiveBlocks();
    if (active) return active;
  }
  return loadDocBlocks(pageId);
}

function findLivePage(host: DocsAiHost, pageId: string): DocPage | null {
  const page = host.getPages().find((p) => p.id === pageId && !p.isDeleted);
  return page || null;
}

function audit(entry: {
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

// ==================== Tool implementations ====================

async function runSearchDocuments(
  host: DocsAiHost,
  args: Record<string, unknown>
): Promise<ToolOutcome> {
  const pages = host.getPages().filter((p) => p && !p.isDeleted);
  const partitions = host.getPartitions();
  const partitionMap = new Map(partitions.map((p) => [p.id, p.name]));
  const query = strArg(args, 'query') || '';
  const titleHint = strArg(args, 'titleHint') || '';
  const contentHint = strArg(args, 'contentHint') || '';
  const tags = Array.isArray(args.tags)
    ? (args.tags as unknown[]).filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
    : [];
  const recentWithinDays = numArg(args, 'recentWithinDays');
  const limit = clampNumber(
    numArg(args, 'limit') ?? DOCS_AI_POLICY.maxSearchLimit,
    1,
    DOCS_AI_POLICY.maxSearchLimit
  );

  const activeId = host.getActivePageId();
  const ordered = [...pages].sort((a, b) => {
    const aActive = a.id === activeId ? 1 : 0;
    const bActive = b.id === activeId ? 1 : 0;
    return bActive - aActive;
  });
  const docs: SearchableDoc[] = [];
  for (let i = 0; i < ordered.length; i += 1) {
    const p = ordered[i];
    const entry: SearchableDoc = {
      page: p,
      partitionName: p.partitionId ? partitionMap.get(p.partitionId) : undefined,
    };
    if (i < DOCS_AI_POLICY.maxBodySearchPages) {
      try {
        entry.blocks = await resolvePageBlocks(host, p.id);
      } catch (err) {
        console.warn('[docsAiTools] failed to load blocks for search:', p.id, err);
        entry.blocks = undefined;
      }
    }
    docs.push(entry);
  }

  const result = rankDocumentCandidates(
    {
      query,
      titleHint,
      contentHint,
      tags,
      recentWithinDays,
      currentPageId: activeId || undefined,
      now: Date.now(),
    },
    docs,
    {
      limit,
      minScore: DOCS_AI_POLICY.minScore,
      ambiguousGapRatio: DOCS_AI_POLICY.ambiguousGapRatio,
    }
  );

  const candidates: DocsAiDocumentCandidate[] = result.candidates.map((c: DocCandidate) => ({
    kind: 'document',
    ...c,
  }));
  const choices: DocsAiChoice[] = candidates.map((c) => ({
    id: `doc_${c.pageId}`,
    kind: 'document',
    label: c.title || '未命名笔记',
    sublabel: [
      c.partitionName,
      c.reasonCodes.map((r) => AI_REASON_LABELS[r] || r).join('、'),
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 120),
    document: c,
  }));

  return toolOk(
    {
      ambiguous: result.ambiguous,
      notFound: result.notFound,
      browseMode: result.browseMode,
      topScore: result.topScore,
      count: candidates.length,
      candidates: candidates.map((c) => ({ ...c, snippet: truncateText(c.snippet, 220) })),
    },
    {
      choices,
      summary: result.notFound
        ? '未找到匹配文档'
        : result.ambiguous
          ? `找到 ${candidates.length} 个候选文档，需确认`
          : `匹配到《${candidates[0].title || '未命名笔记'}》`,
    }
  );
}

async function runReadDocument(
  host: DocsAiHost,
  args: Record<string, unknown>
): Promise<ToolOutcome> {
  const pageId = (strArg(args, 'pageId') || '').trim() || host.getActivePageId() || '';
  if (!pageId) return toolError('PAGE_NOT_FOUND', '未指定文档');
  const page = findLivePage(host, pageId);
  if (!page) return toolError('PAGE_NOT_FOUND', pageId);
  const blocks = sortBlocks(await resolvePageBlocks(host, pageId));
  const maxChars = clampNumber(
    numArg(args, 'maxChars') ?? DOCS_AI_POLICY.maxDocumentChars,
    500,
    DOCS_AI_POLICY.maxDocumentChars
  );
  const outline = blocks
    .filter((b) => b.blockType === 'h1' || b.blockType === 'h2' || b.blockType === 'h3')
    .map((b) => ({
      blockId: b.id,
      blockType: b.blockType,
      text: truncateText(blockPlainText(b), 120),
    }));

  let used = 0;
  let truncated = false;
  const outBlocks: Array<Record<string, unknown>> = [];
  for (const b of blocks) {
    if (outBlocks.length >= DOCS_AI_POLICY.maxBlocks) {
      truncated = true;
      break;
    }
    const entry: Record<string, unknown> = {
      id: b.id,
      blockType: b.blockType,
      sortOrder: b.sortOrder,
    };
    if (b.blockType === 'todo') entry.checked = b.properties?.checked === true;
    if (b.blockType === 'code') entry.language = b.properties?.language || 'plaintext';
    if (b.blockType === 'math') entry.latex = b.properties?.latex ?? b.content ?? '';
    if (b.blockType === 'table') {
      const rows = Array.isArray(b.properties?.rows) ? b.properties?.rows : [];
      entry.rows = rows;
      entry.hasHeaderRow = b.properties?.hasHeaderRow !== false;
    }
    const text = blockPlainText(b);
    if (used + text.length > maxChars) {
      truncated = true;
      entry.truncated = true;
      entry.text = truncateText(text, 160);
    } else {
      if (b.blockType !== 'table') entry.text = text;
      used += text.length;
    }
    outBlocks.push(entry);
  }

  return toolOk(
    {
      pageId: page.id,
      title: page.title || '未命名笔记',
      blockCount: blocks.length,
      truncated,
      outline,
      blocks: outBlocks,
    },
    { summary: `读取《${page.title || '未命名笔记'}》（${blocks.length} 块）` }
  );
}

async function runFindContent(
  host: DocsAiHost,
  args: Record<string, unknown>
): Promise<ToolOutcome> {
  const activeId = host.getActivePageId();
  const pageId = (strArg(args, 'pageId') || '').trim() || activeId || '';
  if (!pageId) return toolError('PAGE_NOT_FOUND', '未指定文档');
  const page = findLivePage(host, pageId);
  if (!page) return toolError('PAGE_NOT_FOUND', pageId);
  const blocks = await resolvePageBlocks(host, pageId);

  const headingPathRaw = Array.isArray(args.headingPath)
    ? (args.headingPath as unknown[]).filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
    : undefined;
  const locator: ContentLocator = {
    blockId: strArg(args, 'blockId'),
    selectedText: strArg(args, 'selectedText'),
    occurrence: numArg(args, 'occurrence'),
    headingPath: headingPathRaw && headingPathRaw.length > 0 ? headingPathRaw : undefined,
    quote: strArg(args, 'quote'),
    listIndex: numArg(args, 'listIndex'),
    tableIndex: numArg(args, 'tableIndex'),
    rowIndex: numArg(args, 'rowIndex'),
    colIndex: numArg(args, 'colIndex'),
    colName: strArg(args, 'colName'),
    cellText: strArg(args, 'cellText'),
    caseSensitive: args.caseSensitive === true || undefined,
  };
  const hasExplicit = Object.values(locator).some(
    (v) => v !== undefined && !(Array.isArray(v) && v.length === 0)
  );
  if (!hasExplicit && pageId === activeId) {
    const sel = host.getSelection();
    if (sel && (sel.blockId || sel.selectedText)) {
      locator.blockId = sel.blockId;
      locator.selectedText = sel.selectedText;
      locator.occurrence = sel.occurrence;
    }
  }

  const res = findContentMatches({
    blocks,
    locator,
    policy: { maxPreviewChars: 160 },
  });
  const shown = res.matches.slice(0, 12);
  const candidates: DocsAiContentCandidate[] = shown.map((m) => ({
    kind: 'content',
    pageId,
    pageTitle: page.title,
    ...m,
  }));
  const choices: DocsAiChoice[] = candidates.map((c, idx) => ({
    id: `content_${idx}_${c.blockId}_${c.row ?? 'na'}_${c.col ?? 'na'}`,
    kind: 'content',
    label: c.preview || `块 ${c.blockId}`,
    sublabel: [
      c.headingPath.length > 0 ? c.headingPath.join(' / ') : undefined,
      c.row !== undefined ? `行 ${c.row + 1} 列 ${(c.col ?? 0) + 1}` : c.listIndex ? `第 ${c.listIndex} 条` : undefined,
    ]
      .filter(Boolean)
      .join(' · '),
    content: c,
  }));

  return toolOk(
    {
      notFound: res.notFound,
      ambiguous: res.ambiguous,
      count: res.matches.length,
      truncated: res.matches.length > shown.length,
      matches: shown,
    },
    {
      choices,
      summary: res.notFound
        ? '未找到匹配内容'
        : res.ambiguous
          ? `命中 ${res.matches.length} 处内容，需确认`
          : `定位到块 ${res.matches[0].blockId}`,
    }
  );
}

async function runReadBlocks(
  host: DocsAiHost,
  args: Record<string, unknown>
): Promise<ToolOutcome> {
  const activeId = host.getActivePageId();
  const pageId = (strArg(args, 'pageId') || '').trim() || activeId || '';
  if (!pageId) return toolError('PAGE_NOT_FOUND', '未指定文档');
  const page = findLivePage(host, pageId);
  if (!page) return toolError('PAGE_NOT_FOUND', pageId);
  const blocks = sortBlocks(await resolvePageBlocks(host, pageId));
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const blockIds = Array.isArray(args.blockIds)
    ? (args.blockIds as unknown[]).filter((v): v is string => typeof v === 'string' && Boolean(v))
    : [];
  const aroundId = strArg(args, 'aroundBlockId');
  const picked: DocBlock[] = [];
  const missing: string[] = [];

  if (blockIds.length > 0) {
    for (const id of blockIds) {
      const b = byId.get(id);
      if (b) picked.push(b);
      else missing.push(id);
    }
  } else if (aroundId) {
    const idx = blocks.findIndex((b) => b.id === aroundId);
    if (idx < 0) return toolError('BLOCK_NOT_FOUND', aroundId);
    const radius = clampNumber(numArg(args, 'radius') ?? DOCS_AI_POLICY.readAroundRadius, 0, 10);
    const from = Math.max(0, idx - radius);
    const to = Math.min(blocks.length - 1, idx + radius);
    for (let i = from; i <= to; i += 1) picked.push(blocks[i]);
  } else {
    return toolError('OPERATION_INVALID', 'blockIds_or_aroundBlockId_required');
  }

  const details = picked.slice(0, 30).map((b) => {
    const text = truncateText(blockPlainText(b), 1200);
    const out: Record<string, unknown> = {
      id: b.id,
      blockType: b.blockType,
      sortOrder: b.sortOrder,
    };
    if (b.blockType === 'todo') out.checked = b.properties?.checked === true;
    if (b.blockType === 'code') out.language = b.properties?.language || 'plaintext';
    if (b.blockType === 'math') out.latex = b.properties?.latex ?? b.content ?? '';
    if (b.blockType === 'table') {
      out.rows = Array.isArray(b.properties?.rows) ? b.properties?.rows : [];
      out.hasHeaderRow = b.properties?.hasHeaderRow !== false;
    } else {
      out.text = text;
    }
    return out;
  });

  return toolOk(
    {
      pageId,
      title: page.title || '未命名笔记',
      count: details.length,
      blocks: details,
      ...(missing.length > 0 ? { missing } : {}),
    },
    { summary: `读取 ${details.length} 个块` }
  );
}

async function runProposeDocEdits(
  host: DocsAiHost,
  args: Record<string, unknown>,
  options: DocsAiToolExecutorOptions
): Promise<ToolOutcome> {
  const pageId = (strArg(args, 'pageId') || '').trim();
  if (!pageId) return toolError('OPERATION_INVALID', 'pageId_required');
  const page = findLivePage(host, pageId);
  if (!page) return toolError('PAGE_NOT_FOUND', pageId);
  const rawOps = Array.isArray(args.operations)
    ? (args.operations as unknown[])
    : args.operations && typeof args.operations === 'object'
      ? [args.operations]
      : [];
  if (rawOps.length === 0) return toolError('OPERATION_INVALID', 'operations_required');

  const expandedOps: unknown[] = [];
  for (const rawOp of rawOps) {
    if (rawOp && typeof rawOp === 'object' && (rawOp as Record<string, unknown>).op === 'insert_template') {
      const opObj = rawOp as Record<string, unknown>;
      const templateId = String(opObj.templateId || '').trim();
      const tmpl = DOC_TEMPLATES.find((t) => t.id === templateId);
      if (!tmpl) return toolError('TEMPLATE_NOT_FOUND', templateId || 'empty');
      const tplBlocks = tmpl.buildBlocks(pageId);
      const insertOp: Record<string, unknown> = {
        op: 'insert_blocks',
        blocks: tplBlocks.map((b) => ({
          blockType: b.blockType,
          content: b.content,
          properties: b.properties,
          format: b.format,
        })),
      };
      if (typeof opObj.replaceBlockId === 'string' && opObj.replaceBlockId) insertOp.replaceBlockId = opObj.replaceBlockId;
      if (typeof opObj.afterBlockId === 'string' && opObj.afterBlockId) insertOp.afterBlockId = opObj.afterBlockId;
      if (typeof opObj.beforeBlockId === 'string' && opObj.beforeBlockId) insertOp.beforeBlockId = opObj.beforeBlockId;
      expandedOps.push(insertOp);
    } else if (rawOp && typeof rawOp === 'object' && (rawOp as Record<string, unknown>).op === 'insert_blocks') {
      // L3 ACL normalization: accept `content` as alias for `markdown` and plain strings inside `blocks`.
      const opObj = { ...(rawOp as Record<string, unknown>) };
      if (typeof opObj.markdown !== 'string' && !Array.isArray(opObj.blocks) && typeof opObj.content === 'string') {
        opObj.markdown = opObj.content;
      }
      if (Array.isArray(opObj.blocks)) {
        opObj.blocks = opObj.blocks.map((item) =>
          typeof item === 'string' ? { blockType: 'p', content: item } : item
        );
      }
      expandedOps.push(opObj);
    } else {
      expandedOps.push(rawOp);
    }
  }

  const currentBlocks = cloneBlocks(await resolvePageBlocks(host, pageId));
  const now = Date.now();
  const res = applyDocEditOperations(currentBlocks, expandedOps, {
    pageId,
    now,
    idFactory: () => genId('blk_ai'),
    maxBlocks: DOCS_AI_POLICY.maxBlocks,
  });
  if (!res.ok) {
    return toolError(res.code, res.message);
  }

  const summary =
    (strArg(args, 'summary') || '').trim() || `文档修改（${res.operationsSummary.length} 步）`;
  const proposal: DocsAiProposal = {
    id: genId('prop'),
    kind: 'edit',
    pageId,
    pageTitle: page.title || '未命名笔记',
    summary: summary.slice(0, 160),
    operationsSummary: res.operationsSummary,
    risk: res.risk,
    diff: res.diff,
    beforeBlocks: cloneBlocks(currentBlocks),
    nextBlocks: cloneBlocks(res.nextBlocks),
    baseSignature: computeBlocksSignature(currentBlocks),
    nextSignature: computeBlocksSignature(res.nextBlocks),
    ...(res.sideEffects ? { sideEffects: res.sideEffects } : {}),
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
  registerProposal(proposal);

  let autoApplied = false;
  if (shouldAutoApplyProposal(proposal.risk, { autoApplyLowRisk: options.autoApplyLowRisk === true })) {
    const applied = await applyProposal(proposal.id, host, { actor: 'auto-policy' });
    if (applied.ok) {
      proposal.autoApplied = true;
      autoApplied = true;
    }
  }

  return toolOk(
    {
      proposalId: proposal.id,
      risk: proposal.risk,
      summary: proposal.summary,
      operationsSummary: proposal.operationsSummary,
      diff: proposal.diff.slice(0, 16),
      autoApplied,
    },
    {
      proposalId: proposal.id,
      stopAgent: true,
      summary: autoApplied ? `已按低风险策略应用：${proposal.summary}` : `待确认：${proposal.summary}`,
    }
  );
}

async function runProposeCreateDocument(
  host: DocsAiHost,
  args: Record<string, unknown>
): Promise<ToolOutcome> {
  const title = (strArg(args, 'title') || '').trim();
  if (!title) return toolError('OPERATION_INVALID', 'title_required');
  if (title.length > 120) return toolError('OPERATION_INVALID', 'title_too_long');
  const markdown = strArg(args, 'markdown') ?? '';
  if (markdown.length > 60000) return toolError('OPERATION_INVALID', 'markdown_too_large');
  const partitions = host.getPartitions();
  const requestedPart = (strArg(args, 'partitionId') || '').trim();
  let partitionId: string;
  if (requestedPart) {
    if (partitions.length > 0 && !partitions.some((p) => p.id === requestedPart)) {
      return toolError('PARTITION_NOT_FOUND', requestedPart);
    }
    partitionId = requestedPart;
  } else {
    const activeId = host.getActivePageId();
    const activePage = activeId ? host.getPages().find((p) => p.id === activeId) : null;
    partitionId = activePage?.partitionId || partitions[0]?.id || 'part_private';
  }

  const now = Date.now();
  let previewBlocks = parseMarkdownToDocBlocks(markdown, {
    pageId: '__preview__',
    idFactory: () => genId('blk_preview'),
    now,
  });
  if (previewBlocks.length === 0) {
    previewBlocks = [
      {
        id: genId('blk_preview'),
        pageId: '__preview__',
        blockType: 'p',
        content: '',
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      },
    ];
  }
  const diff = diffBlockSnapshots([], previewBlocks);
  const reason = (strArg(args, 'reason') || '').trim();
  const proposal: DocsAiProposal = {
    id: genId('prop'),
    kind: 'create',
    title,
    partitionId,
    summary: (reason || `新建文档《${title}》`).slice(0, 160),
    operationsSummary: [`create_document:${previewBlocks.length}`],
    risk: 'medium',
    diff,
    createMarkdown: markdown,
    createBlocks: previewBlocks,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
  registerProposal(proposal);
  return toolOk(
    {
      proposalId: proposal.id,
      risk: proposal.risk,
      title,
      blockCount: previewBlocks.length,
    },
    {
      proposalId: proposal.id,
      stopAgent: true,
      summary: `待确认新建：${title}`,
    }
  );
}

export function createDocsAiToolExecutor(
  host: DocsAiHost,
  options: DocsAiToolExecutorOptions = {}
): DocsAiToolExecutor {
  return async (call, args) => {
    const obj = asObject(args);
    if (!obj) return toolError('TOOL_ARGUMENT_INVALID', 'arguments_must_be_object');
    switch (call.name) {
      case 'search_documents':
        return runSearchDocuments(host, obj);
      case 'read_document':
        return runReadDocument(host, obj);
      case 'find_content':
        return runFindContent(host, obj);
      case 'read_blocks':
        return runReadBlocks(host, obj);
      case 'propose_doc_edits':
        return runProposeDocEdits(host, obj, options);
      case 'propose_create_document':
        return runProposeCreateDocument(host, obj);
      default:
        return toolError('UNKNOWN_TOOL', String(call.name || 'unknown'));
    }
  };
}

export function summarizeToolCall(toolName: string, args: unknown): string {
  const obj = asObject(args);
  if (!obj) return '';
  const s = (key: string): string => {
    const v = obj[key];
    return typeof v === 'string' ? v : '';
  };
  let text = '';
  switch (toolName) {
    case 'search_documents': {
      const parts = [s('titleHint'), s('contentHint'), s('query')].filter(Boolean);
      text = parts.join(' / ');
      break;
    }
    case 'read_document':
      text = s('pageId');
      break;
    case 'find_content':
      text = [s('selectedText'), s('quote'), s('headingPath') && Array.isArray(obj.headingPath) ? (obj.headingPath as unknown[]).join('/') : '', s('cellText'), s('colName')].filter(Boolean).join(' · ');
      break;
    case 'read_blocks':
      text = Array.isArray(obj.blockIds) ? `${(obj.blockIds as unknown[]).length} 块` : s('aroundBlockId');
      break;
    case 'propose_doc_edits':
      text = [s('summary'), Array.isArray(obj.operations) ? `${(obj.operations as unknown[]).length} 步` : ''].filter(Boolean).join(' · ');
      break;
    case 'propose_create_document':
      text = s('title');
      break;
    default:
      text = '';
  }
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

// ==================== Proposal lifecycle ====================

export async function rejectProposal(
  proposalId: string,
  host: DocsAiHost,
  options: { actor?: 'human' | 'agent-proxy' } = {}
): Promise<ProposalActionResult> {
  const prop = proposalRegistry.get(proposalId);
  if (!prop) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  if (prop.status !== 'pending') {
    return { ok: false, code: 'INVALID_STATE', status: prop.status, proposal: prop };
  }
  prop.status = 'rejected';
  prop.updatedAt = Date.now();
  audit({
    action: prop.kind === 'create' ? 'create_rejected' : 'proposal_rejected',
    actor: options.actor || 'human',
    pageId: prop.pageId,
    proposalId: prop.id,
    summary: `取消：${prop.summary}`,
    risk: prop.risk,
    ok: true,
  });
  void host;
  return { ok: true, status: 'rejected', proposal: prop, pageId: prop.pageId };
}

export async function applyProposal(
  proposalId: string,
  host: DocsAiHost,
  options: { actor?: 'human' | 'agent-proxy' | 'auto-policy' } = {}
): Promise<ProposalActionResult> {
  const prop = proposalRegistry.get(proposalId);
  if (!prop) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  if (applyingProposalIds.has(proposalId)) {
    return { ok: false, code: 'INVALID_STATE', status: prop.status, proposal: prop };
  }
  if (prop.status !== 'pending') {
    return { ok: false, code: 'INVALID_STATE', status: prop.status, proposal: prop };
  }
  if (prop.kind === 'create') {
    return applyCreateProposal(proposalId, host, options);
  }
  applyingProposalIds.add(proposalId);
  try {
    const pageId = prop.pageId || '';
    const page = findLivePage(host, pageId);
    if (!page) {
      prop.status = 'stale';
      prop.updatedAt = Date.now();
      audit({
        action: 'proposal_stale',
        actor: options.actor || 'human',
        pageId,
        proposalId,
        summary: `目标文档不存在：${prop.summary}`,
        risk: prop.risk,
        ok: false,
      });
      return { ok: false, code: 'PAGE_NOT_FOUND', status: 'stale', proposal: prop };
    }
    const currentBlocks = await resolvePageBlocks(host, pageId);
    const currentSig = computeBlocksSignature(currentBlocks);
    if (currentSig !== prop.baseSignature) {
      prop.status = 'stale';
      prop.updatedAt = Date.now();
      audit({
        action: 'proposal_stale',
        actor: options.actor || 'human',
        pageId,
        proposalId,
        summary: `文档已变化：${prop.summary}`,
        risk: prop.risk,
        ok: false,
      });
      return { ok: false, code: 'STALE_TARGET', status: 'stale', proposal: prop };
    }

    const nextBlocks = cloneBlocks(prop.nextBlocks || []);
    const label = `AI 应用：${prop.summary}`.slice(0, 60);
    const activeId = host.getActivePageId();
    if (activeId === pageId) {
      const applied = await host.applyBlocksToActive(
        pageId,
        nextBlocks,
        label,
        cloneBlocks(currentBlocks)
      );
      if (!applied.ok) {
        audit({
          action: 'proposal_apply_failed',
          actor: options.actor || 'human',
          pageId,
          proposalId,
          summary: `应用失败：${prop.summary}`,
          risk: prop.risk,
          ok: false,
        });
        return { ok: false, code: 'PERSIST_FAILED', message: applied.error, proposal: prop };
      }
    } else {
      try {
        saveDocSnapshot(pageId, currentBlocks, 'AI 应用前');
        await saveDocBlocks(pageId, nextBlocks);
        saveDocSnapshot(pageId, nextBlocks, label);
        await saveDocPage({ ...page, updatedAt: Date.now() });
        await host.onPagesChanged?.();
        host.navigateToPage(pageId);
      } catch (err) {
        console.error('[docsAiTools] background apply failed:', err);
        audit({
          action: 'proposal_apply_failed',
          actor: options.actor || 'human',
          pageId,
          proposalId,
          summary: `应用失败：${prop.summary}`,
          risk: prop.risk,
          ok: false,
        });
        return {
          ok: false,
          code: 'PERSIST_FAILED',
          message: err instanceof Error ? err.message : String(err),
          proposal: prop,
        };
      }
    }

    const createdCommentIds: string[] = [];
    const comments = prop.sideEffects?.addComments || [];
    for (const c of comments) {
      try {
        const added = addComment(pageId, c.quote, c.content, 'AI 助手', c.blockId);
        if (added?.id) createdCommentIds.push(added.id);
      } catch (err) {
        console.warn('[docsAiTools] failed to add AI comment:', err);
      }
    }
    if (createdCommentIds.length > 0) prop.createdCommentIds = createdCommentIds;

    prop.status = 'applied';
    prop.updatedAt = Date.now();
    audit({
      action: 'proposal_applied',
      actor: options.actor || 'human',
      pageId,
      proposalId,
      summary: `应用：${prop.summary}`,
      risk: prop.risk,
      ok: true,
    });
    return { ok: true, status: 'applied', proposal: prop, pageId, createdCommentIds };
  } finally {
    applyingProposalIds.delete(proposalId);
  }
}

async function applyCreateProposal(
  proposalId: string,
  host: DocsAiHost,
  options: { actor?: 'human' | 'agent-proxy' | 'auto-policy' }
): Promise<ProposalActionResult> {
  const prop = proposalRegistry.get(proposalId);
  if (!prop) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  if (prop.kind !== 'create') return { ok: false, code: 'INVALID_STATE', proposal: prop };
  if (prop.status !== 'pending') {
    return { ok: false, code: 'INVALID_STATE', status: prop.status, proposal: prop };
  }
  applyingProposalIds.add(proposalId);
  try {
    const title = (prop.title || '').trim() || '未命名笔记';
    const partitions = host.getPartitions();
    const partitionId =
      prop.partitionId && (partitions.length === 0 || partitions.some((p) => p.id === prop.partitionId))
        ? prop.partitionId
        : partitions[0]?.id || 'part_private';
    const now = Date.now();
    const pageId = genId('page');
    let blocks = parseMarkdownToDocBlocks(prop.createMarkdown || '', {
      pageId,
      idFactory: () => genId('blk_ai'),
      now,
    });
    if (blocks.length === 0) {
      blocks = [
        {
          id: genId('blk_ai'),
          pageId,
          blockType: 'p',
          content: '',
          sortOrder: 1,
          createdAt: now,
          updatedAt: now,
        },
      ];
    }
    const page: DocPage = {
      id: pageId,
      title,
      icon: '📄',
      partitionId,
      isFavorite: false,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveDocPage(page);
      await saveDocBlocks(pageId, blocks);
      saveDocSnapshot(pageId, blocks, 'AI 创建文档');
      await host.onPagesChanged?.();
      host.navigateToPage(pageId);
    } catch (err) {
      console.error('[docsAiTools] create doc failed:', err);
      audit({
        action: 'create_failed',
        actor: options.actor || 'human',
        pageId,
        proposalId,
        summary: `创建失败：${title}`,
        risk: prop.risk,
        ok: false,
      });
      return {
        ok: false,
        code: 'PERSIST_FAILED',
        message: err instanceof Error ? err.message : String(err),
        proposal: prop,
      };
    }
    prop.status = 'applied';
    prop.createdPageId = pageId;
    prop.updatedAt = now;
    audit({
      action: 'create_applied',
      actor: options.actor || 'human',
      pageId,
      proposalId,
      summary: `新建文档《${title}》`,
      risk: prop.risk,
      ok: true,
    });
    return { ok: true, status: 'applied', proposal: prop, pageId };
  } finally {
    applyingProposalIds.delete(proposalId);
  }
}

export async function undoAppliedProposal(
  proposalId: string,
  host: DocsAiHost,
  options: { actor?: 'human' | 'agent-proxy' } = {}
): Promise<ProposalActionResult> {
  const prop = proposalRegistry.get(proposalId);
  if (!prop) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  if (prop.kind !== 'edit') {
    return { ok: false, code: 'UNSUPPORTED_OP', proposal: prop };
  }
  if (prop.status !== 'applied') {
    return { ok: false, code: 'INVALID_STATE', status: prop.status, proposal: prop };
  }
  const pageId = prop.pageId || '';
  const page = findLivePage(host, pageId);
  if (!page) {
    return { ok: false, code: 'PAGE_NOT_FOUND', proposal: prop };
  }
  const currentBlocks = await resolvePageBlocks(host, pageId);
  if (computeBlocksSignature(currentBlocks) !== prop.nextSignature) {
    prop.status = 'stale';
    prop.updatedAt = Date.now();
    audit({
      action: 'proposal_undo_stale',
      actor: options.actor || 'human',
      pageId,
      proposalId,
      summary: `撤回过期：${prop.summary}`,
      risk: prop.risk,
      ok: false,
    });
    return { ok: false, code: 'STALE_TARGET', status: 'stale', proposal: prop };
  }

  const restoreBlocks = cloneBlocks(prop.beforeBlocks || []);
  const activeId = host.getActivePageId();
  if (activeId === pageId) {
    const restored = await host.restoreBlocksToActive(pageId, restoreBlocks, `AI 撤回：${prop.summary}`.slice(0, 60));
    if (!restored.ok) {
      return { ok: false, code: 'PERSIST_FAILED', message: restored.error, proposal: prop };
    }
  } else {
    try {
      saveDocSnapshot(pageId, currentBlocks, 'AI 撤回前');
      await saveDocBlocks(pageId, restoreBlocks);
      saveDocSnapshot(pageId, restoreBlocks, `AI 撤回：${prop.summary}`.slice(0, 60));
      await saveDocPage({ ...page, updatedAt: Date.now() });
      await host.onPagesChanged?.();
      host.navigateToPage(pageId);
    } catch (err) {
      console.error('[docsAiTools] background undo failed:', err);
      return {
        ok: false,
        code: 'PERSIST_FAILED',
        message: err instanceof Error ? err.message : String(err),
        proposal: prop,
      };
    }
  }

  if (prop.createdCommentIds && prop.createdCommentIds.length > 0) {
    for (const cid of prop.createdCommentIds) {
      try {
        removeComment(pageId, cid);
      } catch (err) {
        console.warn('[docsAiTools] failed to remove AI comment on undo:', cid, err);
      }
    }
  }

  prop.status = 'undone';
  prop.updatedAt = Date.now();
  audit({
    action: 'proposal_undone',
    actor: options.actor || 'human',
    pageId,
    proposalId,
    summary: `撤回：${prop.summary}`,
    risk: prop.risk,
    ok: true,
  });
  return { ok: true, status: 'undone', proposal: prop, pageId };
}

export async function buildSlashProposal(
  host: DocsAiHost,
  input: { pageId: string; targetBlockId: string; markdown: string; instruction?: string }
): Promise<ProposalActionResult> {
  const page = findLivePage(host, input.pageId);
  if (!page) return { ok: false, code: 'PAGE_NOT_FOUND' };
  if (!input.markdown || !input.markdown.trim()) {
    return { ok: false, code: 'OPERATION_INVALID', message: 'empty_generated_content' };
  }
  const currentBlocks = cloneBlocks(await resolvePageBlocks(host, input.pageId));
  const now = Date.now();
  const res = applyDocEditOperations(
    currentBlocks,
    [
      {
        op: 'insert_blocks',
        replaceBlockId: input.targetBlockId,
        markdown: input.markdown,
      },
    ],
    {
      pageId: input.pageId,
      now,
      idFactory: () => genId('blk_ai'),
      maxBlocks: DOCS_AI_POLICY.maxBlocks,
    }
  );
  if (!res.ok) return { ok: false, code: res.code, message: res.message };
  const summary = input.instruction?.trim()
    ? `AI 生成：${input.instruction.trim().slice(0, 40)}`
    : `AI 生成内容（${res.nextBlocks.length - currentBlocks.length + 1} 块）`;
  const proposal: DocsAiProposal = {
    id: genId('prop'),
    kind: 'edit',
    pageId: input.pageId,
    pageTitle: page.title || '未命名笔记',
    summary: summary.slice(0, 160),
    operationsSummary: res.operationsSummary,
    risk: res.risk,
    diff: res.diff,
    beforeBlocks: currentBlocks,
    nextBlocks: cloneBlocks(res.nextBlocks),
    baseSignature: computeBlocksSignature(currentBlocks),
    nextSignature: computeBlocksSignature(res.nextBlocks),
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
  registerProposal(proposal);
  return { ok: true, status: 'pending', proposal, pageId: input.pageId };
}

export function isProposalApplying(proposalId: string): boolean {
  return applyingProposalIds.has(proposalId);
}

export function summarizeProposalForTool(proposal: DocsAiProposal): string {
  return `${proposal.kind}:${proposal.risk}:${proposal.status}`;
}
