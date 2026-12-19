/**
 * L1 Pluggable Policies & Catalogs for the Docs Editor (Milkdown + Viewport + Zoom + Select-All + List Continuity).
 * All business thresholds, bounds, storage keys, custom-block whitelists, and slash command entries live here (Class B).
 * L2 pure engines receive these policies via dependency injection and contain zero hardcoded defaults.
 */
import type { BlockType } from '../../../types/docs.ts';

export type DocWidthMode = 'full' | 'reading';
export type DocEditorMode = 'markdown' | 'blocks';

export interface DocZoomPolicy {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly defaultZoom: number;
  readonly precision: number;
  readonly storageKey: string;
}

export interface DocWidthPolicy {
  readonly modes: readonly DocWidthMode[];
  readonly defaultMode: DocWidthMode;
  readonly readingMaxWidthPx: number;
  readonly storageKey: string;
}

export interface DocEditorModePolicy {
  readonly modes: readonly DocEditorMode[];
  readonly defaultMode: DocEditorMode;
  readonly customBlockTypes: readonly string[];
  readonly storageKey: string;
}

export interface DocSelectAllPolicy {
  /** ProseMirror or block container types where 1st Ctrl+A selects the local scope and 2nd Ctrl+A escalates to full doc. */
  readonly scopedNodeTypes: readonly string[];
  /** Native form element tag names (uppercase) whose local Ctrl+A must never be hijacked. */
  readonly ignoredTags: readonly string[];
}

export interface DocOrderedListPolicy {
  /** Block types that may appear nested inside an ordered list without resetting numbering. */
  readonly continuableBlockTypes: readonly string[];
  /** Block types that always reset an active ordered list sequence. */
  readonly resetBlockTypes: readonly string[];
}

export interface DocMilkdownSlashItem {
  readonly id: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly keywords: readonly string[];
  readonly kind:
    | 'h1'
    | 'h2'
    | 'h3'
    | 'bullet'
    | 'numbered'
    | 'todo'
    | 'quote'
    | 'code'
    | 'table'
    | 'divider'
    | 'ai';
}

export const DOC_EDITOR_ZOOM_POLICY: DocZoomPolicy = {
  min: 0.7,
  max: 2.0,
  step: 0.1,
  defaultZoom: 1.0,
  precision: 2,
  storageKey: 'selfwork_doc_editor_zoom_v1',
};

export const DOC_EDITOR_WIDTH_POLICY: DocWidthPolicy = {
  modes: ['full', 'reading'],
  defaultMode: 'full',
  readingMaxWidthPx: 896,
  storageKey: 'selfwork_doc_editor_width_v1',
};

export const DOC_EDITOR_MODE_POLICY: DocEditorModePolicy = {
  modes: ['markdown', 'blocks'],
  defaultMode: 'markdown',
  customBlockTypes: [
    'callout',
    'math',
    'mindmap',
    'columns',
    'synced',
    'media',
    'toggle',
    'toc',
  ] satisfies readonly BlockType[],
  storageKey: 'selfwork_doc_editor_mode_v1',
};

export const DOC_EDITOR_SELECT_ALL_POLICY: DocSelectAllPolicy = {
  scopedNodeTypes: ['code_block', 'code', 'table_cell', 'table_header', 'table'],
  ignoredTags: ['INPUT', 'TEXTAREA', 'SELECT'],
};

export const DOC_ORDERED_LIST_POLICY: DocOrderedListPolicy = {
  continuableBlockTypes: ['bullet', 'todo', 'code', 'quote', 'p'],
  resetBlockTypes: ['h1', 'h2', 'h3', 'divider', 'table', 'callout', 'mindmap', 'columns', 'toc', 'media', 'synced'],
};

export const DOC_MILKDOWN_SLASH_ITEMS: readonly DocMilkdownSlashItem[] = [
  { id: 'ai', label: 'AI 写作', shortcut: '/ai', keywords: ['ai', 'ask', '生成', '写作'], kind: 'ai' },
  { id: 'h1', label: '一级标题', shortcut: '#', keywords: ['h1', 'heading', '标题', '一级'], kind: 'h1' },
  { id: 'h2', label: '二级标题', shortcut: '##', keywords: ['h2', 'heading', '标题', '二级'], kind: 'h2' },
  { id: 'h3', label: '三级标题', shortcut: '###', keywords: ['h3', 'heading', '标题', '三级'], kind: 'h3' },
  { id: 'bullet', label: '无序列表', shortcut: '-', keywords: ['ul', 'bullet', 'list', '列表'], kind: 'bullet' },
  { id: 'numbered', label: '有序列表', shortcut: '1.', keywords: ['ol', 'numbered', 'order', '编号'], kind: 'numbered' },
  { id: 'todo', label: '待办清单', shortcut: '[]', keywords: ['todo', 'task', 'check', '待办'], kind: 'todo' },
  { id: 'quote', label: '引用块', shortcut: '>', keywords: ['quote', 'blockquote', '引用'], kind: 'quote' },
  { id: 'code', label: '代码块', shortcut: '```', keywords: ['code', 'fence', '代码'], kind: 'code' },
  { id: 'table', label: '表格', shortcut: '| |', keywords: ['table', 'grid', '表格'], kind: 'table' },
  { id: 'divider', label: '分割线', shortcut: '---', keywords: ['hr', 'divider', 'line', '分割'], kind: 'divider' },
];

export type DocEditorCommandId =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'bullet'
  | 'numbered'
  | 'todo'
  | 'quote'
  | 'codeBlock'
  | 'table'
  | 'divider'
  | 'selectAll'
  | 'copy'
  | 'cut'
  | 'paste';

export interface DocFormatToolbarPolicy {
  readonly storageKey: string;
  readonly defaultOpen: boolean;
}

export const DOC_FORMAT_TOOLBAR_POLICY: DocFormatToolbarPolicy = {
  storageKey: 'selfwork_doc_format_toolbar_open_v1',
  defaultOpen: false,
};
