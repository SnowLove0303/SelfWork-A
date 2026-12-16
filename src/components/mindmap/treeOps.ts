import type {
  MindMapBoundary,
  MindMapDocument,
  MindMapFloatingNode,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapRelationship,
  MindMapSummary,
} from '../../types/mindmap.ts';

export type NodeDropPosition = 'before' | 'inside' | 'after';

export interface NodeLookupResult {
  node: MindMapNode;
  parent?: MindMapNode;
  scope: 'root' | 'floating' | 'summary';
  containerId?: string;
  isTreeRoot: boolean;
  isSummaryTopic: boolean;
}

export interface ContiguousSiblingRange {
  parentId: string;
  rangeStart: number;
  rangeEnd: number;
}

export type TreeOpResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

export function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function cloneValue<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function createSnapshotFromDoc(doc: MindMapDocument): MindMapHistorySnapshot {
  return {
    root: cloneValue(doc.root),
    relationships: cloneValue(doc.relationships ?? []),
    floatingTopics: cloneValue(doc.floatingTopics ?? []),
    zones: cloneValue(doc.zones ?? []),
    rootOffset: doc.rootOffset ? { ...doc.rootOffset } : undefined,
  };
}

export function findNodeInTree(
  current: MindMapNode,
  targetId: string,
  parent?: MindMapNode,
  scope: 'root' | 'floating' | 'summary' = 'root',
  containerId?: string
): NodeLookupResult | null {
  if (current.id === targetId) {
    return {
      node: current,
      parent,
      scope,
      containerId,
      isTreeRoot: !parent && scope !== 'summary',
      isSummaryTopic: scope === 'summary' && !parent,
    };
  }
  if (current.children) {
    for (const child of current.children) {
      const hit = findNodeInTree(child, targetId, current, scope, containerId);
      if (hit) return hit;
    }
  }
  if (current.summaries) {
    for (const summary of current.summaries) {
      const hit = findNodeInTree(
        summary.topic,
        targetId,
        undefined,
        'summary',
        summary.id
      );
      if (hit) return hit;
    }
  }
  return null;
}

export function findNodeInSnapshot(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  targetId: string
): NodeLookupResult | null {
  const inMain = findNodeInTree(snapshot.root, targetId, undefined, 'root');
  if (inMain) return inMain;

  for (const ft of snapshot.floatingTopics) {
    const hit = findNodeInTree(ft.node, targetId, undefined, 'floating', ft.id);
    if (hit) return hit;
  }
  return null;
}

export function deepCloneWithNewIds(node: MindMapNode): MindMapNode {
  return {
    ...cloneValue(node),
    id: uid('node'),
    isRoot: undefined,
    children: node.children?.map(deepCloneWithNewIds),
    callouts: node.callouts?.map((c) => ({ ...cloneValue(c), id: uid('cal') })),
    boundaries: node.boundaries?.map((b) => ({ ...cloneValue(b), id: uid('bnd') })),
    summaries: node.summaries?.map((s) => ({
      ...cloneValue(s),
      id: uid('sum'),
      topic: deepCloneWithNewIds(s.topic),
    })),
  };
}

export function findAncestorIdsInTree(
  current: MindMapNode,
  targetId: string,
  trail: string[] = []
): string[] | null {
  if (current.id === targetId) return trail;
  if (current.children) {
    for (const child of current.children) {
      const hit = findAncestorIdsInTree(child, targetId, [...trail, current.id]);
      if (hit) return hit;
    }
  }
  if (current.summaries) {
    for (const summary of current.summaries) {
      const hit = findAncestorIdsInTree(summary.topic, targetId, [
        ...trail,
        current.id,
      ]);
      if (hit) return hit;
    }
  }
  return null;
}

export function findAncestorIdsInSnapshot(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  targetId: string
): string[] | null {
  const main = findAncestorIdsInTree(snapshot.root, targetId);
  if (main) return main;
  for (const ft of snapshot.floatingTopics) {
    const sub = findAncestorIdsInTree(ft.node, targetId);
    if (sub) return sub;
  }
  return null;
}

export function isDescendantNode(ancestor: MindMapNode, targetId: string): boolean {
  if (ancestor.children) {
    for (const c of ancestor.children) {
      if (c.id === targetId || isDescendantNode(c, targetId)) return true;
    }
  }
  if (ancestor.summaries) {
    for (const s of ancestor.summaries) {
      if (s.topic.id === targetId || isDescendantNode(s.topic, targetId)) return true;
    }
  }
  return false;
}

/**
 * 对应 Xmind Snowbrush `wA` 区间归并算法：
 * 仅对普通 Attached 子节点按 parentId 分组并归并连续兄弟索引区间 [rangeStart, rangeEnd]
 */
export function groupContiguousSiblingRanges(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  selectedIds: string[]
): ContiguousSiblingRange[] {
  const byParent = new Map<string, Set<number>>();
  const uniqueIds = Array.from(new Set(selectedIds));

  for (const id of uniqueIds) {
    const found = findNodeInSnapshot(snapshot, id);
    if (!found || !found.parent || found.isTreeRoot || found.isSummaryTopic) continue;
    const children = found.parent.children ?? [];
    const idx = children.findIndex((c) => c.id === id);
    if (idx < 0) continue;
    const set = byParent.get(found.parent.id) ?? new Set<number>();
    set.add(idx);
    byParent.set(found.parent.id, set);
  }

  const ranges: ContiguousSiblingRange[] = [];
  for (const [parentId, indexSet] of byParent.entries()) {
    const sorted = Array.from(indexSet).sort((a, b) => a - b);
    let start = sorted[0];
    let end = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === end + 1) {
        end = sorted[i];
      } else {
        ranges.push({ parentId, rangeStart: start, rangeEnd: end });
        start = sorted[i];
        end = sorted[i];
      }
    }
    ranges.push({ parentId, rangeStart: start, rangeEnd: end });
  }
  return ranges;
}

/**
 * 插入概要 (Summary)：
 * - 拒绝自由主题根节点、概要节点本身
 * - 拒绝同一父节点下完全重复的 [rangeStart, rangeEnd] 区间
 */
export function applyInsertSummary(
  snapshot: MindMapHistorySnapshot,
  selectedIds: string[]
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; createdTopicIds: string[] }> {
  if (selectedIds.length === 0) {
    return { ok: false, reason: 'NO_SELECTION' };
  }

  for (const id of selectedIds) {
    const hit = findNodeInSnapshot(snapshot, id);
    if (!hit) return { ok: false, reason: 'NODE_NOT_FOUND' };
    if (hit.isTreeRoot || hit.isSummaryTopic) {
      return { ok: false, reason: 'UNSUPPORTED_SUMMARY_TARGET' };
    }
  }

  const rawRanges = groupContiguousSiblingRanges(snapshot, selectedIds);
  if (rawRanges.length === 0) {
    return { ok: false, reason: 'NO_CONTIGUOUS_ATTACHED_RANGE' };
  }

  const next = cloneValue(snapshot);
  const createdTopicIds: string[] = [];

  for (const r of rawRanges) {
    const parentHit = findNodeInSnapshot(next, r.parentId);
    if (!parentHit) continue;
    const existing = parentHit.node.summaries ?? [];
    const duplicated = existing.some(
      (s) => s.rangeStart === r.rangeStart && s.rangeEnd === r.rangeEnd
    );
    if (duplicated) continue;

    const topic: MindMapNode = {
      id: uid('sum-topic'),
      title: '概要',
      children: [],
    };
    const summary: MindMapSummary = {
      id: uid('sum'),
      rangeStart: r.rangeStart,
      rangeEnd: r.rangeEnd,
      topic,
    };
    parentHit.node.summaries = [...existing, summary];
    createdTopicIds.push(topic.id);
  }

  if (createdTopicIds.length === 0) {
    return { ok: false, reason: 'DUPLICATE_SUMMARY_RANGE' };
  }

  return { ok: true, value: { snapshot: next, createdTopicIds } };
}

/**
 * 插入外框 (Boundary)：
 * - 普通附属节点：经连续区间归并以 rangeType: 'children' 挂至父节点
 * - 自由主题根或独立概要节点：以 rangeType: 'parent' 挂至自身
 */
export function applyInsertBoundary(
  snapshot: MindMapHistorySnapshot,
  selectedIds: string[]
): TreeOpResult<{
  snapshot: MindMapHistorySnapshot;
  createdBoundaries: Array<{ hostNodeId: string; boundaryId: string }>;
}> {
  if (selectedIds.length === 0) {
    return { ok: false, reason: 'NO_SELECTION' };
  }

  const next = cloneValue(snapshot);
  const createdBoundaries: Array<{ hostNodeId: string; boundaryId: string }> = [];

  // 祖先包含去重：若祖先已被选中，跳过其内部被涵盖的后代，杜绝重叠嵌套外框
  const uniqueSelected = Array.from(new Set(selectedIds));
  const topSelectedIds = uniqueSelected.filter((id) => {
    for (const otherId of uniqueSelected) {
      if (otherId === id) continue;
      const otherHit = findNodeInSnapshot(next, otherId);
      if (otherHit && isDescendantNode(otherHit.node, id)) {
        return false;
      }
    }
    return true;
  });

  const attachedRanges = groupContiguousSiblingRanges(next, topSelectedIds);
  for (const r of attachedRanges) {
    const parentHit = findNodeInSnapshot(next, r.parentId);
    if (!parentHit) continue;
    const existing = parentHit.node.boundaries ?? [];
    const duplicated = existing.some(
      (b) =>
        b.rangeType === 'children' &&
        b.rangeStart === r.rangeStart &&
        b.rangeEnd === r.rangeEnd
    );
    if (duplicated) continue;

    const boundary: MindMapBoundary = {
      id: uid('bnd'),
      rangeType: 'children',
      rangeStart: r.rangeStart,
      rangeEnd: r.rangeEnd,
      shape: 'rounded',
      lineStyle: 'dashed',
      lineWidth: 2,
      dashed: true,
    };
    parentHit.node.boundaries = [...existing, boundary];
    createdBoundaries.push({ hostNodeId: parentHit.node.id, boundaryId: boundary.id });
  }

  for (const id of topSelectedIds) {
    const hit = findNodeInSnapshot(next, id);
    if (!hit) continue;
    if (!hit.isTreeRoot && !hit.isSummaryTopic) continue;

    const existing = hit.node.boundaries ?? [];
    if (existing.some((b) => b.rangeType === 'parent')) continue;
    const boundary: MindMapBoundary = {
      id: uid('bnd'),
      rangeType: 'parent',
      rangeStart: 0,
      rangeEnd: 0,
      shape: 'rounded',
      lineStyle: 'dashed',
      lineWidth: 2,
      dashed: true,
    };
    hit.node.boundaries = [...existing, boundary];
    createdBoundaries.push({ hostNodeId: hit.node.id, boundaryId: boundary.id });
  }

  if (createdBoundaries.length === 0) {
    return { ok: false, reason: 'DUPLICATE_OR_INVALID_BOUNDARY' };
  }

  return { ok: true, value: { snapshot: next, createdBoundaries } };
}

/**
 * 创建关联线 (Relationship)：禁止起点与终点相同
 */
export function applyCreateRelationship(
  snapshot: MindMapHistorySnapshot,
  sourceId: string,
  targetId: string,
  style: 'curve' | 'straight' = 'curve'
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; relationship: MindMapRelationship }> {
  if (!sourceId || !targetId || sourceId === targetId) {
    return { ok: false, reason: 'SELF_OR_EMPTY_RELATIONSHIP' };
  }
  const srcHit = findNodeInSnapshot(snapshot, sourceId);
  const dstHit = findNodeInSnapshot(snapshot, targetId);
  if (!srcHit || !dstHit) {
    return { ok: false, reason: 'ENDPOINT_NOT_FOUND' };
  }

  const next = cloneValue(snapshot);
  const rel: MindMapRelationship = {
    id: uid('rel'),
    sourceId,
    targetId,
    style,
  };
  next.relationships = [...next.relationships, rel];
  return { ok: true, value: { snapshot: next, relationship: rel } };
}

function remapRangesAfterRemoval<T extends { rangeStart: number; rangeEnd: number }>(
  items: T[] | undefined,
  oldLength: number,
  removedIndices: Set<number>
): T[] | undefined {
  if (!items || items.length === 0 || removedIndices.size === 0) return items;
  const oldToNew = new Map<number, number>();
  let nextIdx = 0;
  for (let i = 0; i < oldLength; i++) {
    if (!removedIndices.has(i)) {
      oldToNew.set(i, nextIdx++);
    }
  }
  const remapped: T[] = [];
  for (const item of items) {
    const kept: number[] = [];
    for (let i = item.rangeStart; i <= item.rangeEnd; i++) {
      const mapped = oldToNew.get(i);
      if (mapped !== undefined) kept.push(mapped);
    }
    if (kept.length > 0) {
      remapped.push({
        ...item,
        rangeStart: kept[0],
        rangeEnd: kept[kept.length - 1],
      });
    }
  }
  return remapped;
}

function shiftRangesOnInsert<T extends { rangeStart: number; rangeEnd: number }>(
  items: T[] | undefined,
  insertIndex: number
): T[] | undefined {
  if (!items || items.length === 0) return items;
  return items.map((item) => ({
    ...item,
    rangeStart: item.rangeStart >= insertIndex ? item.rangeStart + 1 : item.rangeStart,
    rangeEnd: item.rangeEnd >= insertIndex ? item.rangeEnd + 1 : item.rangeEnd,
  }));
}

function detachMovableSubtree(
  next: MindMapHistorySnapshot,
  nodeId: string
): TreeOpResult<MindMapNode> {
  const srcHit = findNodeInSnapshot(next, nodeId);
  if (!srcHit) {
    return { ok: false, reason: 'NODE_NOT_FOUND' };
  }
  if (srcHit.isSummaryTopic || (srcHit.isTreeRoot && srcHit.scope !== 'floating')) {
    return { ok: false, reason: 'CANNOT_DRAG_TREE_ROOT' };
  }

  if (srcHit.scope === 'floating' && srcHit.isTreeRoot) {
    const fIdx = next.floatingTopics.findIndex((ft) => ft.id === srcHit.containerId);
    if (fIdx < 0) return { ok: false, reason: 'DETACH_FAILED' };
    const [removed] = next.floatingTopics.splice(fIdx, 1);
    return { ok: true, value: { ...removed.node, isRoot: undefined } };
  }

  if (!srcHit.parent || !srcHit.parent.children) {
    return { ok: false, reason: 'DETACH_FAILED' };
  }

  const oldLen = srcHit.parent.children.length;
  const oldIdx = srcHit.parent.children.findIndex((c) => c.id === nodeId);
  if (oldIdx < 0) return { ok: false, reason: 'DETACH_FAILED' };
  const [detached] = srcHit.parent.children.splice(oldIdx, 1);

  const removedSet = new Set([oldIdx]);
  srcHit.parent.summaries = remapRangesAfterRemoval(srcHit.parent.summaries, oldLen, removedSet);
  if (srcHit.parent.boundaries) {
    const childBnds = srcHit.parent.boundaries.filter((b) => b.rangeType === 'children');
    const parentBnds = srcHit.parent.boundaries.filter((b) => b.rangeType === 'parent');
    srcHit.parent.boundaries = [
      ...parentBnds,
      ...(remapRangesAfterRemoval(childBnds, oldLen, removedSet) ?? []),
    ];
  }

  return { ok: true, value: { ...detached, isRoot: undefined } };
}

function insertSubtreesAtTarget(
  next: MindMapHistorySnapshot,
  subtrees: MindMapNode[],
  targetId: string,
  position: NodeDropPosition
): TreeOpResult<MindMapHistorySnapshot> {
  if (subtrees.length === 0) {
    return { ok: false, reason: 'NO_MOVABLE_NODES' };
  }
  const dst = findNodeInSnapshot(next, targetId);
  if (!dst) return { ok: false, reason: 'TARGET_NOT_FOUND' };

  if (position === 'inside') {
    if (!dst.node.children) dst.node.children = [];
    dst.node.children.push(...subtrees);
    dst.node.collapsed = false;
    return { ok: true, value: next };
  }

  if (!dst.parent || !dst.parent.children) {
    return { ok: false, reason: 'TARGET_PARENT_NOT_FOUND' };
  }
  const siblings = dst.parent.children;
  const targetIdx = siblings.findIndex((c) => c.id === targetId);
  if (targetIdx < 0) return { ok: false, reason: 'TARGET_INDEX_NOT_FOUND' };

  const baseInsertAt = position === 'before' ? targetIdx : targetIdx + 1;
  siblings.splice(baseInsertAt, 0, ...subtrees);
  for (let offset = 0; offset < subtrees.length; offset += 1) {
    const insertAt = baseInsertAt + offset;
    dst.parent.summaries = shiftRangesOnInsert(dst.parent.summaries, insertAt);
    if (dst.parent.boundaries) {
      const childBnds = dst.parent.boundaries.filter((b) => b.rangeType === 'children');
      const parentBnds = dst.parent.boundaries.filter((b) => b.rangeType === 'parent');
      dst.parent.boundaries = [
        ...parentBnds,
        ...(shiftRangesOnInsert(childBnds, insertAt) ?? []),
      ];
    }
  }
  return { ok: true, value: next };
}

/**
 * 过滤并保留顶层可移动选中节点（剔除主根、概要与已被祖先选中的后代节点）
 */
export function filterTopLevelSelectionIds(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  nodeIds: readonly string[],
  options: { allowMainRoot?: boolean } = {}
): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const id of nodeIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const hit = findNodeInSnapshot(snapshot, id);
    if (!hit || hit.isSummaryTopic) continue;
    if (!options.allowMainRoot && hit.isTreeRoot && hit.scope !== 'floating') continue;
    candidates.push(id);
  }
  const eligibleSet = new Set(candidates);
  return candidates.filter((id) => {
    const ancestors = findAncestorIdsInSnapshot(snapshot, id) ?? [];
    return !ancestors.some((aid) => eligibleSet.has(aid));
  });
}

/**
 * 节点拖拽换父/同级重排：
 * - 支持常规分支节点与自由主题根（跨主树/自由主题互相挂载或同级重排）
 * - 拦截主树根节点/概要根拖动、拦截自我与子孙环路
 * - 同步修正来源/目标父节点的 summaries 与 children-type boundaries 索引范围
 */
export function applyReparentOrReorder(
  snapshot: MindMapHistorySnapshot,
  draggedId: string,
  targetId: string,
  position: NodeDropPosition
): TreeOpResult<MindMapHistorySnapshot> {
  return applyBatchReparentOrReorder(snapshot, [draggedId], targetId, position);
}

/**
 * 批量多选节点拖拽换父/同级重排（支持常规分支与自由主题混合批量迁入目标位置）
 */
export function applyBatchReparentOrReorder(
  snapshot: MindMapHistorySnapshot,
  draggedIds: readonly string[],
  targetId: string,
  position: NodeDropPosition
): TreeOpResult<MindMapHistorySnapshot> {
  const topIds = filterTopLevelSelectionIds(snapshot, draggedIds);
  if (topIds.length === 0) {
    const first = draggedIds[0] ? findNodeInSnapshot(snapshot, draggedIds[0]) : null;
    if (!first) return { ok: false, reason: 'NODE_NOT_FOUND' };
    return { ok: false, reason: 'CANNOT_DRAG_TREE_ROOT' };
  }
  if (topIds.includes(targetId)) {
    return { ok: false, reason: 'CANNOT_DROP_ON_SELF' };
  }

  const targetHit = findNodeInSnapshot(snapshot, targetId);
  if (!targetHit) {
    return { ok: false, reason: 'NODE_NOT_FOUND' };
  }
  if (position !== 'inside' && (targetHit.isTreeRoot || targetHit.isSummaryTopic)) {
    return { ok: false, reason: 'CANNOT_INSERT_SIBLING_AT_ROOT' };
  }

  for (const id of topIds) {
    const hit = findNodeInSnapshot(snapshot, id);
    if (!hit) return { ok: false, reason: 'NODE_NOT_FOUND' };
    if (isDescendantNode(hit.node, targetId)) {
      return { ok: false, reason: 'CYCLE_DETECTED' };
    }
  }

  const next = cloneValue(snapshot);
  const detachedList: MindMapNode[] = [];
  for (const id of topIds) {
    const detachedRes = detachMovableSubtree(next, id);
    if (!detachedRes.ok) return detachedRes;
    detachedList.push(detachedRes.value);
  }

  return insertSubtreesAtTarget(next, detachedList, targetId, position);
}

/**
 * 将主树或自由子树下的分支节点脱离为画布上的独立自由主题（Xmind 式反向拆离）
 */
export function applyDetachToFloatingTopic(
  snapshot: MindMapHistorySnapshot,
  nodeId: string,
  coords: { x: number; y: number }
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; floatingId: string }> {
  const hit = findNodeInSnapshot(snapshot, nodeId);
  if (!hit) return { ok: false, reason: 'NODE_NOT_FOUND' };
  if (hit.isSummaryTopic || hit.isTreeRoot || !hit.parent) {
    return { ok: false, reason: 'CANNOT_DETACH_ROOT_TO_FLOATING' };
  }

  const next = cloneValue(snapshot);
  const detachedRes = detachMovableSubtree(next, nodeId);
  if (!detachedRes.ok) return detachedRes;

  const floatingId = uid('flt');
  next.floatingTopics.push({
    id: floatingId,
    x: Math.round(coords.x),
    y: Math.round(coords.y),
    node: detachedRes.value,
  });
  return { ok: true, value: { snapshot: next, floatingId } };
}

/**
 * 提取选中的顶层子树用于剪贴板复制/剪切
 */
export function extractSubtreesForClipboard(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  nodeIds: readonly string[]
): { subtrees: MindMapNode[]; movableSourceIds: string[] } {
  const topIds = filterTopLevelSelectionIds(snapshot, nodeIds, { allowMainRoot: true });
  const subtrees: MindMapNode[] = [];
  const movableSourceIds: string[] = [];
  for (const id of topIds) {
    const hit = findNodeInSnapshot(snapshot, id);
    if (!hit) continue;
    const cloned = cloneValue(hit.node);
    cloned.isRoot = undefined;
    subtrees.push(cloned);
    if (!(hit.isTreeRoot && hit.scope === 'root')) {
      movableSourceIds.push(id);
    }
  }
  return { subtrees, movableSourceIds };
}

/**
 * 将剪贴板子树粘贴为目标节点的子主题（或在无选中时粘贴为自由主题）
 */
export function applyPasteSubtrees(
  snapshot: MindMapHistorySnapshot,
  targetId: string | null,
  subtrees: readonly MindMapNode[],
  options: {
    preserveIdsIfUnused?: boolean;
    floatingOrigin?: { x: number; y: number };
  } = {}
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; insertedIds: string[] }> {
  if (!subtrees || subtrees.length === 0) {
    return { ok: false, reason: 'EMPTY_CLIPBOARD' };
  }
  const next = cloneValue(snapshot);
  const existingIds = collectAllNodeIds(next);

  const subtreeHasCollision = (node: MindMapNode): boolean => {
    if (existingIds.has(node.id)) return true;
    if ((node.children ?? []).some(subtreeHasCollision)) return true;
    return (node.summaries ?? []).some((s) => subtreeHasCollision(s.topic));
  };

  const materialized: MindMapNode[] = subtrees.map((sub) => {
    const shouldReuseIds = Boolean(options.preserveIdsIfUnused) && !subtreeHasCollision(sub);
    const item = shouldReuseIds ? { ...cloneValue(sub), isRoot: undefined } : deepCloneWithNewIds(sub);
    const registerIds = (n: MindMapNode) => {
      existingIds.add(n.id);
      n.children?.forEach(registerIds);
      n.summaries?.forEach((s) => registerIds(s.topic));
    };
    registerIds(item);
    return item;
  });

  if (targetId) {
    const dst = findNodeInSnapshot(next, targetId);
    if (!dst || dst.isSummaryTopic) {
      return { ok: false, reason: 'TARGET_NOT_FOUND' };
    }
    const insertedRes = insertSubtreesAtTarget(next, materialized, targetId, 'inside');
    if (!insertedRes.ok) return insertedRes;
    return {
      ok: true,
      value: { snapshot: insertedRes.value, insertedIds: materialized.map((m) => m.id) },
    };
  }

  const origin = options.floatingOrigin ?? { x: 240, y: 180 };
  materialized.forEach((item, idx) => {
    next.floatingTopics.push({
      id: uid('flt'),
      x: Math.round(origin.x + idx * 24),
      y: Math.round(origin.y + idx * 72),
      node: item,
    });
  });
  return {
    ok: true,
    value: { snapshot: next, insertedIds: materialized.map((m) => m.id) },
  };
}

export interface MoveTargetOption {
  id: string;
  title: string;
  pathLabel: string;
  scope: 'root' | 'floating';
  depth: number;
}

/**
 * 枚举某组待移动节点的合法挂载目标（自动剔除自身与后代以防成环）
 */
export function collectMoveTargetOptions(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  draggedIds: readonly string[],
  labels: { untitledFallback?: string; floatingGroupLabel?: string } = {}
): MoveTargetOption[] {
  const untitledLabel = labels.untitledFallback ?? '';
  const floatingLabel = labels.floatingGroupLabel ?? '';
  const excludedSet = new Set<string>();
  const markSubtree = (node: MindMapNode) => {
    excludedSet.add(node.id);
    node.children?.forEach(markSubtree);
    node.summaries?.forEach((s) => markSubtree(s.topic));
  };
  for (const id of draggedIds) {
    const hit = findNodeInSnapshot(snapshot, id);
    if (hit) markSubtree(hit.node);
  }

  const out: MoveTargetOption[] = [];
  const walk = (
    node: MindMapNode,
    trail: string[],
    scope: 'root' | 'floating',
    depth: number
  ) => {
    if (excludedSet.has(node.id)) return;
    const cleanTitle = node.title.trim() || untitledLabel || node.id;
    const nextTrail = [...trail, cleanTitle];
    out.push({
      id: node.id,
      title: cleanTitle,
      pathLabel: nextTrail.join(' / '),
      scope,
      depth,
    });
    for (const child of node.children ?? []) {
      walk(child, nextTrail, scope, depth + 1);
    }
  };

  walk(snapshot.root, [], 'root', 0);
  const floatPrefix = floatingLabel ? [floatingLabel] : [];
  for (const ft of snapshot.floatingTopics) {
    walk(ft.node, floatPrefix, 'floating', 0);
  }
  return out;
}

/**
 * 从文档整树结构汇总后代 To-Do 完成情况 (done / total)
 */
export function countDescendantTodos(node: MindMapNode): { done: number; total: number } {
  let done = 0;
  let total = 0;
  const walk = (cur: MindMapNode) => {
    if (cur.todo) {
      total += 1;
      if (cur.todo.checked) done += 1;
    }
    cur.children?.forEach(walk);
  };
  node.children?.forEach(walk);
  return { done, total };
}

/**
 * 清理指定节点被删除后失效的关联线，并过滤掉悬空节点
 */
export function collectAllNodeIds(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>
): Set<string> {
  const ids = new Set<string>();
  const walk = (node: MindMapNode) => {
    ids.add(node.id);
    node.children?.forEach(walk);
    node.summaries?.forEach((s) => walk(s.topic));
  };
  walk(snapshot.root);
  for (const ft of snapshot.floatingTopics) walk(ft.node);
  return ids;
}

export function pruneOrphanedReferences(snapshot: MindMapHistorySnapshot): MindMapHistorySnapshot {
  const validIds = collectAllNodeIds(snapshot);
  const cleanTopicLinks = (node: MindMapNode) => {
    if (node.topicLinkId && !validIds.has(node.topicLinkId)) {
      node.topicLinkId = undefined;
    }
    node.children?.forEach(cleanTopicLinks);
    node.summaries?.forEach((s) => cleanTopicLinks(s.topic));
  };
  cleanTopicLinks(snapshot.root);
  for (const ft of snapshot.floatingTopics) cleanTopicLinks(ft.node);

  const filtered = snapshot.relationships.filter(
    (r) => validIds.has(r.sourceId) && validIds.has(r.targetId) && r.sourceId !== r.targetId
  );
  return { ...snapshot, relationships: filtered };
}

export const pruneOrphanedRelationships = pruneOrphanedReferences;

/**
 * 删除节点（支持普通子树节点、SummaryTopic 与 FloatingRoot）：
 * - 同步重算或裁剪受影响的 summaries 与 children-type boundaries 索引
 * - 清理失效的 relationships 与悬空 topicLinkId
 */
export function applyDeleteNodes(
  snapshot: MindMapHistorySnapshot,
  nodeIds: string[]
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; nextSelectedId: string }> {
  const toDelete = new Set(nodeIds.filter((id) => id !== snapshot.root.id));
  if (toDelete.size === 0) {
    return { ok: false, reason: 'CANNOT_DELETE_MAIN_ROOT' };
  }

  const next = cloneValue(snapshot);
  let fallbackSelected = next.root.id;

  const pruneChildren = (parent: MindMapNode) => {
    if (parent.children) {
      const oldLen = parent.children.length;
      const removedIndices = new Set<number>();
      const kept: MindMapNode[] = [];
      for (let idx = 0; idx < parent.children.length; idx++) {
        const child = parent.children[idx];
        if (toDelete.has(child.id)) {
          fallbackSelected = parent.id;
          removedIndices.add(idx);
          continue;
        }
        pruneChildren(child);
        kept.push(child);
      }
      parent.children = kept;
      if (removedIndices.size > 0) {
        parent.summaries = remapRangesAfterRemoval(parent.summaries, oldLen, removedIndices);
        if (parent.boundaries) {
          const childBnds = parent.boundaries.filter((b) => b.rangeType === 'children');
          const parentBnds = parent.boundaries.filter((b) => b.rangeType === 'parent');
          parent.boundaries = [
            ...parentBnds,
            ...(remapRangesAfterRemoval(childBnds, oldLen, removedIndices) ?? []),
          ];
        }
      }
    }
    if (parent.summaries) {
      parent.summaries = parent.summaries.filter((s) => {
        if (toDelete.has(s.topic.id)) {
          fallbackSelected = parent.id;
          return false;
        }
        pruneChildren(s.topic);
        return true;
      });
    }
  };

  pruneChildren(next.root);

  const nextFloating: MindMapFloatingNode[] = [];
  for (const ft of next.floatingTopics) {
    if (toDelete.has(ft.node.id)) {
      continue;
    }
    pruneChildren(ft.node);
    nextFloating.push(ft);
  }
  next.floatingTopics = nextFloating;

  return {
    ok: true,
    value: {
      snapshot: pruneOrphanedReferences(next),
      nextSelectedId: fallbackSelected,
    },
  };
}

/**
 * 在选中节点的上方插入同级主题 (Shift+Enter)
 * 自动平移受影响的 children-type boundaries 与 summaries 区间
 */
export function applyInsertTopicBefore(
  snapshot: MindMapHistorySnapshot,
  nodeId: string,
  title = '分支主题'
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; createdNodeId: string }> {
  const next = cloneValue(snapshot);
  const hit = findNodeInSnapshot(next, nodeId);
  if (!hit || !hit.parent || hit.isTreeRoot || hit.isSummaryTopic) {
    return { ok: false, reason: 'CANNOT_INSERT_SIBLING_BEFORE_ROOT' };
  }
  const siblings = hit.parent.children ?? [];
  const idx = siblings.findIndex((c) => c.id === nodeId);
  if (idx < 0) return { ok: false, reason: 'NODE_NOT_IN_PARENT_CHILDREN' };

  const newNode: MindMapNode = { id: uid('node'), title };
  siblings.splice(idx, 0, newNode);
  hit.parent.children = siblings;

  for (const s of hit.parent.summaries ?? []) {
    if (s.rangeStart >= idx) s.rangeStart += 1;
    if (s.rangeEnd >= idx) s.rangeEnd += 1;
  }
  for (const b of hit.parent.boundaries ?? []) {
    if (b.rangeType === 'children') {
      if (b.rangeStart >= idx) b.rangeStart += 1;
      if (b.rangeEnd >= idx) b.rangeEnd += 1;
    }
  }

  return { ok: true, value: { snapshot: next, createdNodeId: newNode.id } };
}

/**
 * 插入父主题 (Ctrl+Shift+P)：将单个节点或同父连续同级节点包入新建父主题下
 */
export function applyInsertParentTopic(
  snapshot: MindMapHistorySnapshot,
  nodeIds: string[],
  title = '父主题'
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; createdNodeId: string }> {
  if (!nodeIds || nodeIds.length === 0) {
    return { ok: false, reason: 'EMPTY_SELECTION' };
  }
  const ranges = groupContiguousSiblingRanges(snapshot, nodeIds);
  if (ranges.length !== 1) {
    return { ok: false, reason: 'REQUIRES_SINGLE_CONTIGUOUS_SIBLING_RANGE' };
  }
  const range = ranges[0];
  const next = cloneValue(snapshot);
  const parentHit = findNodeInSnapshot(next, range.parentId);
  if (!parentHit || !parentHit.node.children) {
    return { ok: false, reason: 'PARENT_NOT_FOUND' };
  }

  const siblings = parentHit.node.children;
  const spanCount = range.rangeEnd - range.rangeStart + 1;
  const wrapped = siblings.slice(range.rangeStart, range.rangeEnd + 1);
  if (wrapped.some((n) => n.isRoot)) {
    return { ok: false, reason: 'CANNOT_WRAP_ROOT' };
  }

  const wrapper: MindMapNode = {
    id: uid('node'),
    title,
    children: wrapped,
  };
  siblings.splice(range.rangeStart, spanCount, wrapper);

  const delta = spanCount - 1;
  if (delta > 0) {
    for (const s of parentHit.node.summaries ?? []) {
      if (s.rangeStart > range.rangeEnd) s.rangeStart -= delta;
      else if (s.rangeStart >= range.rangeStart) s.rangeStart = range.rangeStart;
      if (s.rangeEnd > range.rangeEnd) s.rangeEnd -= delta;
      else if (s.rangeEnd >= range.rangeStart) s.rangeEnd = range.rangeStart;
    }
    for (const b of parentHit.node.boundaries ?? []) {
      if (b.rangeType === 'children') {
        if (b.rangeStart > range.rangeEnd) b.rangeStart -= delta;
        else if (b.rangeStart >= range.rangeStart) b.rangeStart = range.rangeStart;
        if (b.rangeEnd > range.rangeEnd) b.rangeEnd -= delta;
        else if (b.rangeEnd >= range.rangeStart) b.rangeEnd = range.rangeStart;
      }
    }
  }

  return { ok: true, value: { snapshot: next, createdNodeId: wrapper.id } };
}

/**
 * 仅保留纯文本：清除节点的样式、标记、标签、备注、待办、任务、图片、公式与附件
 */
export function applyKeepTextOnly(
  snapshot: MindMapHistorySnapshot,
  nodeIds: string[]
): TreeOpResult<MindMapHistorySnapshot> {
  if (!nodeIds || nodeIds.length === 0) {
    return { ok: false, reason: 'EMPTY_SELECTION' };
  }
  const next = cloneValue(snapshot);
  let touched = 0;
  for (const id of nodeIds) {
    const hit = findNodeInSnapshot(next, id);
    if (!hit) continue;
    hit.node.style = undefined;
    hit.node.markers = undefined;
    hit.node.labels = undefined;
    hit.node.note = undefined;
    hit.node.todo = undefined;
    hit.node.task = undefined;
    hit.node.image = undefined;
    hit.node.equation = undefined;
    hit.node.attachments = undefined;
    hit.node.link = undefined;
    hit.node.topicLinkId = undefined;
    touched += 1;
  }
  if (touched === 0) return { ok: false, reason: 'NO_MATCHING_NODES' };
  return { ok: true, value: next };
}

/**
 * 文本大小写转换 (upper / lower / capitalize)
 */
export function applyTopicTextTransform(
  snapshot: MindMapHistorySnapshot,
  nodeIds: string[],
  mode: 'upper' | 'lower' | 'capitalize'
): TreeOpResult<MindMapHistorySnapshot> {
  if (!nodeIds || nodeIds.length === 0) {
    return { ok: false, reason: 'EMPTY_SELECTION' };
  }
  const next = cloneValue(snapshot);
  let touched = 0;
  for (const id of nodeIds) {
    const hit = findNodeInSnapshot(next, id);
    if (!hit) continue;
    const raw = hit.node.title;
    if (mode === 'upper') hit.node.title = raw.toUpperCase();
    else if (mode === 'lower') hit.node.title = raw.toLowerCase();
    else hit.node.title = raw.replace(/\b([a-z])/g, (m) => m.toUpperCase());
    touched += 1;
  }
  if (touched === 0) return { ok: false, reason: 'NO_MATCHING_NODES' };
  return { ok: true, value: next };
}
