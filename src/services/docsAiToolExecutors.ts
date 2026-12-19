/**
 * L3 Service: read-only Docs AI tool handlers + executor factory + call summaries.
 * Arguments are normalized via L1 `DOCS_AI_ARG_NORMALIZE_CONFIG` before dispatch.
 */
import type { DocBlock } from '../types/docs.ts';
import { loadDbCollectionRows, loadDbCollections } from './docsDb.ts';
import type {
  AiToolCall,
  DocsAiChoice,
  DocsAiContentCandidate,
  DocsAiDocumentCandidate,
  DocsAiHost,
} from '../types/docsAi.ts';
import {
  AI_REASON_LABELS,
  DOCS_AI_POLICY,
} from '../components/docs/ai/docsAiCatalog.ts';
import {
  DOCS_AI_ARG_NORMALIZE_CONFIG,
  DOCS_AI_CITATION_PROTOCOL,
  DOCS_AI_RETRIEVAL_POLICY,
} from '../components/docs/ai/docsAiPolicies.ts';
import { normalizeToolArguments } from '../utils/docsAiArgsEngine.ts';
import { buildCitationHref } from '../utils/docsAiCitationEngine.ts';
import { findContentMatches, type ContentLocator } from '../utils/docContentLocator.ts';
import {
  rankDocumentCandidates,
  type DocCandidate,
  type SearchableDoc,
} from '../utils/docSearchEngine.ts';
import { runProposeCreateDocument, runProposeDocEdits } from './docsAiEditProposal.ts';
import {
  buildSmallDocAutoContext,
  clampNumber,
  findLivePage,
  numArg,
  resolvePageBlocks,
  sortBlocks,
  strArg,
  blockPlainText,
  toolError,
  toolOk,
  truncateText,
  type ToolOutcome,
} from './docsAiRuntimeContext.ts';

export type DocsAiToolExecutor = (
  call: AiToolCall,
  args: unknown,
  ctx: { step: number; toolCallId: string }
) => Promise<ToolOutcome>;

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
      retrieval: DOCS_AI_RETRIEVAL_POLICY,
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
  const sources = result.sources?.map((s) => ({
    ...s,
    href: buildCitationHref(s.pageId, s.blockId, DOCS_AI_CITATION_PROTOCOL.scheme),
  }));

  return toolOk(
    {
      ambiguous: result.ambiguous,
      notFound: result.notFound,
      browseMode: result.browseMode,
      topScore: result.topScore,
      count: candidates.length,
      candidates: candidates.map((c) => ({ ...c, snippet: truncateText(c.snippet, 220) })),
      ...(sources && sources.length > 0 ? { sources } : {}),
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
  const smallContext = buildSmallDocAutoContext(blocks);

  return toolOk(
    {
      pageId: page.id,
      title: page.title || '未命名笔记',
      blockCount: blocks.length,
      truncated,
      outline,
      blocks: outBlocks,
      ...(smallContext ? { smallDocContext: smallContext.text } : {}),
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

async function runQueryDatabase(args: Record<string, unknown>): Promise<ToolOutcome> {
  const collectionId = (strArg(args, 'collectionId') || '').trim();
  const limit = Math.max(1, Math.min(80, numArg(args, 'limit') ?? 40));
  const collections = await loadDbCollections();
  const mapCols = (schema: Record<string, { name?: string; type?: string }>) =>
    Object.entries(schema || {}).map(([colId, col]) => ({
      id: colId,
      name: col?.name || colId,
      type: col?.type || 'text',
    }));
  if (!collectionId) {
    return toolOk(
      {
        collections: collections.map((c) => {
          const cols = mapCols(c.schema);
          return {
            id: c.id,
            name: c.name,
            columnCount: cols.length,
            columns: cols,
          };
        }),
      },
      { summary: `多维表目录 (${collections.length} 张)` }
    );
  }
  const target = collections.find((c) => c.id === collectionId);
  if (!target) return toolError('COLLECTION_NOT_FOUND', collectionId);
  const rows = await loadDbCollectionRows(collectionId);
  const sorted = [...rows].sort((a, b) => a.sortOrder - b.sortOrder).slice(0, limit);
  const cols = mapCols(target.schema);
  return toolOk(
    {
      collection: {
        id: target.id,
        name: target.name,
        columns: cols,
      },
      totalRows: rows.length,
      rows: sorted.map((r) => ({ id: r.id, cells: r.cells })),
    },
    { summary: `读取多维表《${target.name}》(${sorted.length}/${rows.length} 行)` }
  );
}

export function createDocsAiToolExecutor(
  host: DocsAiHost,
  options: { autoApplyLowRisk?: boolean } = {}
): DocsAiToolExecutor {
  return async (call, rawArgs) => {
    const normalized = normalizeToolArguments(call.name, rawArgs, DOCS_AI_ARG_NORMALIZE_CONFIG);
    if (!normalized.ok) {
      const field = normalized.error.field ? `${normalized.error.field}: ` : '';
      return toolError(normalized.error.code, `${field}${normalized.error.message}`);
    }
    const obj = normalized.args;
    let outcome: ToolOutcome;
    switch (call.name) {
      case 'search_documents':
        outcome = await runSearchDocuments(host, obj);
        break;
      case 'read_document':
        outcome = await runReadDocument(host, obj);
        break;
      case 'find_content':
        outcome = await runFindContent(host, obj);
        break;
      case 'read_blocks':
        outcome = await runReadBlocks(host, obj);
        break;
      case 'propose_doc_edits':
        outcome = await runProposeDocEdits(host, obj, options);
        break;
      case 'propose_create_document':
        outcome = await runProposeCreateDocument(host, obj);
        break;
      case 'query_database':
        outcome = await runQueryDatabase(obj);
        break;
      default:
        outcome = toolError('UNKNOWN_TOOL', String(call.name || 'unknown'));
    }
    if (normalized.repairs.length > 0) {
      return { ...outcome, argsRepaired: normalized.repairs };
    }
    return outcome;
  };
}

export function summarizeToolCall(toolName: string, args: unknown): string {
  const normalized = normalizeToolArguments(toolName, args, DOCS_AI_ARG_NORMALIZE_CONFIG);
  const obj = normalized.ok
    ? normalized.args
    : args && typeof args === 'object' && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : null;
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
      text = [
        s('selectedText'),
        s('quote'),
        s('headingPath') && Array.isArray(obj.headingPath) ? (obj.headingPath as unknown[]).join('/') : '',
        s('cellText'),
        s('colName'),
      ]
        .filter(Boolean)
        .join(' · ');
      break;
    case 'read_blocks':
      text = Array.isArray(obj.blockIds) ? `${(obj.blockIds as unknown[]).length} 块` : s('aroundBlockId');
      break;
    case 'propose_doc_edits':
      text = [
        s('summary'),
        Array.isArray(obj.operations) ? `${(obj.operations as unknown[]).length} 步` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      break;
    case 'propose_create_document':
      text = s('title');
      break;
    case 'query_database':
      text = s('collectionId') || '列表';
      break;
    default:
      text = '';
  }
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}
