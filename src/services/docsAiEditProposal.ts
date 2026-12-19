/**
 * L3 Service: propose_doc_edits / propose_create_document tool handlers.
 * Expects arguments already normalized via L1 `DOCS_AI_ARG_NORMALIZE_CONFIG` ACL.
 */
import type { DocBlock } from '../types/docs.ts';
import type { DocsAiHost, DocsAiProposal } from '../types/docsAi.ts';
import { DOCS_AI_POLICY } from '../components/docs/ai/docsAiCatalog.ts';
import { DOCS_AI_BLOCK_TYPE_ALIASES } from '../components/docs/ai/docsAiPolicies.ts';
import {
  applyDocEditOperations,
  computeBlocksSignature,
  diffBlockSnapshots,
  shouldAutoApplyProposal,
} from '../utils/docEditEngine.ts';
import { parseMarkdownToDocBlocks } from '../utils/docMarkdownBlockEngine.ts';
import { DOC_TEMPLATES } from './docTemplates.ts';
import { persistProposal } from './docsAiPersistence.ts';
import {
  applyProposal,
  registerProposal,
} from './docsAiProposalStore.ts';
import {
  cloneBlocks,
  findLivePage,
  genId,
  resolvePageBlocks,
  strArg,
  toolError,
  toolOk,
  type ToolOutcome,
} from './docsAiRuntimeContext.ts';

export interface DocsAiToolExecutorOptions {
  autoApplyLowRisk?: boolean;
}

function normalizeInsertBlockInput(raw: unknown): unknown {
  if (typeof raw === 'string') {
    return { blockType: 'p', content: raw };
  }
  if (!raw || typeof raw !== 'object') return raw;
  const obj = { ...(raw as Record<string, unknown>) };
  if (typeof obj.blockType !== 'string' && typeof obj.type === 'string') {
    obj.blockType = obj.type;
  }
  if (typeof obj.blockType === 'string') {
    const key = obj.blockType.trim().toLowerCase();
    obj.blockType = DOCS_AI_BLOCK_TYPE_ALIASES[key] || obj.blockType.trim();
  }
  if (typeof obj.content !== 'string') {
    if (typeof obj.text === 'string') obj.content = obj.text;
    else if (typeof obj.markdown === 'string') obj.content = obj.markdown;
  }
  return obj;
}

export async function runProposeDocEdits(
  host: DocsAiHost,
  args: Record<string, unknown>,
  options: DocsAiToolExecutorOptions = {}
): Promise<ToolOutcome> {
  const pageId = (strArg(args, 'pageId') || '').trim();
  if (!pageId) return toolError('OPERATION_INVALID', 'pageId_required');
  const page = findLivePage(host, pageId);
  if (!page) return toolError('PAGE_NOT_FOUND', pageId);
  let rawOps = Array.isArray(args.operations)
    ? (args.operations as unknown[])
    : args.operations && typeof args.operations === 'object'
      ? [args.operations]
      : [];
  if (rawOps.length === 0) {
    const topMarkdown = typeof args.markdown === 'string' ? args.markdown : '';
    const topBlocks = Array.isArray(args.blocks) ? args.blocks : [];
    if (topMarkdown.trim() || topBlocks.length > 0) {
      const wrapped: Record<string, unknown> = { op: 'insert_blocks' };
      if (topMarkdown.trim()) wrapped.markdown = topMarkdown;
      if (topBlocks.length > 0) wrapped.blocks = topBlocks;
      if (typeof args.replaceBlockId === 'string' && args.replaceBlockId) wrapped.replaceBlockId = args.replaceBlockId;
      if (typeof args.afterBlockId === 'string' && args.afterBlockId) wrapped.afterBlockId = args.afterBlockId;
      if (typeof args.beforeBlockId === 'string' && args.beforeBlockId) wrapped.beforeBlockId = args.beforeBlockId;
      rawOps = [wrapped];
    }
  }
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
    } else if (
      rawOp &&
      typeof rawOp === 'object' &&
      (rawOp as Record<string, unknown>).op === 'insert_blocks' &&
      Array.isArray((rawOp as Record<string, unknown>).blocks)
    ) {
      const opObj = rawOp as Record<string, unknown>;
      expandedOps.push({
        ...opObj,
        blocks: (opObj.blocks as unknown[]).map(normalizeInsertBlockInput),
      });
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
      persistProposal(proposal);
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

export async function runProposeCreateDocument(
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

/**
 * Pure L2 helper: applies only the user-selected diff entries from a DocsAiProposal
 * onto `baseBlocks` while preserving block order and single-step undoability.
 */
export function applySelectedDiffEntries(
  baseBlocks: readonly DocBlock[],
  proposal: DocsAiProposal,
  selectedBlockIds: ReadonlySet<string>
): DocBlock[] {
  if (proposal.kind === 'create') {
    const createBlocks = proposal.createBlocks ?? [];
    const filtered = createBlocks.filter((b) => selectedBlockIds.has(b.id));
    return (filtered.length > 0 ? filtered : createBlocks).map((b, idx) => ({
      ...b,
      sortOrder: idx + 1,
    }));
  }

  const nextBlocks = proposal.nextBlocks ?? [];
  const nextById = new Map(nextBlocks.map((b) => [b.id, b]));
  const diffKindById = new Map(proposal.diff.map((d) => [d.blockId, d.kind]));

  const merged: DocBlock[] = [];
  for (const base of baseBlocks) {
    const kind = diffKindById.get(base.id);
    if (kind === 'removed' && selectedBlockIds.has(base.id)) {
      continue;
    }
    if (kind === 'changed' && selectedBlockIds.has(base.id)) {
      const updated = nextById.get(base.id);
      if (updated) {
        merged.push({ ...updated });
        continue;
      }
    }
    merged.push({ ...base });
  }

  // Insert selected 'added' blocks in their relative order from proposal.nextBlocks
  for (let i = 0; i < nextBlocks.length; i += 1) {
    const nb = nextBlocks[i];
    if (diffKindById.get(nb.id) !== 'added' || !selectedBlockIds.has(nb.id)) continue;
    if (merged.some((m) => m.id === nb.id)) continue;

    let insertAt = merged.length;
    for (let k = i - 1; k >= 0; k -= 1) {
      const prevIdx = merged.findIndex((m) => m.id === nextBlocks[k].id);
      if (prevIdx >= 0) {
        insertAt = prevIdx + 1;
        break;
      }
    }
    merged.splice(insertAt, 0, { ...nb });
  }

  return merged.map((b, idx) => ({ ...b, sortOrder: idx + 1 }));
}
