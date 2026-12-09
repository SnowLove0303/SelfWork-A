import type {
  MindMapAttachment,
  MindMapBoundary,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapCanvasBg,
  MindMapColorThemePreset,
  MindMapFontFamily,
  MindMapNodeImage,
  MindMapNodeStyle,
  MindMapNumberingConfig,
  MindMapRelationship,
  MindMapStructureType,
  MindMapSummary,
  MindMapTask,
  MindMapZone,
} from './mindmap.ts';

export type CapabilityDomainId =
  | 'workspace'
  | 'sheet'
  | 'structure'
  | 'content'
  | 'styling'
  | 'numbering'
  | 'overlay'
  | 'analysis'
  | 'io'
  | 'history'
  | 'viewport'
  | 'graph_meta';

export type CapabilityOperationKind = 'read' | 'mutate' | 'analyze' | 'io' | 'meta';

export type CapabilityEdgeKind =
  | 'REQUIRES'
  | 'TARGETS'
  | 'CONSTRAINED_BY'
  | 'COMPOSES';

export interface CapabilityDomainSpec {
  id: CapabilityDomainId;
  label: string;
  description: string;
  keywords: readonly string[];
}

export interface CapabilityBinding {
  mcpTool: string;
  batchOpType?: string;
  apiRoute: string;
  uiHandlerRefs?: readonly string[];
}

export interface CapabilityOperationNode {
  id: string;
  domain: CapabilityDomainId;
  entity: string;
  summary: string;
  kind: CapabilityOperationKind;
  keywords: readonly string[];
  binding: CapabilityBinding;
  requires?: readonly string[];
  catalogRefs?: readonly string[];
  inputSchema: Record<string, unknown>;
  goldenExample: {
    description: string;
    call: Record<string, unknown>;
  };
  pitfalls?: readonly string[];
}

export interface CapabilityRecipe {
  id: string;
  title: string;
  goal: string;
  keywords: readonly string[];
  steps: ReadonlyArray<{
    order: number;
    opId: string;
    why: string;
  }>;
  goldenPayload: Record<string, unknown>;
}

export interface MindMapCapabilityGraph {
  version: string;
  domains: readonly CapabilityDomainSpec[];
  operations: readonly CapabilityOperationNode[];
  recipes: readonly CapabilityRecipe[];
}

export interface MindMapNodeSelector {
  nodeIds?: string[];
  depth?: number | number[];
  role?: Array<'central' | 'main' | 'sub' | 'floating' | 'summary'>;
  label?: string;
  hasMarker?: string;
  titleContains?: string;
  hasTodo?: 'any' | 'checked' | 'unchecked';
  taskStatus?: Array<'todo' | 'doing' | 'done'>;
  includeDescendants?: boolean;
}

export interface MindMapSubtreeSeed {
  id?: string;
  title: string;
  note?: string;
  sticker?: string;
  labels?: string[];
  markers?: string[];
  link?: string;
  localPath?: string;
  equation?: string;
  todo?: { checked: boolean };
  task?: MindMapTask;
  style?: MindMapNodeStyle;
  structure?: MindMapStructureType;
  numbering?: MindMapNumberingConfig;
  collapsed?: boolean;
  children?: MindMapSubtreeSeed[];
}

export type MindMapSortCriterion = 'title-asc' | 'title-desc' | 'priority' | 'progress' | 'children-count';

export type MindMapBatchOp =
  | {
      type: 'add_subtree';
      parentId: string;
      index?: number;
      nodes: MindMapSubtreeSeed[];
    }
  | {
      type: 'add_sibling';
      targetId: string;
      position?: 'before' | 'after';
      node: MindMapSubtreeSeed;
    }
  | {
      type: 'insert_parent';
      targetIds: string[];
      title: string;
    }
  | {
      type: 'update_node';
      nodeId: string;
      title?: string;
      note?: string | null;
      sticker?: string | null;
      link?: string | null;
      localPath?: string | null;
      topicLinkId?: string | null;
      crossSheetLink?: { docId?: string; sheetId: string; nodeId: string } | null;
      equation?: string | null;
      masked?: boolean;
      collapsed?: boolean;
      structure?: MindMapStructureType | null;
      attachments?: MindMapAttachment[] | null;
      image?: MindMapNodeImage | null;
    }
  | {
      type: 'delete_nodes';
      nodeIds: string[];
    }
  | {
      type: 'duplicate_node';
      nodeId: string;
    }
  | {
      type: 'move_node';
      nodeId: string;
      targetId: string;
      position: 'before' | 'inside' | 'after';
    }
  | {
      type: 'reorder_sibling';
      nodeId: string;
      delta: -1 | 1;
    }
  | {
      type: 'indent_node';
      nodeId: string;
    }
  | {
      type: 'outdent_node';
      nodeId: string;
    }
  | {
      type: 'sort_children';
      parentId: string;
      criterion: MindMapSortCriterion;
      recursive?: boolean;
    }
  | {
      type: 'fold_to_level';
      level: number;
    }
  | {
      type: 'keep_text_only';
      nodeIds: string[];
    }
  | {
      type: 'set_labels';
      nodeIds: string[];
      mode: 'replace' | 'add' | 'remove' | 'toggle';
      labels: string[];
    }
  | {
      type: 'toggle_marker';
      nodeIds: string[];
      markerId: string;
      forceState?: 'add' | 'remove';
    }
  | {
      type: 'set_todo';
      nodeIds: string[];
      action: 'enable' | 'disable' | 'check' | 'uncheck' | 'toggle';
    }
  | {
      type: 'set_task';
      nodeId: string;
      task: MindMapTask | null;
    }
  | {
      type: 'set_numbering';
      targetId: string;
      scope?: 'children' | 'siblings';
      numbering: MindMapNumberingConfig | null;
      applyToSiblings?: boolean;
    }
  | {
      type: 'style_nodes';
      selector: MindMapNodeSelector;
      style: Partial<MindMapNodeStyle>;
      replaceAll?: boolean;
    }
  | {
      type: 'reset_node_styles';
      selector: MindMapNodeSelector;
    }
  | {
      type: 'upsert_boundary';
      hostNodeId: string;
      boundary: Omit<MindMapBoundary, 'id'> & { id?: string };
    }
  | {
      type: 'delete_boundary';
      hostNodeId: string;
      boundaryId: string;
    }
  | {
      type: 'upsert_summary';
      hostNodeId: string;
      summary: Omit<MindMapSummary, 'id' | 'topic'> & {
        id?: string;
        topicTitle?: string;
        topic?: MindMapSubtreeSeed;
      };
    }
  | {
      type: 'delete_summary';
      hostNodeId: string;
      summaryId: string;
    }
  | {
      type: 'upsert_callout';
      hostNodeId: string;
      callout: Omit<MindMapCallout, 'id'> & { id?: string };
    }
  | {
      type: 'delete_callout';
      hostNodeId: string;
      calloutId: string;
    }
  | {
      type: 'upsert_relationship';
      relationship: Omit<MindMapRelationship, 'id'> & { id?: string };
    }
  | {
      type: 'delete_relationship';
      relationshipId: string;
    }
  | {
      type: 'create_floating_topic';
      x: number;
      y: number;
      node: MindMapSubtreeSeed;
    }
  | {
      type: 'move_floating_topic';
      floatingId: string;
      x: number;
      y: number;
    }
  | {
      type: 'align_floating_topics';
      floatingNodeIds: string[];
      alignment: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
    }
  | {
      type: 'distribute_floating_topics';
      floatingNodeIds: string[];
      axis: 'horizontal' | 'vertical';
    }
  | {
      type: 'upsert_zone';
      zone: Omit<MindMapZone, 'id'> & { id?: string };
    }
  | {
      type: 'delete_zone';
      zoneId: string;
    }
  | {
      type: 'fit_zone_to_content';
      zoneId: string;
    }
  | {
      type: 'zone_z_order';
      zoneId: string;
      direction: 'front' | 'back' | 'forward' | 'backward';
    }
  | {
      type: 'move_main_tree';
      x: number;
      y: number;
    }
  | {
      type: 'replace_text';
      query: string;
      replacement: string;
      caseSensitive?: boolean;
      includeNotes?: boolean;
      replaceAll?: boolean;
      targetNodeId?: string;
    };

export interface MindMapSheetDesignPatch {
  layout?: MindMapStructureType;
  branchStyle?: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  rainbowBranch?: boolean;
  rainbowPaletteId?: string;
  branchColor?: string;
  canvasBg?: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  justifyAlignment?: boolean;
  autoColorFloating?: boolean;
  autoColorRelationships?: boolean;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  skeletonId?: string;
  themeId?: string;
  showTopicCount?: boolean;
  showMarkerLegend?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
}

export interface MindMapSnapshotRecord {
  id: string;
  docId: string;
  label: string;
  actor: string;
  summary: string;
  revision: number;
  createdAt: number;
  docJson?: string;
}

export interface MindMapDiffReport {
  addedNodeIds: string[];
  removedNodeIds: string[];
  modifiedNodes: Array<{
    nodeId: string;
    prevTitle: string;
    nextTitle: string;
    changedFields: string[];
  }>;
  sheetChanges: {
    addedSheets: string[];
    removedSheets: string[];
    modifiedDesignKeys: string[];
  };
  overlayDelta: {
    relationships: number;
    boundaries: number;
    summaries: number;
    callouts: number;
    floatingTopics: number;
    zones: number;
  };
  summary: string;
}

export interface MindMapHealthReport {
  totalNodes: number;
  maxDepth: number;
  depthHistogram: Record<number, number>;
  mainBranchCounts: Array<{ nodeId: string; title: string; subtreeSize: number }>;
  imbalanceRatio: number;
  longTitleNodes: Array<{ nodeId: string; title: string; length: number }>;
  todoSummary: { total: number; checked: number; unchecked: number };
  taskSummary: { total: number; todo: number; doing: number; done: number; overdue: number };
  overlaySummary: {
    relationships: number;
    boundaries: number;
    summaries: number;
    callouts: number;
    floatingTopics: number;
    zones: number;
  };
  suggestions: string[];
}

export interface AgentAuditLogEntry {
  id: string;
  actor: string;
  tool: string;
  docId?: string;
  opCount: number;
  summary: string;
  revision: number;
  createdAt: number;
}

export interface CustomThemeMutationPayload {
  action: 'upsert' | 'rename' | 'duplicate' | 'delete' | 'generate_smart';
  theme?: MindMapColorThemePreset;
  themeId?: string;
  label?: string;
  seedColor?: string;
  surfaceMode?: 'dark' | 'light';
}
