import { DocPage, DocBlock } from '../types/docs.ts';
import {
  createBacklinkIndexState,
  queryBacklinksFromIndex,
  upsertBacklinkIndexPage,
  type BacklinkIndexResultItem,
} from '../utils/docRenderPipeline.ts';
import {
  getCachedDocBlocks,
  subscribeDocBlocksUpdated,
  subscribeDocsCacheInvalidation,
} from './docsDb.ts';

export type BacklinkItem = BacklinkIndexResultItem;

let backlinkIndex = createBacklinkIndexState();

subscribeDocsCacheInvalidation(() => {
  backlinkIndex = createBacklinkIndexState();
});

subscribeDocBlocksUpdated((pageId, blocks) => {
  upsertBacklinkIndexPage(backlinkIndex, pageId, blocks);
});

function ensurePageIndexed(pageId: string): void {
  if (!pageId || backlinkIndex.indexedPages.has(pageId)) return;

  // 若内存已有缓存直接索引，零 JSON.parse 开销
  if (typeof window === 'undefined' || !window.localStorage) {
    const cached = getCachedDocBlocks(pageId);
    upsertBacklinkIndexPage(backlinkIndex, pageId, cached || []);
    return;
  }

  const raw = window.localStorage.getItem(`selfwork_doc_blocks_${pageId}`);
  if (!raw || !raw.includes('#/page/')) {
    // 绝大多数文档不包含双向页面引用：跳过昂贵的 JSON.parse，O(1) 标记已索引
    upsertBacklinkIndexPage(backlinkIndex, pageId, []);
    return;
  }

  try {
    const blocks = JSON.parse(raw) as DocBlock[];
    upsertBacklinkIndexPage(backlinkIndex, pageId, Array.isArray(blocks) ? blocks : []);
  } catch (err) {
    console.warn(`[Backlinks] Failed to index page ${pageId}:`, err);
    backlinkIndex.indexedPages.add(pageId);
  }
}

/**
 * 基于增量倒排索引扫描引用当前页面的反向链接列表
 * - 已索引或无链接特征的文档直接跳过 JSON.parse，避免切页主线程阻塞
 */
export function scanBacklinksForPage(
  targetPageId: string,
  allPages: DocPage[]
): BacklinkItem[] {
  if (!targetPageId || !Array.isArray(allPages)) return [];

  for (const page of allPages) {
    if (page.id === targetPageId || page.isDeleted) continue;
    ensurePageIndexed(page.id);
  }

  return queryBacklinksFromIndex(backlinkIndex, targetPageId, allPages);
}
