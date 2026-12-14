/**
 * L2 Pure Engine: Folder Directory Filtering, Natural Sorting, and Pane Queue Carousel.
 * Zero React/DOM/Tauri dependencies; parameterized via injected L1 format & filter schemas.
 */

import type {
  BoundFolderQueue,
  CompareFileRef,
  CompareFilterGroupId,
  CompareFormatSpec,
  DirectoryEntryItem,
  QueueSortOrder,
} from '../types/compare.ts';
import {
  COMPARE_FILTER_GROUPS,
  COMPARE_FORMAT_SPECS,
  COMPARE_IGNORED_FILE_PREFIXES,
  normalizeFileExtension,
  resolveFormatSpec,
  type CompareFilterGroupPolicy,
} from '../components/compare/formatRegistry.ts';

export function stripOuterPathQuotes(rawPath: string): string {
  const trimmed = String(rawPath || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function extractDirLabel(dirPath: string): string {
  const trimmed = stripOuterPathQuotes(dirPath).replace(/[\\/]+$/, '');
  if (!trimmed) return '目录';
  const lastSep = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (lastSep < 0) return trimmed;
  const segment = trimmed.slice(lastSep + 1);
  return segment || trimmed;
}

export function isIgnoredTempFileName(
  fileName: string,
  ignoredPrefixes: readonly string[] = COMPARE_IGNORED_FILE_PREFIXES
): boolean {
  const lower = String(fileName || '').trim().toLowerCase();
  if (!lower) return true;
  return ignoredPrefixes.some((prefix) => lower.startsWith(prefix.toLowerCase()));
}

export function matchesFilterGroup(
  extOrName: string,
  filterGroup: CompareFilterGroupId,
  filterPolicies: readonly CompareFilterGroupPolicy[] = COMPARE_FILTER_GROUPS,
  formatSpecs: readonly CompareFormatSpec[] = COMPARE_FORMAT_SPECS
): boolean {
  const policy = filterPolicies.find((p) => p.id === filterGroup) ?? filterPolicies[0];
  if (!policy || policy.families === null) return true;
  const spec = resolveFormatSpec(extOrName, formatSpecs);
  return policy.families.includes(spec.family);
}

const SORT_COMPARATORS: Record<QueueSortOrder, (a: CompareFileRef, b: CompareFileRef) => number> = {
  name_asc: (a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' }),
  name_desc: (a, b) => b.name.localeCompare(a.name, 'zh-CN', { numeric: true, sensitivity: 'base' }),
  mtime_desc: (a, b) =>
    b.modifiedMs - a.modifiedMs ||
    a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' }),
  type_asc: (a, b) =>
    a.ext.localeCompare(b.ext) ||
    a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' }),
};

export function sortCompareFileRefs(
  entries: readonly CompareFileRef[],
  sortOrder: QueueSortOrder = 'name_asc'
): CompareFileRef[] {
  const cmp = SORT_COMPARATORS[sortOrder] ?? SORT_COMPARATORS.name_asc;
  return [...entries].sort(cmp);
}

export function directoryEntryToFileRef(entry: DirectoryEntryItem): CompareFileRef {
  const ext = normalizeFileExtension(entry.ext || entry.name);
  return {
    id: `${entry.sourceKind}:${entry.path}`,
    sourceKind: entry.sourceKind,
    name: entry.name,
    ext,
    path: entry.path,
    parentDir: entry.parentDir,
    sizeBytes: entry.sizeBytes,
    modifiedMs: entry.modifiedMs,
  };
}

export interface BuildQueueParams {
  dirPath: string;
  entries: readonly DirectoryEntryItem[];
  filterGroup?: CompareFilterGroupId;
  sortOrder?: QueueSortOrder;
  includeSubdirs?: boolean;
  keyword?: string;
  selectedFilePath?: string | null;
  preferredIndex?: number;
  filterPolicies?: readonly CompareFilterGroupPolicy[];
  formatSpecs?: readonly CompareFormatSpec[];
  ignoredPrefixes?: readonly string[];
}

export function buildBoundFolderQueue(params: BuildQueueParams): BoundFolderQueue {
  const filterGroup = params.filterGroup ?? 'supported';
  const sortOrder = params.sortOrder ?? 'name_asc';
  const keywordLower = String(params.keyword || '').trim().toLowerCase();
  const filterPolicies = params.filterPolicies ?? COMPARE_FILTER_GROUPS;
  const formatSpecs = params.formatSpecs ?? COMPARE_FORMAT_SPECS;
  const ignoredPrefixes = params.ignoredPrefixes ?? COMPARE_IGNORED_FILE_PREFIXES;

  const subFolders = [...params.entries]
    .filter((entry) => entry.isDir)
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' }));

  const filteredRefs = params.entries
    .filter((entry) => !entry.isDir)
    .filter((entry) => !isIgnoredTempFileName(entry.name, ignoredPrefixes))
    .filter((entry) => matchesFilterGroup(entry.ext || entry.name, filterGroup, filterPolicies, formatSpecs))
    .filter((entry) => !keywordLower || entry.name.toLowerCase().includes(keywordLower))
    .map(directoryEntryToFileRef);

  const sorted = sortCompareFileRefs(filteredRefs, sortOrder);

  let currentIndex = sorted.length > 0 ? 0 : -1;
  if (sorted.length > 0 && params.selectedFilePath) {
    const matchedIdx = sorted.findIndex((item) => item.path === params.selectedFilePath);
    if (matchedIdx >= 0) {
      currentIndex = matchedIdx;
    }
  } else if (
    sorted.length > 0 &&
    typeof params.preferredIndex === 'number' &&
    Number.isFinite(params.preferredIndex)
  ) {
    currentIndex = Math.max(0, Math.min(sorted.length - 1, Math.trunc(params.preferredIndex)));
  }

  return {
    dirPath: params.dirPath,
    dirLabel: extractDirLabel(params.dirPath),
    filterGroup,
    sortOrder,
    includeSubdirs: Boolean(params.includeSubdirs),
    entries: sorted,
    subFolders,
    currentIndex,
    lastError: null,
  };
}

export function stepFolderQueue(
  queue: BoundFolderQueue | null,
  delta: number,
  wrapAround = true
): { queue: BoundFolderQueue | null; selectedFile: CompareFileRef | null } {
  if (!queue || queue.entries.length === 0) {
    return {
      queue: queue ? { ...queue, currentIndex: -1 } : null,
      selectedFile: null,
    };
  }
  const total = queue.entries.length;
  const safeCurrent = queue.currentIndex >= 0 && queue.currentIndex < total ? queue.currentIndex : 0;
  const step = Math.trunc(delta);
  let nextIndex = safeCurrent + step;
  if (wrapAround) {
    nextIndex = ((nextIndex % total) + total) % total;
  } else {
    nextIndex = Math.max(0, Math.min(total - 1, nextIndex));
  }
  return {
    queue: { ...queue, currentIndex: nextIndex },
    selectedFile: queue.entries[nextIndex] ?? null,
  };
}

export function selectFolderQueueIndex(
  queue: BoundFolderQueue | null,
  index: number
): { queue: BoundFolderQueue | null; selectedFile: CompareFileRef | null } {
  if (!queue || queue.entries.length === 0) {
    return {
      queue: queue ? { ...queue, currentIndex: -1 } : null,
      selectedFile: null,
    };
  }
  const clamped = Math.max(0, Math.min(queue.entries.length - 1, Math.trunc(index)));
  return {
    queue: { ...queue, currentIndex: clamped },
    selectedFile: queue.entries[clamped] ?? null,
  };
}
