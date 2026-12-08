/**
 * L2 Editable Bidirectional Outliner Engine.
 * Operates directly on MindMapHistorySnapshot so Outliner and Map share 1:1 state and undo stack.
 */

import type { MindMapHistorySnapshot, MindMapNode } from '../../types/mindmap.ts';
import { cloneValue, findNodeInSnapshot, type TreeOpResult, uid } from './treeOps.ts';

export interface OutlinerRow {
  node: MindMapNode;
  depth: number;
  parentId: string | null;
  indexInParent: number;
  siblingCount: number;
  hasChildren: boolean;
  collapsed: boolean;
}

export function flattenTreeForOutliner(
  root: MindMapNode,
  searchQuery = ''
): OutlinerRow[] {
  const rows: OutlinerRow[] = [];
  const needle = searchQuery.trim().toLowerCase();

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
    const collapsed = needle ? false : Boolean(node.collapsed);
    rows.push({
      node,
      depth,
      parentId,
      indexInParent,
      siblingCount,
      hasChildren: kids.length > 0,
      collapsed,
    });
    if (!collapsed) {
      kids.forEach((child, idx) => walk(child, depth + 1, node.id, idx, kids.length));
    }
  };

  walk(root, 0, null, 0, 1);
  return rows;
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
  if (hit.isTreeRoot || !hit.parent) {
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
