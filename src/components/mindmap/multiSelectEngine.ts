import type {
  MindMapArrowShape,
  MindMapBranchStyle,
  MindMapFillPattern,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapNodeImage,
  MindMapNodeLineStyle,
  MindMapNumberingConfig,
  MindMapNumberingPattern,
  MindMapStructureType,
} from '../../types/mindmap.ts';
import {
  resolveEffectiveNodeStyle,
  resolveMultiSelectionStyleSummary,
  type MindMapNodeRole,
  type MultiSelectionFieldState,
  type MultiSelectionStyleSummary,
  type StyleResolutionContext,
} from './styleEngine.ts';
import { DEFAULT_NUMBERING_GAP, MAX_STROKE_WIDTH } from './themeCatalog.ts';
import { clampNumberingGap } from './focusAndFilter.ts';
import { cloneValue } from './treeOps.ts';

export type TriSelectionState = 'none' | 'partial' | 'all';

export interface MultiSelectionBranchSummary {
  eligibleIds: string[];
  lineStyle: MultiSelectionFieldState<'inherited' | MindMapBranchStyle>;
  lineWidth: MultiSelectionFieldState<string>;
  color: MultiSelectionFieldState<string | undefined>;
  linePattern: MultiSelectionFieldState<'inherited' | MindMapNodeLineStyle>;
  arrowEnd: MultiSelectionFieldState<MindMapArrowShape>;
  structure: MultiSelectionFieldState<'inherit' | MindMapStructureType>;
  multiBranchColors: MultiSelectionFieldState<boolean>;
}

export interface MultiSelectionNumberingSummary {
  pattern: MultiSelectionFieldState<MindMapNumberingPattern>;
  tiered: MultiSelectionFieldState<boolean>;
  startsHere: MultiSelectionFieldState<boolean>;
  gap: MultiSelectionFieldState<number>;
  anyActive: boolean;
}

export interface MultiSelectionImageSummary {
  eligibleIds: string[];
  width: MultiSelectionFieldState<number>;
  height: MultiSelectionFieldState<number>;
  borderStyle: MultiSelectionFieldState<MindMapNodeLineStyle>;
  borderColor: MultiSelectionFieldState<string | undefined>;
  borderWidth: MultiSelectionFieldState<number>;
  shadow: MultiSelectionFieldState<boolean>;
  opacity: MultiSelectionFieldState<number>;
}

export interface MultiSelectionInspectorSummary {
  count: number;
  base: MultiSelectionStyleSummary;
  fillPattern: MultiSelectionFieldState<MindMapFillPattern>;
  handDrawn: MultiSelectionFieldState<boolean>;
  fixedWidth: MultiSelectionFieldState<number | undefined>;
  roleCounts: Record<MindMapNodeRole, number>;
  branchEligibleIds: string[];
  branch: MultiSelectionBranchSummary | null;
  numbering: MultiSelectionNumberingSummary;
  imageNodeIds: string[];
  image: MultiSelectionImageSummary | null;
}

export interface BatchLabelEntry {
  label: string;
  state: Exclude<TriSelectionState, 'none'>;
  count: number;
}

export type BatchImageUpdate =
  | undefined
  | 'rotate-90'
  | Partial<
      Pick<
        MindMapNodeImage,
        'width' | 'height' | 'borderStyle' | 'borderWidth' | 'borderColor' | 'shadow' | 'opacity'
      >
    >;

export type BatchNumberingUpdate =
  | undefined
  | {
      pattern?: MindMapNumberingPattern;
      tiered?: boolean;
      startsHere?: boolean;
      gap?: number;
    };

export type BatchLabelOp =
  | { kind: 'add'; labels: readonly string[] }
  | { kind: 'remove'; label: string }
  | { kind: 'toggle'; label: string }
  | { kind: 'clear' };

export interface LinearSelectionTransitionInput {
  orderedIds: readonly string[];
  selectedIds: readonly string[];
  anchorId: string | null;
  clickedId: string;
  ctrlOrMeta: boolean;
  shift: boolean;
}

export interface LinearSelectionTransitionResult {
  nextSelectedIds: string[];
  nextAnchorId: string | null;
}

/**
 * Pure L2 tri-state predicate aggregator over any non-empty item collection.
 */
export function summarizeTriState<T>(
  items: readonly T[],
  predicate: (item: T) => boolean
): TriSelectionState {
  if (items.length === 0) return 'none';
  let hits = 0;
  for (const item of items) {
    if (predicate(item)) hits += 1;
  }
  if (hits === 0) return 'none';
  return hits === items.length ? 'all' : 'partial';
}

function summarizeFieldValues<T>(values: readonly T[]): MultiSelectionFieldState<T> {
  const first = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] !== first) {
      return { mixed: true, value: first };
    }
  }
  return { mixed: false, value: first };
}

function normalizeBranchWidthKey(raw?: number): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return String(Math.max(1, Math.min(MAX_STROKE_WIDTH, Math.round(raw))));
  }
  return 'inherited';
}

/**
 * Pure L2 comprehensive inspector aggregator for multi-node selections.
 * Partitions nodes by structural role so branch-only & image-only sections remain
 * visible and safe even under heterogeneous selections (e.g., central + main + sub).
 */
/**
 * Pure L2 numbering summary helper shared across selected nodes, deduplicated parent nodes
 * (multi-select "当前同级" scope), and ancestor-inherited numbering owners.
 */
export function summarizeNodeNumbering(
  nodes: readonly MindMapNode[]
): MultiSelectionNumberingSummary {
  const activeNumberingNodes = nodes.filter(
    (n) => Boolean(n.numbering && n.numbering.pattern !== 'none')
  );
  return {
    pattern: summarizeFieldValues(
      nodes.map((n) => n.numbering?.pattern ?? ('none' as MindMapNumberingPattern))
    ),
    tiered:
      activeNumberingNodes.length > 0
        ? summarizeFieldValues(activeNumberingNodes.map((n) => Boolean(n.numbering?.tiered)))
        : { mixed: false, value: true },
    startsHere:
      activeNumberingNodes.length > 0
        ? summarizeFieldValues(activeNumberingNodes.map((n) => Boolean(n.numbering?.startsHere)))
        : { mixed: false, value: false },
    gap:
      activeNumberingNodes.length > 0
        ? summarizeFieldValues(
            activeNumberingNodes.map((n) => clampNumberingGap(n.numbering?.gap))
          )
        : { mixed: false, value: DEFAULT_NUMBERING_GAP },
    anyActive: activeNumberingNodes.length > 0,
  };
}

export function resolveMultiSelectionInspectorSummary(
  nodes: readonly MindMapNode[],
  resolveRole: (node: MindMapNode) => MindMapNodeRole,
  resolveCtx: (node: MindMapNode, role: MindMapNodeRole) => StyleResolutionContext
): MultiSelectionInspectorSummary | null {
  if (nodes.length === 0) return null;
  const base = resolveMultiSelectionStyleSummary(nodes as MindMapNode[], (node) =>
    resolveCtx(node, resolveRole(node))
  );
  if (!base) return null;

  const roleCounts: Record<MindMapNodeRole, number> = {
    central: 0,
    main: 0,
    sub: 0,
    floating: 0,
    summary: 0,
  };
  const branchNodes: MindMapNode[] = [];
  const imageNodes: MindMapNode[] = [];
  const fillPatterns: MindMapFillPattern[] = [];
  const handDrawns: boolean[] = [];

  for (const node of nodes) {
    const role = resolveRole(node);
    roleCounts[role] += 1;
    if (role === 'main' || role === 'sub') {
      branchNodes.push(node);
    }
    if (node.image) {
      imageNodes.push(node);
    }
    const resolved = resolveEffectiveNodeStyle(node, resolveCtx(node, role));
    fillPatterns.push(resolved.fillPattern ?? 'solid');
    handDrawns.push(Boolean(resolved.handDrawn));
  }

  const branch: MultiSelectionBranchSummary | null =
    branchNodes.length > 0
      ? {
          eligibleIds: branchNodes.map((n) => n.id),
          lineStyle: summarizeFieldValues(
            branchNodes.map((n) => n.style?.branchLineStyle ?? ('inherited' as const))
          ),
          lineWidth: summarizeFieldValues(
            branchNodes.map((n) => normalizeBranchWidthKey(n.style?.branchLineWidth))
          ),
          color: summarizeFieldValues(branchNodes.map((n) => n.style?.branchColor)),
          linePattern: summarizeFieldValues(
            branchNodes.map((n) => n.style?.branchLinePattern ?? ('inherited' as const))
          ),
          arrowEnd: summarizeFieldValues(
            branchNodes.map((n) => n.style?.branchArrowEnd ?? ('none' as const))
          ),
          structure: summarizeFieldValues(
            branchNodes.map((n) => (n.structure ?? 'inherit') as 'inherit' | MindMapStructureType)
          ),
          multiBranchColors: summarizeFieldValues(
            branchNodes.map((n) => Boolean(n.style?.multiBranchColors))
          ),
        }
      : null;

  const numbering = summarizeNodeNumbering(nodes);

  const image: MultiSelectionImageSummary | null =
    imageNodes.length > 0
      ? {
          eligibleIds: imageNodes.map((n) => n.id),
          width: summarizeFieldValues(imageNodes.map((n) => Math.round(n.image!.width))),
          height: summarizeFieldValues(imageNodes.map((n) => Math.round(n.image!.height))),
          borderStyle: summarizeFieldValues(
            imageNodes.map((n) => n.image!.borderStyle ?? ('solid' as MindMapNodeLineStyle))
          ),
          borderColor: summarizeFieldValues(imageNodes.map((n) => n.image!.borderColor)),
          borderWidth: summarizeFieldValues(imageNodes.map((n) => n.image!.borderWidth ?? 0)),
          shadow: summarizeFieldValues(imageNodes.map((n) => Boolean(n.image!.shadow))),
          opacity: summarizeFieldValues(
            imageNodes.map((n) => Math.round((n.image!.opacity ?? 1) * 100))
          ),
        }
      : null;

  return {
    count: nodes.length,
    base,
    fillPattern: summarizeFieldValues(fillPatterns),
    handDrawn: summarizeFieldValues(handDrawns),
    fixedWidth: base.fixedWidth,
    roleCounts,
    branchEligibleIds: branch ? branch.eligibleIds : [],
    branch,
    numbering,
    imageNodeIds: image ? image.eligibleIds : [],
    image,
  };
}

/**
 * Pure L2 tri-state marker summary across selected nodes.
 * Absent marker IDs implicitly have state 'none'.
 */
export function summarizeBatchMarkers(
  nodes: readonly MindMapNode[]
): Map<string, Exclude<TriSelectionState, 'none'>> {
  const result = new Map<string, Exclude<TriSelectionState, 'none'>>();
  if (nodes.length === 0) return result;
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const seen = new Set(node.markers ?? []);
    for (const m of seen) {
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
  }
  for (const [markerId, cnt] of counts.entries()) {
    result.set(markerId, cnt === nodes.length ? 'all' : 'partial');
  }
  return result;
}

/**
 * Pure L2 tri-state label summary preserving first-seen label order.
 */
export function summarizeBatchLabels(nodes: readonly MindMapNode[]): BatchLabelEntry[] {
  if (nodes.length === 0) return [];
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const seen = new Set(node.labels ?? []);
    for (const lbl of seen) {
      counts.set(lbl, (counts.get(lbl) ?? 0) + 1);
    }
  }
  const entries: BatchLabelEntry[] = [];
  for (const [label, count] of counts.entries()) {
    entries.push({
      label,
      count,
      state: count === nodes.length ? 'all' : 'partial',
    });
  }
  return entries;
}

interface WalkVisitContext {
  isTreeRoot: boolean;
  isSummaryTopic: boolean;
}

function collectTargetedNodes(
  snapshot: MindMapHistorySnapshot,
  targetSet: ReadonlySet<string>
): Array<{ node: MindMapNode; ctx: WalkVisitContext }> {
  const hits: Array<{ node: MindMapNode; ctx: WalkVisitContext }> = [];
  const walk = (n: MindMapNode, ctx: WalkVisitContext) => {
    if (targetSet.has(n.id)) hits.push({ node: n, ctx });
    for (const c of n.children ?? []) {
      walk(c, { isTreeRoot: false, isSummaryTopic: false });
    }
    for (const s of n.summaries ?? []) {
      walk(s.topic, { isTreeRoot: false, isSummaryTopic: true });
    }
  };
  walk(snapshot.root, { isTreeRoot: true, isSummaryTopic: false });
  for (const ft of snapshot.floatingTopics) {
    walk(ft.node, { isTreeRoot: true, isSummaryTopic: false });
  }
  return hits;
}

function mutateTargetedSnapshot(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[],
  mutator: (node: MindMapNode, ctx: WalkVisitContext) => boolean
): MindMapHistorySnapshot {
  if (targetIds.length === 0) return snapshot;
  const targetSet = new Set(targetIds);
  const next = cloneValue(snapshot);
  let changed = false;
  const walk = (n: MindMapNode, ctx: WalkVisitContext) => {
    if (targetSet.has(n.id)) {
      if (mutator(n, ctx)) changed = true;
    }
    for (const c of n.children ?? []) {
      walk(c, { isTreeRoot: false, isSummaryTopic: false });
    }
    for (const s of n.summaries ?? []) {
      walk(s.topic, { isTreeRoot: false, isSummaryTopic: true });
    }
  };
  walk(next.root, { isTreeRoot: true, isSummaryTopic: false });
  for (const ft of next.floatingTopics) {
    walk(ft.node, { isTreeRoot: true, isSummaryTopic: false });
  }
  return changed ? next : snapshot;
}

/**
 * Pure L2 batch branch-structure mutator.
 * Structurally guards against mutating tree roots (central / floating roots) or summary topics.
 */
export function applyBatchNodeStructure(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[],
  structure?: MindMapStructureType
): MindMapHistorySnapshot {
  return mutateTargetedSnapshot(snapshot, targetIds, (node, ctx) => {
    if (ctx.isTreeRoot || ctx.isSummaryTopic || node.isRoot) return false;
    if (node.structure === structure) return false;
    node.structure = structure;
    return true;
  });
}

/**
 * Pure L2 batch numbering mutator.
 * Passing `undefined` or `{ pattern: 'none' }` clears numbering across targets;
 * passing `{ tiered }` or `{ startsHere }` without `pattern` updates only active numbered nodes.
 */
export function applyBatchNodeNumbering(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[],
  update: BatchNumberingUpdate
): MindMapHistorySnapshot {
  return mutateTargetedSnapshot(snapshot, targetIds, (node) => {
    if (update === undefined || update.pattern === 'none') {
      if (!node.numbering) return false;
      node.numbering = undefined;
      return true;
    }
    if (update.pattern !== undefined) {
      const nextGap =
        update.gap !== undefined
          ? clampNumberingGap(update.gap)
          : node.numbering?.gap !== undefined
            ? clampNumberingGap(node.numbering.gap)
            : undefined;
      const nextCfg: MindMapNumberingConfig = {
        ...(node.numbering ?? {}),
        pattern: update.pattern,
        tiered: update.tiered ?? node.numbering?.tiered ?? true,
        ...(update.startsHere !== undefined
          ? { startsHere: update.startsHere }
          : node.numbering?.startsHere !== undefined
            ? { startsHere: node.numbering.startsHere }
            : {}),
        ...(nextGap !== undefined ? { gap: nextGap } : {}),
      };
      if (
        node.numbering &&
        node.numbering.pattern === nextCfg.pattern &&
        node.numbering.tiered === nextCfg.tiered &&
        node.numbering.startsHere === nextCfg.startsHere &&
        clampNumberingGap(node.numbering.gap) === clampNumberingGap(nextCfg.gap)
      ) {
        return false;
      }
      node.numbering = nextCfg;
      return true;
    }
    if (!node.numbering || node.numbering.pattern === 'none') return false;
    const nextCfg: MindMapNumberingConfig = {
      ...node.numbering,
      ...(update.tiered !== undefined ? { tiered: update.tiered } : {}),
      ...(update.startsHere !== undefined ? { startsHere: update.startsHere } : {}),
      ...(update.gap !== undefined ? { gap: clampNumberingGap(update.gap) } : {}),
    };
    if (
      nextCfg.tiered === node.numbering.tiered &&
      nextCfg.startsHere === node.numbering.startsHere &&
      clampNumberingGap(nextCfg.gap) === clampNumberingGap(node.numbering.gap)
    ) {
      return false;
    }
    node.numbering = nextCfg;
    return true;
  });
}

/**
 * Pure L2 batch image style/dimension mutator.
 * Safely skips nodes without an image and clamps numeric dimensions/opacity/border widths.
 */
export function applyBatchNodeImagePatch(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[],
  update: BatchImageUpdate
): MindMapHistorySnapshot {
  return mutateTargetedSnapshot(snapshot, targetIds, (node) => {
    if (!node.image) return false;
    if (update === undefined) {
      node.image = undefined;
      return true;
    }
    if (update === 'rotate-90') {
      node.image = {
        ...node.image,
        rotation: ((node.image.rotation ?? 0) + 90) % 360,
      };
      return true;
    }
    const nextImg: MindMapNodeImage = { ...node.image };
    let mutated = false;
    if (typeof update.width === 'number' && Number.isFinite(update.width)) {
      const w = Math.max(48, Math.min(360, Math.round(update.width)));
      if (nextImg.width !== w) {
        nextImg.width = w;
        mutated = true;
      }
    }
    if (typeof update.height === 'number' && Number.isFinite(update.height)) {
      const h = Math.max(36, Math.min(280, Math.round(update.height)));
      if (nextImg.height !== h) {
        nextImg.height = h;
        mutated = true;
      }
    }
    if (update.borderStyle !== undefined) {
      if (nextImg.borderStyle !== update.borderStyle) {
        nextImg.borderStyle = update.borderStyle;
        mutated = true;
      }
      if (!nextImg.borderWidth) {
        nextImg.borderWidth = 2;
        mutated = true;
      }
    }
    if ('borderColor' in update) {
      if (nextImg.borderColor !== update.borderColor) {
        nextImg.borderColor = update.borderColor;
        mutated = true;
      }
      if (update.borderColor && !nextImg.borderWidth) {
        nextImg.borderWidth = 2;
        mutated = true;
      }
    }
    if (typeof update.borderWidth === 'number' && Number.isFinite(update.borderWidth)) {
      const bw = Math.max(0, Math.min(MAX_STROKE_WIDTH, Math.round(update.borderWidth)));
      if (nextImg.borderWidth !== bw) {
        nextImg.borderWidth = bw;
        mutated = true;
      }
    }
    if (typeof update.shadow === 'boolean' && Boolean(nextImg.shadow) !== update.shadow) {
      nextImg.shadow = update.shadow;
      mutated = true;
    }
    if (typeof update.opacity === 'number' && Number.isFinite(update.opacity)) {
      const op = Math.max(0.1, Math.min(1, Number(update.opacity.toFixed(2))));
      if (nextImg.opacity !== op) {
        nextImg.opacity = op;
        mutated = true;
      }
    }
    if (!mutated) return false;
    node.image = nextImg;
    return true;
  });
}

/**
 * Pure L2 tri-state batch marker toggle:
 * - If ALL targeted nodes already carry `markerId`, removes it from all.
 * - Otherwise (`none` or `partial`), adds `markerId` to every targeted node missing it.
 */
export function applyBatchToggleMarker(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[],
  markerId: string
): MindMapHistorySnapshot {
  if (targetIds.length === 0 || !markerId) return snapshot;
  const targets = collectTargetedNodes(snapshot, new Set(targetIds));
  if (targets.length === 0) return snapshot;
  const state = summarizeTriState(targets, ({ node }) =>
    Boolean(node.markers?.includes(markerId))
  );
  const shouldRemove = state === 'all';
  return mutateTargetedSnapshot(snapshot, targetIds, (node) => {
    const cur = node.markers ?? [];
    const has = cur.includes(markerId);
    if (shouldRemove) {
      if (!has) return false;
      const next = cur.filter((m) => m !== markerId);
      node.markers = next.length > 0 ? next : undefined;
      return true;
    }
    if (has) return false;
    node.markers = [...cur, markerId];
    return true;
  });
}

function sanitizeLabel(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim();
}

/**
 * Pure L2 batch label mutator supporting union add, remove, and tri-state toggle.
 */
export function applyBatchMutateLabels(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[],
  op: BatchLabelOp
): MindMapHistorySnapshot {
  if (targetIds.length === 0) return snapshot;
  const targets = collectTargetedNodes(snapshot, new Set(targetIds));
  if (targets.length === 0) return snapshot;

  if (op.kind === 'clear') {
    return mutateTargetedSnapshot(snapshot, targetIds, (node) => {
      if (!node.labels || node.labels.length === 0) return false;
      node.labels = undefined;
      return true;
    });
  }

  if (op.kind === 'add') {
    const cleaned = Array.from(new Set(op.labels.map(sanitizeLabel).filter(Boolean)));
    if (cleaned.length === 0) return snapshot;
    return mutateTargetedSnapshot(snapshot, targetIds, (node) => {
      const cur = node.labels ?? [];
      let added = false;
      const next = [...cur];
      for (const lbl of cleaned) {
        if (!next.includes(lbl)) {
          next.push(lbl);
          added = true;
        }
      }
      if (!added) return false;
      node.labels = next;
      return true;
    });
  }

  const cleanLabel = sanitizeLabel(op.label);
  if (!cleanLabel) return snapshot;

  const shouldRemove =
    op.kind === 'remove'
      ? true
      : summarizeTriState(targets, ({ node }) => Boolean(node.labels?.includes(cleanLabel))) ===
        'all';

  return mutateTargetedSnapshot(snapshot, targetIds, (node) => {
    const cur = node.labels ?? [];
    const has = cur.includes(cleanLabel);
    if (shouldRemove) {
      if (!has) return false;
      const next = cur.filter((x) => x !== cleanLabel);
      node.labels = next.length > 0 ? next : undefined;
      return true;
    }
    if (has) return false;
    node.labels = [...cur, cleanLabel];
    return true;
  });
}

/**
 * Pure L2 tri-state batch todo presence toggle:
 * - If ALL targeted nodes already have a todo checkbox, removes `todo` from all.
 * - Otherwise, attaches `{ checked: false }` to nodes lacking `todo` (preserving existing checks).
 */
export function applyBatchToggleTodo(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[]
): MindMapHistorySnapshot {
  if (targetIds.length === 0) return snapshot;
  const targets = collectTargetedNodes(snapshot, new Set(targetIds));
  if (targets.length === 0) return snapshot;
  const state = summarizeTriState(targets, ({ node }) => Boolean(node.todo));
  const shouldClear = state === 'all';
  return mutateTargetedSnapshot(snapshot, targetIds, (node) => {
    if (shouldClear) {
      if (!node.todo) return false;
      node.todo = undefined;
      return true;
    }
    if (node.todo) return false;
    node.todo = { checked: false };
    return true;
  });
}

/**
 * Pure L2 tri-state batch subtree collapse toggle:
 * - Eligible nodes are non-main-root nodes with >= 1 child.
 * - If ANY eligible node is expanded, collapses all eligible nodes; otherwise expands all.
 */
export function applyBatchToggleCollapse(
  snapshot: MindMapHistorySnapshot,
  targetIds: readonly string[]
): MindMapHistorySnapshot {
  if (targetIds.length === 0) return snapshot;
  const targets = collectTargetedNodes(snapshot, new Set(targetIds)).filter(
    ({ node }) => !node.isRoot && Boolean(node.children && node.children.length > 0)
  );
  if (targets.length === 0) return snapshot;
  const shouldCollapse = targets.some(({ node }) => !node.collapsed);
  const eligibleIds = targets.map(({ node }) => node.id);
  return mutateTargetedSnapshot(snapshot, eligibleIds, (node) => {
    if (Boolean(node.collapsed) === shouldCollapse) return false;
    node.collapsed = shouldCollapse;
    return true;
  });
}

/**
 * Pure L2 linear-list multi-selection state transition (Ctrl/Cmd toggle + Shift range).
 * Preserves anchor across consecutive Shift-range clicks and guards against empty selection on toggle.
 */
export function computeLinearMultiSelection(
  input: LinearSelectionTransitionInput
): LinearSelectionTransitionResult {
  const { orderedIds, selectedIds, anchorId, clickedId, ctrlOrMeta, shift } = input;
  const clickedIdx = orderedIds.indexOf(clickedId);
  if (clickedIdx < 0) {
    return { nextSelectedIds: [...selectedIds], nextAnchorId: anchorId };
  }

  if (shift) {
    let effectiveAnchor =
      anchorId && orderedIds.includes(anchorId) ? anchorId : null;
    if (!effectiveAnchor) {
      for (let i = selectedIds.length - 1; i >= 0; i -= 1) {
        if (orderedIds.includes(selectedIds[i])) {
          effectiveAnchor = selectedIds[i];
          break;
        }
      }
    }
    if (!effectiveAnchor) {
      effectiveAnchor = clickedId;
    }
    const anchorIdx = orderedIds.indexOf(effectiveAnchor);
    const start = Math.min(anchorIdx, clickedIdx);
    const end = Math.max(anchorIdx, clickedIdx);
    const rangeSlice = orderedIds.slice(start, end + 1);

    if (ctrlOrMeta) {
      const merged = new Set(selectedIds);
      for (const id of rangeSlice) merged.add(id);
      return {
        nextSelectedIds: Array.from(merged),
        nextAnchorId: effectiveAnchor,
      };
    }
    return {
      nextSelectedIds: rangeSlice,
      nextAnchorId: effectiveAnchor,
    };
  }

  if (ctrlOrMeta) {
    const next = new Set(selectedIds);
    if (next.has(clickedId)) {
      if (next.size > 1) next.delete(clickedId);
    } else {
      next.add(clickedId);
    }
    return {
      nextSelectedIds: Array.from(next),
      nextAnchorId: clickedId,
    };
  }

  return {
    nextSelectedIds: [clickedId],
    nextAnchorId: clickedId,
  };
}
