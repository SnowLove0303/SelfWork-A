import type { MindMapNode } from './mindmap.ts';

// 块级原子节点类型 (Notion Block Models)
export type BlockType =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'numbered'
  | 'callout'
  | 'quote'
  | 'code'
  | 'divider'
  | 'table'
  | 'toggle'
  | 'image'
  | 'mindmap'
  | 'math'
  | 'columns'
  | 'toc'
  | 'media'
  | 'synced';

export interface MediaBlockProperties {
  url?: string;
  mediaType?: 'video' | 'audio' | 'embed';
  title?: string;
  autoplay?: boolean;
}

export interface SyncedBlockProperties {
  syncId: string;
  isOriginal?: boolean;
  title?: string;
}

// 文档行内批注与评论流模型 (DocComment)
export interface DocCommentReply {
  id: string;
  author: string;
  content: string;
  createdAt: number;
}

export interface DocComment {
  id: string;
  pageId: string;
  blockId?: string;
  highlightedText: string;
  content: string;
  author: string;
  createdAt: number;
  isResolved: boolean;
  replies?: DocCommentReply[];
}

// 细粒度阅读指标模型 (DocReadingMetrics)
export interface DocReadingMetrics {
  totalWords: number;
  chineseChars: number;
  englishWords: number;
  codeLines: number;
  imageCount: number;
  tableCount: number;
  estimatedSilentReadMinutes: number;
  estimatedSpeechMinutes: number;
}

export interface ColumnItem {
  id: string;
  content: string;
}

export interface ColumnsBlockProperties {
  columnCount: 2 | 3;
  columns: ColumnItem[];
}

export interface DocSnapshot {
  id: string;
  pageId: string;
  timestamp: number;
  label?: string;
  blockCount: number;
  wordCount: number;
  charCount: number;
  blocks: DocBlock[];
}

export interface TableBlockProperties {
  hasHeaderRow?: boolean;
  hasHeaderCol?: boolean;
  rows: string[][];
}

export interface MindMapBlockProperties {
  title?: string;
  root?: MindMapNode;
  layoutDirection?: 'right' | 'both';
  rainbowBranch?: boolean;
}

export interface MathBlockProperties {
  latex?: string;
}

export interface DocBlock {
  id: string;
  pageId: string;
  parentId?: string | null;
  blockType: BlockType;
  content: string;
  properties?: Record<string, unknown>;
  format?: {
    textAlign?: 'left' | 'center' | 'right';
    [key: string]: unknown;
  };
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

// 分区类型定义 (Notion Partition System)
export type PartitionType = 'private' | 'favorite' | 'recent' | 'workspace';

export interface DocPartition {
  id: string;
  name: string;
  type: PartitionType;
  parentId?: string | null;
  sortOrder: number;
  isCollapsed: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DocPageMindMapSource {
  mindmapDocId: string;
  mindmapTitle: string;
  sheetId: string;
  nodeId: string;
}

export interface DocPage {
  id: string;
  title: string;
  icon?: string;
  cover?: string;
  parentId?: string | null;
  partitionId?: string | null;
  collectionId?: string | null; // 若此页面是多维表格的一行
  properties?: Record<string, any> & { mindmapSource?: DocPageMindMapSource }; // 页面绑定的多维属性字典 (Row-as-Page & MindMap Source)
  isFavorite: boolean;
  isArchived: boolean;
  isDeleted?: boolean;
  deletedAt?: number;
  createdAt: number;
  updatedAt: number;
}

// 多维表格字段属性类型 (基于 Notion Collection Schema 逆向契约)
export type ColumnType =
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'date'
  | 'checkbox';

export interface SelectOption {
  id: string;
  label: string;
  color: string; // 'sky' | 'emerald' | 'amber' | 'rose' | 'purple' | 'slate'
}

export interface ColumnSchema {
  id: string;
  name: string;
  type: ColumnType;
  width?: number;
  options?: SelectOption[];
}

export type CollectionSchemaMap = Record<string, ColumnSchema>;

// 多维表格视图 Tab 定义 (Notion Multi-View Tabs)
export interface DbCollectionView {
  id: string;
  name: string;
  type: 'table' | 'board' | 'list';
  filter?: Record<string, any>;
  sort?: { property: string; direction: 'asc' | 'desc' };
}

export interface DbCollection {
  id: string;
  pageId?: string | null;
  partitionId?: string | null;
  name: string;
  description?: string;
  schema: CollectionSchemaMap;
  views?: DbCollectionView[];
  format?: {
    tableProperties?: Array<{ property: string; width: number; visible: boolean }>;
  };
  isFavorite?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface DbCollectionRow {
  id: string;
  collectionId: string;
  cells: Record<string, any>; // colId -> value
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

// Notion 经典 Side Peek 侧边预览抽屉状态
export interface SidePeekState {
  isOpen: boolean;
  rowId: string | null;
  collectionId: string | null;
  isMaximized: boolean;
}
