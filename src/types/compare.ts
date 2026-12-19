export type CompareFormatFamily =
  | 'markdown'
  | 'word'
  | 'pdf'
  | 'spreadsheet'
  | 'internal'
  | 'text'
  | 'unsupported';

export type CompareDecoderKind =
  | 'markdown'
  | 'text'
  | 'docx'
  | 'doc'
  | 'pdf'
  | 'tabular'
  | 'swdoc'
  | 'unsupported';

export type CompareFilterGroupId = 'supported' | 'word' | 'pdf' | 'markdown' | 'spreadsheet' | 'all';

export interface CompareFormatCapabilities {
  readonly visualView: boolean;
  readonly outline: boolean;
  readonly textExtract: boolean;
  readonly tabular: boolean;
  readonly textDiff: boolean;
  readonly tabularDiff: boolean;
}

export interface CompareFormatSpec {
  readonly ext: string;
  readonly label: string;
  readonly badgeText: string;
  readonly family: CompareFormatFamily;
  readonly decoderKind: CompareDecoderKind;
  readonly capabilities: CompareFormatCapabilities;
}

export type CompareSourceKind = 'local_file' | 'browser_file' | 'internal_doc';

export interface CompareFileRef {
  id: string;
  sourceKind: CompareSourceKind;
  name: string;
  ext: string;
  /** Absolute local path on desktop, virtual browser dir/name, or `swdoc://<pageId>`. */
  path: string;
  parentDir: string;
  sizeBytes: number;
  modifiedMs: number;
  internalPageId?: string;
}

export interface DirectoryEntryItem {
  name: string;
  path: string;
  parentDir: string;
  ext: string;
  isDir: boolean;
  sizeBytes: number;
  modifiedMs: number;
  sourceKind: CompareSourceKind;
}

export type QueueSortOrder = 'name_asc' | 'name_desc' | 'mtime_desc' | 'type_asc';

export interface BoundFolderQueue {
  dirPath: string;
  dirLabel: string;
  parentDir?: string | null;
  filterGroup: CompareFilterGroupId;
  sortOrder: QueueSortOrder;
  includeSubdirs: boolean;
  entries: CompareFileRef[];
  subFolders?: DirectoryEntryItem[];
  currentIndex: number;
  lastError?: string | null;
}

export interface CompareOutlineItem {
  id: string;
  title: string;
  level: number;
  anchorIndex: number;
}

export interface CompareTextBlock {
  index: number;
  id: string;
  text: string;
  headingLevel?: number;
  pageNumber?: number;
  sheetName?: string;
  rowIndex?: number;
}

export interface CompareTabularSheet {
  name: string;
  headers: string[];
  rows: string[][];
  totalRows: number;
  totalCols: number;
  truncated?: boolean;
}

export interface ComparePdfPageText {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface DocConversionInfo {
  status: 'native' | 'converted' | 'fallback_text' | 'unavailable';
  converterName?: string;
  reason?: string;
}

export interface DecodedCompareDocument {
  fileRef: CompareFileRef;
  formatSpec: CompareFormatSpec;
  title: string;
  decoderKind: CompareDecoderKind;
  /** Whether full-text / sheet search & diff index has already been extracted. */
  indexed: boolean;
  plainText: string;
  textBlocks: CompareTextBlock[];
  outline: CompareOutlineItem[];
  /** Sanitized HTML payload for `.docx` fallback or rendered markdown fragments. */
  htmlContent?: string;
  /** Raw markdown string when applicable. */
  markdownContent?: string;
  /** Direct HTTP loopback stream URL (Desktop) or Blob URL for zero-copy streaming. */
  streamUrl?: string;
  /** Local cached `.pdf` path on Desktop after Office-to-PDF conversion. */
  convertedPdfPath?: string;
  /** Raw binary buffer for `.pdf` / `.docx` / `.xlsx` viewers when streaming from memory. */
  binaryData?: Uint8Array;
  /** Normalized OOXML `.xlsx` bytes converted from `.xls` / `.csv` for `@js-preview/excel`. */
  normalizedXlsxBytes?: Uint8Array;
  /** Whether the host OS has a native Shell `IPreviewHandler` for this local file. */
  nativePreviewAvailable?: boolean;
  /** Display name of the OS Shell preview handler (e.g. `WPS文字 预览器`). */
  nativeHandlerName?: string;
  /** Registry CLSID of the OS Shell preview handler for session circuit-breaking. */
  nativeClsid?: string;
  pdfPages?: ComparePdfPageText[];
  isScannedPdf?: boolean;
  sheets?: CompareTabularSheet[];
  docConversion?: DocConversionInfo;
  warnings: string[];
  loadedAtMs: number;
}

export type CompareZoomMode = 'fit_width' | 'manual';

export interface CompareZoomPolicy {
  readonly minPercent: number;
  readonly maxPercent: number;
  readonly stepPercent: number;
  readonly fitMaxPercent: number;
  readonly fitPaddingPx: number;
  readonly fallbackContentWidthPx: number;
}

export interface ComparePaneState {
  id: string;
  title: string;
  isPinned: boolean;
  activeFile: CompareFileRef | null;
  boundFolder: BoundFolderQueue | null;
  zoomPercent: number;
  zoomMode?: CompareZoomMode;
  activeSheetIndex: number;
  activePageNumber: number;
  externallyModified: boolean;
  loadStatus: 'idle' | 'loading' | 'ready' | 'error';
  loadError: string | null;
}

export type CompareLayoutMode = '2-cols' | '3-cols' | '4-cols' | '2x2-grid';

export type CompareDiffMode = 'off' | 'text' | 'tabular';

export interface DiffTextHunk {
  id: string;
  type: 'equal' | 'added' | 'removed';
  value: string;
  leftLineStart: number;
  leftLineEnd: number;
  rightLineStart: number;
  rightLineEnd: number;
  anchorIndex?: number;
}

export interface TextDiffResult {
  leftPaneId: string;
  rightPaneId: string;
  hunks: DiffTextHunk[];
  addedCount: number;
  removedCount: number;
  changeHunkIndices: number[];
  computedAtMs: number;
}

export type TabularRowDiffStatus = 'added' | 'removed' | 'modified' | 'unchanged';

export interface TabularRowDiffItem {
  key: string;
  status: TabularRowDiffStatus;
  leftRowIndex: number | null;
  rightRowIndex: number | null;
  leftRow: string[] | null;
  rightRow: string[] | null;
  changedColIndices: number[];
}

export interface TabularDiffResult {
  leftPaneId: string;
  rightPaneId: string;
  sheetName: string;
  keyColumnIndex: number;
  headers: string[];
  rows: TabularRowDiffItem[];
  counts: Record<TabularRowDiffStatus, number>;
  computedAtMs: number;
}

export interface SearchMatchItem {
  paneId: string;
  matchIndex: number;
  snippet: string;
  blockIndex: number;
  pageNumber?: number;
  sheetName?: string;
  rowIndex?: number;
  colIndex?: number;
}

export interface PaneSearchResult {
  paneId: string;
  totalHits: number;
  matches: SearchMatchItem[];
}

export interface CompareWorkspaceSnapshot {
  id: string;
  name: string;
  savedAtMs: number;
  layoutMode: CompareLayoutMode;
  syncScroll: boolean;
  diffMode: CompareDiffMode;
  diffLeftPaneId: string;
  diffRightPaneId: string;
  autoReDiffOnStep: boolean;
  panes: Array<{
    id: string;
    isPinned: boolean;
    activeFile: CompareFileRef | null;
    boundFolderDir: string | null;
    boundFilterGroup: CompareFilterGroupId;
    boundSortOrder: QueueSortOrder;
    boundIndex: number;
    zoomPercent: number;
    zoomMode?: CompareZoomMode;
    activeSheetIndex: number;
  }>;
}

export interface PinnedDirectoryItem {
  path: string;
  label: string;
  pinnedAtMs: number;
}

export interface ExplorerPaneSlotState {
  paneId: string;
  currentDir: string;
  parentDir: string | null;
  entries: DirectoryEntryItem[];
  siblingDirs?: DirectoryEntryItem[];
  siblingIndex?: number;
  loading: boolean;
  error: string | null;
  filterGroup: CompareFilterGroupId;
}

export interface CompareSplitRatioState {
  cols2?: number[];
  cols3?: number[];
  gridCols?: number[];
  gridRows?: number[];
}

export interface PersistedCompareStorage {
  version: number;
  explorerCollapsed: boolean;
  explorerDualMode?: boolean;
  lastDirectory: string;
  paneExplorerDirs?: Record<string, string>;
  layoutRatios?: CompareSplitRatioState;
  pinnedDirectories: PinnedDirectoryItem[];
  recentDirectories: string[];
  explorerFilterGroup: CompareFilterGroupId;
  activeSession: CompareWorkspaceSnapshot;
  savedSessions: CompareWorkspaceSnapshot[];
}
