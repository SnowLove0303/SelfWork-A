/**
 * L3 Service: Docs AI proposal registry and confirm/apply/reject/undo lifecycle.
 * Scope checks, snapshots, audit and docsDb persistence live here (L2 engines stay pure).
 */
import type { DocPage } from '../types/docs.ts';
import type { DocsAiHost, DocsAiProposal } from '../types/docsAi.ts';
import { DOCS_AI_POLICY } from '../components/docs/ai/docsAiCatalog.ts';
import { DOCS_AI_RUNTIME_PERSIST_POLICY } from '../components/docs/ai/docsAiPolicies.ts';
import {
  applyDocEditOperations,
  computeBlocksSignature,
} from '../utils/docEditEngine.ts';
import { applySelectedDiffEntries } from './docsAiEditProposal.ts';
import { parseMarkdownToDocBlocks } from '../utils/docMarkdownBlockEngine.ts';
import { saveDocBlocks, saveDocPage } from './docsDb.ts';
import { saveDocSnapshot } from './docHistory.ts';
import { addComment, removeComment } from './docComments.ts';
import {
  audit,
  cloneBlocks,
  findLivePage,
  genId,
  resolvePageBlocks,
} from './docsAiRuntimeContext.ts';
import {
  hasDesktopRuntime,
  hydratePersistedProposalsAsync,
  loadLocalProposals,
  persistProposal,
} from './docsAiPersistence.ts';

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
const proposalListeners = new Set<() => void>();

export function subscribeProposalStore(listener: () => void): () => void {
  proposalListeners.add(listener);
  return () => {
    proposalListeners.delete(listener);
  };
}

function notifyProposalListeners(): void {
  for (const listener of Array.from(proposalListeners)) {
    try {
      listener();
    } catch (err) {
      console.warn('[docsAiProposalStore] listener failed:', err);
    }
  }
}

function trimRegistry(keepId?: string): void {
  const limit = DOCS_AI_RUNTIME_PERSIST_POLICY.maxProposals;
  while (proposalRegistry.size > limit) {
    let oldestKey: string | null = null;
    let oldestAt = Number.POSITIVE_INFINITY;
    for (const [key, prop] of proposalRegistry.entries()) {
      if (key === keepId) continue;
      const updatedAt =
        typeof prop.updatedAt === 'number' && Number.isFinite(prop.updatedAt) ? prop.updatedAt : 0;
      if (updatedAt < oldestAt) {
        oldestAt = updatedAt;
        oldestKey = key;
      }
    }
    if (oldestKey === null) break;
    proposalRegistry.delete(oldestKey);
  }
}

function mergePersistedProposals(list: readonly DocsAiProposal[]): void {
  for (const p of list) {
    const existing = proposalRegistry.get(p.id);
    if (!existing || (p.updatedAt || 0) > (existing.updatedAt || 0)) {
      proposalRegistry.set(p.id, p);
    }
  }
  trimRegistry();
}

mergePersistedProposals(loadLocalProposals());
if (hasDesktopRuntime()) {
  void hydratePersistedProposalsAsync().then((list) => {
    if (list.length > 0) {
      mergePersistedProposals(list);
      notifyProposalListeners();
    }
  });
}

export function getProposal(id: string): DocsAiProposal | null {
  return proposalRegistry.get(id) ?? null;
}

export function registerProposal(proposal: DocsAiProposal): DocsAiProposal {
  proposalRegistry.set(proposal.id, proposal);
  trimRegistry(proposal.id);
  persistProposal(proposal);
  notifyProposalListeners();
  return proposal;
}

export function isProposalApplying(proposalId: string): boolean {
  return applyingProposalIds.has(proposalId);
}

export function summarizeProposalForTool(proposal: DocsAiProposal): string {
  return `${proposal.kind}:${proposal.risk}:${proposal.status}`;
}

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
  persistProposal(prop);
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
  options: { actor?: 'human' | 'agent-proxy' | 'auto-policy'; selectedBlockIds?: ReadonlySet<string> } = {}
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
      persistProposal(prop);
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
      persistProposal(prop);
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

    const isSelective = Boolean(options.selectedBlockIds);
    const nextBlocks = options.selectedBlockIds
      ? applySelectedDiffEntries(currentBlocks, prop, options.selectedBlockIds)
      : cloneBlocks(prop.nextBlocks || []);
    if (isSelective && options.selectedBlockIds) {
      prop.nextBlocks = cloneBlocks(nextBlocks);
      prop.nextSignature = computeBlocksSignature(nextBlocks);
      if (Array.isArray(prop.diff)) {
        const selected = options.selectedBlockIds;
        prop.diff = prop.diff.filter((d) => selected.has(d.blockId));
      }
    }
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
    persistProposal(prop);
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
    persistProposal(prop);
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
  if (applyingProposalIds.has(proposalId)) {
    return { ok: false, code: 'INVALID_STATE', status: prop.status, proposal: prop };
  }
  if (prop.kind !== 'edit') {
    return { ok: false, code: 'UNSUPPORTED_OP', proposal: prop };
  }
  if (prop.status !== 'applied') {
    return { ok: false, code: 'INVALID_STATE', status: prop.status, proposal: prop };
  }
  applyingProposalIds.add(proposalId);
  try {
    const pageId = prop.pageId || '';
    const page = findLivePage(host, pageId);
    if (!page) {
      return { ok: false, code: 'PAGE_NOT_FOUND', proposal: prop };
    }
    const currentBlocks = await resolvePageBlocks(host, pageId);
    if (computeBlocksSignature(currentBlocks) !== prop.nextSignature) {
      prop.status = 'stale';
      prop.updatedAt = Date.now();
      persistProposal(prop);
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
      const restored = await host.restoreBlocksToActive(
        pageId,
        restoreBlocks,
        `AI 撤回：${prop.summary}`.slice(0, 60)
      );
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
    persistProposal(prop);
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
  } finally {
    applyingProposalIds.delete(proposalId);
  }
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
