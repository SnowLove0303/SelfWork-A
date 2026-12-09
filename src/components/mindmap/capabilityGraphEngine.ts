/**
 * L2 Pure MindMap Capability Graph Query, Dependency Traversal, Catalog Projection & Validation Engine.
 * Zero I/O, zero hardcoded user data; operates purely over L1 Capability Graph + L1 Catalogs.
 */

import type { MindMapNode } from '../../types/mindmap.ts';
import { MINDMAP_COLOR_THEMES } from '../../types/mindmap.ts';
import type {
  CapabilityDomainId,
  CapabilityOperationNode,
  CapabilityRecipe,
  MindMapBatchOp,
  MindMapCapabilityGraph,
} from '../../types/mindmapCapability.ts';
import {
  MINDMAP_MARKER_CATEGORIES,
  MINDMAP_STRUCTURE_SPECS,
  MINDMAP_TEMPLATES,
} from './catalogs.ts';
import { FONT_FAMILY_OPTIONS, QUICK_STYLE_PRESETS, XMIND_NODE_SHAPES } from './styleEngine.ts';
import { MINDMAP_STICKERS } from './stickerCatalog.ts';
import {
  ARROW_SHAPE_SPECS,
  BORDER_WIDTH_VALUES,
  BOUNDARY_SHAPE_IDS,
  BRANCH_STYLE_SPECS,
  CALLOUT_SHAPE_IDS,
  DEFAULT_NUMBERING_GAP,
  FILL_PATTERN_SPECS,
  LINE_PATTERN_SPECS,
  MAX_NUMBERING_GAP,
  MIN_NUMBERING_GAP,
  MINDMAP_SKELETON_PRESETS,
  NUMBERING_GAP_PRESETS,
  NUMBERING_PATTERN_SPECS,
  RAINBOW_PALETTE_PRESETS,
  SUMMARY_SHAPE_IDS,
  XMIND_FONT_SIZE_PRESETS,
} from './themeCatalog.ts';
import type { MindMapColorThemePreset } from '../../types/mindmap.ts';

export interface CapabilityCatalogBundle {
  structures: Array<{ id: string; label: string; allowOnBranch: boolean }>;
  shapes: Array<{ id: string; label: string }>;
  branchStyles: Array<{ id: string; label: string }>;
  linePatterns: Array<{ id: string; label: string }>;
  arrows: Array<{ id: string; label: string; hollow?: boolean }>;
  skeletons: Array<{ id: string; label: string }>;
  themes: Array<{ id: string; label: string; surfaceMode: string }>;
  rainbowPalettes: Array<{ id: string; label: string }>;
  quickStyles: Array<{ id: string; label: string }>;
  fillPatterns: Array<{ id: string; label: string }>;
  fontFamilies: Array<{ id: string; label: string }>;
  fontSizes: readonly number[];
  borderWidths: readonly number[];
  numberingPatterns: Array<{ id: string; label: string }>;
  numberingGap: { default: number; min: number; max: number; presets: readonly number[] };
  markerCategories: Array<{ id: string; label: string; markerIds: string[] }>;
  stickers: Array<{ id: string; label: string; category: string }>;
  templates: Array<{ id: string; title: string; category: string }>;
  boundaryShapes: readonly string[];
  calloutShapes: readonly string[];
  summaryShapes: readonly string[];
}

export function buildCapabilityCatalogBundle(
  sections?: readonly string[],
  customThemes: readonly MindMapColorThemePreset[] = []
): Partial<CapabilityCatalogBundle> {
  const full: CapabilityCatalogBundle = {
    structures: MINDMAP_STRUCTURE_SPECS.map((s) => ({
      id: s.id,
      label: s.label,
      allowOnBranch: Boolean(s.allowOnBranch),
    })),
    shapes: XMIND_NODE_SHAPES.map((s) => ({ id: s.v, label: s.label })),
    branchStyles: BRANCH_STYLE_SPECS.map((s) => ({ id: s.id, label: s.label })),
    linePatterns: LINE_PATTERN_SPECS.map((s) => ({ id: s.id, label: s.label })),
    arrows: ARROW_SHAPE_SPECS.map((s) => ({ id: s.id, label: s.label })),
    skeletons: MINDMAP_SKELETON_PRESETS.map((s) => ({ id: s.id, label: s.label })),
    themes: [...MINDMAP_COLOR_THEMES, ...customThemes].map((t) => ({
      id: t.id,
      label: t.label,
      surfaceMode: t.surfaceMode ?? 'dark',
    })),
    rainbowPalettes: RAINBOW_PALETTE_PRESETS.map((p) => ({ id: p.id, label: p.label })),
    quickStyles: QUICK_STYLE_PRESETS.map((q) => ({ id: q.id, label: q.label })),
    fillPatterns: FILL_PATTERN_SPECS.map((f) => ({ id: f.id, label: f.label })),
    fontFamilies: FONT_FAMILY_OPTIONS.map((f) => ({ id: f.id, label: f.label })),
    fontSizes: XMIND_FONT_SIZE_PRESETS,
    borderWidths: BORDER_WIDTH_VALUES,
    numberingPatterns: NUMBERING_PATTERN_SPECS.map((n) => ({ id: n.id, label: n.label })),
    numberingGap: {
      default: DEFAULT_NUMBERING_GAP,
      min: MIN_NUMBERING_GAP,
      max: MAX_NUMBERING_GAP,
      presets: NUMBERING_GAP_PRESETS,
    },
    markerCategories: MINDMAP_MARKER_CATEGORIES.map((c) => ({
      id: c.id,
      label: c.label,
      markerIds: c.markers.map((m) => m.id),
    })),
    stickers: MINDMAP_STICKERS.map((s) => ({
      id: s.id,
      label: s.label,
      category: s.category,
    })),
    templates: MINDMAP_TEMPLATES.map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
    })),
    boundaryShapes: BOUNDARY_SHAPE_IDS,
    calloutShapes: CALLOUT_SHAPE_IDS,
    summaryShapes: SUMMARY_SHAPE_IDS,
  };
  if (!sections || sections.length === 0) return full;
  const out: Record<string, unknown> = {};
  for (const key of sections) {
    if (key in full) {
      out[key] = full[key as keyof CapabilityCatalogBundle];
    }
  }
  return out as Partial<CapabilityCatalogBundle>;
}

export interface CapabilityOverviewResult {
  version: string;
  totalDomains: number;
  totalOperations: number;
  totalRecipes: number;
  distinctMcpTools: string[];
  domains: Array<{
    id: CapabilityDomainId;
    label: string;
    description: string;
    operationCount: number;
    mcpTools: string[];
  }>;
  operations?: Array<{
    id: string;
    domain: CapabilityDomainId;
    summary: string;
    mcpTool: string;
    batchOpType?: string;
  }>;
  recipes?: Array<{
    id: string;
    title: string;
    goal: string;
    stepCount: number;
    steps: string[];
  }>;
  quickStartHint: string;
}

export function getCapabilityOverview(
  graph: MindMapCapabilityGraph,
  options: { includeOperations?: boolean; includeRecipes?: boolean } = {}
): CapabilityOverviewResult {
  const toolSet = new Set<string>();
  const domains = graph.domains.map((d) => {
    const ops = graph.operations.filter((op) => op.domain === d.id);
    const tools = Array.from(new Set(ops.map((op) => op.binding.mcpTool)));
    tools.forEach((t) => toolSet.add(t));
    return {
      id: d.id,
      label: d.label,
      description: d.description,
      operationCount: ops.length,
      mcpTools: tools,
    };
  });
  return {
    version: graph.version,
    totalDomains: graph.domains.length,
    totalOperations: graph.operations.length,
    totalRecipes: graph.recipes.length,
    distinctMcpTools: Array.from(toolSet).sort(),
    domains,
    ...(options.includeOperations
      ? {
          operations: graph.operations.map((op) => ({
            id: op.id,
            domain: op.domain,
            summary: op.summary,
            mcpTool: op.binding.mcpTool,
            ...(op.binding.batchOpType ? { batchOpType: op.binding.batchOpType } : {}),
          })),
        }
      : {}),
    ...(options.includeRecipes
      ? {
          recipes: graph.recipes.map((r) => ({
            id: r.id,
            title: r.title,
            goal: r.goal,
            stepCount: r.steps.length,
            steps: r.steps.map((s) => s.opId),
          })),
        }
      : {}),
    quickStartHint:
      'Call mindmap_graph_discover(intent/domain) or pass includeOperations=true / read selfwork://graph/full for complete capabilities, valid catalog IDs, and golden recipes.',
  };
}

function tokenizeIntent(raw: string): string[] {
  const lower = raw.trim().toLowerCase();
  if (!lower) return [];
  const latin = lower.match(/[a-z0-9_.-]+/g) ?? [];
  const cjkChunks = lower.match(/[\u4e00-\u9fff]+/g) ?? [];
  const cjkTokens: string[] = [];
  for (const chunk of cjkChunks) {
    cjkTokens.push(chunk);
    if (chunk.length >= 2) {
      for (let i = 0; i < chunk.length - 1; i += 1) {
        cjkTokens.push(chunk.slice(i, i + 2));
      }
    }
  }
  return Array.from(new Set([...latin, ...cjkTokens]));
}

function scoreTextMatch(tokens: readonly string[], haystack: string, keywords: readonly string[]): number {
  const hay = haystack.toLowerCase();
  const kwLower = keywords.map((k) => k.toLowerCase());
  let score = 0;
  for (const tok of tokens) {
    if (kwLower.some((kw) => kw === tok)) score += 6;
    else if (kwLower.some((kw) => kw.includes(tok) || (tok.length >= 2 && tok.includes(kw)))) score += 3;
    if (hay.includes(tok)) score += 2;
  }
  return score;
}

export interface CapabilityDiscoveryResult {
  query: string;
  matchedOperations: Array<{
    id: string;
    domain: CapabilityDomainId;
    summary: string;
    mcpTool: string;
    batchOpType?: string;
    apiRoute: string;
    requires: string[];
    goldenExample: CapabilityOperationNode['goldenExample'];
  }>;
  prerequisiteChain: Array<{ id: string; mcpTool: string; summary: string }>;
  matchedRecipes: CapabilityRecipe[];
  referencedCatalogs: Partial<CapabilityCatalogBundle>;
}

export function discoverCapabilities(
  graph: MindMapCapabilityGraph,
  intent: string,
  options: { domain?: CapabilityDomainId; limit?: number } = {}
): CapabilityDiscoveryResult {
  const maxCeiling = Math.max(24, graph.operations.length);
  const tokens = tokenizeIntent(intent);
  const defaultLimit = tokens.length === 0 ? maxCeiling : 8;
  const limit = Math.max(1, Math.min(maxCeiling, Math.floor(options.limit ?? defaultLimit)));
  const opById = new Map(graph.operations.map((o) => [o.id, o]));
  const domainById = new Map(graph.domains.map((d) => [d.id, d]));

  const candidates = options.domain
    ? graph.operations.filter((op) => op.domain === options.domain)
    : graph.operations;

  const scored = candidates
    .map((op) => {
      const dom = domainById.get(op.domain);
      const opScore =
        tokens.length === 0
          ? 1
          : scoreTextMatch(
              tokens,
              `${op.id} ${op.entity} ${op.summary} ${op.binding.mcpTool} ${op.binding.batchOpType ?? ''}`,
              [...op.keywords, ...(dom?.keywords ?? [])]
            );
      return { op, score: opScore };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const matchedOps = scored.map((s) => s.op);

  // Transitive BFS prerequisite expansion (dependency graph traversal)
  const prereqIds = new Set<string>();
  const matchedIdSet = new Set(matchedOps.map((o) => o.id));
  const queue = matchedOps.flatMap((o) => o.requires ?? []);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (prereqIds.has(cur) || matchedIdSet.has(cur)) continue;
    const node = opById.get(cur);
    if (!node) continue;
    prereqIds.add(cur);
    for (const req of node.requires ?? []) {
      queue.push(req);
    }
  }

  const catalogRefSet = new Set<string>();
  for (const op of matchedOps) {
    for (const ref of op.catalogRefs ?? []) catalogRefSet.add(ref);
  }

  const matchedRecipes = graph.recipes
    .map((r) => ({
      recipe: r,
      score:
        tokens.length === 0
          ? 1
          : scoreTextMatch(tokens, `${r.title} ${r.goal}`, r.keywords),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, tokens.length === 0 ? graph.recipes.length : 4)
    .map((item) => item.recipe);

  return {
    query: intent,
    matchedOperations: matchedOps.map((op) => ({
      id: op.id,
      domain: op.domain,
      summary: op.summary,
      mcpTool: op.binding.mcpTool,
      batchOpType: op.binding.batchOpType,
      apiRoute: op.binding.apiRoute,
      requires: [...(op.requires ?? [])],
      goldenExample: op.goldenExample,
    })),
    prerequisiteChain: Array.from(prereqIds).map((id) => {
      const n = opById.get(id)!;
      return { id: n.id, mcpTool: n.binding.mcpTool, summary: n.summary };
    }),
    matchedRecipes,
    referencedCatalogs:
      catalogRefSet.size > 0 ? buildCapabilityCatalogBundle(Array.from(catalogRefSet)) : {},
  };
}

export interface CapabilityExplanationResult {
  found: boolean;
  kind?: 'operation' | 'recipe';
  operation?: CapabilityOperationNode;
  recipe?: CapabilityRecipe;
  upstreamPrerequisites?: Array<{ id: string; mcpTool: string; summary: string }>;
  downstreamDependents?: Array<{ id: string; mcpTool: string; summary: string }>;
  referencedCatalogs?: Partial<CapabilityCatalogBundle>;
}

export function explainCapability(
  graph: MindMapCapabilityGraph,
  id: string
): CapabilityExplanationResult {
  const trimmed = id.trim();
  const op = graph.operations.find(
    (o) => o.id === trimmed || o.binding.batchOpType === trimmed || o.binding.mcpTool === trimmed
  );
  if (op) {
    const opById = new Map(graph.operations.map((o) => [o.id, o]));
    const upstream = (op.requires ?? [])
      .map((reqId) => opById.get(reqId))
      .filter((x): x is CapabilityOperationNode => Boolean(x))
      .map((x) => ({ id: x.id, mcpTool: x.binding.mcpTool, summary: x.summary }));
    const downstream = graph.operations
      .filter((other) => other.requires?.includes(op.id))
      .map((x) => ({ id: x.id, mcpTool: x.binding.mcpTool, summary: x.summary }));
    return {
      found: true,
      kind: 'operation',
      operation: op,
      upstreamPrerequisites: upstream,
      downstreamDependents: downstream,
      referencedCatalogs:
        op.catalogRefs && op.catalogRefs.length > 0
          ? buildCapabilityCatalogBundle(op.catalogRefs)
          : undefined,
    };
  }
  const recipe = graph.recipes.find((r) => r.id === trimmed);
  if (recipe) {
    return { found: true, kind: 'recipe', recipe };
  }
  return { found: false };
}

export interface BatchOpValidationResult {
  valid: boolean;
  errors: Array<{ index: number; opType: string; message: string }>;
}

const VALID_SHAPES = new Set<string>(XMIND_NODE_SHAPES.map((s) => s.v));
const VALID_STRUCTURES = new Set<string>(MINDMAP_STRUCTURE_SPECS.map((s) => s.id));
const VALID_NUMBERING = new Set<string>(NUMBERING_PATTERN_SPECS.map((s) => s.id));
const VALID_LINE_PATTERNS = new Set<string>(LINE_PATTERN_SPECS.map((s) => s.id));
const VALID_ARROWS = new Set<string>(ARROW_SHAPE_SPECS.map((s) => s.id));
const VALID_FILL_PATTERNS = new Set<string>(FILL_PATTERN_SPECS.map((s) => s.id));
const VALID_BOUNDARY_SHAPES = new Set<string>(BOUNDARY_SHAPE_IDS);
const VALID_CALLOUT_SHAPES = new Set<string>(CALLOUT_SHAPE_IDS);
const VALID_SUMMARY_SHAPES = new Set<string>(SUMMARY_SHAPE_IDS);

export const VALID_BATCH_OP_TYPES = new Set<string>([
  'add_subtree',
  'add_sibling',
  'insert_parent',
  'update_node',
  'delete_nodes',
  'duplicate_node',
  'move_node',
  'reorder_sibling',
  'indent_node',
  'outdent_node',
  'sort_children',
  'fold_to_level',
  'keep_text_only',
  'set_labels',
  'toggle_marker',
  'set_todo',
  'set_task',
  'style_nodes',
  'reset_node_styles',
  'set_numbering',
  'upsert_boundary',
  'delete_boundary',
  'upsert_summary',
  'delete_summary',
  'upsert_callout',
  'delete_callout',
  'upsert_relationship',
  'delete_relationship',
  'create_floating_topic',
  'move_floating_topic',
  'align_floating_topics',
  'distribute_floating_topics',
  'upsert_zone',
  'delete_zone',
  'fit_zone_to_content',
  'zone_z_order',
  'move_main_tree',
  'replace_text',
]);

export function validateBatchOps(ops: readonly MindMapBatchOp[]): BatchOpValidationResult {
  const errors: Array<{ index: number; opType: string; message: string }> = [];
  if (!Array.isArray(ops) || ops.length === 0) {
    return {
      valid: false,
      errors: [{ index: -1, opType: 'batch', message: 'ops array must be non-empty' }],
    };
  }
  ops.forEach((op, index) => {
    if (!op || typeof op !== 'object' || typeof op.type !== 'string') {
      errors.push({ index, opType: 'unknown', message: 'Operation must be an object with string type' });
      return;
    }
    if (!VALID_BATCH_OP_TYPES.has(op.type)) {
      errors.push({ index, opType: op.type, message: `Unsupported batch operation type "${op.type}"` });
      return;
    }
    switch (op.type) {
      case 'add_subtree':
        if (!op.parentId || !Array.isArray(op.nodes) || op.nodes.length === 0) {
          errors.push({ index, opType: op.type, message: 'parentId and non-empty nodes[] required' });
        }
        break;
      case 'update_node':
        if (!op.nodeId) {
          errors.push({ index, opType: op.type, message: 'nodeId required' });
        }
        if (op.structure && !VALID_STRUCTURES.has(op.structure)) {
          errors.push({ index, opType: op.type, message: `Invalid structure "${op.structure}"` });
        }
        break;
      case 'set_numbering':
        if (!op.targetId) {
          errors.push({ index, opType: op.type, message: 'targetId required' });
        }
        if (op.numbering && !VALID_NUMBERING.has(op.numbering.pattern)) {
          errors.push({ index, opType: op.type, message: `Invalid numbering pattern "${op.numbering.pattern}"` });
        }
        break;
      case 'style_nodes':
        if (!op.selector || typeof op.selector !== 'object') {
          errors.push({ index, opType: op.type, message: 'selector required' });
        }
        if (op.style?.shape && !VALID_SHAPES.has(op.style.shape)) {
          errors.push({ index, opType: op.type, message: `Invalid shape "${op.style.shape}"` });
        }
        if (op.style?.lineStyle && !VALID_LINE_PATTERNS.has(op.style.lineStyle)) {
          errors.push({ index, opType: op.type, message: `Invalid lineStyle "${op.style.lineStyle}"` });
        }
        if (op.style?.fillPattern && !VALID_FILL_PATTERNS.has(op.style.fillPattern)) {
          errors.push({ index, opType: op.type, message: `Invalid fillPattern "${op.style.fillPattern}"` });
        }
        if (op.style?.branchArrowEnd && !VALID_ARROWS.has(op.style.branchArrowEnd)) {
          errors.push({ index, opType: op.type, message: `Invalid branchArrowEnd "${op.style.branchArrowEnd}"` });
        }
        break;
      case 'upsert_boundary':
        if (!op.hostNodeId || !op.boundary) {
          errors.push({ index, opType: op.type, message: 'hostNodeId and boundary required' });
        } else if (op.boundary.shape && !VALID_BOUNDARY_SHAPES.has(op.boundary.shape)) {
          errors.push({ index, opType: op.type, message: `Invalid boundary shape "${op.boundary.shape}"` });
        }
        break;
      case 'upsert_summary':
        if (!op.hostNodeId || !op.summary) {
          errors.push({ index, opType: op.type, message: 'hostNodeId and summary required' });
        } else {
          if (
            typeof op.summary.rangeStart === 'number' &&
            typeof op.summary.rangeEnd === 'number' &&
            op.summary.rangeStart > op.summary.rangeEnd
          ) {
            errors.push({ index, opType: op.type, message: 'summary rangeStart must be <= rangeEnd' });
          }
          if (op.summary.bracketShape && !VALID_SUMMARY_SHAPES.has(op.summary.bracketShape)) {
            errors.push({ index, opType: op.type, message: `Invalid summary bracketShape "${op.summary.bracketShape}"` });
          }
        }
        break;
      case 'upsert_callout':
        if (!op.hostNodeId || !op.callout) {
          errors.push({ index, opType: op.type, message: 'hostNodeId and callout required' });
        } else if (op.callout.shape && !VALID_CALLOUT_SHAPES.has(op.callout.shape)) {
          errors.push({ index, opType: op.type, message: `Invalid callout shape "${op.callout.shape}"` });
        }
        break;
      case 'upsert_relationship':
        if (!op.relationship?.sourceId || !op.relationship?.targetId) {
          errors.push({ index, opType: op.type, message: 'relationship.sourceId and targetId required' });
        }
        break;
      default:
        break;
    }
  });
  return { valid: errors.length === 0, errors };
}

/**
 * Projects the L1 Capability Graph into a real MindMapNode tree so users can visually inspect
 * all SelfWork MindMap & MCP capabilities directly on the MindMap canvas.
 */
export function exportCapabilityGraphAsMindMap(graph: MindMapCapabilityGraph): MindMapNode {
  return {
    id: 'cap-graph-root',
    title: `玄枢思维导图能力图谱 v${graph.version}`,
    isRoot: true,
    note: `共 ${graph.domains.length} 大能力域、${graph.operations.length} 项原子操作、${graph.recipes.length} 套 Agent 复合配方。`,
    children: graph.domains.map((domain) => {
      const ops = graph.operations.filter((o) => o.domain === domain.id);
      return {
        id: `cap-dom-${domain.id}`,
        title: `${domain.label} (${ops.length})`,
        note: domain.description,
        children: ops.map((op) => ({
          id: `cap-op-${op.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          title: `${op.id}`,
          note: `${op.summary}\nMCP: ${op.binding.mcpTool}${op.binding.batchOpType ? ` (${op.binding.batchOpType})` : ''}\nAPI: ${op.binding.apiRoute}`,
          labels: [op.binding.mcpTool],
        })),
      };
    }),
  };
}
