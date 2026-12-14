import type { DocBlock, DocPage } from '../types/docs.ts';

/**
 * L1 Pluggable Policy Schema for Document Rendering & Caching.
 * Thresholds and capacities can be tuned or swapped in tests without editing L2 primitives.
 */
export interface DocRenderPolicy {
  initialChunkSize: number;
  chunkStepSize: number;
  blocksCacheCapacity: number;
  rowsCacheCapacity: number;
  highlightCacheCapacity: number;
  highlightMaxChars: number;
  mermaidCacheCapacity: number;
  coldSkeletonDelayMs: number;
  mermaidViewportMarginPx: number;
  backlinkPreviewMaxChars: number;
}

export const DEFAULT_DOC_RENDER_POLICY: Readonly<DocRenderPolicy> = {
  initialChunkSize: 36,
  chunkStepSize: 40,
  blocksCacheCapacity: 48,
  rowsCacheCapacity: 24,
  highlightCacheCapacity: 120,
  highlightMaxChars: 65536,
  mermaidCacheCapacity: 48,
  coldSkeletonDelayMs: 60,
  mermaidViewportMarginPx: 400,
  backlinkPreviewMaxChars: 140,
};

/**
 * L2 Pure Bounded Epoch-Aware LRU Cache.
 * Epoch increments on `clear()` so callers can detect DB resets / invalidations reliably.
 */
export class DocRecordCache<T> {
  private readonly capacity: number;
  private epoch = 0;
  private readonly entries = new Map<string, T>();

  constructor(capacity: number) {
    this.capacity = Number.isFinite(capacity) && capacity > 0 ? Math.floor(capacity) : 0;
  }

  get size(): number {
    return this.entries.size;
  }

  getEpoch(): number {
    return this.epoch;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  peek(key: string): T | undefined {
    return this.entries.get(key);
  }

  get(key: string): T | undefined {
    const existing = this.entries.get(key);
    if (existing === undefined && !this.entries.has(key)) {
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, existing as T);
    return existing;
  }

  set(key: string, value: T): void {
    if (this.capacity <= 0) return;
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.capacity) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, value);
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  clear(): void {
    this.epoch += 1;
    this.entries.clear();
  }
}

/**
 * Compute how many blocks to mount synchronously on initial document open.
 */
export function computeInitialBlockRenderCount(
  totalBlocks: number,
  policy: Pick<DocRenderPolicy, 'initialChunkSize'> = DEFAULT_DOC_RENDER_POLICY
): number {
  if (!Number.isFinite(totalBlocks) || totalBlocks <= 0) return 0;
  const total = Math.floor(totalBlocks);
  const initialSize =
    Number.isFinite(policy.initialChunkSize) && policy.initialChunkSize > 0
      ? Math.floor(policy.initialChunkSize)
      : 1;
  return Math.min(total, initialSize);
}

/**
 * Advance progressive block mount limit by one chunk step.
 */
export function computeNextBlockRenderCount(
  currentLimit: number,
  totalBlocks: number,
  policy: Pick<DocRenderPolicy, 'chunkStepSize'> = DEFAULT_DOC_RENDER_POLICY
): number {
  if (!Number.isFinite(totalBlocks) || totalBlocks <= 0) return 0;
  const total = Math.floor(totalBlocks);
  const safeCurrent =
    Number.isFinite(currentLimit) && currentLimit > 0 ? Math.floor(currentLimit) : 0;
  if (safeCurrent >= total) return total;
  const step =
    Number.isFinite(policy.chunkStepSize) && policy.chunkStepSize > 0
      ? Math.floor(policy.chunkStepSize)
      : 1;
  return Math.min(total, safeCurrent + step);
}

/**
 * Expand mounted block limit synchronously past a deep target block ID (e.g. outline or search jump).
 */
export function resolveExpandedBlockRenderCount(
  currentLimit: number,
  blocks: readonly { id: string }[],
  targetBlockId: string | null | undefined,
  buffer: number = 6
): number {
  const safeCurrent =
    Number.isFinite(currentLimit) && currentLimit > 0
      ? Math.min(blocks.length, Math.floor(currentLimit))
      : 0;
  if (!targetBlockId || blocks.length === 0) return safeCurrent;
  const idx = blocks.findIndex((b) => b.id === targetBlockId);
  if (idx === -1) return safeCurrent;
  const safeBuffer = Number.isFinite(buffer) && buffer > 0 ? Math.floor(buffer) : 0;
  return Math.max(safeCurrent, Math.min(blocks.length, idx + 1 + safeBuffer));
}

export interface BacklinkIndexEntry {
  sourcePageId: string;
  targetPageId: string;
  blockId: string;
  blockUpdatedAt: number;
  contextPreview: string;
}

export interface BacklinkIndexResultItem {
  sourcePageId: string;
  sourcePageTitle: string;
  sourcePageIcon?: string;
  sourceUpdatedAt: number;
  blockId: string;
  contextPreview: string;
}

export interface BacklinkIndexState {
  /** sourcePageId -> outgoing backlink edges */
  bySourcePage: Map<string, BacklinkIndexEntry[]>;
  /** targetPageId -> incoming backlink edges keyed by sourcePageId */
  byTargetPage: Map<string, Map<string, BacklinkIndexEntry[]>>;
  /** Set of sourcePageIds already indexed in current epoch */
  indexedPages: Set<string>;
}

const PAGE_LINK_HREF_RE = /#\/page\/([a-zA-Z0-9_-]+)/g;

export function createBacklinkIndexState(): BacklinkIndexState {
  return {
    bySourcePage: new Map(),
    byTargetPage: new Map(),
    indexedPages: new Set(),
  };
}

export function cleanBacklinkContextPreview(
  rawContent: string,
  maxChars: number = DEFAULT_DOC_RENDER_POLICY.backlinkPreviewMaxChars
): string {
  if (!rawContent) return '';
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars) : 0;
  return rawContent
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

export function extractReferencedPageIdsFromContent(content: string): string[] {
  if (!content || !content.includes('#/page/')) return [];
  const targets = new Set<string>();
  PAGE_LINK_HREF_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PAGE_LINK_HREF_RE.exec(content)) !== null) {
    if (match[1]) {
      targets.add(match[1]);
    }
  }
  return Array.from(targets);
}

export function removeBacklinkIndexPage(
  state: BacklinkIndexState,
  sourcePageId: string
): void {
  const prevEdges = state.bySourcePage.get(sourcePageId);
  if (prevEdges) {
    for (const edge of prevEdges) {
      const targetBucket = state.byTargetPage.get(edge.targetPageId);
      if (targetBucket) {
        targetBucket.delete(sourcePageId);
        if (targetBucket.size === 0) {
          state.byTargetPage.delete(edge.targetPageId);
        }
      }
    }
    state.bySourcePage.delete(sourcePageId);
  }
  state.indexedPages.delete(sourcePageId);
}

export function upsertBacklinkIndexPage(
  state: BacklinkIndexState,
  sourcePageId: string,
  blocks: readonly Pick<DocBlock, 'id' | 'content' | 'updatedAt'>[]
): void {
  removeBacklinkIndexPage(state, sourcePageId);
  state.indexedPages.add(sourcePageId);

  const outgoing: BacklinkIndexEntry[] = [];
  for (const block of blocks) {
    if (!block.content || !block.content.includes('#/page/')) continue;
    const targets = extractReferencedPageIdsFromContent(block.content);
    if (targets.length === 0) continue;
    const preview = cleanBacklinkContextPreview(block.content);
    for (const targetPageId of targets) {
      if (targetPageId === sourcePageId) continue;
      const entry: BacklinkIndexEntry = {
        sourcePageId,
        targetPageId,
        blockId: block.id,
        blockUpdatedAt: block.updatedAt || 0,
        contextPreview: preview,
      };
      outgoing.push(entry);
      let targetBucket = state.byTargetPage.get(targetPageId);
      if (!targetBucket) {
        targetBucket = new Map();
        state.byTargetPage.set(targetPageId, targetBucket);
      }
      let list = targetBucket.get(sourcePageId);
      if (!list) {
        list = [];
        targetBucket.set(sourcePageId, list);
      }
      list.push(entry);
    }
  }

  if (outgoing.length > 0) {
    state.bySourcePage.set(sourcePageId, outgoing);
  }
}

export function queryBacklinksFromIndex(
  state: BacklinkIndexState,
  targetPageId: string,
  allPages: readonly DocPage[]
): BacklinkIndexResultItem[] {
  if (!targetPageId || !Array.isArray(allPages) || allPages.length === 0) return [];
  const targetBucket = state.byTargetPage.get(targetPageId);
  if (!targetBucket || targetBucket.size === 0) return [];

  const pageById = new Map<string, DocPage>();
  for (const p of allPages) {
    pageById.set(p.id, p);
  }

  const results: BacklinkIndexResultItem[] = [];
  targetBucket.forEach((entries, sourcePageId) => {
    if (sourcePageId === targetPageId) return;
    const page = pageById.get(sourcePageId);
    if (!page || page.isDeleted) return;
    for (const edge of entries) {
      results.push({
        sourcePageId,
        sourcePageTitle: page.title || '',
        sourcePageIcon: page.icon || '',
        sourceUpdatedAt: page.updatedAt || edge.blockUpdatedAt || 0,
        blockId: edge.blockId,
        contextPreview: edge.contextPreview,
      });
    }
  });

  return results.sort((a, b) => b.sourceUpdatedAt - a.sourceUpdatedAt);
}
