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

export interface DirectoryBreadcrumbItem {
  label: string;
  path: string;
}

/**
 * Pure cross-platform path breadcrumb tokenizer supporting Windows drive, UNC, POSIX, and URI scheme paths.
 */
export function parseDirectoryBreadcrumbs(dirPath: string): DirectoryBreadcrumbItem[] {
  const clean = stripOuterPathQuotes(dirPath);
  if (!clean) return [];

  // 1. URI scheme (e.g. browser://root/sub/leaf; require >=2 chars so Windows drive C:// falls through)
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]+:\/\/)(.*)$/.exec(clean);
  if (schemeMatch) {
    const scheme = schemeMatch[1];
    const rest = schemeMatch[2].replace(/\\+/g, '/').replace(/^\/+|\/+$/g, '');
    if (!rest) return [];
    const segs = rest.split('/').filter(Boolean);
    const crumbs: DirectoryBreadcrumbItem[] = [];
    let acc = scheme + segs[0];
    crumbs.push({ label: segs[0], path: acc });
    for (let i = 1; i < segs.length; i += 1) {
      acc = `${acc}/${segs[i]}`;
      crumbs.push({ label: segs[i], path: acc });
    }
    return crumbs;
  }

  // 2. Windows UNC share (e.g. \\server\share\dir\sub)
  const uncMatch = /^(?:\\\\|\/\/)([^\\/]+)[\\/]([^\\/]+)(?:[\\/](.*))?$/.exec(clean);
  if (uncMatch) {
    const shareRoot = `\\\\${uncMatch[1]}\\${uncMatch[2]}`;
    const crumbs: DirectoryBreadcrumbItem[] = [{ label: shareRoot, path: shareRoot }];
    const tail = (uncMatch[3] || '').replace(/^[\\/]+|[\\/]+$/g, '');
    if (tail) {
      let acc = shareRoot;
      for (const seg of tail.split(/[\\/]+/).filter(Boolean)) {
        acc = `${acc}\\${seg}`;
        crumbs.push({ label: seg, path: acc });
      }
    }
    return crumbs;
  }

  // 3. Windows drive root (e.g. F:\App Location\PU-202B or F:/)
  const driveMatch = /^([a-zA-Z]:)(?:[\\/](.*))?$/.exec(clean);
  if (driveMatch) {
    const drive = driveMatch[1];
    const rootPath = `${drive}\\`;
    const crumbs: DirectoryBreadcrumbItem[] = [{ label: drive, path: rootPath }];
    const tail = (driveMatch[2] || '').replace(/^[\\/]+|[\\/]+$/g, '');
    if (tail) {
      let acc = drive;
      for (const seg of tail.split(/[\\/]+/).filter(Boolean)) {
        acc = `${acc}\\${seg}`;
        crumbs.push({ label: seg, path: acc });
      }
    }
    return crumbs;
  }

  // 4. POSIX absolute path (e.g. /Users/demo/docs or /)
  if (clean.startsWith('/')) {
    const crumbs: DirectoryBreadcrumbItem[] = [{ label: '/', path: '/' }];
    const tail = clean.replace(/^\/+|\/+$/g, '');
    if (tail) {
      let acc = '';
      for (const seg of tail.split(/\/+/).filter(Boolean)) {
        acc = `${acc}/${seg}`;
        crumbs.push({ label: seg, path: acc });
      }
    }
    return crumbs;
  }

  // 5. Relative path fallback
  const sep = clean.includes('\\') && !clean.includes('/') ? '\\' : '/';
  const segs = clean.replace(/^[\\/]+|[\\/]+$/g, '').split(/[\\/]+/).filter(Boolean);
  const crumbs: DirectoryBreadcrumbItem[] = [];
  let acc = '';
  for (const seg of segs) {
    acc = acc ? `${acc}${sep}${seg}` : seg;
    crumbs.push({ label: seg, path: acc });
  }
  return crumbs;
}

export function resolveParentDirectoryPath(dirPath: string): string | null {
  const crumbs = parseDirectoryBreadcrumbs(dirPath);
  if (crumbs.length <= 1) return null;
  return crumbs[crumbs.length - 2].path;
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
  parentDir?: string | null;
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
    parentDir:
      params.parentDir !== undefined
        ? params.parentDir
        : resolveParentDirectoryPath(params.dirPath),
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

/**
 * Normalizes a Windows/POSIX directory path into a comparison key
 * (collapsing slashes, stripping trailing slashes except root, and lowercasing).
 */
export function normalizeDirPathKey(rawPath: string): string {
  const cleaned = stripOuterPathQuotes(rawPath).replace(/\\/g, '/');
  if (!cleaned) return '';
  if (cleaned === '/') return '/';
  if (/^[A-Za-z]:\/?$/.test(cleaned)) {
    return `${cleaned[0].toLowerCase()}:/`;
  }
  return cleaned.replace(/\/+$/, '').toLowerCase();
}

export function sortSubDirectories(entries: readonly DirectoryEntryItem[]): DirectoryEntryItem[] {
  return entries
    .filter((e) => e.isDir && Boolean(e.name?.trim()) && Boolean(e.path?.trim()))
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

export interface SiblingFolderResolution {
  siblings: DirectoryEntryItem[];
  currentIndex: number;
  prevDir: DirectoryEntryItem | null;
  nextDir: DirectoryEntryItem | null;
}

/**
 * Resolves sorted sibling folders from the parent directory listing and identifies prev/next siblings.
 */
export function resolveSiblingFolders(params: {
  parentEntries: readonly DirectoryEntryItem[];
  currentDirPath: string;
}): SiblingFolderResolution {
  const { parentEntries, currentDirPath } = params;
  const siblings = sortSubDirectories(parentEntries);
  const targetKey = normalizeDirPathKey(currentDirPath);
  if (!targetKey || siblings.length === 0) {
    return { siblings, currentIndex: -1, prevDir: null, nextDir: null };
  }
  const currentIndex = siblings.findIndex((d) => normalizeDirPathKey(d.path) === targetKey);
  if (currentIndex < 0 || siblings.length <= 1) {
    return { siblings, currentIndex, prevDir: null, nextDir: null };
  }
  const prevIdx = (currentIndex - 1 + siblings.length) % siblings.length;
  const nextIdx = (currentIndex + 1) % siblings.length;
  return {
    siblings,
    currentIndex,
    prevDir: siblings[prevIdx] ?? null,
    nextDir: siblings[nextIdx] ?? null,
  };
}

/**
 * Resolves the child folder target when drilling down (`↓`):
 * prefers `rememberedChildPath` if it is a direct child of `currentDir`, otherwise picks the first sorted child.
 */
export function resolveChildDrillTarget(params: {
  entries: readonly DirectoryEntryItem[];
  rememberedChildPath?: string | null;
}): DirectoryEntryItem | null {
  const children = sortSubDirectories(params.entries);
  if (children.length === 0) return null;
  const rememberedKey = params.rememberedChildPath
    ? normalizeDirPathKey(params.rememberedChildPath)
    : '';
  if (rememberedKey) {
    const matched = children.find((c) => normalizeDirPathKey(c.path) === rememberedKey);
    if (matched) return matched;
  }
  return children[0] ?? null;
}
