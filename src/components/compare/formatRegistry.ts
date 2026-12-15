import type {
  CompareDecoderKind,
  CompareFilterGroupId,
  CompareFormatFamily,
  CompareFormatSpec,
  CompareLayoutMode,
  CompareZoomPolicy,
} from '../../types/compare.ts';

/**
 * L1 Declarative Format Capability Matrix.
 * Decouples format extensions & viewer capabilities from L2 core algorithms and L4 components.
 */
export const COMPARE_FORMAT_SPECS: readonly CompareFormatSpec[] = [
  {
    ext: 'md',
    label: 'Markdown',
    badgeText: 'MD',
    family: 'markdown',
    decoderKind: 'markdown',
    capabilities: {
      visualView: true,
      outline: true,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'markdown',
    label: 'Markdown',
    badgeText: 'MD',
    family: 'markdown',
    decoderKind: 'markdown',
    capabilities: {
      visualView: true,
      outline: true,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'txt',
    label: '纯文本',
    badgeText: 'TXT',
    family: 'text',
    decoderKind: 'text',
    capabilities: {
      visualView: true,
      outline: false,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'log',
    label: '文本日志',
    badgeText: 'LOG',
    family: 'text',
    decoderKind: 'text',
    capabilities: {
      visualView: true,
      outline: false,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'json',
    label: 'JSON 数据',
    badgeText: 'JSON',
    family: 'text',
    decoderKind: 'text',
    capabilities: {
      visualView: true,
      outline: false,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'docx',
    label: 'Word 文档',
    badgeText: 'DOCX',
    family: 'word',
    decoderKind: 'docx',
    capabilities: {
      visualView: true,
      outline: true,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'doc',
    label: 'Word 97-2003',
    badgeText: 'DOC',
    family: 'word',
    decoderKind: 'doc',
    capabilities: {
      visualView: true,
      outline: true,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'pdf',
    label: 'PDF 文档',
    badgeText: 'PDF',
    family: 'pdf',
    decoderKind: 'pdf',
    capabilities: {
      visualView: true,
      outline: true,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
  {
    ext: 'xlsx',
    label: 'Excel 工作簿',
    badgeText: 'XLSX',
    family: 'spreadsheet',
    decoderKind: 'tabular',
    capabilities: {
      visualView: true,
      outline: false,
      textExtract: true,
      tabular: true,
      textDiff: true,
      tabularDiff: true,
    },
  },
  {
    ext: 'xls',
    label: 'Excel 97-2003',
    badgeText: 'XLS',
    family: 'spreadsheet',
    decoderKind: 'tabular',
    capabilities: {
      visualView: true,
      outline: false,
      textExtract: true,
      tabular: true,
      textDiff: true,
      tabularDiff: true,
    },
  },
  {
    ext: 'csv',
    label: 'CSV 表格',
    badgeText: 'CSV',
    family: 'spreadsheet',
    decoderKind: 'tabular',
    capabilities: {
      visualView: true,
      outline: false,
      textExtract: true,
      tabular: true,
      textDiff: true,
      tabularDiff: true,
    },
  },
  {
    ext: 'swdoc',
    label: '玄枢文档',
    badgeText: '玄枢',
    family: 'internal',
    decoderKind: 'swdoc',
    capabilities: {
      visualView: true,
      outline: true,
      textExtract: true,
      tabular: false,
      textDiff: true,
      tabularDiff: false,
    },
  },
];

export const UNKNOWN_FORMAT_SPEC: CompareFormatSpec = {
  ext: '',
  label: '未知格式',
  badgeText: 'FILE',
  family: 'unsupported',
  decoderKind: 'unsupported',
  capabilities: {
    visualView: false,
    outline: false,
    textExtract: false,
    tabular: false,
    textDiff: false,
    tabularDiff: false,
  },
};

export function normalizeFileExtension(extOrName: string): string {
  const cleaned = String(extOrName || '').trim().toLowerCase();
  if (!cleaned) return '';
  if (!cleaned.includes('.')) return cleaned;
  const lastDot = cleaned.lastIndexOf('.');
  return lastDot >= 0 ? cleaned.slice(lastDot + 1) : '';
}

export function resolveFormatSpec(
  extOrName: string,
  specs: readonly CompareFormatSpec[] = COMPARE_FORMAT_SPECS
): CompareFormatSpec {
  const normalized = normalizeFileExtension(extOrName);
  const found = specs.find((s) => s.ext === normalized);
  return found ?? { ...UNKNOWN_FORMAT_SPEC, ext: normalized, badgeText: (normalized || 'FILE').toUpperCase() };
}

export interface CompareFilterGroupPolicy {
  readonly id: CompareFilterGroupId;
  readonly label: string;
  readonly families: readonly CompareFormatFamily[] | null;
}

export const COMPARE_FILTER_GROUPS: readonly CompareFilterGroupPolicy[] = [
  { id: 'supported', label: '支持格式', families: ['word', 'pdf', 'markdown', 'spreadsheet', 'text', 'internal'] },
  { id: 'word', label: 'Word', families: ['word'] },
  { id: 'pdf', label: 'PDF', families: ['pdf'] },
  { id: 'markdown', label: 'MD/文本', families: ['markdown', 'text'] },
  { id: 'spreadsheet', label: '表格', families: ['spreadsheet'] },
  { id: 'all', label: '全部文件', families: null },
];

export const COMPARE_IGNORED_FILE_PREFIXES: readonly string[] = ['~$', '.~'];

export const COMPARE_LAYOUT_MODES: readonly {
  id: CompareLayoutMode;
  label: string;
  paneCount: number;
}[] = [
  { id: '2-cols', label: '双栏', paneCount: 2 },
  { id: '3-cols', label: '三栏', paneCount: 3 },
  { id: '2x2-grid', label: '四栏', paneCount: 4 },
];

export const COMPARE_SPLIT_POLICY = {
  minColFraction: 0.16,
  minRowFraction: 0.2,
  keyboardStepFraction: 0.03,
} as const;

export const COMPARE_ZOOM_POLICY: CompareZoomPolicy = {
  minPercent: 25,
  maxPercent: 250,
  stepPercent: 10,
  fitMaxPercent: 115,
  fitPaddingPx: 28,
  fallbackContentWidthPx: 830,
} as const;

export interface CompareSwitchPolicy {
  readonly settleDelayMs: number;
  readonly burstWindowMs: number;
  readonly leadingWhenIdle: boolean;
  readonly nativeAttachSettleMs: number;
  readonly nativeAttachTimeoutMs: number;
  readonly nativeCircuitBreakerCooldownMs: number;
  readonly statPollIntervalMs: number;
}

export const COMPARE_SWITCH_POLICY: CompareSwitchPolicy = {
  settleDelayMs: 65,
  burstWindowMs: 140,
  leadingWhenIdle: true,
  nativeAttachSettleMs: 140,
  nativeAttachTimeoutMs: 2200,
  nativeCircuitBreakerCooldownMs: 60000,
  statPollIntervalMs: 4000,
} as const;

export const COMPARE_DECODER_ORDER: readonly CompareDecoderKind[] = [
  'swdoc',
  'markdown',
  'text',
  'docx',
  'doc',
  'pdf',
  'tabular',
  'unsupported',
];
