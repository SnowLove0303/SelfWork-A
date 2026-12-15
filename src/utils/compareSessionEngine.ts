/**
 * L2 Pure Engine: Multi-Pane Layout State Machine, Pin Lock Routing, External Stat Reconciliation,
 * and Portable Session Snapshot Normalization.
 */

import type {
  CompareFileRef,
  CompareFilterGroupId,
  CompareLayoutMode,
  ComparePaneState,
  CompareWorkspaceSnapshot,
  ExplorerPaneSlotState,
  PersistedCompareStorage,
  PinnedDirectoryItem,
} from '../types/compare.ts';
import { COMPARE_LAYOUT_MODES, COMPARE_SPLIT_POLICY, COMPARE_ZOOM_POLICY } from '../components/compare/formatRegistry.ts';
import { clampZoomPercent, normalizeZoomMode } from './compareZoomEngine.ts';
import { extractDirLabel } from './folderQueueEngine.ts';
import { normalizeSplitWeights } from './splitLayoutEngine.ts';

export const COMPARE_MAX_PANES = 4;

export function createComparePaneState(index: number): ComparePaneState {
  return {
    id: `pane-${index + 1}`,
    title: `栏 ${index + 1}`,
    isPinned: false,
    activeFile: null,
    boundFolder: null,
    zoomPercent: 100,
    zoomMode: 'fit_width',
    activeSheetIndex: 0,
    activePageNumber: 1,
    externallyModified: false,
    loadStatus: 'idle',
    loadError: null,
  };
}

export function createInitialComparePanes(count = COMPARE_MAX_PANES): ComparePaneState[] {
  const safeCount = Math.max(2, Math.min(COMPARE_MAX_PANES, Math.trunc(count)));
  return Array.from({ length: safeCount }, (_, i) => createComparePaneState(i));
}

export function getVisiblePaneCount(
  layoutMode: CompareLayoutMode,
  modes: readonly { id: CompareLayoutMode; paneCount: number }[] = COMPARE_LAYOUT_MODES
): number {
  const normalized = normalizeCompareLayoutMode(layoutMode);
  const found = modes.find((m) => m.id === normalized);
  return found ? found.paneCount : 2;
}

export type TargetPaneResolution =
  | { status: 'ok'; paneIndex: number }
  | { status: 'all_pinned'; paneIndex: -1 };

/**
 * Resolves a destination pane index for automated/Explorer "Open" actions without clobbering pinned panes.
 */
export function resolveAutoRoutePaneIndex(
  panes: readonly ComparePaneState[],
  visibleCount: number,
  activePaneId?: string | null
): TargetPaneResolution {
  const limit = Math.max(1, Math.min(panes.length, visibleCount));
  const slice = panes.slice(0, limit);

  if (activePaneId) {
    const activeIdx = slice.findIndex((p) => p.id === activePaneId);
    if (activeIdx >= 0 && !slice[activeIdx].isPinned) {
      return { status: 'ok', paneIndex: activeIdx };
    }
  }

  const emptyUnlockedIdx = slice.findIndex((p) => !p.isPinned && !p.activeFile);
  if (emptyUnlockedIdx >= 0) {
    return { status: 'ok', paneIndex: emptyUnlockedIdx };
  }

  const firstUnlockedIdx = slice.findIndex((p) => !p.isPinned);
  if (firstUnlockedIdx >= 0) {
    return { status: 'ok', paneIndex: firstUnlockedIdx };
  }

  return { status: 'all_pinned', paneIndex: -1 };
}

export interface FileStatFingerprint {
  path: string;
  exists: boolean;
  sizeBytes: number;
  modifiedMs: number;
}

export function reconcileExternalFileStats(
  panes: readonly ComparePaneState[],
  stats: readonly FileStatFingerprint[]
): ComparePaneState[] {
  if (stats.length === 0) return [...panes];
  const statByPath = new Map(stats.map((s) => [s.path, s]));
  return panes.map((pane) => {
    const file = pane.activeFile;
    if (!file || file.sourceKind !== 'local_file') return pane;
    const latest = statByPath.get(file.path);
    if (!latest) return pane;
    if (!latest.exists) {
      return pane.externallyModified ? pane : { ...pane, externallyModified: true };
    }
    const changed =
      latest.modifiedMs !== file.modifiedMs || latest.sizeBytes !== file.sizeBytes;
    if (changed === pane.externallyModified) return pane;
    return { ...pane, externallyModified: changed };
  });
}

export function upsertPinnedDirectory(
  list: readonly PinnedDirectoryItem[],
  dirPath: string,
  nowMs = Date.now()
): PinnedDirectoryItem[] {
  const normalized = String(dirPath || '').trim();
  if (!normalized) return [...list];
  if (list.some((item) => item.path.toLowerCase() === normalized.toLowerCase())) {
    return [...list];
  }
  return [
    { path: normalized, label: extractDirLabel(normalized), pinnedAtMs: nowMs },
    ...list,
  ];
}

export function removePinnedDirectory(
  list: readonly PinnedDirectoryItem[],
  dirPath: string
): PinnedDirectoryItem[] {
  const lower = String(dirPath || '').trim().toLowerCase();
  return list.filter((item) => item.path.toLowerCase() !== lower);
}

export function pushRecentDirectory(
  list: readonly string[],
  dirPath: string,
  maxCount = 10
): string[] {
  const normalized = String(dirPath || '').trim();
  if (!normalized) return [...list];
  const filtered = list.filter((p) => p.toLowerCase() !== normalized.toLowerCase());
  return [normalized, ...filtered].slice(0, Math.max(1, maxCount));
}

export function serializeCompareSnapshot(params: {
  id: string;
  name: string;
  layoutMode: CompareLayoutMode;
  syncScroll: boolean;
  diffMode: 'off' | 'text' | 'tabular';
  diffLeftPaneId: string;
  diffRightPaneId: string;
  autoReDiffOnStep: boolean;
  panes: readonly ComparePaneState[];
  savedAtMs?: number;
}): CompareWorkspaceSnapshot {
  return {
    id: params.id,
    name: params.name,
    savedAtMs: params.savedAtMs ?? Date.now(),
    layoutMode: params.layoutMode,
    syncScroll: params.syncScroll,
    diffMode: params.diffMode,
    diffLeftPaneId: params.diffLeftPaneId,
    diffRightPaneId: params.diffRightPaneId,
    autoReDiffOnStep: params.autoReDiffOnStep,
    panes: params.panes.slice(0, COMPARE_MAX_PANES).map((p) => ({
      id: p.id,
      isPinned: Boolean(p.isPinned),
      activeFile: p.activeFile ? { ...p.activeFile } : null,
      boundFolderDir: p.boundFolder ? p.boundFolder.dirPath : null,
      boundFilterGroup: p.boundFolder ? p.boundFolder.filterGroup : 'supported',
      boundSortOrder: p.boundFolder ? p.boundFolder.sortOrder : 'name_asc',
      boundIndex: p.boundFolder ? p.boundFolder.currentIndex : -1,
      zoomPercent: p.zoomPercent,
      zoomMode: normalizeZoomMode(p.zoomMode),
      activeSheetIndex: p.activeSheetIndex,
    })),
  };
}

export function createEmptyExplorerSlot(
  paneId: string,
  initialDir = '',
  filterGroup: CompareFilterGroupId = 'supported'
): ExplorerPaneSlotState {
  return {
    paneId,
    currentDir: initialDir,
    parentDir: null,
    entries: [],
    loading: false,
    error: null,
    filterGroup,
  };
}

/**
 * Builds independent per-pane Explorer state slots so navigating one pane never overwrites another's path.
 */
export function createInitialExplorerSlots(
  panes: readonly ComparePaneState[],
  persistedDirs?: Readonly<Record<string, string>> | null,
  fallbackDir = '',
  fallbackFilter: CompareFilterGroupId = 'supported'
): Record<string, ExplorerPaneSlotState> {
  const slots: Record<string, ExplorerPaneSlotState> = {};
  for (const pane of panes) {
    const remembered =
      (persistedDirs?.[pane.id] || '').trim() ||
      (pane.boundFolder?.dirPath || '').trim() ||
      fallbackDir.trim();
    slots[pane.id] = createEmptyExplorerSlot(
      pane.id,
      remembered,
      pane.boundFolder?.filterGroup ?? fallbackFilter
    );
  }
  return slots;
}

export function patchExplorerSlot(
  slots: Readonly<Record<string, ExplorerPaneSlotState>>,
  paneId: string,
  patch: Partial<ExplorerPaneSlotState>
): Record<string, ExplorerPaneSlotState> {
  const prev = slots[paneId] ?? createEmptyExplorerSlot(paneId);
  return {
    ...slots,
    [paneId]: {
      ...prev,
      ...patch,
      paneId,
    },
  };
}

export function collectSyncTargetPaneIndices(
  panes: readonly ComparePaneState[],
  visibleCount: number
): number[] {
  const limit = Math.max(0, Math.min(panes.length, visibleCount));
  const indices: number[] = [];
  for (let i = 0; i < limit; i++) {
    if (!panes[i].isPinned) {
      indices.push(i);
    }
  }
  return indices;
}

export function serializePaneExplorerDirs(
  slots: Readonly<Record<string, ExplorerPaneSlotState>>
): Record<string, string> {
  const dirs: Record<string, string> = {};
  for (const [paneId, slot] of Object.entries(slots)) {
    const trimmed = slot.currentDir.trim();
    if (trimmed) {
      dirs[paneId] = trimmed;
    }
  }
  return dirs;
}

export function createDefaultPersistedCompareStorage(): PersistedCompareStorage {
  const defaultPanes = createInitialComparePanes(COMPARE_MAX_PANES);
  return {
    version: 1,
    explorerCollapsed: false,
    explorerDualMode: false,
    lastDirectory: '',
    paneExplorerDirs: {},
    layoutRatios: {
      cols2: [0.5, 0.5],
      cols3: [1 / 3, 1 / 3, 1 / 3],
      gridCols: [0.5, 0.5],
      gridRows: [0.5, 0.5],
    },
    pinnedDirectories: [],
    recentDirectories: [],
    explorerFilterGroup: 'supported',
    activeSession: serializeCompareSnapshot({
      id: 'active',
      name: '默认工作现场',
      layoutMode: '2-cols',
      syncScroll: false,
      diffMode: 'off',
      diffLeftPaneId: 'pane-1',
      diffRightPaneId: 'pane-2',
      autoReDiffOnStep: true,
      panes: defaultPanes,
      savedAtMs: 0,
    }),
    savedSessions: [],
  };
}

const VALID_LAYOUT_MODES = new Set<CompareLayoutMode>(['2-cols', '3-cols', '2x2-grid']);
const VALID_DIFF_MODES = new Set(['off', 'text', 'tabular']);

/**
 * L3 ACL: Migrates legacy `'4-cols'` to `'2x2-grid'` so 4-pane setups always open in 2×2 top-bottom/left-right grid.
 */
export function normalizeCompareLayoutMode(
  raw: unknown,
  fallback: CompareLayoutMode = '2-cols'
): CompareLayoutMode {
  if (raw === '4-cols') return '2x2-grid';
  return VALID_LAYOUT_MODES.has(raw as CompareLayoutMode) ? (raw as CompareLayoutMode) : fallback;
}

function normalizeSnapshot(raw: unknown, fallback: CompareWorkspaceSnapshot): CompareWorkspaceSnapshot {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const layoutMode = normalizeCompareLayoutMode(obj.layoutMode, fallback.layoutMode);
  const diffMode = VALID_DIFF_MODES.has(String(obj.diffMode))
    ? (obj.diffMode as 'off' | 'text' | 'tabular')
    : fallback.diffMode;

  const rawPanes = Array.isArray(obj.panes) ? obj.panes : [];
  const panes = fallback.panes.map((defPane, idx) => {
    const src = rawPanes[idx] as Record<string, unknown> | undefined;
    if (!src || typeof src !== 'object') return defPane;
    const rawFile = src.activeFile as CompareFileRef | null | undefined;
    const validFile =
      rawFile &&
      typeof rawFile === 'object' &&
      typeof rawFile.path === 'string' &&
      typeof rawFile.name === 'string'
        ? rawFile
        : null;
    const zoom =
      typeof src.zoomPercent === 'number' && Number.isFinite(src.zoomPercent)
        ? clampZoomPercent(src.zoomPercent, COMPARE_ZOOM_POLICY)
        : 100;
    const zoomMode = normalizeZoomMode(src.zoomMode, 'fit_width');
    const sheetIdx =
      typeof src.activeSheetIndex === 'number' && Number.isFinite(src.activeSheetIndex)
        ? Math.max(0, Math.trunc(src.activeSheetIndex))
        : 0;
    const boundIdx =
      typeof src.boundIndex === 'number' && Number.isFinite(src.boundIndex)
        ? Math.trunc(src.boundIndex)
        : -1;
    return {
      id: defPane.id,
      isPinned: Boolean(src.isPinned),
      activeFile: validFile,
      boundFolderDir: typeof src.boundFolderDir === 'string' ? src.boundFolderDir : null,
      boundFilterGroup:
        typeof src.boundFilterGroup === 'string' ? (src.boundFilterGroup as CompareWorkspaceSnapshot['panes'][number]['boundFilterGroup']) : 'supported',
      boundSortOrder:
        typeof src.boundSortOrder === 'string' ? (src.boundSortOrder as CompareWorkspaceSnapshot['panes'][number]['boundSortOrder']) : 'name_asc',
      boundIndex: boundIdx,
      zoomPercent: zoom,
      zoomMode,
      activeSheetIndex: sheetIdx,
    };
  });

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : fallback.id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : fallback.name,
    savedAtMs: typeof obj.savedAtMs === 'number' ? obj.savedAtMs : Date.now(),
    layoutMode,
    syncScroll: Boolean(obj.syncScroll),
    diffMode,
    diffLeftPaneId:
      typeof obj.diffLeftPaneId === 'string' && obj.diffLeftPaneId ? obj.diffLeftPaneId : 'pane-1',
    diffRightPaneId:
      typeof obj.diffRightPaneId === 'string' && obj.diffRightPaneId ? obj.diffRightPaneId : 'pane-2',
    autoReDiffOnStep: obj.autoReDiffOnStep === undefined ? true : Boolean(obj.autoReDiffOnStep),
    panes,
  };
}

export function normalizePersistedCompareStorage(raw: unknown): PersistedCompareStorage {
  const def = createDefaultPersistedCompareStorage();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Record<string, unknown>;
  const pinnedRaw = Array.isArray(obj.pinnedDirectories) ? obj.pinnedDirectories : [];
  const pinnedDirectories: PinnedDirectoryItem[] = pinnedRaw
    .filter((item): item is PinnedDirectoryItem => {
      if (!item || typeof item !== 'object') return false;
      const rec = item as Record<string, unknown>;
      return typeof rec.path === 'string' && rec.path.trim().length > 0;
    })
    .map((item) => ({
      path: item.path.trim(),
      label: typeof item.label === 'string' && item.label.trim() ? item.label : extractDirLabel(item.path),
      pinnedAtMs: typeof item.pinnedAtMs === 'number' ? item.pinnedAtMs : 0,
    }));

  const recentRaw = Array.isArray(obj.recentDirectories) ? obj.recentDirectories : [];
  const recentDirectories = recentRaw
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    .slice(0, 12);

  const savedRaw = Array.isArray(obj.savedSessions) ? obj.savedSessions : [];
  const savedSessions = savedRaw
    .slice(0, 20)
    .map((snap, idx) =>
      normalizeSnapshot(snap, {
        ...def.activeSession,
        id: `session-${idx + 1}`,
        name: `工作集 ${idx + 1}`,
      })
    );

  const rawDirs =
    obj.paneExplorerDirs &&
    typeof obj.paneExplorerDirs === 'object' &&
    !Array.isArray(obj.paneExplorerDirs)
      ? (obj.paneExplorerDirs as Record<string, unknown>)
      : {};
  const paneExplorerDirs: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawDirs)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      paneExplorerDirs[key] = val.trim();
    }
  }

  const rawRatios =
    obj.layoutRatios && typeof obj.layoutRatios === 'object' && !Array.isArray(obj.layoutRatios)
      ? (obj.layoutRatios as Record<string, unknown>)
      : {};

  return {
    version: 1,
    explorerCollapsed: Boolean(obj.explorerCollapsed),
    explorerDualMode: Boolean(obj.explorerDualMode),
    lastDirectory: typeof obj.lastDirectory === 'string' ? obj.lastDirectory : '',
    paneExplorerDirs,
    layoutRatios: {
      cols2: normalizeSplitWeights(rawRatios.cols2 as number[] | undefined, 2, COMPARE_SPLIT_POLICY.minColFraction),
      cols3: normalizeSplitWeights(rawRatios.cols3 as number[] | undefined, 3, COMPARE_SPLIT_POLICY.minColFraction),
      gridCols: normalizeSplitWeights(rawRatios.gridCols as number[] | undefined, 2, COMPARE_SPLIT_POLICY.minColFraction),
      gridRows: normalizeSplitWeights(rawRatios.gridRows as number[] | undefined, 2, COMPARE_SPLIT_POLICY.minRowFraction),
    },
    pinnedDirectories,
    recentDirectories,
    explorerFilterGroup:
      typeof obj.explorerFilterGroup === 'string'
        ? (obj.explorerFilterGroup as PersistedCompareStorage['explorerFilterGroup'])
        : 'supported',
    activeSession: normalizeSnapshot(obj.activeSession, def.activeSession),
    savedSessions,
  };
}
