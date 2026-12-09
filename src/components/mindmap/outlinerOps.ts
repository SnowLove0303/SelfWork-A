/**
 * L2 Editable Bidirectional Outliner Engine.
 * Operates directly on MindMapHistorySnapshot so Outliner and Map share 1:1 state and undo stack.
 */

import type {
  MindMapFloatingNode,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapZone,
} from '../../types/mindmap.ts';
import { isRectInsideZone } from './canvasTools.ts';
import { cloneValue, findNodeInSnapshot, type TreeOpResult, uid } from './treeOps.ts';

export interface OutlinerRow {
  node: MindMapNode;
  depth: number;
  parentId: string | null;
  indexInParent: number;
  siblingCount: number;
  hasChildren: boolean;
  descendantCount: number;
  collapsed: boolean;
  treeKind?: 'main' | 'floating';
  floatingId?: string;
  zoneId?: string;
  zoneTitle?: string;
}

function countDescendants(node: MindMapNode): number {
  let total = 0;
  for (const child of node.children ?? []) {
    total += 1 + countDescendants(child);
  }
  return total;
}

/**
 * Collect IDs of every non-leaf ancestor node (all parent levels above leaf nodes)
 * across the main tree and optional floating topics.
 */
export function collectCollapsibleNodeIds(
  root: MindMapNode,
  floatingTopics: readonly MindMapFloatingNode[] = [],
  options: { includeRoot?: boolean } = {}
): string[] {
  const includeRoot = options.includeRoot ?? true;
  const ids: string[] = [];
  const walk = (node: MindMapNode, depth: number) => {
    const kids = node.children ?? [];
    if (kids.length > 0) {
      if (depth > 0 || includeRoot) {
        ids.push(node.id);
      }
      for (const child of kids) {
        walk(child, depth + 1);
      }
    }
  };
  walk(root, 0);
  for (const ft of floatingTopics) {
    walk(ft.node, 0);
  }
  return ids;
}

export interface DocumentOutlineGroup {
  id: string;
  kind: 'main' | 'zone' | 'floating';
  label: string;
  zoneId?: string;
  zoneColor?: string;
  rows: OutlinerRow[];
}

export function flattenTreeForOutliner(
  root: MindMapNode,
  searchQuery = '',
  isNodeCollapsed?: (node: MindMapNode) => boolean
): OutlinerRow[] {
  const rows: OutlinerRow[] = [];
  const needle = searchQuery.trim().toLowerCase();
  const checkCollapsed = isNodeCollapsed ?? ((n: MindMapNode) => Boolean(n.collapsed));

  const matchesSelfOrDescendant = (node: MindMapNode): boolean => {
    if (!needle) return true;
    if (node.title.toLowerCase().includes(needle)) return true;
    if (node.note && node.note.toLowerCase().includes(needle)) return true;
    if ((node.labels ?? []).some((l) => l.toLowerCase().includes(needle))) return true;
    return (node.children ?? []).some(matchesSelfOrDescendant);
  };

  const walk = (
    node: MindMapNode,
    depth: number,
    parentId: string | null,
    indexInParent: number,
    siblingCount: number
  ) => {
    if (needle && !matchesSelfOrDescendant(node)) return;
    const kids = node.children ?? [];
    const hasChildren = kids.length > 0;
    const collapsed = needle || !hasChildren ? false : Boolean(checkCollapsed(node));
    rows.push({
      node,
      depth,
      parentId,
      indexInParent,
      siblingCount,
      hasChildren,
      descendantCount: hasChildren ? countDescendants(node) : 0,
      collapsed,
    });
    if (!collapsed) {
      kids.forEach((child, idx) => walk(child, depth + 1, node.id, idx, kids.length));
    }
  };

  walk(root, 0, null, 0, 1);
  return rows;
}

/**
 * 构建全画布统一大纲分组：
 * - 主导图中心主题位于 depth = 0
 * - 每个自由主题及其分支以 depth = 0 平级呈现：
 *   - 若几何中心位于某分区框内，归入该分区组（kind = 'zone'）
 *   - 其余未归属分区的自由主题归入独立「自由主题」组（kind = 'floating'）
 * - 空分组自动隐藏，避免界面冗余噪音
 */
export function buildDocumentOutlineGroups(params: {
  root: MindMapNode;
  floatingTopics?: MindMapFloatingNode[];
  zones?: MindMapZone[];
  searchQuery?: string;
  isNodeCollapsed?: (node: MindMapNode) => boolean;
  resolveFloatingRect?: (ft: MindMapFloatingNode) => {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}): DocumentOutlineGroup[] {
  const {
    root,
    floatingTopics = [],
    zones = [],
    searchQuery = '',
    isNodeCollapsed,
    resolveFloatingRect,
  } = params;
  const groups: DocumentOutlineGroup[] = [];

  const mainRows = flattenTreeForOutliner(root, searchQuery, isNodeCollapsed).map((r) => ({
    ...r,
    treeKind: 'main' as const,
  }));
  if (mainRows.length > 0 || !searchQuery.trim()) {
    groups.push({
      id: 'outline-group-main',
      kind: 'main',
      label: '中心主题',
      rows: mainRows,
    });
  }

  if (floatingTopics.length === 0) return groups;

  const zoneBuckets = new Map<string, OutlinerRow[]>();
  const unzonedRows: OutlinerRow[] = [];

  const findEnclosingZone = (ft: MindMapFloatingNode): MindMapZone | null => {
    if (zones.length === 0) return null;
    const rect = resolveFloatingRect
      ? resolveFloatingRect(ft)
      : { x: ft.x, y: ft.y, width: 120, height: 36 };
    const hits = zones.filter((z) => isRectInsideZone(rect, z));
    if (hits.length === 0) return null;
    // Prefer innermost (smallest area) zone, tie-break by highest zIndex
    hits.sort((a, b) => {
      const areaDiff = a.width * a.height - b.width * b.height;
      if (Math.abs(areaDiff) > 1) return areaDiff;
      return (b.zIndex ?? 0) - (a.zIndex ?? 0);
    });
    return hits[0];
  };

  for (const ft of floatingTopics) {
    const enclosing = findEnclosingZone(ft);
    const ftRows = flattenTreeForOutliner(ft.node, searchQuery, isNodeCollapsed).map((r) => ({
      ...r,
      treeKind: 'floating' as const,
      floatingId: ft.id,
      zoneId: enclosing?.id,
      zoneTitle: enclosing?.title || (enclosing ? '分区' : undefined),
    }));
    if (ftRows.length === 0) continue;
    if (enclosing) {
      const list = zoneBuckets.get(enclosing.id) ?? [];
      list.push(...ftRows);
      zoneBuckets.set(enclosing.id, list);
    } else {
      unzonedRows.push(...ftRows);
    }
  }

  for (const z of zones) {
    const zRows = zoneBuckets.get(z.id);
    if (zRows && zRows.length > 0) {
      groups.push({
        id: `outline-group-zone-${z.id}`,
        kind: 'zone',
        label: z.title?.trim() || '分区',
        zoneId: z.id,
        zoneColor: z.color,
        rows: zRows,
      });
    }
  }

  if (unzonedRows.length > 0) {
    groups.push({
      id: 'outline-group-floating',
      kind: 'floating',
      label: '自由主题',
      rows: unzonedRows,
    });
  }

  return groups;
}

export function applyOutlinerIndent(
  snapshot: MindMapHistorySnapshot,
  nodeId: string
): TreeOpResult<MindMapHistorySnapshot> {
  const next = cloneValue(snapshot);
  const hit = findNodeInSnapshot(next, nodeId);
  if (!hit || !hit.parent || hit.isTreeRoot || hit.isSummaryTopic) {
    return { ok: false, reason: 'CANNOT_INDENT_ROOT' };
  }
  const siblings = hit.parent.children ?? [];
  const idx = siblings.findIndex((c) => c.id === nodeId);
  if (idx <= 0) {
    return { ok: false, reason: 'NO_PREVIOUS_SIBLING_TO_INDENT_UNDER' };
  }
  const prevSibling = siblings[idx - 1];
  const [moved] = siblings.splice(idx, 1);
  if (!prevSibling.children) prevSibling.children = [];
  prevSibling.collapsed = false;
  prevSibling.children.push(moved);
  return { ok: true, value: next };
}

export function applyOutlinerOutdent(
  snapshot: MindMapHistorySnapshot,
  nodeId: string
): TreeOpResult<MindMapHistorySnapshot> {
  const next = cloneValue(snapshot);
  const hit = findNodeInSnapshot(next, nodeId);
  if (!hit || !hit.parent || hit.isTreeRoot || hit.isSummaryTopic) {
    return { ok: false, reason: 'CANNOT_OUTDENT_ROOT' };
  }
  const parentHit = findNodeInSnapshot(next, hit.parent.id);
  if (!parentHit || !parentHit.parent) {
    return { ok: false, reason: 'ALREADY_AT_TOP_BRANCH_LEVEL' };
  }
  const grandChildren = parentHit.parent.children ?? [];
  const parentIdx = grandChildren.findIndex((c) => c.id === hit.parent!.id);
  if (parentIdx < 0) return { ok: false, reason: 'GRANDPARENT_LINK_MISSING' };

  const siblings = hit.parent.children ?? [];
  const idx = siblings.findIndex((c) => c.id === nodeId);
  if (idx < 0) return { ok: false, reason: 'NODE_NOT_FOUND' };

  const [moved] = siblings.splice(idx, 1);
  grandChildren.splice(parentIdx + 1, 0, moved);
  return { ok: true, value: next };
}

export function applyOutlinerAddNext(
  snapshot: MindMapHistorySnapshot,
  nodeId: string,
  title = '新主题'
): TreeOpResult<{ snapshot: MindMapHistorySnapshot; createdNodeId: string }> {
  const next = cloneValue(snapshot);
  const hit = findNodeInSnapshot(next, nodeId);
  if (!hit) return { ok: false, reason: 'NODE_NOT_FOUND' };

  const newNode: MindMapNode = { id: uid('node'), title };
  if (hit.scope === 'floating' && hit.containerId && hit.isTreeRoot) {
    const fIdx = next.floatingTopics.findIndex((f) => f.id === hit.containerId);
    const src = fIdx >= 0 ? next.floatingTopics[fIdx] : null;
    const peerFloat: MindMapFloatingNode = {
      id: uid('flt'),
      x: src ? src.x : 420,
      y: src ? src.y + 72 : 260,
      node: { id: newNode.id, title: title === '新主题' ? '自由主题' : title, children: [] },
    };
    if (fIdx >= 0) next.floatingTopics.splice(fIdx + 1, 0, peerFloat);
    else next.floatingTopics.push(peerFloat);
  } else if (hit.isTreeRoot || !hit.parent) {
    if (!hit.node.children) hit.node.children = [];
    hit.node.collapsed = false;
    hit.node.children.unshift(newNode);
  } else {
    const siblings = hit.parent.children ?? [];
    const idx = siblings.findIndex((c) => c.id === nodeId);
    siblings.splice(idx + 1, 0, newNode);
    hit.parent.children = siblings;
  }
  return { ok: true, value: { snapshot: next, createdNodeId: newNode.id } };
}
