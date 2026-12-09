/**
 * SelfWork MindMap MCP Tool Registry, Resource Provider & Prompt Library (24 High-Cohesion Tools).
 *
 * Directly imports L1 SSOT (`mindmapCapabilityGraph.ts`, `catalogs.ts`, `themeCatalog.ts`) and
 * L2 pure engines (`capabilityGraphEngine.ts`, `mindmapCommandExecutor.ts`, `xmindCodec.ts`,
 * `taskSyncEngine.ts`) with ZERO duplication.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  MindMapColorThemePreset,
  MindMapDocument,
  MindMapNode,
  MindMapNodeStyle,
  MindMapSheet,
  MindMapStorageData,
} from '../src/types/mindmap.ts';
import type {
  MindMapBatchOp,
  MindMapNodeSelector,
  MindMapSheetDesignPatch,
  MindMapSortCriterion,
} from '../src/types/mindmapCapability.ts';
import {
  createDefaultMindMapSheet,
  normalizeDocumentSheets,
} from '../src/components/mindmap/catalogs.ts';
import {
  cloneValue,
  findNodeInSnapshot,
  findNodeInTree,
} from '../src/components/mindmap/treeOps.ts';
import { generateSmartColorTheme } from '../src/components/mindmap/smartColorEngine.ts';
import { MINDMAP_CAPABILITY_GRAPH } from '../src/components/mindmap/mindmapCapabilityGraph.ts';
import {
  buildCapabilityCatalogBundle,
  discoverCapabilities,
  explainCapability,
  getCapabilityOverview,
  validateBatchOps,
} from '../src/components/mindmap/capabilityGraphEngine.ts';
import {
  analyzeMindMapHealth,
  applySheetDesignPatch,
  autoBalanceMainBranches,
  computeDocumentDiff,
  countSubtreeNodes,
  executeMindMapBatchOps,
  executeWorkspaceMutation,
  generateTocSheet,
  renderCompactOutline,
  resolveSemanticNodeSelector,
  sortNodeChildren,
  stripHeavyNodePayload,
} from '../src/components/mindmap/mindmapCommandExecutor.ts';
import {
  buildHighFidelitySvg,
  exportDocumentToJson,
  exportDocumentToXmindBytes,
  importDocumentFromJson,
  importXmindBytesToDocument,
  markdownToTree,
  opmlToSheet,
  sheetToOpml,
  treeToMarkdown,
} from '../src/components/mindmap/xmindCodec.ts';
import {
  exportSheetToCsvTasks,
  exportSheetToDocxBytes,
  exportSheetToPptxBytes,
  freemindXmlToTree,
  mermaidMindmapToTree,
  treeToMermaidMindmap,
} from '../src/components/mindmap/richExportCodec.ts';
import {
  pullWorkbenchTasksToMindMapRoot,
  pushMindMapTasksToWorkbenchData,
} from '../src/components/mindmap/taskSyncEngine.ts';
import {
  createDefaultTasksStorage,
  normalizeTasksStorage,
} from '../src/utils/tasksEngine.ts';
import { SelfWorkMindMapBridge } from './bridge.ts';
import {
  enhanceMindMapValidationError,
  normalizeBatchOps,
  normalizeNodeSelector,
  normalizeNodeStyle,
  normalizeSheetDesignPatch,
  suggestClosestTools,
  validateSheetDesignPatch,
} from './normalizer.ts';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments?: Array<{ name: string; description: string; required?: boolean }>;
}

export interface McpToolExecutionResult {
  isError?: boolean;
  data: unknown;
}

export const MCP_TOOL_DEFINITIONS: readonly McpToolDefinition[] = [
  {
    name: 'mindmap_graph_overview',
    description:
      'Return the 12-domain MindMap Capability Graph overview, operation counts, and tool list. Pass includeOperations=true and/or includeRecipes=true to fetch the complete compact capability catalog in a single call.',
    inputSchema: {
      type: 'object',
      properties: {
        includeOperations: { type: 'boolean', description: 'Include all 38 operations in compact form' },
        includeRecipes: { type: 'boolean', description: 'Include all Agent workflow recipes' },
      },
    },
  },
  {
    name: 'mindmap_graph_discover',
    description:
      'Discover exact MindMap capabilities, prerequisite dependency chain, valid catalog IDs, and golden recipes matching a natural-language intent (Chinese or English), or omit intent with a domain filter to enumerate all operations in that domain.',
    inputSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string', description: 'Optional natural language intent, e.g. "重构分支 中文编号 外框 看图" (omit to list all in domain)' },
        domain: { type: 'string', description: 'Optional domain filter ID' },
        limit: { type: 'number', description: 'Max matched operations (default 8 with intent, or full domain/graph when intent is empty)' },
      },
    },
  },
  {
    name: 'mindmap_graph_explain',
    description:
      'Explain a specific operation ID (e.g. "overlay.upsert_boundary") or recipe ID (e.g. "recipe.deep_restructure_and_polish") with full parameter schema, pitfalls, prerequisite chain, and golden call payload.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'Capability operation ID or recipe ID' },
      },
    },
  },
  {
    name: 'mindmap_list_catalogs',
    description:
      'List all valid L1 catalog IDs (structures, shapes, skeletons, themes, custom themes, branchStyles, linePatterns, fillPatterns, arrows, boundaryShapes, summaryShapes, calloutShapes, quickStyles, rainbowPalettes, fontFamilies, fontSizes, borderWidths, markerCategories, numberingPatterns, templates) so you never hallucinate invalid IDs.',
    inputSchema: {
      type: 'object',
      properties: {
        sections: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional subset of catalog keys to return',
        },
      },
    },
  },
  {
    name: 'mindmap_list_documents',
    description:
      'List all MindMap partitions, documents (with sheet lists, node counts, active doc/sheet), and current optimistic-lock revision.',
    inputSchema: {
      type: 'object',
      properties: {
        includeDeleted: { type: 'boolean', description: 'Include soft-deleted documents in recycle bin' },
      },
    },
  },
  {
    name: 'mindmap_get_outline',
    description:
      'Read a compact, low-token indented outline of a MindMap sheet including exact nodeIds, numbering, markers, tasks, and overlay summaries, plus the current revision.',
    inputSchema: {
      type: 'object',
      required: ['docId'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        maxDepth: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_get_subtree',
    description:
      'Read detailed JSON metadata (styles, notes, markers, tasks, links, numbering, overlays) for a specific node and its subtree (heavy Base64 data is stripped).',
    inputSchema: {
      type: 'object',
      required: ['docId', 'nodeId'],
      properties: {
        docId: { type: 'string' },
        nodeId: { type: 'string' },
        sheetId: { type: 'string' },
        maxDepth: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_search_nodes',
    description:
      'Search and filter nodes across a sheet by text query or semantic selector (depth, role, hasMarker, hasLabel, titleRegex, hasTask, onlyUncheckedTodo, branchRootId).',
    inputSchema: {
      type: 'object',
      required: ['docId'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        query: { type: 'string' },
        selector: { type: 'object' },
      },
    },
  },
  {
    name: 'mindmap_analyze_structure',
    description:
      'Run deterministic structural health diagnostics on a MindMap sheet (depth histogram, fan-out imbalance ratio, long titles, overdue/incomplete tasks, overlay counts, and concrete recommendations).',
    inputSchema: {
      type: 'object',
      required: ['docId'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
      },
    },
  },
  {
    name: 'mindmap_manage_workspace',
    description:
      'Create/rename/delete partitions or create/template-create/rename/move/soft-delete/restore/permanent-delete documents or empty recycle bin.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: [
            'create_partition',
            'rename_partition',
            'delete_partition',
            'create_document',
            'create_from_template',
            'rename_document',
            'move_document_partition',
            'soft_delete_document',
            'restore_document',
            'permanent_delete_document',
            'empty_recycle_bin',
          ],
        },
        partitionId: { type: 'string' },
        docId: { type: 'string' },
        name: { type: 'string' },
        title: { type: 'string' },
        templateId: { type: 'string' },
        empty: { type: 'boolean', description: 'When action="create_document", create a clean root with children=[] (no placeholder branches)' },
        expectedRevision: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_manage_sheets',
    description:
      'Add, select, rename, duplicate, delete sheets within a MindMap document, spawn a new sheet from a topic, or generate a linked Table-of-Contents (TOC) sheet.',
    inputSchema: {
      type: 'object',
      required: ['docId', 'action'],
      properties: {
        docId: { type: 'string' },
        action: {
          type: 'string',
          enum: ['select', 'add', 'rename', 'duplicate', 'delete', 'new_from_topic', 'generate_toc'],
        },
        sheetId: { type: 'string' },
        title: { type: 'string' },
        empty: { type: 'boolean', description: 'When action="add", create a clean root with children=[] (no placeholder branches)' },
        sourceNodeId: { type: 'string' },
        expectedRevision: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_import_content',
    description:
      'Import Markdown, OPML, JSON, Mermaid mindmap, FreeMind (.mm), or a local .xmind file into a new MindMap document or replace a sheet in an existing document.',
    inputSchema: {
      type: 'object',
      required: ['format', 'content'],
      properties: {
        format: { type: 'string', enum: ['markdown', 'opml', 'json', 'xmind_file', 'mermaid', 'freemind'] },
        content: { type: 'string', description: 'Source text content, or absolute file path when format="xmind_file"' },
        title: { type: 'string' },
        partitionId: { type: 'string' },
        targetDocId: { type: 'string' },
        expectedRevision: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_batch_mutate',
    description:
      'Execute an atomic all-or-nothing batch of MindMap mutations (each op uses discriminator "type": add_subtree{parentId,nodes}, add_sibling, insert_parent, update_node{nodeId,title,note,sticker}, delete_nodes{nodeIds}, move_node, reorder_sibling, duplicate_node, sort_children, fold_to_level, keep_text_only, set_labels{nodeIds,mode,labels}, toggle_marker, set_todo, set_task, style_nodes{selector,style}, reset_node_styles, set_numbering, upsert_boundary{hostNodeId,boundary}, upsert_summary, upsert_callout, upsert_relationship{relationship:{sourceId,targetId,label}}, upsert_zone, floating topics, replace_text). Optionally applies sheetDesign, autoBalance, and post-commit focusInDesktop in ONE atomic revision & snapshot.',
    inputSchema: {
      type: 'object',
      required: ['docId', 'ops'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        expectedRevision: { type: 'number', description: 'Optional optimistic lock revision from latest read' },
        snapshotLabel: { type: 'string', description: 'Label for automatic pre-edit snapshot (created by default unless skipSnapshot=true)' },
        skipSnapshot: { type: 'boolean' },
        dryRun: { type: 'boolean', description: 'Validate and preview diff without saving or changing desktop viewport' },
        sheetDesign: { type: 'object', description: 'Optional sheet design patch (layout [alias: structure], themeId, skeletonId, rainbowBranch, branchStyle, taperedBranch, showMarkerLegend) applied atomically in the same transaction' },
        autoBalance: { type: 'boolean', description: 'Optional: auto-balance main branches across left/right sides in the same transaction' },
        focusInDesktop: { type: 'boolean', description: 'Optional: after non-dryRun commit, open & fit this sheet in the running SelfWork Desktop window' },
        ops: {
          type: 'array',
          description: 'Ordered array of atomic ops; each item MUST have "type" (e.g. { "type": "add_subtree", "parentId": "root-mindmap-topic", "nodes": [{ "title": "Branch" }] })',
          items: { type: 'object' },
        },
      },
    },
  },
  {
    name: 'mindmap_sync_tasks',
    description:
      'Bidirectionally sync tasks between a MindMap sheet and the SelfWork Workbench Task List (direction="push" or "pull").',
    inputSchema: {
      type: 'object',
      required: ['docId', 'direction'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        direction: { type: 'string', enum: ['push', 'pull'] },
      },
    },
  },
  {
    name: 'mindmap_tidy_and_balance',
    description:
      'High-level structural tidy tool: sort children by title/priority/progress/subtree_size, auto-balance left/right main branches, fold to a target depth, or strip to plain text.',
    inputSchema: {
      type: 'object',
      required: ['docId'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        sortParentId: { type: 'string' },
        sortCriterion: { type: 'string', enum: ['title-asc', 'title-desc', 'priority', 'progress', 'children-count'] },
        recursiveSort: { type: 'boolean' },
        autoBalance: { type: 'boolean' },
        foldLevel: { type: 'number' },
        keepTextOnly: { type: 'boolean' },
        expectedRevision: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_apply_sheet_design',
    description:
      'Apply global sheet design settings in one call: structure layout, skeletonId, themeId, branchStyle, branchColor, canvasBgColor, rainbowBranch, rainbowPaletteId, globalFontFamily, globalBranchLineWidth, taperedBranch, compactLayout, justifyAlignment, showGrid, showLegend, or marker legend.',
    inputSchema: {
      type: 'object',
      required: ['docId', 'design'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        design: { type: 'object' },
        expectedRevision: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_batch_style_nodes',
    description:
      'Style nodes matched by IDs or semantic selector (depth/role/hasMarker/hasLabel/titleRegex) with any MindMapNodeStyle patch or reset styles.',
    inputSchema: {
      type: 'object',
      required: ['docId', 'selector'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        selector: { type: 'object' },
        style: { type: 'object' },
        replaceAll: { type: 'boolean' },
        reset: { type: 'boolean' },
        expectedRevision: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_manage_custom_themes',
    description:
      'Create, update, rename, duplicate, or delete custom color themes stored in SelfWork MindMap.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['upsert', 'rename', 'duplicate', 'delete', 'generate_smart'] },
        theme: { type: 'object' },
        themeId: { type: 'string' },
        label: { type: 'string' },
        seedColor: { type: 'string' },
        surfaceMode: { type: 'string', enum: ['dark', 'light'] },
        expectedRevision: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_export',
    description:
      'Export a MindMap document or sheet to markdown, opml, json, svg, xmind, mermaid, csv_tasks, docx, or pptx (writes to outputPath if provided, or returns text/summary).',
    inputSchema: {
      type: 'object',
      required: ['docId', 'format'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        format: { type: 'string', enum: ['markdown', 'opml', 'json', 'svg', 'xmind', 'mermaid', 'csv_tasks', 'docx', 'pptx'] },
        outputPath: { type: 'string' },
        dataMasking: { type: 'boolean' },
      },
    },
  },
  {
    name: 'mindmap_render_snapshot',
    description:
      'Render a high-fidelity vector SVG snapshot of the current MindMap sheet to disk so multimodal Agents can visually inspect layout, hierarchy, colors, borders, and overlays.',
    inputSchema: {
      type: 'object',
      required: ['docId'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        outputPath: { type: 'string' },
        dataMasking: { type: 'boolean' },
      },
    },
  },
  {
    name: 'mindmap_control_view',
    description:
      'Control the running SelfWork Desktop MindMap viewport: switch active document/sheet, focus a specific node, fit-to-canvas, or switch viewMode (map/outliner/gantt/pitch).',
    inputSchema: {
      type: 'object',
      required: ['docId'],
      properties: {
        docId: { type: 'string' },
        sheetId: { type: 'string' },
        focusNodeId: { type: 'string' },
        fitMap: { type: 'boolean' },
        viewMode: { type: 'string', enum: ['map', 'outliner', 'gantt', 'pitch'] },
      },
    },
  },
  {
    name: 'mindmap_list_snapshots',
    description: 'List saved historical snapshots (manual & automatic pre-Agent snapshots) for a document.',
    inputSchema: {
      type: 'object',
      properties: {
        docId: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'mindmap_diff_snapshots',
    description:
      'Compute a structured node/title/style/overlay Diff between a historical snapshot and the current document (or between two snapshots).',
    inputSchema: {
      type: 'object',
      required: ['docId', 'snapshotId'],
      properties: {
        docId: { type: 'string' },
        snapshotId: { type: 'string' },
        targetSnapshotId: { type: 'string' },
      },
    },
  },
  {
    name: 'mindmap_restore_snapshot',
    description:
      'Losslessly restore a MindMap document to a historical snapshot (automatically takes a safety snapshot before restoring) and hot-refreshes the open canvas.',
    inputSchema: {
      type: 'object',
      required: ['docId', 'snapshotId'],
      properties: {
        docId: { type: 'string' },
        snapshotId: { type: 'string' },
        expectedRevision: { type: 'number' },
      },
    },
  },
];

export const MCP_RESOURCES: readonly McpResourceDefinition[] = [
  {
    uri: 'selfwork://graph/overview',
    name: 'MindMap Capability Graph Overview',
    description: 'Compact 12-domain capability map summary and tool index.',
    mimeType: 'application/json',
  },
  {
    uri: 'selfwork://graph/full',
    name: 'MindMap Full Capability Graph',
    description: 'Complete 12 domains, 38 operations, and all Agent workflow recipes in one JSON payload.',
    mimeType: 'application/json',
  },
  {
    uri: 'selfwork://catalogs',
    name: 'MindMap L1 Visual & Semantic Catalogs',
    description: 'All valid structures, shapes, skeletons, themes, markers, fonts, and numbering patterns.',
    mimeType: 'application/json',
  },
  {
    uri: 'selfwork://mindmaps',
    name: 'SelfWork MindMap Workspace Index',
    description: 'Live summary of all partitions, documents, sheets, node counts, and current revision.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS: readonly McpPromptDefinition[] = [
  {
    name: 'deep-restructure-mindmap',
    description: 'Guided workflow for diagnosing, restructuring, numbering, visually styling, and self-verifying a SelfWork MindMap.',
    arguments: [
      { name: 'docId', description: 'Target MindMap document ID (optional if discovering first)', required: false },
      { name: 'goal', description: 'Desired restructuring objective', required: true },
    ],
  },
  {
    name: 'visual-polish-mindmap',
    description: 'Guided workflow for upgrading a MindMap with skeleton, theme, typography, hierarchy styling, overlays, and SVG visual verification.',
    arguments: [
      { name: 'docId', description: 'Target MindMap document ID', required: true },
      { name: 'styleDirection', description: 'Visual mood (e.g. editorial paper, dark executive, technical blueprint)', required: false },
    ],
  },
];

function locateDocAndSheet(
  storage: MindMapStorageData,
  docId: string,
  sheetId?: string,
): { docIndex: number; doc: MindMapDocument; sheetIndex: number; sheet: MindMapSheet } {
  const docIndex = storage.documents.findIndex((d) => d.id === docId);
  if (docIndex < 0) {
    throw new Error(`Document "${docId}" not found. Call mindmap_list_documents first.`);
  }
  const doc = normalizeDocumentSheets(storage.documents[docIndex]);
  const sheets = doc.sheets ?? [];
  const targetSheetId = sheetId || doc.activeSheetId || sheets[0]?.id;
  const sheetIndex = Math.max(0, sheets.findIndex((s) => s.id === targetSheetId));
  const sheet = sheets[sheetIndex];
  if (!sheet) {
    throw new Error(`Sheet "${targetSheetId}" not found in document "${docId}".`);
  }
  return { docIndex, doc, sheetIndex, sheet };
}

function replaceSheetInStorage(
  storage: MindMapStorageData,
  docIndex: number,
  doc: MindMapDocument,
  sheetIndex: number,
  nextSheet: MindMapSheet,
): { nextStorage: MindMapStorageData; nextDoc: MindMapDocument } {
  const nextSheets = [...(doc.sheets ?? [])];
  nextSheets[sheetIndex] = nextSheet;
  const isActive = (doc.activeSheetId || nextSheets[0]?.id) === nextSheet.id;
  const nextDoc: MindMapDocument = {
    ...doc,
    sheets: nextSheets,
    root: isActive ? nextSheet.root : doc.root,
    floatingTopics: isActive ? nextSheet.floatingTopics : doc.floatingTopics,
    relationships: isActive ? nextSheet.relationships : doc.relationships,
    zones: isActive ? nextSheet.zones : doc.zones,
    updatedAt: Date.now(),
  };
  const nextDocuments = [...storage.documents];
  nextDocuments[docIndex] = nextDoc;
  return {
    nextStorage: {
      ...storage,
      documents: nextDocuments,
    },
    nextDoc,
  };
}

function summarizeStorageDocuments(storage: MindMapStorageData, includeDeleted = false) {
  return {
    activePartitionId: storage.activePartitionId,
    activeDocumentId: storage.activeDocumentId,
    partitions: storage.partitions,
    documents: storage.documents
      .filter((d) => includeDeleted || !d.deletedAt)
      .map((raw) => {
        const d = normalizeDocumentSheets(raw);
        return {
          id: d.id,
          title: d.title,
          partitionId: d.partitionId,
          activeSheetId: d.activeSheetId,
          updatedAt: d.updatedAt,
          deletedAt: d.deletedAt ?? null,
          sheets: (d.sheets ?? []).map((s) => ({
            id: s.id,
            title: s.title,
            layout: s.layout ?? 'right',
            themeId: s.themeId ?? null,
            skeletonId: s.skeletonId ?? null,
            nodeCount: countSubtreeNodes(s.root),
            floatingCount: s.floatingTopics?.length ?? 0,
            relationshipCount: s.relationships?.length ?? 0,
            zoneCount: s.zones?.length ?? 0,
          })),
        };
      }),
  };
}

export class MindMapMcpToolExecutor {
  private readonly bridge: SelfWorkMindMapBridge;

  constructor(bridge = new SelfWorkMindMapBridge()) {
    this.bridge = bridge;
  }

  getToolDefinitions(): readonly McpToolDefinition[] {
    return MCP_TOOL_DEFINITIONS;
  }

  getResourceDefinitions(): readonly McpResourceDefinition[] {
    return MCP_RESOURCES;
  }

  getPromptDefinitions(): readonly McpPromptDefinition[] {
    return MCP_PROMPTS;
  }

  async readResource(uri: string): Promise<{ mimeType: string; text: string }> {
    if (uri === 'selfwork://graph/overview') {
      return {
        mimeType: 'application/json',
        text: JSON.stringify(getCapabilityOverview(MINDMAP_CAPABILITY_GRAPH), null, 2),
      };
    }
    if (uri === 'selfwork://graph/full') {
      return {
        mimeType: 'application/json',
        text: JSON.stringify(
          getCapabilityOverview(MINDMAP_CAPABILITY_GRAPH, {
            includeOperations: true,
            includeRecipes: true,
          }),
          null,
          2,
        ),
      };
    }
    if (uri === 'selfwork://catalogs') {
      const env = await this.bridge.loadStorage();
      return {
        mimeType: 'application/json',
        text: JSON.stringify(
          buildCapabilityCatalogBundle(undefined, env.storage.customThemes ?? []),
          null,
          2,
        ),
      };
    }
    if (uri === 'selfwork://mindmaps') {
      const env = await this.bridge.loadStorage();
      return {
        mimeType: 'application/json',
        text: JSON.stringify(
          {
            revision: env.revision,
            mode: env.mode,
            ...summarizeStorageDocuments(env.storage, false),
          },
          null,
          2,
        ),
      };
    }
    throw new Error(`Unknown MCP resource URI: ${uri}`);
  }

  getPrompt(name: string, args: Record<string, string> = {}) {
    if (name === 'deep-restructure-mindmap') {
      const docHint = args.docId ? `Target document ID: ${args.docId}.` : 'First call mindmap_list_documents to find the target docId.';
      return {
        description: 'Deep MindMap restructure and visual quality closed-loop protocol.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Goal: ${args.goal || 'Restructure and polish the target MindMap.'}`,
                docHint,
                'Follow the SelfWork MindMap Capability Graph closed loop:',
                '1. Call `mindmap_get_outline` + `mindmap_analyze_structure` to inspect current tree, node IDs, and revision.',
                '2. Call `mindmap_list_catalogs` for any themes/skeletons/shapes/markers/numbering patterns you plan to use.',
                '3. Execute structural, content, numbering, and overlay changes atomically via `mindmap_batch_mutate` (passing `expectedRevision` and a meaningful `snapshotLabel`).',
                '4. Apply cohesive visual design via `mindmap_apply_sheet_design` and/or `mindmap_batch_style_nodes`.',
                '5. Call `mindmap_render_snapshot` to render SVG and verify layout quality, then call `mindmap_control_view` with `fitMap: true` so the user immediately sees the polished map.',
              ].join('\n'),
            },
          },
        ],
      };
    }
    if (name === 'visual-polish-mindmap') {
      return {
        description: 'Visual design polish protocol for SelfWork MindMap.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Target document: ${args.docId || '<docId>'}. Visual direction: ${args.styleDirection || 'clean editorial clarity'}.`,
                '1. Call `mindmap_list_catalogs` with sections ["themes","skeletons","shapes","branchStyles","fontFamilies","numberingPatterns"].',
                '2. Call `mindmap_get_outline` to understand hierarchy depth and branch counts.',
                '3. Use `mindmap_apply_sheet_design` to set cohesive layout + skeletonId + themeId + typography.',
                '4. Use `mindmap_batch_style_nodes` by semantic selector (`{ depth: 1 }`, `{ hasMarker: "p0" }`, etc.) for clear visual hierarchy.',
                '5. Call `mindmap_render_snapshot` to visually inspect the result and `mindmap_control_view` (`fitMap: true`).',
              ].join('\n'),
            },
          },
        ],
      };
    }
    throw new Error(`Unknown MCP prompt: ${name}`);
  }

  async executeTool(
    toolName: string,
    rawArgs: Record<string, unknown> = {},
  ): Promise<McpToolExecutionResult> {
    try {
      const data = await this.dispatchTool(toolName, rawArgs);
      return { data };
    } catch (err) {
      return {
        isError: true,
        data: {
          error: err instanceof Error ? err.message : String(err),
          tool: toolName,
        },
      };
    }
  }

  private async dispatchTool(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    switch (toolName) {
      case 'mindmap_graph_overview': {
        return getCapabilityOverview(MINDMAP_CAPABILITY_GRAPH, {
          includeOperations: Boolean(args.includeOperations),
          includeRecipes: Boolean(args.includeRecipes),
        });
      }

      case 'mindmap_graph_discover': {
        const intent = typeof args.intent === 'string' ? args.intent.trim() : '';
        const domain = typeof args.domain === 'string' && args.domain.trim() ? args.domain.trim() : undefined;
        return discoverCapabilities(MINDMAP_CAPABILITY_GRAPH, intent, {
          domain: domain as never,
          limit: typeof args.limit === 'number' ? args.limit : undefined,
        });
      }

      case 'mindmap_graph_explain': {
        const id = String(args.id ?? '').trim();
        if (!id) throw new Error('mindmap_graph_explain requires "id".');
        const explained = explainCapability(MINDMAP_CAPABILITY_GRAPH, id);
        if (!explained.found) {
          throw new Error(`Capability or recipe "${id}" not found. Call mindmap_graph_overview to list valid IDs.`);
        }
        return explained;
      }

      case 'mindmap_list_catalogs': {
        const env = await this.bridge.loadStorage();
        const sections = Array.isArray(args.sections) ? args.sections.map(String) : undefined;
        return buildCapabilityCatalogBundle(sections, env.storage.customThemes ?? []);
      }

      case 'mindmap_list_documents': {
        const env = await this.bridge.loadStorage();
        return {
          revision: env.revision,
          mode: env.mode,
          readOnly: env.readOnly,
          ...summarizeStorageDocuments(env.storage, Boolean(args.includeDeleted)),
        };
      }

      case 'mindmap_get_outline': {
        const env = await this.bridge.loadStorage();
        const { doc, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        return {
          ok: true,
          docId: doc.id,
          docTitle: doc.title,
          sheetId: sheet.id,
          sheetTitle: sheet.title,
          rootId: sheet.root.id,
          mode: env.mode,
          revision: env.revision,
          layout: sheet.layout ?? 'right',
          themeId: sheet.themeId ?? null,
          skeletonId: sheet.skeletonId ?? null,
          nodeCount: countSubtreeNodes(sheet.root),
          outline: renderCompactOutline(
            sheet,
            typeof args.maxDepth === 'number' ? { maxDepth: args.maxDepth } : {},
          ),
        };
      }

      case 'mindmap_get_subtree': {
        const env = await this.bridge.loadStorage();
        const { doc, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const nodeId = String(args.nodeId ?? '');
        let target: MindMapNode | null = findNodeInTree(sheet.root, nodeId)?.node ?? null;
        if (!target) {
          for (const ft of sheet.floatingTopics ?? []) {
            const hit = findNodeInTree(ft.node, nodeId)?.node ?? null;
            if (hit) {
              target = hit;
              break;
            }
          }
        }
        if (!target) {
          throw new Error(`Node "${nodeId}" not found in sheet "${sheet.id}".`);
        }
        return {
          docId: doc.id,
          sheetId: sheet.id,
          revision: env.revision,
          node: stripHeavyNodePayload(
            target,
            typeof args.maxDepth === 'number' ? args.maxDepth : undefined,
          ),
        };
      }

      case 'mindmap_search_nodes': {
        const env = await this.bridge.loadStorage();
        const { doc, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const selector: MindMapNodeSelector =
          args.selector && typeof args.selector === 'object'
            ? (args.selector as MindMapNodeSelector)
            : {};
        const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
        const matchedIds = resolveSemanticNodeSelector(sheet, selector);
        const matches: Array<{
          id: string;
          title: string;
          labels?: string[];
          markers?: string[];
          hasNote: boolean;
          hasTask: boolean;
        }> = [];
        const snap = {
          root: sheet.root,
          relationships: sheet.relationships ?? [],
          floatingTopics: sheet.floatingTopics ?? [],
          zones: sheet.zones ?? [],
          rootOffset: sheet.rootOffset,
        };
        for (const id of matchedIds) {
          const hit = findNodeInSnapshot(snap, id);
          const n = hit?.node ?? null;
          if (!n) continue;
          if (query) {
            const hay = `${n.title} ${n.note ?? ''} ${(n.labels ?? []).join(' ')}`.toLowerCase();
            if (!hay.includes(query)) continue;
          }
          matches.push({
            id: n.id,
            title: n.title,
            labels: n.labels,
            markers: n.markers,
            hasNote: Boolean(n.note?.trim()),
            hasTask: Boolean(n.task || n.todo),
          });
        }
        return {
          docId: doc.id,
          sheetId: sheet.id,
          revision: env.revision,
          totalMatches: matches.length,
          matches,
        };
      }

      case 'mindmap_analyze_structure': {
        const env = await this.bridge.loadStorage();
        const { doc, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const health = analyzeMindMapHealth(sheet);
        return {
          ok: true,
          docId: doc.id,
          sheetId: sheet.id,
          rootId: sheet.root.id,
          mode: env.mode,
          revision: env.revision,
          totalNodes: health.totalNodes,
          maxDepth: health.maxDepth,
          imbalanceRatio: health.imbalanceRatio,
          warnings: health.suggestions,
          health,
        };
      }

      case 'mindmap_manage_workspace': {
        const env = await this.bridge.loadStorage();
        const rawAction = String(args.action ?? '');
        const normalizedAction =
          rawAction === 'create_from_template'
            ? 'create_document'
            : rawAction === 'move_document_partition'
              ? 'move_document'
              : rawAction;
        const res = executeWorkspaceMutation(env.storage, {
          action: normalizedAction as never,
          partitionId: typeof args.partitionId === 'string' ? args.partitionId : undefined,
          docId: typeof args.docId === 'string' ? args.docId : undefined,
          name: typeof args.name === 'string' ? args.name : undefined,
          title: typeof args.title === 'string' ? args.title : undefined,
          templateId: typeof args.templateId === 'string' ? args.templateId : undefined,
          empty: Boolean(args.empty),
        });
        if (!res.ok) {
          throw new Error(`Workspace mutation failed: ${res.error}`);
        }
        const affectedDocId = normalizedAction.includes('document')
          ? (res.createdId ?? String(args.docId ?? ''))
          : null;
        const commit = await this.bridge.commitStorage({
          storage: res.storage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_manage_workspace',
          docId: res.createdId || String(args.docId ?? 'workspace'),
          summary: res.summary,
          opsCount: 1,
        });
        return {
          ok: true,
          summary: res.summary,
          docId: affectedDocId,
          sheetId: res.sheetId ?? null,
          rootId: res.rootId ?? null,
          affectedDocId,
          affectedPartitionId: normalizedAction.includes('partition') ? (res.createdId ?? String(args.partitionId ?? '')) : null,
          revision: commit.revision,
          mode: commit.mode,
        };
      }

      case 'mindmap_manage_sheets': {
        const env = await this.bridge.loadStorage();
        const { docIndex, doc, sheetIndex, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const action = String(args.action ?? '');
        let nextDoc: MindMapDocument = cloneValue(doc);
        const sheets = nextDoc.sheets ?? [];
        let summary = '';

        if (action === 'select') {
          nextDoc.activeSheetId = sheet.id;
          nextDoc.root = sheet.root;
          summary = `Switched active sheet to "${sheet.title}"`;
        } else if (action === 'add') {
          const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : `画布 ${sheets.length + 1}`;
          const emptyRoot: MindMapNode | undefined = args.empty
            ? { id: 'root-mindmap-topic', title, isRoot: true, children: [] }
            : undefined;
          const created = createDefaultMindMapSheet(title, emptyRoot);
          nextDoc.sheets = [...sheets, created];
          nextDoc.activeSheetId = created.id;
          nextDoc.root = created.root;
          summary = `Added sheet "${created.title}" (${created.id})`;
        } else if (action === 'rename') {
          const title = String(args.title ?? '').trim();
          if (!title) throw new Error('rename sheet requires non-empty "title".');
          sheets[sheetIndex] = { ...sheet, title };
          nextDoc.sheets = sheets;
          summary = `Renamed sheet "${sheet.id}" to "${title}"`;
        } else if (action === 'duplicate') {
          const copy: MindMapSheet = cloneValue(sheet);
          copy.id = `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          copy.title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : `${sheet.title} 副本`;
          nextDoc.sheets = [...sheets, copy];
          nextDoc.activeSheetId = copy.id;
          nextDoc.root = copy.root;
          summary = `Duplicated sheet "${sheet.title}" -> "${copy.title}" (${copy.id})`;
        } else if (action === 'delete') {
          if (sheets.length <= 1) throw new Error('Cannot delete the last remaining sheet.');
          const remaining = sheets.filter((s) => s.id !== sheet.id);
          nextDoc.sheets = remaining;
          nextDoc.activeSheetId = remaining[0].id;
          nextDoc.root = remaining[0].root;
          summary = `Deleted sheet "${sheet.title}"`;
        } else if (action === 'new_from_topic') {
          const sourceNodeId = String(args.sourceNodeId ?? '');
          const sourceNode = findNodeInTree(sheet.root, sourceNodeId)?.node ?? null;
          if (!sourceNode) throw new Error(`sourceNodeId "${sourceNodeId}" not found.`);
          const clonedRoot = cloneValue(sourceNode);
          const created = createDefaultMindMapSheet(
            typeof args.title === 'string' && args.title.trim() ? args.title.trim() : clonedRoot.title,
            clonedRoot,
          );
          nextDoc.sheets = [...sheets, created];
          nextDoc.activeSheetId = created.id;
          nextDoc.root = created.root;
          summary = `Created new sheet "${created.title}" from topic "${sourceNodeId}"`;
        } else if (action === 'generate_toc') {
          nextDoc = generateTocSheet(nextDoc);
          summary = `Generated TOC overview sheet for "${doc.title}"`;
        } else {
          throw new Error(`Unsupported sheet action "${action}".`);
        }

        nextDoc.updatedAt = Date.now();
        const nextDocs = [...env.storage.documents];
        nextDocs[docIndex] = nextDoc;
        const nextStorage: MindMapStorageData = { ...env.storage, documents: nextDocs };
        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_manage_sheets',
          docId: doc.id,
          summary,
          opsCount: 1,
          snapshotLabel: `画布变更前: ${action}`,
          snapshotDocJson: JSON.stringify(doc),
          snapshotSummary: `${countSubtreeNodes(sheet.root)} 节点 · 画布变更前`,
        });
        const activeSheetAfter =
          (nextDoc.sheets ?? []).find((s) => s.id === nextDoc.activeSheetId) ?? nextDoc.sheets?.[0];
        return {
          ok: true,
          mode: commit.mode,
          docId: doc.id,
          sheetId: nextDoc.activeSheetId,
          activeSheetId: nextDoc.activeSheetId,
          rootId: activeSheetAfter?.root.id ?? nextDoc.root.id,
          defaultChildIds: (activeSheetAfter?.root.children ?? []).map((c) => c.id),
          sheets: (nextDoc.sheets ?? []).map((s) => ({ id: s.id, title: s.title, nodeCount: countSubtreeNodes(s.root) })),
          summary,
          revision: commit.revision,
          snapshotId: commit.snapshotId ?? null,
        };
      }

      case 'mindmap_import_content': {
        const format = String(args.format ?? '');
        const content = String(args.content ?? '');
        if (!content.trim()) throw new Error('mindmap_import_content requires non-empty "content".');
        const env = await this.bridge.loadStorage();
        const fallbackTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : '导入思维导图';
        let importedTitle = fallbackTitle;
        let importedSheets: MindMapSheet[] = [];

        if (format === 'markdown') {
          const root = markdownToTree(content);
          importedTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : root.title || fallbackTitle;
          importedSheets = [createDefaultMindMapSheet('画布 1', root)];
        } else if (format === 'opml') {
          const parsed = opmlToSheet(content);
          if (!parsed.ok) throw new Error(`OPML parse failed: ${parsed.error}`);
          importedTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : parsed.value.root.title || fallbackTitle;
          importedSheets = [parsed.value];
        } else if (format === 'json') {
          const parsed = importDocumentFromJson(content);
          if (!parsed.ok) throw new Error(`JSON import failed: ${parsed.error}`);
          importedTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : parsed.value.title || fallbackTitle;
          importedSheets = parsed.value.sheets;
        } else if (format === 'mermaid') {
          const parsed = mermaidMindmapToTree(content);
          if (!parsed.ok) throw new Error(`Mermaid mindmap parse failed: ${parsed.error}`);
          importedTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : parsed.value.title || fallbackTitle;
          importedSheets = [createDefaultMindMapSheet('画布 1', parsed.value)];
        } else if (format === 'freemind') {
          const parsed = freemindXmlToTree(content);
          if (!parsed.ok) throw new Error(`FreeMind .mm parse failed: ${parsed.error}`);
          importedTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : parsed.value.title || fallbackTitle;
          importedSheets = [createDefaultMindMapSheet('画布 1', parsed.value)];
        } else if (format === 'xmind_file') {
          const filePath = path.resolve(content);
          if (!fs.existsSync(filePath)) throw new Error(`.xmind file not found: ${filePath}`);
          const bytes = new Uint8Array(fs.readFileSync(filePath));
          const parsed = await importXmindBytesToDocument(bytes, fallbackTitle);
          if (!parsed.ok) throw new Error(`.xmind import failed: ${parsed.error}`);
          importedTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : parsed.value.title || fallbackTitle;
          importedSheets = parsed.value.sheets;
        } else {
          throw new Error(`Format "${format}" is not enabled yet in this build.`);
        }

        const now = Date.now();
        const targetDocId = typeof args.targetDocId === 'string' && args.targetDocId.trim() ? args.targetDocId.trim() : null;
        let nextStorage: MindMapStorageData;
        let affectedDocId: string;
        let snapshotDocJson: string | undefined;
        let snapshotSummary: string | undefined;

        if (targetDocId) {
          const { docIndex, doc, sheet } = locateDocAndSheet(env.storage, targetDocId);
          snapshotDocJson = JSON.stringify(doc);
          snapshotSummary = `${countSubtreeNodes(sheet.root)} 节点 · 导入覆盖前`;
          const updatedDoc: MindMapDocument = {
            ...doc,
            title: importedTitle,
            sheets: importedSheets,
            activeSheetId: importedSheets[0].id,
            root: importedSheets[0].root,
            updatedAt: now,
          };
          const nextDocs = [...env.storage.documents];
          nextDocs[docIndex] = updatedDoc;
          nextStorage = { ...env.storage, documents: nextDocs, activeDocumentId: updatedDoc.id };
          affectedDocId = updatedDoc.id;
        } else {
          const newDocId = `doc-${now}-${Math.random().toString(36).slice(2, 6)}`;
          const newDoc: MindMapDocument = {
            id: newDocId,
            partitionId:
              typeof args.partitionId === 'string' && args.partitionId.trim()
                ? args.partitionId.trim()
                : env.storage.activePartitionId,
            title: importedTitle,
            root: importedSheets[0].root,
            sheets: importedSheets,
            activeSheetId: importedSheets[0].id,
            createdAt: now,
            updatedAt: now,
          };
          nextStorage = {
            ...env.storage,
            documents: [newDoc, ...env.storage.documents],
            activeDocumentId: newDoc.id,
          };
          affectedDocId = newDoc.id;
        }

        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_import_content',
          docId: affectedDocId,
          summary: `Imported ${format} into "${importedTitle}" (${importedSheets.length} sheet(s))`,
          opsCount: importedSheets.length,
          snapshotLabel: snapshotDocJson ? `导入覆盖前 (${format})` : undefined,
          snapshotDocJson,
          snapshotSummary,
        });
        return {
          ok: true,
          docId: affectedDocId,
          title: importedTitle,
          sheetIds: importedSheets.map((s) => s.id),
          nodeCount: countSubtreeNodes(importedSheets[0].root),
          revision: commit.revision,
          snapshotId: commit.snapshotId ?? null,
        };
      }

      case 'mindmap_batch_mutate': {
        const normOps = normalizeBatchOps(args.ops);
        const normDesign =
          args.sheetDesign && typeof args.sheetDesign === 'object'
            ? normalizeSheetDesignPatch(args.sheetDesign)
            : { design: null as MindMapSheetDesignPatch | null, normalizedNotes: [] as string[] };
        const normalizedNotes = [...normOps.normalizedNotes, ...normDesign.normalizedNotes];
        const hasSheetDesign = Boolean(normDesign.design && Object.keys(normDesign.design).length > 0);
        const wantAutoBalance = Boolean(args.autoBalance);

        const ops = normOps.ops;
        if (ops.length > 0 || (!hasSheetDesign && !wantAutoBalance)) {
          const validation = validateBatchOps(ops);
          if (!validation.valid) {
            throw new Error(
              enhanceMindMapValidationError(
                `Batch validation failed:\n${validation.errors.map((e) => `- op[${e.index}]: ${e.message}`).join('\n')}`,
              ),
            );
          }
        }
        const env = await this.bridge.loadStorage();
        const { docIndex, doc, sheetIndex, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );

        let workingSheet = sheet;
        let appliedCount = 0;
        let createdNodeIds: string[] = [];
        let affectedNodeIds: string[] = [];

        if (ops.length > 0) {
          const execResult = executeMindMapBatchOps(workingSheet, ops, {
            dryRun: Boolean(args.dryRun),
          });
          if (!execResult.ok) {
            throw new Error(
              enhanceMindMapValidationError(
                `Atomic batch rolled back at op[${execResult.failedOpIndex}]: ${execResult.error}`,
              ),
            );
          }
          workingSheet = execResult.sheet;
          appliedCount = execResult.appliedCount;
          createdNodeIds = execResult.createdNodeIds;
          affectedNodeIds = execResult.affectedNodeIds;
        }

        if (hasSheetDesign && normDesign.design) {
          const designCheck = validateSheetDesignPatch(normDesign.design);
          if (!designCheck.valid) {
            throw new Error(
              enhanceMindMapValidationError(
                `Sheet design validation failed: ${designCheck.errors.join('; ')}`,
              ),
            );
          }
          workingSheet = applySheetDesignPatch(
            workingSheet,
            normDesign.design,
            env.storage.customThemes ?? [],
          );
          appliedCount += 1;
        }

        if (wantAutoBalance) {
          const balanced = autoBalanceMainBranches({
            root: workingSheet.root,
            relationships: workingSheet.relationships ?? [],
            floatingTopics: workingSheet.floatingTopics ?? [],
            zones: workingSheet.zones ?? [],
            rootOffset: workingSheet.rootOffset,
          });
          const explicitLayout = normDesign.design?.layout;
          workingSheet = {
            ...workingSheet,
            root: balanced.root,
            layout: explicitLayout && explicitLayout !== 'both' ? explicitLayout : 'both',
          };
          appliedCount += 1;
        }

        const { nextStorage, nextDoc } = replaceSheetInStorage(
          env.storage,
          docIndex,
          doc,
          sheetIndex,
          workingSheet,
        );
        const diff = computeDocumentDiff(doc, nextDoc);

        if (args.dryRun) {
          return {
            ok: true,
            dryRun: true,
            docId: doc.id,
            sheetId: sheet.id,
            rootId: workingSheet.root.id,
            mode: env.mode,
            appliedCount,
            createdNodeIds,
            affectedNodeIds,
            diff,
            revision: env.revision,
            viewFocused: false,
            ...(normalizedNotes.length > 0 ? { normalizedNotes } : {}),
          };
        }

        const snapshotLabel = args.skipSnapshot
          ? undefined
          : typeof args.snapshotLabel === 'string' && args.snapshotLabel.trim()
            ? args.snapshotLabel.trim()
            : `Agent 批量编辑 (${appliedCount} ops)`;

        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_batch_mutate',
          docId: doc.id,
          summary: `Applied ${appliedCount} ops (${diff.summary})`,
          opsCount: appliedCount,
          snapshotLabel,
          snapshotDocJson: snapshotLabel ? JSON.stringify(doc) : undefined,
          snapshotSummary: snapshotLabel ? `${countSubtreeNodes(sheet.root)} 节点 · ${diff.summary}` : undefined,
        });

        let viewFocused: boolean | undefined;
        if (args.focusInDesktop) {
          const ctrl = await this.bridge.sendViewCommand({
            docId: doc.id,
            sheetId: sheet.id,
            fitMap: true,
            viewMode: 'map',
          });
          viewFocused = ctrl.delivered;
        }

        return {
          ok: true,
          docId: doc.id,
          sheetId: sheet.id,
          rootId: workingSheet.root.id,
          appliedCount,
          createdNodeIds,
          affectedNodeIds,
          diff,
          revision: commit.revision,
          snapshotId: commit.snapshotId ?? null,
          mode: commit.mode,
          ...(viewFocused !== undefined ? { viewFocused } : {}),
          ...(normalizedNotes.length > 0 ? { normalizedNotes } : {}),
        };
      }

      case 'mindmap_sync_tasks': {
        const direction = String(args.direction ?? '');
        if (direction !== 'push' && direction !== 'pull') {
          throw new Error('mindmap_sync_tasks requires direction="push" or "pull".');
        }
        const env = await this.bridge.loadStorage();
        const { docIndex, doc, sheetIndex, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const rawTasks = await this.bridge.readRawSetting(this.bridge.getTasksSettingKey());
        const tasksStorage = rawTasks
          ? normalizeTasksStorage(JSON.parse(rawTasks))
          : createDefaultTasksStorage([]);

        if (direction === 'push') {
          const pushed = pushMindMapTasksToWorkbenchData(doc.id, doc.title, sheet.root, tasksStorage);
          await this.bridge.writeRawSetting(
            this.bridge.getTasksSettingKey(),
            JSON.stringify(pushed.nextTasksStorage),
          );
          const nextSheet: MindMapSheet = { ...sheet, root: pushed.nextRoot };
          const { nextStorage } = replaceSheetInStorage(env.storage, docIndex, doc, sheetIndex, nextSheet);
          const commit = await this.bridge.commitStorage({
            storage: nextStorage,
            toolName: 'mindmap_sync_tasks',
            docId: doc.id,
            summary: `Pushed tasks to Workbench (${pushed.createdCount} created, ${pushed.updatedCount} updated)`,
            opsCount: pushed.createdCount + pushed.updatedCount,
          });
          return {
            ok: true,
            direction: 'push',
            createdCount: pushed.createdCount,
            updatedCount: pushed.updatedCount,
            revision: commit.revision,
          };
        }

        const pulled = pullWorkbenchTasksToMindMapRoot(doc.id, sheet.root, tasksStorage);
        const nextSheet: MindMapSheet = { ...sheet, root: pulled.nextRoot };
        const { nextStorage } = replaceSheetInStorage(env.storage, docIndex, doc, sheetIndex, nextSheet);
        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          toolName: 'mindmap_sync_tasks',
          docId: doc.id,
          summary: `Pulled ${pulled.updatedCount} task updates from Workbench`,
          opsCount: pulled.updatedCount,
        });
        return {
          ok: true,
          direction: 'pull',
          updatedCount: pulled.updatedCount,
          revision: commit.revision,
        };
      }

      case 'mindmap_tidy_and_balance': {
        const env = await this.bridge.loadStorage();
        const { docIndex, doc, sheetIndex, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const ops: MindMapBatchOp[] = [];
        if (typeof args.sortCriterion === 'string') {
          ops.push({
            type: 'sort_children',
            parentId: typeof args.sortParentId === 'string' ? args.sortParentId : sheet.root.id,
            criterion: args.sortCriterion.replace(/_/g, '-') as MindMapSortCriterion,
            recursive: Boolean(args.recursiveSort),
          });
        }
        if (typeof args.foldLevel === 'number') {
          ops.push({ type: 'fold_to_level', level: args.foldLevel });
        }
        if (args.keepTextOnly) {
          ops.push({ type: 'keep_text_only', nodeIds: [sheet.root.id] });
        }
        if (ops.length === 0 && !args.autoBalance) {
          throw new Error('Provide at least one tidy option: sortCriterion, autoBalance, foldLevel, or keepTextOnly.');
        }

        let workingSheet = sheet;
        if (ops.length > 0) {
          const execResult = executeMindMapBatchOps(workingSheet, ops);
          if (!execResult.ok) {
            throw new Error(execResult.error);
          }
          workingSheet = execResult.sheet;
        }
        if (args.autoBalance) {
          const balanced = autoBalanceMainBranches({
            root: workingSheet.root,
            relationships: workingSheet.relationships ?? [],
            floatingTopics: workingSheet.floatingTopics ?? [],
            zones: workingSheet.zones ?? [],
            rootOffset: workingSheet.rootOffset,
          });
          workingSheet = {
            ...workingSheet,
            root: balanced.root,
            layout: 'both',
          };
        }
        const { nextStorage, nextDoc } = replaceSheetInStorage(
          env.storage,
          docIndex,
          doc,
          sheetIndex,
          workingSheet,
        );
        const diff = computeDocumentDiff(doc, nextDoc);
        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_tidy_and_balance',
          docId: doc.id,
          summary: `Tidy & balance (${[...ops.map((o) => o.type), ...(args.autoBalance ? ['auto_balance'] : [])].join(', ')})`,
          opsCount: ops.length + (args.autoBalance ? 1 : 0),
          snapshotLabel: '自动整理与平衡前',
          snapshotDocJson: JSON.stringify(doc),
          snapshotSummary: `${countSubtreeNodes(sheet.root)} 节点 · 自动整理前`,
        });
        return {
          ok: true,
          docId: doc.id,
          sheetId: sheet.id,
          diff,
          revision: commit.revision,
          snapshotId: commit.snapshotId ?? null,
        };
      }

      case 'mindmap_apply_sheet_design': {
        const env = await this.bridge.loadStorage();
        const { docIndex, doc, sheetIndex, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const { design: patch, normalizedNotes } = normalizeSheetDesignPatch(args.design);
        const designCheck = validateSheetDesignPatch(patch);
        if (!designCheck.valid) {
          throw new Error(
            enhanceMindMapValidationError(
              `Sheet design validation failed: ${designCheck.errors.join('; ')}`,
            ),
          );
        }
        const nextSheet = applySheetDesignPatch(sheet, patch, env.storage.customThemes ?? []);
        const { nextStorage } = replaceSheetInStorage(env.storage, docIndex, doc, sheetIndex, nextSheet);
        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_apply_sheet_design',
          docId: doc.id,
          summary: `Applied sheet design (${Object.keys(patch).join(', ')})`,
          opsCount: Object.keys(patch).length,
          snapshotLabel: '应用全局画布样式前',
          snapshotDocJson: JSON.stringify(doc),
          snapshotSummary: `${countSubtreeNodes(sheet.root)} 节点 · 全局样式前`,
        });
        return {
          ok: true,
          mode: commit.mode,
          docId: doc.id,
          sheetId: sheet.id,
          rootId: nextSheet.root.id,
          appliedKeys: Object.keys(patch),
          revision: commit.revision,
          snapshotId: commit.snapshotId ?? null,
          ...(normalizedNotes.length > 0 ? { normalizedNotes } : {}),
        };
      }

      case 'mindmap_batch_style_nodes': {
        const env = await this.bridge.loadStorage();
        const { docIndex, doc, sheetIndex, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const normalizedNotes: string[] = [];
        const selector = normalizeNodeSelector(args.selector, 'selector', normalizedNotes);
        const stylePatch = normalizeNodeStyle(args.style, 'style', normalizedNotes);
        const matchedIds = resolveSemanticNodeSelector(sheet, selector);
        const op: MindMapBatchOp = args.reset
          ? { type: 'reset_node_styles', selector }
          : {
              type: 'style_nodes',
              selector,
              style: stylePatch,
              replaceAll: Boolean(args.replaceAll),
            };
        const validation = validateBatchOps([op]);
        if (!validation.valid) {
          throw new Error(
            enhanceMindMapValidationError(
              `Style validation failed: ${validation.errors.map((e) => e.message).join('; ')}`,
            ),
          );
        }
        const execResult = executeMindMapBatchOps(sheet, [op]);
        if (!execResult.ok) {
          throw new Error(enhanceMindMapValidationError(execResult.error));
        }
        const matchedCount = matchedIds.length;
        const { nextStorage } = replaceSheetInStorage(
          env.storage,
          docIndex,
          doc,
          sheetIndex,
          execResult.sheet,
        );
        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_batch_style_nodes',
          docId: doc.id,
          summary: `${args.reset ? 'Reset' : 'Styled'} ${matchedCount} node(s)`,
          opsCount: matchedCount,
          snapshotLabel: '批量节点样式前',
          snapshotDocJson: JSON.stringify(doc),
          snapshotSummary: `${countSubtreeNodes(sheet.root)} 节点 · 批量样式前`,
        });
        return {
          ok: true,
          mode: commit.mode,
          docId: doc.id,
          sheetId: sheet.id,
          rootId: execResult.sheet.root.id,
          matchedCount,
          revision: commit.revision,
          snapshotId: commit.snapshotId ?? null,
          ...(normalizedNotes.length > 0 ? { normalizedNotes } : {}),
        };
      }

      case 'mindmap_manage_custom_themes': {
        const env = await this.bridge.loadStorage();
        const action = String(args.action ?? '');
        const existing = [...(env.storage.customThemes ?? [])];
        let affectedThemeId = '';
        let summary = '';

        if (action === 'upsert') {
          const theme = args.theme as MindMapColorThemePreset | undefined;
          if (!theme || !theme.id || !theme.label) {
            throw new Error('upsert requires theme object with id and label.');
          }
          const idx = existing.findIndex((t) => t.id === theme.id);
          if (idx >= 0) existing[idx] = theme;
          else existing.push(theme);
          affectedThemeId = theme.id;
          summary = `Upserted custom theme "${theme.label}" (${theme.id})`;
        } else if (action === 'rename') {
          const id = String(args.themeId ?? '');
          const label = String(args.label ?? '').trim();
          const idx = existing.findIndex((t) => t.id === id);
          if (idx < 0) throw new Error(`Custom theme "${id}" not found.`);
          if (!label) throw new Error('rename requires non-empty label.');
          existing[idx] = { ...existing[idx], label };
          affectedThemeId = id;
          summary = `Renamed custom theme "${id}" to "${label}"`;
        } else if (action === 'duplicate') {
          const id = String(args.themeId ?? '');
          const src = existing.find((t) => t.id === id);
          if (!src) throw new Error(`Custom theme "${id}" not found.`);
          const copy: MindMapColorThemePreset = cloneValue(src);
          copy.id = `custom-theme-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          copy.label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : `${src.label} 副本`;
          existing.push(copy);
          affectedThemeId = copy.id;
          summary = `Duplicated custom theme "${src.label}" -> "${copy.label}"`;
        } else if (action === 'delete') {
          const id = String(args.themeId ?? '');
          const next = existing.filter((t) => t.id !== id);
          if (next.length === existing.length) throw new Error(`Custom theme "${id}" not found.`);
          existing.length = 0;
          existing.push(...next);
          affectedThemeId = id;
          summary = `Deleted custom theme "${id}"`;
        } else if (action === 'generate_smart') {
          const seedColor = String(args.seedColor ?? '').trim();
          const surfaceMode = args.surfaceMode === 'light' ? 'light' : 'dark';
          const generated = generateSmartColorTheme({
            seedColor,
            surfaceMode,
            label: typeof args.label === 'string' ? args.label : undefined,
          });
          existing.push(generated);
          affectedThemeId = generated.id;
          summary = `Generated smart ${surfaceMode} theme "${generated.label}" from ${seedColor}`;
        } else {
          throw new Error(`Unsupported custom theme action "${action}".`);
        }

        const nextStorage: MindMapStorageData = {
          ...env.storage,
          customThemes: existing,
        };
        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_manage_custom_themes',
          docId: 'custom_themes',
          summary,
          opsCount: 1,
        });
        return {
          ok: true,
          themeId: affectedThemeId,
          totalCustomThemes: existing.length,
          summary,
          revision: commit.revision,
        };
      }

      case 'mindmap_export': {
        const env = await this.bridge.loadStorage();
        const { doc, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const format = String(args.format ?? '');
        const outputPath = typeof args.outputPath === 'string' && args.outputPath.trim()
          ? path.resolve(args.outputPath.trim())
          : null;

        let textOutput: string | null = null;
        let binaryOutput: Uint8Array | null = null;

        if (format === 'markdown') {
          textOutput = treeToMarkdown(sheet.root);
        } else if (format === 'opml') {
          textOutput = sheetToOpml(sheet);
        } else if (format === 'json') {
          textOutput = exportDocumentToJson(doc);
        } else if (format === 'svg') {
          textOutput = buildHighFidelitySvg({
            sheet,
            customThemes: env.storage.customThemes,
            dataMasking: Boolean(args.dataMasking),
          }).svg;
        } else if (format === 'mermaid') {
          textOutput = treeToMermaidMindmap(sheet.root);
        } else if (format === 'csv_tasks') {
          textOutput = exportSheetToCsvTasks(sheet);
        } else if (format === 'xmind') {
          binaryOutput = await exportDocumentToXmindBytes(doc);
        } else if (format === 'docx') {
          binaryOutput = await exportSheetToDocxBytes(sheet, doc.title);
        } else if (format === 'pptx') {
          binaryOutput = await exportSheetToPptxBytes(sheet, doc.title);
        } else {
          throw new Error(`Export format "${format}" is not enabled yet in this build.`);
        }

        if (outputPath) {
          fs.mkdirSync(path.dirname(outputPath), { recursive: true });
          if (binaryOutput) {
            fs.writeFileSync(outputPath, binaryOutput);
          } else if (textOutput !== null) {
            fs.writeFileSync(outputPath, textOutput, 'utf-8');
          }
          return {
            ok: true,
            format,
            outputPath,
            bytes: binaryOutput ? binaryOutput.byteLength : Buffer.byteLength(textOutput ?? '', 'utf-8'),
          };
        }

        if (binaryOutput) {
          const tempPath = path.join(os.tmpdir(), `selfwork-export-${doc.id}-${Date.now()}.${format}`);
          fs.writeFileSync(tempPath, binaryOutput);
          return {
            ok: true,
            format,
            outputPath: tempPath,
            bytes: binaryOutput.byteLength,
          };
        }

        return {
          ok: true,
          format,
          content: textOutput,
          bytes: Buffer.byteLength(textOutput ?? '', 'utf-8'),
        };
      }

      case 'mindmap_render_snapshot': {
        const env = await this.bridge.loadStorage();
        const { doc, sheet } = locateDocAndSheet(
          env.storage,
          String(args.docId ?? ''),
          typeof args.sheetId === 'string' ? args.sheetId : undefined,
        );
        const rendered = buildHighFidelitySvg({
          sheet,
          customThemes: env.storage.customThemes,
          dataMasking: Boolean(args.dataMasking),
        });
        const outPath =
          typeof args.outputPath === 'string' && args.outputPath.trim()
            ? path.resolve(args.outputPath.trim())
            : path.join(os.tmpdir(), `selfwork-mindmap-${doc.id}-${sheet.id}-${Date.now()}.svg`);
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, rendered.svg, 'utf-8');
        return {
          ok: true,
          docId: doc.id,
          sheetId: sheet.id,
          outputPath: outPath,
          width: rendered.width,
          height: rendered.height,
          bytes: Buffer.byteLength(rendered.svg, 'utf-8'),
          nodeCount: countSubtreeNodes(sheet.root),
        };
      }

      case 'mindmap_control_view': {
        const docId = String(args.docId ?? '');
        const sheetId = typeof args.sheetId === 'string' ? args.sheetId : undefined;
        const viewRes = await this.bridge.sendViewCommand({
          docId,
          sheetId,
          focusNodeId: typeof args.focusNodeId === 'string' ? args.focusNodeId : undefined,
          fitMap: Boolean(args.fitMap),
          viewMode: typeof args.viewMode === 'string' ? (args.viewMode as 'map' | 'outliner' | 'gantt' | 'pitch') : undefined,
        });
        return {
          ok: true,
          docId,
          sheetId: sheetId ?? null,
          ...viewRes,
        };
      }

      case 'mindmap_list_snapshots': {
        const docId = typeof args.docId === 'string' ? args.docId : undefined;
        const limit = typeof args.limit === 'number' ? args.limit : 40;
        const snapshots = await this.bridge.listSnapshots(docId, limit);
        return {
          total: snapshots.length,
          snapshots,
        };
      }

      case 'mindmap_diff_snapshots': {
        const docId = String(args.docId ?? '');
        const snapId = String(args.snapshotId ?? '');
        const snap = await this.bridge.getSnapshot(snapId);
        if (!snap || !snap.docJson) {
          throw new Error(`Snapshot "${snapId}" not found.`);
        }
        const prevDoc = normalizeDocumentSheets(JSON.parse(snap.docJson) as MindMapDocument);
        let nextDoc: MindMapDocument;
        if (typeof args.targetSnapshotId === 'string' && args.targetSnapshotId.trim()) {
          const targetSnap = await this.bridge.getSnapshot(args.targetSnapshotId.trim());
          if (!targetSnap || !targetSnap.docJson) {
            throw new Error(`Target snapshot "${args.targetSnapshotId}" not found.`);
          }
          nextDoc = normalizeDocumentSheets(JSON.parse(targetSnap.docJson) as MindMapDocument);
        } else {
          const env = await this.bridge.loadStorage();
          nextDoc = locateDocAndSheet(env.storage, docId).doc;
        }
        return {
          docId,
          fromSnapshotId: snapId,
          toSnapshotId: typeof args.targetSnapshotId === 'string' ? args.targetSnapshotId : 'current',
          diff: computeDocumentDiff(prevDoc, nextDoc),
        };
      }

      case 'mindmap_restore_snapshot': {
        const docId = String(args.docId ?? '');
        const snapId = String(args.snapshotId ?? '');
        const snap = await this.bridge.getSnapshot(snapId);
        if (!snap || !snap.docJson) {
          throw new Error(`Snapshot "${snapId}" not found.`);
        }
        const restoredDoc = normalizeDocumentSheets(JSON.parse(snap.docJson) as MindMapDocument);
        const env = await this.bridge.loadStorage();
        const { docIndex, doc, sheet } = locateDocAndSheet(env.storage, docId);
        restoredDoc.id = doc.id;
        restoredDoc.updatedAt = Date.now();
        const nextDocs = [...env.storage.documents];
        nextDocs[docIndex] = restoredDoc;
        const nextStorage: MindMapStorageData = { ...env.storage, documents: nextDocs };
        const diff = computeDocumentDiff(doc, restoredDoc);
        const commit = await this.bridge.commitStorage({
          storage: nextStorage,
          expectedRevision: typeof args.expectedRevision === 'number' ? args.expectedRevision : undefined,
          toolName: 'mindmap_restore_snapshot',
          docId: doc.id,
          summary: `Restored snapshot "${snap.label}" (${snap.id})`,
          opsCount: 1,
          snapshotLabel: `回滚前保护快照 (目标: ${snap.label})`,
          snapshotDocJson: JSON.stringify(doc),
          snapshotSummary: `${countSubtreeNodes(sheet.root)} 节点 · 回滚前保护`,
        });
        return {
          ok: true,
          docId: doc.id,
          restoredSnapshotId: snap.id,
          safetySnapshotId: commit.snapshotId ?? null,
          diff,
          revision: commit.revision,
        };
      }

      default: {
        const suggestions = suggestClosestTools(
          toolName,
          MCP_TOOL_DEFINITIONS.map((t) => t.name),
        );
        throw new Error(
          `Unknown MindMap MCP tool "${toolName}". Closest tools: ${suggestions.join(', ')}. Call mindmap_graph_overview to inspect all ${MCP_TOOL_DEFINITIONS.length} tools.`,
        );
      }
    }
  }
}
