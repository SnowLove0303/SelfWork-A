/**
 * L3 Boundary Anti-Corruption Layer (ACL) for SelfWork MindMap MCP Server.
 *
 * Isolates unambiguous Agent alias normalization, actionable enum-enriched validation
 * error messages, and fuzzy unknown-tool suggestions strictly at the MCP boundary
 * so L2 core engines remain 100% pure and strict.
 */

import type { MindMapNodeStyle } from '../src/types/mindmap.ts';
import type {
  MindMapBatchOp,
  MindMapNodeSelector,
  MindMapSheetDesignPatch,
  MindMapSubtreeSeed,
} from '../src/types/mindmapCapability.ts';
import { MINDMAP_STRUCTURE_SPECS } from '../src/components/mindmap/catalogs.ts';
import { XMIND_NODE_SHAPES } from '../src/components/mindmap/styleEngine.ts';
import { BRANCH_STYLE_SPECS } from '../src/components/mindmap/themeCatalog.ts';
import { VALID_BATCH_OP_TYPES } from '../src/components/mindmap/capabilityGraphEngine.ts';

const MAX_SEED_DEPTH = 64;

// ==================== Declarative L1 Alias Tables (Map — Zero Prototype-Lookup Hazard) ====================

export const SHAPE_ALIAS_MAP: ReadonlyMap<string, string> = new Map([
  ['rounded-rect', 'rounded'],
  ['round-rect', 'rounded'],
  ['rounded-rectangle', 'rounded'],
  ['stadium', 'pill'],
  ['rectangle', 'rect'],
  ['box', 'rect'],
  ['circle', 'ellipse'],
]);

export const BRANCH_STYLE_ALIAS_MAP: ReadonlyMap<string, string> = new Map([
  ['bezier', 'curve'],
  ['smooth', 'curve'],
  ['orthogonal', 'elbow'],
  ['line', 'straight'],
]);

export const STRUCTURE_ALIAS_MAP: ReadonlyMap<string, string> = new Map([
  ['balanced', 'both'],
  ['mindmap', 'both'],
  ['logic-right', 'right'],
  ['logic-left', 'left'],
  ['org', 'org-down'],
  ['fishbone', 'fishbone-l'],
  ['timeline', 'timeline-h'],
]);

export const ROLE_ALIAS_MAP: ReadonlyMap<string, string> = new Map([
  ['root', 'central'],
  ['branch', 'main'],
]);

const VALID_STRUCTURE_IDS = new Set<string>(MINDMAP_STRUCTURE_SPECS.map((s) => s.id));
const VALID_BRANCH_STYLE_IDS = new Set<string>(BRANCH_STYLE_SPECS.map((s) => s.id));

// ==================== L3 Normalizers ====================

export function normalizeNodeStyle(
  rawStyle: unknown,
  pathPrefix: string,
  notes: string[],
): Partial<MindMapNodeStyle> {
  if (!rawStyle || typeof rawStyle !== 'object' || Array.isArray(rawStyle)) {
    return {};
  }
  const style = { ...(rawStyle as Record<string, unknown>) };
  if (typeof style.shape === 'string') {
    const key = style.shape.trim().toLowerCase();
    const mapped = SHAPE_ALIAS_MAP.get(key);
    if (mapped) {
      notes.push(`${pathPrefix}.shape: "${style.shape}" -> "${mapped}"`);
      style.shape = mapped;
    }
  }
  return style as Partial<MindMapNodeStyle>;
}

export function normalizeNodeSelector(
  rawSelector: unknown,
  pathPrefix: string,
  notes: string[],
): MindMapNodeSelector {
  if (!rawSelector || typeof rawSelector !== 'object' || Array.isArray(rawSelector)) {
    return {};
  }
  const sel = { ...(rawSelector as Record<string, unknown>) };
  if (typeof sel.role === 'string') {
    const key = sel.role.trim().toLowerCase();
    const mapped = ROLE_ALIAS_MAP.get(key) ?? key;
    notes.push(`${pathPrefix}.role: "${sel.role}" -> ["${mapped}"]`);
    sel.role = [mapped];
  } else if (Array.isArray(sel.role)) {
    sel.role = sel.role.map((r) => {
      if (typeof r === 'string') {
        const key = r.trim().toLowerCase();
        const mapped = ROLE_ALIAS_MAP.get(key);
        if (mapped) {
          notes.push(`${pathPrefix}.role: "${r}" -> "${mapped}"`);
          return mapped;
        }
        return key;
      }
      return r;
    });
  }
  return sel as MindMapNodeSelector;
}

function normalizeSubtreeSeed(
  rawSeed: unknown,
  pathPrefix: string,
  notes: string[],
  depth = 0,
): MindMapSubtreeSeed {
  if (!rawSeed || typeof rawSeed !== 'object' || Array.isArray(rawSeed)) {
    return { title: '新主题' };
  }
  const seed = { ...(rawSeed as Record<string, unknown>) };
  if (seed.style && typeof seed.style === 'object') {
    seed.style = normalizeNodeStyle(seed.style, `${pathPrefix}.style`, notes);
  }
  if (typeof seed.structure === 'string') {
    const mapped = STRUCTURE_ALIAS_MAP.get(seed.structure.trim().toLowerCase());
    if (mapped) {
      notes.push(`${pathPrefix}.structure: "${seed.structure}" -> "${mapped}"`);
      seed.structure = mapped;
    }
  }
  if (Array.isArray(seed.children)) {
    if (depth >= MAX_SEED_DEPTH) {
      notes.push(`${pathPrefix}: truncated children beyond max depth ${MAX_SEED_DEPTH}`);
      seed.children = [];
    } else {
      seed.children = seed.children.map((c, idx) =>
        normalizeSubtreeSeed(c, `${pathPrefix}.children[${idx}]`, notes, depth + 1),
      );
    }
  }
  return seed as unknown as MindMapSubtreeSeed;
}

export function normalizeBatchOps(rawOps: unknown): {
  ops: MindMapBatchOp[];
  normalizedNotes: string[];
} {
  const normalizedNotes: string[] = [];
  if (!Array.isArray(rawOps)) {
    return { ops: [], normalizedNotes };
  }

  const ops = rawOps.map((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return rawItem as MindMapBatchOp;
    }
    const item = { ...(rawItem as Record<string, unknown>) };
    const prefix = `op[${idx}]`;

    // Alias: { op: '...' } -> { type: '...' }
    if (typeof item.type !== 'string' && typeof item.op === 'string') {
      item.type = item.op;
      delete item.op;
      normalizedNotes.push(`${prefix}: mapped "op" -> "type" ("${item.type}")`);
    }

    const opType = typeof item.type === 'string' ? item.type : '';

    if (opType === 'add_subtree') {
      if (!Array.isArray(item.nodes) && item.subtree && typeof item.subtree === 'object') {
        item.nodes = [item.subtree];
        delete item.subtree;
        normalizedNotes.push(`${prefix}: wrapped "subtree" -> "nodes: [subtree]"`);
      }
      if (Array.isArray(item.nodes)) {
        item.nodes = item.nodes.map((n, nIdx) =>
          normalizeSubtreeSeed(n, `${prefix}.nodes[${nIdx}]`, normalizedNotes),
        );
      }
    } else if (opType === 'add_sibling' || opType === 'create_floating_topic') {
      if (item.node && typeof item.node === 'object') {
        item.node = normalizeSubtreeSeed(item.node, `${prefix}.node`, normalizedNotes);
      }
    } else if (opType === 'upsert_summary') {
      if (item.summary && typeof item.summary === 'object' && !Array.isArray(item.summary)) {
        const sum = { ...(item.summary as Record<string, unknown>) };
        if (sum.topic && typeof sum.topic === 'object') {
          sum.topic = normalizeSubtreeSeed(sum.topic, `${prefix}.summary.topic`, normalizedNotes);
        }
        item.summary = sum;
      }
    } else if (opType === 'style_nodes') {
      if (item.selector) {
        item.selector = normalizeNodeSelector(item.selector, `${prefix}.selector`, normalizedNotes);
      }
      if (item.style) {
        item.style = normalizeNodeStyle(item.style, `${prefix}.style`, normalizedNotes);
      }
    } else if (opType === 'reset_node_styles') {
      if (item.selector) {
        item.selector = normalizeNodeSelector(item.selector, `${prefix}.selector`, normalizedNotes);
      }
    } else if (opType === 'upsert_relationship') {
      if (item.relationship && typeof item.relationship === 'object' && !Array.isArray(item.relationship)) {
        const rel = { ...(item.relationship as Record<string, unknown>) };
        if (typeof rel.sourceId !== 'string' && typeof rel.fromId === 'string') {
          rel.sourceId = rel.fromId;
          delete rel.fromId;
          normalizedNotes.push(`${prefix}.relationship: mapped "fromId" -> "sourceId"`);
        }
        if (typeof rel.targetId !== 'string' && typeof rel.toId === 'string') {
          rel.targetId = rel.toId;
          delete rel.toId;
          normalizedNotes.push(`${prefix}.relationship: mapped "toId" -> "targetId"`);
        }
        item.relationship = rel;
      } else if (typeof item.fromNodeId === 'string' || typeof item.toNodeId === 'string') {
        const rel: Record<string, unknown> = {
          sourceId: item.fromNodeId ?? item.sourceId,
          targetId: item.toNodeId ?? item.targetId,
        };
        if (typeof item.label === 'string') rel.label = item.label;
        item.relationship = rel;
        delete item.fromNodeId;
        delete item.toNodeId;
        delete item.label;
        normalizedNotes.push(`${prefix}: wrapped flat fromNodeId/toNodeId -> "relationship"`);
      }
    } else if (opType === 'update_node' && typeof item.structure === 'string') {
      const mapped = STRUCTURE_ALIAS_MAP.get(item.structure.trim().toLowerCase());
      if (mapped) {
        normalizedNotes.push(`${prefix}.structure: "${item.structure}" -> "${mapped}"`);
        item.structure = mapped;
      }
    }

    return item as unknown as MindMapBatchOp;
  });

  return { ops, normalizedNotes };
}

export function normalizeSheetDesignPatch(rawDesign: unknown): {
  design: MindMapSheetDesignPatch;
  normalizedNotes: string[];
} {
  const normalizedNotes: string[] = [];
  if (!rawDesign || typeof rawDesign !== 'object' || Array.isArray(rawDesign)) {
    return { design: {}, normalizedNotes };
  }
  const patch = { ...(rawDesign as Record<string, unknown>) };

  // Canonical field in L2 `applySheetDesignPatch` is `layout`; map `structure` -> `layout`
  if (typeof patch.layout !== 'string' && typeof patch.structure === 'string') {
    patch.layout = patch.structure;
    delete patch.structure;
    normalizedNotes.push('design: mapped "structure" -> "layout"');
  } else if ('structure' in patch) {
    delete patch.structure;
  }

  if (typeof patch.layout === 'string') {
    const mapped = STRUCTURE_ALIAS_MAP.get(patch.layout.trim().toLowerCase());
    if (mapped) {
      normalizedNotes.push(`design.layout: "${patch.layout}" -> "${mapped}"`);
      patch.layout = mapped;
    }
  }
  if (typeof patch.branchStyle === 'string') {
    const mapped = BRANCH_STYLE_ALIAS_MAP.get(patch.branchStyle.trim().toLowerCase());
    if (mapped) {
      normalizedNotes.push(`design.branchStyle: "${patch.branchStyle}" -> "${mapped}"`);
      patch.branchStyle = mapped;
    }
  }

  return { design: patch as MindMapSheetDesignPatch, normalizedNotes };
}

export function validateSheetDesignPatch(design: MindMapSheetDesignPatch): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (design.layout !== undefined && !VALID_STRUCTURE_IDS.has(String(design.layout))) {
    errors.push(`Invalid layout "${String(design.layout)}"`);
  }
  if (design.branchStyle !== undefined && !VALID_BRANCH_STYLE_IDS.has(String(design.branchStyle))) {
    errors.push(`Invalid branchStyle "${String(design.branchStyle)}"`);
  }
  return { valid: errors.length === 0, errors };
}

// ==================== Actionable Error Enrichment ====================

const VALID_SHAPES_HINT = XMIND_NODE_SHAPES.map((s) => s.v).join(', ');
const VALID_STRUCTURES_HINT = MINDMAP_STRUCTURE_SPECS.map((s) => s.id).join(', ');
const VALID_BRANCH_STYLES_HINT = BRANCH_STYLE_SPECS.map((s) => s.id).join(', ');
const VALID_OP_TYPES_HINT = Array.from(VALID_BATCH_OP_TYPES).join(', ');

export function enhanceMindMapValidationError(rawError: string): string {
  const hints: string[] = [];
  if (/Invalid shape/i.test(rawError)) {
    hints.push(`Valid shapes: ${VALID_SHAPES_HINT}`);
  }
  if (/Invalid structure|Invalid layout/i.test(rawError)) {
    hints.push(`Valid structures: ${VALID_STRUCTURES_HINT}`);
  }
  if (/Invalid branchStyle/i.test(rawError)) {
    hints.push(`Valid branchStyles: ${VALID_BRANCH_STYLES_HINT}`);
  }
  if (/Unsupported (?:batch )?operation type|Unsupported op type|missing valid "type"|op type/i.test(rawError)) {
    hints.push(`Valid batch op "type" values: ${VALID_OP_TYPES_HINT}`);
  }
  return hints.length > 0 ? `${rawError}\nHint: ${hints.join(' | ')}` : rawError;
}

export function suggestClosestTools(
  unknownName: string,
  validToolNames: readonly string[],
  maxCount = 3,
): string[] {
  const tokens = unknownName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && t !== 'mindmap');
  const scored = validToolNames
    .map((name) => {
      const nameTokens = name
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 1 && t !== 'mindmap');
      let score = 0;
      for (const t of tokens) {
        if (nameTokens.includes(t)) score += 5;
        else if (name.toLowerCase().includes(t)) score += 2;
      }
      return { name, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCount)
    .map((x) => x.name);

  return scored.length > 0 ? scored : validToolNames.slice(0, maxCount);
}
