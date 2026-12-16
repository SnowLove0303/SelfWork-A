import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  X,
  Search,
  SmilePlus,
  PanelRight,
  ListTree,
  Minus,
  Plus,
  Maximize2,
  Focus,
  Download,
  Upload,
  Keyboard,
  Crosshair,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Link2,
  Unlink2,
  EyeOff,
  Network,
  Columns2,
  FileText,
  AlignLeft,
  GanttChart,
  Presentation,
  Camera,
  Hand,
  Clock,
  Bot,
  Sparkles,
} from 'lucide-react';
import {
  MindMapAttachment,
  MindMapBoundary,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapCanvasBg,
  MindMapColorThemePreset,
  MindMapDocument,
  MindMapFilterCriteria,
  MindMapFontFamily,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapNodeImage,
  MindMapNodeStyle,
  MindMapNumberingConfig,
  MindMapRelationship,
  MindMapSheet,
  MindMapStorageData,
  MindMapStructureType,
  MindMapSummary,
  MindMapTask,
  MindMapViewMode,
  MindMapZone,
  DEFAULT_PARTITION_ID,
  RECYCLE_BIN_PARTITION_ID,
  INITIAL_MINDMAP,
} from '../types/mindmap.ts';
import {
  loadMindMapStorage,
  saveMindMapStorage,
  createDefaultMindMapStorage,
  getMindMapRevision,
  MINDMAP_STORAGE_KEY_V2,
} from '../services/db.ts';
import { MindMapCanvas, NodeDropPosition } from './mindmap/MindMapCanvas.tsx';
import { MindMapPartitionView } from './mindmap/MindMapPartitionView.tsx';
import { PanelResizeHandle } from './ui/PanelResizeHandle.tsx';
import { useResizablePanel } from '../hooks/useResizablePanel.ts';
import { MindMapFloatingToolbar } from './mindmap/MindMapFloatingToolbar.tsx';
import {
  MindMapStylePanel,
  MultiSelectionNumberingMeta,
  SelectedNodeInspectorMeta,
} from './mindmap/MindMapStylePanel.tsx';
import { ContextMenuTarget, MindMapContextMenu } from './mindmap/MindMapContextMenu.tsx';
import { MindMapPopoverKind, MindMapPopovers } from './mindmap/MindMapPopovers.tsx';
import { exportSvgAsPng, MindMapIOModal } from './mindmap/MindMapIOModal.tsx';
import { revealSavedFile } from '../services/fileExport.ts';
import { MindMapSheetTabs } from './mindmap/MindMapSheetTabs.tsx';
import { MindMapFilterBar } from './mindmap/MindMapFilterBar.tsx';
import { MindMapKeyAssistModal } from './mindmap/MindMapKeyAssistModal.tsx';
import { MindMapOutlinerView } from './mindmap/MindMapOutlinerView.tsx';
import { MindMapGanttView } from './mindmap/MindMapGanttView.tsx';
import { MindMapPitchOverlay } from './mindmap/MindMapPitchOverlay.tsx';
import { MindMapTemplateModal } from './mindmap/MindMapTemplateModal.tsx';
import { MindMapImageLightbox } from './mindmap/MindMapImageLightbox.tsx';
import { MindMapThemeEditorModal } from './mindmap/MindMapThemeEditorModal.tsx';
import { MindMapSnapshotModal } from './mindmap/MindMapSnapshotModal.tsx';
import { MindMapMarkerLegend } from './mindmap/MindMapMarkerLegend.tsx';
import { MindMapCanvasScrollbars } from './mindmap/MindMapCanvasScrollbars.tsx';
import { MindMapDocSynergyPane } from './mindmap/MindMapDocSynergyPane.tsx';
import { MindMapDeleteDocConfirmModal } from './mindmap/MindMapDeleteDocConfirmModal.tsx';
import { useMindMapDocSynergy } from './mindmap/useMindMapDocSynergy.ts';
import { computeSplitPaneLayout } from './mindmap/mindmapDocSynergyEngine.ts';
import { OPEN_SETTINGS_EVENT } from './settings/settingsCatalog.ts';
import { MindMapQuickEntryModal } from './mindmap/MindMapQuickEntryModal.tsx';
import { useMindMapExternalSync } from './mindmap/useMindMapExternalSync.ts';
import { MINDMAP_CAPABILITY_GRAPH } from './mindmap/mindmapCapabilityGraph.ts';
import { exportCapabilityGraphAsMindMap } from './mindmap/capabilityGraphEngine.ts';
import {
  autoBalanceMainBranches,
  generateTocSheet,
  sortNodeChildren,
} from './mindmap/mindmapCommandExecutor.ts';
import type { MindMapSortCriterion } from '../types/mindmapCapability.ts';
import {
  applyBatchMutateLabels,
  applyBatchNodeImagePatch,
  applyBatchNodeNumbering,
  applyBatchNodeStructure,
  applyBatchToggleCollapse,
  applyBatchToggleMarker,
  applyBatchToggleTodo,
  BatchImageUpdate,
  BatchLabelOp,
  BatchNumberingUpdate,
  computeLinearMultiSelection,
} from './mindmap/multiSelectEngine.ts';
import {
  MINDMAP_SKELETON_PRESETS,
  SURFACE_DEFAULT_CANVAS_BG,
} from './mindmap/themeCatalog.ts';
import {
  alignRectItems,
  applyZoneZOrder,
  computeZoneFitRect,
  distributeRectItems,
  isRectInsideZone,
  resolveVerticalDropZone,
  type CanvasAlignment,
} from './mindmap/canvasTools.ts';
import {
  createDefaultMindMapSheet,
  DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
  DEFAULT_MINDMAP_TRANSFORM_POLICY,
  DEFAULT_MINDMAP_VIEWPORT_POLICY,
  MINDMAP_STRUCTURE_SPECS,
  type MindMapTemplateSpec,
} from './mindmap/catalogs.ts';
import {
  computeCenterViewportOnRect,
  computePanToRevealRect,
  snapViewportOffset,
} from './mindmap/canvasViewportMath.ts';
import {
  resolveMindMapKeyboardNavigation,
  type MindMapNavDirection,
} from './mindmap/keyboardNavEngine.ts';
import { buildHighFidelitySvg } from './mindmap/xmindCodec.ts';
import {
  applyOutlinerAddNext,
  applyOutlinerIndent,
  applyOutlinerOutdent,
  buildDocumentOutlineGroups,
  collectCollapsibleNodeIds,
} from './mindmap/outlinerOps.ts';
import {
  syncMindMapPullFromDb,
  syncMindMapPushToDb,
} from '../services/mindmapTaskSync.ts';
import {
  clampNumberingGap,
  computeNodeNumberingEntryMap,
  evaluateFilterSpotlight,
  type NodeNumberingEntry,
  findAndReplaceInSnapshot,
  foldTreeToLevel,
  resolveBranchFocusSubtree,
} from './mindmap/focusAndFilter.ts';
import {
  getActiveSheet,
  normalizeDocumentSheets,
  syncActiveSheetToDocFields,
} from './mindmap/catalogs.ts';
import {
  ImportedMindMapPayload,
  importDocumentFromJson,
  importXmindBytesToDocument,
  markdownToTree,
  opmlToSheet,
} from './mindmap/xmindCodec.ts';
import { MindMapLayoutResult } from './mindmap/layout.ts';
import {
  applyBatchReparentOrReorder,
  applyCreateRelationship,
  applyDeleteNodes,
  applyDetachToFloatingTopic,
  applyInsertBoundary,
  applyInsertParentTopic,
  applyInsertSummary,
  applyInsertTopicBefore,
  applyKeepTextOnly,
  applyPasteSubtrees,
  cloneValue,
  collectMoveTargetOptions,
  createSnapshotFromDoc,
  deepCloneWithNewIds,
  extractSubtreesForClipboard,
  findAncestorIdsInSnapshot,
  findNodeInSnapshot,
  filterTopLevelSelectionIds,
  groupContiguousSiblingRanges,
  uid,
} from './mindmap/treeOps.ts';
import {
  applyBatchNodeStyle,
  applyNumberingToSiblings,
  applyResetNodeStyles,
  findSameDepthNodeIds,
  findSiblingNodeIds,
  getNodeRole,
  mergeNodeStylePatch,
  MindMapNodeRole,
  pickVisualStyle,
  resolveEffectiveNodeStyle,
  resolveEffectiveThemeProfile,
} from './mindmap/styleEngine.ts';

function setAllCollapsed(node: MindMapNode, collapsed: boolean): MindMapNode {
  return {
    ...node,
    collapsed: node.isRoot ? false : collapsed,
    children: node.children?.map((c) => setAllCollapsed(c, collapsed)),
  };
}

function collectMatchingNodeIds(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>,
  query: string
): string[] {
  const raw = query.trim().toLowerCase();
  if (!raw) return [];
  const tagOnly = raw.startsWith('#');
  const needle = tagOnly ? raw.slice(1) : raw;
  if (!needle) return [];

  const res: string[] = [];
  const walk = (cur: MindMapNode) => {
    const labelHit = (cur.labels ?? []).some((l) => l.toLowerCase().includes(needle));
    const titleHit = !tagOnly && cur.title.toLowerCase().includes(needle);
    const noteHit = !tagOnly && Boolean(cur.note && cur.note.toLowerCase().includes(needle));
    if (labelHit || titleHit || noteHit) {
      res.push(cur.id);
    }
    cur.children?.forEach(walk);
    cur.summaries?.forEach((s) => walk(s.topic));
  };
  walk(snapshot.root);
  for (const ft of snapshot.floatingTopics) walk(ft.node);
  return res;
}

function collectAllNodeOptions(
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics'>
): Array<{ id: string; title: string; scopeLabel: string }> {
  const out: Array<{ id: string; title: string; scopeLabel: string }> = [];
  const walk = (cur: MindMapNode, scopeLabel: string) => {
    out.push({ id: cur.id, title: cur.title, scopeLabel });
    cur.children?.forEach((c) => walk(c, scopeLabel));
    cur.summaries?.forEach((s) => walk(s.topic, '概要'));
  };
  walk(snapshot.root, '主图');
  for (const ft of snapshot.floatingTopics) {
    walk(ft.node, '自由');
  }
  return out;
}

const MAX_UNDO = 50;

interface MindMapViewProps {
  isGlobalSettingsOpen?: boolean;
  pendingGraphGenSeq?: number;
  onConsumePendingGraphGen?: () => void;
}

export const MindMapView: React.FC<MindMapViewProps> = ({
  isGlobalSettingsOpen = false,
  pendingGraphGenSeq = 0,
  onConsumePendingGraphGen,
}) => {
  const [storage, setStorage] = useState<MindMapStorageData>(() => {
    try {
      const cached = localStorage.getItem(MINDMAP_STORAGE_KEY_V2);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (
          parsed &&
          Array.isArray(parsed.partitions) &&
          Array.isArray(parsed.documents) &&
          parsed.partitions.length > 0
        ) {
          return parsed as MindMapStorageData;
        }
      }
    } catch {
      // ignore
    }
    return createDefaultMindMapStorage();
  });

  const [currentView, setCurrentView] = useState<'partitions' | 'canvas'>('partitions');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);

  // 多选与排他性辅助对象选中态
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedId = selectedIds[0] ?? null;
  const outlineSelectionAnchorRef = useRef<string | null>(null);
  const navSelectionAnchorRef = useRef<string | null>(null);
  const navFocusIdRef = useRef<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null);
  const [selectedBoundaryRef, setSelectedBoundaryRef] = useState<{
    hostNodeId: string;
    boundaryId: string;
  } | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedCalloutRef, setSelectedCalloutRef] = useState<{
    hostNodeId: string;
    calloutId: string;
  } | null>(null);
  const [selectedSummaryRef, setSelectedSummaryRef] = useState<{
    hostNodeId: string;
    summaryId: string;
  } | null>(null);
  const [copiedStyle, setCopiedStyle] = useState<MindMapNodeStyle | null>(null);

  const [relationshipCreation, setRelationshipCreation] = useState<{
    sourceId: string | null;
  } | null>(null);
  const [popover, setPopover] = useState<MindMapPopoverKind | null>(null);

  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(DEFAULT_MINDMAP_VIEWPORT_POLICY.defaultZoom);
  const [centerRequestSeq, setCenterRequestSeq] = useState<number>(1);
  const pendingCenterRef = useRef<boolean>(true);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [contextMenuTarget, setContextMenuTarget] = useState<ContextMenuTarget | null>(null);
  const [rightPanelMode, setRightPanelMode] = useState<'closed' | 'format' | 'marker'>('format');
  const [autoEditCalloutKey, setAutoEditCalloutKey] = useState<{
    id: string;
    seq: number;
  } | null>(null);
  const [autoEditBoundaryKey, setAutoEditBoundaryKey] = useState<{
    id: string;
    seq: number;
  } | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isReplaceOpen, setIsReplaceOpen] = useState(false);
  const [isKeyAssistOpen, setIsKeyAssistOpen] = useState(false);
  const [editingSeed, setEditingSeed] = useState<{ nodeId: string; text: string; seq: number } | null>(null);
  const [editSelectionMode, setEditSelectionMode] = useState<'end' | 'select-all'>('end');
  const [nodeClipboard, setNodeClipboard] = useState<{
    mode: 'copy' | 'cut';
    subtrees: MindMapNode[];
  } | null>(null);
  const [outlineNavDragState, setOutlineNavDragState] = useState<{
    draggedId: string;
    targetId: string | null;
    zone: NodeDropPosition | null;
  } | null>(null);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isMapShotMode, setIsMapShotMode] = useState(false);
  const [isHandMode, setIsHandMode] = useState(false);
  const [isSpacePanHeld, setIsSpacePanHeld] = useState(false);
  const spaceHoldRef = useRef<{ down: boolean; didPan: boolean; downAt: number }>({
    down: false,
    didPan: false,
    downAt: 0,
  });
  const handleCanvasPanActivity = useCallback(() => {
    if (spaceHoldRef.current.down) {
      spaceHoldRef.current.didPan = true;
    }
  }, []);
  const [ioNotice, setIoNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
    path?: string;
  } | null>(null);
  const [lightboxNodeId, setLightboxNodeId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<MindMapViewMode>('map');

  useEffect(() => {
    if (viewMode !== 'map' && viewMode !== 'split') {
      setIsHandMode(false);
      setIsSpacePanHeld(false);
      spaceHoldRef.current = { down: false, didPan: false, downAt: 0 };
    }
  }, [viewMode]);
  const [branchFocusId, setBranchFocusId] = useState<string | null>(null);
  const [filterCriteria, setFilterCriteria] = useState<MindMapFilterCriteria>({});
  const [isOutlineOpen, setIsOutlineOpen] = useState(false);
  const [outlineCollapsedIds, setOutlineCollapsedIds] = useState<Set<string>>(() => new Set());
  const [syncOutlineFoldToCanvas, setSyncOutlineFoldToCanvas] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sw_mindmap_outline_fold_sync') === '1';
    } catch {
      return false;
    }
  });
  const [layoutBounds, setLayoutBounds] = useState<{
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);
  const [isZenMode, setIsZenMode] = useState(false);
  const [ioModal, setIoModal] = useState<{ open: boolean; mode: 'import' | 'export' }>({
    open: false,
    mode: 'export',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingFocusNodeIdRef = useRef<string | null>(null);
  const hiddenImageInputRef = useRef<HTMLInputElement>(null);
  const imageTargetNodeIdRef = useRef<string | null>(null);
  const canvasStageRowRef = useRef<HTMLDivElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState<number>(1100);
  const [isSplitDragging, setIsSplitDragging] = useState(false);
  const synergyFlushRef = useRef<(() => Promise<void>) | null>(null);
  const synergyTitleSyncRef = useRef<((nodeId: string, title: string) => void) | null>(null);
  const synergyDeleteGuardRef = useRef<((nodeIds: string[]) => void) | null>(null);

  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setStageWidth(Math.round(w));
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [currentView]);
  const outlinePanelResize = useResizablePanel({
    id: 'mindmap-outline',
    defaultWidth: 228,
    minWidth: 172,
    maxWidth: 340,
    containerRef: canvasStageRowRef,
    minRemainingWidth: (rightPanelMode !== 'closed' ? 268 : 0) + 400,
    direction: 'right',
    disabled: isZenMode || !isOutlineOpen,
  });
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSnapshotModalOpen, setIsSnapshotModalOpen] = useState(false);
  const [isQuickEntryOpen, setIsQuickEntryOpen] = useState(false);
  const lastHandledGraphGenSeqRef = useRef(0);
  const [storageRevision, setStorageRevision] = useState(0);
  const suppressNextSaveRef = useRef(false);

  // 文档级完整历史快照撤销栈
  const undoStackRef = useRef<MindMapHistorySnapshot[]>([]);
  const redoStackRef = useRef<MindMapHistorySnapshot[]>([]);
  const layoutResultRef = useRef<MindMapLayoutResult | null>(null);

  useEffect(() => {
    let isMounted = true;
    loadMindMapStorage().then((loaded) => {
      if (isMounted) {
        setStorage(loaded);
        setIsHydrated(true);
      }
    });
    getMindMapRevision().then((rev) => {
      if (isMounted) setStorageRevision(rev);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const storageRef = useRef(storage);
  storageRef.current = storage;
  const hydratedRef = useRef(false);
  hydratedRef.current = isHydrated;
  const pendingSaveRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isHydrated) return;
    if (suppressNextSaveRef.current) {
      suppressNextSaveRef.current = false;
      return;
    }
    pendingSaveRef.current = true;
    const timer = setTimeout(() => {
      saveTimerRef.current = null;
      pendingSaveRef.current = false;
      void saveMindMapStorage(storage).then(() => {
        void getMindMapRevision().then((rev) => setStorageRevision(rev));
      });
    }, 300);
    saveTimerRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (saveTimerRef.current === timer) {
        saveTimerRef.current = null;
      }
    };
  }, [storage, isHydrated]);

  useEffect(() => {
    return () => {
      if (hydratedRef.current && pendingSaveRef.current) {
        pendingSaveRef.current = false;
        saveMindMapStorage(storageRef.current);
      }
    };
  }, []);

  const activeDocument = useMemo(() => {
    if (!activeDocId) return null;
    const raw = storage.documents.find((d) => d.id === activeDocId);
    return raw ? normalizeDocumentSheets(raw) : null;
  }, [storage.documents, activeDocId]);

  const activeSheet = useMemo(() => {
    if (!activeDocument) return null;
    return getActiveSheet(activeDocument);
  }, [activeDocument]);

  const activeSnapshot = useMemo<MindMapHistorySnapshot | null>(() => {
    if (!activeSheet) return null;
    return {
      root: activeSheet.root,
      relationships: activeSheet.relationships ?? [],
      floatingTopics: activeSheet.floatingTopics ?? [],
      zones: activeSheet.zones ?? [],
      rootOffset: activeSheet.rootOffset,
    };
  }, [activeSheet]);

  const layoutDirection: MindMapStructureType = activeSheet?.layout ?? 'right';
  const branchStyle: MindMapBranchStyle = activeSheet?.branchStyle ?? 'curve';
  const branchColor: string = activeSheet?.branchColor ?? '#4F87FF';
  const canvasBg: MindMapCanvasBg = activeSheet?.canvasBg ?? 'dots';
  const canvasBgColor: string | undefined = activeSheet?.canvasBgColor;
  const compactLayout: boolean = activeSheet?.compactLayout ?? false;
  const globalBranchLineWidth: number | undefined = activeSheet?.globalBranchLineWidth;
  const globalFontFamily: MindMapFontFamily = activeSheet?.globalFontFamily ?? 'system';
  const cjkFontFamily: MindMapFontFamily | undefined = activeSheet?.cjkFontFamily;
  const themeId: string | undefined = activeSheet?.themeId;
  const skeletonId: string = activeSheet?.skeletonId ?? 'classic';
  const justifyAlignment: boolean = activeSheet?.justifyAlignment ?? false;
  const autoColorFloating: boolean = activeSheet?.autoColorFloating ?? false;
  const autoColorRelationships: boolean = activeSheet?.autoColorRelationships ?? false;
  const showTopicCount: boolean = activeSheet?.showTopicCount ?? false;
  const showMarkerLegend: boolean = activeSheet?.showMarkerLegend ?? false;
  const expandAllNotes: boolean = activeSheet?.expandAllNotes ?? false;
  const dataMasking: boolean = activeSheet?.dataMasking ?? false;

  const [themeEditorState, setThemeEditorState] = useState<{
    isOpen: boolean;
    editingTheme: MindMapColorThemePreset | null;
  }>({ isOpen: false, editingTheme: null });

  const activeThemeProfile = useMemo(
    () =>
      resolveEffectiveThemeProfile({
        skeletonId,
        themeId,
        customThemes: storage.customThemes,
        branchColor,
        canvasBgColor,
      }),
    [skeletonId, themeId, storage.customThemes, branchColor, canvasBgColor]
  );

  const rainbowBranch: boolean = activeSheet?.rainbowBranch ?? true;
  const rainbowPaletteId: string = activeSheet?.rainbowPaletteId ?? 'ocean';
  const taperedBranch: boolean =
    activeSheet?.taperedBranch ?? activeThemeProfile.defaults.taperedBranch ?? true;

  const branchFocus = useMemo(
    () =>
      activeSnapshot
        ? resolveBranchFocusSubtree(activeSnapshot.root, branchFocusId)
        : null,
    [activeSnapshot, branchFocusId]
  );

  const numberingEntryMap = useMemo(
    () =>
      activeSnapshot
        ? computeNodeNumberingEntryMap(activeSnapshot.root, activeSnapshot.floatingTopics)
        : new Map<string, NodeNumberingEntry>(),
    [activeSnapshot]
  );

  const numberingMap = useMemo(() => {
    const map = new Map<string, string>();
    numberingEntryMap.forEach((entry, id) => map.set(id, entry.label));
    return map;
  }, [numberingEntryMap]);

  const filterSpotlight = useMemo(
    () =>
      activeSnapshot
        ? evaluateFilterSpotlight(activeSnapshot, filterCriteria)
        : { active: false, matchedIds: new Set<string>(), visiblePathIds: new Set<string>() },
    [activeSnapshot, filterCriteria]
  );

  const updateActiveDocConfig = useCallback(
    (
      patch: Partial<
        Pick<
          MindMapSheet,
          | 'layout'
          | 'branchStyle'
          | 'rainbowBranch'
          | 'rainbowPaletteId'
          | 'branchColor'
          | 'canvasBg'
          | 'canvasBgColor'
          | 'compactLayout'
          | 'taperedBranch'
          | 'globalBranchLineWidth'
          | 'globalFontFamily'
          | 'cjkFontFamily'
          | 'themeId'
          | 'skeletonId'
          | 'justifyAlignment'
          | 'autoColorFloating'
          | 'autoColorRelationships'
          | 'showTopicCount'
          | 'showMarkerLegend'
          | 'expandAllNotes'
          | 'dataMasking'
        >
      >
    ) => {
      if (!activeDocId) return;
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((rawDoc) => {
          if (rawDoc.id !== activeDocId) return rawDoc;
          const norm = normalizeDocumentSheets(rawDoc);
          const curSheet = getActiveSheet(norm);
          const nextSheet: MindMapSheet = { ...curSheet, ...patch };
          return {
            ...syncActiveSheetToDocFields(norm, nextSheet),
            updatedAt: Date.now(),
          };
        }),
      }));
    },
    [activeDocId]
  );

  const themeEditorSheetSeed = useMemo(
    () => ({
      surfaceMode: activeThemeProfile.surfaceMode,
      skeletonId,
      branchStyle,
      globalBranchLineWidth,
      taperedBranch,
      rainbowBranch,
      rainbowPaletteId,
      branchColor,
      canvasBg,
      canvasBgColor,
      themeId,
    }),
    [
      activeThemeProfile.surfaceMode,
      skeletonId,
      branchStyle,
      globalBranchLineWidth,
      taperedBranch,
      rainbowBranch,
      rainbowPaletteId,
      branchColor,
      canvasBg,
      canvasBgColor,
      themeId,
    ]
  );

  const isEditingCustomTheme = Boolean(
    themeEditorState.editingTheme &&
      (storage.customThemes ?? []).some((t) => t.id === themeEditorState.editingTheme?.id)
  );

  const activePartition = useMemo(() => {
    if (!activeDocument) return null;
    return (
      storage.partitions.find((p) => p.id === activeDocument.partitionId) ||
      storage.partitions[0]
    );
  }, [storage.partitions, activeDocument]);

  const clearSecondarySelections = useCallback(() => {
    setSelectedRelationshipId(null);
    setSelectedBoundaryRef(null);
    setSelectedZoneId(null);
    setSelectedCalloutRef(null);
    setSelectedSummaryRef(null);
  }, []);

  const selectOnlyNodes = useCallback(
    (ids: string[]) => {
      void synergyFlushRef.current?.();
      clearSecondarySelections();
      navSelectionAnchorRef.current = ids[0] ?? null;
      navFocusIdRef.current = ids[ids.length - 1] ?? null;
      setSelectedIds(ids);
    },
    [clearSecondarySelections]
  );

  const clearNodeSelection = useCallback(() => {
    navSelectionAnchorRef.current = null;
    navFocusIdRef.current = null;
    setSelectedIds([]);
  }, []);

  const selectedNode = useMemo(() => {
    if (!selectedId || !activeSnapshot) return null;
    return findNodeInSnapshot(activeSnapshot, selectedId)?.node ?? null;
  }, [selectedId, activeSnapshot]);

  const selectedNodes = useMemo(() => {
    if (!activeSnapshot || selectedIds.length === 0) return [];
    const list: MindMapNode[] = [];
    for (const id of selectedIds) {
      const hit = findNodeInSnapshot(activeSnapshot, id);
      if (hit) list.push(hit.node);
    }
    return list;
  }, [selectedIds, activeSnapshot]);

  const { selectedNodeRoleMap, selectedFloatingRootCount } = useMemo(() => {
    const roleMap = new Map<string, MindMapNodeRole>();
    let floatingRoots = 0;
    if (!activeSnapshot || selectedIds.length === 0) {
      return { selectedNodeRoleMap: roleMap, selectedFloatingRootCount: 0 };
    }
    for (const id of selectedIds) {
      const hit = findNodeInSnapshot(activeSnapshot, id);
      if (!hit) continue;
      const isFloatingRoot = hit.scope === 'floating' && hit.isTreeRoot;
      if (isFloatingRoot) floatingRoots += 1;
      roleMap.set(
        id,
        getNodeRole({
          depth: hit.isTreeRoot ? 0 : hit.parent?.isRoot ? 1 : 2,
          isRoot: hit.scope === 'root' && hit.isTreeRoot,
          isFloatingRoot,
          isSummaryTopic: hit.isSummaryTopic,
        })
      );
    }
    return { selectedNodeRoleMap: roleMap, selectedFloatingRootCount: floatingRoots };
  }, [selectedIds, activeSnapshot]);

  const selectedSummaryObj = useMemo(() => {
    if (!selectedSummaryRef || !activeSnapshot) return null;
    const hit = findNodeInSnapshot(activeSnapshot, selectedSummaryRef.hostNodeId);
    const summary = hit?.node.summaries?.find((s) => s.id === selectedSummaryRef.summaryId);
    return summary ? { hostNodeId: selectedSummaryRef.hostNodeId, summary } : null;
  }, [selectedSummaryRef, activeSnapshot]);

  const selectedNodeMeta = useMemo<SelectedNodeInspectorMeta | null>(() => {
    if (!selectedNode || !activeSnapshot || selectedIds.length !== 1) return null;
    const hit = findNodeInSnapshot(activeSnapshot, selectedNode.id);
    if (!hit) return null;
    const isFloatingRoot = hit.scope === 'floating' && hit.isTreeRoot;
    const role = getNodeRole({
      depth: hit.isTreeRoot ? 0 : hit.parent?.isRoot ? 1 : 2,
      isRoot: hit.scope === 'root' && hit.isTreeRoot,
      isFloatingRoot,
      isSummaryTopic: hit.isSummaryTopic,
    });
    let relatedSummary: { hostNodeId: string; summary: MindMapSummary } | null = null;
    if (hit.isSummaryTopic) {
      const walkFind = (n: MindMapNode): { hostNodeId: string; summary: MindMapSummary } | null => {
        const m = (n.summaries ?? []).find((s) => s.topic.id === selectedNode.id);
        if (m) return { hostNodeId: n.id, summary: m };
        for (const c of n.children ?? []) {
          const sub = walkFind(c);
          if (sub) return sub;
        }
        for (const s of n.summaries ?? []) {
          const sub = walkFind(s.topic);
          if (sub) return sub;
        }
        return null;
      };
      relatedSummary = walkFind(activeSnapshot.root);
      if (!relatedSummary) {
        for (const ft of activeSnapshot.floatingTopics) {
          relatedSummary = walkFind(ft.node);
          if (relatedSummary) break;
        }
      }
    }
    const activeNumberingEntry = numberingEntryMap.get(selectedNode.id);
    const activeNumberingOwnerConfig = activeNumberingEntry
      ? findNodeInSnapshot(activeSnapshot, activeNumberingEntry.ownerNodeId)?.node.numbering
      : undefined;
    return {
      role,
      siblingIds: findSiblingNodeIds(activeSnapshot, selectedNode.id),
      sameDepthIds: findSameDepthNodeIds(activeSnapshot, selectedNode.id),
      relatedSummary,
      parentId: hit.parent?.id ?? null,
      parentTitle: hit.parent?.title,
      parentNumbering: hit.parent?.numbering,
      childCount: selectedNode.children?.length ?? 0,
      activeNumberingOwnerId: activeNumberingEntry?.ownerNodeId ?? null,
      activeNumberingOwnerConfig,
    };
  }, [selectedNode, activeSnapshot, selectedIds.length, numberingEntryMap]);

  const selectedMultiNumberingMeta = useMemo<MultiSelectionNumberingMeta | null>(() => {
    if (!activeSnapshot || selectedIds.length < 2) return null;
    const parentMap = new Map<string, MindMapNode>();
    const inheritedOwnerMap = new Map<string, MindMapNode>();
    let allHaveParent = true;
    for (const id of selectedIds) {
      const hit = findNodeInSnapshot(activeSnapshot, id);
      if (!hit) continue;
      if (hit.parent) {
        parentMap.set(hit.parent.id, hit.parent);
      } else {
        allHaveParent = false;
      }
      const entry = numberingEntryMap.get(id);
      if (entry && entry.ownerNodeId !== hit.parent?.id) {
        const ownerHit = findNodeInSnapshot(activeSnapshot, entry.ownerNodeId);
        if (ownerHit?.node.numbering && ownerHit.node.numbering.pattern !== 'none') {
          inheritedOwnerMap.set(ownerHit.node.id, ownerHit.node);
        }
      }
    }
    return {
      parentNodes: Array.from(parentMap.values()),
      allHaveParent: allHaveParent && parentMap.size > 0,
      inheritedOwnerNodes: Array.from(inheritedOwnerMap.values()),
    };
  }, [selectedIds, activeSnapshot, numberingEntryMap]);

  const canGroupSelectionAsOverlay = useMemo(() => {
    if (!activeSnapshot || selectedIds.length < 2) return false;
    return groupContiguousSiblingRanges(activeSnapshot, selectedIds).length > 0;
  }, [activeSnapshot, selectedIds]);

  const selectedRelationship = useMemo(() => {
    if (!selectedRelationshipId || !activeSnapshot) return null;
    return activeSnapshot.relationships.find((r) => r.id === selectedRelationshipId) ?? null;
  }, [selectedRelationshipId, activeSnapshot]);

  const selectedBoundaryObj = useMemo(() => {
    if (!selectedBoundaryRef || !activeSnapshot) return null;
    const hit = findNodeInSnapshot(activeSnapshot, selectedBoundaryRef.hostNodeId);
    const boundary = hit?.node.boundaries?.find((b) => b.id === selectedBoundaryRef.boundaryId);
    return boundary ? { hostNodeId: selectedBoundaryRef.hostNodeId, boundary } : null;
  }, [selectedBoundaryRef, activeSnapshot]);

  const selectedZone = useMemo(() => {
    if (!selectedZoneId || !activeSnapshot) return null;
    return activeSnapshot.zones.find((z) => z.id === selectedZoneId) ?? null;
  }, [selectedZoneId, activeSnapshot]);

  const selectedCalloutObj = useMemo(() => {
    if (!selectedCalloutRef || !activeSnapshot) return null;
    const hit = findNodeInSnapshot(activeSnapshot, selectedCalloutRef.hostNodeId);
    const callout = hit?.node.callouts?.find((c) => c.id === selectedCalloutRef.calloutId);
    return callout ? { hostNodeId: selectedCalloutRef.hostNodeId, callout } : null;
  }, [selectedCalloutRef, activeSnapshot]);

  const allDocLabels = useMemo(() => {
    if (!activeSnapshot) return [];
    const set = new Set<string>();
    const walk = (n: MindMapNode) => {
      n.labels?.forEach((l) => set.add(l));
      n.children?.forEach(walk);
      n.summaries?.forEach((s) => walk(s.topic));
    };
    walk(activeSnapshot.root);
    activeSnapshot.floatingTopics.forEach((ft) => walk(ft.node));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [activeSnapshot]);

  // ==================== 快照式 Undo / Redo 与统一原子变更 ====================

  const pushUndoSnapshot = useCallback((doc: MindMapDocument) => {
    undoStackRef.current = [
      ...undoStackRef.current.slice(-MAX_UNDO + 1),
      createSnapshotFromDoc(doc),
    ];
    redoStackRef.current = [];
  }, []);

  const commitSnapshot = useCallback(
    (
      mutator: (snap: MindMapHistorySnapshot) => MindMapHistorySnapshot | null,
      recordUndo = true
    ) => {
      if (!activeDocId) return;
      setStorage((prev) => {
        const currentDoc = prev.documents.find((d) => d.id === activeDocId);
        if (!currentDoc) return prev;
        const baseSnap = createSnapshotFromDoc(currentDoc);
        const nextSnap = mutator(cloneValue(baseSnap));
        if (!nextSnap) return prev;
        if (recordUndo) {
          undoStackRef.current = [
            ...undoStackRef.current.slice(-MAX_UNDO + 1),
            baseSnap,
          ];
          redoStackRef.current = [];
        }
        return {
          ...prev,
          documents: prev.documents.map((d) => {
            if (d.id !== currentDoc.id) return d;
            const norm = normalizeDocumentSheets(d);
            const curSheet = getActiveSheet(norm);
            const nextSheet: MindMapSheet = {
              ...curSheet,
              root: nextSnap.root,
              relationships: nextSnap.relationships,
              floatingTopics: nextSnap.floatingTopics,
              zones: nextSnap.zones,
              rootOffset: nextSnap.rootOffset,
            };
            return {
              ...syncActiveSheetToDocFields(norm, nextSheet),
              updatedAt: Date.now(),
            };
          }),
        };
      });
    },
    [activeDocId]
  );

  const mutateNode = useCallback(
    (nodeId: string, updater: (node: MindMapNode, snap: MindMapHistorySnapshot) => void, recordUndo = true) => {
      commitSnapshot((snap) => {
        const hit = findNodeInSnapshot(snap, nodeId);
        if (!hit) return null;
        updater(hit.node, snap);
        return snap;
      }, recordUndo);
    },
    [commitSnapshot]
  );

  const handleUndo = useCallback(() => {
    if (!activeDocument || undoStackRef.current.length === 0) return;
    const prevSnap = undoStackRef.current.pop()!;
    redoStackRef.current.push(createSnapshotFromDoc(activeDocument));
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) => {
        if (d.id !== activeDocument.id) return d;
        const norm = normalizeDocumentSheets(d);
        const curSheet = getActiveSheet(norm);
        const nextSheet: MindMapSheet = {
          ...curSheet,
          root: prevSnap.root,
          relationships: prevSnap.relationships,
          floatingTopics: prevSnap.floatingTopics,
          zones: prevSnap.zones,
          rootOffset: prevSnap.rootOffset,
        };
        return {
          ...syncActiveSheetToDocFields(norm, nextSheet),
          updatedAt: Date.now(),
        };
      }),
    }));
  }, [activeDocument]);

  const handleRedo = useCallback(() => {
    if (!activeDocument || redoStackRef.current.length === 0) return;
    const nextSnap = redoStackRef.current.pop()!;
    undoStackRef.current.push(createSnapshotFromDoc(activeDocument));
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) => {
        if (d.id !== activeDocument.id) return d;
        const norm = normalizeDocumentSheets(d);
        const curSheet = getActiveSheet(norm);
        const nextSheet: MindMapSheet = {
          ...curSheet,
          root: nextSnap.root,
          relationships: nextSnap.relationships,
          floatingTopics: nextSnap.floatingTopics,
          zones: nextSnap.zones,
          rootOffset: nextSnap.rootOffset,
        };
        return {
          ...syncActiveSheetToDocFields(norm, nextSheet),
          updatedAt: Date.now(),
        };
      }),
    }));
  }, [activeDocument]);

  // ==================== 分区与导图文档 CRUD ====================

  const handleSelectPartition = useCallback((partitionId: string) => {
    setStorage((prev) => ({ ...prev, activePartitionId: partitionId }));
  }, []);

  const handleCreatePartition = useCallback((name: string) => {
    const newPartitionId = uid('part');
    setStorage((prev) => ({
      ...prev,
      partitions: [...prev.partitions, { id: newPartitionId, name, createdAt: Date.now() }],
      activePartitionId: newPartitionId,
    }));
  }, []);

  const handleRenamePartition = useCallback((id: string, newName: string) => {
    setStorage((prev) => ({
      ...prev,
      partitions: prev.partitions.map((p) => (p.id === id ? { ...p, name: newName } : p)),
    }));
  }, []);

  const handleDeletePartition = useCallback((id: string) => {
    setStorage((prev) => {
      if (id === DEFAULT_PARTITION_ID) return prev;
      const targetDefault =
        prev.partitions.find((p) => p.id === DEFAULT_PARTITION_ID)?.id || prev.partitions[0].id;
      return {
        ...prev,
        partitions: prev.partitions.filter((p) => p.id !== id),
        documents: prev.documents.map((doc) =>
          doc.partitionId === id ? { ...doc, partitionId: targetDefault } : doc
        ),
        activePartitionId:
          prev.activePartitionId === id ? targetDefault : prev.activePartitionId,
      };
    });
  }, []);

  const requestCenterOnCentral = useCallback((resetZoom = true) => {
    if (resetZoom) {
      setZoom(DEFAULT_MINDMAP_VIEWPORT_POLICY.defaultZoom);
    }
    pendingCenterRef.current = true;
    setCenterRequestSeq((prev) => prev + 1);
  }, []);

  const applyPendingCenterOnCentral = useCallback(
    (
      result: MindMapLayoutResult | null,
      vpWidth: number,
      vpHeight: number,
      targetRootId?: string
    ): boolean => {
      if (!pendingCenterRef.current) return false;
      if (pendingFocusNodeIdRef.current) {
        pendingCenterRef.current = false;
        return false;
      }
      if (!result || result.layouts.length === 0 || vpWidth <= 0 || vpHeight <= 0) {
        return false;
      }
      const centralLayout = targetRootId
        ? result.layouts.find((l) => l.node.id === targetRootId && !l.isFloatingRoot)
        : result.layouts.find((l) => l.depth === 0 && !l.isFloatingRoot);
      if (!centralLayout) return false;
      pendingCenterRef.current = false;
      const targetZoom = DEFAULT_MINDMAP_VIEWPORT_POLICY.defaultZoom;
      setZoom(targetZoom);
      setPan(
        computeCenterViewportOnRect({
          rect: {
            x: centralLayout.x,
            y: centralLayout.y,
            width: centralLayout.width,
            height: centralLayout.height,
          },
          viewport: { width: vpWidth, height: vpHeight },
          zoom: targetZoom,
          policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
        })
      );
      return true;
    },
    []
  );

  const handleCreateDocument = useCallback(
    (partitionId: string) => {
      const now = Date.now();
      const newDocId = uid('doc');
      const targetPartitionId =
        partitionId && partitionId !== RECYCLE_BIN_PARTITION_ID
          ? partitionId
          : storage.activePartitionId !== RECYCLE_BIN_PARTITION_ID
          ? storage.activePartitionId
          : DEFAULT_PARTITION_ID;

      const defaultSheet = createDefaultMindMapSheet('画布 1', cloneValue(INITIAL_MINDMAP));
      const newDoc: MindMapDocument = syncActiveSheetToDocFields(
        {
          id: newDocId,
          partitionId: targetPartitionId,
          title: '未命名导图',
          root: defaultSheet.root,
          sheets: [defaultSheet],
          activeSheetId: defaultSheet.id,
          relationships: [],
          floatingTopics: [],
          zones: [],
          createdAt: now,
          updatedAt: now,
        },
        defaultSheet
      );

      setStorage((prev) => ({
        ...prev,
        documents: [newDoc, ...prev.documents],
        activeDocumentId: newDocId,
        activePartitionId: targetPartitionId,
      }));

      setActiveDocId(newDocId);
      selectOnlyNodes([newDoc.root.id]);
      setEditingId(null);
      setRelationshipCreation(null);
      layoutResultRef.current = null;
      requestCenterOnCentral();
      setCurrentView('canvas');
      undoStackRef.current = [];
      redoStackRef.current = [];
    },
    [storage.activePartitionId, selectOnlyNodes, requestCenterOnCentral]
  );

  const handleOpenDocument = useCallback(
    (docId: string) => {
      const doc = storage.documents.find((d) => d.id === docId);
      if (!doc) return;
      setActiveDocId(docId);
      selectOnlyNodes([doc.root.id]);
      setEditingId(null);
      setRelationshipCreation(null);
      layoutResultRef.current = null;
      requestCenterOnCentral();
      setCurrentView('canvas');
      undoStackRef.current = [];
      redoStackRef.current = [];
    },
    [storage.documents, selectOnlyNodes, requestCenterOnCentral]
  );

  const handleRenameDocument = useCallback((id: string, newTitle: string) => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === id ? { ...d, title: newTitle, updatedAt: Date.now() } : d
      ),
    }));
  }, []);

  const handleSoftDeleteDocument = useCallback(
    (id: string) => {
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === id ? { ...d, isDeleted: true, deletedAt: Date.now() } : d
        ),
        activeDocumentId: prev.activeDocumentId === id ? null : prev.activeDocumentId,
      }));
      if (activeDocId === id) {
        setActiveDocId(null);
        setCurrentView('partitions');
      }
    },
    [activeDocId]
  );

  const handleRestoreDocument = useCallback((id: string) => {
    setStorage((prev) => {
      const defaultPartId =
        prev.partitions.find((p) => p.id === DEFAULT_PARTITION_ID)?.id ||
        prev.partitions[0]?.id ||
        DEFAULT_PARTITION_ID;
      return {
        ...prev,
        documents: prev.documents.map((d) => {
          if (d.id !== id) return d;
          const partitionExists = prev.partitions.some((p) => p.id === d.partitionId);
          return {
            ...d,
            isDeleted: false,
            deletedAt: undefined,
            partitionId: partitionExists ? d.partitionId : defaultPartId,
            updatedAt: Date.now(),
          };
        }),
      };
    });
  }, []);

  const handlePermanentDeleteDocument = useCallback((id: string) => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.filter((d) => d.id !== id),
      activeDocumentId: prev.activeDocumentId === id ? null : prev.activeDocumentId,
    }));
  }, []);

  const handleEmptyRecycleBin = useCallback(() => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.filter((d) => !d.isDeleted),
    }));
  }, []);

  const handleMoveDocumentPartition = useCallback((docId: string, targetPartitionId: string) => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === docId ? { ...d, partitionId: targetPartitionId, updatedAt: Date.now() } : d
      ),
    }));
  }, []);

  const handleBackToPartitions = useCallback(() => {
    void synergyFlushRef.current?.();
    if (activeDocId) {
      setStorage((prev) => {
        const updated = {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === activeDocId ? { ...d, updatedAt: Date.now() } : d
          ),
        };
        saveMindMapStorage(updated);
        return updated;
      });
    }
    setCurrentView('partitions');
    setActiveDocId(null);
    setRelationshipCreation(null);
  }, [activeDocId]);

  // ==================== 节点树与结构元素编辑 ====================

  const addChildToNode = useCallback(
    (targetId: string) => {
      if (!activeDocument) return;
      const newChildId = uid('node');
      const newChild: MindMapNode = { id: newChildId, title: '新子分支', children: [] };
      mutateNode(targetId, (node) => {
        if (!node.children) node.children = [];
        node.children.push(newChild);
        node.collapsed = false;
      });
      selectOnlyNodes([newChildId]);
      setEditSelectionMode('select-all');
      setEditingSeed(null);
      setEditingId(newChildId);
    },
    [activeDocument, mutateNode, selectOnlyNodes]
  );

  const handleAddChild = useCallback(() => {
    if (!activeDocument) return;
    addChildToNode(selectedId || activeDocument.root.id);
  }, [activeDocument, selectedId, addChildToNode]);

  const handleAddSibling = useCallback(() => {
    if (!activeDocument || !activeSnapshot) return;
    if (!selectedId) {
      handleAddChild();
      return;
    }
    const hit = findNodeInSnapshot(activeSnapshot, selectedId);
    if (!hit || hit.isTreeRoot || hit.isSummaryTopic || !hit.parent) {
      handleAddChild();
      return;
    }
    const newSiblingId = uid('node');
    const newSibling: MindMapNode = { id: newSiblingId, title: '新同级分支', children: [] };
    mutateNode(hit.parent.id, (parentNode) => {
      if (!parentNode.children) parentNode.children = [];
      const idx = parentNode.children.findIndex((c) => c.id === selectedId);
      parentNode.children.splice(idx + 1, 0, newSibling);
    });
    selectOnlyNodes([newSiblingId]);
    setEditSelectionMode('select-all');
    setEditingSeed(null);
    setEditingId(newSiblingId);
  }, [activeDocument, activeSnapshot, selectedId, handleAddChild, mutateNode, selectOnlyNodes]);

  const executeNodeDeletion = useCallback(
    (nodeIds: string[]) => {
      if (!activeDocument || nodeIds.length === 0) return;
      const baseSnap = createSnapshotFromDoc(activeDocument);
      const res = applyDeleteNodes(baseSnap, nodeIds);
      if (!res.ok) return;
      pushUndoSnapshot(activeDocument);
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => {
          if (d.id !== activeDocument.id) return d;
          const norm = normalizeDocumentSheets(d);
          const curSheet = getActiveSheet(norm);
          const nextSheet: MindMapSheet = {
            ...curSheet,
            root: res.value.snapshot.root,
            relationships: res.value.snapshot.relationships,
            floatingTopics: res.value.snapshot.floatingTopics,
            zones: res.value.snapshot.zones,
          };
          return {
            ...syncActiveSheetToDocFields(norm, nextSheet),
            updatedAt: Date.now(),
          };
        }),
      }));
      selectOnlyNodes([res.value.nextSelectedId]);
      setEditingId(null);
    },
    [activeDocument, pushUndoSnapshot, selectOnlyNodes]
  );

  const handleDeleteSelection = useCallback(() => {
    if (!activeDocument) return;

    if (selectedRelationshipId) {
      commitSnapshot((snap) => ({
        ...snap,
        relationships: snap.relationships.filter((r) => r.id !== selectedRelationshipId),
      }));
      setSelectedRelationshipId(null);
      return;
    }

    if (selectedBoundaryRef) {
      mutateNode(selectedBoundaryRef.hostNodeId, (node) => {
        node.boundaries = (node.boundaries ?? []).filter(
          (b) => b.id !== selectedBoundaryRef.boundaryId
        );
      });
      setSelectedBoundaryRef(null);
      return;
    }

    if (selectedZoneId) {
      commitSnapshot((snap) => ({
        ...snap,
        zones: snap.zones.filter((z) => z.id !== selectedZoneId),
      }));
      setSelectedZoneId(null);
      return;
    }

    if (selectedCalloutRef) {
      mutateNode(selectedCalloutRef.hostNodeId, (node) => {
        node.callouts = (node.callouts ?? []).filter(
          (c) => c.id !== selectedCalloutRef.calloutId
        );
      });
      setSelectedCalloutRef(null);
      return;
    }

    if (selectedSummaryRef) {
      const hostHit = activeSnapshot
        ? findNodeInSnapshot(activeSnapshot, selectedSummaryRef.hostNodeId)
        : null;
      const summaryTopicId = hostHit?.node.summaries?.find(
        (s) => s.id === selectedSummaryRef.summaryId
      )?.topic.id;
      if (summaryTopicId && synergyDeleteGuardRef.current) {
        synergyDeleteGuardRef.current([summaryTopicId]);
        return;
      }
      mutateNode(selectedSummaryRef.hostNodeId, (node) => {
        node.summaries = (node.summaries ?? []).filter(
          (s) => s.id !== selectedSummaryRef.summaryId
        );
      });
      setSelectedSummaryRef(null);
      return;
    }

    if (selectedIds.length === 0) return;
    if (synergyDeleteGuardRef.current) {
      synergyDeleteGuardRef.current(selectedIds);
    } else {
      executeNodeDeletion(selectedIds);
    }
  }, [
    activeDocument,
    selectedRelationshipId,
    selectedBoundaryRef,
    selectedZoneId,
    selectedCalloutRef,
    selectedSummaryRef,
    selectedIds,
    commitSnapshot,
    mutateNode,
    executeNodeDeletion,
    activeSnapshot,
  ]);

  const handleUpdateTitle = useCallback(
    (id: string, newTitle: string) => {
      if (!activeDocument) return;
      setStorage((prev) => {
        const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
        if (!currentDoc) return prev;
        const baseSnap = createSnapshotFromDoc(currentDoc);
        const nextSnap = cloneValue(baseSnap);
        const hit = findNodeInSnapshot(nextSnap, id);
        if (!hit) return prev;
        if (hit.node.title !== newTitle) {
          undoStackRef.current = [
            ...undoStackRef.current.slice(-MAX_UNDO + 1),
            baseSnap,
          ];
          redoStackRef.current = [];
        }
        hit.node.title = newTitle;
        const updatedTitle =
          id === nextSnap.root.id && currentDoc.title === '未命名导图'
            ? newTitle
            : currentDoc.title;
        return {
          ...prev,
          documents: prev.documents.map((d) => {
            if (d.id !== currentDoc.id) return d;
            const norm = normalizeDocumentSheets(d);
            const curSheet = getActiveSheet(norm);
            const nextSheet: MindMapSheet = {
              ...curSheet,
              root: nextSnap.root,
              floatingTopics: nextSnap.floatingTopics,
            };
            return {
              ...syncActiveSheetToDocFields(norm, nextSheet),
              title: updatedTitle,
              updatedAt: Date.now(),
            };
          }),
        };
      });
      synergyTitleSyncRef.current?.(id, newTitle);
      setEditingId(null);
      setEditingSeed(null);
      setEditSelectionMode('end');
    },
    [activeDocument]
  );

  // 导图-文档双向协同 Hook（L4 状态编排：链接加载、懒建文档、双向标题同步、删前确认防误删、分屏比例持久化）
  const docSynergy = useMindMapDocSynergy({
    activeDocument,
    activeSheet,
    activeSnapshot,
    selectedNode,
    onUpdateMindMapNodeTitle: handleUpdateTitle,
    onExecuteNodeDeletion: executeNodeDeletion,
  });
  synergyFlushRef.current = docSynergy.flushActiveDoc;
  synergyTitleSyncRef.current = docSynergy.syncTitleFromMindMap;
  synergyDeleteGuardRef.current = docSynergy.requestGuardedNodeDeletion;

  const splitLayout = useMemo(
    () =>
      computeSplitPaneLayout({
        containerWidth: stageWidth,
        preferredMapRatio: docSynergy.splitMapRatio,
        minMapPx: 360,
        minDocPx: 380,
        dividerPx: 8,
      }),
    [stageWidth, docSynergy.splitMapRatio]
  );

  const switchViewMode = useCallback(
    (nextMode: MindMapViewMode) => {
      if (nextMode === viewMode) return;
      void docSynergy.flushActiveDoc();
      if (nextMode === 'split') {
        setIsOutlineOpen(false);
        setRightPanelMode('closed');
        if (!selectedId && activeSnapshot) {
          selectOnlyNodes([activeSnapshot.root.id]);
        }
      } else if (nextMode === 'doc') {
        setIsOutlineOpen(true);
        setRightPanelMode('closed');
        if (!selectedId && activeSnapshot) {
          selectOnlyNodes([activeSnapshot.root.id]);
        }
      }
      setViewMode(nextMode);
    },
    [viewMode, docSynergy, selectedId, activeSnapshot, selectOnlyNodes]
  );

  const openNodeInDocSplit = useCallback(
    (nodeId: string) => {
      void docSynergy.flushActiveDoc();
      selectOnlyNodes([nodeId]);
      setEditingId(null);
      setContextMenuTarget(null);
      if (viewMode === 'map' || viewMode === 'outliner' || viewMode === 'gantt') {
        setIsOutlineOpen(false);
        setRightPanelMode('closed');
        setViewMode('split');
      }
    },
    [docSynergy, selectOnlyNodes, viewMode]
  );

  const startSplitDividerDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const containerEl = stageContainerRef.current;
      if (!containerEl) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = containerEl.getBoundingClientRect();
      if (rect.width <= 0) return;

      setIsSplitDragging(true);
      const prevCursor = document.body.style.cursor;
      document.body.style.cursor = 'col-resize';

      const onMove = (ev: PointerEvent) => {
        const relX = ev.clientX - rect.left;
        docSynergy.setSplitMapRatio(relX / rect.width);
      };
      const onUp = () => {
        setIsSplitDragging(false);
        document.body.style.cursor = prevCursor;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [docSynergy]
  );

  const nudgeSplitDividerKey = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        docSynergy.setSplitMapRatio(docSynergy.splitMapRatio - 0.04);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        docSynergy.setSplitMapRatio(docSynergy.splitMapRatio + 0.04);
      } else if (e.key === 'Home') {
        e.preventDefault();
        docSynergy.resetSplitMapRatio();
      }
    },
    [docSynergy]
  );

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
    setEditingSeed(null);
    setEditSelectionMode('end');
  }, []);

  const handleToggleCollapse = useCallback(
    (nodeId: string) => {
      if (!activeSnapshot) return;
      const hit = findNodeInSnapshot(activeSnapshot, nodeId);
      if (!hit || hit.node.isRoot) return;
      mutateNode(nodeId, (n) => {
        n.collapsed = !n.collapsed;
      });
    },
    [activeSnapshot, mutateNode]
  );

  const handleCollapseAll = useCallback(() => {
    commitSnapshot((snap) => ({
      ...snap,
      root: setAllCollapsed(snap.root, true),
      floatingTopics: snap.floatingTopics.map((ft) => ({
        ...ft,
        node: { ...setAllCollapsed(ft.node, true), collapsed: false },
      })),
    }));
  }, [commitSnapshot]);

  const handleExpandAll = useCallback(() => {
    commitSnapshot((snap) => ({
      ...snap,
      root: setAllCollapsed(snap.root, false),
      floatingTopics: snap.floatingTopics.map((ft) => ({
        ...ft,
        node: setAllCollapsed(ft.node, false),
      })),
    }));
  }, [commitSnapshot]);

  const handleMoveNode = useCallback(
    (delta: -1 | 1) => {
      if (!activeSnapshot || !selectedId) return;
      const found = findNodeInSnapshot(activeSnapshot, selectedId);
      if (!found || !found.parent || !found.parent.children || found.isTreeRoot || found.isSummaryTopic) {
        return;
      }
      const parentId = found.parent.id;
      mutateNode(parentId, (parentNode) => {
        if (!parentNode.children) return;
        const i = parentNode.children.findIndex((c) => c.id === selectedId);
        const j = i + delta;
        if (i >= 0 && j >= 0 && j < parentNode.children.length) {
          [parentNode.children[i], parentNode.children[j]] = [
            parentNode.children[j],
            parentNode.children[i],
          ];
        }
      });
    },
    [activeSnapshot, selectedId, mutateNode]
  );

  const handleDuplicateNode = useCallback(() => {
    if (!activeSnapshot || !selectedId) return;
    const found = findNodeInSnapshot(activeSnapshot, selectedId);
    if (!found || found.isTreeRoot || found.isSummaryTopic || !found.parent) return;
    const clonedNode = deepCloneWithNewIds(found.node);
    mutateNode(found.parent.id, (parentNode) => {
      if (!parentNode.children) parentNode.children = [];
      const idx = parentNode.children.findIndex((c) => c.id === selectedId);
      parentNode.children.splice(idx + 1, 0, clonedNode);
    });
    selectOnlyNodes([clonedNode.id]);
  }, [activeSnapshot, selectedId, mutateNode, selectOnlyNodes]);

  // ==================== Xmind 逆向新增能力处理器 ====================

  const handleStartOrCreateRelationship = useCallback(() => {
    if (!activeSnapshot) return;
    if (selectedIds.length === 2) {
      const res = applyCreateRelationship(
        activeSnapshot,
        selectedIds[0],
        selectedIds[1],
        'curve'
      );
      if (!res.ok) return;
      commitSnapshot(() => res.value.snapshot);
      clearNodeSelection();
      clearSecondarySelections();
      setSelectedRelationshipId(res.value.relationship.id);
      setRelationshipCreation(null);
      return;
    }
    if (selectedIds.length === 1) {
      setRelationshipCreation({ sourceId: selectedIds[0] });
      return;
    }
    if (selectedIds.length === 0) {
      setRelationshipCreation({ sourceId: null });
    }
  }, [activeSnapshot, selectedIds, commitSnapshot, clearNodeSelection, clearSecondarySelections]);

  const handleCompleteRelationshipCreation = useCallback(
    (targetNodeId?: string, canvasPos?: { x: number; y: number }, prefersStraight?: boolean) => {
      if (!relationshipCreation || !activeSnapshot) return;

      // 无起点先点击节点 -> 记录起点
      if (!relationshipCreation.sourceId && targetNodeId) {
        setRelationshipCreation({ sourceId: targetNodeId });
        selectOnlyNodes([targetNodeId]);
        return;
      }

      // 已有起点，点击目标节点 -> 生成连线
      if (relationshipCreation.sourceId && targetNodeId) {
        const res = applyCreateRelationship(
          activeSnapshot,
          relationshipCreation.sourceId,
          targetNodeId,
          prefersStraight ? 'straight' : 'curve'
        );
        setRelationshipCreation(null);
        if (!res.ok) return;
        commitSnapshot(() => res.value.snapshot);
        clearNodeSelection();
        clearSecondarySelections();
        setSelectedRelationshipId(res.value.relationship.id);
        return;
      }

      // 已有起点，点击画布空白 -> 自动生成自由主题并连接（对齐 Xmind `gz`）
      if (relationshipCreation.sourceId && !targetNodeId && canvasPos) {
        const newFloatNodeId = uid('flt-node');
        const newFloatWrapId = uid('flt');
        let createdRelId: string | null = null;
        commitSnapshot((snap) => {
          snap.floatingTopics.push({
            id: newFloatWrapId,
            x: Math.round(canvasPos.x),
            y: Math.round(canvasPos.y),
            node: { id: newFloatNodeId, title: '自由主题', children: [] },
          });
          const res = applyCreateRelationship(
            snap,
            relationshipCreation.sourceId!,
            newFloatNodeId,
            prefersStraight ? 'straight' : 'curve'
          );
          if (!res.ok) return snap;
          createdRelId = res.value.relationship.id;
          return res.value.snapshot;
        });
        setRelationshipCreation(null);
        if (createdRelId) {
          clearNodeSelection();
          clearSecondarySelections();
          setSelectedRelationshipId(createdRelId);
        } else {
          selectOnlyNodes([newFloatNodeId]);
        }
        return;
      }

      setRelationshipCreation(null);
    },
    [relationshipCreation, activeSnapshot, commitSnapshot, selectOnlyNodes, clearNodeSelection, clearSecondarySelections]
  );

  const summaryEligibleIds = useMemo(() => {
    if (!activeSnapshot || selectedIds.length === 0) return [];
    return selectedIds.filter((id) => {
      const hit = findNodeInSnapshot(activeSnapshot, id);
      return Boolean(hit && !hit.isTreeRoot && !hit.isSummaryTopic);
    });
  }, [activeSnapshot, selectedIds]);

  const handleInsertSummary = useCallback(() => {
    if (!activeSnapshot || summaryEligibleIds.length === 0) return;
    const res = applyInsertSummary(activeSnapshot, summaryEligibleIds);
    if (!res.ok) return;
    commitSnapshot(() => res.value.snapshot);
    const firstNewTopic = res.value.createdTopicIds[0];
    if (firstNewTopic) {
      selectOnlyNodes([firstNewTopic]);
      setEditSelectionMode('select-all');
      setEditingSeed(null);
      setEditingId(firstNewTopic);
    }
  }, [activeSnapshot, summaryEligibleIds, commitSnapshot, selectOnlyNodes]);

  const handleInsertBoundary = useCallback(() => {
    if (!activeSnapshot) return;
    const res = applyInsertBoundary(activeSnapshot, selectedIds);
    if (!res.ok) return;
    commitSnapshot(() => res.value.snapshot);
    const first = res.value.createdBoundaries[0];
    if (first) {
      clearNodeSelection();
      clearSecondarySelections();
      setSelectedBoundaryRef(first);
    }
  }, [activeSnapshot, selectedIds, commitSnapshot, clearNodeSelection, clearSecondarySelections]);

  const handleInsertSummaryForBoundary = useCallback(
    (hostNodeId: string, boundary: MindMapBoundary) => {
      if (!activeSnapshot || boundary.rangeType !== 'children') return;
      const hit = findNodeInSnapshot(activeSnapshot, hostNodeId);
      if (!hit) return;
      const children = hit.node.children ?? [];
      if (children.length === 0) return;
      const startIdx = Math.max(0, Math.min(boundary.rangeStart, children.length - 1));
      const endIdx = Math.max(startIdx, Math.min(boundary.rangeEnd, children.length - 1));
      const targetIds = children.slice(startIdx, endIdx + 1).map((c) => c.id);
      const res = applyInsertSummary(activeSnapshot, targetIds);
      if (!res.ok) return;
      commitSnapshot(() => res.value.snapshot);
      const firstNewTopic = res.value.createdTopicIds[0];
      if (firstNewTopic) {
        selectOnlyNodes([firstNewTopic]);
        setEditSelectionMode('select-all');
        setEditingSeed(null);
        setEditingId(firstNewTopic);
      }
    },
    [activeSnapshot, commitSnapshot, selectOnlyNodes]
  );

  const handleCreateFloatingTopic = useCallback(
    (canvasX?: number, canvasY?: number) => {
      const newNodeId = uid('flt-node');
      const wrapId = uid('flt');
      let targetX =
        canvasX ??
        (viewportSize.width > 0
          ? Math.round((viewportSize.width / 2 - pan.x) / zoom)
          : 420);
      let targetY =
        canvasY ??
        (viewportSize.height > 0
          ? Math.round((viewportSize.height / 2 - pan.y) / zoom)
          : 260);

      // 无指定坐标连续插入时自动阶梯错开，并避开已折叠分区框，防止新建自由主题被重叠或吞没隐藏
      if (canvasX === undefined && canvasY === undefined && activeSnapshot) {
        const foldedZones = activeSnapshot.zones.filter((z) => z.folded);
        for (let step = 0; step < 16; step++) {
          const hitFolded = foldedZones.find((z) =>
            isRectInsideZone({ x: targetX, y: targetY, width: 120, height: 36 }, z)
          );
          if (hitFolded) {
            targetY = Math.round(hitFolded.y + hitFolded.height + 28);
            continue;
          }
          const occupied = activeSnapshot.floatingTopics.some(
            (f) => Math.abs(f.x - targetX) < 32 && Math.abs(f.y - targetY) < 26
          );
          if (!occupied) break;
          targetX += 38;
          targetY += 32;
        }
      }

      commitSnapshot((snap) => {
        snap.floatingTopics.push({
          id: wrapId,
          x: targetX,
          y: targetY,
          node: { id: newNodeId, title: '自由主题', children: [] },
        });
        return snap;
      });
      selectOnlyNodes([newNodeId]);
      setEditSelectionMode('select-all');
      setEditingSeed(null);
      setEditingId(newNodeId);
      return newNodeId;
    },
    [activeSnapshot, viewportSize, pan, zoom, commitSnapshot, selectOnlyNodes]
  );

  const commitDocPositionMove = useCallback(
    (
      buildPrevSnap: ((snap: MindMapHistorySnapshot) => void) | null,
      patchDoc: (doc: MindMapDocument) => Partial<MindMapDocument>
    ) => {
      if (!activeDocId) return;
      setStorage((prev) => {
        const currentDoc = prev.documents.find((d) => d.id === activeDocId);
        if (!currentDoc) return prev;
        if (buildPrevSnap) {
          const snap = createSnapshotFromDoc(currentDoc);
          buildPrevSnap(snap);
          undoStackRef.current = [...undoStackRef.current.slice(-MAX_UNDO + 1), snap];
          redoStackRef.current = [];
        }
        return {
          ...prev,
          documents: prev.documents.map((d) => {
            if (d.id !== currentDoc.id) return d;
            const norm = normalizeDocumentSheets(d);
            const curSheet = getActiveSheet(norm);
            const patch = patchDoc(norm);
            const nextSheet: MindMapSheet = {
              ...curSheet,
              ...(patch.floatingTopics !== undefined ? { floatingTopics: patch.floatingTopics } : {}),
              ...(patch.rootOffset !== undefined ? { rootOffset: patch.rootOffset } : {}),
            };
            return {
              ...syncActiveSheetToDocFields(norm, nextSheet),
              updatedAt: Date.now(),
            };
          }),
        };
      });
    },
    [activeDocId]
  );

  const handleMoveFloatingTopic = useCallback(
    (floatingId: string, x: number, y: number, commitPrevPos?: { x: number; y: number }) => {
      const shouldUndo = Boolean(commitPrevPos && (commitPrevPos.x !== x || commitPrevPos.y !== y));
      commitDocPositionMove(
        shouldUndo && commitPrevPos
          ? (snap) => {
              snap.floatingTopics = snap.floatingTopics.map((f) =>
                f.id === floatingId ? { ...f, x: commitPrevPos.x, y: commitPrevPos.y } : f
              );
            }
          : null,
        (doc) => ({
          floatingTopics: (doc.floatingTopics ?? []).map((f) =>
            f.id === floatingId ? { ...f, x, y } : f
          ),
        })
      );
    },
    [commitDocPositionMove]
  );

  const handleMoveMainTree = useCallback(
    (offset: { x: number; y: number }, commitPrevOffset?: { x: number; y: number }) => {
      const shouldUndo = Boolean(
        commitPrevOffset &&
          (commitPrevOffset.x !== offset.x || commitPrevOffset.y !== offset.y)
      );
      commitDocPositionMove(
        shouldUndo && commitPrevOffset
          ? (snap) => {
              snap.rootOffset = { ...commitPrevOffset };
            }
          : null,
        () => ({ rootOffset: { ...offset } })
      );
    },
    [commitDocPositionMove]
  );

  const handleAddCallout = useCallback(() => {
    if (!selectedId) return;
    const newId = uid('cal');
    mutateNode(selectedId, (node) => {
      if (!node.callouts) node.callouts = [];
      node.callouts.push({ id: newId, title: '标注' });
    });
    clearNodeSelection();
    clearSecondarySelections();
    setSelectedCalloutRef({ hostNodeId: selectedId, calloutId: newId });
    setAutoEditCalloutKey({ id: newId, seq: Date.now() });
  }, [selectedId, mutateNode, clearNodeSelection, clearSecondarySelections]);

  const handleUpdateCallout = useCallback(
    (hostNodeId: string, calloutId: string, patch: Partial<MindMapCallout>) => {
      mutateNode(hostNodeId, (node) => {
        node.callouts = (node.callouts ?? []).map((c) =>
          c.id === calloutId ? { ...c, ...patch } : c
        );
      });
    },
    [mutateNode]
  );

  const handleMoveZoneWithEnclosed = useCallback(
    (zoneId: string, dx: number, dy: number, moveEnclosed: boolean) => {
      if (dx === 0 && dy === 0) return;
      commitSnapshot((snap) => {
        const z = snap.zones.find((item) => item.id === zoneId);
        if (!z) return null;
        const origX = z.x;
        const origY = z.y;
        const origW = z.width;
        const origH = z.height;
        z.x += dx;
        z.y += dy;
        if (moveEnclosed) {
          snap.floatingTopics = snap.floatingTopics.map((ft) => {
            const cx = ft.x + 56;
            const cy = ft.y + 18;
            if (cx >= origX && cx <= origX + origW && cy >= origY && cy <= origY + origH) {
              return { ...ft, x: ft.x + dx, y: ft.y + dy };
            }
            return ft;
          });
        }
        return snap;
      });
    },
    [commitSnapshot]
  );

  const handleCreateZone = useCallback(
    (canvasX: number, canvasY: number) => {
      const zId = uid('zone');
      commitSnapshot((snap) => {
        snap.zones.push({
          id: zId,
          x: canvasX,
          y: canvasY,
          width: 280,
          height: 180,
          title: '分区',
          color: '#38BDF8',
        });
        return snap;
      });
      clearNodeSelection();
      clearSecondarySelections();
      setSelectedZoneId(zId);
    },
    [commitSnapshot, clearNodeSelection, clearSecondarySelections]
  );

  const handleToggleTodo = useCallback(
    (nodeId: string) => {
      mutateNode(nodeId, (node) => {
        if (!node.todo) {
          node.todo = { checked: false };
        } else {
          node.todo = { checked: !node.todo.checked };
        }
      });
    },
    [mutateNode]
  );

  const handleToggleTodoPresence = useCallback(
    (nodeId: string) => {
      mutateNode(nodeId, (node) => {
        if (node.todo) {
          node.todo = undefined;
        } else {
          node.todo = { checked: false };
        }
      });
    },
    [mutateNode]
  );

  const handleSetPriority = useCallback(
    (nodeId: string, p: 1 | 2 | 3 | 4 | 5 | 6 | 7) => {
      mutateNode(nodeId, (node) => {
        const cur = node.task ?? { status: 'todo', progress: 0 };
        node.task = {
          ...cur,
          priority: cur.priority === p ? undefined : p,
        };
      });
    },
    [mutateNode]
  );

  const handleUpdateTask = useCallback(
    (nodeId: string, task?: MindMapTask) => {
      mutateNode(nodeId, (node) => {
        node.task = task;
      });
    },
    [mutateNode]
  );

  const handleUpdateImage = useCallback(
    (nodeId: string, image?: MindMapNodeImage) => {
      mutateNode(nodeId, (node) => {
        node.image = image;
      });
    },
    [mutateNode]
  );

  const handleTriggerImagePicker = useCallback((nodeId: string) => {
    imageTargetNodeIdRef.current = nodeId;
    hiddenImageInputRef.current?.click();
  }, []);

  // ==================== 节点样式与元信息更新 ====================

  const handleUpdateNodeStyle = useCallback(
    (nodeId: string, patch: Partial<MindMapNodeStyle>) => {
      const recordUndo = !('fontSize' in patch);
      mutateNode(
        nodeId,
        (node) => {
          node.style = mergeNodeStylePatch(node.style, patch);
        },
        recordUndo
      );
    },
    [mutateNode]
  );

  const handleResetNodeStyle = useCallback(
    (nodeId: string) => {
      mutateNode(nodeId, (node) => {
        node.style = {};
      });
    },
    [mutateNode]
  );

  const handleBatchUpdateNodeStyle = useCallback(
    (nodeIds: string[], patch: Partial<MindMapNodeStyle>, replaceAll = false) => {
      if (nodeIds.length === 0) return;
      const recordUndo = !('fontSize' in patch);
      commitSnapshot(
        (snap) => applyBatchNodeStyle(snap, nodeIds, patch, replaceAll),
        recordUndo
      );
    },
    [commitSnapshot]
  );

  const handleResetBatchStyles = useCallback(
    (nodeIds: string[]) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => applyResetNodeStyles(snap, nodeIds));
    },
    [commitSnapshot]
  );

  const handleBatchUpdateNodeStructure = useCallback(
    (nodeIds: string[], structure?: MindMapStructureType) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        const next = applyBatchNodeStructure(snap, nodeIds, structure);
        return next === snap ? null : next;
      });
    },
    [commitSnapshot]
  );

  const handleBatchUpdateNodeNumbering = useCallback(
    (nodeIds: string[], update: BatchNumberingUpdate, recordUndo = true) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        const next = applyBatchNodeNumbering(snap, nodeIds, update);
        return next === snap ? null : next;
      }, recordUndo);
    },
    [commitSnapshot]
  );

  const handleBatchUpdateImage = useCallback(
    (nodeIds: string[], update: BatchImageUpdate) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        const next = applyBatchNodeImagePatch(snap, nodeIds, update);
        return next === snap ? null : next;
      });
    },
    [commitSnapshot]
  );

  const handleBatchToggleMarker = useCallback(
    (nodeIds: string[], markerId: string) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        const next = applyBatchToggleMarker(snap, nodeIds, markerId);
        return next === snap ? null : next;
      });
    },
    [commitSnapshot]
  );

  const handleBatchMutateLabels = useCallback(
    (nodeIds: string[], op: BatchLabelOp) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        const next = applyBatchMutateLabels(snap, nodeIds, op);
        return next === snap ? null : next;
      });
    },
    [commitSnapshot]
  );

  const handleBatchToggleTodoPresence = useCallback(
    (nodeIds: string[]) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        const next = applyBatchToggleTodo(snap, nodeIds);
        return next === snap ? null : next;
      });
    },
    [commitSnapshot]
  );

  const handleBatchToggleCollapse = useCallback(
    (nodeIds: string[]) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        const next = applyBatchToggleCollapse(snap, nodeIds);
        return next === snap ? null : next;
      });
    },
    [commitSnapshot]
  );

  const handleCopyStyle = useCallback(() => {
    if (!selectedNode) return;
    const role = selectedNodeMeta?.role ?? (selectedNode.isRoot ? 'central' : 'sub');
    const resolved = resolveEffectiveNodeStyle(selectedNode, {
      depth: role === 'central' ? 0 : role === 'main' ? 1 : 2,
      isRoot: role === 'central',
      isFloatingRoot: role === 'floating',
      isSummaryTopic: role === 'summary',
      globalFontFamily,
      cjkFontFamily,
      branchColor,
      themeProfile: activeThemeProfile,
    });
    setCopiedStyle(pickVisualStyle(selectedNode, resolved));
  }, [selectedNode, selectedNodeMeta, globalFontFamily, cjkFontFamily, branchColor, activeThemeProfile]);

  const handlePasteStyle = useCallback(() => {
    if (!copiedStyle || selectedIds.length === 0) return;
    commitSnapshot((snap) => applyBatchNodeStyle(snap, selectedIds, copiedStyle, true));
  }, [copiedStyle, selectedIds, commitSnapshot]);

  const handleSyncStyleToSiblings = useCallback(() => {
    if (!selectedNode || !selectedNodeMeta || selectedNodeMeta.siblingIds.length < 2) return;
    const role = selectedNodeMeta.role;
    const resolved = resolveEffectiveNodeStyle(selectedNode, {
      depth: role === 'central' ? 0 : role === 'main' ? 1 : 2,
      isRoot: role === 'central',
      isFloatingRoot: role === 'floating',
      isSummaryTopic: role === 'summary',
      globalFontFamily,
      cjkFontFamily,
      branchColor,
      themeProfile: activeThemeProfile,
    });
    const stylePack = pickVisualStyle(selectedNode, resolved);
    commitSnapshot((snap) =>
      applyBatchNodeStyle(snap, selectedNodeMeta.siblingIds, stylePack, true)
    );
  }, [selectedNode, selectedNodeMeta, globalFontFamily, cjkFontFamily, branchColor, activeThemeProfile, commitSnapshot]);

  const handleSyncStyleToSameDepth = useCallback(() => {
    if (!selectedNode || !selectedNodeMeta || selectedNodeMeta.sameDepthIds.length < 2) return;
    const role = selectedNodeMeta.role;
    const resolved = resolveEffectiveNodeStyle(selectedNode, {
      depth: role === 'central' ? 0 : role === 'main' ? 1 : 2,
      isRoot: role === 'central',
      isFloatingRoot: role === 'floating',
      isSummaryTopic: role === 'summary',
      globalFontFamily,
      cjkFontFamily,
      branchColor,
      themeProfile: activeThemeProfile,
    });
    const stylePack = pickVisualStyle(selectedNode, resolved);
    commitSnapshot((snap) =>
      applyBatchNodeStyle(snap, selectedNodeMeta.sameDepthIds, stylePack, true)
    );
  }, [selectedNode, selectedNodeMeta, globalFontFamily, cjkFontFamily, branchColor, activeThemeProfile, commitSnapshot]);

  const handleUpdateSummary = useCallback(
    (hostNodeId: string, summaryId: string, patch: Partial<MindMapSummary>) => {
      mutateNode(hostNodeId, (node) => {
        node.summaries = (node.summaries ?? []).map((s) =>
          s.id === summaryId ? { ...s, ...patch } : s
        );
      });
    },
    [mutateNode]
  );

  const handleDeleteSummary = useCallback(
    (hostNodeId: string, summaryId: string) => {
      mutateNode(hostNodeId, (node) => {
        node.summaries = (node.summaries ?? []).filter((s) => s.id !== summaryId);
      });
      setSelectedSummaryRef(null);
    },
    [mutateNode]
  );

  const handleApplyColorTheme = useCallback(
    (theme: MindMapColorThemePreset) => {
      updateActiveDocConfig({
        themeId: theme.id,
        rainbowBranch: theme.rainbowBranch,
        rainbowPaletteId: theme.rainbowPaletteId ?? (theme.rainbowBranch ? rainbowPaletteId : undefined),
        branchColor: theme.branchColor,
        canvasBg: theme.canvasBg,
        canvasBgColor: theme.canvasBgColor,
        ...(theme.branchStyle ? { branchStyle: theme.branchStyle } : {}),
        ...(theme.globalBranchLineWidth !== undefined
          ? { globalBranchLineWidth: theme.globalBranchLineWidth }
          : {}),
        ...(theme.taperedBranch !== undefined ? { taperedBranch: theme.taperedBranch } : {}),
        ...(theme.skeletonId ? { skeletonId: theme.skeletonId } : {}),
      });
    },
    [updateActiveDocConfig, rainbowPaletteId]
  );

  const handleSaveCustomTheme = useCallback(
    (label: string) => {
      const id = uid('custom');
      const newTheme: MindMapColorThemePreset = {
        id,
        label,
        surfaceMode: activeThemeProfile.surfaceMode,
        skeletonId,
        branchStyle,
        globalBranchLineWidth,
        taperedBranch,
        rainbowBranch,
        rainbowPaletteId,
        branchColor,
        canvasBg,
        canvasBgColor,
        swatches: [
          canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[activeThemeProfile.surfaceMode],
          branchColor || '#4F87FF',
          rainbowBranch ? '#FF6B6B' : '#38BDF8',
          activeThemeProfile.surfaceMode === 'light' ? '#1E293B' : '#F8FAFC',
        ],
      };
      setStorage((prev) => ({
        ...prev,
        customThemes: [...(prev.customThemes ?? []), newTheme],
      }));
    },
    [
      activeThemeProfile.surfaceMode,
      skeletonId,
      branchStyle,
      globalBranchLineWidth,
      taperedBranch,
      rainbowBranch,
      rainbowPaletteId,
      branchColor,
      canvasBg,
      canvasBgColor,
    ]
  );

  const handleUpsertCustomTheme = useCallback(
    (theme: MindMapColorThemePreset, opts: { applyImmediately: boolean; isUpdate: boolean }) => {
      setStorage((prev) => {
        const list = prev.customThemes ?? [];
        const exists = opts.isUpdate && list.some((t) => t.id === theme.id);
        return {
          ...prev,
          customThemes: exists
            ? list.map((t) => (t.id === theme.id ? theme : t))
            : [...list, theme],
        };
      });
      if (opts.applyImmediately) {
        handleApplyColorTheme(theme);
      }
      setThemeEditorState({ isOpen: false, editingTheme: null });
    },
    [handleApplyColorTheme]
  );

  const handleRenameCustomTheme = useCallback((targetThemeId: string, label: string) => {
    setStorage((prev) => ({
      ...prev,
      customThemes: (prev.customThemes ?? []).map((t) =>
        t.id === targetThemeId ? { ...t, label } : t
      ),
    }));
  }, []);

  const handleDuplicateCustomTheme = useCallback((targetThemeId: string) => {
    setStorage((prev) => {
      const list = prev.customThemes ?? [];
      const src = list.find((t) => t.id === targetThemeId);
      if (!src) return prev;
      const copy: MindMapColorThemePreset = {
        ...src,
        id: uid('custom'),
        label: `${src.label} 副本`,
        swatches: [...src.swatches],
        roleOverrides: src.roleOverrides ? JSON.parse(JSON.stringify(src.roleOverrides)) : undefined,
      };
      return { ...prev, customThemes: [...list, copy] };
    });
  }, []);

  const handleDeleteCustomTheme = useCallback((targetThemeId: string) => {
    setStorage((prev) => ({
      ...prev,
      customThemes: (prev.customThemes ?? []).filter((t) => t.id !== targetThemeId),
    }));
  }, []);

  const handleToggleMarker = useCallback(
    (nodeId: string, markerId: string) => {
      mutateNode(nodeId, (node) => {
        const cur = node.markers ?? [];
        node.markers = cur.includes(markerId)
          ? cur.filter((m) => m !== markerId)
          : [...cur, markerId];
      });
    },
    [mutateNode]
  );

  const handleUpdateNodeLink = useCallback(
    (nodeId: string, link: string) => {
      mutateNode(nodeId, (node) => {
        const clean = link.trim();
        node.link = clean.length > 0 ? link : undefined;
      });
    },
    [mutateNode]
  );

  const handleSaveNote = useCallback(
    (nodeId: string, note: string) => {
      mutateNode(nodeId, (node) => {
        node.note = note.trim().length > 0 ? note : undefined;
      });
    },
    [mutateNode]
  );

  const handleUpdateLabels = useCallback(
    (nodeId: string, labels: string[]) => {
      mutateNode(nodeId, (node) => {
        node.labels = labels.length > 0 ? labels : undefined;
      });
    },
    [mutateNode]
  );

  const handleUpdateTopicLink = useCallback(
    (nodeId: string, targetId?: string) => {
      mutateNode(nodeId, (node) => {
        node.topicLinkId = targetId || undefined;
      });
    },
    [mutateNode]
  );

  const handleUpdateEquation = useCallback(
    (nodeId: string, equation?: string) => {
      mutateNode(nodeId, (node) => {
        node.equation = equation || undefined;
      });
    },
    [mutateNode]
  );

  const handleUpdateAttachments = useCallback(
    (nodeId: string, attachments: MindMapAttachment[]) => {
      mutateNode(nodeId, (node) => {
        node.attachments = attachments.length > 0 ? attachments : undefined;
      });
    },
    [mutateNode]
  );

  const handleUpdateRelationship = useCallback(
    (id: string, patch: Partial<MindMapRelationship>) => {
      const recordUndo = !('controlOffset' in patch && Object.keys(patch).length === 1);
      commitSnapshot(
        (snap) => ({
          ...snap,
          relationships: snap.relationships.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        }),
        recordUndo
      );
    },
    [commitSnapshot]
  );

  const handleUpdateBoundary = useCallback(
    (hostNodeId: string, boundaryId: string, patch: Partial<MindMapBoundary>) => {
      mutateNode(hostNodeId, (node) => {
        node.boundaries = (node.boundaries ?? []).map((b) =>
          b.id === boundaryId ? { ...b, ...patch } : b
        );
      });
    },
    [mutateNode]
  );

  const handleUpdateZone = useCallback(
    (id: string, patch: Partial<MindMapZone>) => {
      const isContinuousDrag =
        'x' in patch || 'y' in patch || 'width' in patch || 'height' in patch;
      commitSnapshot(
        (snap) => ({
          ...snap,
          zones: snap.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)),
        }),
        !isContinuousDrag
      );
    },
    [commitSnapshot]
  );

  const handleOpenLink = useCallback((rawLink: string) => {
    const clean = rawLink.trim();
    if (!clean) return;
    import('@tauri-apps/plugin-shell')
      .then((mod) => mod.open(clean))
      .catch(() => {
        if (/^https?:\/\//i.test(clean)) {
          window.open(clean, '_blank', 'noopener,noreferrer');
        } else {
          navigator.clipboard?.writeText(clean).catch(() => {});
        }
      });
  }, []);

  const handleZoomChange = useCallback((newZoom: number, newPan?: { x: number; y: number }) => {
    setZoom(Number(Math.min(2.0, Math.max(0.35, newZoom)).toFixed(2)));
    if (newPan) setPan(snapViewportOffset(newPan, DEFAULT_MINDMAP_TRANSFORM_POLICY));
  }, []);

  // ==================== 多画布 (Multi-Sheet) 与 导入/导出 ====================

  const handleSelectSheet = useCallback(
    (sheetId: string) => {
      if (!activeDocId) return;
      const targetSheet = activeDocument?.sheets?.find((s) => s.id === sheetId);
      if (!targetSheet) return;
      const currentActiveSheetId = activeDocument?.activeSheetId ?? activeSheet?.id;
      if (sheetId === currentActiveSheetId) {
        setEditingId(null);
        setViewMode((prev) => (prev === 'split' || prev === 'doc' ? prev : 'map'));
        return;
      }
      void synergyFlushRef.current?.();
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((raw) => {
          if (raw.id !== activeDocId) return raw;
          const norm = normalizeDocumentSheets(raw);
          const target = (norm.sheets ?? []).find((s) => s.id === sheetId);
          if (!target) return norm;
          return syncActiveSheetToDocFields(norm, target);
        }),
      }));
      selectOnlyNodes([targetSheet.root.id]);
      setEditingId(null);
      setBranchFocusId(null);
      layoutResultRef.current = null;
      requestCenterOnCentral();
      setViewMode((prev) => (prev === 'split' || prev === 'doc' ? prev : 'map'));
      undoStackRef.current = [];
      redoStackRef.current = [];
    },
    [activeDocId, activeDocument, activeSheet?.id, selectOnlyNodes, requestCenterOnCentral]
  );

  const handleAddSheet = useCallback(() => {
    if (!activeDocId) return;
    const newId = uid('sheet');
    const nextIdx = (activeDocument?.sheets?.length ?? 1) + 1;
    const newRoot: MindMapNode = {
      ...cloneValue(INITIAL_MINDMAP),
      id: uid('root'),
      title: `中心主题 ${nextIdx}`,
      isRoot: true,
    };
    const newSheet: MindMapSheet = {
      id: newId,
      title: `画布 ${nextIdx}`,
      root: newRoot,
      relationships: [],
      floatingTopics: [],
      zones: [],
      layout: activeSheet?.layout ?? 'both',
      branchStyle: activeSheet?.branchStyle ?? 'curve',
      rainbowBranch: activeSheet?.rainbowBranch ?? true,
      rainbowPaletteId: activeSheet?.rainbowPaletteId ?? 'ocean',
      taperedBranch: activeSheet?.taperedBranch ?? true,
      branchColor: activeSheet?.branchColor ?? '#4F87FF',
      canvasBg: activeSheet?.canvasBg ?? 'dots',
    };
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((raw) => {
        if (raw.id !== activeDocId) return raw;
        const norm = normalizeDocumentSheets(raw);
        const withNew = { ...norm, sheets: [...(norm.sheets ?? []), newSheet] };
        return { ...syncActiveSheetToDocFields(withNew, newSheet), updatedAt: Date.now() };
      }),
    }));
    selectOnlyNodes([newRoot.id]);
    setEditingId(null);
    layoutResultRef.current = null;
    requestCenterOnCentral();
    undoStackRef.current = [];
    redoStackRef.current = [];
  }, [activeDocId, activeDocument, activeSheet, selectOnlyNodes, requestCenterOnCentral]);

  const handleRenameSheet = useCallback(
    (sheetId: string, title: string) => {
      if (!activeDocId) return;
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((raw) => {
          if (raw.id !== activeDocId) return raw;
          const norm = normalizeDocumentSheets(raw);
          const nextSheets = (norm.sheets ?? []).map((s) =>
            s.id === sheetId ? { ...s, title } : s
          );
          const cur = nextSheets.find((s) => s.id === norm.activeSheetId) ?? nextSheets[0];
          return {
            ...syncActiveSheetToDocFields({ ...norm, sheets: nextSheets }, cur),
            updatedAt: Date.now(),
          };
        }),
      }));
    },
    [activeDocId]
  );

  const handleDuplicateSheet = useCallback(
    (sheetId: string) => {
      if (!activeDocId || !activeDocument) return;
      const source = (activeDocument.sheets ?? []).find((s) => s.id === sheetId);
      if (!source) return;
      const clonedRoot = { ...deepCloneWithNewIds(source.root), isRoot: true };
      const dupSheet: MindMapSheet = {
        ...cloneValue(source),
        id: uid('sheet'),
        title: `${source.title} 副本`,
        root: clonedRoot,
        relationships: [],
      };
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((raw) => {
          if (raw.id !== activeDocId) return raw;
          const norm = normalizeDocumentSheets(raw);
          const withDup = { ...norm, sheets: [...(norm.sheets ?? []), dupSheet] };
          return { ...syncActiveSheetToDocFields(withDup, dupSheet), updatedAt: Date.now() };
        }),
      }));
      selectOnlyNodes([clonedRoot.id]);
      layoutResultRef.current = null;
      requestCenterOnCentral();
      undoStackRef.current = [];
      redoStackRef.current = [];
    },
    [activeDocId, activeDocument, selectOnlyNodes, requestCenterOnCentral]
  );

  const handleDeleteSheet = useCallback(
    (sheetId: string) => {
      if (!activeDocId) return;
      const curSheets = activeDocument?.sheets ?? [];
      if (curSheets.length <= 1 || !curSheets.some((s) => s.id === sheetId)) return;
      const isDeletingActive = (activeDocument?.activeSheetId ?? activeSheet?.id) === sheetId;
      if (isDeletingActive) {
        void synergyFlushRef.current?.();
      }
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((raw) => {
          if (raw.id !== activeDocId) return raw;
          const norm = normalizeDocumentSheets(raw);
          const curList = norm.sheets ?? [];
          if (curList.length <= 1) return norm;
          const nextSheets = curList.filter((s) => s.id !== sheetId);
          const nextActive =
            norm.activeSheetId === sheetId
              ? nextSheets[0]
              : nextSheets.find((s) => s.id === norm.activeSheetId) ?? nextSheets[0];
          return {
            ...syncActiveSheetToDocFields({ ...norm, sheets: nextSheets }, nextActive),
            updatedAt: Date.now(),
          };
        }),
      }));
      if (isDeletingActive) {
        layoutResultRef.current = null;
        requestCenterOnCentral();
        undoStackRef.current = [];
        redoStackRef.current = [];
      }
    },
    [activeDocId, activeDocument, activeSheet?.id, requestCenterOnCentral]
  );

  const handleNewSheetFromTopic = useCallback(() => {
    if (!activeDocId || !selectedNode || selectedNode.isRoot || !activeSheet) return;
    const clonedRoot = { ...deepCloneWithNewIds(selectedNode), isRoot: true };
    const newSheet: MindMapSheet = {
      id: uid('sheet'),
      title: selectedNode.title || '分支画布',
      root: clonedRoot,
      relationships: [],
      floatingTopics: [],
      zones: [],
      layout: selectedNode.structure ?? activeSheet.layout ?? 'both',
      branchStyle: activeSheet.branchStyle ?? 'curve',
      rainbowBranch: activeSheet.rainbowBranch ?? true,
      rainbowPaletteId: activeSheet.rainbowPaletteId ?? 'ocean',
      taperedBranch: activeSheet.taperedBranch ?? true,
      branchColor: activeSheet.branchColor ?? '#4F87FF',
      canvasBg: activeSheet.canvasBg ?? 'dots',
    };
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((raw) => {
        if (raw.id !== activeDocId) return raw;
        const norm = normalizeDocumentSheets(raw);
        const withNew = { ...norm, sheets: [...(norm.sheets ?? []), newSheet] };
        return { ...syncActiveSheetToDocFields(withNew, newSheet), updatedAt: Date.now() };
      }),
    }));
    selectOnlyNodes([clonedRoot.id]);
    layoutResultRef.current = null;
    requestCenterOnCentral();
    undoStackRef.current = [];
    redoStackRef.current = [];
  }, [activeDocId, selectedNode, activeSheet, selectOnlyNodes, requestCenterOnCentral]);

  const handleImportPayload = useCallback(
    (payload: ImportedMindMapPayload, replaceMode: 'new-doc' | 'replace-sheet') => {
      if (!payload.sheets || payload.sheets.length === 0) return;
      const firstSheet = payload.sheets[0];

      if (replaceMode === 'replace-sheet' && activeDocId && currentView === 'canvas') {
        setStorage((prev) => ({
          ...prev,
          documents: prev.documents.map((raw) => {
            if (raw.id !== activeDocId) return raw;
            const norm = normalizeDocumentSheets(raw);
            if (payload.sheets.length > 1) {
              const withAll = { ...norm, sheets: payload.sheets };
              return { ...syncActiveSheetToDocFields(withAll, firstSheet), updatedAt: Date.now() };
            }
            const nextSheets = (norm.sheets ?? []).map((s) =>
              s.id === norm.activeSheetId ? { ...firstSheet, id: s.id } : s
            );
            const activeUpdated =
              nextSheets.find((s) => s.id === norm.activeSheetId) ?? nextSheets[0];
            return {
              ...syncActiveSheetToDocFields({ ...norm, sheets: nextSheets }, activeUpdated),
              updatedAt: Date.now(),
            };
          }),
        }));
        selectOnlyNodes([firstSheet.root.id]);
        setEditingId(null);
        layoutResultRef.current = null;
        requestCenterOnCentral();
        undoStackRef.current = [];
        redoStackRef.current = [];
        return;
      }

      const now = Date.now();
      const newDocId = uid('doc');
      const targetPartitionId =
        storage.activePartitionId !== RECYCLE_BIN_PARTITION_ID
          ? storage.activePartitionId
          : DEFAULT_PARTITION_ID;
      const baseDoc: MindMapDocument = syncActiveSheetToDocFields(
        {
          id: newDocId,
          partitionId: targetPartitionId,
          title: payload.title || firstSheet.root.title || '导入导图',
          root: firstSheet.root,
          sheets: payload.sheets,
          activeSheetId: firstSheet.id,
          createdAt: now,
          updatedAt: now,
        },
        firstSheet
      );
      setStorage((prev) => ({
        ...prev,
        documents: [baseDoc, ...prev.documents],
        activeDocumentId: newDocId,
        activePartitionId: targetPartitionId,
      }));
      setActiveDocId(newDocId);
      selectOnlyNodes([firstSheet.root.id]);
      setEditingId(null);
      layoutResultRef.current = null;
      requestCenterOnCentral();
      setCurrentView('canvas');
      undoStackRef.current = [];
      redoStackRef.current = [];
    },
    [activeDocId, currentView, storage.activePartitionId, selectOnlyNodes, requestCenterOnCentral]
  );

  const handleCanvasFileDrop = useCallback(
    async (file: File) => {
      setIoNotice(null);
      const lower = file.name.toLowerCase();
      const baseName = file.name.replace(/\.[^.]+$/, '') || '导入导图';
      try {
        if (lower.endsWith('.xmind') || lower.endsWith('.zip')) {
          const res = await importXmindBytesToDocument(new Uint8Array(await file.arrayBuffer()), baseName);
          if (res.ok) {
            handleImportPayload(res.value, 'new-doc');
          } else {
            const msg =
              res.error === 'LEGACY_XMIND_8_XML_UNSUPPORTED'
                ? '旧版 Xmind 8 (XML) 暂不支持，请先在 Xmind 中另存为新版 .xmind'
                : `无法导入 ${file.name}：${res.error}`;
            setIoNotice({ kind: 'error', text: msg });
          }
          return;
        }
        const text = (await file.text()).replace(/^\uFEFF/, '');
        if (lower.endsWith('.opml') || lower.endsWith('.xml')) {
          const res = opmlToSheet(text);
          if (res.ok) {
            handleImportPayload({ title: res.value.title || baseName, sheets: [res.value] }, 'new-doc');
          } else {
            setIoNotice({ kind: 'error', text: `OPML 导入失败 (${file.name})：${res.error}` });
          }
        } else if (lower.endsWith('.json')) {
          const res = importDocumentFromJson(text);
          if (res.ok) {
            handleImportPayload(res.value, 'new-doc');
          } else {
            setIoNotice({ kind: 'error', text: `JSON 导入失败 (${file.name})：${res.error}` });
          }
        } else if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
          const root = markdownToTree(text);
          handleImportPayload(
            {
              title: root.title || baseName,
              sheets: [{ id: uid('sheet'), title: root.title || baseName, root, relationships: [], floatingTopics: [], zones: [], layout: 'right', branchStyle: 'curve' }],
            },
            'new-doc'
          );
        } else {
          setIoNotice({ kind: 'error', text: `不支持的导入文件类型：${file.name}` });
        }
      } catch (err) {
        setIoNotice({
          kind: 'error',
          text: `导入 ${file.name} 失败：${err instanceof Error ? err.message : '读取异常'}`,
        });
      }
    },
    [handleImportPayload]
  );

  // ==================== Wave 3: 结构增强 / 分级折展 / 替换 / 编号 ====================

  const handleInsertTopicBefore = useCallback(() => {
    if (!selectedId || !activeSnapshot) return;
    const res = applyInsertTopicBefore(activeSnapshot, selectedId);
    if (!res.ok) return;
    commitSnapshot(() => res.value.snapshot);
    selectOnlyNodes([res.value.createdNodeId]);
    setEditSelectionMode('select-all');
    setEditingSeed(null);
    setEditingId(res.value.createdNodeId);
  }, [selectedId, activeSnapshot, commitSnapshot, selectOnlyNodes]);

  const handleInsertParentTopic = useCallback(() => {
    if (selectedIds.length === 0 || !activeSnapshot) return;
    const res = applyInsertParentTopic(activeSnapshot, selectedIds);
    if (!res.ok) return;
    commitSnapshot(() => res.value.snapshot);
    selectOnlyNodes([res.value.createdNodeId]);
    setEditSelectionMode('select-all');
    setEditingSeed(null);
    setEditingId(res.value.createdNodeId);
  }, [selectedIds, activeSnapshot, commitSnapshot, selectOnlyNodes]);

  const handleKeepTextOnly = useCallback(() => {
    if (selectedIds.length === 0 || !activeSnapshot) return;
    const res = applyKeepTextOnly(activeSnapshot, selectedIds);
    if (!res.ok) return;
    commitSnapshot(() => res.value);
  }, [selectedIds, activeSnapshot, commitSnapshot]);

  const handleFoldToLevel = useCallback(
    (level: number) => {
      commitSnapshot((snap) => ({
        ...snap,
        root: foldTreeToLevel(snap.root, level),
      }));
    },
    [commitSnapshot]
  );

  const handleUpdateNodeNumbering = useCallback(
    (nodeId: string, numbering?: MindMapNumberingConfig, recordUndo = true) => {
      commitSnapshot((snap) => {
        const hit = findNodeInSnapshot(snap, nodeId);
        if (!hit) return null;
        const prev = hit.node.numbering;
        const normalizedNext =
          numbering && numbering.pattern !== 'none'
            ? { ...numbering, gap: clampNumberingGap(numbering.gap) }
            : undefined;
        if (!prev && !normalizedNext) return null;
        if (
          prev &&
          normalizedNext &&
          prev.pattern === normalizedNext.pattern &&
          Boolean(prev.tiered) === Boolean(normalizedNext.tiered) &&
          Boolean(prev.startsHere) === Boolean(normalizedNext.startsHere) &&
          prev.prefix === normalizedNext.prefix &&
          prev.suffix === normalizedNext.suffix &&
          clampNumberingGap(prev.gap) === clampNumberingGap(normalizedNext.gap)
        ) {
          return null;
        }
        hit.node.numbering = normalizedNext;
        return snap;
      }, recordUndo);
    },
    [commitSnapshot]
  );

  const handleApplyNumberingToSiblings = useCallback(
    (nodeId: string) => {
      commitSnapshot((snap) => applyNumberingToSiblings(snap, nodeId));
    },
    [commitSnapshot]
  );

  // ==================== Wave 4: 大纲视图 / 甘特图与待办清单联动 ====================

  const handleOutlinerIndent = useCallback(
    (nodeId: string) => {
      if (!activeSnapshot) return;
      const res = applyOutlinerIndent(activeSnapshot, nodeId);
      if (res.ok) commitSnapshot(() => res.value);
    },
    [activeSnapshot, commitSnapshot]
  );

  const handleOutlinerOutdent = useCallback(
    (nodeId: string) => {
      if (!activeSnapshot) return;
      const res = applyOutlinerOutdent(activeSnapshot, nodeId);
      if (res.ok) commitSnapshot(() => res.value);
    },
    [activeSnapshot, commitSnapshot]
  );

  const handleOutlinerAddNext = useCallback(
    (nodeId: string): string | null => {
      if (!activeSnapshot) return null;
      const res = applyOutlinerAddNext(activeSnapshot, nodeId);
      if (!res.ok) return null;
      commitSnapshot(() => res.value.snapshot);
      selectOnlyNodes([res.value.createdNodeId]);
      return res.value.createdNodeId;
    },
    [activeSnapshot, commitSnapshot, selectOnlyNodes]
  );

  const handleOutlinerAddChild = useCallback(
    (nodeId: string): string | null => {
      if (!activeSnapshot) return null;
      const newId = uid('node');
      commitSnapshot((snap) => {
        const hit = findNodeInSnapshot(snap, nodeId);
        if (!hit) return null;
        if (!hit.node.children) hit.node.children = [];
        hit.node.collapsed = false;
        hit.node.children.push({ id: newId, title: '子主题' });
        return snap;
      });
      selectOnlyNodes([newId]);
      return newId;
    },
    [activeSnapshot, commitSnapshot, selectOnlyNodes]
  );

  const handleOutlinerDeleteNode = useCallback(
    (nodeId: string) => {
      if (!activeSnapshot) return;
      if (synergyDeleteGuardRef.current) {
        synergyDeleteGuardRef.current([nodeId]);
      } else {
        executeNodeDeletion([nodeId]);
      }
    },
    [activeSnapshot, executeNodeDeletion]
  );

  const handleGanttAddTaskNode = useCallback(() => {
    if (!activeSnapshot) return;
    const today = new Date().toISOString().slice(0, 10);
    const endDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const newId = uid('node');
    commitSnapshot((snap) => {
      if (!snap.root.children) snap.root.children = [];
      snap.root.children.push({
        id: newId,
        title: '新排期任务',
        task: { status: 'todo', priority: 2, progress: 0, startDate: today, endDate },
      });
      return snap;
    });
    selectOnlyNodes([newId]);
  }, [activeSnapshot, commitSnapshot, selectOnlyNodes]);

  const handlePushTasksToWorkbench = useCallback(async () => {
    if (!activeDocument || !activeSnapshot) return { createdCount: 0, updatedCount: 0 };
    const res = await syncMindMapPushToDb(
      activeDocument.id,
      activeDocument.title,
      activeSnapshot.root
    );
    commitSnapshot((snap) => ({ ...snap, root: res.nextRoot }), false);
    return { createdCount: res.createdCount, updatedCount: res.updatedCount };
  }, [activeDocument, activeSnapshot, commitSnapshot]);

  const handlePullTasksFromWorkbench = useCallback(async () => {
    if (!activeDocument || !activeSnapshot) return { updatedCount: 0 };
    const res = await syncMindMapPullFromDb(activeDocument.id, activeSnapshot.root);
    if (res.updatedCount > 0) {
      commitSnapshot((snap) => ({ ...snap, root: res.nextRoot }));
    }
    return { updatedCount: res.updatedCount };
  }, [activeDocument, activeSnapshot, commitSnapshot]);

  // ==================== Wave 5: 模板 / 对齐分布 / 分区超能力 / 区域截图 ====================

  const handleCreateFromTemplate = useCallback(
    (tpl: MindMapTemplateSpec) => {
      const now = Date.now();
      const newDocId = uid('doc');
      const targetPartitionId =
        storage.activePartitionId !== RECYCLE_BIN_PARTITION_ID
          ? storage.activePartitionId
          : DEFAULT_PARTITION_ID;
      const clonedRoot = { ...deepCloneWithNewIds(tpl.root), isRoot: true };
      const sheet: MindMapSheet = {
        id: uid('sheet'),
        title: tpl.title,
        root: clonedRoot,
        relationships: [],
        floatingTopics: [],
        zones: [],
        layout: tpl.structure,
        branchStyle: 'curve',
        rainbowBranch: tpl.rainbowBranch,
        rainbowPaletteId: 'ocean',
        taperedBranch: true,
        branchColor: '#4F87FF',
        canvasBg: 'dots',
      };
      const newDoc = syncActiveSheetToDocFields(
        {
          id: newDocId,
          partitionId: targetPartitionId,
          title: tpl.title,
          root: clonedRoot,
          sheets: [sheet],
          activeSheetId: sheet.id,
          createdAt: now,
          updatedAt: now,
        },
        sheet
      );
      setStorage((prev) => ({
        ...prev,
        documents: [newDoc, ...prev.documents],
        activeDocumentId: newDocId,
        activePartitionId: targetPartitionId,
      }));
      setActiveDocId(newDocId);
      selectOnlyNodes([clonedRoot.id]);
      setEditingId(null);
      setBranchFocusId(null);
      layoutResultRef.current = null;
      requestCenterOnCentral();
      setViewMode('map');
      setCurrentView('canvas');
      undoStackRef.current = [];
      redoStackRef.current = [];
    },
    [storage.activePartitionId, selectOnlyNodes, requestCenterOnCentral]
  );

  const handleFitZoneToContent = useCallback(
    (zoneId: string) => {
      commitSnapshot((snap) => {
        const zone = snap.zones.find((z) => z.id === zoneId);
        if (!zone) return null;
        const rects = (layoutResultRef.current?.layouts ?? []).map((l) => ({
          id: l.node.id,
          x: l.x,
          y: l.y,
          width: l.width,
          height: l.height,
        }));
        const fitted = computeZoneFitRect(zone, rects);
        if (!fitted) return null;
        return {
          ...snap,
          zones: snap.zones.map((z) =>
            z.id === zoneId ? { ...z, ...fitted, folded: false } : z
          ),
        };
      });
    },
    [commitSnapshot]
  );

  const handleZoneZOrder = useCallback(
    (zoneId: string, dir: 'front' | 'back') => {
      commitSnapshot((snap) => ({
        ...snap,
        zones: applyZoneZOrder(snap.zones, zoneId, dir),
      }));
    },
    [commitSnapshot]
  );

  const handleDuplicateZone = useCallback(
    (zoneId: string) => {
      commitSnapshot((snap) => {
        const src = snap.zones.find((z) => z.id === zoneId);
        if (!src) return null;
        const dup: MindMapZone = {
          ...cloneValue(src),
          id: uid('zone'),
          x: src.x + 28,
          y: src.y + 28,
          title: `${src.title || '分区'} 副本`,
        };
        return { ...snap, zones: [...snap.zones, dup] };
      });
    },
    [commitSnapshot]
  );

  const handleClearZoneContent = useCallback(
    (zoneId: string) => {
      commitSnapshot((snap) => {
        const zone = snap.zones.find((z) => z.id === zoneId);
        if (!zone) return null;
        const kept = snap.floatingTopics.filter((ft) => {
          const rect = { x: ft.x, y: ft.y, width: 120, height: 36 };
          return !isRectInsideZone(rect, zone);
        });
        if (kept.length === snap.floatingTopics.length) return null;
        return { ...snap, floatingTopics: kept };
      });
    },
    [commitSnapshot]
  );

  const handleAlignFloatingTopics = useCallback(
    (alignment: CanvasAlignment) => {
      commitSnapshot((snap) => {
        const selectedSet = new Set(selectedIds);
        const targetFloats = snap.floatingTopics.filter((ft) => selectedSet.has(ft.node.id));
        if (targetFloats.length < 2) return null;
        const rects = targetFloats.map((ft) => {
          const lay = layoutResultRef.current?.layouts.find((l) => l.floatingId === ft.id && l.isFloatingRoot);
          return {
            id: ft.id,
            x: ft.x,
            y: ft.y,
            width: lay?.width ?? 120,
            height: lay?.height ?? 36,
          };
        });
        const nextPos = alignRectItems(rects, alignment);
        return {
          ...snap,
          floatingTopics: snap.floatingTopics.map((ft) => {
            const p = nextPos.get(ft.id);
            return p ? { ...ft, x: p.x, y: p.y } : ft;
          }),
        };
      });
    },
    [selectedIds, commitSnapshot]
  );

  const handleDistributeFloatingTopics = useCallback(
    (axis: 'horizontal' | 'vertical') => {
      commitSnapshot((snap) => {
        const selectedSet = new Set(selectedIds);
        const targetFloats = snap.floatingTopics.filter((ft) => selectedSet.has(ft.node.id));
        if (targetFloats.length < 3) return null;
        const rects = targetFloats.map((ft) => {
          const lay = layoutResultRef.current?.layouts.find((l) => l.floatingId === ft.id && l.isFloatingRoot);
          return {
            id: ft.id,
            x: ft.x,
            y: ft.y,
            width: lay?.width ?? 120,
            height: lay?.height ?? 36,
          };
        });
        const nextPos = distributeRectItems(rects, axis);
        return {
          ...snap,
          floatingTopics: snap.floatingTopics.map((ft) => {
            const p = nextPos.get(ft.id);
            return p ? { ...ft, x: p.x, y: p.y } : ft;
          }),
        };
      });
    },
    [selectedIds, commitSnapshot]
  );

  const handleCompleteMapShot = useCallback(
    async (cropRect: { x: number; y: number; width: number; height: number }) => {
      setIsMapShotMode(false);
      if (!activeSheet) return;
      const { svg, width, height } = buildHighFidelitySvg({
        sheet: activeSheet,
        numberingMap,
        numberingEntryMap,
        dataMasking,
        cropRect,
        customThemes: storage.customThemes,
      });
      const safeName = (activeDocument?.title || 'mapshot').replace(/[\\/:*?"<>|]/g, '_');
      try {
        const res = await exportSvgAsPng(svg, width, height, `${safeName}-shot.png`, 2);
        if (res.status === 'saved') {
          setIoNotice({
            kind: 'success',
            text: res.isNativePath ? `区域截图已保存：${res.path}` : `区域截图已导出：${res.path}`,
            path: res.isNativePath ? res.path : undefined,
          });
        }
      } catch (err) {
        setIoNotice({
          kind: 'error',
          text: `区域截图导出失败：${err instanceof Error ? err.message : '未知错误'}`,
        });
      }
    },
    [activeSheet, activeDocument, numberingMap, numberingEntryMap, dataMasking, storage.customThemes]
  );

  const handleDropNodes = useCallback(
    (draggedIds: string[], targetId: string, position: NodeDropPosition) => {
      if (!activeDocument || draggedIds.length === 0) return;
      const baseSnap = createSnapshotFromDoc(activeDocument);
      const res = applyBatchReparentOrReorder(baseSnap, draggedIds, targetId, position);
      if (!res.ok) return;
      pushUndoSnapshot(activeDocument);
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => {
          if (d.id !== activeDocument.id) return d;
          const norm = normalizeDocumentSheets(d);
          const curSheet = getActiveSheet(norm);
          const nextSheet: MindMapSheet = {
            ...curSheet,
            root: res.value.root,
            floatingTopics: res.value.floatingTopics,
          };
          return {
            ...syncActiveSheetToDocFields(norm, nextSheet),
            updatedAt: Date.now(),
          };
        }),
      }));
      const movedTopIds = filterTopLevelSelectionIds(baseSnap, draggedIds);
      selectOnlyNodes(movedTopIds.length > 0 ? movedTopIds : draggedIds);
      setEditingId(null);
      setContextMenuTarget(null);
    },
    [activeDocument, pushUndoSnapshot, selectOnlyNodes]
  );

  const handleDropNode = useCallback(
    (draggedId: string, targetId: string, position: NodeDropPosition) => {
      handleDropNodes([draggedId], targetId, position);
    },
    [handleDropNodes]
  );

  const handleDetachToFloating = useCallback(
    (nodeId: string, canvasPos: { x: number; y: number }) => {
      if (!activeDocument) return;
      const baseSnap = createSnapshotFromDoc(activeDocument);
      const res = applyDetachToFloatingTopic(baseSnap, nodeId, canvasPos);
      if (!res.ok) return;
      pushUndoSnapshot(activeDocument);
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => {
          if (d.id !== activeDocument.id) return d;
          const norm = normalizeDocumentSheets(d);
          const curSheet = getActiveSheet(norm);
          const nextSheet: MindMapSheet = {
            ...curSheet,
            root: res.value.snapshot.root,
            floatingTopics: res.value.snapshot.floatingTopics,
          };
          return {
            ...syncActiveSheetToDocFields(norm, nextSheet),
            updatedAt: Date.now(),
          };
        }),
      }));
      selectOnlyNodes([nodeId]);
      setEditingId(null);
      setContextMenuTarget(null);
    },
    [activeDocument, pushUndoSnapshot, selectOnlyNodes]
  );

  const handleCopyNodes = useCallback(() => {
    if (!activeSnapshot || selectedIds.length === 0) return;
    const { subtrees } = extractSubtreesForClipboard(activeSnapshot, selectedIds);
    if (subtrees.length === 0) return;
    setNodeClipboard({ mode: 'copy', subtrees });
  }, [activeSnapshot, selectedIds]);

  const handleCutNodes = useCallback(() => {
    if (!activeSnapshot || selectedIds.length === 0) return;
    const { subtrees, movableSourceIds } = extractSubtreesForClipboard(activeSnapshot, selectedIds);
    if (subtrees.length === 0 || movableSourceIds.length === 0) return;
    setNodeClipboard({ mode: 'cut', subtrees });
    executeNodeDeletion(movableSourceIds);
  }, [activeSnapshot, selectedIds, executeNodeDeletion]);

  const handlePasteNodes = useCallback(
    (explicitTargetId?: string | null) => {
      if (!activeSnapshot || !nodeClipboard || nodeClipboard.subtrees.length === 0) return;
      const target = explicitTargetId !== undefined ? explicitTargetId : selectedId;
      const floatingOrigin =
        viewportSize.width > 0
          ? {
              x: Math.round((viewportSize.width / 2 - pan.x) / zoom),
              y: Math.round((viewportSize.height / 2 - pan.y) / zoom),
            }
          : { x: 260, y: 180 };
      const res = applyPasteSubtrees(activeSnapshot, target, nodeClipboard.subtrees, {
        preserveIdsIfUnused: nodeClipboard.mode === 'cut',
        floatingOrigin,
      });
      if (!res.ok) return;
      commitSnapshot(() => res.value.snapshot);
      if (res.value.insertedIds.length > 0) {
        selectOnlyNodes(res.value.insertedIds);
      }
      if (nodeClipboard.mode === 'cut') {
        setNodeClipboard((prev) => (prev ? { ...prev, mode: 'copy' } : null));
      }
      setEditingId(null);
      setContextMenuTarget(null);
    },
    [activeSnapshot, nodeClipboard, selectedId, viewportSize, pan, zoom, commitSnapshot, selectOnlyNodes]
  );

  const handleResetViewAndRecenter = useCallback(() => {
    const targetZoom = DEFAULT_MINDMAP_VIEWPORT_POLICY.defaultZoom;
    setZoom(targetZoom);
    const result = layoutResultRef.current;
    const targetRootId = branchFocus?.displayRoot.id ?? activeSnapshot?.root.id;
    const centralLayout = result
      ? (targetRootId
          ? result.layouts.find((l) => l.node.id === targetRootId && !l.isFloatingRoot)
          : undefined) ?? result.layouts.find((l) => l.depth === 0 && !l.isFloatingRoot)
      : undefined;
    if (centralLayout && viewportSize.width > 0 && viewportSize.height > 0) {
      pendingCenterRef.current = false;
      setPan(
        computeCenterViewportOnRect({
          rect: {
            x: centralLayout.x,
            y: centralLayout.y,
            width: centralLayout.width,
            height: centralLayout.height,
          },
          viewport: viewportSize,
          zoom: targetZoom,
          policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
        })
      );
      return;
    }
    const b = result?.bounds;
    if (b && viewportSize.width > 0 && viewportSize.height > 0) {
      pendingCenterRef.current = false;
      setPan(
        computeCenterViewportOnRect({
          rect: { x: b.minX, y: b.minY, width: b.width, height: b.height },
          viewport: viewportSize,
          zoom: targetZoom,
          policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
        })
      );
      return;
    }
    requestCenterOnCentral();
  }, [viewportSize, activeSnapshot?.root.id, branchFocus?.displayRoot.id, requestCenterOnCentral]);

  // Xmind 式「适应画布 Fit Map」：按内容边界自适应缩放并居中
  const handleFitToCanvas = useCallback(() => {
    const b = layoutResultRef.current?.bounds;
    if (!b || b.width <= 0 || b.height <= 0 || viewportSize.width <= 0 || viewportSize.height <= 0) {
      handleResetViewAndRecenter();
      return;
    }
    const padX = 110;
    const padY = 120;
    const fitScale = Math.min(
      (viewportSize.width - padX) / b.width,
      (viewportSize.height - padY) / b.height
    );
    const nextZoom = Math.max(0.35, Math.min(1.25, Math.round(fitScale * 100) / 100));
    const cx = b.minX + b.width / 2;
    const cy = b.minY + b.height / 2;
    setZoom(nextZoom);
    setPan({
      x: Math.round(viewportSize.width / 2 - cx * nextZoom),
      y: Math.round(viewportSize.height / 2 - cy * nextZoom),
    });
  }, [viewportSize, handleResetViewAndRecenter]);

  // ==================== 键盘方向导航 & 搜索聚焦 ====================

  const navigateToNeighbor = useCallback(
    (
      direction: MindMapNavDirection,
      options?: { shiftKey?: boolean; fromNodeId?: string | null }
    ) => {
      const layoutResult = layoutResultRef.current;
      if (!layoutResult || layoutResult.layouts.length === 0) return;
      const shiftKey = Boolean(options?.shiftKey);
      const hasSelection = selectedIds.length > 0;
      const startId =
        options?.fromNodeId ??
        (hasSelection ? (shiftKey ? navFocusIdRef.current : null) ?? selectedId : null);
      const res = resolveMindMapKeyboardNavigation({
        layouts: layoutResult.layouts,
        direction,
        currentSelectedIds: selectedIds,
        anchorId: hasSelection && shiftKey ? navSelectionAnchorRef.current : startId,
        currentId: startId,
        shiftKey,
        policy: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY,
        structureSpecs: MINDMAP_STRUCTURE_SPECS,
      });
      if (!res.targetId) return;

      navSelectionAnchorRef.current = res.nextAnchorId;
      navFocusIdRef.current = res.targetId;
      void synergyFlushRef.current?.();
      clearSecondarySelections();
      setSelectedIds(res.nextSelectedIds);
      setEditingId(null);

      const targetLayout = layoutResult.layouts.find((l) => l.node.id === res.targetId);
      if (targetLayout && viewportSize.width > 0 && viewportSize.height > 0) {
        setPan((prevPan) => {
          const reveal = computePanToRevealRect({
            rect: {
              x: targetLayout.x,
              y: targetLayout.y,
              width: targetLayout.width,
              height: targetLayout.height,
            },
            pan: prevPan,
            viewport: viewportSize,
            zoom,
            marginPx: DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY.viewportMarginPx,
            policy: DEFAULT_MINDMAP_TRANSFORM_POLICY,
          });
          return reveal.changed ? reveal.pan : prevPan;
        });
      }
    },
    [selectedId, selectedIds, viewportSize, zoom, clearSecondarySelections]
  );

  const searchMatchIds = useMemo(() => {
    if (!activeSnapshot || !isSearchOpen) return [];
    return collectMatchingNodeIds(activeSnapshot, searchQuery);
  }, [activeSnapshot, isSearchOpen, searchQuery]);

  const activeSearchId =
    searchMatchIds.length > 0
      ? searchMatchIds[searchMatchIdx % searchMatchIds.length]
      : null;

  const handleReplaceOne = useCallback(
    (replacement: string) => {
      if (!activeSnapshot || !searchQuery.trim()) return;
      const targetId = activeSearchId ?? undefined;
      const res = findAndReplaceInSnapshot(activeSnapshot, searchQuery, replacement, {
        replaceAll: false,
        targetNodeId: targetId,
      });
      if (res.replacedCount > 0) {
        commitSnapshot(() => res.snapshot);
      }
    },
    [activeSnapshot, searchQuery, activeSearchId, commitSnapshot]
  );

  const handleReplaceAll = useCallback(
    (replacement: string) => {
      if (!activeSnapshot || !searchQuery.trim()) return;
      const res = findAndReplaceInSnapshot(activeSnapshot, searchQuery, replacement, {
        replaceAll: true,
        includeNotes: true,
      });
      if (res.replacedCount > 0) {
        commitSnapshot(() => res.snapshot);
      }
    },
    [activeSnapshot, searchQuery, commitSnapshot]
  );

  const focusNodeInViewport = useCallback(
    (targetId: string) => {
      if (!activeDocument || !activeSnapshot) return;
      const targetHit = findNodeInSnapshot(activeSnapshot, targetId);
      const ancestors = findAncestorIdsInSnapshot(activeSnapshot, targetId);
      let needsLayoutRefresh = false;

      // 若处于「仅显示当前分支」且目标位于当前分支之外（例如点击自由主题），自动退出聚焦态
      if (branchFocusId && targetId !== branchFocusId && !(ancestors ?? []).includes(branchFocusId)) {
        setBranchFocusId(null);
        needsLayoutRefresh = true;
      }

      const nextSnap = createSnapshotFromDoc(activeDocument);
      let mutatedSnap = false;
      if (ancestors && ancestors.length > 0) {
        for (const aid of ancestors) {
          const hit = findNodeInSnapshot(nextSnap, aid);
          if (hit && hit.node.collapsed) {
            hit.node.collapsed = false;
            mutatedSnap = true;
          }
        }
      }

      // 若目标属于折叠态分区框内的自由主题，自动展开该分区框以便画布定位可见
      if (targetHit?.scope === 'floating' && targetHit.containerId) {
        const ft = nextSnap.floatingTopics.find((f) => f.id === targetHit.containerId);
        if (ft) {
          const ftRect = { x: ft.x, y: ft.y, width: 120, height: 36 };
          for (const z of nextSnap.zones) {
            if (z.folded && isRectInsideZone(ftRect, z)) {
              z.folded = false;
              mutatedSnap = true;
            }
          }
        }
      }

      if (mutatedSnap) {
        pendingFocusNodeIdRef.current = targetId;
        setStorage((prev) => ({
          ...prev,
          documents: prev.documents.map((d) => {
            if (d.id !== activeDocument.id) return d;
            const norm = normalizeDocumentSheets(d);
            const curSheet = getActiveSheet(norm);
            const nextSheet: MindMapSheet = {
              ...curSheet,
              root: nextSnap.root,
              floatingTopics: nextSnap.floatingTopics,
              zones: nextSnap.zones,
            };
            return syncActiveSheetToDocFields(norm, nextSheet);
          }),
        }));
        selectOnlyNodes([targetId]);
        return;
      }

      if (needsLayoutRefresh) {
        pendingFocusNodeIdRef.current = targetId;
        selectOnlyNodes([targetId]);
        return;
      }

      selectOnlyNodes([targetId]);
      const layout = layoutResultRef.current?.layouts.find((l) => l.node.id === targetId);
      if (layout && viewportSize.width > 0 && viewportSize.height > 0) {
        const cx = layout.x + layout.width / 2;
        const cy = layout.y + layout.height / 2;
        setPan({
          x: Math.round(viewportSize.width / 2 - cx * zoom),
          y: Math.round(viewportSize.height / 2 - cy * zoom),
        });
      }
    },
    [activeDocument, activeSnapshot, branchFocusId, viewportSize, zoom, selectOnlyNodes]
  );

  const handleStepSearch = useCallback(
    (step: number) => {
      if (searchMatchIds.length === 0) return;
      const nextIdx =
        (searchMatchIdx + step + searchMatchIds.length) % searchMatchIds.length;
      setSearchMatchIdx(nextIdx);
      focusNodeInViewport(searchMatchIds[nextIdx]);
    },
    [searchMatchIds, searchMatchIdx, focusNodeInViewport]
  );

  // Wave 1: 排序子主题 / 自动平衡 / 目录画布 / 快照恢复 / 能力图谱生成
  const handleSortChildren = useCallback(
    (criterion: MindMapSortCriterion) => {
      const targetId = selectedId ?? activeSnapshot?.root.id;
      if (!targetId) return;
      commitSnapshot((snap) => sortNodeChildren(snap, targetId, criterion));
    },
    [selectedId, activeSnapshot, commitSnapshot]
  );

  const handleAutoBalanceBranches = useCallback(() => {
    commitSnapshot((snap) => autoBalanceMainBranches(snap));
    setIoNotice({ kind: 'success', text: '已自动平衡左右主分支布局' });
  }, [commitSnapshot]);

  const handleGenerateTocSheet = useCallback(() => {
    if (!activeDocument) return;
    pushUndoSnapshot(activeDocument);
    const updatedDoc = generateTocSheet(normalizeDocumentSheets(activeDocument));
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) => (d.id === activeDocument.id ? updatedDoc : d)),
    }));
    setIoNotice({ kind: 'success', text: '已生成「目录总览」画布' });
  }, [activeDocument, pushUndoSnapshot]);

  const handleRestoreSnapshotDocument = useCallback(
    (restoredDoc: MindMapDocument, label: string) => {
      if (!activeDocument) return;
      pushUndoSnapshot(activeDocument);
      const normalized = normalizeDocumentSheets(restoredDoc);
      const nextDoc: MindMapDocument = {
        ...normalized,
        id: activeDocument.id,
        partitionId: activeDocument.partitionId,
        updatedAt: Date.now(),
      };
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => (d.id === activeDocument.id ? nextDoc : d)),
      }));
      setIoNotice({ kind: 'success', text: `已恢复至快照「${label}」（Ctrl+Z 可撤销）` });
    },
    [activeDocument, pushUndoSnapshot]
  );

  // Wave 2: 贴纸、本地路径、跨画布跳转与矩阵行列快捷编辑
  const handleSetNodeSticker = useCallback(
    (nodeIds: string[], stickerId: string | undefined) => {
      if (nodeIds.length === 0) return;
      commitSnapshot((snap) => {
        let changed = false;
        for (const nid of nodeIds) {
          const hit = findNodeInSnapshot(snap, nid);
          if (hit && hit.node.sticker !== stickerId) {
            hit.node.sticker = stickerId;
            changed = true;
          }
        }
        return changed ? snap : null;
      });
    },
    [commitSnapshot]
  );

  const handleUpdateLocalPath = useCallback(
    (nodeId: string, localPath: string) => {
      const cleaned = localPath.trim();
      mutateNode(nodeId, (node) => {
        node.localPath = cleaned || undefined;
      });
    },
    [mutateNode]
  );

  const handleUpdateCrossSheetLink = useCallback(
    (nodeId: string, target?: { docId?: string; sheetId: string; nodeId: string }) => {
      mutateNode(nodeId, (node) => {
        node.crossSheetLink = target;
      });
    },
    [mutateNode]
  );

  const handleJumpCrossSheetLink = useCallback(
    (target: { docId?: string; sheetId: string; nodeId: string }) => {
      if (!activeDocument) return;
      const targetDoc =
        target.docId && target.docId !== activeDocument.id
          ? storage.documents.find((d) => d.id === target.docId && !d.isDeleted)
          : activeDocument;
      if (!targetDoc) {
        setIoNotice({ kind: 'error', text: '目标文档不存在或已移入回收站' });
        return;
      }
      const normTarget = normalizeDocumentSheets(targetDoc);
      const targetSheet = (normTarget.sheets ?? []).find((s) => s.id === target.sheetId);
      if (!targetSheet) {
        setIoNotice({ kind: 'error', text: '目标画布不存在或已被删除' });
        return;
      }
      if (normTarget.id !== activeDocument.id) {
        setStorage((prev) => ({
          ...prev,
          activeDocumentId: normTarget.id,
          documents: prev.documents.map((d) =>
            d.id === normTarget.id
              ? { ...normTarget, activeSheetId: targetSheet.id, root: targetSheet.root }
              : d
          ),
        }));
        setActiveDocId(normTarget.id);
      } else {
        handleSelectSheet(target.sheetId);
      }
      pendingFocusNodeIdRef.current = target.nodeId;
      setTimeout(() => focusNodeInViewport(target.nodeId), 90);
    },
    [activeDocument, storage.documents, handleSelectSheet, focusNodeInViewport]
  );

  const handleMatrixAddRow = useCallback(() => {
    commitSnapshot((snap) => {
      const rows = snap.root.children ?? [];
      const colCount = Math.max(1, rows[0]?.children?.length ?? 2);
      const newRow: MindMapNode = {
        id: uid('row'),
        title: `新行 ${rows.length + 1}`,
        children: Array.from({ length: colCount }, (_, idx) => ({
          id: uid('cell'),
          title: `内容 ${idx + 1}`,
        })),
      };
      snap.root.children = [...rows, newRow];
      return snap;
    });
  }, [commitSnapshot]);

  const handleMatrixAddCol = useCallback(() => {
    commitSnapshot((snap) => {
      const rows = snap.root.children ?? [];
      if (rows.length === 0) {
        snap.root.children = [
          {
            id: uid('row'),
            title: '行 1',
            children: [{ id: uid('cell'), title: '新列 1' }],
          },
        ];
        return snap;
      }
      for (const row of rows) {
        const curCols = row.children ?? [];
        row.children = [
          ...curCols,
          { id: uid('cell'), title: `新列 ${curCols.length + 1}` },
        ];
      }
      return snap;
    });
  }, [commitSnapshot]);

  const handleGenerateCapabilityGraphMap = useCallback(() => {
    const graphRoot = exportCapabilityGraphAsMindMap(MINDMAP_CAPABILITY_GRAPH);
    const now = Date.now();
    const newDocId = `doc-cap-graph-${now}`;
    const sheet: MindMapSheet = {
      id: `sheet-cap-graph-${now}`,
      title: '能力图谱',
      root: graphRoot,
      layout: 'both',
      branchStyle: 'curve',
      rainbowBranch: true,
      rainbowPaletteId: 'ocean',
      taperedBranch: true,
      skeletonId: 'classic',
      themeId: 'midnight-gold',
    };
    const newDoc: MindMapDocument = {
      id: newDocId,
      partitionId: storage.activePartitionId || DEFAULT_PARTITION_ID,
      title: '玄枢思维导图能力图谱',
      root: graphRoot,
      sheets: [sheet],
      activeSheetId: sheet.id,
      createdAt: now,
      updatedAt: now,
    };
    setStorage((prev) => ({
      ...prev,
      documents: [newDoc, ...prev.documents],
      activeDocumentId: newDocId,
    }));
    setActiveDocId(newDocId);
    layoutResultRef.current = null;
    requestCenterOnCentral();
    setCurrentView('canvas');
    setViewMode('map');
    selectOnlyNodes([graphRoot.id]);
    setIoNotice({ kind: 'success', text: '已生成「玄枢思维导图能力图谱」交互导图' });
  }, [storage.activePartitionId, selectOnlyNodes, requestCenterOnCentral]);

  useEffect(() => {
    if (!isHydrated || pendingGraphGenSeq <= 0) return;
    if (lastHandledGraphGenSeqRef.current === pendingGraphGenSeq) return;
    lastHandledGraphGenSeqRef.current = pendingGraphGenSeq;
    onConsumePendingGraphGen?.();
    handleGenerateCapabilityGraphMap();
  }, [isHydrated, pendingGraphGenSeq, onConsumePendingGraphGen, handleGenerateCapabilityGraphMap]);

  const handleQuickEntryCapture = useCallback(
    (payload: { targetSheetId: string; targetParentId: string; lines: string[] }) => {
      if (!activeDocument || payload.lines.length === 0) return;
      const normDoc = normalizeDocumentSheets(activeDocument);
      const currentActiveSheetId = normDoc.activeSheetId ?? normDoc.sheets?.[0]?.id;
      const isSameSheet = payload.targetSheetId === currentActiveSheetId;
      // Undo stack is scoped per active sheet — only snapshot when mutating the active sheet
      if (isSameSheet) {
        pushUndoSnapshot(activeDocument);
      }
      const targetSheetTitle =
        normDoc.sheets?.find((s) => s.id === payload.targetSheetId)?.title ?? '';
      const createdNodes: MindMapNode[] = payload.lines.map((line) => ({
        id: uid('qe'),
        title: line,
      }));
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => {
          if (d.id !== activeDocument.id) return d;
          const norm = normalizeDocumentSheets(d);
          const nextSheets = (norm.sheets ?? []).map((s) => {
            if (s.id !== payload.targetSheetId) return s;
            const snapCopy: MindMapHistorySnapshot = {
              root: cloneValue(s.root),
              relationships: cloneValue(s.relationships ?? []),
              floatingTopics: cloneValue(s.floatingTopics ?? []),
              zones: cloneValue(s.zones ?? []),
              rootOffset: s.rootOffset,
            };
            const hit = findNodeInSnapshot(snapCopy, payload.targetParentId);
            const targetParent = hit?.node ?? snapCopy.root;
            targetParent.children = [...(targetParent.children ?? []), ...createdNodes];
            targetParent.collapsed = false;
            return { ...s, root: snapCopy.root, floatingTopics: snapCopy.floatingTopics };
          });
          const activeAfter =
            nextSheets.find((s) => s.id === (norm.activeSheetId ?? nextSheets[0]?.id)) ??
            nextSheets[0];
          return {
            ...norm,
            sheets: nextSheets,
            root: activeAfter.root,
            floatingTopics: activeAfter.floatingTopics,
            updatedAt: Date.now(),
          };
        }),
      }));
      setIoNotice({
        kind: 'success',
        text: isSameSheet
          ? `速记已写入 ${createdNodes.length} 个新主题`
          : `速记已写入画布「${targetSheetTitle || '目标画布'}」(${createdNodes.length} 个新主题)`,
      });
    },
    [activeDocument, pushUndoSnapshot]
  );

  // 监听 Rust Local HTTP API 广播的外部 Agent 实时热更新与视口控制事件（独立内聚 Hook）
  useMindMapExternalSync({
    activeDocId,
    storageRef,
    saveTimerRef,
    pendingSaveRef,
    suppressNextSaveRef,
    pendingFocusNodeIdRef,
    pushUndoSnapshot,
    setStorage,
    setStorageRevision,
    setActiveDocId,
    setCurrentView,
    setViewMode,
    setIoNotice,
    focusNodeInViewport,
    handleFitToCanvas,
  });

  useEffect(() => {
    setSearchMatchIdx(0);
    if (searchMatchIds.length > 0) {
      focusNodeInViewport(searchMatchIds[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, isSearchOpen]);

  useEffect(() => {
    setOutlineCollapsedIds(new Set());
  }, [activeDocId, activeDocument?.activeSheetId]);

  const handleLayoutResultChange = useCallback(
    (result: MindMapLayoutResult) => {
      layoutResultRef.current = result;
      const nextB = result.bounds;
      setLayoutBounds((prev) => {
        if (
          prev &&
          Math.abs(prev.minX - nextB.minX) < 1 &&
          Math.abs(prev.maxX - nextB.maxX) < 1 &&
          Math.abs(prev.minY - nextB.minY) < 1 &&
          Math.abs(prev.maxY - nextB.maxY) < 1
        ) {
          return prev;
        }
        return { minX: nextB.minX, maxX: nextB.maxX, minY: nextB.minY, maxY: nextB.maxY };
      });
      const pendingId = pendingFocusNodeIdRef.current;
      if (pendingId) {
        const layout = result.layouts.find((l) => l.node.id === pendingId);
        if (layout && viewportSize.width > 0 && viewportSize.height > 0) {
          pendingFocusNodeIdRef.current = null;
          pendingCenterRef.current = false;
          const cx = layout.x + layout.width / 2;
          const cy = layout.y + layout.height / 2;
          setPan({
            x: Math.round(viewportSize.width / 2 - cx * zoom),
            y: Math.round(viewportSize.height / 2 - cy * zoom),
          });
        }
        return;
      }
      applyPendingCenterOnCentral(
        result,
        viewportSize.width,
        viewportSize.height,
        branchFocus?.displayRoot.id ?? activeSnapshot?.root.id
      );
    },
    [
      viewportSize,
      zoom,
      activeSnapshot?.root.id,
      branchFocus?.displayRoot.id,
      applyPendingCenterOnCentral,
    ]
  );

  useEffect(() => {
    if (currentView !== 'canvas') return;
    if (viewMode !== 'map' && viewMode !== 'split') return;
    applyPendingCenterOnCentral(
      layoutResultRef.current,
      viewportSize.width,
      viewportSize.height,
      branchFocus?.displayRoot.id ?? activeSnapshot?.root.id
    );
  }, [
    currentView,
    viewMode,
    centerRequestSeq,
    viewportSize.width,
    viewportSize.height,
    layoutBounds,
    activeSnapshot?.root.id,
    branchFocus?.displayRoot.id,
    applyPendingCenterOnCentral,
  ]);

  const allNodeOptions = useMemo(
    () => (activeSnapshot ? collectAllNodeOptions(activeSnapshot) : []),
    [activeSnapshot]
  );

  const popoverNode = useMemo(() => {
    if (!popover || !activeSnapshot) return null;
    return findNodeInSnapshot(activeSnapshot, popover.nodeId)?.node ?? null;
  }, [popover, activeSnapshot]);

  // ==================== 全局快捷键调度器（完整无顶栏操作集） ====================

  useEffect(() => {
    const isCanvasActive =
      viewMode === 'map' || (viewMode === 'split' && splitLayout.splitAllowed);
    if (currentView !== 'canvas' || !isCanvasActive) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (isGlobalSettingsOpen) return;
      if (docSynergy.pendingDelete) return;
      const activeElEarly = document.activeElement as HTMLElement | null;
      const targetElEarly = e.target as HTMLElement | null;
      if (
        activeElEarly?.closest('[data-synergy-scope]') ||
        targetElEarly?.closest('[data-synergy-scope]')
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();
      if (mod && e.shiftKey && keyLower === 'm') {
        if (
          themeEditorState.isOpen ||
          isTemplateModalOpen ||
          ioModal.open ||
          isSnapshotModalOpen ||
          Boolean(lightboxNodeId)
        ) {
          return;
        }
        e.preventDefault();
        setIsQuickEntryOpen((v) => !v);
        return;
      }

      if (keyLower === 'f' && mod && !e.shiftKey) {
        e.preventDefault();
        setIsSearchOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
        return;
      }

      if (keyLower === 'h' && mod && !e.shiftKey) {
        e.preventDefault();
        setIsSearchOpen(true);
        setIsReplaceOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
        return;
      }

      if (e.key === '/' && mod) {
        e.preventDefault();
        setIsKeyAssistOpen((v) => !v);
        return;
      }

      if (mod && e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        handleFoldToLevel(Number(e.key));
        return;
      }

      if (e.key === '0' && mod) {
        e.preventDefault();
        handleResetViewAndRecenter();
        return;
      }

      if ((e.key === 'PageUp' || e.key === 'PageDown') && mod && activeDocument?.sheets && activeDocument.sheets.length > 1) {
        e.preventDefault();
        const sheets = activeDocument.sheets;
        const idx = sheets.findIndex((s) => s.id === activeDocument.activeSheetId);
        const step = e.key === 'PageDown' ? 1 : -1;
        const nextSheet = sheets[(idx + step + sheets.length) % sheets.length];
        if (nextSheet) handleSelectSheet(nextSheet.id);
        return;
      }

      if (themeEditorState.isOpen) return;

      const activeEl = document.activeElement;
      const targetEl = e.target as HTMLElement | null;
      const isEditableEl = (el: Element | null) =>
        Boolean(
          el &&
            (el.tagName === 'INPUT' ||
              el.tagName === 'TEXTAREA' ||
              el.tagName === 'SELECT' ||
              (el as HTMLElement).isContentEditable)
        );
      const isInInput = isEditableEl(activeEl) || isEditableEl(targetEl);

      if (isInInput) {
        if (e.key === 'Escape') {
          if (editingId) setEditingId(null);
          else if (isSearchOpen) setIsSearchOpen(false);
        }
        return;
      }

      if (popover) return;

      // Xmind 专属元素快捷键
      if (keyLower === 'l' && mod && !e.shiftKey) {
        e.preventDefault();
        handleStartOrCreateRelationship();
        return;
      }
      if (e.key === ']' && mod) {
        e.preventDefault();
        handleInsertSummary();
        return;
      }
      if (keyLower === 'b' && mod) {
        e.preventDefault();
        handleInsertBoundary();
        return;
      }
      if (keyLower === 'c' && mod && e.altKey && selectedNode) {
        e.preventDefault();
        handleCopyStyle();
        return;
      }
      if (keyLower === 'v' && mod && e.altKey && copiedStyle && selectedIds.length > 0) {
        e.preventDefault();
        handlePasteStyle();
        return;
      }
      if (keyLower === 'c' && e.altKey && !mod) {
        e.preventDefault();
        handleAddCallout();
        return;
      }
      if (keyLower === 'p' && mod && e.shiftKey && selectedIds.length > 0) {
        e.preventDefault();
        handleInsertParentTopic();
        return;
      }
      if (keyLower === 'f' && mod && e.shiftKey) {
        e.preventDefault();
        handleCreateFloatingTopic();
        return;
      }
      if (keyLower === 't' && mod && !e.shiftKey && selectedId) {
        e.preventDefault();
        if (selectedIds.length >= 2) {
          handleBatchToggleTodoPresence(selectedIds);
        } else {
          handleToggleTodoPresence(selectedId);
        }
        return;
      }
      if (keyLower === 't' && e.shiftKey && !mod && selectedId) {
        e.preventDefault();
        setPopover({ type: 'task', nodeId: selectedId });
        return;
      }
      if (keyLower === 'k' && mod && e.shiftKey && selectedId) {
        e.preventDefault();
        setPopover({ type: 'topicLink', nodeId: selectedId });
        return;
      }
      if (e.key === 'F4' && selectedId) {
        e.preventDefault();
        setPopover({ type: 'note', nodeId: selectedId });
        return;
      }
      if (e.key === 'F3' && selectedId) {
        e.preventDefault();
        setPopover({ type: 'label', nodeId: selectedId });
        return;
      }
      if (e.key === 'F6' && selectedId) {
        e.preventDefault();
        setPopover({ type: 'equation', nodeId: selectedId });
        return;
      }
      if (mod && !e.shiftKey && /^[1-7]$/.test(e.key) && selectedId) {
        e.preventDefault();
        handleSetPriority(selectedId, Number(e.key) as 1 | 2 | 3 | 4 | 5 | 6 | 7);
        return;
      }

      if (keyLower === 'z' && mod && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((keyLower === 'y' && mod) || (keyLower === 'z' && mod && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (keyLower === 'd' && mod) {
        e.preventDefault();
        handleDuplicateNode();
        return;
      }
      if (keyLower === 'c' && mod && !e.altKey && !e.shiftKey && selectedIds.length > 0) {
        e.preventDefault();
        handleCopyNodes();
        return;
      }
      if (keyLower === 'x' && mod && !e.altKey && !e.shiftKey && selectedIds.length > 0) {
        e.preventDefault();
        handleCutNodes();
        return;
      }
      if (keyLower === 'v' && mod && !e.altKey && !e.shiftKey && nodeClipboard) {
        e.preventDefault();
        handlePasteNodes();
        return;
      }
      if (e.key === 'ArrowUp' && e.altKey) {
        e.preventDefault();
        handleMoveNode(-1);
        return;
      }
      if (e.key === 'ArrowDown' && e.altKey) {
        e.preventDefault();
        handleMoveNode(1);
        return;
      }

      if (e.key === 'ArrowRight' && !mod && !e.altKey) {
        e.preventDefault();
        navigateToNeighbor('right', { shiftKey: e.shiftKey });
      } else if (e.key === 'ArrowLeft' && !mod && !e.altKey) {
        e.preventDefault();
        navigateToNeighbor('left', { shiftKey: e.shiftKey });
      } else if (e.key === 'ArrowDown' && !mod && !e.altKey) {
        e.preventDefault();
        navigateToNeighbor('down', { shiftKey: e.shiftKey });
      } else if (e.key === 'ArrowUp' && !mod && !e.altKey) {
        e.preventDefault();
        navigateToNeighbor('up', { shiftKey: e.shiftKey });
      } else if (e.key === 'Tab') {
        e.preventDefault();
        handleAddChild();
      } else if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        handleInsertTopicBefore();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (selectedBoundaryRef && !selectedId) {
          setAutoEditBoundaryKey({ id: selectedBoundaryRef.boundaryId, seq: Date.now() });
        } else {
          handleAddSibling();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelection();
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (
          isKeyAssistOpen ||
          isTemplateModalOpen ||
          ioModal.open ||
          Boolean(lightboxNodeId)
        ) {
          return;
        }
        spaceHoldRef.current = { down: true, didPan: false, downAt: Date.now() };
        setIsSpacePanHeld(true);
      } else if (e.key === 'F2') {
        e.preventDefault();
        if (selectedId) {
          setEditSelectionMode('end');
          setEditingSeed(null);
          setEditingId(selectedId);
        }
      } else if (e.key === 'Escape') {
        if (contextMenuTarget) setContextMenuTarget(null);
        else if (relationshipCreation) setRelationshipCreation(null);
        else if (editingId) handleCancelEdit();
        else if (isHandMode) setIsHandMode(false);
        else if (isSearchOpen) setIsSearchOpen(false);
      } else if (e.key === '/') {
        e.preventDefault();
        handleCollapseAll();
      } else if (e.key === '?') {
        e.preventDefault();
        handleExpandAll();
      } else if (
        selectedId &&
        selectedIds.length === 1 &&
        !isHandMode &&
        !isSpacePanHeld &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isSearchOpen &&
        !isKeyAssistOpen &&
        !isTemplateModalOpen &&
        !ioModal.open &&
        !lightboxNodeId &&
        e.key.length === 1
      ) {
        e.preventDefault();
        setEditingSeed({ nodeId: selectedId, text: e.key, seq: Date.now() });
        setEditingId(selectedId);
        setContextMenuTarget(null);
      }
    };

    const handleGlobalKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.code !== 'Space') return;
      if (!spaceHoldRef.current.down) return;
      const { didPan, downAt } = spaceHoldRef.current;
      spaceHoldRef.current = { down: false, didPan: false, downAt: 0 };
      setIsSpacePanHeld(false);
      if (!didPan && Date.now() - downAt < 350) {
        if (selectedBoundaryRef && !selectedId) {
          setAutoEditBoundaryKey({ id: selectedBoundaryRef.boundaryId, seq: Date.now() });
        } else if (selectedId) {
          if (selectedIds.length >= 2) {
            handleBatchToggleCollapse(selectedIds);
          } else {
            handleToggleCollapse(selectedId);
          }
        }
      }
    };

    const handleGlobalBlur = () => {
      if (spaceHoldRef.current.down) {
        spaceHoldRef.current = { down: false, didPan: false, downAt: 0 };
        setIsSpacePanHeld(false);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    window.addEventListener('keyup', handleGlobalKeyUp);
    window.addEventListener('blur', handleGlobalBlur);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      window.removeEventListener('keyup', handleGlobalKeyUp);
      window.removeEventListener('blur', handleGlobalBlur);
    };
  }, [
    currentView,
    selectedId,
    selectedBoundaryRef,
    editingId,
    isSearchOpen,
    contextMenuTarget,
    isHandMode,
    isSpacePanHeld,
    popover,
    relationshipCreation,
    handleAddChild,
    handleAddSibling,
    handleDeleteSelection,
    handleUndo,
    handleRedo,
    handleDuplicateNode,
    handleMoveNode,
    navigateToNeighbor,
    handleToggleCollapse,
    handleBatchToggleCollapse,
    handleCollapseAll,
    handleExpandAll,
    handleResetViewAndRecenter,
    handleStartOrCreateRelationship,
    handleInsertSummary,
    handleInsertBoundary,
    handleAddCallout,
    handleCopyStyle,
    handlePasteStyle,
    selectedNode,
    copiedStyle,
    selectedIds,
    handleCreateFloatingTopic,
    handleToggleTodoPresence,
    handleBatchToggleTodoPresence,
    handleSetPriority,
    activeDocument,
    handleSelectSheet,
    handleInsertParentTopic,
    handleInsertTopicBefore,
    handleFoldToLevel,
    viewMode,
    isKeyAssistOpen,
    themeEditorState.isOpen,
    isTemplateModalOpen,
    ioModal.open,
    isSnapshotModalOpen,
    isGlobalSettingsOpen,
    lightboxNodeId,
    handleCancelEdit,
    docSynergy.pendingDelete,
    splitLayout.splitAllowed,
    handleCopyNodes,
    handleCutNodes,
    handlePasteNodes,
    nodeClipboard,
  ]);

  // ==================== 视图分流渲染 ====================

  if (currentView === 'partitions' || !activeDocument || !activeSnapshot) {
    return (
      <div
        key="view-partitions"
        className="animate-view-fade flex-1 flex flex-col h-full w-full overflow-hidden min-w-0"
      >
        <MindMapPartitionView
          partitions={storage.partitions}
          documents={storage.documents}
          activePartitionId={storage.activePartitionId}
          onSelectPartition={handleSelectPartition}
          onCreatePartition={handleCreatePartition}
          onRenamePartition={handleRenamePartition}
          onDeletePartition={handleDeletePartition}
          onCreateDocument={handleCreateDocument}
          onOpenDocument={handleOpenDocument}
          onRenameDocument={handleRenameDocument}
          onDeleteDocument={handleSoftDeleteDocument}
          onMoveDocumentPartition={handleMoveDocumentPartition}
          onRestoreDocument={handleRestoreDocument}
          onPermanentDeleteDocument={handlePermanentDeleteDocument}
          onEmptyRecycleBin={handleEmptyRecycleBin}
          onOpenImport={() => setIoModal({ open: true, mode: 'import' })}
          onOpenTemplates={() => setIsTemplateModalOpen(true)}
        />
        <MindMapIOModal
          isOpen={ioModal.open}
          mode={ioModal.mode}
          document={null}
          activeSheet={null}
          onClose={() => setIoModal((s) => ({ ...s, open: false }))}
          onImportPayload={handleImportPayload}
        />
        <MindMapTemplateModal
          isOpen={isTemplateModalOpen}
          onClose={() => setIsTemplateModalOpen(false)}
          onSelectTemplate={handleCreateFromTemplate}
        />
      </div>
    );
  }

  const renderDocSynergyPane = (paneMode: 'split' | 'doc') => (
    <MindMapDocSynergyPane
      mode={paneMode}
      selectedNode={selectedNode}
      activePage={docSynergy.activeEditorPage}
      isVirtualDraft={docSynergy.isActivePageVirtualDraft}
      isBound={Boolean(docSynergy.selectedBoundPage)}
      allPages={docSynergy.allDocPages}
      flushRef={docSynergy.flushRef}
      onSwitchMode={switchViewMode}
      onSyncNodeAndPageTitle={docSynergy.syncTitleFromDocPane}
      onBeforePersistBlocks={docSynergy.beforePersistBlocks}
      onBindExistingDoc={docSynergy.bindExistingDoc}
      onUnbindDoc={docSynergy.unbindDoc}
      onBlocksChange={docSynergy.handleBlocksChange}
      onUpdateBoundPageMeta={docSynergy.updateBoundPageMeta}
    />
  );

  return (
    <div
      key="view-canvas"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        const f = e.dataTransfer.files?.[0];
        if (f) {
          e.preventDefault();
          void handleCanvasFileDrop(f);
        }
      }}
      className="animate-canvas-fade flex-1 flex flex-col h-full w-full overflow-hidden relative select-none min-w-0"
    >
      {/* 隐藏本地图片选择器 */}
      <input
        ref={hiddenImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const targetId = imageTargetNodeIdRef.current;
          if (!file || !targetId) return;
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            if (!dataUrl) return;
            const img = new Image();
            img.onload = () => {
              const ratio = Math.min(180 / Math.max(1, img.width), 116 / Math.max(1, img.height), 1);
              handleUpdateImage(targetId, {
                dataUrl,
                width: Math.max(48, Math.round(img.width * ratio)),
                height: Math.max(36, Math.round(img.height * ratio)),
                name: file.name,
              });
            };
            img.src = dataUrl;
          };
          reader.readAsDataURL(file);
          e.target.value = '';
        }}
      />

      {/* 主内容区域：可选左侧停靠可调大纲 + 全幅画布 + 右侧属性面板（总宽严格守恒） */}
      <div
        ref={canvasStageRowRef}
        className="flex-1 flex flex-row overflow-hidden min-w-0 relative bg-canvas-default"
      >
        {/* 左侧停靠 Xmind 树形大纲导航栏（停靠式不遮挡画布中心主题，支持边缘自由调宽） */}
        {!isZenMode && isOutlineOpen && (
          <>
            <div
              style={{ width: outlinePanelResize.width }}
              className="shrink-0 h-full vk-seam-r bg-canvas-sidebar flex flex-col overflow-hidden select-none min-w-0"
            >
              <div className="h-header px-3 vk-header-bar border-b border-border-subtle flex items-center justify-between gap-1 shrink-0">
                <span className="text-ui-md font-semibold text-fg-primary truncate">大纲导航</span>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    data-testid="outline-fold-sync-toggle"
                    aria-pressed={syncOutlineFoldToCanvas}
                    onClick={() => {
                      setSyncOutlineFoldToCanvas((prev) => {
                        const next = !prev;
                        try {
                          localStorage.setItem('sw_mindmap_outline_fold_sync', next ? '1' : '0');
                        } catch {
                          // ignore storage quota errors
                        }
                        return next;
                      });
                    }}
                    title={
                      syncOutlineFoldToCanvas
                        ? '已开启：大纲折叠与画布同步（点击切回独立折叠）'
                        : '当前：大纲独立折叠，不影响画布（点击切换为同步画布）'
                    }
                    className={`p-1 rounded-item transition-colors ${
                      syncOutlineFoldToCanvas
                        ? 'bg-brand-subtle text-intent-info-fg'
                        : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
                    }`}
                  >
                    {syncOutlineFoldToCanvas ? (
                      <Link2 className="w-3.5 h-3.5" />
                    ) : (
                      <Unlink2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="outline-expand-all-btn"
                    onClick={() => {
                      if (syncOutlineFoldToCanvas) {
                        handleExpandAll();
                      } else {
                        setOutlineCollapsedIds(new Set());
                      }
                    }}
                    title="全部展开"
                    className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
                  >
                    <ChevronsUpDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="outline-collapse-all-btn"
                    onClick={() => {
                      if (syncOutlineFoldToCanvas) {
                        handleCollapseAll();
                      } else if (activeSnapshot) {
                        setOutlineCollapsedIds(
                          new Set(
                            collectCollapsibleNodeIds(
                              activeSnapshot.root,
                              activeSnapshot.floatingTopics,
                              { includeRoot: false }
                            )
                          )
                        );
                      }
                    }}
                    title="全部折叠（保留一级分支）"
                    className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
                  >
                    <ChevronsDownUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="outline-sidebar-add-floating-btn"
                    onClick={() => handleCreateFloatingTopic()}
                    title="新建自由主题"
                    className="p-1 rounded-item text-fg-muted hover:text-violet-300 hover:bg-mist-hover"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOutlineOpen(false)}
                    title="收起大纲导航"
                    className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div
                data-testid="mindmap-outline-sidebar"
                className="flex-1 overflow-auto p-2"
              >
                <div role="tree" aria-label="大纲导航" className="min-w-max space-y-0.5">
                {(() => {
                  const toggleOutlineRowFold = (nodeId: string) => {
                    if (syncOutlineFoldToCanvas) {
                      handleToggleCollapse(nodeId);
                    } else {
                      setOutlineCollapsedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(nodeId)) next.delete(nodeId);
                        else next.add(nodeId);
                        return next;
                      });
                    }
                  };
                  const outlineGroups = buildDocumentOutlineGroups({
                    root: activeSnapshot.root,
                    floatingTopics: activeSnapshot.floatingTopics,
                    zones: activeSnapshot.zones,
                    isNodeCollapsed: syncOutlineFoldToCanvas
                      ? (n) => Boolean(n.collapsed)
                      : (n) => outlineCollapsedIds.has(n.id),
                  });
                  const orderedOutlineIds = outlineGroups.flatMap((g) =>
                    g.rows.map((r) => r.node.id)
                  );
                  return outlineGroups.map((group) => (
                  <React.Fragment key={group.id}>
                    {group.kind !== 'main' && (
                      <div
                        data-outline-nav-group={group.kind}
                        data-outline-nav-zone-id={group.zoneId}
                        className="mt-2.5 pt-2 pb-1 px-2 border-t border-border-subtle flex items-center gap-1.5"
                      >
                        <span
                          className={`w-1.5 h-1.5 shrink-0 ${
                            group.kind === 'zone' ? 'rounded-2xs' : 'rotate-45 rounded-hairline'
                          }`}
                          style={{
                            backgroundColor:
                              group.kind === 'zone' ? group.zoneColor || '#38BDF8' : '#A78BFA',
                          }}
                        />
                        <span className="text-ui-105 font-medium text-fg-muted whitespace-nowrap">
                          {group.kind === 'zone' ? `分区 · ${group.label}` : group.label}
                        </span>
                      </div>
                    )}
                    {group.rows.map((row) => {
                      const { node, depth, treeKind, hasChildren, collapsed, descendantCount } = row;
                      const isCur = selectedIds.includes(node.id);
                      const isFloatingRoot = treeKind === 'floating' && depth === 0;
                      const isMainRootRow = (treeKind ?? 'main') === 'main' && depth === 0;
                      const isRootLockedInSync = hasChildren && syncOutlineFoldToCanvas && Boolean(node.isRoot);
                      const canToggleFold = hasChildren && !isRootLockedInSync;
                      const outlineDropZone =
                        outlineNavDragState?.targetId === node.id ? outlineNavDragState.zone : null;
                      return (
                        <div
                          key={node.id}
                          role="treeitem"
                          tabIndex={0}
                          draggable={!isMainRootRow}
                          data-outline-nav-node={node.id}
                          data-outline-nav-depth={depth}
                          data-outline-nav-kind={treeKind ?? 'main'}
                          data-outline-has-children={hasChildren ? 'true' : 'false'}
                          data-outline-collapsed={collapsed ? 'true' : 'false'}
                          data-outline-selected={isCur ? 'true' : undefined}
                          data-outline-drop-zone={outlineDropZone ?? undefined}
                          aria-selected={isCur}
                          aria-expanded={canToggleFold ? !collapsed : undefined}
                          onDragStart={(e) => {
                            if (isMainRootRow) return;
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', node.id);
                            setOutlineNavDragState({
                              draggedId: node.id,
                              targetId: null,
                              zone: null,
                            });
                          }}
                          onDragOver={(e) => {
                            if (!outlineNavDragState || outlineNavDragState.draggedId === node.id) {
                              return;
                            }
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            const rect = e.currentTarget.getBoundingClientRect();
                            const nextZone = resolveVerticalDropZone({
                              relY: (e.clientY - rect.top) / Math.max(1, rect.height),
                              isRootLevel: depth === 0,
                            });
                            if (
                              outlineNavDragState.targetId !== node.id ||
                              outlineNavDragState.zone !== nextZone
                            ) {
                              setOutlineNavDragState((prev) =>
                                prev ? { ...prev, targetId: node.id, zone: nextZone } : null
                              );
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const srcId =
                              outlineNavDragState?.draggedId || e.dataTransfer.getData('text/plain');
                            const zone =
                              outlineNavDragState?.targetId === node.id
                                ? outlineNavDragState.zone
                                : 'inside';
                            if (srcId && srcId !== node.id && zone) {
                              handleDropNode(srcId, node.id, zone);
                            }
                            setOutlineNavDragState(null);
                          }}
                          onDragEnd={() => setOutlineNavDragState(null)}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              outlineSelectionAnchorRef.current = node.id;
                              focusNodeInViewport(node.id);
                            } else if (e.key === 'ArrowLeft' && canToggleFold && !collapsed) {
                              e.preventDefault();
                              toggleOutlineRowFold(node.id);
                            } else if (e.key === 'ArrowRight' && canToggleFold && collapsed) {
                              e.preventDefault();
                              toggleOutlineRowFold(node.id);
                            }
                          }}
                          onClick={(e) => {
                            if (e.ctrlKey || e.metaKey || e.shiftKey) {
                              e.preventDefault();
                              const res = computeLinearMultiSelection({
                                orderedIds: orderedOutlineIds,
                                selectedIds,
                                anchorId: outlineSelectionAnchorRef.current,
                                clickedId: node.id,
                                ctrlOrMeta: e.ctrlKey || e.metaKey,
                                shift: e.shiftKey,
                              });
                              outlineSelectionAnchorRef.current = res.nextAnchorId;
                              selectOnlyNodes(res.nextSelectedIds);
                              setEditingId(null);
                              setContextMenuTarget(null);
                              return;
                            }
                            outlineSelectionAnchorRef.current = node.id;
                            focusNodeInViewport(node.id);
                          }}
                          style={{ paddingLeft: `${6 + depth * 14}px` }}
                          className={`w-full text-left pr-2.5 py-1 rounded-item text-ui-sm transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                            outlineDropZone === 'inside'
                              ? 'bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400'
                              : isCur
                              ? 'bg-brand-subtle text-intent-info-fg font-medium'
                              : depth === 0
                              ? 'text-fg-primary font-semibold hover:bg-mist-hover'
                              : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                          } ${
                            outlineDropZone === 'before'
                              ? 'border-t-2 border-t-emerald-400'
                              : outlineDropZone === 'after'
                              ? 'border-b-2 border-b-emerald-400'
                              : ''
                          }`}
                          title={node.title}
                        >
                          {canToggleFold ? (
                            <button
                              type="button"
                              data-outline-fold-toggle={node.id}
                              aria-label={collapsed ? '展开下级' : '折叠下级'}
                              aria-expanded={!collapsed}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleOutlineRowFold(node.id);
                              }}
                              className="w-4 h-4 rounded-micro flex items-center justify-center shrink-0 text-fg-muted hover:text-fg-primary hover:bg-white/10 transition-colors"
                            >
                              {collapsed ? (
                                <ChevronRight className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                          ) : isRootLockedInSync ? (
                            <span
                              data-outline-root-sync-locked="true"
                              title="同步画布模式下中心主题始终展开（请折叠一级分支或切回独立折叠）"
                              className="w-4 h-4 flex items-center justify-center shrink-0 text-fg-muted opacity-40"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </span>
                          ) : (
                            <span className="w-4 h-4 flex items-center justify-center shrink-0">
                              {isFloatingRoot ? (
                                <span
                                  className={`w-1.5 h-1.5 rotate-45 rounded-hairline ${
                                    isCur ? 'bg-brand-primary' : 'bg-violet-400'
                                  }`}
                                />
                              ) : (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isCur
                                      ? 'bg-brand-primary'
                                      : depth === 0
                                      ? 'bg-fg-secondary'
                                      : 'bg-fg-subtle'
                                  }`}
                                />
                              )}
                            </span>
                          )}
                          <span className="whitespace-nowrap">{node.title || '未命名主题'}</span>
                          {docSynergy.nodeDocBadges.has(node.id) && (
                            <span
                              data-outline-doc-badge={node.id}
                              title={`关联文档（${docSynergy.nodeDocBadges.get(node.id)?.wordCount ?? 0} 字）`}
                              className="ml-1 text-sky-400/90 shrink-0 flex items-center"
                            >
                              <FileText className="w-3 h-3" />
                            </span>
                          )}
                          {hasChildren && collapsed && descendantCount > 0 && (
                            <span
                              data-outline-collapsed-count={descendantCount}
                              className="ml-1 px-1 py-0 rounded text-ui-2xs font-mono bg-white/10 text-fg-muted shrink-0"
                            >
                              +{descendantCount}
                            </span>
                          )}
                          {isFloatingRoot && (
                            <span className="text-ui-3xs text-violet-300/80 shrink-0 ml-1">自由</span>
                          )}
                        </div>
                      );
                    })}
                  </React.Fragment>
                  ));
                })()}
                </div>
              </div>
            </div>
            <PanelResizeHandle
              isDragging={outlinePanelResize.isDragging}
              onPointerDown={outlinePanelResize.handlePointerDown}
              onDoubleClick={outlinePanelResize.resetWidth}
              onKeyDown={outlinePanelResize.handleKeyDown}
              ariaLabel="调整思维导图大纲导航宽度"
            />
          </>
        )}

        <div
          ref={stageContainerRef}
          className="flex-1 relative overflow-hidden min-w-0 h-full flex flex-col"
        >
          {/* 顶部单行非重叠 HUD（导图/大纲/甘特为悬浮胶囊；并排/文档模式为无遮挡顶条，避免遮挡文档工具栏） */}
          {!isZenMode && (
            <div
              className={
                viewMode === 'split' || viewMode === 'doc'
                  ? 'h-ctrl-lg shrink-0 px-3.5 border-b border-border-subtle bg-canvas-base/85 backdrop-blur-md z-40 flex items-center justify-between gap-2.5'
                  : 'pointer-events-none absolute top-3.5 inset-x-3.5 z-40 flex items-center justify-between gap-2.5'
              }
            >
              {/* 左上角 Xmind 风格悬浮导航与大纲切换胶囊 */}
              <div className="pointer-events-auto h-9 flex items-center gap-1.5 px-2 rounded-surface vk-surface-popover text-xs min-w-0 shrink overflow-hidden">
                <button
                  type="button"
                  onClick={handleBackToPartitions}
                  className="flex items-center gap-1 h-7 px-2 rounded-control text-xs font-medium text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors shrink-0 whitespace-nowrap"
                  title="返回分区管理"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">分区</span>
                </button>
                <div className="w-px h-4 bg-border-default shrink-0" />
                <button
                  type="button"
                  aria-pressed={isOutlineOpen}
                  onClick={() => setIsOutlineOpen((v) => !v)}
                  title={isOutlineOpen ? '收起大纲导航' : '展开大纲导航'}
                  className={`h-7 w-7 rounded-control flex items-center justify-center transition-colors shrink-0 ${
                    isOutlineOpen
                      ? 'bg-brand-subtle text-intent-info-fg border border-brand-border/60'
                      : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                  }`}
                >
                  <ListTree className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-border-default shrink-0" />
                <button
                  type="button"
                  data-testid="mindmap-import-btn"
                  onClick={() => setIoModal({ open: true, mode: 'import' })}
                  title="导入 (.xmind / OPML / MD / JSON)"
                  className="h-7 w-7 rounded-control flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="mindmap-export-btn"
                  onClick={() => setIoModal({ open: true, mode: 'export' })}
                  title="导出 (.xmind / PNG / SVG / PDF / OPML / MD)"
                  className="h-7 w-7 rounded-control flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-border-default shrink-0" />
                {/* 6-Mode View Switcher: 导图 | 并排 | 文档 | 大纲 | 甘特 | 演说 */}
                <div
                  data-testid="mindmap-view-switcher"
                  className="flex items-center gap-0.5 shrink-0"
                >
                  {(
                    [
                      { id: 'map', label: '导图', icon: <Network className="w-3.5 h-3.5" /> },
                      { id: 'split', label: '并排', icon: <Columns2 className="w-3.5 h-3.5" /> },
                      { id: 'doc', label: '文档', icon: <FileText className="w-3.5 h-3.5" /> },
                      { id: 'outliner', label: '大纲', icon: <AlignLeft className="w-3.5 h-3.5" /> },
                      { id: 'gantt', label: '甘特', icon: <GanttChart className="w-3.5 h-3.5" /> },
                      { id: 'pitch', label: '演说', icon: <Presentation className="w-3.5 h-3.5" /> },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      data-view-mode={m.id}
                      aria-pressed={viewMode === m.id}
                      onClick={() => switchViewMode(m.id)}
                      title={m.label}
                      className={`h-7 px-1.5 rounded-control flex items-center gap-1 text-ui-115 transition-colors shrink-0 whitespace-nowrap ${
                        viewMode === m.id
                          ? 'bg-brand-subtle text-intent-info-fg border border-brand-border/60 font-medium'
                          : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover border border-transparent'
                      }`}
                    >
                      {m.icon}
                      <span className="hidden xl:inline">{m.label}</span>
                    </button>
                  ))}
                </div>
                <div className="w-px h-4 bg-border-default hidden xl:block shrink-0" />
                <div className="hidden xl:flex items-center gap-1.5 text-ui-sm text-fg-muted pr-1 min-w-0">
                  <span className="truncate max-w-label-max shrink-0">
                    {activePartition?.name || '默认分区'}
                  </span>
                  <span className="text-fg-subtle shrink-0">/</span>
                  <span className="text-fg-primary font-medium truncate min-w-0">
                    {activeDocument.title}
                  </span>
                </div>
              </div>

              {/* 顶部居中悬浮插入胶囊（仅导图模式展示） */}
              {viewMode === 'map' && (
                <div className="pointer-events-auto shrink-0">
                  <MindMapFloatingToolbar
                  inline
                  selectedCount={selectedIds.length}
                  hasSingleNode={selectedIds.length === 1 && Boolean(selectedNode)}
                  canSummary={summaryEligibleIds.length >= 1}
                  canBoundary={selectedIds.length >= 1 && Boolean(selectedNode)}
                  canTask={selectedIds.length === 1 && Boolean(selectedNode)}
                  hasLabels={selectedNodes.some((n) => Boolean(n.labels && n.labels.length > 0))}
                  hasTaskOrTodo={selectedNodes.some((n) => Boolean(n.task || n.todo))}
                  isRelationshipMode={Boolean(relationshipCreation)}
                  onRelationship={() =>
                    relationshipCreation
                      ? setRelationshipCreation(null)
                      : handleStartOrCreateRelationship()
                  }
                  onSummary={handleInsertSummary}
                  onBoundary={handleInsertBoundary}
                  onZone={() => {
                    const cx =
                      viewportSize.width > 0
                        ? Math.round((viewportSize.width / 2 - pan.x) / zoom) - 140
                        : 320;
                    const cy =
                      viewportSize.height > 0
                        ? Math.round((viewportSize.height / 2 - pan.y) / zoom) - 90
                        : 200;
                    handleCreateZone(cx, cy);
                  }}
                  onLabel={() => selectedId && setPopover({ type: 'label', nodeId: selectedId })}
                  onTask={() => selectedId && setPopover({ type: 'task', nodeId: selectedId })}
                  onFloatingTopic={() => handleCreateFloatingTopic()}
                  onCallout={handleAddCallout}
                  onNote={() => selectedId && setPopover({ type: 'note', nodeId: selectedId })}
                  onTodo={() => {
                    if (selectedIds.length >= 2) {
                      handleBatchToggleTodoPresence(selectedIds);
                    } else if (selectedId) {
                      handleToggleTodoPresence(selectedId);
                    }
                  }}
                  onTopicLink={() =>
                    selectedId && setPopover({ type: 'topicLink', nodeId: selectedId })
                  }
                  onFocusWebLink={() =>
                    selectedId && setPopover({ type: 'webLink', nodeId: selectedId })
                  }
                  onImage={() => selectedId && handleTriggerImagePicker(selectedId)}
                  onEquation={() =>
                    selectedId && setPopover({ type: 'equation', nodeId: selectedId })
                  }
                    onAttachment={() =>
                      selectedId && setPopover({ type: 'attachment', nodeId: selectedId })
                    }
                  />
                </div>
              )}

              {/* 右上角互斥面板切换胶囊（标记 Marker | 格式 Format，对齐 Xmind 面板机制） */}
              <div className="pointer-events-auto h-9 flex items-center gap-0.5 px-1 rounded-surface vk-surface-popover shrink-0">
                <button
                  type="button"
                  aria-pressed={rightPanelMode === 'marker'}
                  onClick={() =>
                    setRightPanelMode((m) => (m === 'marker' ? 'closed' : 'marker'))
                  }
                  title={rightPanelMode === 'marker' ? '收起标记面板' : '展开标记面板'}
                  className={`h-7 w-7 rounded-control flex items-center justify-center transition-colors cursor-pointer ${
                    rightPanelMode === 'marker'
                      ? 'bg-brand-subtle text-intent-info-fg border border-brand-border/60'
                      : 'text-fg-secondary hover:bg-mist-hover hover:text-fg-primary'
                  }`}
                >
                  <SmilePlus className="w-4 h-4" />
                </button>
                <div className="w-px h-4 bg-border-default mx-0.5" />
                <button
                  type="button"
                  aria-pressed={rightPanelMode === 'format'}
                  onClick={() =>
                    setRightPanelMode((m) => (m === 'format' ? 'closed' : 'format'))
                  }
                  title={rightPanelMode === 'format' ? '收起格式面板' : '展开格式面板'}
                  className={`h-7 w-7 rounded-control flex items-center justify-center transition-colors cursor-pointer ${
                    rightPanelMode === 'format'
                      ? 'bg-brand-subtle text-intent-info-fg border border-brand-border/60'
                      : 'text-fg-secondary hover:bg-mist-hover hover:text-fg-primary'
                  }`}
                >
                  <PanelRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* 导入/导出状态提示条（含原生保存定位目录与拖入错误提示） */}
          {ioNotice && (
            <div
              data-testid="mindmap-io-toast"
              className={`absolute top-14 left-1/2 -translate-x-1/2 z-50 max-w-[78%] px-3 py-1.5 rounded-soft border backdrop-blur-md shadow-xl flex items-center gap-2 text-xs ${
                ioNotice.kind === 'error'
                  ? 'bg-rose-950/90 border-rose-500/45 text-rose-100'
                  : 'bg-emerald-950/90 border-emerald-500/45 text-emerald-100'
              }`}
            >
              <span className="truncate">{ioNotice.text}</span>
              {ioNotice.path && (
                <button
                  type="button"
                  onClick={() => void revealSavedFile(ioNotice.path!)}
                  className="px-1.5 py-0.5 rounded bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-50 text-ui-xs shrink-0 cursor-pointer"
                >
                  打开所在文件夹
                </button>
              )}
              <button
                type="button"
                aria-label="关闭提示"
                onClick={() => setIoNotice(null)}
                className="p-0.5 rounded hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 仅显示当前分支面包屑栏 (Branch-Only Focus Bar) */}
          {branchFocus?.isFocused && (
            <div
              data-testid="branch-focus-bar"
              className="absolute top-14 left-3.5 z-40 h-8 px-2.5 rounded-surface vk-surface-popover border-brand-border flex items-center gap-1 text-ui-115 max-w-[65%] overflow-x-auto"
            >
              <Crosshair className="w-3.5 h-3.5 text-intent-info-fg shrink-0" />
              {branchFocus.breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.id}>
                  {idx > 0 && <ChevronRight className="w-3 h-3 text-fg-subtle shrink-0" />}
                  <button
                    type="button"
                    onClick={() =>
                      setBranchFocusId(idx === 0 ? null : crumb.id)
                    }
                    className={`px-1.5 py-0.5 rounded-item truncate max-w-tag-max transition-colors ${
                      idx === branchFocus.breadcrumbs.length - 1
                        ? 'text-fg-primary font-medium'
                        : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                    }`}
                  >
                    {crumb.title}
                  </button>
                </React.Fragment>
              ))}
              <button
                type="button"
                data-testid="exit-branch-focus-btn"
                onClick={() => setBranchFocusId(null)}
                className="ml-1 px-1.5 py-0.5 rounded-item text-ui-xs text-intent-info-fg hover:bg-brand-subtle shrink-0"
              >
                全图
              </button>
            </div>
          )}

          {/* 关联线交互态极简取消胶囊 */}
          {relationshipCreation && (
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 px-3 py-1 rounded-full vk-surface-popover border-brand-border text-ui-115 text-intent-info-fg">
              <span>{relationshipCreation.sourceId ? '点击目标节点连接' : '点击起点节点'}</span>
              <button
                type="button"
                onClick={() => setRelationshipCreation(null)}
                className="text-fg-secondary hover:text-fg-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {viewMode === 'outliner' ? (
            <MindMapOutlinerView
              root={activeSnapshot.root}
              floatingTopics={activeSnapshot.floatingTopics}
              zones={activeSnapshot.zones}
              selectedId={selectedId}
              numberingMap={numberingMap}
              numberingEntryMap={numberingEntryMap}
              dataMasking={dataMasking}
              onSelectNode={(id) => selectOnlyNodes([id])}
              onUpdateTitle={handleUpdateTitle}
              onToggleCollapse={handleToggleCollapse}
              onToggleTodo={handleToggleTodo}
              onToggleTodoPresence={handleToggleTodoPresence}
              onIndent={handleOutlinerIndent}
              onOutdent={handleOutlinerOutdent}
              onAddNext={handleOutlinerAddNext}
              onAddChild={handleOutlinerAddChild}
              onAddFloatingTopic={() => handleCreateFloatingTopic() ?? null}
              onDeleteNode={handleOutlinerDeleteNode}
              onMoveNode={handleDropNode}
              onOpenPopover={(kind, nodeId) => setPopover({ type: kind, nodeId })}
            />
          ) : viewMode === 'gantt' ? (
            <MindMapGanttView
              docTitle={activeDocument.title}
              root={activeSnapshot.root}
              onUpdateNodeTask={handleUpdateTask}
              onAddTaskNode={handleGanttAddTaskNode}
              onPushToWorkbenchTasks={handlePushTasksToWorkbench}
              onPullFromWorkbenchTasks={handlePullTasksFromWorkbench}
              onJumpToNode={(nodeId) => {
                setViewMode('map');
                requestAnimationFrame(() => focusNodeInViewport(nodeId));
              }}
            />
          ) : viewMode === 'doc' ? (
            <div className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col">
              {renderDocSynergyPane('doc')}
            </div>
          ) : viewMode === 'split' && !splitLayout.splitAllowed ? (
            <div
              data-testid="mindmap-doc-split-degraded"
              className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col"
            >
              <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/25 flex items-center justify-between gap-2 text-ui-xs text-amber-200 shrink-0">
                <span>当前窗口较窄，已自动切换为单栏文档协同视图</span>
                <button
                  type="button"
                  onClick={() => switchViewMode('map')}
                  className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-fg-primary transition-colors shrink-0"
                >
                  切回导图
                </button>
              </div>
              <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
                {renderDocSynergyPane('split')}
              </div>
            </div>
          ) : (
            <div
              data-testid={viewMode === 'split' ? 'mindmap-doc-split-stage' : undefined}
              className="flex-1 min-h-0 min-w-0 flex relative overflow-hidden"
            >
              <div
                data-testid={viewMode === 'split' ? 'mindmap-split-canvas-pane' : undefined}
                style={
                  viewMode === 'split'
                    ? { width: `${splitLayout.mapWidthPx}px` }
                    : undefined
                }
                className={
                  viewMode === 'split'
                    ? 'relative h-full shrink-0 overflow-hidden min-w-0'
                    : 'relative flex-1 h-full overflow-hidden min-w-0'
                }
              >
                <MindMapCanvas
                  root={branchFocus?.displayRoot ?? activeSnapshot.root}
                  floatingTopics={branchFocus?.isFocused ? [] : activeSnapshot.floatingTopics}
                  relationships={branchFocus?.isFocused ? [] : activeSnapshot.relationships}
                  zones={branchFocus?.isFocused ? [] : activeSnapshot.zones}
                  rootOffset={activeDocument.rootOffset}
                  onMoveMainTree={handleMoveMainTree}
                  selectedId={selectedId}
                  selectedIds={selectedIds}
                  editingId={editingId}
                  selectedRelationshipId={selectedRelationshipId}
                  selectedBoundaryId={selectedBoundaryRef?.boundaryId ?? null}
                  selectedSummaryId={selectedSummaryRef?.summaryId ?? null}
                  selectedZoneId={selectedZoneId}
                  selectedCalloutId={selectedCalloutRef?.calloutId ?? null}
                  onSelectSummary={(hostNodeId, summaryId) => {
                    clearNodeSelection();
                    clearSecondarySelections();
                    setSelectedSummaryRef({ hostNodeId, summaryId });
                  }}
                  relationshipCreation={relationshipCreation}
                  onCompleteRelationshipCreation={handleCompleteRelationshipCreation}
                  onSelectNode={(id) => {
                    outlineSelectionAnchorRef.current = id;
                    selectOnlyNodes([id]);
                    setEditingId(null);
                    setContextMenuTarget(null);
                  }}
                  onSelectNodes={(ids) => {
                    outlineSelectionAnchorRef.current = ids[ids.length - 1] ?? null;
                    selectOnlyNodes(ids);
                    setEditingId(null);
                    setContextMenuTarget(null);
                  }}
                  onClearSelection={() => {
                    void synergyFlushRef.current?.();
                    outlineSelectionAnchorRef.current = null;
                    clearNodeSelection();
                    clearSecondarySelections();
                    setEditingId(null);
                    setContextMenuTarget(null);
                  }}
                  onSelectRelationship={(id) => {
                    clearNodeSelection();
                    clearSecondarySelections();
                    setSelectedRelationshipId(id);
                  }}
                  onUpdateRelationship={handleUpdateRelationship}
                  onSelectBoundary={(hostNodeId, boundaryId) => {
                    clearNodeSelection();
                    clearSecondarySelections();
                    setSelectedBoundaryRef({ hostNodeId, boundaryId });
                  }}
                  onUpdateBoundaryTitle={(hostNodeId, boundaryId, title) =>
                    handleUpdateBoundary(hostNodeId, boundaryId, { title })
                  }
                  onUpdateBoundary={handleUpdateBoundary}
                  onDeleteBoundary={(hostNodeId, boundaryId) => {
                    mutateNode(hostNodeId, (node) => {
                      node.boundaries = (node.boundaries ?? []).filter((b) => b.id !== boundaryId);
                    });
                    setSelectedBoundaryRef(null);
                  }}
                  autoEditBoundaryKey={autoEditBoundaryKey}
                  onBoundaryContextMenu={(hostNodeId, boundaryId, cx, cy, anchorRect) =>
                    setContextMenuTarget({
                      kind: 'boundary',
                      x: cx,
                      y: cy,
                      anchorRect,
                      hostNodeId,
                      boundaryId,
                    })
                  }
                  onSelectZone={(id) => {
                    clearNodeSelection();
                    clearSecondarySelections();
                    setSelectedZoneId(id);
                  }}
                  onUpdateZone={handleUpdateZone}
                  onMoveZoneWithEnclosed={handleMoveZoneWithEnclosed}
                  onDeleteZone={(id) => {
                    commitSnapshot((snap) => ({
                      ...snap,
                      zones: snap.zones.filter((z) => z.id !== id),
                    }));
                    setSelectedZoneId(null);
                  }}
                  onZoneContextMenu={(zoneId, cx, cy, anchorRect) => {
                    const zone = activeSnapshot.zones.find((z) => z.id === zoneId);
                    if (zone) setContextMenuTarget({ kind: 'zone', x: cx, y: cy, anchorRect, zone });
                  }}
                  onRelationshipContextMenu={(relId, cx, cy) => {
                    const rel = activeSnapshot.relationships.find((r) => r.id === relId);
                    if (rel) {
                      setContextMenuTarget({
                        kind: 'relationship',
                        x: cx,
                        y: cy,
                        relationship: rel,
                      });
                    }
                  }}
                  onSelectCallout={(hostNodeId, calloutId) => {
                    clearNodeSelection();
                    clearSecondarySelections();
                    setSelectedCalloutRef({ hostNodeId, calloutId });
                  }}
                  onUpdateCallout={handleUpdateCallout}
                  onCalloutContextMenu={(hostNodeId, calloutId, cx, cy, anchorRect) =>
                    setContextMenuTarget({
                      kind: 'callout',
                      x: cx,
                      y: cy,
                      anchorRect,
                      hostNodeId,
                      calloutId,
                    })
                  }
                  autoEditCalloutKey={autoEditCalloutKey}
                  onDoubleClickCanvas={(cx, cy) => handleCreateFloatingTopic(cx, cy)}
                  onMoveFloatingTopic={handleMoveFloatingTopic}
                  onStartEdit={(id) => {
                    selectOnlyNodes([id]);
                    setEditSelectionMode('end');
                    setEditingSeed(null);
                    setEditingId(id);
                    setContextMenuTarget(null);
                  }}
                  editingSeed={editingSeed}
                  editSelectionMode={editSelectionMode}
                  onUpdateTitle={handleUpdateTitle}
                  onCancelEdit={handleCancelEdit}
                  onCommitAndAddChild={addChildToNode}
                  onCommitAndNavigate={(id, dir) =>
                    navigateToNeighbor(dir, { fromNodeId: id })
                  }
                  pan={pan}
                  onPanChange={setPan}
                  zoom={zoom}
                  onZoomChange={handleZoomChange}
                  layoutDirection={layoutDirection}
                  branchStyle={branchStyle}
                  canvasBg={canvasBg}
                  canvasBgColor={canvasBgColor}
                  compactLayout={compactLayout}
                  taperedBranch={taperedBranch}
                  globalBranchLineWidth={globalBranchLineWidth}
                  globalFontFamily={globalFontFamily}
                  cjkFontFamily={cjkFontFamily}
                  rainbowBranch={rainbowBranch}
                  rainbowPaletteId={rainbowPaletteId}
                  branchColor={branchColor}
                  skeletonId={skeletonId}
                  themeId={themeId}
                  customThemes={storage.customThemes}
                  justifyAlignment={justifyAlignment}
                  autoColorFloating={autoColorFloating}
                  autoColorRelationships={autoColorRelationships}
                  onToggleCollapse={handleToggleCollapse}
                  onLayoutResultChange={handleLayoutResultChange}
                  onNodeContextMenu={(nodeId, cx, cy, anchorRect) => {
                    const hit = findNodeInSnapshot(activeSnapshot, nodeId);
                    if (!hit) return;
                    const siblings = hit.parent?.children ?? [];
                    const idx = siblings.findIndex((c) => c.id === hit.node.id);
                    if (!selectedIds.includes(nodeId)) {
                      selectOnlyNodes([nodeId]);
                    }
                    setEditingId(null);
                    setContextMenuTarget({
                      kind: 'node',
                      x: cx,
                      y: cy,
                      anchorRect,
                      node: hit.node,
                      isTreeRoot: hit.isTreeRoot,
                      isSummaryTopic: hit.isSummaryTopic,
                      selectedCount: selectedIds.includes(nodeId) ? selectedIds.length : 1,
                      canMoveUp: idx > 0,
                      canMoveDown: idx >= 0 && idx < siblings.length - 1,
                    });
                  }}
                  onCanvasContextMenu={(clientX, clientY, canvasX, canvasY) => {
                    setContextMenuTarget({ kind: 'canvas', x: clientX, y: clientY, canvasX, canvasY });
                  }}
                  onOpenLink={handleOpenLink}
                  onToggleTodo={handleToggleTodo}
                  onUpdateLabels={handleUpdateLabels}
                  onUpdateImage={handleUpdateImage}
                  onOpenPopover={(kind, nodeId) => setPopover({ type: kind, nodeId })}
                  onJumpTopicLink={(targetId) => focusNodeInViewport(targetId)}
                  onJumpCrossSheetLink={handleJumpCrossSheetLink}
                  onFilterLabel={(label) => {
                    setSearchQuery(label);
                    setIsSearchOpen(true);
                  }}
                  searchMatchIds={searchMatchIds}
                  activeSearchId={activeSearchId}
                  numberingMap={numberingMap}
                  numberingEntryMap={numberingEntryMap}
                  spotlightActive={filterSpotlight.active}
                  spotlightMatchedIds={filterSpotlight.matchedIds}
                  spotlightVisiblePathIds={filterSpotlight.visiblePathIds}
                  showTopicCount={showTopicCount}
                  expandAllNotes={expandAllNotes}
                  dataMasking={dataMasking}
                  isMapShotMode={isMapShotMode}
                  isHandMode={isHandMode || isSpacePanHeld}
                  onCanvasPanActivity={handleCanvasPanActivity}
                  onCompleteMapShot={(r) => void handleCompleteMapShot(r)}
                  onCancelMapShot={() => setIsMapShotMode(false)}
                  onPreviewImage={(nid) => setLightboxNodeId(nid)}
                  nodeDocBadges={docSynergy.nodeDocBadges}
                  onOpenNodeDoc={openNodeInDocSplit}
                  onViewportSizeChange={setViewportSize}
                  onDropNode={handleDropNode}
                  onDropNodes={handleDropNodes}
                  onDetachToFloating={handleDetachToFloating}
                />

                {/* 左下角多画布标签栏 (Multi-Sheet Tabs) */}
                {!isZenMode && activeDocument.sheets && activeDocument.activeSheetId && (
                  <MindMapSheetTabs
                    sheets={activeDocument.sheets}
                    activeSheetId={activeDocument.activeSheetId}
                    onSelectSheet={handleSelectSheet}
                    onAddSheet={handleAddSheet}
                    onRenameSheet={handleRenameSheet}
                    onDuplicateSheet={handleDuplicateSheet}
                    onDeleteSheet={handleDeleteSheet}
                  />
                )}

                {/* 画布底部纤细水平滑动条 + 右侧纤细垂直滑动条 */}
                {(viewMode === 'map' || viewMode === 'split') && (
                  <MindMapCanvasScrollbars
                    bounds={layoutBounds}
                    viewportSize={viewportSize}
                    pan={pan}
                    zoom={zoom}
                    isLightSurface={activeThemeProfile.surfaceMode === 'light'}
                    onPanChange={setPan}
                  />
                )}
              </div>

              {viewMode === 'split' && (
                <>
                  <PanelResizeHandle
                    isDragging={isSplitDragging}
                    onPointerDown={startSplitDividerDrag}
                    onDoubleClick={docSynergy.resetSplitMapRatio}
                    onKeyDown={nudgeSplitDividerKey}
                    ariaLabel="拖拽调整导图与文档分屏比例（双击恢复 60:40）"
                  />
                  <div className="flex-1 h-full min-w-0 overflow-hidden">
                    {renderDocSynergyPane('split')}
                  </div>
                </>
              )}
            </div>
          )}

          {/* 交互式矩阵 / 树形表格快捷增行/增列浮条 */}
          {viewMode === 'map' &&
            (layoutDirection === 'matrix' || layoutDirection === 'treetable') && (
              <div
                data-testid="mindmap-matrix-controls"
                className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 h-8 px-2 rounded-surface vk-surface-popover border border-white/15 flex items-center gap-1.5 text-ui-xs text-slate-200 shadow-lg select-none"
              >
                <span className="text-slate-400 px-1">
                  {layoutDirection === 'matrix' ? '矩阵编辑' : '树表编辑'}
                </span>
                <button
                  type="button"
                  data-testid="mindmap-matrix-add-row-btn"
                  onClick={handleMatrixAddRow}
                  className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 cursor-pointer"
                >
                  + 新增行
                </button>
                <button
                  type="button"
                  data-testid="mindmap-matrix-add-col-btn"
                  onClick={handleMatrixAddCol}
                  className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 cursor-pointer"
                >
                  + 新增列
                </button>
              </div>
            )}

          {/* 标记与贴纸浮动图例卡片 */}
          <MindMapMarkerLegend
            visible={showMarkerLegend && viewMode === 'map'}
            root={activeSnapshot.root}
            floatingTopics={activeSnapshot.floatingTopics}
            onFilterByMarker={(markerId) => {
              setFilterCriteria((prev) => ({
                ...prev,
                markers: prev.markers?.includes(markerId)
                  ? prev.markers.filter((x) => x !== markerId)
                  : [...(prev.markers ?? []), markerId],
              }));
              setIsSearchOpen(true);
            }}
            onClose={() => updateActiveDocConfig({ showMarkerLegend: false })}
          />

          {/* 查找 / 替换 / 属性过滤高亮浮层 (Ctrl+F / Ctrl+H) */}
          <MindMapFilterBar
            isOpen={isSearchOpen}
            initialReplaceOpen={isReplaceOpen}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            matchCount={searchMatchIds.length}
            activeMatchIdx={searchMatchIdx}
            onStepSearch={handleStepSearch}
            onReplaceOne={handleReplaceOne}
            onReplaceAll={handleReplaceAll}
            filterCriteria={filterCriteria}
            onFilterChange={setFilterCriteria}
            filterMatchCount={filterSpotlight.matchedIds.size}
            allLabels={allDocLabels}
            searchInputRef={searchInputRef}
            onClose={() => {
              setIsSearchOpen(false);
              setIsReplaceOpen(false);
            }}
          />

          {/* 右下角 Xmind 风格计数、检索、打码、快捷键、缩放步进、适应画布与专注模式 HUD（仅非文档协同模式显示在舞台右下，避免遮挡文档编辑区） */}
          {viewMode !== 'split' && viewMode !== 'doc' && (
          <div className="absolute bottom-5 right-3.5 z-30 h-8 flex items-center gap-1 px-2 rounded-surface vk-surface-popover text-ui-115 text-fg-secondary tabular-nums select-none">
            <span className="px-1 text-fg-muted">主题 {allNodeOptions.length}</span>
            <div className="w-px h-3.5 bg-border-default mx-0.5" />
            <button
              type="button"
              data-testid="mindmap-search-trigger-btn"
              onClick={() => {
                setIsSearchOpen((v) => !v);
                requestAnimationFrame(() => searchInputRef.current?.focus());
              }}
              title="查找 / 替换 / 筛选 (Ctrl+F)"
              className={`h-6 w-6 rounded-item flex items-center justify-center transition-colors ${
                isSearchOpen || filterSpotlight.active
                  ? 'bg-brand-subtle text-intent-info-fg'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="mindmap-masking-btn"
              aria-pressed={dataMasking}
              onClick={() => updateActiveDocConfig({ dataMasking: !dataMasking })}
              title={dataMasking ? '关闭隐私打码' : '隐私打码 (投屏脱敏)'}
              className={`h-6 w-6 rounded-item flex items-center justify-center transition-colors ${
                dataMasking
                  ? 'bg-brand-subtle text-intent-info-fg'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="mindmap-mapshot-btn"
              aria-pressed={isMapShotMode}
              onClick={() => {
                setViewMode('map');
                setIsHandMode(false);
                setIsMapShotMode((v) => !v);
              }}
              title="区域截图 (Map Shot)"
              className={`h-6 w-6 rounded-item flex items-center justify-center transition-colors ${
                isMapShotMode
                  ? 'bg-brand-subtle text-intent-info-fg'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="mindmap-quick-entry-btn"
              onClick={() => setIsQuickEntryOpen(true)}
              title="灵感速记 Quick Entry (Ctrl+Shift+M)"
              className="h-6 w-6 rounded-item flex items-center justify-center text-fg-secondary hover:text-amber-300 hover:bg-mist-hover transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="mindmap-snapshots-btn"
              onClick={() => setIsSnapshotModalOpen(true)}
              title="历史快照与差异对比"
              className="h-6 w-6 rounded-item flex items-center justify-center text-fg-secondary hover:text-amber-300 hover:bg-mist-hover transition-colors"
            >
              <Clock className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="mindmap-agent-mcp-btn"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { section: 'mcp' } })
                )
              }
              title="打开设置 → MCP 接入与能力图谱"
              className="h-6 w-6 rounded-item flex items-center justify-center text-fg-secondary hover:text-sky-300 hover:bg-mist-hover transition-colors"
            >
              <Bot className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="mindmap-keyassist-btn"
              onClick={() => setIsKeyAssistOpen(true)}
              title="快捷键速查 (Ctrl+/)"
              className="h-6 w-6 rounded-item flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-3.5 bg-border-default mx-0.5" />
            <button
              type="button"
              onClick={() => handleZoomChange(Math.max(0.35, Math.round((zoom - 0.1) * 100) / 100))}
              title="缩小"
              className="h-6 w-6 rounded-item flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleResetViewAndRecenter}
              title="重置 100% 并居中"
              className="min-w-key-min h-6 px-1 rounded-item text-center hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => handleZoomChange(Math.min(2.2, Math.round((zoom + 0.1) * 100) / 100))}
              title="放大"
              className="h-6 w-6 rounded-item flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Plus className="w-3 h-3" />
            </button>
            <div className="w-px h-3.5 bg-border-default mx-0.5" />
            <button
              type="button"
              data-testid="mindmap-hand-tool-btn"
              aria-pressed={isHandMode}
              onClick={() => {
                setViewMode('map');
                setIsMapShotMode(false);
                setRelationshipCreation(null);
                setIsHandMode((v) => !v);
              }}
              title={
                isHandMode
                  ? '退出画布拖曳手型工具 (Esc)'
                  : '画布拖曳手型工具 (左键拖曳平移，亦可按住空格临时拖曳)'
              }
              className={`h-6 w-6 rounded-item flex items-center justify-center transition-colors ${
                isHandMode
                  ? 'bg-brand-subtle text-intent-info-fg'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitToCanvas}
              title="适应画布 (Fit Map)"
              className="h-6 w-6 rounded-item flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-pressed={isZenMode}
              onClick={() => setIsZenMode((v) => !v)}
              title={isZenMode ? '退出专注模式' : '专注模式 (隐藏周边工具栏)'}
              className={`h-6 w-6 rounded-item flex items-center justify-center transition-colors ${
                isZenMode
                  ? 'bg-brand-subtle text-intent-info-fg'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <Focus className="w-3.5 h-3.5" />
            </button>
          </div>
          )}
        </div>

        {/* 右侧正交检查器（格式 Format / 标记 Marker 互斥共享 268px 抽屉，专注模式下自动收起） */}
        {!isZenMode && rightPanelMode !== 'closed' && (
          <MindMapStylePanel
            panelMode={rightPanelMode}
            selectedNode={selectedNode}
            selectedNodes={selectedNodes}
            selectedNodeMeta={selectedNodeMeta}
            selectedMultiNumberingMeta={selectedMultiNumberingMeta}
            selectedNodeRoleMap={selectedNodeRoleMap}
            selectedSummary={selectedSummaryObj}
            selectedRelationship={selectedRelationship}
            selectedBoundary={selectedBoundaryObj}
            selectedZone={selectedZone}
            selectedCallout={selectedCalloutObj}
            canGroupSelectionAsOverlay={canGroupSelectionAsOverlay}
            copiedStyle={copiedStyle}
            layoutDirection={layoutDirection}
            branchStyle={branchStyle}
            canvasBg={canvasBg}
            canvasBgColor={canvasBgColor}
            compactLayout={compactLayout}
            taperedBranch={taperedBranch}
            globalBranchLineWidth={globalBranchLineWidth}
            globalFontFamily={globalFontFamily}
            cjkFontFamily={cjkFontFamily}
            rainbowBranch={rainbowBranch}
            rainbowPaletteId={rainbowPaletteId}
            branchColor={branchColor}
            themeId={themeId}
            skeletonId={skeletonId}
            justifyAlignment={justifyAlignment}
            autoColorFloating={autoColorFloating}
            autoColorRelationships={autoColorRelationships}
            customThemes={storage.customThemes}
            onUpdateNodeStyle={handleUpdateNodeStyle}
            onUpdateNodeStructure={(nodeId, structure) =>
              mutateNode(nodeId, (n) => {
                n.structure = structure;
              })
            }
            onUpdateNodeNumbering={handleUpdateNodeNumbering}
            onApplyNumberingToSiblings={handleApplyNumberingToSiblings}
            showTopicCount={showTopicCount}
            showMarkerLegend={showMarkerLegend}
            expandAllNotes={expandAllNotes}
            dataMasking={dataMasking}
            onShowTopicCountChange={(v) => updateActiveDocConfig({ showTopicCount: v })}
            onShowMarkerLegendChange={(v) => updateActiveDocConfig({ showMarkerLegend: v })}
            onSetSticker={handleSetNodeSticker}
            onExpandAllNotesChange={(v) => updateActiveDocConfig({ expandAllNotes: v })}
            onDataMaskingChange={(v) => updateActiveDocConfig({ dataMasking: v })}
            onBatchUpdateNodeStyle={handleBatchUpdateNodeStyle}
            onBatchUpdateNodeStructure={handleBatchUpdateNodeStructure}
            onBatchUpdateNodeNumbering={handleBatchUpdateNodeNumbering}
            onBatchUpdateImage={handleBatchUpdateImage}
            onBatchToggleMarker={handleBatchToggleMarker}
            onBatchMutateLabels={handleBatchMutateLabels}
            onCopyStyle={handleCopyStyle}
            onPasteStyle={handlePasteStyle}
            onSyncStyleToSiblings={handleSyncStyleToSiblings}
            onSyncStyleToSameDepth={handleSyncStyleToSameDepth}
            onResetBatchStyles={handleResetBatchStyles}
            onInsertBoundaryFromSelection={handleInsertBoundary}
            onInsertSummaryFromSelection={handleInsertSummary}
            onToggleMarker={handleToggleMarker}
            onUpdateLabels={handleUpdateLabels}
            onUpdateImage={handleUpdateImage}
            onOpenPopover={(kind, nodeId) => setPopover({ type: kind, nodeId })}
            onUpdateSummary={handleUpdateSummary}
            onDeleteSummary={handleDeleteSummary}
            onSelectSummaryTopic={(topicId) => selectOnlyNodes([topicId])}
            onUpdateRelationship={handleUpdateRelationship}
            onDeleteRelationship={(id) => {
              commitSnapshot((snap) => ({
                ...snap,
                relationships: snap.relationships.filter((r) => r.id !== id),
              }));
              setSelectedRelationshipId(null);
            }}
            onUpdateBoundary={handleUpdateBoundary}
            onAddSummaryForBoundary={handleInsertSummaryForBoundary}
            onDeleteBoundary={(hostNodeId, boundaryId) => {
              mutateNode(hostNodeId, (node) => {
                node.boundaries = (node.boundaries ?? []).filter((b) => b.id !== boundaryId);
              });
              setSelectedBoundaryRef(null);
            }}
            onUpdateZone={handleUpdateZone}
            onFitZoneToContent={handleFitZoneToContent}
            onZoneZOrder={handleZoneZOrder}
            onDuplicateZone={handleDuplicateZone}
            onClearZoneContent={handleClearZoneContent}
            onAlignFloatingTopics={
              selectedFloatingRootCount >= 2 ? handleAlignFloatingTopics : undefined
            }
            onDistributeFloatingTopics={
              selectedFloatingRootCount >= 3 ? handleDistributeFloatingTopics : undefined
            }
            onPreviewImage={(nid) => setLightboxNodeId(nid)}
            onDeleteZone={(id) => {
              commitSnapshot((snap) => ({
                ...snap,
                zones: snap.zones.filter((z) => z.id !== id),
              }));
              setSelectedZoneId(null);
            }}
            onUpdateCallout={handleUpdateCallout}
            onDeleteCallout={(hostNodeId, calloutId) => {
              mutateNode(hostNodeId, (node) => {
                node.callouts = (node.callouts ?? []).filter((c) => c.id !== calloutId);
              });
              setSelectedCalloutRef(null);
            }}
            onLayoutDirectionChange={(dir) => updateActiveDocConfig({ layout: dir })}
            onBranchStyleChange={(s) => updateActiveDocConfig({ branchStyle: s })}
            onCanvasBgChange={(bg) => updateActiveDocConfig({ canvasBg: bg })}
            onCanvasBgColorChange={(c) => updateActiveDocConfig({ canvasBgColor: c })}
            onCompactLayoutChange={(v) => updateActiveDocConfig({ compactLayout: v })}
            onTaperedBranchChange={(v) => updateActiveDocConfig({ taperedBranch: v })}
            onGlobalBranchLineWidthChange={(w) =>
              updateActiveDocConfig({ globalBranchLineWidth: w })
            }
            onGlobalFontFamilyChange={(f) => updateActiveDocConfig({ globalFontFamily: f })}
            onCjkFontFamilyChange={(f) => updateActiveDocConfig({ cjkFontFamily: f })}
            onRainbowBranchChange={(v) => updateActiveDocConfig({ rainbowBranch: v })}
            onRainbowPaletteChange={(p) => updateActiveDocConfig({ rainbowPaletteId: p })}
            onBranchColorChange={(c) => updateActiveDocConfig({ branchColor: c })}
            onSkeletonChange={(s) => {
              const sk = MINDMAP_SKELETON_PRESETS.find((p) => p.id === s);
              updateActiveDocConfig({
                skeletonId: s,
                ...(sk
                  ? {
                      ...(sk.branchStyle ? { branchStyle: sk.branchStyle } : {}),
                      globalBranchLineWidth: sk.globalBranchLineWidth,
                      taperedBranch: sk.taperedBranch ?? false,
                    }
                  : {}),
              });
            }}
            onJustifyAlignmentChange={(v) => updateActiveDocConfig({ justifyAlignment: v })}
            onAutoColorFloatingChange={(v) => updateActiveDocConfig({ autoColorFloating: v })}
            onAutoColorRelationshipsChange={(v) =>
              updateActiveDocConfig({ autoColorRelationships: v })
            }
            onApplyColorTheme={handleApplyColorTheme}
            onSaveCustomTheme={handleSaveCustomTheme}
            onOpenThemeEditor={(editingTheme) =>
              setThemeEditorState({ isOpen: true, editingTheme: editingTheme ?? null })
            }
            onRenameCustomTheme={handleRenameCustomTheme}
            onDuplicateCustomTheme={handleDuplicateCustomTheme}
            onDeleteCustomTheme={handleDeleteCustomTheme}
            onResetNodeStyle={handleResetNodeStyle}
          />
        )}
      </div>

      {/* 右键分组上下文菜单（节点 + 空白画布） */}
      {contextMenuTarget && (
        <MindMapContextMenu
          target={contextMenuTarget}
          onAddChild={handleAddChild}
          onAddSibling={handleAddSibling}
          onAddSiblingBefore={handleInsertTopicBefore}
          onInsertParentTopic={handleInsertParentTopic}
          onShowBranchOnly={() => {
            if (contextMenuTarget.kind === 'node' && !contextMenuTarget.node.isRoot) {
              setBranchFocusId(contextMenuTarget.node.id);
              selectOnlyNodes([contextMenuTarget.node.id]);
            }
          }}
          onKeepTextOnly={handleKeepTextOnly}
          onFoldToLevel={handleFoldToLevel}
          onDuplicate={handleDuplicateNode}
          onCut={handleCutNodes}
          onCopy={handleCopyNodes}
          onPasteAsChild={() => {
            if (contextMenuTarget.kind === 'node') {
              handlePasteNodes(contextMenuTarget.node.id);
            }
          }}
          hasClipboardNodes={Boolean(nodeClipboard && nodeClipboard.subtrees.length > 0)}
          canDetachToFloating={
            contextMenuTarget.kind === 'node' &&
            !contextMenuTarget.isTreeRoot &&
            !contextMenuTarget.isSummaryTopic
          }
          onDetachToFloating={() => {
            if (contextMenuTarget.kind !== 'node') return;
            const rect = layoutResultRef.current?.layouts.find(
              (l) => l.node.id === contextMenuTarget.node.id
            );
            handleDetachToFloating(contextMenuTarget.node.id, {
              x: rect ? rect.x + rect.width + 64 : 420,
              y: rect ? rect.y : 260,
            });
          }}
          moveTargetOptions={
            contextMenuTarget.kind === 'node'
              ? collectMoveTargetOptions(
                  activeSnapshot,
                  selectedIds.includes(contextMenuTarget.node.id)
                    ? selectedIds
                    : [contextMenuTarget.node.id],
                  { untitledFallback: '未命名主题', floatingGroupLabel: '自由主题' }
                )
              : []
          }
          onMoveToTarget={(targetId) => {
            if (contextMenuTarget.kind !== 'node') return;
            const idsToMove = selectedIds.includes(contextMenuTarget.node.id)
              ? selectedIds
              : [contextMenuTarget.node.id];
            handleDropNodes(idsToMove, targetId, 'inside');
          }}
          onRename={() => {
            if (contextMenuTarget.kind === 'node') {
              setEditSelectionMode('end');
              setEditingSeed(null);
              setEditingId(contextMenuTarget.node.id);
            }
          }}
          onMoveUp={() => handleMoveNode(-1)}
          onMoveDown={() => handleMoveNode(1)}
          onToggleCollapse={() => {
            if (contextMenuTarget.kind === 'node') {
              if (
                selectedIds.length >= 2 &&
                selectedIds.includes(contextMenuTarget.node.id)
              ) {
                handleBatchToggleCollapse(selectedIds);
              } else {
                handleToggleCollapse(contextMenuTarget.node.id);
              }
            }
          }}
          onResetStyle={() => {
            if (contextMenuTarget.kind === 'node') {
              if (
                selectedIds.length >= 2 &&
                selectedIds.includes(contextMenuTarget.node.id)
              ) {
                handleResetBatchStyles(selectedIds);
              } else {
                handleResetNodeStyle(contextMenuTarget.node.id);
              }
            }
          }}
          onDelete={handleDeleteSelection}
          onStartRelationship={handleStartOrCreateRelationship}
          onInsertSummary={handleInsertSummary}
          onInsertBoundary={handleInsertBoundary}
          onInsertCallout={handleAddCallout}
          onOpenPopover={(kind) => {
            if (contextMenuTarget.kind === 'node') {
              setPopover({ type: kind, nodeId: contextMenuTarget.node.id });
            }
          }}
          onToggleTodo={() => {
            if (contextMenuTarget.kind === 'node') {
              if (
                selectedIds.length >= 2 &&
                selectedIds.includes(contextMenuTarget.node.id)
              ) {
                handleBatchToggleTodoPresence(selectedIds);
              } else {
                handleToggleTodoPresence(contextMenuTarget.node.id);
              }
            }
          }}
          onPickImage={() => {
            if (contextMenuTarget.kind === 'node') {
              handleTriggerImagePicker(contextMenuTarget.node.id);
            }
          }}
          onAddFloatingTopic={(cx, cy) => handleCreateFloatingTopic(cx, cy)}
          onAddZone={(cx, cy) => handleCreateZone(cx, cy)}
          onRecenter={handleResetViewAndRecenter}
          onExpandAll={handleExpandAll}
          onCollapseAll={handleCollapseAll}
          onEditRelLabel={() => setRightPanelMode('format')}
          onToggleRelStyle={(rel) =>
            handleUpdateRelationship(rel.id, {
              style: rel.style === 'straight' ? 'curve' : 'straight',
            })
          }
          onResetRelCurve={(id) =>
            handleUpdateRelationship(id, {
              controlOffset: undefined,
              control2Offset: undefined,
              sourceAnchor: 'auto',
              targetAnchor: 'auto',
            })
          }
          onDeleteRel={(id) => {
            commitSnapshot((snap) => ({
              ...snap,
              relationships: snap.relationships.filter((r) => r.id !== id),
            }));
            setSelectedRelationshipId(null);
          }}
          onRenameZone={() => setRightPanelMode('format')}
          onToggleZoneFold={(zone) => handleUpdateZone(zone.id, { folded: !zone.folded })}
          onFitZoneToContent={handleFitZoneToContent}
          onDuplicateZone={handleDuplicateZone}
          onZoneZOrder={handleZoneZOrder}
          onDeleteZone={(id) => {
            commitSnapshot((snap) => ({
              ...snap,
              zones: snap.zones.filter((z) => z.id !== id),
            }));
            setSelectedZoneId(null);
          }}
          onEditBoundaryTitle={() => setRightPanelMode('format')}
          onDeleteBoundary={(hostNodeId, boundaryId) => {
            mutateNode(hostNodeId, (node) => {
              node.boundaries = (node.boundaries ?? []).filter((b) => b.id !== boundaryId);
            });
            setSelectedBoundaryRef(null);
          }}
          onEditCalloutTitle={(hostNodeId, calloutId) => {
            setSelectedCalloutRef({ hostNodeId, calloutId });
            setAutoEditCalloutKey({ id: calloutId, seq: Date.now() });
          }}
          onResetCalloutPos={(hostNodeId, calloutId) =>
            handleUpdateCallout(hostNodeId, calloutId, { offsetX: 0, offsetY: 0 })
          }
          onDeleteCallout={(hostNodeId, calloutId) => {
            mutateNode(hostNodeId, (node) => {
              node.callouts = (node.callouts ?? []).filter((c) => c.id !== calloutId);
            });
            setSelectedCalloutRef(null);
          }}
          hasCopiedStyle={Boolean(copiedStyle)}
          canSyncSiblings={(selectedNodeMeta?.siblingIds.length ?? 0) >= 2}
          canBatchCollapse={selectedNodes.some(
            (n) => !n.isRoot && Boolean(n.children && n.children.length > 0)
          )}
          onCopyStyle={handleCopyStyle}
          onPasteStyle={handlePasteStyle}
          onSyncStyleToSiblings={handleSyncStyleToSiblings}
          onNewSheetFromTopic={handleNewSheetFromTopic}
          onSortChildren={handleSortChildren}
          onAutoBalance={handleAutoBalanceBranches}
          onGenerateTocSheet={handleGenerateTocSheet}
          onClose={() => setContextMenuTarget(null)}
        />
      )}

      {/* 导入 / 导出弹窗 (.xmind / OPML / Markdown / JSON / SVG / PNG / PDF) */}
      <MindMapIOModal
        isOpen={ioModal.open}
        mode={ioModal.mode}
        document={activeDocument}
        activeSheet={activeSheet}
        numberingMap={numberingMap}
        numberingEntryMap={numberingEntryMap}
        dataMasking={dataMasking}
        customThemes={storage.customThemes}
        onClose={() => setIoModal((s) => ({ ...s, open: false }))}
        onImportPayload={handleImportPayload}
      />

      {/* 演说模式全屏覆盖层 (Pitch Mode) */}
      {viewMode === 'pitch' && (
        <MindMapPitchOverlay
          root={activeSnapshot.root}
          onExit={() => setViewMode('map')}
        />
      )}

      {/* 快捷键速查表 */}
      <MindMapKeyAssistModal
        isOpen={isKeyAssistOpen}
        onClose={() => setIsKeyAssistOpen(false)}
      />

      {/* 历史快照与差异对比弹窗 */}
      <MindMapSnapshotModal
        open={isSnapshotModalOpen}
        document={activeDocument}
        revision={storageRevision}
        onRestoreDocument={handleRestoreSnapshotDocument}
        onClose={() => setIsSnapshotModalOpen(false)}
      />

      {/* 灵感速记弹窗 (Quick Entry, Ctrl+Shift+M) */}
      <MindMapQuickEntryModal
        open={isQuickEntryOpen}
        sheets={activeDocument.sheets ?? (activeSheet ? [activeSheet] : [])}
        activeSheetId={activeDocument.activeSheetId ?? activeSheet?.id ?? ''}
        selectedNodeId={selectedId}
        selectedNodeTitle={selectedNode?.title}
        onCaptureLines={handleQuickEntryCapture}
        onClose={() => setIsQuickEntryOpen(false)}
      />

      {/* 主题编辑器（实时预览 + 全角色自定义） */}
      <MindMapThemeEditorModal
        isOpen={themeEditorState.isOpen}
        initialTheme={themeEditorState.editingTheme}
        isCustomTheme={isEditingCustomTheme}
        sheetSeed={themeEditorSheetSeed}
        onSave={handleUpsertCustomTheme}
        onClose={() => setThemeEditorState({ isOpen: false, editingTheme: null })}
      />

      {/* 图片大图预览与 90° 旋转灯箱 */}
      <MindMapImageLightbox
        image={
          lightboxNodeId && activeSnapshot
            ? findNodeInSnapshot(activeSnapshot, lightboxNodeId)?.node.image ?? null
            : null
        }
        onRotate={(nextRot) => {
          if (!lightboxNodeId || !activeSnapshot) return;
          const img = findNodeInSnapshot(activeSnapshot, lightboxNodeId)?.node.image;
          if (img) handleUpdateImage(lightboxNodeId, { ...img, rotation: nextRot });
        }}
        onClose={() => setLightboxNodeId(null)}
      />

      {/* 删除含非空关联文档节点确认守卫弹窗 */}
      <MindMapDeleteDocConfirmModal
        open={Boolean(docSynergy.pendingDelete)}
        items={docSynergy.pendingDelete?.affected ?? []}
        onCancel={docSynergy.cancelPendingDelete}
        onConfirmKeepDocs={docSynergy.confirmDeleteKeepDocs}
        onConfirmTrashDocs={docSynergy.confirmDeleteTrashDocs}
      />

      {/* 笔记 / 标签 / 内链 / 网页链接 / 公式 / 任务 / 附件 就地浮层编辑器 */}
      <MindMapPopovers
        popover={popover}
        node={popoverNode}
        targetNodes={selectedNodes}
        allNodes={allNodeOptions}
        allSheets={activeDocument.sheets}
        activeSheetId={activeDocument.activeSheetId}
        allLabels={allDocLabels}
        onClose={() => setPopover(null)}
        onSaveNote={handleSaveNote}
        onUpdateLabels={handleUpdateLabels}
        onBatchMutateLabels={handleBatchMutateLabels}
        onUpdateTopicLink={handleUpdateTopicLink}
        onUpdateCrossSheetLink={handleUpdateCrossSheetLink}
        onUpdateNodeLink={handleUpdateNodeLink}
        onUpdateLocalPath={handleUpdateLocalPath}
        onOpenLink={handleOpenLink}
        onUpdateEquation={handleUpdateEquation}
        onUpdateTask={handleUpdateTask}
        onUpdateAttachments={handleUpdateAttachments}
      />
    </div>
  );
};
