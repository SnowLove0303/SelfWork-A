import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CompareDiffMode,
  CompareFileRef,
  CompareLayoutMode,
  ComparePaneState,
  CompareSplitRatioState,
  CompareWorkspaceSnapshot,
  DecodedCompareDocument,
  ExplorerPaneSlotState,
  PersistedCompareStorage,
} from '../types/compare.ts';
import {
  COMPARE_MAX_PANES,
  collectSyncTargetPaneIndices,
  createComparePaneState,
  createDefaultPersistedCompareStorage,
  createEmptyExplorerSlot,
  createInitialComparePanes,
  createInitialExplorerSlots,
  getVisiblePaneCount,
  normalizeCompareLayoutMode,
  patchExplorerSlot,
  pushRecentDirectory,
  reconcileExternalFileStats,
  removePinnedDirectory,
  resolveAutoRoutePaneIndex,
  serializeCompareSnapshot,
  serializePaneExplorerDirs,
  upsertPinnedDirectory,
} from '../utils/compareSessionEngine.ts';
import {
  computeEqualWeights,
  dragSplitBoundary,
  normalizeSplitWeights,
} from '../utils/splitLayoutEngine.ts';
import {
  COMPARE_SPLIT_POLICY,
  COMPARE_SWITCH_POLICY,
  COMPARE_ZOOM_POLICY,
} from './compare/formatRegistry.ts';
import {
  normalizeZoomMode,
  resetPaneZoomFitWidth,
  stepPaneZoom,
} from '../utils/compareZoomEngine.ts';
import { createChannelCoalescer } from '../utils/switchCoalesceEngine.ts';
import {
  buildBoundFolderQueue,
  normalizeDirPathKey,
  resolveChildDrillTarget,
  resolveSiblingFolders,
  selectFolderQueueIndex,
  stepFolderQueue,
} from '../utils/folderQueueEngine.ts';
import { computeTextDiff } from '../utils/compareDiffEngine.ts';
import { searchAcrossComparePanes } from '../utils/compareSearchEngine.ts';
import {
  isDesktopTauriRuntime,
  isNativeHandlerTripped,
  listCompareDirectory,
  pickCompareDirectory,
  pickCompareFile,
  prewarmOfficePdfsInDirectory,
  registerBrowserFiles,
  registerSyntheticVirtualDirectory,
  resetNativeHandler,
  resolveComparePathTarget,
  resolveNativeBreakerKey,
  revealOrLaunchExternalFile,
  setNativePreviewsSuspended,
  setNativePreviewTestDouble,
  statCompareLocalFiles,
  type NativePreviewTestDouble,
} from '../services/compareBridge.ts';
import {
  convertDocxDocToPrintPdf,
  decodeDocumentWithoutNative,
  ensureCompareDocumentIndexed,
  openCompareDocumentFast,
  upgradeLegacyDocToPdfAsync,
} from '../services/compareDecoders.ts';
import {
  loadPersistedCompareStorage,
  pushCompareExcerptToDoc,
  pushCompareExcerptToTask,
  savePersistedCompareStorage,
  type SendToCompareDetail,
} from '../services/compareSyncBridge.ts';
import { PanelResizeHandle } from './ui/PanelResizeHandle.tsx';
import { useElementWidth, useResizablePanel } from '../hooks/useResizablePanel.ts';
import { resolveToolbarDensity, type ToolbarDensityTier } from '../utils/toolbarDensity.ts';
import { CompareExplorerSidebar } from './compare/CompareExplorerSidebar.tsx';
import { CompareToolbar } from './compare/CompareToolbar.tsx';
import { ComparePane } from './compare/ComparePane.tsx';
import { CompareDiffView } from './compare/CompareDiffView.tsx';
import { CompareInternalDocModal } from './compare/CompareInternalDocModal.tsx';

const COMPARE_HEADER_DENSITY_POLICY: readonly ToolbarDensityTier<'comfortable' | 'compact'>[] = [
  { mode: 'comfortable', minWidth: 820 },
];

interface CompareViewProps {
  pendingSendPayload?: { seq: number; detail: SendToCompareDetail } | null;
  onConsumePendingSend?: () => void;
}

declare global {
  interface Window {
    __SELFWORK_COMPARE_TEST_HOOKS__?: {
      registerVirtualDirectory: typeof registerSyntheticVirtualDirectory;
      navigateExplorer: (dirPath: string) => Promise<void>;
      navigateExplorerForPane: (paneIdx: number, dirPath: string) => Promise<void>;
      bindDirectoryToPane: (dirPath: string, paneIdx: number) => Promise<void>;
      setNativePreviewTestDouble: (handler: NativePreviewTestDouble | null) => void;
      resetNativeBreaker: () => void;
    };
  }
}

export const CompareView: React.FC<CompareViewProps> = ({
  pendingSendPayload = null,
  onConsumePendingSend,
}) => {
  const [persisted, setPersisted] = useState<PersistedCompareStorage>(() =>
    createDefaultPersistedCompareStorage()
  );
  const [hydrated, setHydrated] = useState(false);

  const [panes, setPanes] = useState<ComparePaneState[]>(() => createInitialComparePanes(4));
  const [docsByPaneId, setDocsByPaneId] = useState<Record<string, DecodedCompareDocument>>({});
  const [convertingPdfByPaneId, setConvertingPdfByPaneId] = useState<Record<string, boolean>>({});
  const [activePaneId, setActivePaneId] = useState<string>('pane-1');
  const [maximizedPaneId, setMaximizedPaneId] = useState<string | null>(null);

  const [layoutMode, setLayoutMode] = useState<CompareLayoutMode>('2-cols');
  const [syncScroll, setSyncScroll] = useState(false);
  const [diffMode, setDiffMode] = useState<CompareDiffMode>('off');
  const [diffLeftPaneId, setDiffLeftPaneId] = useState('pane-1');
  const [diffRightPaneId, setDiffRightPaneId] = useState('pane-2');
  const [autoReDiffOnStep, setAutoReDiffOnStep] = useState(true);
  const [activeDiffCursor, setActiveDiffCursor] = useState(0);

  const [explorerCollapsed, setExplorerCollapsed] = useState(false);
  const [explorerDualMode, setExplorerDualMode] = useState(false);
  const [explorerActiveSlotIdx, setExplorerActiveSlotIdx] = useState(0);
  const [explorerSlotsByPaneId, setExplorerSlotsByPaneId] = useState<
    Record<string, ExplorerPaneSlotState>
  >(() => createInitialExplorerSlots(createInitialComparePanes(COMPARE_MAX_PANES)));
  const explorerNavSeqRef = useRef<Record<string, number>>({});

  const visiblePaneCount = getVisiblePaneCount(layoutMode);
  const clampedExplorerSlotIdx = Math.max(0, Math.min(explorerActiveSlotIdx, visiblePaneCount - 1));
  const activeExplorerPaneId = panes[clampedExplorerSlotIdx]?.id ?? 'pane-1';
  const activeExplorerSlot =
    explorerSlotsByPaneId[activeExplorerPaneId] ?? createEmptyExplorerSlot(activeExplorerPaneId);

  const [searchQuery, setSearchQuery] = useState('');
  const [toastNotice, setToastNotice] = useState<string | null>(null);
  const [internalModalPaneId, setInternalModalPaneId] = useState<string | null>(null);
  const [hasDomOverlay, setHasDomOverlay] = useState(false);
  const [nativePickerOpen, setNativePickerOpen] = useState(false);
  const [nativeEngineOffByPaneId, setNativeEngineOffByPaneId] = useState<Record<string, boolean>>({});
  const [nativeFailedByPaneId, setNativeFailedByPaneId] = useState<Record<string, string | null>>({});
  const [fittedZoomByPaneId, setFittedZoomByPaneId] = useState<Record<string, number>>({});
  const [splitRatios, setSplitRatios] = useState<Required<CompareSplitRatioState>>({
    cols2: [0.5, 0.5],
    cols3: [1 / 3, 1 / 3, 1 / 3],
    gridCols: [0.5, 0.5],
    gridRows: [0.5, 0.5],
  });
  const [activeSplitterKey, setActiveSplitterKey] = useState<string | null>(null);
  const loadSeqRef = useRef<Record<string, number>>({});
  const switchCoalescerRef = useRef<ReturnType<typeof createChannelCoalescer> | null>(null);
  if (!switchCoalescerRef.current) {
    switchCoalescerRef.current = createChannelCoalescer();
  }
  const pendingLoadResolveRef = useRef<Record<string, (() => void) | undefined>>({});
  const panesRef = useRef(panes);
  panesRef.current = panes;
  const docsByPaneIdRef = useRef(docsByPaneId);
  docsByPaneIdRef.current = docsByPaneId;
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!switchCoalescerRef.current) {
      switchCoalescerRef.current = createChannelCoalescer();
    }
    const coalescer = switchCoalescerRef.current;
    const pendingResolvers = pendingLoadResolveRef.current;
    return () => {
      dragCleanupRef.current?.();
      coalescer.dispose();
      if (switchCoalescerRef.current === coalescer) {
        switchCoalescerRef.current = null;
      }
      Object.values(pendingResolvers).forEach((fn) => fn?.());
    };
  }, []);

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const paneGridRef = useRef<HTMLDivElement>(null);
  const stageWidth = useElementWidth(stageRef);
  const isCompactToolbar =
    resolveToolbarDensity(stageWidth, COMPARE_HEADER_DENSITY_POLICY, 'compact') === 'compact';

  const scrollContainersRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const syncingScrollGuardRef = useRef<string | null>(null);
  const browserPickerInputRef = useRef<HTMLInputElement>(null);
  const pendingBrowserPickPaneRef = useRef<string | null>(null);
  const browserDirPickerInputRef = useRef<HTMLInputElement>(null);
  const pendingBrowserDirPaneRef = useRef<string | null>(null);
  const consumedSendSeqRef = useRef<number>(0);

  const explorerResize = useResizablePanel({
    id: 'compare-explorer-sidebar',
    defaultWidth: 248,
    minWidth: 196,
    maxWidth: 380,
    containerRef,
    minRemainingWidth: 520,
    direction: 'right',
    disabled: explorerCollapsed,
  });

  const showToast = useCallback((msg: string) => {
    setToastNotice(msg);
  }, []);

  useEffect(() => {
    if (!toastNotice) return;
    const t = setTimeout(() => setToastNotice(null), 3200);
    return () => clearTimeout(t);
  }, [toastNotice]);

  const cancelPendingPaneLoad = useCallback((paneId: string) => {
    loadSeqRef.current[paneId] = (loadSeqRef.current[paneId] ?? 0) + 1;
    switchCoalescerRef.current?.cancel(paneId);
    const resolvePending = pendingLoadResolveRef.current[paneId];
    if (resolvePending) {
      delete pendingLoadResolveRef.current[paneId];
      resolvePending();
    }
  }, []);

  const scheduleLegacyDocUpgrade = useCallback(
    (
      paneId: string,
      targetDoc: DecodedCompareDocument,
      expectedSeq?: number,
      signal?: AbortSignal
    ) => {
      if (
        targetDoc.fileRef.ext !== 'doc' ||
        targetDoc.decoderKind !== 'doc' ||
        targetDoc.fileRef.sourceKind !== 'local_file' ||
        !isDesktopTauriRuntime()
      ) {
        return;
      }
      void upgradeLegacyDocToPdfAsync(targetDoc)
        .then((upgraded) => {
          if (
            !upgraded ||
            signal?.aborted ||
            (typeof expectedSeq === 'number' && loadSeqRef.current[paneId] !== expectedSeq)
          ) {
            return;
          }
          setDocsByPaneId((prev) => {
            const cur = prev[paneId];
            if (
              !cur ||
              cur.decoderKind !== 'doc' ||
              cur.fileRef.id !== targetDoc.fileRef.id ||
              cur.loadedAtMs !== targetDoc.loadedAtMs
            ) {
              return prev;
            }
            return {
              ...prev,
              [paneId]: {
                ...upgraded,
                nativePreviewAvailable: cur.nativePreviewAvailable,
                nativeHandlerName: cur.nativeHandlerName,
                nativeClsid: cur.nativeClsid,
                loadedAtMs: cur.loadedAtMs,
              },
            };
          });
        })
        .catch((err) => {
          console.warn('[CompareView] background .doc PDF upgrade skipped:', err);
        });
    },
    []
  );

  const loadFileIntoPane = useCallback((paneId: string, fileRef: CompareFileRef): Promise<void> => {
    const prevResolve = pendingLoadResolveRef.current[paneId];
    if (prevResolve) {
      delete pendingLoadResolveRef.current[paneId];
      prevResolve();
    }
    const seq = (loadSeqRef.current[paneId] ?? 0) + 1;
    loadSeqRef.current[paneId] = seq;

    setNativeEngineOffByPaneId((prev) =>
      prev[paneId] ? { ...prev, [paneId]: false } : prev
    );
    setNativeFailedByPaneId((prev) =>
      prev[paneId] ? { ...prev, [paneId]: null } : prev
    );
    setFittedZoomByPaneId((prev) => {
      if (!(paneId in prev)) return prev;
      const next = { ...prev };
      delete next[paneId];
      return next;
    });

    const hasExistingDoc = Boolean(docsByPaneIdRef.current[paneId]);
    const nextLoadStatus: ComparePaneState['loadStatus'] = hasExistingDoc ? 'ready' : 'loading';
    setPanes((prev) => {
      const next = prev.map((p) =>
        p.id === paneId
          ? {
              ...p,
              activeFile: fileRef,
              activePageNumber: 1,
              activeSheetIndex: 0,
              externallyModified: false,
              loadStatus: nextLoadStatus,
              loadError: null,
            }
          : p
      );
      panesRef.current = next;
      return next;
    });

    return new Promise<void>((resolve) => {
      const finish = () => {
        if (pendingLoadResolveRef.current[paneId] === finish) {
          delete pendingLoadResolveRef.current[paneId];
        }
        resolve();
      };
      pendingLoadResolveRef.current[paneId] = finish;

      const coalescer = switchCoalescerRef.current;
      if (!coalescer) {
        finish();
        return;
      }

      coalescer.issue(
        paneId,
        async (ticket) => {
          try {
            const opened = await openCompareDocumentFast(fileRef, ticket.signal);
            if (ticket.signal.aborted || !coalescer.isCurrent(paneId, ticket.seq) || loadSeqRef.current[paneId] !== seq) {
              return;
            }
            const breakerOpen =
              Boolean(opened.nativePreviewAvailable) &&
              isNativeHandlerTripped(
                resolveNativeBreakerKey(opened.nativeClsid, opened.fileRef.ext || opened.fileRef.name)
              );
            setNativeEngineOffByPaneId((prev) =>
              Boolean(prev[paneId]) === breakerOpen ? prev : { ...prev, [paneId]: breakerOpen }
            );
            setDocsByPaneId((prev) => ({ ...prev, [paneId]: opened }));
            setPanes((prev) =>
              prev.map((p) =>
                p.id === paneId
                  ? {
                      ...p,
                      activeFile: opened.fileRef,
                      externallyModified: false,
                      loadStatus: 'ready',
                      loadError: null,
                    }
                  : p
              )
            );

            // Progressive `.doc` upgrade when native Shell handler is unavailable or bypassed
            if (!opened.nativePreviewAvailable || breakerOpen) {
              scheduleLegacyDocUpgrade(paneId, opened, seq, ticket.signal);
            }
          } catch (err) {
            if (
              ticket.signal.aborted ||
              (err instanceof DOMException && err.name === 'AbortError') ||
              !coalescer.isCurrent(paneId, ticket.seq) ||
              loadSeqRef.current[paneId] !== seq
            ) {
              return;
            }
            const msg = err instanceof Error ? err.message : String(err);
            setPanes((prev) =>
              prev.map((p) =>
                p.id === paneId
                  ? { ...p, loadStatus: 'error', loadError: msg }
                  : p
              )
            );
          } finally {
            finish();
          }
        },
        COMPARE_SWITCH_POLICY
      );
    });
  }, [scheduleLegacyDocUpgrade]);

  const runWithSuspendedNative = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setNativePickerOpen(true);
    try {
      return await fn();
    } finally {
      setNativePickerOpen(false);
    }
  }, []);

  const refreshSiblingDirsForSlot = useCallback(
    (paneId: string, dirPath: string, parentPath: string | null, seq: number) => {
      if (!parentPath) {
        setExplorerSlotsByPaneId((prev) =>
          patchExplorerSlot(prev, paneId, { siblingDirs: [], siblingIndex: -1 })
        );
        return;
      }
      void listCompareDirectory(parentPath)
        .then((parentRes) => {
          if (explorerNavSeqRef.current[paneId] !== seq) return;
          const resolvedSiblings = resolveSiblingFolders({
            parentEntries: parentRes.entries,
            currentDirPath: dirPath,
          });
          setExplorerSlotsByPaneId((prev) =>
            patchExplorerSlot(prev, paneId, {
              siblingDirs: resolvedSiblings.siblings,
              siblingIndex: resolvedSiblings.currentIndex,
            })
          );
        })
        .catch(() => {
          if (explorerNavSeqRef.current[paneId] !== seq) return;
          setExplorerSlotsByPaneId((prev) =>
            patchExplorerSlot(prev, paneId, { siblingDirs: [], siblingIndex: -1 })
          );
        });
    },
    []
  );

  const applyResolvedDirectoryToPane = useCallback(
    async (
      paneIdx: number,
      res: Awaited<ReturnType<typeof listCompareDirectory>>,
      options?: {
        preferredFilePath?: string | null;
        includeSubdirs?: boolean;
        filterGroupOverride?: ComparePaneState['boundFolder'] extends infer Q
          ? Q extends { filterGroup: infer F }
            ? F
            : never
          : never;
        syncExplorerSlotIdx?: boolean;
      }
    ) => {
      const targetPane = panes[paneIdx];
      if (!targetPane) return;
      const slotFilterGroup =
        options?.filterGroupOverride ??
        explorerSlotsByPaneId[targetPane.id]?.filterGroup ??
        'supported';
      const includeSubdirs =
        options?.includeSubdirs ?? targetPane.boundFolder?.includeSubdirs ?? false;

      prewarmOfficePdfsInDirectory(res.dirPath, res.entries);
      const nextSeq = (explorerNavSeqRef.current[targetPane.id] ?? 0) + 1;
      explorerNavSeqRef.current[targetPane.id] = nextSeq;

      setExplorerSlotsByPaneId((prev) =>
        patchExplorerSlot(prev, targetPane.id, {
          currentDir: res.dirPath,
          parentDir: res.parentPath,
          entries: res.entries,
          siblingDirs: [],
          siblingIndex: -1,
          filterGroup: slotFilterGroup,
          loading: false,
          error: null,
        })
      );
      refreshSiblingDirsForSlot(targetPane.id, res.dirPath, res.parentPath, nextSeq);
      setPersisted((prev) => ({
        ...prev,
        lastDirectory: res.dirPath,
        recentDirectories: pushRecentDirectory(prev.recentDirectories, res.dirPath),
        paneExplorerDirs: {
          ...(prev.paneExplorerDirs ?? {}),
          [targetPane.id]: res.dirPath,
        },
      }));

      let queue = buildBoundFolderQueue({
        dirPath: res.dirPath,
        parentDir: res.parentPath,
        entries: res.entries,
        filterGroup: slotFilterGroup,
        sortOrder: 'name_asc',
        includeSubdirs,
        selectedFilePath: options?.preferredFilePath,
      });

      if (
        options?.preferredFilePath &&
        slotFilterGroup !== 'all' &&
        !queue.entries.some((e) => e.path === options.preferredFilePath)
      ) {
        const widened = buildBoundFolderQueue({
          dirPath: res.dirPath,
          parentDir: res.parentPath,
          entries: res.entries,
          filterGroup: 'all',
          sortOrder: 'name_asc',
          includeSubdirs,
          selectedFilePath: options.preferredFilePath,
        });
        if (widened.entries.some((e) => e.path === options.preferredFilePath)) {
          queue = widened;
          setExplorerSlotsByPaneId((prev) =>
            patchExplorerSlot(prev, targetPane.id, { filterGroup: 'all' })
          );
        }
      }

      const chosenFile =
        queue.currentIndex >= 0 ? queue.entries[queue.currentIndex] : null;
      const nextLoadStatus: ComparePaneState['loadStatus'] = chosenFile
        ? (docsByPaneIdRef.current[targetPane.id] ? 'ready' : 'loading')
        : 'idle';
      panesRef.current = panesRef.current.map((p, idx) =>
        idx === paneIdx
          ? {
              ...p,
              boundFolder: queue,
              activeFile: chosenFile ?? null,
              externallyModified: false,
              loadStatus: nextLoadStatus,
              loadError: null,
            }
          : p
      );
      setPanes((prev) => {
        const next = prev.map((p, idx) =>
          idx === paneIdx
            ? {
                ...p,
                boundFolder: queue,
                activeFile: chosenFile ?? null,
                externallyModified: false,
                loadStatus: nextLoadStatus,
                loadError: null,
              }
            : p
        );
        panesRef.current = next;
        return next;
      });
      setActivePaneId(targetPane.id);
      if (options?.syncExplorerSlotIdx) {
        setExplorerActiveSlotIdx(paneIdx);
      }

      if (chosenFile) {
        await loadFileIntoPane(targetPane.id, chosenFile);
      } else {
        cancelPendingPaneLoad(targetPane.id);
        setDocsByPaneId((prev) => {
          if (!prev[targetPane.id]) return prev;
          const next = { ...prev };
          delete next[targetPane.id];
          return next;
        });
      }
    },
    [cancelPendingPaneLoad, explorerSlotsByPaneId, loadFileIntoPane, panes]
  );

  const rememberedChildDirByPaneRef = useRef<Record<string, string>>({});

  const navigateExplorerDirForPane = useCallback(
    async (
      paneIdx: number,
      dirPath: string,
      options?: { autoBind?: boolean; rememberChildDir?: string }
    ) => {
      const targetPane = panes[paneIdx];
      if (!targetPane) return;
      if (options?.rememberChildDir) {
        rememberedChildDirByPaneRef.current[targetPane.id] = options.rememberChildDir;
      }
      const seq = (explorerNavSeqRef.current[targetPane.id] ?? 0) + 1;
      explorerNavSeqRef.current[targetPane.id] = seq;
      setExplorerSlotsByPaneId((prev) =>
        patchExplorerSlot(prev, targetPane.id, { loading: true, error: null })
      );
      try {
        const resolved = await resolveComparePathTarget(dirPath, false);
        if (explorerNavSeqRef.current[targetPane.id] !== seq) return;
        const res = resolved.listing;
        setExplorerSlotsByPaneId((prev) =>
          patchExplorerSlot(prev, targetPane.id, {
            currentDir: res.dirPath,
            parentDir: res.parentPath,
            entries: res.entries,
            siblingDirs: [],
            siblingIndex: -1,
            loading: false,
            error: null,
          })
        );
        prewarmOfficePdfsInDirectory(res.dirPath, res.entries);
        refreshSiblingDirsForSlot(targetPane.id, res.dirPath, res.parentPath, seq);
        setPersisted((prev) => ({
          ...prev,
          lastDirectory: res.dirPath,
          recentDirectories: pushRecentDirectory(prev.recentDirectories, res.dirPath),
          paneExplorerDirs: {
            ...(prev.paneExplorerDirs ?? {}),
            [targetPane.id]: res.dirPath,
          },
        }));

        if (options?.autoBind) {
          if (targetPane.isPinned) {
            showToast(`栏 ${paneIdx + 1} 已锁定基准文档，左侧仅切换预览目录`);
            return;
          }
          const slotFilterGroup = explorerSlotsByPaneId[targetPane.id]?.filterGroup ?? 'supported';
          const probeQueue = buildBoundFolderQueue({
            dirPath: res.dirPath,
            entries: res.entries,
            filterGroup: slotFilterGroup,
            sortOrder: 'name_asc',
            selectedFilePath: resolved.selectedFilePath,
          });
          if (probeQueue.entries.length > 0 || resolved.kind === 'file' || !targetPane.activeFile) {
            await applyResolvedDirectoryToPane(paneIdx, res, {
              preferredFilePath: resolved.selectedFilePath,
              includeSubdirs: false,
              syncExplorerSlotIdx: false,
            });
          }
        }
      } catch (err) {
        if (explorerNavSeqRef.current[targetPane.id] !== seq) return;
        setExplorerSlotsByPaneId((prev) =>
          patchExplorerSlot(prev, targetPane.id, {
            loading: false,
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    },
    [applyResolvedDirectoryToPane, explorerSlotsByPaneId, panes, showToast]
  );

  const stepSiblingDirForPane = useCallback(
    async (paneIdx: number, delta: number) => {
      const targetPane = panes[paneIdx];
      if (!targetPane) return;
      const slot = explorerSlotsByPaneId[targetPane.id];
      const siblings = slot?.siblingDirs ?? [];
      if (siblings.length <= 1 || slot?.siblingIndex === undefined || slot.siblingIndex < 0) {
        return;
      }
      const nextIdx = (slot.siblingIndex + Math.trunc(delta) + siblings.length) % siblings.length;
      const nextDir = siblings[nextIdx];
      if (!nextDir || normalizeDirPathKey(nextDir.path) === normalizeDirPathKey(slot.currentDir)) {
        return;
      }
      await navigateExplorerDirForPane(paneIdx, nextDir.path, { autoBind: true });
    },
    [explorerSlotsByPaneId, navigateExplorerDirForPane, panes]
  );

  const drillDownChildDirForPane = useCallback(
    async (paneIdx: number) => {
      const targetPane = panes[paneIdx];
      if (!targetPane) return;
      const slot = explorerSlotsByPaneId[targetPane.id];
      if (!slot) return;
      const child = resolveChildDrillTarget({
        entries: slot.entries,
        rememberedChildPath: rememberedChildDirByPaneRef.current[targetPane.id],
      });
      if (!child) return;
      await navigateExplorerDirForPane(paneIdx, child.path, { autoBind: true });
    },
    [explorerSlotsByPaneId, navigateExplorerDirForPane, panes]
  );

  const navigateExplorerDir = useCallback(
    async (dirPath: string) => {
      await navigateExplorerDirForPane(clampedExplorerSlotIdx, dirPath);
    },
    [clampedExplorerSlotIdx, navigateExplorerDirForPane]
  );

  const bindDirectoryToPane = useCallback(
    async (
      dirPath: string,
      paneIdx: number,
      preferredFilePath?: string | null,
      includeSubdirsOverride?: boolean,
      filterGroupOverride?: ComparePaneState['boundFolder'] extends infer Q
        ? Q extends { filterGroup: infer F }
          ? F
          : never
        : never
    ) => {
      const targetPane = panes[paneIdx];
      if (!targetPane) return;
      try {
        const includeSubdirs =
          includeSubdirsOverride ?? targetPane.boundFolder?.includeSubdirs ?? false;
        const resolved = await resolveComparePathTarget(dirPath, includeSubdirs);
        await applyResolvedDirectoryToPane(paneIdx, resolved.listing, {
          preferredFilePath: preferredFilePath ?? resolved.selectedFilePath,
          includeSubdirs,
          filterGroupOverride,
          syncExplorerSlotIdx: false,
        });
      } catch (err) {
        cancelPendingPaneLoad(targetPane.id);
        const msg = err instanceof Error ? err.message : String(err);
        setPanes((prev) =>
          prev.map((p, idx) =>
            idx === paneIdx
              ? { ...p, loadStatus: 'error', loadError: msg }
              : p
          )
        );
        setDocsByPaneId((prev) => {
          if (!prev[targetPane.id]) return prev;
          const next = { ...prev };
          delete next[targetPane.id];
          return next;
        });
        showToast(msg);
      }
    },
    [applyResolvedDirectoryToPane, cancelPendingPaneLoad, panes, showToast]
  );

  const syncExplorerDirToAllPanes = useCallback(
    async (dirPath: string) => {
      const targetIndices = collectSyncTargetPaneIndices(panes, visiblePaneCount);
      if (targetIndices.length === 0) {
        showToast('当前可见栏位均已锁定，请先解锁再同步目录');
        return;
      }
      await Promise.all(
        targetIndices.map((idx) =>
          bindDirectoryToPane(dirPath, idx)
        )
      );
      const skippedCount = visiblePaneCount - targetIndices.length;
      showToast(
        skippedCount > 0
          ? `已同步目录至 ${targetIndices.length} 个解锁栏（保留 ${skippedCount} 个锁定栏）`
          : `已将目录同步至全部 ${targetIndices.length} 栏`
      );
    },
    [bindDirectoryToPane, panes, showToast, visiblePaneCount]
  );

  // 初始水合持久化状态（P2）
  useEffect(() => {
    let active = true;
    loadPersistedCompareStorage()
      .then(async (loaded) => {
        if (!active) return;
        setPersisted(loaded);
        setExplorerCollapsed(loaded.explorerCollapsed);
        setExplorerDualMode(Boolean(loaded.explorerDualMode));
        setLayoutMode(normalizeCompareLayoutMode(loaded.activeSession.layoutMode));
        if (loaded.layoutRatios) {
          setSplitRatios({
            cols2: normalizeSplitWeights(loaded.layoutRatios.cols2, 2, COMPARE_SPLIT_POLICY.minColFraction),
            cols3: normalizeSplitWeights(loaded.layoutRatios.cols3, 3, COMPARE_SPLIT_POLICY.minColFraction),
            gridCols: normalizeSplitWeights(loaded.layoutRatios.gridCols, 2, COMPARE_SPLIT_POLICY.minColFraction),
            gridRows: normalizeSplitWeights(loaded.layoutRatios.gridRows, 2, COMPARE_SPLIT_POLICY.minRowFraction),
          });
        }
        setSyncScroll(loaded.activeSession.syncScroll);
        setDiffMode(loaded.activeSession.diffMode);
        setDiffLeftPaneId(loaded.activeSession.diffLeftPaneId);
        setDiffRightPaneId(loaded.activeSession.diffRightPaneId);
        setAutoReDiffOnStep(loaded.activeSession.autoReDiffOnStep);

        const nextPanes = loaded.activeSession.panes.map((saved, i) => ({
          ...createComparePaneState(i),
          id: saved.id,
          isPinned: saved.isPinned,
          activeFile: saved.activeFile,
          zoomPercent: saved.zoomPercent,
          zoomMode: normalizeZoomMode(saved.zoomMode),
          activeSheetIndex: saved.activeSheetIndex,
        }));
        setPanes(nextPanes);
        setExplorerSlotsByPaneId(
          createInitialExplorerSlots(
            nextPanes,
            {
              ...(loaded.paneExplorerDirs ?? {}),
              ...(loaded.lastDirectory && !loaded.paneExplorerDirs?.['pane-1']
                ? { 'pane-1': loaded.lastDirectory }
                : {}),
            },
            '',
            loaded.explorerFilterGroup
          )
        );
        setHydrated(true);

        nextPanes.forEach((p, i) => {
          const sp = loaded.activeSession.panes[i];
          const slotDir =
            loaded.paneExplorerDirs?.[p.id] ||
            (sp?.boundFolderDir && sp.activeFile?.sourceKind === 'local_file'
              ? sp.boundFolderDir
              : '') ||
            (i === 0 ? loaded.lastDirectory : '');
          if (sp?.boundFolderDir && sp.activeFile?.sourceKind === 'local_file') {
            void bindDirectoryToPane(sp.boundFolderDir, i, sp.activeFile.path);
          } else {
            if (slotDir) {
              void navigateExplorerDirForPane(i, slotDir).catch(() => undefined);
            }
            if (sp?.activeFile && sp.activeFile.sourceKind !== 'browser_file') {
              void loadFileIntoPane(sp.id, sp.activeFile);
            }
          }
        });
      })
      .catch(() => setHydrated(true));

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 自动防抖落盘（P2）
  useEffect(() => {
    if (!hydrated) return;
    const snap = serializeCompareSnapshot({
      id: 'active',
      name: '默认工作现场',
      layoutMode,
      syncScroll,
      diffMode,
      diffLeftPaneId,
      diffRightPaneId,
      autoReDiffOnStep,
      panes,
    });
    const nextStorage: PersistedCompareStorage = {
      ...persisted,
      explorerCollapsed,
      explorerDualMode,
      lastDirectory: activeExplorerSlot.currentDir || persisted.lastDirectory,
      paneExplorerDirs: serializePaneExplorerDirs(explorerSlotsByPaneId),
      layoutRatios: splitRatios,
      explorerFilterGroup: activeExplorerSlot.filterGroup,
      activeSession: snap,
    };
    const timer = setTimeout(() => {
      void savePersistedCompareStorage(nextStorage);
    }, 350);
    return () => clearTimeout(timer);
  }, [
    hydrated,
    layoutMode,
    syncScroll,
    diffMode,
    diffLeftPaneId,
    diffRightPaneId,
    autoReDiffOnStep,
    panes,
    explorerCollapsed,
    explorerDualMode,
    activeExplorerSlot.currentDir,
    activeExplorerSlot.filterGroup,
    explorerSlotsByPaneId,
    splitRatios,
    persisted,
  ]);

  // 外部磁盘文件变更轮询（P3，使用 ref 读取当前栏位避免高频切档反复拆建定时器）
  useEffect(() => {
    if (!isDesktopTauriRuntime()) return;
    const pollStats = async () => {
      const localPaths = panesRef.current
        .map((p) => p.activeFile)
        .filter((f): f is CompareFileRef => Boolean(f && f.sourceKind === 'local_file'))
        .map((f) => f.path);
      if (localPaths.length === 0) return;
      try {
        const stats = await statCompareLocalFiles(localPaths);
        setPanes((prev) => reconcileExternalFileStats(prev, stats));
      } catch {
        // ignore transient FS stat noise
      }
    };
    const timer = setInterval(() => void pollStats(), COMPARE_SWITCH_POLICY.statPollIntervalMs);
    return () => clearInterval(timer);
  }, []);

  const handleRequestIndexPane = useCallback(
    async (paneId: string) => {
      const doc = docsByPaneId[paneId];
      if (!doc || doc.indexed) return;
      try {
        const indexedDoc = await ensureCompareDocumentIndexed(doc);
        setDocsByPaneId((prev) => {
          const cur = prev[paneId];
          if (!cur || cur.fileRef.id !== doc.fileRef.id || cur.loadedAtMs !== doc.loadedAtMs) {
            return prev;
          }
          return { ...prev, [paneId]: indexedDoc };
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    },
    [docsByPaneId, showToast]
  );

  const handleEnsureFallbackView = useCallback(
    async (paneId: string) => {
      const doc = docsByPaneId[paneId];
      if (!doc) return;
      if (doc.binaryData || doc.streamUrl || doc.normalizedXlsxBytes || doc.htmlContent || doc.plainText) {
        return;
      }
      const expectedSeq = loadSeqRef.current[paneId];
      try {
        const hydrated = await decodeDocumentWithoutNative(doc.fileRef);
        if (loadSeqRef.current[paneId] !== expectedSeq) {
          return;
        }
        const mergedDoc: DecodedCompareDocument = {
          ...hydrated,
          nativePreviewAvailable: doc.nativePreviewAvailable,
          nativeHandlerName: doc.nativeHandlerName,
          nativeClsid: doc.nativeClsid,
          loadedAtMs: doc.loadedAtMs,
        };
        setDocsByPaneId((prev) => {
          const cur = prev[paneId];
          if (!cur || cur.fileRef.id !== doc.fileRef.id || cur.loadedAtMs !== doc.loadedAtMs) {
            return prev;
          }
          return {
            ...prev,
            [paneId]: mergedDoc,
          };
        });
        scheduleLegacyDocUpgrade(paneId, mergedDoc, expectedSeq);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    },
    [docsByPaneId, scheduleLegacyDocUpgrade, showToast]
  );

  // Detect any Radix modal/popover/listbox portal in DOM and suspend Win32 native HWNDs cleanly
  useEffect(() => {
    if (!isDesktopTauriRuntime() || typeof MutationObserver === 'undefined') return;
    const inspectOverlays = () => {
      const hasOverlay = Boolean(
        document.body.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="listbox"], [data-radix-popper-content-wrapper]'
        )
      );
      setHasDomOverlay(hasOverlay);
    };
    inspectOverlays();
    const observer = new MutationObserver(inspectOverlays);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-state'],
    });
    return () => {
      observer.disconnect();
      void setNativePreviewsSuspended(true);
    };
  }, []);

  const nativeSuspended =
    hasDomOverlay ||
    nativePickerOpen ||
    diffMode !== 'off' ||
    Boolean(internalModalPaneId) ||
    explorerResize.isDragging ||
    Boolean(activeSplitterKey);

  useEffect(() => {
    if (!isDesktopTauriRuntime()) return;
    void setNativePreviewsSuspended(nativeSuspended);
  }, [nativeSuspended]);

  const handleConvertDocxToPdf = useCallback(
    async (paneId: string) => {
      const doc = docsByPaneId[paneId];
      if (!doc || doc.decoderKind !== 'docx') return;
      setConvertingPdfByPaneId((prev) => ({ ...prev, [paneId]: true }));
      try {
        const pdfDoc = await convertDocxDocToPrintPdf(doc);
        setDocsByPaneId((prev) => {
          const cur = prev[paneId];
          if (!cur || cur.fileRef.id !== doc.fileRef.id || cur.loadedAtMs !== doc.loadedAtMs) {
            return prev;
          }
          return { ...prev, [paneId]: pdfDoc };
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      } finally {
        setConvertingPdfByPaneId((prev) => ({ ...prev, [paneId]: false }));
      }
    },
    [docsByPaneId, showToast]
  );

  // 栏数量 visiblePaneCount 已提前基于 layoutMode 计算

  // 按需懒索引：仅当用户输入联合查找词或切换至文本/表格找差时，后台异步提取未索引栏位正文
  useEffect(() => {
    const needsIndexing = searchQuery.trim().length > 0 || diffMode !== 'off';
    if (!needsIndexing) return;
    let active = true;

    const targetPaneIds = new Set<string>(panes.slice(0, visiblePaneCount).map((p) => p.id));
    if (diffMode !== 'off') {
      targetPaneIds.add(diffLeftPaneId);
      targetPaneIds.add(diffRightPaneId);
    }

    const candidates = Array.from(targetPaneIds)
      .map((id) => ({ id, doc: docsByPaneId[id] }))
      .filter((entry): entry is { id: string; doc: DecodedCompareDocument } =>
        Boolean(entry.doc && !entry.doc.indexed)
      );

    if (candidates.length === 0) return;

    void Promise.all(
      candidates.map(async ({ id, doc }) => {
        try {
          const indexedDoc = await ensureCompareDocumentIndexed(doc);
          if (!active) return;
          setDocsByPaneId((prev) => {
            const cur = prev[id];
            if (!cur || cur.fileRef.id !== doc.fileRef.id || cur.loadedAtMs !== doc.loadedAtMs) {
              return prev;
            }
            return { ...prev, [id]: indexedDoc };
          });
        } catch {
          // Non-fatal background indexing guard
        }
      })
    );

    return () => {
      active = false;
    };
  }, [searchQuery, diffMode, panes, visiblePaneCount, diffLeftPaneId, diffRightPaneId, docsByPaneId]);

  // 处理来自「文档表格」等模块的“送入多栏对比”事件
  useEffect(() => {
    if (!pendingSendPayload || pendingSendPayload.seq === consumedSendSeqRef.current) return;
    consumedSendSeqRef.current = pendingSendPayload.seq;
    const target = pendingSendPayload.detail.targetPaneId;
    if (target) {
      void loadFileIntoPane(target, pendingSendPayload.detail.fileRef);
    } else {
      const resolved = resolveAutoRoutePaneIndex(panes, visiblePaneCount, activePaneId);
      if (resolved.status === 'all_pinned') {
        showToast('所有可见栏位均已锁定，请先解锁至少一栏再接收外部对比文档');
      } else {
        const dstPane = panes[resolved.paneIndex];
        if (dstPane) {
          setActivePaneId(dstPane.id);
          void loadFileIntoPane(dstPane.id, pendingSendPayload.detail.fileRef);
        }
      }
    }
    onConsumePendingSend?.();
  }, [
    pendingSendPayload,
    panes,
    visiblePaneCount,
    activePaneId,
    loadFileIntoPane,
    onConsumePendingSend,
    showToast,
  ]);

  // 暴露确定性 Web/CDP 验证钩子（供无头测试注入虚拟多格式文件夹，无任何生产硬编码）
  useEffect(() => {
    window.__SELFWORK_COMPARE_TEST_HOOKS__ = {
      registerVirtualDirectory: (dirPath, items) => registerSyntheticVirtualDirectory(dirPath, items),
      navigateExplorer: navigateExplorerDir,
      navigateExplorerForPane: navigateExplorerDirForPane,
      bindDirectoryToPane: async (dirPath, paneIdx) => {
        await bindDirectoryToPane(dirPath, paneIdx);
      },
      setNativePreviewTestDouble,
      resetNativeBreaker: () => resetNativeHandler(),
    };
    return () => {
      delete window.__SELFWORK_COMPARE_TEST_HOOKS__;
    };
  }, [navigateExplorerDir, navigateExplorerDirForPane, bindDirectoryToPane]);

  const handleOpenFileAutoOrTarget = useCallback(
    (fileRef: CompareFileRef, explicitPaneIdx?: number) => {
      if (typeof explicitPaneIdx === 'number') {
        const pane = panes[explicitPaneIdx];
        if (!pane) return;
        if (pane.isPinned) {
          showToast(`栏 ${explicitPaneIdx + 1} 已锁定，请先解除图钉锁定再替换`);
          return;
        }
        setActivePaneId(pane.id);
        void loadFileIntoPane(pane.id, fileRef);
        return;
      }

      const route = resolveAutoRoutePaneIndex(panes, visiblePaneCount, activePaneId);
      if (route.status === 'all_pinned') {
        showToast('当前可见栏位均已锁定，请解锁其中一栏或切换到更多栏位');
        return;
      }
      const targetPane = panes[route.paneIndex];
      if (!targetPane) return;
      setActivePaneId(targetPane.id);
      void loadFileIntoPane(targetPane.id, fileRef);
    },
    [panes, visiblePaneCount, activePaneId, loadFileIntoPane, showToast]
  );

  const handleStepFolder = useCallback(
    (paneId: string, delta: number) => {
      const target = panesRef.current.find((p) => p.id === paneId);
      if (!target || !target.boundFolder) return;
      const { queue, selectedFile } = stepFolderQueue(target.boundFolder, delta, true);
      panesRef.current = panesRef.current.map((p) =>
        p.id === paneId ? { ...p, boundFolder: queue } : p
      );
      setPanes((prev) => {
        const next = prev.map((p) => (p.id === paneId ? { ...p, boundFolder: queue } : p));
        panesRef.current = next;
        return next;
      });
      if (selectedFile) {
        void loadFileIntoPane(paneId, selectedFile);
        if (diffMode !== 'off' && autoReDiffOnStep) {
          setActiveDiffCursor(0);
        }
      }
    },
    [loadFileIntoPane, diffMode, autoReDiffOnStep]
  );

  const handleSelectFolderIndex = useCallback(
    (paneId: string, index: number) => {
      const target = panesRef.current.find((p) => p.id === paneId);
      if (!target || !target.boundFolder) return;
      const { queue, selectedFile } = selectFolderQueueIndex(target.boundFolder, index);
      panesRef.current = panesRef.current.map((p) =>
        p.id === paneId ? { ...p, boundFolder: queue } : p
      );
      setPanes((prev) => {
        const next = prev.map((p) => (p.id === paneId ? { ...p, boundFolder: queue } : p));
        panesRef.current = next;
        return next;
      });
      if (selectedFile) {
        void loadFileIntoPane(paneId, selectedFile);
      }
    },
    [loadFileIntoPane]
  );

  const handleOpenLocalFileForPane = useCallback(
    async (paneId: string) => {
      if (isDesktopTauriRuntime()) {
        const picked = await runWithSuspendedNative(() => pickCompareFile());
        if (picked) {
          await loadFileIntoPane(paneId, picked);
        }
      } else {
        pendingBrowserPickPaneRef.current = paneId;
        browserPickerInputRef.current?.click();
      }
    },
    [loadFileIntoPane, runWithSuspendedNative]
  );

  const handleBindFolderForPane = useCallback(
    async (paneId: string) => {
      const paneIdx = panes.findIndex((p) => p.id === paneId);
      if (paneIdx < 0) return;
      if (isDesktopTauriRuntime()) {
        const currentDir =
          panes[paneIdx]?.boundFolder?.dirPath ||
          panes[paneIdx]?.activeFile?.parentDir ||
          explorerSlotsByPaneId[paneId]?.currentDir;
        const dir = await runWithSuspendedNative(() => pickCompareDirectory(currentDir));
        if (dir) {
          await bindDirectoryToPane(dir, paneIdx);
        }
      } else {
        pendingBrowserDirPaneRef.current = paneId;
        browserDirPickerInputRef.current?.click();
      }
    },
    [panes, explorerSlotsByPaneId, runWithSuspendedNative, bindDirectoryToPane]
  );

  const registerScrollContainer = useCallback((paneId: string, el: HTMLDivElement | null) => {
    if (el) scrollContainersRef.current.set(paneId, el);
    else scrollContainersRef.current.delete(paneId);
  }, []);

  const handleScrollRatioChange = useCallback(
    (sourcePaneId: string, ratio: number) => {
      if (!syncScroll || syncingScrollGuardRef.current) return;
      syncingScrollGuardRef.current = sourcePaneId;
      for (const [id, el] of scrollContainersRef.current.entries()) {
        if (id === sourcePaneId) continue;
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        el.scrollTop = Math.round(maxScroll * ratio);
      }
      requestAnimationFrame(() => {
        syncingScrollGuardRef.current = null;
      });
    },
    [syncScroll]
  );

  // 跨栏联合搜索（L2）
  const searchSummary = useMemo(
    () => searchAcrossComparePanes(panes, visiblePaneCount, docsByPaneId, searchQuery),
    [panes, visiblePaneCount, docsByPaneId, searchQuery]
  );

  // 自动计算文本 Diff（响应 P1 文件夹切档自动重算）
  const leftDiffDoc = docsByPaneId[diffLeftPaneId];
  const rightDiffDoc = docsByPaneId[diffRightPaneId];
  const textDiffResult = useMemo(() => {
    if (diffMode !== 'text' || !leftDiffDoc || !rightDiffDoc) return null;
    if (leftDiffDoc.isScannedPdf || rightDiffDoc.isScannedPdf) return null;
    return computeTextDiff(
      diffLeftPaneId,
      diffRightPaneId,
      leftDiffDoc.plainText,
      rightDiffDoc.plainText
    );
  }, [diffMode, diffLeftPaneId, diffRightPaneId, leftDiffDoc, rightDiffDoc]);

  const diffChangeCount = textDiffResult?.changeHunkIndices.length ?? 0;

  const handleStepDiffAnchor = (delta: number) => {
    if (diffChangeCount === 0) return;
    setActiveDiffCursor((prev) => ((prev + delta) % diffChangeCount + diffChangeCount) % diffChangeCount);
  };

  const handleSaveSession = (name: string) => {
    const snap = serializeCompareSnapshot({
      id: `cmp_${Date.now()}`,
      name,
      layoutMode,
      syncScroll,
      diffMode,
      diffLeftPaneId,
      diffRightPaneId,
      autoReDiffOnStep,
      panes,
    });
    setPersisted((prev) => ({
      ...prev,
      savedSessions: [snap, ...prev.savedSessions].slice(0, 20),
    }));
    showToast(`已保存比对工作集「${name}」`);
  };

  const handleLoadSession = (snap: CompareWorkspaceSnapshot) => {
    setLayoutMode(normalizeCompareLayoutMode(snap.layoutMode));
    setSyncScroll(snap.syncScroll);
    setDiffMode(snap.diffMode);
    setDiffLeftPaneId(snap.diffLeftPaneId);
    setDiffRightPaneId(snap.diffRightPaneId);
    setAutoReDiffOnStep(snap.autoReDiffOnStep);
    const restoredPanes = snap.panes.map((sp, idx) => ({
      ...createComparePaneState(idx),
      id: sp.id,
      isPinned: sp.isPinned,
      activeFile: sp.activeFile,
      zoomPercent: sp.zoomPercent,
      zoomMode: normalizeZoomMode(sp.zoomMode),
      activeSheetIndex: sp.activeSheetIndex,
    }));
    setPanes(restoredPanes);
    snap.panes.forEach((sp, idx) => {
      if (sp.boundFolderDir) {
        void bindDirectoryToPane(sp.boundFolderDir, idx, sp.activeFile?.path);
      } else if (sp.activeFile) {
        void loadFileIntoPane(sp.id, sp.activeFile);
      }
    });
    showToast(`已恢复工作集「${snap.name}」`);
  };

  const handleDeleteSession = (id: string) => {
    setPersisted((prev) => ({
      ...prev,
      savedSessions: prev.savedSessions.filter((s) => s.id !== id),
    }));
  };

  const beginPointerDragSession = useCallback(
    (
      splitterKey: string,
      ev: React.PointerEvent<HTMLElement>,
      onDeltaPx: (dx: number, dy: number, rect: DOMRect) => void
    ) => {
      if (ev.button !== 0) return;
      const gridEl = paneGridRef.current;
      if (!gridEl) return;
      const rect = gridEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      ev.preventDefault();
      dragCleanupRef.current?.();

      const startX = ev.clientX;
      const startY = ev.clientY;
      setActiveSplitterKey(splitterKey);

      const onMove = (mv: PointerEvent) => {
        onDeltaPx(mv.clientX - startX, mv.clientY - startY, rect);
      };

      const finishDrag = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finishDrag);
        window.removeEventListener('pointercancel', finishDrag);
        window.removeEventListener('blur', finishDrag);
        if (dragCleanupRef.current === finishDrag) {
          dragCleanupRef.current = null;
        }
        setActiveSplitterKey(null);
      };

      dragCleanupRef.current = finishDrag;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finishDrag);
      window.addEventListener('pointercancel', finishDrag);
      window.addEventListener('blur', finishDrag);
    },
    []
  );

  const startAxisDrag = useCallback(
    (
      splitterKey: string,
      axis: 'x' | 'y',
      ratioKey: keyof CompareSplitRatioState,
      boundaryIndex: number,
      minFraction: number,
      ev: React.PointerEvent<HTMLDivElement>
    ) => {
      const startWeights = [...splitRatios[ratioKey]];
      beginPointerDragSession(splitterKey, ev, (dx, dy, rect) => {
        const span = axis === 'x' ? rect.width : rect.height;
        const deltaFraction = span > 0 ? (axis === 'x' ? dx : dy) / span : 0;
        setSplitRatios((prev) => ({
          ...prev,
          [ratioKey]: dragSplitBoundary(startWeights, boundaryIndex, deltaFraction, minFraction),
        }));
      });
    },
    [beginPointerDragSession, splitRatios]
  );

  const startCrossDrag = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      const startCols = [...splitRatios.gridCols];
      const startRows = [...splitRatios.gridRows];
      beginPointerDragSession('grid-cross', ev, (dx, dy, rect) => {
        setSplitRatios((prev) => ({
          ...prev,
          gridCols: dragSplitBoundary(
            startCols,
            0,
            dx / rect.width,
            COMPARE_SPLIT_POLICY.minColFraction
          ),
          gridRows: dragSplitBoundary(
            startRows,
            0,
            dy / rect.height,
            COMPARE_SPLIT_POLICY.minRowFraction
          ),
        }));
      });
    },
    [beginPointerDragSession, splitRatios]
  );

  const nudgeAxisRatio = useCallback(
    (
      ratioKey: keyof CompareSplitRatioState,
      boundaryIndex: number,
      deltaFraction: number,
      minFraction: number
    ) => {
      setSplitRatios((prev) => ({
        ...prev,
        [ratioKey]: dragSplitBoundary(prev[ratioKey], boundaryIndex, deltaFraction, minFraction),
      }));
    },
    []
  );

  const resetAxisRatio = useCallback((ratioKey: keyof CompareSplitRatioState, count: number) => {
    setSplitRatios((prev) => ({
      ...prev,
      [ratioKey]: computeEqualWeights(count),
    }));
  }, []);

  const displayedPanes = maximizedPaneId
    ? panes.filter((p) => p.id === maximizedPaneId)
    : panes.slice(0, visiblePaneCount);

  return (
    <div ref={containerRef} className="flex flex-1 h-full w-full overflow-hidden min-w-0">
      <input
        ref={browserPickerInputRef}
        type="file"
        multiple
        accept=".docx,.doc,.md,.markdown,.txt,.pdf,.xlsx,.xls,.csv,.json,.log"
        className="hidden"
        onChange={async (e) => {
          const files = e.target.files;
          const targetPane = pendingBrowserPickPaneRef.current;
          pendingBrowserPickPaneRef.current = null;
          if (files && files.length > 0 && targetPane) {
            const { fileRefs } = await registerBrowserFiles(files);
            if (fileRefs[0]) await loadFileIntoPane(targetPane, fileRefs[0]);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={browserDirPickerInputRef}
        type="file"
        multiple
        // @ts-expect-error non-standard webkitdirectory attribute for Web folder selection
        webkitdirectory=""
        className="hidden"
        onChange={async (e) => {
          const files = e.target.files;
          const targetPane = pendingBrowserDirPaneRef.current;
          pendingBrowserDirPaneRef.current = null;
          if (files && files.length > 0 && targetPane) {
            const pIdx = panes.findIndex((p) => p.id === targetPane);
            const { dirPath } = await registerBrowserFiles(files);
            if (pIdx >= 0) await bindDirectoryToPane(dirPath, pIdx);
          }
          e.target.value = '';
        }}
      />

      {!explorerCollapsed && (
        <>
          <CompareExplorerSidebar
            width={explorerResize.width}
            isResizing={explorerResize.isDragging}
            slots={panes
              .slice(0, visiblePaneCount)
              .map((p) => explorerSlotsByPaneId[p.id] ?? createEmptyExplorerSlot(p.id))}
            paneTitles={panes.slice(0, visiblePaneCount).map((p) => p.title)}
            panesPinned={panes.slice(0, visiblePaneCount).map((p) => p.isPinned)}
            activePaneFilePaths={panes
              .slice(0, visiblePaneCount)
              .map((p) => p.activeFile?.path ?? null)}
            activeSlotIdx={clampedExplorerSlotIdx}
            dualMode={explorerDualMode}
            pinnedDirs={persisted.pinnedDirectories}
            recentDirs={persisted.recentDirectories}
            onSelectSlotIdx={(idx) => {
              setExplorerActiveSlotIdx(idx);
              const target = panes[idx];
              if (target) setActivePaneId(target.id);
            }}
            onToggleDualMode={() => setExplorerDualMode((v) => !v)}
            onSyncDirToAllPanes={(dir) => void syncExplorerDirToAllPanes(dir)}
            onChangeFilterGroupForPane={(paneIdx, group) => {
              const target = panes[paneIdx];
              if (!target) return;
              setExplorerSlotsByPaneId((prev) =>
                patchExplorerSlot(prev, target.id, { filterGroup: group })
              );
              const boundDir = target.boundFolder?.dirPath;
              if (boundDir && !target.isPinned) {
                void bindDirectoryToPane(
                  boundDir,
                  paneIdx,
                  target.activeFile?.path,
                  target.boundFolder?.includeSubdirs,
                  group
                );
              }
            }}
            onNavigateDirForPane={(paneIdx, dir, opts) =>
              void navigateExplorerDirForPane(paneIdx, dir, {
                autoBind: true,
                rememberChildDir: opts?.rememberChildDir,
              })
            }
            onDrillDownChildDirForPane={(paneIdx) => void drillDownChildDirForPane(paneIdx)}
            onStepSiblingDirForPane={(paneIdx, delta) => void stepSiblingDirForPane(paneIdx, delta)}
            onPickDirectoryNativeForPane={async (paneIdx) => {
              const target = panes[paneIdx];
              const initDir = target
                ? explorerSlotsByPaneId[target.id]?.currentDir || target.boundFolder?.dirPath
                : undefined;
              const dir = await runWithSuspendedNative(() => pickCompareDirectory(initDir));
              if (dir) await navigateExplorerDirForPane(paneIdx, dir, { autoBind: true });
            }}
            onImportBrowserDirectoryForPane={async (paneIdx, files) => {
              const { dirPath } = await registerBrowserFiles(files);
              await navigateExplorerDirForPane(paneIdx, dirPath, { autoBind: true });
            }}
            onTogglePinDir={(dirPath) => {
              setPersisted((prev) => {
                const exists = prev.pinnedDirectories.some(
                  (p) => p.path.toLowerCase() === dirPath.toLowerCase()
                );
                return {
                  ...prev,
                  pinnedDirectories: exists
                    ? removePinnedDirectory(prev.pinnedDirectories, dirPath)
                    : upsertPinnedDirectory(prev.pinnedDirectories, dirPath),
                };
              });
            }}
            onOpenFileInPane={handleOpenFileAutoOrTarget}
            onBindFolderToPane={(dir, idx) =>
              void bindDirectoryToPane(dir, typeof idx === 'number' ? idx : 0)
            }
            onRevealInExplorer={(path) => void revealOrLaunchExternalFile(path, false)}
            onCollapse={() => setExplorerCollapsed(true)}
          />
          <PanelResizeHandle
            isDragging={explorerResize.isDragging}
            onPointerDown={explorerResize.handlePointerDown}
            onDoubleClick={explorerResize.resetWidth}
            onKeyDown={explorerResize.handleKeyDown}
            ariaLabel="调整目录资源管理器宽度"
          />
        </>
      )}

      {/* 右侧主对比舞台 */}
      <div
        ref={stageRef}
        className="flex-1 flex flex-col h-full overflow-hidden min-w-0 vk-stage-ambient relative"
      >
        <CompareToolbar
          compactMode={isCompactToolbar}
          explorerCollapsed={explorerCollapsed}
          onExpandExplorer={() => setExplorerCollapsed(false)}
          layoutMode={layoutMode}
          onChangeLayoutMode={(m) => {
            setMaximizedPaneId(null);
            setLayoutMode(normalizeCompareLayoutMode(m));
          }}
          syncScroll={syncScroll}
          onToggleSyncScroll={() => setSyncScroll((v) => !v)}
          diffMode={diffMode}
          onChangeDiffMode={(m) => {
            setActiveDiffCursor(0);
            setDiffMode(m);
          }}
          autoReDiffOnStep={autoReDiffOnStep}
          onToggleAutoReDiff={() => setAutoReDiffOnStep((v) => !v)}
          diffLeftPaneId={diffLeftPaneId}
          diffRightPaneId={diffRightPaneId}
          panes={panes}
          visiblePaneCount={visiblePaneCount}
          onChangeDiffPair={(l, r) => {
            setDiffLeftPaneId(l);
            setDiffRightPaneId(r);
            setActiveDiffCursor(0);
          }}
          diffChangeCount={diffChangeCount}
          activeDiffCursor={activeDiffCursor}
          onStepDiffAnchor={handleStepDiffAnchor}
          searchQuery={searchQuery}
          onChangeSearchQuery={setSearchQuery}
          searchError={searchSummary.compiled.ok ? null : searchSummary.compiled.error}
          totalSearchHits={searchSummary.totalHits}
          savedSessions={persisted.savedSessions}
          onSaveSession={handleSaveSession}
          onLoadSession={handleLoadSession}
          onDeleteSession={handleDeleteSession}
        />

        {toastNotice && (
          <div className="mx-3 mt-2 px-3 py-1.5 rounded-control vk-surface-popover text-ui-xs text-fg-primary shrink-0">
            {toastNotice}
          </div>
        )}

        {/* Diff 模式对比区 或 多栏阅览区 */}
        {diffMode !== 'off' && !maximizedPaneId ? (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {/* 顶部保留紧凑栏头轮播控制带，方便边比对边左右切换文件夹文档（P1） */}
            <div className="grid grid-cols-2 border-b border-border-subtle divide-x divide-border-subtle shrink-0">
              {[diffLeftPaneId, diffRightPaneId].map((targetId, pairIdx) => {
                const pIdx = panes.findIndex((p) => p.id === targetId);
                const pane = panes[pIdx] ?? panes[pairIdx];
                if (!pane) return null;
                const q = pane.boundFolder;
                return (
                  <div
                    key={pane.id}
                    className="px-3 py-1.5 flex items-center justify-between gap-2 text-ui-xs vk-header-bar min-w-0"
                  >
                    <span className="truncate text-fg-primary font-medium">
                      栏{(pIdx >= 0 ? pIdx : pairIdx) + 1}：{pane.activeFile?.name || '未选文档'}
                    </span>
                    {q && q.entries.length > 0 && (
                      <div className="flex items-center gap-1 shrink-0 font-mono text-ui-2xs">
                        <button
                          type="button"
                          data-testid={`compare-diff-step-prev-${pane.id}`}
                          onClick={() => handleStepFolder(pane.id, -1)}
                          className="px-1.5 py-0.5 rounded vk-btn-ghost"
                        >
                          ‹ 上一份
                        </button>
                        <span className="text-brand-sky tabular-nums">
                          {q.currentIndex + 1}/{q.entries.length}
                        </span>
                        <button
                          type="button"
                          data-testid={`compare-diff-step-next-${pane.id}`}
                          onClick={() => handleStepFolder(pane.id, 1)}
                          className="px-1.5 py-0.5 rounded vk-btn-ghost"
                        >
                          下一份 ›
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              <CompareDiffView
                diffMode={diffMode}
                leftTitle={leftDiffDoc?.title || '左栏'}
                rightTitle={rightDiffDoc?.title || '右栏'}
                leftDoc={leftDiffDoc}
                rightDoc={rightDiffDoc}
                textDiff={textDiffResult}
                activeChangeCursor={activeDiffCursor}
              />
            </div>
          </div>
        ) : (
          <div
            ref={paneGridRef}
            style={
              layoutMode === '2x2-grid' && !maximizedPaneId
                ? {
                    gridTemplateColumns: `${(splitRatios.gridCols[0] ?? 0.5) * 100}% ${(splitRatios.gridCols[1] ?? 0.5) * 100}%`,
                    gridTemplateRows: `${(splitRatios.gridRows[0] ?? 0.5) * 100}% ${(splitRatios.gridRows[1] ?? 0.5) * 100}%`,
                  }
                : undefined
            }
            className={`flex-1 min-h-0 overflow-hidden relative ${
              layoutMode === '2x2-grid' && !maximizedPaneId ? 'grid' : 'flex flex-row'
            }`}
          >
            {displayedPanes.map((pane, idx) => {
              const realIdx = panes.findIndex((p) => p.id === pane.id);
              const paneSearchResult = searchSummary.results.find((r) => r.paneId === pane.id);
              const isRowLayout = layoutMode !== '2x2-grid' && !maximizedPaneId;
              const activeRatioKey: keyof CompareSplitRatioState =
                layoutMode === '3-cols' ? 'cols3' : 'cols2';
              const activeWeights = splitRatios[activeRatioKey];
              const styleObj = isRowLayout
                ? {
                    flexGrow: activeWeights[idx] ?? 1 / Math.max(1, displayedPanes.length),
                    flexShrink: 1,
                    flexBasis: 0,
                  }
                : maximizedPaneId
                ? { flex: '1 1 0%' }
                : undefined;
              const borderClass =
                layoutMode === '2x2-grid' && !maximizedPaneId
                  ? `${idx % 2 === 1 ? 'border-l border-border-subtle ' : ''}${
                      idx >= 2 ? 'border-t border-border-subtle' : ''
                    }`
                  : isRowLayout && idx > 0
                  ? 'border-l border-border-subtle'
                  : '';

              return (
                <React.Fragment key={pane.id}>
                  <div
                    style={styleObj}
                    className={`flex flex-col min-w-0 min-h-0 overflow-hidden ${borderClass}`}
                  >
                    <ComparePane
                      pane={pane}
                      paneIndex={realIdx >= 0 ? realIdx : idx}
                      isActive={activePaneId === pane.id}
                      isMaximized={maximizedPaneId === pane.id}
                      decodedDoc={docsByPaneId[pane.id]}
                      searchQuery={searchQuery}
                      searchResult={paneSearchResult}
                      pinnedDirs={persisted.pinnedDirectories}
                      recentDirs={persisted.recentDirectories}
                      filterGroup={explorerSlotsByPaneId[pane.id]?.filterGroup ?? 'supported'}
                      nativeEngineOff={Boolean(nativeEngineOffByPaneId[pane.id])}
                      nativeFailedReason={nativeFailedByPaneId[pane.id] ?? null}
                      onToggleNativeEngine={(id) => {
                        const nextOff = !nativeEngineOffByPaneId[id];
                        setNativeEngineOffByPaneId((prev) => ({ ...prev, [id]: nextOff }));
                        if (nextOff) {
                          void handleEnsureFallbackView(id);
                        } else {
                          const doc = docsByPaneIdRef.current[id];
                          const targetKey = doc
                            ? resolveNativeBreakerKey(doc.nativeClsid, doc.fileRef.ext || doc.fileRef.name)
                            : '';
                          if (targetKey) {
                            resetNativeHandler(targetKey);
                          }
                          setNativeFailedByPaneId((prev) => ({ ...prev, [id]: null }));
                          if (doc && !doc.nativePreviewAvailable) {
                            void loadFileIntoPane(id, doc.fileRef);
                          }
                        }
                      }}
                      onNativeAttachFailed={(id, reason, timedOut) => {
                        if (timedOut) {
                          setNativeEngineOffByPaneId((prev) => ({ ...prev, [id]: true }));
                          setNativeFailedByPaneId((prev) => ({ ...prev, [id]: null }));
                          showToast(reason);
                        } else {
                          setNativeFailedByPaneId((prev) => ({ ...prev, [id]: reason }));
                        }
                      }}
                      onFocusPane={(id) => {
                        setActivePaneId(id);
                        const focusedIdx = panes.findIndex((p) => p.id === id);
                        if (focusedIdx >= 0) setExplorerActiveSlotIdx(focusedIdx);
                      }}
                      onTogglePin={(id) =>
                        setPanes((prev) =>
                          prev.map((p) => (p.id === id ? { ...p, isPinned: !p.isPinned } : p))
                        )
                      }
                      onStepFolder={handleStepFolder}
                      onSelectFolderIndex={handleSelectFolderIndex}
                      siblingCount={explorerSlotsByPaneId[pane.id]?.siblingDirs?.length ?? 0}
                      siblingIndex={explorerSlotsByPaneId[pane.id]?.siblingIndex ?? -1}
                      onStepSiblingFolder={(id, delta) => {
                        const targetIdx = panes.findIndex((p) => p.id === id);
                        if (targetIdx >= 0) void stepSiblingDirForPane(targetIdx, delta);
                      }}
                      onOpenLocalFile={(id) => void handleOpenLocalFileForPane(id)}
                      onBindFolderToPane={(id) => void handleBindFolderForPane(id)}
                      onBindFolderPathToPane={(id, dirPath, includeSubdirs) => {
                        const targetIdx = panes.findIndex((p) => p.id === id);
                        if (targetIdx >= 0) {
                          void bindDirectoryToPane(dirPath, targetIdx, null, includeSubdirs);
                        }
                      }}
                      onToggleIncludeSubdirs={(id, nextInclude) => {
                        const targetIdx = panes.findIndex((p) => p.id === id);
                        const targetPane = panes[targetIdx];
                        const targetDir =
                          targetPane?.boundFolder?.dirPath || targetPane?.activeFile?.parentDir;
                        if (targetIdx >= 0 && targetDir) {
                          void bindDirectoryToPane(
                            targetDir,
                            targetIdx,
                            targetPane.activeFile?.path,
                            nextInclude
                          );
                        }
                      }}
                      onChangeFilterGroup={(id, nextGroup) => {
                        setExplorerSlotsByPaneId((prev) =>
                          patchExplorerSlot(prev, id, { filterGroup: nextGroup })
                        );
                        const targetIdx = panes.findIndex((p) => p.id === id);
                        const targetPane = panes[targetIdx];
                        if (targetIdx >= 0 && targetPane?.boundFolder?.dirPath) {
                          void bindDirectoryToPane(
                            targetPane.boundFolder.dirPath,
                            targetIdx,
                            targetPane.activeFile?.path,
                            targetPane.boundFolder.includeSubdirs,
                            nextGroup
                          );
                        }
                      }}
                      onClearPaneError={(id) =>
                        setPanes((prev) =>
                          prev.map((p) =>
                            p.id === id
                              ? { ...p, loadStatus: p.activeFile ? 'ready' : 'idle', loadError: null }
                              : p
                          )
                        )
                      }
                      onOpenInternalDocModal={setInternalModalPaneId}
                      onDropFilesOnPane={async (id, files) => {
                        const { fileRefs } = await registerBrowserFiles(files);
                        if (fileRefs[0]) await loadFileIntoPane(id, fileRefs[0]);
                      }}
                      onDropInternalFileRefOnPane={(id, ref) => {
                        void loadFileIntoPane(id, ref);
                      }}
                      onReloadPaneFile={(id) => {
                        const target = panes.find((p) => p.id === id);
                        if (target?.activeFile) void loadFileIntoPane(id, target.activeFile);
                      }}
                      onClearPane={(id) => {
                        cancelPendingPaneLoad(id);
                        setPanes((prev) =>
                          prev.map((p) =>
                            p.id === id
                              ? {
                                  ...p,
                                  activeFile: null,
                                  boundFolder: null,
                                  ...resetPaneZoomFitWidth(),
                                  externallyModified: false,
                                  loadStatus: 'idle',
                                  loadError: null,
                                }
                              : p
                          )
                        );
                        setFittedZoomByPaneId((prev) => {
                          if (!(id in prev)) return prev;
                          const next = { ...prev };
                          delete next[id];
                          return next;
                        });
                        setDocsByPaneId((prev) => {
                          const next = { ...prev };
                          delete next[id];
                          return next;
                        });
                      }}
                      onToggleMaximize={(id) =>
                        setMaximizedPaneId((prev) => (prev === id ? null : id))
                      }
                      fittedZoomPercent={fittedZoomByPaneId[pane.id]}
                      onFittedZoomChange={(id, fittedPercent) =>
                        setFittedZoomByPaneId((prev) =>
                          prev[id] === fittedPercent ? prev : { ...prev, [id]: fittedPercent }
                        )
                      }
                      onResetZoomFitWidth={(id) =>
                        setPanes((prev) =>
                          prev.map((p) => (p.id === id ? { ...p, ...resetPaneZoomFitWidth() } : p))
                        )
                      }
                      onChangeZoom={(id, delta) =>
                        setPanes((prev) =>
                          prev.map((p) =>
                            p.id === id
                              ? {
                                  ...p,
                                  ...stepPaneZoom(
                                    { zoomMode: p.zoomMode, zoomPercent: p.zoomPercent },
                                    delta,
                                    fittedZoomByPaneId[id],
                                    COMPARE_ZOOM_POLICY
                                  ),
                                }
                              : p
                          )
                        )
                      }
                      onChangeSheetIndex={(id, sheetIdx) =>
                        setPanes((prev) =>
                          prev.map((p) => (p.id === id ? { ...p, activeSheetIndex: sheetIdx } : p))
                        )
                      }
                      onChangePageNumber={(id, pageNum) =>
                        setPanes((prev) =>
                          prev.map((p) => (p.id === id ? { ...p, activePageNumber: pageNum } : p))
                        )
                      }
                      convertingToPdf={Boolean(convertingPdfByPaneId[pane.id])}
                      nativeSuspended={nativeSuspended}
                      onEnsureFallbackView={handleEnsureFallbackView}
                      onRequestIndex={handleRequestIndexPane}
                      onConvertDocxToPdf={handleConvertDocxToPdf}
                      onRevealExternal={(path, openDirect) =>
                        void revealOrLaunchExternalFile(path, openDirect)
                      }
                      onPushToTask={async (id, excerpt) => {
                        const docTitle = docsByPaneId[id]?.title || '对比文档';
                        const res = await pushCompareExcerptToTask(excerpt, docTitle);
                        showToast(`已生成待办：${res.taskTitle.slice(0, 28)}`);
                      }}
                      onPushToDoc={async (id, excerpt) => {
                        const docTitle = docsByPaneId[id]?.title || '对比文档';
                        const res = await pushCompareExcerptToDoc(excerpt, docTitle);
                        showToast(`已创建文档：${res.title}`);
                      }}
                      onScrollRatioChange={handleScrollRatioChange}
                      registerScrollContainer={registerScrollContainer}
                    />
                  </div>
                  {isRowLayout && idx < displayedPanes.length - 1 && (
                    <PanelResizeHandle
                      testId={`compare-col-resizer-${idx}`}
                      orientation="vertical"
                      isDragging={activeSplitterKey === `col-${idx}`}
                      ariaLabel={`调整栏 ${idx + 1} 与栏 ${idx + 2} 宽度`}
                      onPointerDown={(ev) =>
                        startAxisDrag(
                          `col-${idx}`,
                          'x',
                          activeRatioKey,
                          idx,
                          COMPARE_SPLIT_POLICY.minColFraction,
                          ev
                        )
                      }
                      onDoubleClick={() => resetAxisRatio(activeRatioKey, displayedPanes.length)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'ArrowLeft') {
                          ev.preventDefault();
                          nudgeAxisRatio(
                            activeRatioKey,
                            idx,
                            -COMPARE_SPLIT_POLICY.keyboardStepFraction,
                            COMPARE_SPLIT_POLICY.minColFraction
                          );
                        } else if (ev.key === 'ArrowRight') {
                          ev.preventDefault();
                          nudgeAxisRatio(
                            activeRatioKey,
                            idx,
                            COMPARE_SPLIT_POLICY.keyboardStepFraction,
                            COMPARE_SPLIT_POLICY.minColFraction
                          );
                        }
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}

            {layoutMode === '2x2-grid' && !maximizedPaneId && (
              <>
                <PanelResizeHandle
                  testId="compare-grid-col-resizer"
                  orientation="vertical"
                  positionMode="overlay"
                  isDragging={
                    activeSplitterKey === 'grid-col' || activeSplitterKey === 'grid-cross'
                  }
                  ariaLabel="调整四宫格左右栏宽"
                  className="top-0 bottom-0"
                  style={{ left: `${(splitRatios.gridCols[0] ?? 0.5) * 100}%` }}
                  onPointerDown={(ev) =>
                    startAxisDrag(
                      'grid-col',
                      'x',
                      'gridCols',
                      0,
                      COMPARE_SPLIT_POLICY.minColFraction,
                      ev
                    )
                  }
                  onDoubleClick={() => resetAxisRatio('gridCols', 2)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'ArrowLeft') {
                      ev.preventDefault();
                      nudgeAxisRatio(
                        'gridCols',
                        0,
                        -COMPARE_SPLIT_POLICY.keyboardStepFraction,
                        COMPARE_SPLIT_POLICY.minColFraction
                      );
                    } else if (ev.key === 'ArrowRight') {
                      ev.preventDefault();
                      nudgeAxisRatio(
                        'gridCols',
                        0,
                        COMPARE_SPLIT_POLICY.keyboardStepFraction,
                        COMPARE_SPLIT_POLICY.minColFraction
                      );
                    }
                  }}
                />
                <PanelResizeHandle
                  testId="compare-grid-row-resizer"
                  orientation="horizontal"
                  positionMode="overlay"
                  isDragging={
                    activeSplitterKey === 'grid-row' || activeSplitterKey === 'grid-cross'
                  }
                  ariaLabel="调整四宫格上下行高"
                  className="left-0 right-0"
                  style={{ top: `${(splitRatios.gridRows[0] ?? 0.5) * 100}%` }}
                  onPointerDown={(ev) =>
                    startAxisDrag(
                      'grid-row',
                      'y',
                      'gridRows',
                      0,
                      COMPARE_SPLIT_POLICY.minRowFraction,
                      ev
                    )
                  }
                  onDoubleClick={() => resetAxisRatio('gridRows', 2)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'ArrowUp') {
                      ev.preventDefault();
                      nudgeAxisRatio(
                        'gridRows',
                        0,
                        -COMPARE_SPLIT_POLICY.keyboardStepFraction,
                        COMPARE_SPLIT_POLICY.minRowFraction
                      );
                    } else if (ev.key === 'ArrowDown') {
                      ev.preventDefault();
                      nudgeAxisRatio(
                        'gridRows',
                        0,
                        COMPARE_SPLIT_POLICY.keyboardStepFraction,
                        COMPARE_SPLIT_POLICY.minRowFraction
                      );
                    }
                  }}
                />
                <div
                  role="button"
                  tabIndex={-1}
                  title="四向拖拽交点同时调整宽高 · 双击恢复四等分"
                  onPointerDown={startCrossDrag}
                  onDoubleClick={() => {
                    resetAxisRatio('gridCols', 2);
                    resetAxisRatio('gridRows', 2);
                  }}
                  style={{
                    left: `${(splitRatios.gridCols[0] ?? 0.5) * 100}%`,
                    top: `${(splitRatios.gridRows[0] ?? 0.5) * 100}%`,
                  }}
                  className="absolute z-40 w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border-emphasis bg-canvas-card hover:bg-brand-primary cursor-move transition-colors"
                />
              </>
            )}
          </div>
        )}
      </div>

      <CompareInternalDocModal
        isOpen={Boolean(internalModalPaneId)}
        onClose={() => setInternalModalPaneId(null)}
        onSelectDoc={(fileRef) => {
          if (internalModalPaneId) {
            void loadFileIntoPane(internalModalPaneId, fileRef);
          }
        }}
      />
    </div>
  );
};
