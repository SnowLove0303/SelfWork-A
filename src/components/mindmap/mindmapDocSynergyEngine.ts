/**
 * L2 Pure MindMap-Document Synergy Engine (Zero React/DOM/DB dependencies, zero UI prose literals).
 *
 * Owns deterministic link keying, table-driven block content summarization, subtree deletion
 * impact detection, read-only parent child-outline preview & opt-in draft conversion,
 * responsive split-pane geometry, and undo/redo link reconciliation.
 */

import type { BlockType, DocBlock, DocPage } from '../../types/docs.ts';
import type { MindMapHistorySnapshot, MindMapNode } from '../../types/mindmap.ts';
import { collectAllNodeIds } from './treeOps.ts';

export type MindMapDocLinkStatus = 'active' | 'orphaned';

export const SPLIT_RATIO_MIN = 0.25;
export const SPLIT_RATIO_MAX = 0.78;
export const DEFAULT_SPLIT_MAP_RATIO = 0.6;

export interface MindMapDocLinkRecord {
  id: string;
  mindmapDocId: string;
  sheetId: string;
  nodeId: string;
  docPageId: string;
  status: MindMapDocLinkStatus;
  wordCount: number;
  preview: string;
  createdAt: number;
  updatedAt: number;
}

export interface DocBlocksContentSummary {
  hasMeaningfulContent: boolean;
  hasRichArtifact: boolean;
  wordCount: number;
  charCount: number;
  preview: string;
}

export interface AffectedBoundDocItem {
  nodeId: string;
  nodeTitle: string;
  docPageId: string;
  wordCount: number;
  preview: string;
  isDirectTarget: boolean;
}

export interface ChildOutlinePreviewEntry {
  nodeId: string;
  title: string;
  depth: number;
  hasChildren: boolean;
}

export interface SplitPaneLayoutInput {
  containerWidth: number;
  preferredMapRatio?: number;
  minMapPx?: number;
  minDocPx?: number;
  dividerPx?: number;
}

export interface SplitPaneLayoutResult {
  splitAllowed: boolean;
  mapWidthPx: number;
  docWidthPx: number;
  effectiveMapRatio: number;
}

export function buildMindMapNodeLinkKey(
  mindmapDocId: string,
  sheetId: string,
  nodeId: string
): string {
  return `${mindmapDocId}::${sheetId}::${nodeId}`;
}

/**
 * Deterministic, collision-resistant page ID derived purely from the canonical
 * `(mindmapDocId, sheetId, nodeId)` tuple so an unbound virtual draft DocPage
 * seamlessly transitions into a persisted DocPage without changing React `key`
 * or unmounting the editor.
 */
export function buildDeterministicNodeDocPageId(
  mindmapDocId: string,
  sheetId: string,
  nodeId: string,
  generation = 0
): string {
  const baseKey = buildMindMapNodeLinkKey(mindmapDocId, sheetId, nodeId);
  const input = generation > 0 ? `${baseKey}::gen:${generation}` : baseKey;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `page_mm_${hex1}${hex2}`;
}

export function clampSplitMapRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_MAP_RATIO;
  return Math.max(SPLIT_RATIO_MIN, Math.min(SPLIT_RATIO_MAX, ratio));
}

function normalizePlainText(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripInlineHtml(raw: string): string {
  return normalizePlainText(
    raw
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
  );
}

function countMixedWords(text: string): number {
  const clean = normalizePlainText(text);
  if (!clean) return 0;
  const cjk = clean.match(/[\u3400-\u9FFF\uF900-\uFAFF]/g)?.length ?? 0;
  const nonCjk = clean
    .replace(/[\u3400-\u9FFF\uF900-\uFAFF]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return cjk + nonCjk;
}

interface BlockPropertyExtraction {
  snippets: string[];
  hasRichArtifact: boolean;
}

type BlockPropertyExtractor = (props: Record<string, unknown>) => BlockPropertyExtraction;

const BLOCK_PROPERTY_EXTRACTORS: Partial<Record<BlockType, BlockPropertyExtractor>> = {
  code: (props) => {
    const codeText = typeof props.code === 'string' ? normalizePlainText(props.code) : '';
    return { snippets: codeText ? [codeText] : [], hasRichArtifact: false };
  },
  toggle: (props) => {
    const rawChildren = props.children;
    if (typeof rawChildren === 'string') {
      const clean = stripInlineHtml(rawChildren);
      return { snippets: clean ? [clean] : [], hasRichArtifact: false };
    }
    if (Array.isArray(rawChildren)) {
      const out: string[] = [];
      for (const item of rawChildren) {
        if (typeof item === 'string') {
          const t = stripInlineHtml(item);
          if (t) out.push(t);
        } else if (item && typeof item === 'object' && 'content' in item) {
          const t = stripInlineHtml(String((item as { content?: unknown }).content ?? ''));
          if (t) out.push(t);
        }
      }
      return { snippets: out, hasRichArtifact: false };
    }
    return { snippets: [], hasRichArtifact: false };
  },
  table: (props) => {
    if (!Array.isArray(props.rows)) return { snippets: [], hasRichArtifact: false };
    const cellTexts: string[] = [];
    for (const row of props.rows as unknown[]) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        const t = stripInlineHtml(String(cell ?? ''));
        if (t) cellTexts.push(t);
      }
    }
    return {
      snippets: cellTexts.length > 0 ? [cellTexts.join(' ')] : [],
      hasRichArtifact: cellTexts.length > 0,
    };
  },
  math: (props) => {
    const latex = typeof props.latex === 'string' ? normalizePlainText(props.latex) : '';
    return { snippets: latex ? [latex] : [], hasRichArtifact: Boolean(latex) };
  },
  image: (props) => {
    const url =
      (typeof props.url === 'string' && props.url.trim()) ||
      (typeof props.src === 'string' && props.src.trim()) ||
      '';
    return { snippets: [], hasRichArtifact: Boolean(url) };
  },
  media: (props) => {
    const url =
      (typeof props.url === 'string' && props.url.trim()) ||
      (typeof props.src === 'string' && props.src.trim()) ||
      '';
    const title = typeof props.title === 'string' ? normalizePlainText(props.title) : '';
    return { snippets: title ? [title] : [], hasRichArtifact: Boolean(url) };
  },
  mindmap: (props) => {
    if (!props.root) return { snippets: [], hasRichArtifact: false };
    const title = typeof props.title === 'string' ? normalizePlainText(props.title) : '';
    return { snippets: title ? [title] : [], hasRichArtifact: true };
  },
  columns: (props) => {
    if (!Array.isArray(props.columns)) return { snippets: [], hasRichArtifact: false };
    const out: string[] = [];
    for (const col of props.columns as Array<{ content?: unknown }>) {
      const t = stripInlineHtml(String(col?.content ?? ''));
      if (t) out.push(t);
    }
    return { snippets: out, hasRichArtifact: false };
  },
  synced: (props) => {
    const syncId = typeof props.syncId === 'string' ? props.syncId.trim() : '';
    const title = typeof props.title === 'string' ? normalizePlainText(props.title) : '';
    return { snippets: title ? [title] : [], hasRichArtifact: Boolean(syncId) };
  },
};

const PLAIN_TEXT_BLOCK_TYPES = new Set<BlockType>(['code', 'math']);

/**
 * Summarizes real user-authored content across all block types without mistaking
 * empty placeholder paragraphs or zero-width spaces for meaningful content.
 */
export function summarizeDocBlocksContent(
  blocks: readonly DocBlock[] | null | undefined,
  maxPreviewLength = 72
): DocBlocksContentSummary {
  if (!blocks || blocks.length === 0) {
    return {
      hasMeaningfulContent: false,
      hasRichArtifact: false,
      wordCount: 0,
      charCount: 0,
      preview: '',
    };
  }

  const snippets: string[] = [];
  let hasRichArtifact = false;

  for (const block of blocks) {
    const rawContent = block.content || '';
    const cleanText = PLAIN_TEXT_BLOCK_TYPES.has(block.blockType)
      ? normalizePlainText(rawContent)
      : stripInlineHtml(rawContent);
    if (cleanText) {
      snippets.push(cleanText);
    }

    const props = block.properties;
    if (!props || typeof props !== 'object') continue;

    const extractor = BLOCK_PROPERTY_EXTRACTORS[block.blockType];
    if (extractor) {
      const extracted = extractor(props as Record<string, unknown>);
      if (extracted.hasRichArtifact) hasRichArtifact = true;
      for (const s of extracted.snippets) {
        snippets.push(s);
      }
    }
  }

  const joined = normalizePlainText(snippets.join(' '));
  const charCount = joined.replace(/\s+/g, '').length;
  const wordCount = countMixedWords(joined);
  const hasMeaningfulContent = wordCount > 0 || hasRichArtifact;
  const limit = Math.max(8, Math.round(maxPreviewLength));
  const preview = joined
    ? joined.length > limit
      ? `${joined.slice(0, limit)}…`
      : joined
    : '';

  return {
    hasMeaningfulContent,
    hasRichArtifact,
    wordCount: hasMeaningfulContent ? Math.max(1, wordCount) : 0,
    charCount,
    preview,
  };
}

function collectNodeAndDescendants(node: MindMapNode, out: Set<string>): void {
  out.add(node.id);
  if (node.children) {
    for (const child of node.children) {
      collectNodeAndDescendants(child, out);
    }
  }
  if (node.summaries) {
    for (const sum of node.summaries) {
      collectNodeAndDescendants(sum.topic, out);
    }
  }
}

function buildNodeLookup(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>
): Map<string, MindMapNode> {
  const map = new Map<string, MindMapNode>();
  const walk = (node: MindMapNode) => {
    map.set(node.id, node);
    node.children?.forEach(walk);
    node.summaries?.forEach((s) => walk(s.topic));
  };
  walk(snapshot.root);
  for (const ft of snapshot.floatingTopics) {
    walk(ft.node);
  }
  return map;
}

function collectSubtreeIdsFromLookup(
  nodeMap: ReadonlyMap<string, MindMapNode>,
  rootId: string,
  targetNodeIds: readonly string[]
): string[] {
  const collected = new Set<string>();
  for (const id of targetNodeIds) {
    if (id === rootId) continue;
    const node = nodeMap.get(id);
    if (node) {
      collectNodeAndDescendants(node, collected);
    }
  }
  return Array.from(collected);
}

/**
 * Collects every node ID (including all descendants & summary topics) removed when
 * deleting `targetNodeIds`. Skips the main root node because root cannot be deleted.
 */
export function collectSubtreeNodeIds(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  targetNodeIds: readonly string[]
): string[] {
  const nodeMap = buildNodeLookup(snapshot);
  return collectSubtreeIdsFromLookup(nodeMap, snapshot.root.id, targetNodeIds);
}

/**
 * Identifies all active non-empty bound documents affected by deleting `targetNodeIds`
 * (including any descendants & summary topics inside deleted parent subtrees).
 */
export function findBoundDocsAffectedByNodeDeletion(
  targetNodeIds: readonly string[],
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  linksByNodeId: ReadonlyMap<string, MindMapDocLinkRecord>
): AffectedBoundDocItem[] {
  const directSet = new Set(targetNodeIds);
  const nodeMap = buildNodeLookup(snapshot);
  const subtreeIds = collectSubtreeIdsFromLookup(nodeMap, snapshot.root.id, targetNodeIds);
  if (subtreeIds.length === 0) return [];

  const affected: AffectedBoundDocItem[] = [];

  for (const nodeId of subtreeIds) {
    const link = linksByNodeId.get(nodeId);
    if (!link || link.status !== 'active') continue;
    const hasContent = link.wordCount > 0 || normalizePlainText(link.preview).length > 0;
    if (!hasContent) continue;
    const node = nodeMap.get(nodeId);
    affected.push({
      nodeId,
      nodeTitle: node?.title ?? '',
      docPageId: link.docPageId,
      wordCount: link.wordCount,
      preview: link.preview,
      isDirectTarget: directSet.has(nodeId),
    });
  }

  return affected;
}

/**
 * Builds a read-only descendant outline preview for a parent node whose own document
 * has not been authored yet. Never mutates the MindMap or persists automatically.
 */
export function buildParentChildOutlinePreview(
  node: MindMapNode,
  maxDepth = 3
): ChildOutlinePreviewEntry[] {
  const out: ChildOutlinePreviewEntry[] = [];
  const walk = (children: readonly MindMapNode[] | undefined, depth: number) => {
    if (!children || depth > maxDepth) return;
    for (const child of children) {
      const hasChildren = Boolean(child.children && child.children.length > 0);
      out.push({
        nodeId: child.id,
        title: child.title ?? '',
        depth,
        hasChildren,
      });
      if (hasChildren && depth < maxDepth) {
        walk(child.children, depth + 1);
      }
    }
  };
  walk(node.children, 1);
  return out;
}

const OUTLINE_DEPTH_BLOCK_TYPES: readonly BlockType[] = ['h2', 'h3', 'bullet'];

/**
 * Explicit opt-in conversion: turns a parent node's child outline into editable
 * DocBlock draft blocks when the user clicks copy-outline-to-draft.
 */
export function buildDocBlocksFromChildOutline(
  pageId: string,
  node: MindMapNode,
  now = Date.now(),
  makeBlockId: (index: number) => string = (idx) => `blk_${now}_${idx}`
): DocBlock[] {
  const entries = buildParentChildOutlinePreview(node, 3);
  if (entries.length === 0) {
    return [
      {
        id: makeBlockId(0),
        pageId,
        blockType: 'p',
        content: '',
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      },
    ];
  }
  return entries.map((entry, idx) => ({
    id: makeBlockId(idx),
    pageId,
    blockType:
      OUTLINE_DEPTH_BLOCK_TYPES[Math.min(entry.depth - 1, OUTLINE_DEPTH_BLOCK_TYPES.length - 1)] ??
      'bullet',
    content: entry.title,
    sortOrder: idx + 1,
    createdAt: now,
    updatedAt: now,
  }));
}

/**
 * Pure responsive split-pane projection math: guarantees minimum pane widths and
 * deterministic narrow-screen auto-degradation.
 */
export function computeSplitPaneLayout(input: SplitPaneLayoutInput): SplitPaneLayoutResult {
  const containerWidth = Number.isFinite(input.containerWidth)
    ? Math.max(0, input.containerWidth)
    : 0;
  const minMapPx = Math.max(0, input.minMapPx ?? 360);
  const minDocPx = Math.max(0, input.minDocPx ?? 380);
  const dividerPx = Math.max(0, input.dividerPx ?? 8);
  const preferredRatio =
    typeof input.preferredMapRatio === 'number'
      ? clampSplitMapRatio(input.preferredMapRatio)
      : DEFAULT_SPLIT_MAP_RATIO;

  const usableWidth = containerWidth - dividerPx;
  if (usableWidth < minMapPx + minDocPx) {
    return {
      splitAllowed: false,
      mapWidthPx: containerWidth,
      docWidthPx: containerWidth,
      effectiveMapRatio: preferredRatio,
    };
  }

  const rawMap = Math.round(usableWidth * preferredRatio);
  const mapWidthPx = Math.max(minMapPx, Math.min(usableWidth - minDocPx, rawMap));
  const docWidthPx = usableWidth - mapWidthPx;
  return {
    splitAllowed: true,
    mapWidthPx,
    docWidthPx,
    effectiveMapRatio: usableWidth > 0 ? mapWidthPx / usableWidth : preferredRatio,
  };
}

/**
 * Reconciles link statuses against the live MindMap snapshot:
 * - Node present in snapshot -> 'active' (auto-restores orphaned links on Ctrl+Z undo!)
 * - Node absent from snapshot -> 'orphaned' (never physically deletes the bound DocPage)
 */
export function reconcileLinksWithSnapshot(
  links: readonly MindMapDocLinkRecord[],
  sheetId: string,
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  now = Date.now()
): {
  reconciled: MindMapDocLinkRecord[];
  changed: MindMapDocLinkRecord[];
} {
  const liveIds = collectAllNodeIds(snapshot);
  const reconciled: MindMapDocLinkRecord[] = [];
  const changed: MindMapDocLinkRecord[] = [];

  for (const link of links) {
    if (link.sheetId !== sheetId) {
      reconciled.push(link);
      continue;
    }
    const desiredStatus: MindMapDocLinkStatus = liveIds.has(link.nodeId) ? 'active' : 'orphaned';
    if (link.status !== desiredStatus) {
      const updated: MindMapDocLinkRecord = {
        ...link,
        status: desiredStatus,
        updatedAt: now,
      };
      reconciled.push(updated);
      changed.push(updated);
    } else {
      reconciled.push(link);
    }
  }

  return { reconciled, changed };
}

export interface MindMapLinkedPageGroup {
  groupKey: string;
  mindmapDocId: string | null;
  mindmapTitle: string;
  pages: DocPage[];
  latestUpdatedAt: number;
}

/**
 * Pure grouping primitive: groups MindMap-linked DocPages by immutable `mindmapDocId`
 * (falling back cleanly when legacy metadata is missing), ordered by latest activity.
 * Contains zero UI copy literals; callers format empty `mindmapTitle` at the presentation layer.
 */
export function groupMindMapLinkedPages(
  pages: readonly DocPage[]
): MindMapLinkedPageGroup[] {
  const byKey = new Map<string, MindMapLinkedPageGroup>();

  for (const page of pages) {
    if (page.isDeleted) continue;
    const src = page.properties?.mindmapSource;
    const docId = typeof src?.mindmapDocId === 'string' && src.mindmapDocId.trim()
      ? src.mindmapDocId.trim()
      : null;
    const rawTitle = typeof src?.mindmapTitle === 'string' ? src.mindmapTitle.trim() : '';
    const groupKey = docId
      ? `doc:${docId}`
      : rawTitle
      ? `title:${rawTitle}`
      : '__unassigned__';

    const existing = byKey.get(groupKey);
    if (existing) {
      existing.pages.push(page);
      if (page.updatedAt > existing.latestUpdatedAt) {
        existing.latestUpdatedAt = page.updatedAt;
        if (rawTitle) existing.mindmapTitle = rawTitle;
      } else if (!existing.mindmapTitle && rawTitle) {
        existing.mindmapTitle = rawTitle;
      }
    } else {
      byKey.set(groupKey, {
        groupKey,
        mindmapDocId: docId,
        mindmapTitle: rawTitle,
        pages: [page],
        latestUpdatedAt: page.updatedAt,
      });
    }
  }

  const groups = Array.from(byKey.values());
  for (const g of groups) {
    g.pages.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  groups.sort((a, b) => b.latestUpdatedAt - a.latestUpdatedAt);
  return groups;
}
