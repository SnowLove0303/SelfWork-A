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
import {
  DEFAULT_NUMBERING_GAP,
  MAX_NUMBERING_GAP,
  MIN_NUMBERING_GAP,
  NUMBERING_PATTERN_SPECS,
} from './themeCatalog.ts';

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

const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;
const CHINESE_UNITS = ['', '十', '百', '千'] as const;

const NUMBERING_SPEC_MAP = new Map(NUMBERING_PATTERN_SPECS.map((s) => [s.id, s]));

function formatChineseNumeral(n: number): string {
  if (n <= 0) return CHINESE_DIGITS[0];
  if (n > 9999) return String(n);
  if (n < 10) return CHINESE_DIGITS[n];
  if (n < 20) return n === 10 ? '十' : `十${CHINESE_DIGITS[n % 10]}`;
  const digits = String(n).split('').map(Number);
  const len = digits.length;
  let out = '';
  let zeroPending = false;
  for (let i = 0; i < len; i += 1) {
    const d = digits[i];
    const unit = CHINESE_UNITS[len - 1 - i];
    if (d === 0) {
      zeroPending = true;
    } else {
      if (zeroPending) {
        out += CHINESE_DIGITS[0];
        zeroPending = false;
      }
      out += `${CHINESE_DIGITS[d]}${unit}`;
    }
  }
  return out;
}

function formatCircledNumeral(n: number): string {
  if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCharCode(0x32b1 + n - 36);
  return `(${n})`;
}

export function clampNumberingGap(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_NUMBERING_GAP;
  return Math.max(MIN_NUMBERING_GAP, Math.min(MAX_NUMBERING_GAP, Math.round(raw)));
}

/**
 * Pure L2 SSOT proportional numbering badge font size resolver.
 * Scales smoothly with topic title font size and adds an optical boost for enclosed
 * Unicode circled numerals (①..㊿) whose inner glyph sits inside a ring.
 */
export function resolveNumberingFontSize(titleFontSize: number, label?: string): number {
  const base = Number.isFinite(titleFontSize) && titleFontSize > 0 ? titleFontSize : 12;
  const isCircled = Boolean(label && /^[\u2460-\u2473\u3251-\u325f\u32b1-\u32bf]/.test(label));
  const ratio = isCircled ? 1.06 : 0.94;
  return Math.max(11, Math.round(base * ratio * 2) / 2);
}

function formatChainToken(index: number, pattern: MindMapNumberingPattern): string {
  if (pattern === 'none' || !Number.isFinite(index)) return '';
  const n = Math.floor(index);
  if (n < 1) return '';
  if (pattern === 'arabic' || pattern === 'paren-arabic') return String(n);
  if (pattern === 'chinese') return formatChineseNumeral(n);
  if (pattern === 'circled') return formatCircledNumeral(n);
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

export function formatNumberIndex(index: number, pattern: MindMapNumberingPattern): string {
  const token = formatChainToken(index, pattern);
  if (!token) return '';
  const wrapper = NUMBERING_SPEC_MAP.get(pattern)?.tieredWrapper;
  return wrapper ? `${wrapper[0]}${token}${wrapper[1]}` : token;
}

export interface NodeNumberingEntry {
  label: string;
  gap: number;
  ownerNodeId: string;
}

export function computeNodeNumberingEntryMap(
  root: MindMapNode,
  floatingTopics: MindMapFloatingNode[] = []
): Map<string, NodeNumberingEntry> {
  const out = new Map<string, NodeNumberingEntry>();

  const walk = (
    node: MindMapNode,
    inheritedConfig: MindMapNumberingConfig | null,
    inheritedOwnerId: string | null,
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
    const activeOwnerId = localCfg
      ? localCfg.pattern === 'none'
        ? null
        : node.id
      : inheritedConfig?.tiered
      ? inheritedOwnerId
      : null;

    if (!activeCfgForChildren || !activeOwnerId || !node.children || node.children.length === 0) {
      for (const c of node.children ?? []) {
        walk(c, null, null, []);
      }
      return;
    }

    const patternChanged = Boolean(
      localCfg && inheritedConfig && localCfg.pattern !== inheritedConfig.pattern
    );
    const baseChain =
      localCfg?.startsHere || patternChanged || (localCfg && !inheritedConfig?.tiered)
        ? []
        : parentChain;
    const spec = NUMBERING_SPEC_MAP.get(activeCfgForChildren.pattern);
    const gap = clampNumberingGap(activeCfgForChildren.gap);

    node.children.forEach((child, idx) => {
      const token = formatChainToken(idx + 1, activeCfgForChildren.pattern);
      const nextChain = activeCfgForChildren.tiered ? [...baseChain, token] : [token];
      const joined = nextChain.join('.');
      const core = spec?.tieredWrapper
        ? `${spec.tieredWrapper[0]}${joined}${spec.tieredWrapper[1]}`
        : joined;
      const prefix = activeCfgForChildren.prefix ?? '';
      const defaultSuffix = nextChain.length === 1 ? (spec?.singleSuffix ?? '.') : '';
      const suffix = activeCfgForChildren.suffix ?? defaultSuffix;
      out.set(child.id, {
        label: `${prefix}${core}${suffix}`,
        gap,
        ownerNodeId: activeOwnerId,
      });
      walk(child, activeCfgForChildren, activeOwnerId, nextChain);
    });
  };

  walk(root, null, null, []);
  for (const ft of floatingTopics) {
    walk(ft.node, null, null, []);
  }
  return out;
}

export function computeNodeNumberingMap(
  root: MindMapNode,
  floatingTopics: MindMapFloatingNode[] = []
): Map<string, string> {
  const entries = computeNodeNumberingEntryMap(root, floatingTopics);
  const out = new Map<string, string>();
  for (const [id, entry] of entries.entries()) {
    out.set(id, entry.label);
  }
  return out;
}
