/**
 * L2 Focus, Level Folding, Multi-Filter Spotlight, Find & Replace, and Hierarchical Numbering Engine.
 */

import type {
  MindMapFilterCriteria,
  MindMapFloatingNode,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapNumberingConfig,
  MindMapNumberingPattern,
} from '../../types/mindmap.ts';
import { cloneValue } from './treeOps.ts';

export function foldTreeToLevel(root: MindMapNode, targetLevel: number): MindMapNode {
  const clamped = Math.max(1, Math.min(9, Math.floor(targetLevel)));
  const walk = (node: MindMapNode, depth: number): MindMapNode => {
    const hasKids = Boolean(node.children && node.children.length > 0);
    const collapsed = depth === 0 ? false : hasKids ? depth >= clamped : false;
    return {
      ...node,
      collapsed,
      children: node.children?.map((c) => walk(c, depth + 1)),
    };
  };
  return walk(root, 0);
}

export interface BranchFocusResolution {
  displayRoot: MindMapNode;
  breadcrumbs: Array<{ id: string; title: string }>;
  isFocused: boolean;
}

export function resolveBranchFocusSubtree(
  root: MindMapNode,
  focusNodeId: string | null
): BranchFocusResolution {
  if (!focusNodeId || focusNodeId === root.id) {
    return { displayRoot: root, breadcrumbs: [], isFocused: false };
  }

  const path: Array<{ id: string; title: string }> = [];
  let foundNode: MindMapNode | null = null;

  const dfs = (cur: MindMapNode): boolean => {
    path.push({ id: cur.id, title: cur.title || '未命名' });
    if (cur.id === focusNodeId) {
      foundNode = cur;
      return true;
    }
    if (cur.children) {
      for (const c of cur.children) {
        if (dfs(c)) return true;
      }
    }
    path.pop();
    return false;
  };

  if (!dfs(root) || !foundNode) {
    return { displayRoot: root, breadcrumbs: [], isFocused: false };
  }

  const target = foundNode as MindMapNode;
  return {
    displayRoot: { ...target, isRoot: true, collapsed: false },
    breadcrumbs: path,
    isFocused: true,
  };
}

export function countTotalDescendants(node: MindMapNode): number {
  if (!node.children || node.children.length === 0) return 0;
  let total = 0;
  for (const c of node.children) {
    total += 1 + countTotalDescendants(c);
  }
  return total;
}

export function hasActiveFilter(criteria?: MindMapFilterCriteria | null): boolean {
  if (!criteria) return false;
  return Boolean(
    (criteria.markers && criteria.markers.length > 0) ||
      (criteria.labels && criteria.labels.length > 0) ||
      (criteria.taskStatus && criteria.taskStatus.length > 0) ||
      (criteria.priorities && criteria.priorities.length > 0) ||
      criteria.hasNote ||
      criteria.hasLink ||
      criteria.hasTodo ||
      criteria.hasMedia
  );
}

function isNodeTaskOverdue(node: MindMapNode, todayIso: string): boolean {
  if (!node.task?.endDate || node.task.status === 'done') return false;
  return node.task.endDate.slice(0, 10) < todayIso;
}

function matchesFilterNode(
  node: MindMapNode,
  criteria: MindMapFilterCriteria,
  todayIso: string
): boolean {
  if (criteria.markers && criteria.markers.length > 0) {
    const nodeMarkers = node.markers ?? [];
    if (!criteria.markers.some((m) => nodeMarkers.includes(m))) return false;
  }
  if (criteria.labels && criteria.labels.length > 0) {
    const nodeLabels = node.labels ?? [];
    if (!criteria.labels.some((l) => nodeLabels.includes(l))) return false;
  }
  if (criteria.taskStatus && criteria.taskStatus.length > 0) {
    const hit = criteria.taskStatus.some((st) => {
      if (st === 'overdue') return isNodeTaskOverdue(node, todayIso);
      return node.task?.status === st;
    });
    if (!hit) return false;
  }
  if (criteria.priorities && criteria.priorities.length > 0) {
    if (!node.task?.priority || !criteria.priorities.includes(node.task.priority)) {
      return false;
    }
  }
  if (criteria.hasNote && !(node.note && node.note.trim().length > 0)) {
    return false;
  }
  if (
    criteria.hasLink &&
    !((node.link && node.link.trim().length > 0) || Boolean(node.topicLinkId))
  ) {
    return false;
  }
  if (criteria.hasTodo) {
    if (!node.todo) return false;
    if (criteria.hasTodo === 'checked' && !node.todo.checked) return false;
    if (criteria.hasTodo === 'unchecked' && node.todo.checked) return false;
  }
  if (
    criteria.hasMedia &&
    !(node.image || (node.equation && node.equation.trim()) || (node.attachments && node.attachments.length > 0))
  ) {
    return false;
  }
  return true;
}

export interface FilterSpotlightResult {
  active: boolean;
  matchedIds: Set<string>;
  visiblePathIds: Set<string>;
}

export function evaluateFilterSpotlight(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  criteria?: MindMapFilterCriteria | null,
  todayIso = new Date().toISOString().slice(0, 10)
): FilterSpotlightResult {
  const matchedIds = new Set<string>();
  const visiblePathIds = new Set<string>();
  if (!criteria || !hasActiveFilter(criteria)) {
    return { active: false, matchedIds, visiblePathIds };
  }

  const walk = (node: MindMapNode, ancestors: string[]): boolean => {
    const selfHit = matchesFilterNode(node, criteria, todayIso);
    if (selfHit) {
      matchedIds.add(node.id);
      visiblePathIds.add(node.id);
      for (const a of ancestors) visiblePathIds.add(a);
    }
    const nextAnc = [...ancestors, node.id];
    let anyChildHit = selfHit;
    for (const c of node.children ?? []) {
      if (walk(c, nextAnc)) anyChildHit = true;
    }
    for (const s of node.summaries ?? []) {
      if (walk(s.topic, nextAnc)) anyChildHit = true;
    }
    return anyChildHit;
  };

  walk(snapshot.root, []);
  for (const ft of snapshot.floatingTopics) {
    walk(ft.node, []);
  }

  return { active: true, matchedIds, visiblePathIds };
}

export interface FindReplaceResult {
  snapshot: MindMapHistorySnapshot;
  replacedCount: number;
  touchedIds: string[];
}

function replaceTextOccurrences(
  source: string,
  needle: string,
  replacement: string,
  caseSensitive: boolean
): { next: string; count: number } {
  if (!needle) return { next: source, count: 0 };
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
  let count = 0;
  const next = source.replace(regex, () => {
    count += 1;
    return replacement;
  });
  return { next, count };
}

export function findAndReplaceInSnapshot(
  snapshot: MindMapHistorySnapshot,
  query: string,
  replacement: string,
  options: {
    replaceAll?: boolean;
    targetNodeId?: string;
    caseSensitive?: boolean;
    includeNotes?: boolean;
  } = {}
): FindReplaceResult {
  const needle = query;
  if (!needle) {
    return { snapshot, replacedCount: 0, touchedIds: [] };
  }
  const {
    replaceAll = true,
    targetNodeId,
    caseSensitive = false,
    includeNotes = false,
  } = options;

  const next = cloneValue(snapshot);
  let replacedCount = 0;
  const touchedIds: string[] = [];

  const visit = (node: MindMapNode) => {
    if (!replaceAll && replacedCount > 0) return;
    const isTarget = !targetNodeId || node.id === targetNodeId;
    if (isTarget) {
      let touched = false;
      const titleRes = replaceTextOccurrences(node.title, needle, replacement, caseSensitive);
      if (titleRes.count > 0) {
        node.title = titleRes.next;
        replacedCount += titleRes.count;
        touched = true;
      }
      if (includeNotes && node.note) {
        const noteRes = replaceTextOccurrences(node.note, needle, replacement, caseSensitive);
        if (noteRes.count > 0) {
          node.note = noteRes.next;
          replacedCount += noteRes.count;
          touched = true;
        }
      }
      if (touched) touchedIds.push(node.id);
    }
    for (const c of node.children ?? []) visit(c);
    for (const s of node.summaries ?? []) visit(s.topic);
  };

  visit(next.root);
  for (const ft of next.floatingTopics) visit(ft.node);

  return {
    snapshot: replacedCount > 0 ? next : snapshot,
    replacedCount,
    touchedIds,
  };
}

// ==================== Hierarchical Numbering ====================

const ROMAN_TABLE: ReadonlyArray<readonly [number, string]> = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

export function formatNumberIndex(index: number, pattern: MindMapNumberingPattern): string {
  const n = Math.max(1, Math.floor(index));
  if (pattern === 'none') return '';
  if (pattern === 'arabic') return String(n);
  if (pattern === 'upper-alpha' || pattern === 'lower-alpha') {
    let cur = n;
    let out = '';
    const base = pattern === 'upper-alpha' ? 65 : 97;
    while (cur > 0) {
      cur -= 1;
      out = String.fromCharCode(base + (cur % 26)) + out;
      cur = Math.floor(cur / 26);
    }
    return out;
  }
  let rem = Math.min(3999, n);
  let out = '';
  for (const [val, sym] of ROMAN_TABLE) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return out;
}

export function computeNodeNumberingMap(
  root: MindMapNode,
  floatingTopics: MindMapFloatingNode[] = []
): Map<string, string> {
  const out = new Map<string, string>();

  const walk = (
    node: MindMapNode,
    inheritedConfig: MindMapNumberingConfig | null,
    parentChain: string[]
  ) => {
    const localCfg = node.numbering;
    const activeCfgForChildren: MindMapNumberingConfig | null = localCfg
      ? localCfg.pattern === 'none'
        ? null
        : localCfg
      : inheritedConfig?.tiered
      ? inheritedConfig
      : null;

    if (!activeCfgForChildren || !node.children || node.children.length === 0) {
      for (const c of node.children ?? []) {
        walk(c, null, []);
      }
      return;
    }

    const baseChain = localCfg?.startsHere || (localCfg && !inheritedConfig?.tiered) ? [] : parentChain;

    node.children.forEach((child, idx) => {
      const token = formatNumberIndex(idx + 1, activeCfgForChildren.pattern);
      const nextChain = activeCfgForChildren.tiered ? [...baseChain, token] : [token];
      const prefix = activeCfgForChildren.prefix ?? '';
      const suffix = activeCfgForChildren.suffix ?? (nextChain.length === 1 ? '.' : '');
      out.set(child.id, `${prefix}${nextChain.join('.')}${suffix}`);
      walk(child, activeCfgForChildren, nextChain);
    });
  };

  walk(root, null, []);
  for (const ft of floatingTopics) {
    walk(ft.node, null, []);
  }
  return out;
}
