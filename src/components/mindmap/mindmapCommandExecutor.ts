/**
 * L2 Pure MindMap Atomic Batch Command Executor, Topology Analyzer, Sorter, Balancer & Diff Engine.
 * Shared 1:1 across Desktop UI, Rust Local HTTP API bridge, and selfwork-mcp Server.
 * Zero I/O, zero silent catch, strictly immutable (original inputs are never mutated).
 */

import type {
  MindMapBoundary,
  MindMapCallout,
  MindMapColorThemePreset,
  MindMapDocument,
  MindMapFloatingNode,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapRelationship,
  MindMapSheet,
  MindMapStorageData,
  MindMapSummary,
  MindMapZone,
} from '../../types/mindmap.ts';
import {
  DEFAULT_PARTITION_ID,
  INITIAL_MINDMAP,
  MINDMAP_COLOR_THEMES,
} from '../../types/mindmap.ts';
import type {
  MindMapBatchOp,
  MindMapDiffReport,
  MindMapHealthReport,
  MindMapNodeSelector,
  MindMapSheetDesignPatch,
  MindMapSortCriterion,
  MindMapSubtreeSeed,
} from '../../types/mindmapCapability.ts';
import {
  alignRectItems,
  applyZoneZOrder,
  computeZoneFitRect,
  distributeRectItems,
} from './canvasTools.ts';
import {
  getActiveSheet,
  MINDMAP_MARKER_CATEGORIES,
  MINDMAP_TEMPLATES,
  normalizeDocumentSheets,
  syncActiveSheetToDocFields,
} from './catalogs.ts';
import { validateBatchOps } from './capabilityGraphEngine.ts';
import {
  clampNumberingGap,
  computeNodeNumberingEntryMap,
  findAndReplaceInSnapshot,
  foldTreeToLevel,
} from './focusAndFilter.ts';
import { calculateFullDocumentLayout } from './layout.ts';
import {
  applyBatchMutateLabels,
  applyBatchNodeNumbering,
  applyBatchToggleMarker,
  applyBatchToggleTodo,
} from './multiSelectEngine.ts';
import { applyOutlinerIndent, applyOutlinerOutdent } from './outlinerOps.ts';
import {
  applyBatchNodeStyle,
  applyNumberingToSiblings,
  applyResetNodeStyles,
  getNodeRole,
  type MindMapNodeRole,
} from './styleEngine.ts';
import { MINDMAP_SKELETON_PRESETS } from './themeCatalog.ts';
import {
  applyInsertParentTopic,
  applyInsertTopicBefore,
  applyKeepTextOnly,
  applyReparentOrReorder,
  cloneValue,
  deepCloneWithNewIds,
  findNodeInSnapshot,
} from './treeOps.ts';

const cloneDeep = cloneValue;

let seqCounter = 0;
function makeId(prefix: string): string {
  seqCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${seqCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function hydrateSubtreeSeed(seed: MindMapSubtreeSeed, createdIds: string[]): MindMapNode {
  const id = seed.id?.trim() || makeId('node');
  createdIds.push(id);
  const node: MindMapNode = {
    id,
    title: typeof seed.title === 'string' && seed.title.trim() ? seed.title : '新主题',
  };
  if (seed.note !== undefined) node.note = seed.note;
  if (seed.sticker !== undefined) node.sticker = seed.sticker;
  if (seed.labels && seed.labels.length > 0) node.labels = [...seed.labels];
  if (seed.markers && seed.markers.length > 0) node.markers = [...seed.markers];
  if (seed.link !== undefined) node.link = seed.link;
  if (seed.localPath !== undefined) node.localPath = seed.localPath;
  if (seed.equation !== undefined) node.equation = seed.equation;
  if (seed.todo) node.todo = { checked: Boolean(seed.todo.checked) };
  if (seed.task) node.task = { ...seed.task };
  if (seed.style) node.style = { ...seed.style };
  if (seed.structure) node.structure = seed.structure;
  if (seed.numbering) {
    node.numbering = {
      ...seed.numbering,
      gap: clampNumberingGap(seed.numbering.gap),
    };
  }
  if (seed.collapsed) node.collapsed = true;
  if (seed.children && seed.children.length > 0) {
    node.children = seed.children.map((c) => hydrateSubtreeSeed(c, createdIds));
  }
  return node;
}

function sheetToSnapshot(sheet: MindMapSheet): MindMapHistorySnapshot {
  return {
    root: cloneDeep(sheet.root),
    relationships: cloneDeep(sheet.relationships ?? []),
    floatingTopics: cloneDeep(sheet.floatingTopics ?? []),
    zones: cloneDeep(sheet.zones ?? []),
    rootOffset: sheet.rootOffset ? { ...sheet.rootOffset } : undefined,
  };
}

function applySnapshotToSheet(sheet: MindMapSheet, snap: MindMapHistorySnapshot): MindMapSheet {
  return {
    ...sheet,
    root: snap.root,
    relationships: snap.relationships,
    floatingTopics: snap.floatingTopics,
    zones: snap.zones,
    rootOffset: snap.rootOffset,
  };
}

export function countSubtreeNodes(node: MindMapNode): number {
  let count = 1;
  for (const c of node.children ?? []) count += countSubtreeNodes(c);
  for (const s of node.summaries ?? []) count += countSubtreeNodes(s.topic);
  return count;
}

export function stripHeavyNodePayload(node: MindMapNode, maxDepth?: number, depth = 0): Record<string, unknown> {
  const out: Record<string, unknown> = {
    id: node.id,
    title: node.title,
  };
  if (node.isRoot) out.isRoot = true;
  if (node.collapsed) out.collapsed = true;
  if (node.structure) out.structure = node.structure;
  if (node.numbering) out.numbering = node.numbering;
  if (node.style && Object.keys(node.style).length > 0) out.style = node.style;
  if (node.markers && node.markers.length > 0) out.markers = node.markers;
  if (node.labels && node.labels.length > 0) out.labels = node.labels;
  if (node.note) out.note = node.note;
  if (node.sticker) out.sticker = node.sticker;
  if (node.link) out.link = node.link;
  if (node.localPath) out.localPath = node.localPath;
  if (node.topicLinkId) out.topicLinkId = node.topicLinkId;
  if (node.crossSheetLink) out.crossSheetLink = node.crossSheetLink;
  if (node.equation) out.equation = node.equation;
  if (node.todo) out.todo = node.todo;
  if (node.task) out.task = node.task;
  if (node.attachments && node.attachments.length > 0) out.attachments = node.attachments;
  if (node.image) {
    out.image = {
      hasImage: true,
      width: node.image.width,
      height: node.image.height,
      name: node.image.name,
      rotation: node.image.rotation,
    };
  }
  if (node.callouts && node.callouts.length > 0) out.callouts = node.callouts;
  if (node.boundaries && node.boundaries.length > 0) out.boundaries = node.boundaries;
  if (node.summaries && node.summaries.length > 0) {
    out.summaries = node.summaries.map((s) => ({
      ...s,
      topic: stripHeavyNodePayload(s.topic, maxDepth, depth + 1),
    }));
  }
  if (node.children && node.children.length > 0) {
    if (maxDepth !== undefined && depth >= maxDepth) {
      out.truncatedChildCount = node.children.length;
    } else {
      out.children = node.children.map((c) => stripHeavyNodePayload(c, maxDepth, depth + 1));
    }
  }
  return out;
}

export function renderCompactOutline(
  sheet: MindMapSheet,
  options: { maxDepth?: number } = {}
): string {
  const numMap = computeNodeNumberingEntryMap(sheet.root, sheet.floatingTopics ?? []);
  const lines: string[] = [];
  const walk = (node: MindMapNode, depth: number) => {
    if (options.maxDepth !== undefined && depth > options.maxDepth) return;
    const indent = '  '.repeat(depth);
    const num = numMap.get(node.id)?.label;
    const badges: string[] = [];
    if (node.todo) badges.push(node.todo.checked ? '[x]' : '[ ]');
    if (node.task?.priority) badges.push(`P${node.task.priority}`);
    if (node.task?.status) badges.push(`task:${node.task.status}`);
    if (node.markers && node.markers.length > 0) badges.push(`markers:${node.markers.join(',')}`);
    if (node.labels && node.labels.length > 0) badges.push(`#${node.labels.join(' #')}`);
    if (node.sticker) badges.push(`sticker:${node.sticker}`);
    if (node.note) badges.push('hasNote');
    if (node.image) badges.push('hasImage');
    if (node.equation) badges.push('hasEq');
    if (node.boundaries && node.boundaries.length > 0) badges.push(`boundaries:${node.boundaries.length}`);
    if (node.summaries && node.summaries.length > 0) badges.push(`summaries:${node.summaries.length}`);
    if (node.callouts && node.callouts.length > 0) badges.push(`callouts:${node.callouts.length}`);
    const titleSafe = node.title.replace(/\r?\n/g, ' ↵ ');
    const badgeStr = badges.length > 0 ? ` {${badges.join(' | ')}}` : '';
    lines.push(`${indent}- ${num ? `${num} ` : ''}${titleSafe} [${node.id}]${badgeStr}`);
    for (const c of node.children ?? []) walk(c, depth + 1);
  };
  walk(sheet.root, 0);
  if (sheet.floatingTopics && sheet.floatingTopics.length > 0) {
    lines.push('');
    lines.push('Floating Topics:');
    for (const ft of sheet.floatingTopics) {
      lines.push(`  @(${Math.round(ft.x)},${Math.round(ft.y)}) [${ft.id}]`);
      walk(ft.node, 1);
    }
  }
  if (sheet.relationships && sheet.relationships.length > 0) {
    lines.push('');
    lines.push('Relationships:');
    for (const r of sheet.relationships) {
      lines.push(`  - [${r.id}] ${r.sourceId} -> ${r.targetId}${r.label ? ` (${r.label})` : ''}`);
    }
  }
  if (sheet.zones && sheet.zones.length > 0) {
    lines.push('');
    lines.push('Zones:');
    for (const z of sheet.zones) {
      lines.push(`  - [${z.id}] ${z.title || '分区'} (${Math.round(z.x)},${Math.round(z.y)} ${Math.round(z.width)}x${Math.round(z.height)})`);
    }
  }
  return lines.join('\n');
}

export function resolveSemanticNodeSelector(
  sheet: MindMapSheet,
  selector: MindMapNodeSelector
): string[] {
  const matched = new Set<string>();
  const depthFilter =
    selector.depth === undefined
      ? null
      : new Set(Array.isArray(selector.depth) ? selector.depth : [selector.depth]);
  const roleFilter = selector.role ? new Set<MindMapNodeRole>(selector.role) : null;
  const idFilter = selector.nodeIds ? new Set(selector.nodeIds) : null;
  const titleNeedle = selector.titleContains?.trim().toLowerCase();

  const collectDesc = (n: MindMapNode) => {
    matched.add(n.id);
    for (const c of n.children ?? []) collectDesc(c);
  };

  const visit = (
    node: MindMapNode,
    depth: number,
    flags: { isRoot: boolean; isFloatingRoot: boolean; isSummaryTopic: boolean }
  ) => {
    const role = getNodeRole({ depth, ...flags });
    let ok = true;
    if (idFilter && !idFilter.has(node.id)) ok = false;
    if (ok && depthFilter && !depthFilter.has(depth)) ok = false;
    if (ok && roleFilter && !roleFilter.has(role)) ok = false;
    if (ok && selector.label && !(node.labels ?? []).includes(selector.label)) ok = false;
    if (ok && selector.hasMarker && !(node.markers ?? []).includes(selector.hasMarker)) ok = false;
    if (ok && titleNeedle && !node.title.toLowerCase().includes(titleNeedle)) ok = false;
    if (ok && selector.hasTodo) {
      if (selector.hasTodo === 'any' && !node.todo) ok = false;
      if (selector.hasTodo === 'checked' && !node.todo?.checked) ok = false;
      if (selector.hasTodo === 'unchecked' && (!node.todo || node.todo.checked)) ok = false;
    }
    if (ok && selector.taskStatus && selector.taskStatus.length > 0) {
      if (!node.task || !selector.taskStatus.includes(node.task.status)) ok = false;
    }

    if (ok) {
      if (selector.includeDescendants) collectDesc(node);
      else matched.add(node.id);
    }

    for (const c of node.children ?? []) {
      visit(c, depth + 1, { isRoot: false, isFloatingRoot: false, isSummaryTopic: false });
    }
    for (const s of node.summaries ?? []) {
      visit(s.topic, depth + 1, { isRoot: false, isFloatingRoot: false, isSummaryTopic: true });
    }
  };

  visit(sheet.root, 0, { isRoot: true, isFloatingRoot: false, isSummaryTopic: false });
  for (const ft of sheet.floatingTopics ?? []) {
    visit(ft.node, 0, { isRoot: false, isFloatingRoot: true, isSummaryTopic: false });
  }
  return Array.from(matched);
}

const PRIORITY_RANK_BY_MARKER_ID = new Map<string, number>(
  (MINDMAP_MARKER_CATEGORIES.find((c) => c.id === 'priority')?.markers ?? []).flatMap((m, idx) => [
    [m.id.toLowerCase(), idx + 1] as const,
    ...(m.xmindId ? [[m.xmindId.toLowerCase(), idx + 1] as const] : []),
  ]),
);

function getNodePriorityRank(node: MindMapNode): number {
  if (typeof node.task?.priority === 'number' && Number.isFinite(node.task.priority)) {
    return node.task.priority;
  }
  for (const m of node.markers ?? []) {
    const rank = PRIORITY_RANK_BY_MARKER_ID.get(m.toLowerCase());
    if (rank !== undefined) return rank;
  }
  return 99;
}

export function sortNodeChildren(
  snapshot: MindMapHistorySnapshot,
  parentId: string,
  criterion: MindMapSortCriterion,
  recursive = false
): MindMapHistorySnapshot {
  const next = cloneDeep(snapshot);
  const hit = findNodeInSnapshot(next, parentId);
  if (!hit || !hit.node.children || hit.node.children.length < 2) return snapshot;

  const sortList = (node: MindMapNode) => {
    if (!node.children || node.children.length < 2) return;
    node.children.sort((a, b) => {
      if (criterion === 'title-asc') return a.title.localeCompare(b.title, 'zh-CN');
      if (criterion === 'title-desc') return b.title.localeCompare(a.title, 'zh-CN');
      if (criterion === 'priority') return getNodePriorityRank(a) - getNodePriorityRank(b);
      if (criterion === 'progress') return (b.task?.progress ?? -1) - (a.task?.progress ?? -1);
      return countSubtreeNodes(b) - countSubtreeNodes(a);
    });
    if (recursive) {
      for (const c of node.children) sortList(c);
    }
  };

  sortList(hit.node);
  return next;
}

/**
 * Balances main branches for symmetric (`both`) layouts by greedily partitioning top-level
 * branches into two equal-weight halves (right half = first ceil(n/2), left half = rest).
 */
export function autoBalanceMainBranches(snapshot: MindMapHistorySnapshot): MindMapHistorySnapshot {
  const children = snapshot.root.children ?? [];
  if (children.length < 3) return snapshot;
  const next = cloneDeep(snapshot);
  const items = (next.root.children ?? []).map((child, idx) => ({
    child,
    idx,
    weight: countSubtreeNodes(child),
  }));
  const sorted = [...items].sort((a, b) => b.weight - a.weight || a.idx - b.idx);
  const rightCap = Math.ceil(items.length / 2);
  const leftCap = items.length - rightCap;
  const rightGroup: typeof items = [];
  const leftGroup: typeof items = [];
  let rightSum = 0;
  let leftSum = 0;

  for (const item of sorted) {
    if (rightGroup.length < rightCap && (leftGroup.length >= leftCap || rightSum <= leftSum)) {
      rightGroup.push(item);
      rightSum += item.weight;
    } else {
      leftGroup.push(item);
      leftSum += item.weight;
    }
  }
  rightGroup.sort((a, b) => a.idx - b.idx);
  leftGroup.sort((a, b) => a.idx - b.idx);
  next.root.children = [...rightGroup.map((x) => x.child), ...leftGroup.map((x) => x.child)];
  return next;
}

export function generateTocSheet(doc: MindMapDocument): MindMapDocument {
  const norm = normalizeDocumentSheets(doc);
  const sheets = norm.sheets ?? [];
  const existingIdx = sheets.findIndex((s) => s.id === 'sheet-toc');
  const contentSheets = sheets.filter((s) => s.id !== 'sheet-toc');

  const tocRoot: MindMapNode = {
    id: 'toc-root',
    title: `${norm.title || '导图'} · 目录总览`,
    isRoot: true,
    numbering: { pattern: 'chinese', tiered: false, gap: 6 },
    children: contentSheets.map((sh) => ({
      id: `toc-sh-${sh.id}`,
      title: sh.title || sh.root.title || '未命名画布',
      crossSheetLink: { docId: norm.id, sheetId: sh.id, nodeId: sh.root.id },
      children: (sh.root.children ?? []).map((branch) => ({
        id: `toc-br-${sh.id}-${branch.id}`,
        title: branch.title,
        crossSheetLink: { docId: norm.id, sheetId: sh.id, nodeId: branch.id },
      })),
    })),
  };

  const tocSheet: MindMapSheet = {
    id: 'sheet-toc',
    title: '目录画布',
    root: tocRoot,
    layout: 'right',
    branchStyle: 'rounded-elbow',
    rainbowBranch: true,
    skeletonId: norm.skeletonId,
    themeId: norm.themeId,
    relationships: [],
    floatingTopics: [],
    zones: [],
  };

  const nextSheets =
    existingIdx >= 0
      ? sheets.map((s, i) => (i === existingIdx ? tocSheet : s))
      : [tocSheet, ...sheets];

  return {
    ...syncActiveSheetToDocFields({ ...norm, sheets: nextSheets, activeSheetId: tocSheet.id }, tocSheet),
    updatedAt: Date.now(),
  };
}

export function analyzeMindMapHealth(
  sheet: MindMapSheet,
  todayIso = new Date().toISOString().slice(0, 10)
): MindMapHealthReport {
  let totalNodes = 0;
  let maxDepth = 0;
  const depthHistogram: Record<number, number> = {};
  const longTitleNodes: MindMapHealthReport['longTitleNodes'] = [];
  const todoSummary = { total: 0, checked: 0, unchecked: 0 };
  const taskSummary = { total: 0, todo: 0, doing: 0, done: 0, overdue: 0 };
  let boundaries = 0;
  let summaries = 0;
  let callouts = 0;

  const walk = (node: MindMapNode, depth: number) => {
    totalNodes += 1;
    if (depth > maxDepth) maxDepth = depth;
    depthHistogram[depth] = (depthHistogram[depth] ?? 0) + 1;
    if (node.title.length > 36) {
      longTitleNodes.push({ nodeId: node.id, title: node.title, length: node.title.length });
    }
    if (node.todo) {
      todoSummary.total += 1;
      if (node.todo.checked) todoSummary.checked += 1;
      else todoSummary.unchecked += 1;
    }
    if (node.task) {
      taskSummary.total += 1;
      taskSummary[node.task.status] += 1;
      if (node.task.status !== 'done' && node.task.endDate && node.task.endDate < todayIso) {
        taskSummary.overdue += 1;
      }
    }
    boundaries += node.boundaries?.length ?? 0;
    summaries += node.summaries?.length ?? 0;
    callouts += node.callouts?.length ?? 0;
    for (const c of node.children ?? []) walk(c, depth + 1);
    for (const s of node.summaries ?? []) walk(s.topic, depth + 1);
  };

  walk(sheet.root, 0);
  for (const ft of sheet.floatingTopics ?? []) walk(ft.node, 0);

  const mainBranchCounts = (sheet.root.children ?? []).map((c) => ({
    nodeId: c.id,
    title: c.title,
    subtreeSize: countSubtreeNodes(c),
  }));
  const maxB = mainBranchCounts.reduce((m, x) => Math.max(m, x.subtreeSize), 0);
  const minB = mainBranchCounts.reduce((m, x) => Math.min(m, x.subtreeSize), maxB || 1);
  const imbalanceRatio = mainBranchCounts.length >= 2 ? Number((maxB / Math.max(1, minB)).toFixed(2)) : 1;

  const suggestions: string[] = [];
  if (imbalanceRatio >= 3 && mainBranchCounts.length >= 3) {
    suggestions.push(`主分支体量失衡（最大/最小比 ${imbalanceRatio}x），建议拆分子分支或执行自动平衡`);
  }
  if (longTitleNodes.length > 0) {
    suggestions.push(`检测到 ${longTitleNodes.length} 个超长标题节点（>36字），建议精简标题并将详情移入笔记`);
  }
  if (taskSummary.overdue > 0) {
    suggestions.push(`存在 ${taskSummary.overdue} 项已逾期任务，建议检查排期或同步待办清单`);
  }
  if (maxDepth >= 6) {
    suggestions.push(`层级较深（最大深度 ${maxDepth}），建议将核心子分支派生为独立画布或启用编号`);
  }

  return {
    totalNodes,
    maxDepth,
    depthHistogram,
    mainBranchCounts,
    imbalanceRatio,
    longTitleNodes,
    todoSummary,
    taskSummary,
    overlaySummary: {
      relationships: sheet.relationships?.length ?? 0,
      boundaries,
      summaries,
      callouts,
      floatingTopics: sheet.floatingTopics?.length ?? 0,
      zones: sheet.zones?.length ?? 0,
    },
    suggestions,
  };
}

function collectAllNodesById(doc: MindMapDocument): Map<string, MindMapNode> {
  const norm = normalizeDocumentSheets(doc);
  const map = new Map<string, MindMapNode>();
  const walk = (n: MindMapNode) => {
    map.set(n.id, n);
    for (const c of n.children ?? []) walk(c);
    for (const s of n.summaries ?? []) walk(s.topic);
  };
  for (const sh of norm.sheets ?? []) {
    walk(sh.root);
    for (const ft of sh.floatingTopics ?? []) walk(ft.node);
  }
  return map;
}

function countDocOverlays(doc: MindMapDocument) {
  const norm = normalizeDocumentSheets(doc);
  let relationships = 0;
  let boundaries = 0;
  let summaries = 0;
  let callouts = 0;
  let floatingTopics = 0;
  let zones = 0;
  const walk = (n: MindMapNode) => {
    boundaries += n.boundaries?.length ?? 0;
    summaries += n.summaries?.length ?? 0;
    callouts += n.callouts?.length ?? 0;
    for (const c of n.children ?? []) walk(c);
  };
  for (const sh of norm.sheets ?? []) {
    relationships += sh.relationships?.length ?? 0;
    floatingTopics += sh.floatingTopics?.length ?? 0;
    zones += sh.zones?.length ?? 0;
    walk(sh.root);
  }
  return { relationships, boundaries, summaries, callouts, floatingTopics, zones };
}

export function computeDocumentDiff(prevDoc: MindMapDocument, nextDoc: MindMapDocument): MindMapDiffReport {
  const prevNodes = collectAllNodesById(prevDoc);
  const nextNodes = collectAllNodesById(nextDoc);
  const addedNodeIds: string[] = [];
  const removedNodeIds: string[] = [];
  const modifiedNodes: MindMapDiffReport['modifiedNodes'] = [];

  for (const [id, nextNode] of nextNodes.entries()) {
    const prevNode = prevNodes.get(id);
    if (!prevNode) {
      addedNodeIds.push(id);
      continue;
    }
    const changedFields: string[] = [];
    if (prevNode.title !== nextNode.title) changedFields.push('title');
    if ((prevNode.note ?? '') !== (nextNode.note ?? '')) changedFields.push('note');
    if (JSON.stringify(prevNode.style ?? {}) !== JSON.stringify(nextNode.style ?? {})) changedFields.push('style');
    if (JSON.stringify(prevNode.numbering ?? null) !== JSON.stringify(nextNode.numbering ?? null)) changedFields.push('numbering');
    if (JSON.stringify(prevNode.markers ?? []) !== JSON.stringify(nextNode.markers ?? [])) changedFields.push('markers');
    if (JSON.stringify(prevNode.labels ?? []) !== JSON.stringify(nextNode.labels ?? [])) changedFields.push('labels');
    if (JSON.stringify(prevNode.todo ?? null) !== JSON.stringify(nextNode.todo ?? null)) changedFields.push('todo');
    if (JSON.stringify(prevNode.task ?? null) !== JSON.stringify(nextNode.task ?? null)) changedFields.push('task');
    if (prevNode.structure !== nextNode.structure) changedFields.push('structure');
    if (prevNode.sticker !== nextNode.sticker) changedFields.push('sticker');
    if (prevNode.link !== nextNode.link || prevNode.localPath !== nextNode.localPath) changedFields.push('link');
    if (changedFields.length > 0) {
      modifiedNodes.push({
        nodeId: id,
        prevTitle: prevNode.title,
        nextTitle: nextNode.title,
        changedFields,
      });
    }
  }
  for (const id of prevNodes.keys()) {
    if (!nextNodes.has(id)) removedNodeIds.push(id);
  }

  const prevSheets = normalizeDocumentSheets(prevDoc).sheets ?? [];
  const nextSheets = normalizeDocumentSheets(nextDoc).sheets ?? [];
  const prevSheetIds = new Set(prevSheets.map((s) => s.id));
  const nextSheetIds = new Set(nextSheets.map((s) => s.id));
  const addedSheets = nextSheets.filter((s) => !prevSheetIds.has(s.id)).map((s) => s.id);
  const removedSheets = prevSheets.filter((s) => !nextSheetIds.has(s.id)).map((s) => s.id);
  const prevActive = getActiveSheet(prevDoc);
  const nextActive = getActiveSheet(nextDoc);
  const designKeys: Array<keyof MindMapSheet> = [
    'layout',
    'branchStyle',
    'globalBranchLineWidth',
    'rainbowBranch',
    'rainbowPaletteId',
    'branchColor',
    'canvasBg',
    'canvasBgColor',
    'skeletonId',
    'themeId',
    'globalFontFamily',
    'cjkFontFamily',
    'compactLayout',
    'taperedBranch',
    'justifyAlignment',
  ];
  const modifiedDesignKeys = designKeys.filter((k) => prevActive[k] !== nextActive[k]).map(String);

  const prevOv = countDocOverlays(prevDoc);
  const nextOv = countDocOverlays(nextDoc);
  const overlayDelta = {
    relationships: nextOv.relationships - prevOv.relationships,
    boundaries: nextOv.boundaries - prevOv.boundaries,
    summaries: nextOv.summaries - prevOv.summaries,
    callouts: nextOv.callouts - prevOv.callouts,
    floatingTopics: nextOv.floatingTopics - prevOv.floatingTopics,
    zones: nextOv.zones - prevOv.zones,
  };

  const parts: string[] = [];
  if (addedNodeIds.length > 0) parts.push(`+${addedNodeIds.length} 节点`);
  if (removedNodeIds.length > 0) parts.push(`-${removedNodeIds.length} 节点`);
  if (modifiedNodes.length > 0) parts.push(`~${modifiedNodes.length} 修改`);
  if (modifiedDesignKeys.length > 0) parts.push(`画布风格(${modifiedDesignKeys.join(',')})`);
  const summary = parts.length > 0 ? parts.join(' · ') : '无实质变更';

  return {
    addedNodeIds,
    removedNodeIds,
    modifiedNodes,
    sheetChanges: { addedSheets, removedSheets, modifiedDesignKeys },
    overlayDelta,
    summary,
  };
}

export function applySheetDesignPatch(
  sheet: MindMapSheet,
  design: MindMapSheetDesignPatch,
  customThemes: readonly MindMapColorThemePreset[] = []
): MindMapSheet {
  let next: MindMapSheet = { ...sheet };
  if (design.themeId) {
    const allThemes = [...MINDMAP_COLOR_THEMES, ...customThemes];
    const theme = allThemes.find((t) => t.id === design.themeId);
    if (theme) {
      next = {
        ...next,
        themeId: theme.id,
        rainbowBranch: theme.rainbowBranch,
        rainbowPaletteId: theme.rainbowPaletteId,
        branchColor: theme.branchColor,
        canvasBg: theme.canvasBg,
        canvasBgColor: theme.canvasBgColor,
        ...(theme.skeletonId ? { skeletonId: theme.skeletonId } : {}),
        ...(theme.branchStyle ? { branchStyle: theme.branchStyle } : {}),
        ...(theme.globalBranchLineWidth !== undefined
          ? { globalBranchLineWidth: theme.globalBranchLineWidth }
          : {}),
        ...(theme.taperedBranch !== undefined ? { taperedBranch: theme.taperedBranch } : {}),
        ...(theme.globalFontFamily ? { globalFontFamily: theme.globalFontFamily } : {}),
        ...(theme.cjkFontFamily ? { cjkFontFamily: theme.cjkFontFamily } : {}),
      };
    }
  }
  if (design.skeletonId) {
    const sk = MINDMAP_SKELETON_PRESETS.find((p) => p.id === design.skeletonId);
    next = {
      ...next,
      skeletonId: design.skeletonId,
      ...(sk
        ? {
            ...(sk.branchStyle ? { branchStyle: sk.branchStyle } : {}),
            ...(sk.globalBranchLineWidth !== undefined
              ? { globalBranchLineWidth: sk.globalBranchLineWidth }
              : {}),
            ...(sk.taperedBranch !== undefined ? { taperedBranch: sk.taperedBranch } : {}),
          }
        : {}),
    };
  }
  const directKeys: Array<keyof MindMapSheetDesignPatch> = [
    'layout',
    'branchStyle',
    'globalBranchLineWidth',
    'rainbowBranch',
    'rainbowPaletteId',
    'branchColor',
    'canvasBg',
    'canvasBgColor',
    'compactLayout',
    'taperedBranch',
    'justifyAlignment',
    'autoColorFloating',
    'autoColorRelationships',
    'globalFontFamily',
    'cjkFontFamily',
    'showTopicCount',
    'showMarkerLegend',
    'expandAllNotes',
    'dataMasking',
  ];
  for (const key of directKeys) {
    if (design[key] !== undefined) {
      (next as unknown as Record<string, unknown>)[key] = design[key];
    }
  }
  return next;
}

export type BatchExecutionResult =
  | {
      ok: true;
      sheet: MindMapSheet;
      createdNodeIds: string[];
      affectedNodeIds: string[];
      appliedCount: number;
      dryRun: boolean;
      summary: string;
    }
  | {
      ok: false;
      error: string;
      failedOpIndex: number;
    };

function removeNodesFromTree(root: MindMapNode, toDelete: ReadonlySet<string>): number {
  let removed = 0;
  const walk = (n: MindMapNode) => {
    if (n.children && n.children.length > 0) {
      const before = n.children.length;
      n.children = n.children.filter((c) => !toDelete.has(c.id));
      removed += before - n.children.length;
      for (const c of n.children) walk(c);
    }
    if (n.summaries && n.summaries.length > 0) {
      n.summaries = n.summaries.filter((s) => !toDelete.has(s.topic.id));
      for (const s of n.summaries) walk(s.topic);
    }
  };
  walk(root);
  return removed;
}

function collectTreeIds(root: MindMapNode, out: Set<string>) {
  out.add(root.id);
  for (const c of root.children ?? []) collectTreeIds(c, out);
  for (const s of root.summaries ?? []) collectTreeIds(s.topic, out);
}

export function executeMindMapBatchOps(
  sheet: MindMapSheet,
  ops: readonly MindMapBatchOp[],
  options: { dryRun?: boolean } = {}
): BatchExecutionResult {
  const validation = validateBatchOps(ops);
  if (!validation.valid) {
    const first = validation.errors[0];
    return {
      ok: false,
      error: `VALIDATION_FAILED: ${first.opType} - ${first.message}`,
      failedOpIndex: first.index,
    };
  }

  let snap = sheetToSnapshot(sheet);
  const createdNodeIds: string[] = [];
  const affectedSet = new Set<string>();

  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    switch (op.type) {
      case 'add_subtree': {
        const hit = findNodeInSnapshot(snap, op.parentId);
        if (!hit) {
          return { ok: false, error: `PARENT_NOT_FOUND:${op.parentId}`, failedOpIndex: i };
        }
        if (!hit.node.children) hit.node.children = [];
        hit.node.collapsed = false;
        const built = op.nodes.map((seed) => hydrateSubtreeSeed(seed, createdNodeIds));
        if (typeof op.index === 'number' && op.index >= 0 && op.index <= hit.node.children.length) {
          hit.node.children.splice(op.index, 0, ...built);
        } else {
          hit.node.children.push(...built);
        }
        affectedSet.add(op.parentId);
        built.forEach((b) => affectedSet.add(b.id));
        break;
      }
      case 'add_sibling': {
        if (op.position === 'before') {
          const res = applyInsertTopicBefore(snap, op.targetId, op.node.title);
          if (!res.ok) return { ok: false, error: res.reason, failedOpIndex: i };
          snap = res.value.snapshot;
          const created = findNodeInSnapshot(snap, res.value.createdNodeId);
          if (created) {
            const hydrated = hydrateSubtreeSeed({ ...op.node, id: created.node.id }, []);
            Object.assign(created.node, hydrated);
          }
          createdNodeIds.push(res.value.createdNodeId);
          affectedSet.add(res.value.createdNodeId);
        } else {
          const hit = findNodeInSnapshot(snap, op.targetId);
          if (!hit || !hit.parent?.children) {
            return { ok: false, error: `SIBLING_TARGET_INVALID:${op.targetId}`, failedOpIndex: i };
          }
          const idx = hit.parent.children.findIndex((c) => c.id === op.targetId);
          const built = hydrateSubtreeSeed(op.node, createdNodeIds);
          hit.parent.children.splice(idx + 1, 0, built);
          affectedSet.add(built.id);
        }
        break;
      }
      case 'insert_parent': {
        const res = applyInsertParentTopic(snap, op.targetIds, op.title);
        if (!res.ok) return { ok: false, error: res.reason, failedOpIndex: i };
        snap = res.value.snapshot;
        createdNodeIds.push(res.value.createdNodeId);
        affectedSet.add(res.value.createdNodeId);
        break;
      }
      case 'update_node': {
        const hit = findNodeInSnapshot(snap, op.nodeId);
        if (!hit) return { ok: false, error: `NODE_NOT_FOUND:${op.nodeId}`, failedOpIndex: i };
        const n = hit.node;
        if (op.title !== undefined) n.title = op.title;
        if (op.note !== undefined) n.note = op.note === null ? undefined : op.note;
        if (op.sticker !== undefined) n.sticker = op.sticker === null ? undefined : op.sticker;
        if (op.link !== undefined) n.link = op.link === null ? undefined : op.link;
        if (op.localPath !== undefined) n.localPath = op.localPath === null ? undefined : op.localPath;
        if (op.topicLinkId !== undefined) n.topicLinkId = op.topicLinkId === null ? undefined : op.topicLinkId;
        if (op.crossSheetLink !== undefined) {
          n.crossSheetLink = op.crossSheetLink === null ? undefined : op.crossSheetLink;
        }
        if (op.equation !== undefined) n.equation = op.equation === null ? undefined : op.equation;
        if (op.masked !== undefined) n.masked = op.masked;
        if (op.collapsed !== undefined && !n.isRoot) n.collapsed = op.collapsed;
        if (op.structure !== undefined) n.structure = op.structure === null ? undefined : op.structure;
        if (op.attachments !== undefined) n.attachments = op.attachments === null ? undefined : op.attachments;
        if (op.image !== undefined) n.image = op.image === null ? undefined : op.image;
        affectedSet.add(n.id);
        break;
      }
      case 'delete_nodes': {
        const toDel = new Set(op.nodeIds.filter((id) => id !== snap.root.id));
        if (toDel.size === 0) {
          return { ok: false, error: 'CANNOT_DELETE_ROOT_ONLY', failedOpIndex: i };
        }
        removeNodesFromTree(snap.root, toDel);
        snap.floatingTopics = snap.floatingTopics.filter((ft) => !toDel.has(ft.node.id));
        for (const ft of snap.floatingTopics) removeNodesFromTree(ft.node, toDel);
        const surviving = new Set<string>();
        collectTreeIds(snap.root, surviving);
        for (const ft of snap.floatingTopics) collectTreeIds(ft.node, surviving);
        snap.relationships = snap.relationships.filter(
          (r) => surviving.has(r.sourceId) && surviving.has(r.targetId)
        );
        toDel.forEach((id) => affectedSet.add(id));
        break;
      }
      case 'duplicate_node': {
        const hit = findNodeInSnapshot(snap, op.nodeId);
        if (!hit || !hit.parent?.children) {
          return { ok: false, error: `CANNOT_DUPLICATE:${op.nodeId}`, failedOpIndex: i };
        }
        const dup = deepCloneWithNewIds(hit.node);
        const collectNewIds = (n: MindMapNode) => {
          createdNodeIds.push(n.id);
          for (const c of n.children ?? []) collectNewIds(c);
        };
        collectNewIds(dup);
        const idx = hit.parent.children.findIndex((c) => c.id === op.nodeId);
        hit.parent.children.splice(idx + 1, 0, dup);
        affectedSet.add(dup.id);
        break;
      }
      case 'move_node': {
        const res = applyReparentOrReorder(snap, op.nodeId, op.targetId, op.position);
        if (!res.ok) return { ok: false, error: res.reason, failedOpIndex: i };
        snap = res.value;
        affectedSet.add(op.nodeId);
        break;
      }
      case 'reorder_sibling': {
        const hit = findNodeInSnapshot(snap, op.nodeId);
        if (!hit || !hit.parent?.children) {
          return { ok: false, error: `REORDER_INVALID:${op.nodeId}`, failedOpIndex: i };
        }
        const arr = hit.parent.children;
        const idx = arr.findIndex((c) => c.id === op.nodeId);
        const nextIdx = idx + op.delta;
        if (idx >= 0 && nextIdx >= 0 && nextIdx < arr.length) {
          const [item] = arr.splice(idx, 1);
          arr.splice(nextIdx, 0, item);
          affectedSet.add(op.nodeId);
        }
        break;
      }
      case 'indent_node': {
        const res = applyOutlinerIndent(snap, op.nodeId);
        if (!res.ok) return { ok: false, error: res.reason, failedOpIndex: i };
        snap = res.value;
        affectedSet.add(op.nodeId);
        break;
      }
      case 'outdent_node': {
        const res = applyOutlinerOutdent(snap, op.nodeId);
        if (!res.ok) return { ok: false, error: res.reason, failedOpIndex: i };
        snap = res.value;
        affectedSet.add(op.nodeId);
        break;
      }
      case 'sort_children': {
        snap = sortNodeChildren(snap, op.parentId, op.criterion, op.recursive);
        affectedSet.add(op.parentId);
        break;
      }
      case 'fold_to_level': {
        snap = { ...snap, root: foldTreeToLevel(snap.root, op.level) };
        affectedSet.add(snap.root.id);
        break;
      }
      case 'keep_text_only': {
        const res = applyKeepTextOnly(snap, op.nodeIds);
        if (!res.ok) return { ok: false, error: res.reason, failedOpIndex: i };
        snap = res.value;
        op.nodeIds.forEach((id) => affectedSet.add(id));
        break;
      }
      case 'set_labels': {
        if (op.mode === 'replace') {
          for (const id of op.nodeIds) {
            const hit = findNodeInSnapshot(snap, id);
            if (hit) {
              hit.node.labels = op.labels.length > 0 ? [...op.labels] : undefined;
              affectedSet.add(id);
            }
          }
        } else if (op.mode === 'add') {
          snap = applyBatchMutateLabels(snap, op.nodeIds, { kind: 'add', labels: op.labels });
          op.nodeIds.forEach((id) => affectedSet.add(id));
        } else {
          const mode: 'remove' | 'toggle' = op.mode;
          for (const lbl of op.labels) {
            snap = applyBatchMutateLabels(snap, op.nodeIds, { kind: mode, label: lbl });
          }
          op.nodeIds.forEach((id) => affectedSet.add(id));
        }
        break;
      }
      case 'toggle_marker': {
        if (op.forceState) {
          for (const id of op.nodeIds) {
            const hit = findNodeInSnapshot(snap, id);
            if (!hit) continue;
            const cur = new Set(hit.node.markers ?? []);
            if (op.forceState === 'add') cur.add(op.markerId);
            else cur.delete(op.markerId);
            hit.node.markers = cur.size > 0 ? Array.from(cur) : undefined;
            affectedSet.add(id);
          }
        } else {
          snap = applyBatchToggleMarker(snap, op.nodeIds, op.markerId);
          op.nodeIds.forEach((id) => affectedSet.add(id));
        }
        break;
      }
      case 'set_todo': {
        if (op.action === 'toggle') {
          snap = applyBatchToggleTodo(snap, op.nodeIds);
        } else {
          for (const id of op.nodeIds) {
            const hit = findNodeInSnapshot(snap, id);
            if (!hit) continue;
            if (op.action === 'disable') hit.node.todo = undefined;
            else if (op.action === 'enable') hit.node.todo = hit.node.todo ?? { checked: false };
            else if (op.action === 'check') hit.node.todo = { checked: true };
            else if (op.action === 'uncheck') hit.node.todo = { checked: false };
            affectedSet.add(id);
          }
        }
        op.nodeIds.forEach((id) => affectedSet.add(id));
        break;
      }
      case 'set_task': {
        const hit = findNodeInSnapshot(snap, op.nodeId);
        if (!hit) return { ok: false, error: `NODE_NOT_FOUND:${op.nodeId}`, failedOpIndex: i };
        hit.node.task = op.task === null ? undefined : { ...op.task };
        affectedSet.add(op.nodeId);
        break;
      }
      case 'set_numbering': {
        const hit = findNodeInSnapshot(snap, op.targetId);
        if (!hit) return { ok: false, error: `NODE_NOT_FOUND:${op.targetId}`, failedOpIndex: i };
        const ownerId =
          op.scope === 'siblings' && hit.parent ? hit.parent.id : hit.node.id;
        snap = applyBatchNodeNumbering(
          snap,
          [ownerId],
          op.numbering === null
            ? undefined
            : {
                pattern: op.numbering.pattern,
                tiered: op.numbering.tiered,
                startsHere: op.numbering.startsHere,
                gap: op.numbering.gap !== undefined ? clampNumberingGap(op.numbering.gap) : undefined,
              }
        );
        if (op.applyToSiblings && op.scope !== 'siblings') {
          snap = applyNumberingToSiblings(snap, ownerId);
        }
        affectedSet.add(ownerId);
        break;
      }
      case 'style_nodes': {
        const curSheet = applySnapshotToSheet(sheet, snap);
        const ids = resolveSemanticNodeSelector(curSheet, op.selector);
        if (ids.length > 0) {
          snap = applyBatchNodeStyle(snap, ids, op.style, op.replaceAll ?? false);
          ids.forEach((id) => affectedSet.add(id));
        }
        break;
      }
      case 'reset_node_styles': {
        const curSheet = applySnapshotToSheet(sheet, snap);
        const ids = resolveSemanticNodeSelector(curSheet, op.selector);
        if (ids.length > 0) {
          snap = applyResetNodeStyles(snap, ids);
          ids.forEach((id) => affectedSet.add(id));
        }
        break;
      }
      case 'upsert_boundary': {
        const hit = findNodeInSnapshot(snap, op.hostNodeId);
        if (!hit) return { ok: false, error: `HOST_NOT_FOUND:${op.hostNodeId}`, failedOpIndex: i };
        const list = [...(hit.node.boundaries ?? [])];
        const bid = op.boundary.id || makeId('bnd');
        const nextB: MindMapBoundary = { ...op.boundary, id: bid };
        const idx = list.findIndex((b) => b.id === bid);
        if (idx >= 0) list[idx] = nextB;
        else list.push(nextB);
        hit.node.boundaries = list;
        affectedSet.add(op.hostNodeId);
        break;
      }
      case 'delete_boundary': {
        const hit = findNodeInSnapshot(snap, op.hostNodeId);
        if (hit && hit.node.boundaries) {
          hit.node.boundaries = hit.node.boundaries.filter((b) => b.id !== op.boundaryId);
          affectedSet.add(op.hostNodeId);
        }
        break;
      }
      case 'upsert_summary': {
        const hit = findNodeInSnapshot(snap, op.hostNodeId);
        if (!hit) return { ok: false, error: `HOST_NOT_FOUND:${op.hostNodeId}`, failedOpIndex: i };
        const list = [...(hit.node.summaries ?? [])];
        const sid = op.summary.id || makeId('sum');
        const existing = list.find((s) => s.id === sid);
        const topic = op.summary.topic
          ? hydrateSubtreeSeed(op.summary.topic, createdNodeIds)
          : existing?.topic
            ? { ...existing.topic, title: op.summary.topicTitle ?? existing.topic.title }
            : hydrateSubtreeSeed({ title: op.summary.topicTitle || '概要' }, createdNodeIds);
        const nextS: MindMapSummary = {
          id: sid,
          rangeStart: op.summary.rangeStart,
          rangeEnd: op.summary.rangeEnd,
          topic,
          borderColor: op.summary.borderColor,
          bracketShape: op.summary.bracketShape,
          lineStyle: op.summary.lineStyle,
          lineWidth: op.summary.lineWidth,
        };
        const idx = list.findIndex((s) => s.id === sid);
        if (idx >= 0) list[idx] = nextS;
        else list.push(nextS);
        hit.node.summaries = list;
        affectedSet.add(op.hostNodeId);
        break;
      }
      case 'delete_summary': {
        const hit = findNodeInSnapshot(snap, op.hostNodeId);
        if (hit && hit.node.summaries) {
          hit.node.summaries = hit.node.summaries.filter((s) => s.id !== op.summaryId);
          affectedSet.add(op.hostNodeId);
        }
        break;
      }
      case 'upsert_callout': {
        const hit = findNodeInSnapshot(snap, op.hostNodeId);
        if (!hit) return { ok: false, error: `HOST_NOT_FOUND:${op.hostNodeId}`, failedOpIndex: i };
        const list = [...(hit.node.callouts ?? [])];
        const cid = op.callout.id || makeId('cal');
        const nextC: MindMapCallout = { ...op.callout, id: cid };
        const idx = list.findIndex((c) => c.id === cid);
        if (idx >= 0) list[idx] = nextC;
        else list.push(nextC);
        hit.node.callouts = list;
        affectedSet.add(op.hostNodeId);
        break;
      }
      case 'delete_callout': {
        const hit = findNodeInSnapshot(snap, op.hostNodeId);
        if (hit && hit.node.callouts) {
          hit.node.callouts = hit.node.callouts.filter((c) => c.id !== op.calloutId);
          affectedSet.add(op.hostNodeId);
        }
        break;
      }
      case 'upsert_relationship': {
        if (
          !findNodeInSnapshot(snap, op.relationship.sourceId) ||
          !findNodeInSnapshot(snap, op.relationship.targetId)
        ) {
          return {
            ok: false,
            error: `REL_ENDPOINT_NOT_FOUND:${op.relationship.sourceId}->${op.relationship.targetId}`,
            failedOpIndex: i,
          };
        }
        const rid = op.relationship.id || makeId('rel');
        const nextR: MindMapRelationship = { ...op.relationship, id: rid };
        const idx = snap.relationships.findIndex((r) => r.id === rid);
        if (idx >= 0) snap.relationships[idx] = nextR;
        else snap.relationships.push(nextR);
        affectedSet.add(op.relationship.sourceId);
        affectedSet.add(op.relationship.targetId);
        break;
      }
      case 'delete_relationship': {
        snap.relationships = snap.relationships.filter((r) => r.id !== op.relationshipId);
        break;
      }
      case 'create_floating_topic': {
        const node = hydrateSubtreeSeed(op.node, createdNodeIds);
        const ft: MindMapFloatingNode = {
          id: makeId('flt'),
          x: op.x,
          y: op.y,
          node,
        };
        snap.floatingTopics.push(ft);
        affectedSet.add(node.id);
        break;
      }
      case 'move_floating_topic': {
        const ft = snap.floatingTopics.find((f) => f.id === op.floatingId || f.node.id === op.floatingId);
        if (!ft) return { ok: false, error: `FLOATING_NOT_FOUND:${op.floatingId}`, failedOpIndex: i };
        ft.x = op.x;
        ft.y = op.y;
        affectedSet.add(ft.node.id);
        break;
      }
      case 'align_floating_topics': {
        const targetSet = new Set(op.floatingNodeIds);
        const curSheet = applySnapshotToSheet(sheet, snap);
        const lay = calculateFullDocumentLayout({
          root: curSheet.root,
          floatingTopics: curSheet.floatingTopics,
          layout: curSheet.layout ?? 'right',
        });
        const items = snap.floatingTopics
          .filter((ft) => targetSet.has(ft.node.id) || targetSet.has(ft.id))
          .map((ft) => {
            const box = lay.layouts.find((l) => l.floatingId === ft.id && l.isFloatingRoot);
            return { id: ft.id, x: ft.x, y: ft.y, width: box?.width ?? 120, height: box?.height ?? 36 };
          });
        const nextPos = alignRectItems(items, op.alignment);
        snap.floatingTopics = snap.floatingTopics.map((ft) => {
          const p = nextPos.get(ft.id);
          return p ? { ...ft, x: p.x, y: p.y } : ft;
        });
        break;
      }
      case 'distribute_floating_topics': {
        const targetSet = new Set(op.floatingNodeIds);
        const curSheet = applySnapshotToSheet(sheet, snap);
        const lay = calculateFullDocumentLayout({
          root: curSheet.root,
          floatingTopics: curSheet.floatingTopics,
          layout: curSheet.layout ?? 'right',
        });
        const items = snap.floatingTopics
          .filter((ft) => targetSet.has(ft.node.id) || targetSet.has(ft.id))
          .map((ft) => {
            const box = lay.layouts.find((l) => l.floatingId === ft.id && l.isFloatingRoot);
            return { id: ft.id, x: ft.x, y: ft.y, width: box?.width ?? 120, height: box?.height ?? 36 };
          });
        const nextPos = distributeRectItems(items, op.axis);
        snap.floatingTopics = snap.floatingTopics.map((ft) => {
          const p = nextPos.get(ft.id);
          return p ? { ...ft, x: p.x, y: p.y } : ft;
        });
        break;
      }
      case 'upsert_zone': {
        const zid = op.zone.id || makeId('zone');
        const nextZ: MindMapZone = { ...op.zone, id: zid };
        const idx = snap.zones.findIndex((z) => z.id === zid);
        if (idx >= 0) snap.zones[idx] = nextZ;
        else snap.zones.push(nextZ);
        break;
      }
      case 'delete_zone': {
        snap.zones = snap.zones.filter((z) => z.id !== op.zoneId);
        break;
      }
      case 'fit_zone_to_content': {
        const zone = snap.zones.find((z) => z.id === op.zoneId);
        if (!zone) return { ok: false, error: `ZONE_NOT_FOUND:${op.zoneId}`, failedOpIndex: i };
        const curSheet = applySnapshotToSheet(sheet, snap);
        const lay = calculateFullDocumentLayout({
          root: curSheet.root,
          floatingTopics: curSheet.floatingTopics,
          layout: curSheet.layout ?? 'right',
        });
        const rects = lay.layouts.map((l) => ({
          id: l.node.id,
          x: l.x,
          y: l.y,
          width: l.width,
          height: l.height,
        }));
        const fitted = computeZoneFitRect(zone, rects);
        if (fitted) Object.assign(zone, fitted);
        break;
      }
      case 'zone_z_order': {
        const dir: 'front' | 'back' =
          op.direction === 'front' || op.direction === 'forward' ? 'front' : 'back';
        snap.zones = applyZoneZOrder(snap.zones, op.zoneId, dir);
        break;
      }
      case 'move_main_tree': {
        snap.rootOffset = { x: op.x, y: op.y };
        break;
      }
      case 'replace_text': {
        const res = findAndReplaceInSnapshot(snap, op.query, op.replacement, {
          caseSensitive: op.caseSensitive,
          includeNotes: op.includeNotes,
          replaceAll: op.replaceAll ?? true,
          targetNodeId: op.targetNodeId,
        });
        snap = res.snapshot;
        res.touchedIds.forEach((id) => affectedSet.add(id));
        break;
      }
    }
  }

  const nextSheet = applySnapshotToSheet(sheet, snap);
  // Pure function: input `sheet` is untouched; always return computed `nextSheet` so dryRun callers can preview exact diffs.
  return {
    ok: true,
    sheet: nextSheet,
    createdNodeIds,
    affectedNodeIds: Array.from(affectedSet),
    appliedCount: ops.length,
    dryRun: Boolean(options.dryRun),
    summary: `Executed ${ops.length} op(s) (${createdNodeIds.length} created, ${affectedSet.size} affected)${
      options.dryRun ? ' [DRY-RUN]' : ''
    }`,
  };
}

export type WorkspaceMutationPayload =
  | { action: 'create_partition'; name: string }
  | { action: 'rename_partition'; partitionId: string; name: string }
  | { action: 'delete_partition'; partitionId: string }
  | { action: 'create_document'; title?: string; partitionId?: string; templateId?: string; empty?: boolean }
  | { action: 'rename_document'; docId: string; title: string }
  | { action: 'move_document'; docId: string; partitionId: string }
  | { action: 'soft_delete_document'; docId: string }
  | { action: 'restore_document'; docId: string }
  | { action: 'permanent_delete_document'; docId: string }
  | { action: 'empty_recycle_bin' };

export function executeWorkspaceMutation(
  storage: MindMapStorageData,
  payload: WorkspaceMutationPayload
):
  | {
      ok: true;
      storage: MindMapStorageData;
      createdId?: string;
      sheetId?: string;
      rootId?: string;
      summary: string;
    }
  | { ok: false; error: string } {
  const next = cloneDeep(storage);
  const now = Date.now();
  switch (payload.action) {
    case 'create_partition': {
      const name = payload.name.trim();
      if (!name) return { ok: false, error: 'PARTITION_NAME_EMPTY' };
      const id = makeId('part');
      next.partitions.push({ id, name, createdAt: now });
      return { ok: true, storage: next, createdId: id, summary: `Created partition "${name}"` };
    }
    case 'rename_partition': {
      const p = next.partitions.find((x) => x.id === payload.partitionId);
      if (!p) return { ok: false, error: 'PARTITION_NOT_FOUND' };
      p.name = payload.name.trim() || p.name;
      return { ok: true, storage: next, summary: `Renamed partition to "${p.name}"` };
    }
    case 'delete_partition': {
      const p = next.partitions.find((x) => x.id === payload.partitionId);
      if (!p || p.isDefault) return { ok: false, error: 'CANNOT_DELETE_PARTITION' };
      next.partitions = next.partitions.filter((x) => x.id !== payload.partitionId);
      next.documents.forEach((d) => {
        if (d.partitionId === payload.partitionId) d.partitionId = DEFAULT_PARTITION_ID;
      });
      return { ok: true, storage: next, summary: `Deleted partition "${p.name}"` };
    }
    case 'create_document': {
      const id = makeId('doc');
      const tpl = payload.templateId
        ? MINDMAP_TEMPLATES.find((t) => t.id === payload.templateId)
        : undefined;
      const title = payload.title?.trim() || tpl?.title || '未命名思维导图';
      const root: MindMapNode =
        payload.empty && !tpl
          ? { id: 'root-mindmap-topic', title, isRoot: true, children: [] }
          : tpl
            ? cloneDeep(tpl.root)
            : cloneDeep(INITIAL_MINDMAP);
      root.title = title;
      const doc = normalizeDocumentSheets({
        id,
        partitionId: payload.partitionId || DEFAULT_PARTITION_ID,
        title,
        root,
        layout: tpl?.structure ?? 'both',
        branchStyle: 'curve',
        rainbowBranch: tpl?.rainbowBranch ?? true,
        relationships: [],
        floatingTopics: [],
        zones: [],
        createdAt: now,
        updatedAt: now,
        revision: 1,
      });
      next.documents.unshift(doc);
      next.activeDocumentId = id;
      const activeSheetId = doc.activeSheetId ?? doc.sheets?.[0]?.id;
      return {
        ok: true,
        storage: next,
        createdId: id,
        sheetId: activeSheetId,
        rootId: doc.root.id,
        summary: `Created document "${title}"`,
      };
    }
    case 'rename_document': {
      const d = next.documents.find((x) => x.id === payload.docId);
      if (!d) return { ok: false, error: 'DOC_NOT_FOUND' };
      d.title = payload.title.trim() || d.title;
      d.updatedAt = now;
      return { ok: true, storage: next, summary: `Renamed document to "${d.title}"` };
    }
    case 'move_document': {
      const d = next.documents.find((x) => x.id === payload.docId);
      if (!d) return { ok: false, error: 'DOC_NOT_FOUND' };
      d.partitionId = payload.partitionId;
      d.updatedAt = now;
      return { ok: true, storage: next, summary: `Moved document "${d.title}"` };
    }
    case 'soft_delete_document': {
      const d = next.documents.find((x) => x.id === payload.docId);
      if (!d) return { ok: false, error: 'DOC_NOT_FOUND' };
      d.isDeleted = true;
      d.deletedAt = now;
      return { ok: true, storage: next, summary: `Moved document "${d.title}" to recycle bin` };
    }
    case 'restore_document': {
      const d = next.documents.find((x) => x.id === payload.docId);
      if (!d) return { ok: false, error: 'DOC_NOT_FOUND' };
      d.isDeleted = false;
      d.deletedAt = undefined;
      return { ok: true, storage: next, summary: `Restored document "${d.title}"` };
    }
    case 'permanent_delete_document': {
      next.documents = next.documents.filter((x) => x.id !== payload.docId);
      if (next.activeDocumentId === payload.docId) {
        next.activeDocumentId = next.documents.find((x) => !x.isDeleted)?.id ?? null;
      }
      return { ok: true, storage: next, summary: `Permanently deleted document "${payload.docId}"` };
    }
    case 'empty_recycle_bin': {
      next.documents = next.documents.filter((x) => !x.isDeleted);
      return { ok: true, storage: next, summary: 'Emptied recycle bin' };
    }
  }
}
