export type MindMapBranchStyle = 'curve' | 'elbow' | 'straight';
export type MindMapCanvasBg = 'dots' | 'grid' | 'plain';

export type MindMapStructureType =
  | 'right'
  | 'left'
  | 'both'
  | 'org-down'
  | 'org-up'
  | 'tree-right'
  | 'tree-left'
  | 'brace-right'
  | 'brace-left'
  | 'timeline-h'
  | 'timeline-v'
  | 'fishbone-l'
  | 'fishbone-r'
  | 'matrix'
  | 'treetable';

export type MindMapNodeShape =
  | 'rounded'
  | 'rect'
  | 'pill'
  | 'underline'
  | 'none'
  | 'parallelogram'
  | 'diamond'
  | 'hexagon'
  | 'ellipse'
  | 'cloud'
  | 'card'
  | 'database'
  | 'bracket'
  | 'flag'
  | 'arrow-right'
  | 'trapezoid';

export type MindMapNodeLineStyle = 'solid' | 'dashed' | 'dotted';
export type MindMapFontFamily = 'system' | 'sans' | 'serif' | 'mono' | 'hand';
export type MindMapTextAlign = 'left' | 'center' | 'right';
export type MindMapFillPattern = 'solid' | 'hand-drawn' | 'diagonal';
export type MindMapQuickStyleId =
  | 'very-important'
  | 'important'
  | 'question'
  | 'cross-out'
  | 'done-muted';
export type MindMapSummaryShape = 'brace' | 'square' | 'straight';
export type MindMapCalloutShape = 'rounded' | 'rect' | 'pill';

export type MindMapNumberingPattern =
  | 'none'
  | 'arabic'
  | 'upper-alpha'
  | 'lower-alpha'
  | 'roman';

export interface MindMapNumberingConfig {
  pattern: MindMapNumberingPattern;
  tiered?: boolean;
  startsHere?: boolean;
  prefix?: string;
  suffix?: string;
}

export type MindMapViewMode = 'map' | 'outliner' | 'gantt' | 'pitch';

export interface MindMapFilterCriteria {
  markers?: string[];
  labels?: string[];
  taskStatus?: Array<'todo' | 'doing' | 'done' | 'overdue'>;
  priorities?: number[];
  hasNote?: boolean;
  hasLink?: boolean;
  hasTodo?: 'any' | 'checked' | 'unchecked';
  hasMedia?: boolean;
}

export interface MindMapMarkerPreset {
  id: string;
  label: string;
  color: string;
  category?: string;
  symbol?: string;
  progress?: number;
  xmindId?: string;
}

export const MINDMAP_MARKER_PRESETS: MindMapMarkerPreset[] = [
  { id: 'p0', label: 'P0', color: '#F43F5E', category: 'priority', xmindId: 'priority-1' },
  { id: 'p1', label: 'P1', color: '#F59E0B', category: 'priority', xmindId: 'priority-2' },
  { id: 'p2', label: 'P2', color: '#38BDF8', category: 'priority', xmindId: 'priority-3' },
  { id: 'doing', label: '进行', color: '#A855F7', category: 'progress', progress: 50, xmindId: 'task-half' },
  { id: 'done', label: '完成', color: '#10B981', category: 'progress', progress: 100, xmindId: 'task-done' },
  { id: 'star', label: '★', color: '#FACC15', category: 'star', symbol: '★', xmindId: 'star-yellow' },
];

export interface MindMapColorThemePreset {
  id: string;
  label: string;
  rainbowBranch: boolean;
  branchColor: string;
  canvasBg: MindMapCanvasBg;
  canvasBgColor?: string;
  swatches: string[];
}

export const MINDMAP_COLOR_THEMES: MindMapColorThemePreset[] = [
  {
    id: 'midnight',
    label: '极夜蓝',
    rainbowBranch: false,
    branchColor: '#4F87FF',
    canvasBg: 'dots',
    canvasBgColor: '#0B111E',
    swatches: ['#0B111E', '#38BDF8', '#4F87FF'],
  },
  {
    id: 'vivid',
    label: '活力彩',
    rainbowBranch: true,
    branchColor: '#4F87FF',
    canvasBg: 'dots',
    canvasBgColor: '#111622',
    swatches: ['#FF6B6B', '#FFD93D', '#6BCB77', '#4F87FF'],
  },
  {
    id: 'cyber',
    label: '网格紫',
    rainbowBranch: true,
    branchColor: '#C77DFF',
    canvasBg: 'grid',
    canvasBgColor: '#121024',
    swatches: ['#0F172A', '#C77DFF', '#38BDF8'],
  },
  {
    id: 'emerald',
    label: '翡翠净',
    rainbowBranch: false,
    branchColor: '#10B981',
    canvasBg: 'plain',
    canvasBgColor: '#071E18',
    swatches: ['#064E3B', '#10B981', '#34D399'],
  },
  {
    id: 'amber',
    label: '琥珀暖',
    rainbowBranch: false,
    branchColor: '#F59E0B',
    canvasBg: 'dots',
    canvasBgColor: '#1C1712',
    swatches: ['#1E1B18', '#F59E0B', '#FBBF24'],
  },
];

export interface MindMapNodeStyle {
  color?: string;
  background?: string;
  borderColor?: string;
  lineStyle?: MindMapNodeLineStyle;
  borderWidth?: number;
  shadow?: boolean;
  fontFamily?: MindMapFontFamily;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  textAlign?: MindMapTextAlign;
  shape?: MindMapNodeShape;
  branchColor?: string;
  branchLineStyle?: MindMapBranchStyle;
  branchLineWidth?: number;
  quickStyleId?: MindMapQuickStyleId;
  handDrawn?: boolean;
  fillPattern?: MindMapFillPattern;
}

export interface MindMapTodo {
  checked: boolean;
}

export interface MindMapTask {
  status: 'todo' | 'doing' | 'done';
  priority?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  progress?: number;
  startDate?: string;
  endDate?: string;
  assignee?: string;
  syncedTaskId?: string;
}

export interface MindMapNodeImage {
  dataUrl: string;
  width: number;
  height: number;
  name?: string;
  rotation?: number;
}

export interface MindMapAttachment {
  id: string;
  name: string;
  pathOrUrl: string;
  size?: number;
}

export interface MindMapCallout {
  id: string;
  title: string;
  shape?: MindMapCalloutShape;
  background?: string;
  borderColor?: string;
  color?: string;
  dashed?: boolean;
  lineWidth?: number;
  fontSize?: number;
  bold?: boolean;
  offsetX?: number;
  offsetY?: number;
}

export interface MindMapSummary {
  id: string;
  rangeStart: number;
  rangeEnd: number;
  topic: MindMapNode;
  borderColor?: string;
  bracketShape?: MindMapSummaryShape;
  lineWidth?: number;
}

export type MindMapBoundaryShape = 'rounded' | 'rect' | 'pill' | 'cloud';
export type MindMapBoundaryLineStyle = 'dashed' | 'dotted' | 'solid';

export interface MindMapBoundary {
  id: string;
  rangeStart: number;
  rangeEnd: number;
  rangeType: 'children' | 'parent';
  title?: string;
  titleColor?: string;
  titleFontSize?: number;
  shape?: MindMapBoundaryShape;
  lineStyle?: MindMapBoundaryLineStyle;
  lineWidth?: number;
  background?: string;
  borderColor?: string;
  dashed?: boolean;
}

export type MindMapRelAnchorSide = 'auto' | 'top' | 'right' | 'bottom' | 'left';

export interface MindMapRelationship {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  style?: 'curve' | 'straight';
  dashed?: boolean;
  lineStyle?: MindMapNodeLineStyle;
  lineWidth?: number;
  fontSize?: number;
  arrowStart?: 'arrow' | 'none';
  arrowEnd?: 'arrow' | 'none';
  color?: string;
  controlOffset?: { dx: number; dy: number };
  control2Offset?: { dx: number; dy: number };
  sourceAnchor?: MindMapRelAnchorSide;
  targetAnchor?: MindMapRelAnchorSide;
}

export interface MindMapFloatingNode {
  id: string;
  x: number;
  y: number;
  node: MindMapNode;
}

export interface MindMapZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  color?: string;
  dashed?: boolean;
  fillOpacity?: number;
  folded?: boolean;
  zIndex?: number;
}

export interface MindMapHistorySnapshot {
  root: MindMapNode;
  relationships: MindMapRelationship[];
  floatingTopics: MindMapFloatingNode[];
  zones: MindMapZone[];
  rootOffset?: { x: number; y: number };
}

export interface MindMapNode {
  id: string;
  title: string;
  children?: MindMapNode[];
  isRoot?: boolean;
  collapsed?: boolean;
  structure?: MindMapStructureType;
  numbering?: MindMapNumberingConfig;
  masked?: boolean;
  style?: MindMapNodeStyle;
  markers?: string[];
  link?: string;
  topicLinkId?: string;
  note?: string;
  labels?: string[];
  todo?: MindMapTodo;
  task?: MindMapTask;
  image?: MindMapNodeImage;
  equation?: string;
  attachments?: MindMapAttachment[];
  callouts?: MindMapCallout[];
  summaries?: MindMapSummary[];
  boundaries?: MindMapBoundary[];
}

export interface NodeLayout {
  node: MindMapNode;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  parentId?: string;
  isCollapsed?: boolean;
  isSummaryTopic?: boolean;
  isFloatingRoot?: boolean;
  floatingId?: string;
  side?: 'left' | 'right' | 'top' | 'bottom';
  effectiveStructure?: MindMapStructureType;
  cellBorder?: boolean;
}

export interface MindMapSheet {
  id: string;
  title: string;
  root: MindMapNode;
  relationships?: MindMapRelationship[];
  floatingTopics?: MindMapFloatingNode[];
  zones?: MindMapZone[];
  layout?: MindMapStructureType;
  branchStyle?: MindMapBranchStyle;
  rainbowBranch?: boolean;
  branchColor?: string;
  canvasBg?: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  globalFontFamily?: MindMapFontFamily;
  themeId?: string;
  rootOffset?: { x: number; y: number };
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
}

export interface MindMapPartition {
  id: string;
  name: string;
  createdAt: number;
  isDefault?: boolean;
}

export interface MindMapDocument {
  id: string;
  partitionId: string;
  title: string;
  root: MindMapNode;
  relationships?: MindMapRelationship[];
  floatingTopics?: MindMapFloatingNode[];
  zones?: MindMapZone[];
  sheets?: MindMapSheet[];
  activeSheetId?: string;
  createdAt: number;
  updatedAt: number;
  isDeleted?: boolean;
  deletedAt?: number;
  layout?: MindMapStructureType;
  branchStyle?: MindMapBranchStyle;
  rainbowBranch?: boolean;
  branchColor?: string;
  canvasBg?: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  globalFontFamily?: MindMapFontFamily;
  themeId?: string;
  rootOffset?: { x: number; y: number };
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
}

export interface MindMapStorageData {
  partitions: MindMapPartition[];
  documents: MindMapDocument[];
  customThemes?: MindMapColorThemePreset[];
  activePartitionId: string;
  activeDocumentId: string | null;
}

export const DEFAULT_PARTITION_ID = 'default-partition-all';
export const RECYCLE_BIN_PARTITION_ID = '__recycle_bin__';

export const INITIAL_MINDMAP: MindMapNode = {
  id: 'root-mindmap-topic',
  title: '中心主题',
  isRoot: true,
  children: [
    {
      id: 'branch-topic-1',
      title: '分支主题 1',
      children: [
        { id: 'sub-topic-1-1', title: '子分支 1.1' },
        { id: 'sub-topic-1-2', title: '子分支 1.2' },
      ],
    },
    {
      id: 'branch-topic-2',
      title: '分支主题 2',
      children: [
        { id: 'sub-topic-2-1', title: '子分支 2.1' },
      ],
    },
    {
      id: 'branch-topic-3',
      title: '分支主题 3',
    },
  ],
};
