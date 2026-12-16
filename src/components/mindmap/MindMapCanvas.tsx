import React, { useRef, useState, useEffect, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  ExternalLink,
  FileText,
  StickyNote,
  Link2,
  Paperclip,
  Check,
  GripHorizontal,
  Trash2,
  X,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  MindMapArrowShape,
  MindMapBoundary,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapCanvasBg,
  MindMapColorThemePreset,
  MindMapFloatingNode,
  MindMapFontFamily,
  MindMapNode,
  MindMapNodeImage,
  MindMapNodeLineStyle,
  MindMapRelAnchorSide,
  MindMapRelationship,
  MindMapStructureType,
  MindMapZone,
  NodeLayout,
} from '../../types/mindmap.ts';
import {
  DEFAULT_MINDMAP_TRANSFORM_POLICY,
  MARKER_BY_ID,
} from './catalogs.ts';
import {
  formatCrispGroupTransform,
  formatCrispViewportTransform,
  snapViewportOffset,
} from './canvasViewportMath.ts';
import {
  DEFAULT_NUMBERING_GAP,
  NODE_ELEVATION_SHADOW_TOKENS,
  resolveRainbowPalette,
  SURFACE_DEFAULT_CANVAS_BG,
} from './themeCatalog.ts';
import {
  countTotalDescendants,
  resolveNumberingFontSize,
  type NodeNumberingEntry,
} from './focusAndFilter.ts';
import {
  getSideAnchorPoint,
  routeRelationshipGeometry,
  type RectBox,
} from './relationshipRouter.ts';
import {
  computeContinuousDragDelta,
  computeSnapGuidelines,
  DEFAULT_MINDMAP_INTERACTION_POLICY,
  isRectInsideZone,
  resolveCanvasDropHit,
  shouldDetachDragToFloating,
  type PopoverAnchorRect,
  type SnapGuideLine,
} from './canvasTools.ts';
import {
  BoundaryLayout,
  buildBoundaryOutlinePath,
  buildCalloutOutlinePath,
  calculateFullDocumentLayout,
  CalloutLayout,
  getBranchAnchorY,
  MindMapLayoutResult,
} from './layout.ts';
import {
  composeFontStack,
  EffectiveThemeProfile,
  resolveArrowMarkerGeometry,
  resolveBranchStrokeWidth,
  resolveEffectiveNodeStyle,
  resolveEffectiveThemeProfile,
  resolveStrokeDashArray,
} from './styleEngine.ts';
import { NodeShapeSvg, usesSvgNodeShell } from './nodeShapeSvg.tsx';
import { MindMapStickerGlyph } from './MindMapStickerGlyph.tsx';
import { countDescendantTodos } from './treeOps.ts';

export type NodeDropPosition = 'before' | 'inside' | 'after';

function toCssBorderStyle(
  style?: MindMapNodeLineStyle
): 'solid' | 'dashed' | 'dotted' | 'double' {
  if (style === 'dashed') return 'dashed';
  if (style === 'dotted') return 'dotted';
  if (style === 'double') return 'double';
  return 'solid';
}

function renderSvgArrowMarker(
  id: string,
  shape: MindMapArrowShape | undefined,
  color: string,
  strokeWidth = 2,
  isStart = false,
  hollowFill = '#0F172A'
): React.ReactNode {
  const geom = resolveArrowMarkerGeometry(shape);
  if (!geom) return null;
  const scale = Math.max(1.15, Math.min(2.15, 0.95 + strokeWidth * 0.22));
  const mw = Number((geom.markerWidth * scale).toFixed(2));
  const mh = Number((geom.markerHeight * scale).toFixed(2));
  const fillCol = geom.hollow ? hollowFill : color;
  const strokeCol = geom.hollow ? color : 'none';
  const markerSw = geom.hollow ? 1.5 : 0;
  return (
    <marker
      key={id}
      id={id}
      data-arrow-shape={shape}
      data-arrow-hollow={geom.hollow ? 'true' : undefined}
      viewBox={geom.viewBox}
      markerWidth={mw}
      markerHeight={mh}
      refX={geom.refX}
      refY={geom.refY}
      orient={isStart ? 'auto-start-reverse' : 'auto'}
      markerUnits="userSpaceOnUse"
    >
      {geom.kind === 'circle' ? (
        <circle
          cx={geom.cx}
          cy={geom.cy}
          r={geom.r}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={markerSw}
        />
      ) : geom.kind === 'rect' ? (
        <rect
          x={geom.x}
          y={geom.y}
          width={geom.w}
          height={geom.h}
          rx={1}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={markerSw}
        />
      ) : (
        <path
          d={geom.d}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={markerSw}
          strokeLinejoin="round"
        />
      )}
    </marker>
  );
}

function toAnchorRect(el: Element | null): PopoverAnchorRect | undefined {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 && r.height <= 0) return undefined;
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

function findNodeRecursive(cur: MindMapNode, targetId: string): MindMapNode | null {
  if (cur.id === targetId) return cur;
  if (cur.children) {
    for (const c of cur.children) {
      const hit = findNodeRecursive(c, targetId);
      if (hit) return hit;
    }
  }
  if (cur.summaries) {
    for (const s of cur.summaries) {
      const hit = findNodeRecursive(s.topic, targetId);
      if (hit) return hit;
    }
  }
  return null;
}

function findNodeAcrossDoc(
  root: MindMapNode,
  floatingTopics: MindMapFloatingNode[] | undefined,
  targetId: string
): MindMapNode | null {
  const inMain = findNodeRecursive(root, targetId);
  if (inMain) return inMain;
  if (floatingTopics) {
    for (const ft of floatingTopics) {
      const hit = findNodeRecursive(ft.node, targetId);
      if (hit) return hit;
    }
  }
  return null;
}

function collectSubtreeNodeIds(node: MindMapNode, out: Set<string>): void {
  out.add(node.id);
  if (node.children && !node.collapsed) {
    for (const c of node.children) collectSubtreeNodeIds(c, out);
  }
  if (node.summaries && !node.collapsed) {
    for (const s of node.summaries) collectSubtreeNodeIds(s.topic, out);
  }
}

function detectAnchorSide(
  rect: RectBox,
  px: number,
  py: number
): Exclude<MindMapRelAnchorSide, 'auto'> {
  const sides: Array<{ side: Exclude<MindMapRelAnchorSide, 'auto'>; pt: { x: number; y: number } }> = [
    { side: 'top', pt: getSideAnchorPoint(rect, 'top') },
    { side: 'right', pt: getSideAnchorPoint(rect, 'right') },
    { side: 'bottom', pt: getSideAnchorPoint(rect, 'bottom') },
    { side: 'left', pt: getSideAnchorPoint(rect, 'left') },
  ];
  let best = sides[0].side;
  let bestD = Infinity;
  for (const s of sides) {
    const d = Math.hypot(px - s.pt.x, py - s.pt.y);
    if (d < bestD) {
      bestD = d;
      best = s.side;
    }
  }
  return best;
}

type ZoneResizeDir = 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface MindMapCanvasProps {
  root: MindMapNode;
  selectedId: string | null;
  selectedIds?: string[];
  editingId: string | null;
  editingSeed?: { nodeId: string; text: string; seq: number } | null;
  onSelectNode: (id: string) => void;
  onSelectNodes?: (ids: string[], opts?: { toggle?: boolean }) => void;
  onClearSelection?: () => void;
  onStartEdit: (id: string) => void;
  onUpdateTitle: (id: string, newTitle: string) => void;
  onCancelEdit?: () => void;
  onCommitAndAddChild?: (id: string) => void;
  onCommitAndNavigate?: (id: string, dir: 'up' | 'down' | 'left' | 'right') => void;
  pan: { x: number; y: number };
  onPanChange: (newPan: { x: number; y: number }) => void;
  zoom?: number;
  onZoomChange?: (newZoom: number, newPan?: { x: number; y: number }) => void;
  layoutDirection?: MindMapStructureType;
  branchStyle?: MindMapBranchStyle;
  canvasBg?: MindMapCanvasBg;
  canvasBgColor?: string;
  compactLayout?: boolean;
  taperedBranch?: boolean;
  globalBranchLineWidth?: number;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  rainbowBranch?: boolean;
  rainbowPaletteId?: string;
  branchColor?: string;
  skeletonId?: string;
  themeId?: string;
  customThemes?: MindMapColorThemePreset[];
  justifyAlignment?: boolean;
  autoColorFloating?: boolean;
  autoColorRelationships?: boolean;
  onToggleCollapse?: (id: string) => void;
  onLayoutResultChange?: (result: MindMapLayoutResult) => void;
  onNodeContextMenu?: (
    nodeId: string,
    clientX: number,
    clientY: number,
    anchorRect?: PopoverAnchorRect
  ) => void;
  onCanvasContextMenu?: (
    clientX: number,
    clientY: number,
    canvasX: number,
    canvasY: number
  ) => void;
  onOpenLink?: (link: string) => void;
  searchMatchIds?: string[];
  activeSearchId?: string | null;
  onViewportSizeChange?: (size: { width: number; height: number }) => void;
  onDropNode?: (draggedId: string, targetId: string, position: NodeDropPosition) => void;
  onDropNodes?: (draggedIds: string[], targetId: string, position: NodeDropPosition) => void;
  onDetachToFloating?: (nodeId: string, canvasPos: { x: number; y: number }) => void;
  editSelectionMode?: 'end' | 'select-all';
  // Xmind 全量扩展对象与会话
  floatingTopics?: MindMapFloatingNode[];
  relationships?: MindMapRelationship[];
  zones?: MindMapZone[];
  selectedRelationshipId?: string | null;
  selectedBoundaryId?: string | null;
  selectedSummaryId?: string | null;
  selectedZoneId?: string | null;
  selectedCalloutId?: string | null;
  onSelectSummary?: (hostNodeId: string, summaryId: string) => void;
  relationshipCreation?: { sourceId: string | null } | null;
  onCompleteRelationshipCreation?: (
    targetNodeId?: string,
    canvasPos?: { x: number; y: number },
    prefersStraight?: boolean
  ) => void;
  onSelectRelationship?: (id: string | null) => void;
  onUpdateRelationship?: (id: string, patch: Partial<MindMapRelationship>) => void;
  onSelectBoundary?: (hostNodeId: string, boundaryId: string) => void;
  onUpdateBoundaryTitle?: (hostNodeId: string, boundaryId: string, title?: string) => void;
  onUpdateBoundary?: (
    hostNodeId: string,
    boundaryId: string,
    patch: Partial<MindMapBoundary>
  ) => void;
  onDeleteBoundary?: (hostNodeId: string, boundaryId: string) => void;
  autoEditBoundaryKey?: { id: string; seq: number } | null;
  onBoundaryContextMenu?: (
    hostNodeId: string,
    boundaryId: string,
    clientX: number,
    clientY: number,
    anchorRect?: PopoverAnchorRect
  ) => void;
  onSelectZone?: (id: string | null) => void;
  onUpdateZone?: (id: string, patch: Partial<MindMapZone>) => void;
  onMoveZoneWithEnclosed?: (id: string, dx: number, dy: number, moveEnclosed: boolean) => void;
  onDeleteZone?: (id: string) => void;
  onZoneContextMenu?: (
    zoneId: string,
    clientX: number,
    clientY: number,
    anchorRect?: PopoverAnchorRect
  ) => void;
  onRelationshipContextMenu?: (relId: string, clientX: number, clientY: number) => void;
  onSelectCallout?: (hostNodeId: string, calloutId: string) => void;
  onUpdateCallout?: (hostNodeId: string, calloutId: string, patch: Partial<MindMapCallout>) => void;
  onCalloutContextMenu?: (
    hostNodeId: string,
    calloutId: string,
    clientX: number,
    clientY: number,
    anchorRect?: PopoverAnchorRect
  ) => void;
  autoEditCalloutKey?: { id: string; seq: number } | null;
  onDoubleClickCanvas?: (canvasX: number, canvasY: number) => void;
  onMoveFloatingTopic?: (
    floatingId: string,
    x: number,
    y: number,
    commitPrevPos?: { x: number; y: number }
  ) => void;
  rootOffset?: { x: number; y: number };
  onMoveMainTree?: (
    offset: { x: number; y: number },
    commitPrevOffset?: { x: number; y: number }
  ) => void;
  onToggleTodo?: (nodeId: string) => void;
  onUpdateLabels?: (nodeId: string, labels: string[]) => void;
  onUpdateImage?: (nodeId: string, image?: MindMapNodeImage) => void;
  onOpenPopover?: (
    kind: 'note' | 'label' | 'topicLink' | 'equation' | 'task' | 'attachment',
    nodeId: string
  ) => void;
  onJumpTopicLink?: (targetId: string) => void;
  onJumpCrossSheetLink?: (target: { docId?: string; sheetId: string; nodeId: string }) => void;
  onFilterLabel?: (label: string) => void;
  onRemoveLabel?: (label: string) => void;
  onResizeImage?: (width: number, height: number) => void;
  numberingMap?: ReadonlyMap<string, string>;
  numberingEntryMap?: ReadonlyMap<string, NodeNumberingEntry>;
  spotlightActive?: boolean;
  spotlightMatchedIds?: ReadonlySet<string>;
  spotlightVisiblePathIds?: ReadonlySet<string>;
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
  isMapShotMode?: boolean;
  isHandMode?: boolean;
  onCanvasPanActivity?: () => void;
  onCompleteMapShot?: (cropRect: { x: number; y: number; width: number; height: number }) => void;
  onCancelMapShot?: () => void;
  onPreviewImage?: (nodeId: string) => void;
  nodeDocBadges?: ReadonlyMap<string, { wordCount: number; preview: string }>;
  onOpenNodeDoc?: (nodeId: string) => void;
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.0;

export const MindMapCanvas: React.FC<MindMapCanvasProps> = ({
  root,
  selectedId,
  selectedIds,
  editingId,
  editingSeed,
  onSelectNode,
  onSelectNodes,
  onClearSelection,
  onStartEdit,
  onUpdateTitle,
  onCancelEdit,
  onCommitAndAddChild,
  onCommitAndNavigate,
  pan,
  onPanChange,
  zoom = 1,
  onZoomChange,
  layoutDirection = 'right',
  branchStyle = 'curve',
  canvasBg = 'dots',
  canvasBgColor,
  compactLayout = false,
  taperedBranch = false,
  globalBranchLineWidth,
  globalFontFamily = 'system',
  cjkFontFamily,
  rainbowBranch = false,
  rainbowPaletteId,
  branchColor,
  skeletonId,
  themeId,
  customThemes,
  justifyAlignment = false,
  autoColorFloating = false,
  autoColorRelationships = false,
  onToggleCollapse,
  onLayoutResultChange,
  onNodeContextMenu,
  onCanvasContextMenu,
  onOpenLink,
  searchMatchIds,
  activeSearchId,
  onViewportSizeChange,
  onDropNode,
  onDropNodes,
  onDetachToFloating,
  editSelectionMode = 'end',
  floatingTopics,
  relationships,
  zones,
  selectedRelationshipId,
  selectedBoundaryId,
  selectedSummaryId,
  selectedZoneId,
  selectedCalloutId,
  onSelectSummary,
  relationshipCreation,
  onCompleteRelationshipCreation,
  onSelectRelationship,
  onUpdateRelationship,
  onSelectBoundary,
  onUpdateBoundaryTitle,
  onUpdateBoundary,
  onDeleteBoundary,
  autoEditBoundaryKey,
  onBoundaryContextMenu,
  onSelectZone,
  onUpdateZone,
  onMoveZoneWithEnclosed,
  onDeleteZone,
  onZoneContextMenu,
  onRelationshipContextMenu,
  onSelectCallout,
  onUpdateCallout,
  onCalloutContextMenu,
  autoEditCalloutKey,
  onDoubleClickCanvas,
  onMoveFloatingTopic,
  rootOffset,
  onMoveMainTree,
  onToggleTodo,
  onUpdateLabels,
  onUpdateImage,
  onOpenPopover,
  onJumpTopicLink,
  onJumpCrossSheetLink,
  onFilterLabel,
  numberingMap,
  numberingEntryMap,
  spotlightActive = false,
  spotlightMatchedIds,
  spotlightVisiblePathIds,
  showTopicCount = false,
  expandAllNotes = false,
  dataMasking = false,
  isMapShotMode = false,
  isHandMode = false,
  onCanvasPanActivity,
  onCompleteMapShot,
  onCancelMapShot,
  onPreviewImage,
  nodeDocBadges,
  onOpenNodeDoc,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportTransformRef = useRef<HTMLDivElement>(null);
  const bgTextureRef = useRef<HTMLDivElement>(null);
  const mainRigidGroupRef = useRef<HTMLDivElement | null>(null);
  const floatingRigidGroupRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingCommitTransformRef = useRef<{
    kind: 'main' | 'floating';
    floatingId?: string;
  } | null>(null);
  const dragRafIdRef = useRef<number | null>(null);
  const activeBodyCursorPrevRef = useRef<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuideLine[]>([]);
  const snapGuidesKeyRef = useRef('');
  const [mapShotDraft, setMapShotDraft] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const effectiveSelectedSet = useMemo(() => {
    if (selectedIds && selectedIds.length > 0) return new Set(selectedIds);
    return selectedId ? new Set([selectedId]) : new Set<string>();
  }, [selectedIds, selectedId]);

  const [liveEditDraft, setLiveEditDraft] = useState<{ nodeId: string; text: string } | null>(null);

  useEffect(() => {
    if (!editingId) {
      setLiveEditDraft(null);
    } else if (liveEditDraft && liveEditDraft.nodeId !== editingId) {
      setLiveEditDraft(null);
    }
  }, [editingId, liveEditDraft]);

  const liveTextOverrides = useMemo<ReadonlyMap<string, string> | undefined>(() => {
    if (!editingId || !liveEditDraft || liveEditDraft.nodeId !== editingId) return undefined;
    return new Map([[liveEditDraft.nodeId, liveEditDraft.text]]);
  }, [editingId, liveEditDraft]);

  const themeProfile = useMemo(
    () =>
      resolveEffectiveThemeProfile({
        skeletonId,
        themeId,
        customThemes,
        branchColor,
        canvasBgColor,
      }),
    [skeletonId, themeId, customThemes, branchColor, canvasBgColor]
  );
  const isLightSurface = themeProfile.surfaceMode === 'light';
  const ringOffsetCls = isLightSurface ? 'ring-offset-[#f8f5ee]' : 'ring-offset-[#1c2127]';

  const layoutResult = useMemo<MindMapLayoutResult>(() => {
    return calculateFullDocumentLayout({
      root,
      floatingTopics,
      layout: layoutDirection,
      branchStyle,
      rainbowBranch,
      rainbowPaletteId,
      rootOffset,
      compactLayout,
      taperedBranch,
      globalBranchLineWidth,
      justifyAlignment,
      showTopicCount,
      expandAllNotes,
      liveTextOverrides,
      themeProfile,
    });
  }, [
    root,
    floatingTopics,
    layoutDirection,
    branchStyle,
    rainbowBranch,
    rainbowPaletteId,
    rootOffset,
    compactLayout,
    taperedBranch,
    globalBranchLineWidth,
    justifyAlignment,
    showTopicCount,
    expandAllNotes,
    liveTextOverrides,
    themeProfile,
  ]);

  useEffect(() => {
    onLayoutResultChange?.(layoutResult);
  }, [layoutResult, onLayoutResultChange]);

  const layoutById = useMemo(() => {
    const map = new Map<string, NodeLayout>();
    for (const l of layoutResult.layouts) map.set(l.node.id, l);
    return map;
  }, [layoutResult]);

  // 上报画布真实视口尺寸
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onViewportSizeChange) return;
    const report = () => {
      onViewportSizeChange({ width: el.clientWidth, height: el.clientHeight });
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onViewportSizeChange]);

  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const layoutResultRef = useRef(layoutResult);
  const rootRef = useRef(root);
  const floatingRef = useRef(floatingTopics);
  const relationshipsRef = useRef(relationships);
  const onCanvasPanActivityRef = useRef(onCanvasPanActivity);
  panRef.current = pan;
  zoomRef.current = zoom;
  layoutResultRef.current = layoutResult;
  rootRef.current = root;
  floatingRef.current = floatingTopics;
  relationshipsRef.current = relationships;
  onCanvasPanActivityRef.current = onCanvasPanActivity;

  // 指针锚定滚轮缩放
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onZoomChange) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const deltaFactor = e.deltaY < 0 ? 1.09 : 1 / 1.09;
      const nextZoom = Number(
        Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, curZoom * deltaFactor)).toFixed(2)
      );
      if (nextZoom === curZoom) return;

      const scaleRatio = nextZoom / curZoom;
      onZoomChange(
        nextZoom,
        snapViewportOffset(
          {
            x: mx - (mx - curPan.x) * scaleRatio,
            y: my - (my - curPan.y) * scaleRatio,
          },
          DEFAULT_MINDMAP_TRANSFORM_POLICY
        )
      );
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [onZoomChange]);

  // 关联线交互橡皮筋预览坐标
  const [relPreviewCursor, setRelPreviewCursor] = useState<{
    x: number;
    y: number;
    shift: boolean;
  } | null>(null);

  useEffect(() => {
    if (!relationshipCreation) {
      setRelPreviewCursor(null);
      return;
    }
    const handleMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setRelPreviewCursor({
        x: (e.clientX - rect.left - panRef.current.x) / zoomRef.current,
        y: (e.clientY - rect.top - panRef.current.y) / zoomRef.current,
        shift: e.shiftKey,
      });
    };
    window.addEventListener('mousemove', handleMove);
    return () => window.removeEventListener('mousemove', handleMove);
  }, [relationshipCreation]);

  // 节点拖拽（普通节点重构 / 自由主题平移+挂载 / 主图本体整体平移）
  const nodeDragCandidateRef = useRef<{
    nodeId: string;
    draggedIds: string[];
    title: string;
    startX: number;
    startY: number;
    active: boolean;
    dragAnchor?: { x: number; y: number } | null;
    origNodeRect?: { x: number; y: number; width: number; height: number };
    floatingId?: string;
    origFloatX?: number;
    origFloatY?: number;
    origFloatLayout?: { x: number; y: number; width: number; height: number };
    isMainRootDrag?: boolean;
    origRootOffset?: { x: number; y: number };
    lastDelta?: { dx: number; dy: number };
  } | null>(null);
  const didNodeDragRef = useRef(false);
  const [mainDragDelta, setMainDragDelta] = useState<{ dx: number; dy: number } | null>(null);
  const [floatingDragDelta, setFloatingDragDelta] = useState<{
    floatingId: string;
    dx: number;
    dy: number;
  } | null>(null);
  const [dragVisual, setDragVisual] = useState<{
    draggedId: string;
    draggedIds: string[];
    title: string;
    clientX: number;
    clientY: number;
    targetId: string | null;
    targetTitle?: string | null;
    zone: NodeDropPosition | null;
    isFloatingDrag?: boolean;
    detachPos?: { x: number; y: number } | null;
  } | null>(null);
  const dragVisualRef = useRef(dragVisual);
  dragVisualRef.current = dragVisual;
  const updateDragVisual = (next: typeof dragVisual) => {
    dragVisualRef.current = next;
    setDragVisual(next);
  };
  const onDropNodeRef = useRef(onDropNode);
  onDropNodeRef.current = onDropNode;
  const onDropNodesRef = useRef(onDropNodes);
  onDropNodesRef.current = onDropNodes;
  const onDetachToFloatingRef = useRef(onDetachToFloating);
  onDetachToFloatingRef.current = onDetachToFloating;
  const onMoveFloatingRef = useRef(onMoveFloatingTopic);
  onMoveFloatingRef.current = onMoveFloatingTopic;
  const onMoveMainTreeRef = useRef(onMoveMainTree);
  onMoveMainTreeRef.current = onMoveMainTree;
  const rootOffsetRef = useRef(rootOffset);
  rootOffsetRef.current = rootOffset;
  const onSelectNodeRef = useRef(onSelectNode);
  onSelectNodeRef.current = onSelectNode;

  // 关联线双控制点 / 端点改连拖动（本地实时预览，松手一次性提交）
  const relDragRef = useRef<{
    relId: string;
    mode: 'c1' | 'c2' | 'sourceEnd' | 'targetEnd';
    anchorX: number;
    anchorY: number;
    otherNodeId: string;
    currentNodeId: string;
    basePatch?: Partial<MindMapRelationship>;
    lastPatch: Partial<MindMapRelationship> | null;
  } | null>(null);
  const [relDragPreview, setRelDragPreview] = useState<{
    relId: string;
    patch: Partial<MindMapRelationship>;
    freeEndPt?: { mode: 'sourceEnd' | 'targetEnd'; x: number; y: number };
    hoverTargetNodeId?: string | null;
  } | null>(null);
  const onUpdateRelRef = useRef(onUpdateRelationship);
  onUpdateRelRef.current = onUpdateRelationship;

  // Zone 分区移动/8向缩放拖动（本地实时预览，松手一次性提交）
  const zoneDragRef = useRef<{
    zoneId: string;
    mode: ZoneResizeDir;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    lastBox: { x: number; y: number; width: number; height: number } | null;
    lastDx: number;
    lastDy: number;
  } | null>(null);
  const [zoneDragPreview, setZoneDragPreview] = useState<{
    zoneId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const onUpdateZoneRef = useRef(onUpdateZone);
  onUpdateZoneRef.current = onUpdateZone;
  const onMoveZoneEnclosedRef = useRef(onMoveZoneWithEnclosed);
  onMoveZoneEnclosedRef.current = onMoveZoneWithEnclosed;

  // 标注气泡自由拖拽定位
  const calloutDragRef = useRef<{
    hostNodeId: string;
    calloutId: string;
    startClientX: number;
    startClientY: number;
    origOffX: number;
    origOffY: number;
    active: boolean;
    lastDx: number;
    lastDy: number;
  } | null>(null);
  const [calloutDragPreview, setCalloutDragPreview] = useState<{
    calloutId: string;
    dx: number;
    dy: number;
  } | null>(null);
  const didCalloutDragRef = useRef(false);
  const onUpdateCalloutRef = useRef(onUpdateCallout);
  onUpdateCalloutRef.current = onUpdateCallout;

  const onUpdateBoundaryRef = useRef(onUpdateBoundary);
  onUpdateBoundaryRef.current = onUpdateBoundary;

  // 外框上下同级范围调节柄拖拽（实时虚线边界预览，松手一次性提交单步 undo）
  const boundaryRangeDragRef = useRef<{
    hostNodeId: string;
    boundaryId: string;
    handle: 'start' | 'end';
    origStart: number;
    origEnd: number;
    nextStart: number;
    nextEnd: number;
    childBoxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }>;
    hasTitle: boolean;
  } | null>(null);
  const [boundaryRangePreview, setBoundaryRangePreview] = useState<{
    boundaryId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  // 框选矩形 (默认空白左键拖拽；按住 Shift/Ctrl/Meta 时与原选区叠加)
  const marqueeRef = useRef<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    additive: boolean;
    baseSelectedIds: string[];
  } | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const onSelectNodesRef = useRef(onSelectNodes);
  onSelectNodesRef.current = onSelectNodes;
  const onClearSelectionRef = useRef(onClearSelection);
  onClearSelectionRef.current = onClearSelection;
  const effectiveSelectedSetRef = useRef(effectiveSelectedSet);
  effectiveSelectedSetRef.current = effectiveSelectedSet;

  const marqueePreviewSet = useMemo(() => {
    if (!marqueeBox || Math.hypot(marqueeBox.width, marqueeBox.height) <= 5) {
      return new Set<string>();
    }
    const x1 = marqueeBox.x;
    const y1 = marqueeBox.y;
    const x2 = marqueeBox.x + marqueeBox.width;
    const y2 = marqueeBox.y + marqueeBox.height;
    const hits = new Set<string>();
    for (const l of layoutResult.layouts) {
      if (l.x < x2 && l.x + l.width > x1 && l.y < y2 && l.y + l.height > y1) {
        hits.add(l.node.id);
      }
    }
    return hits;
  }, [marqueeBox, layoutResult]);

  // 画布平移（右键拖拽 / 中键拖拽 / Alt + 左键拖拽 / 手型工具 / 按住空格）
  const [isPanning, setIsPanning] = useState(false);
  const panDragRef = useRef<{
    button: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    active: boolean;
    dragAnchor: { x: number; y: number } | null;
    lastPan: { x: number; y: number } | null;
    notifiedActivity: boolean;
  } | null>(null);
  const didRightPanRef = useRef(false);

  // 当新布局坐标同步提交到 DOM 后、浏览器绘制前清除刚体 transform，彻底杜绝松手闪回
  useLayoutEffect(() => {
    const pending = pendingCommitTransformRef.current;
    if (!pending) return;
    pendingCommitTransformRef.current = null;
    if (pending.kind === 'main' && mainRigidGroupRef.current) {
      mainRigidGroupRef.current.style.transform = '';
    } else if (pending.kind === 'floating' && pending.floatingId) {
      const el = floatingRigidGroupRefs.current.get(pending.floatingId);
      if (el) {
        el.style.transform = '';
      }
    }
    setMainDragDelta(null);
    setFloatingDragDelta(null);
  }, [layoutResult]);

  useEffect(() => {
    const setGrabbingBodyCursor = (active: boolean) => {
      if (typeof document === 'undefined') return;
      if (active) {
        if (activeBodyCursorPrevRef.current === null) {
          activeBodyCursorPrevRef.current = document.body.style.cursor;
          document.body.style.cursor = 'grabbing';
        }
      } else if (activeBodyCursorPrevRef.current !== null) {
        document.body.style.cursor = activeBodyCursorPrevRef.current;
        activeBodyCursorPrevRef.current = null;
      }
    };

    const clearSnapGuides = () => {
      if (snapGuidesKeyRef.current !== '') {
        snapGuidesKeyRef.current = '';
        setSnapGuides([]);
      }
    };

    const cancelPendingRaf = () => {
      if (dragRafIdRef.current !== null) {
        cancelAnimationFrame(dragRafIdRef.current);
        dragRafIdRef.current = null;
      }
    };

    const scheduleRaf = (fn: () => void) => {
      cancelPendingRaf();
      dragRafIdRef.current = requestAnimationFrame(() => {
        dragRafIdRef.current = null;
        fn();
      });
    };

    const finishActiveGestures = (e?: MouseEvent) => {
      cancelPendingRaf();
      setGrabbingBodyCursor(false);
      clearSnapGuides();

      if (relDragRef.current) {
        const drag = relDragRef.current;
        relDragRef.current = null;
        setRelDragPreview(null);
        if (drag.lastPatch && onUpdateRelRef.current) {
          onUpdateRelRef.current(drag.relId, drag.lastPatch);
        }
      }
      if (zoneDragRef.current) {
        const zd = zoneDragRef.current;
        zoneDragRef.current = null;
        setZoneDragPreview(null);
        if (zd.mode === 'move' && (zd.lastDx !== 0 || zd.lastDy !== 0)) {
          if (onMoveZoneEnclosedRef.current) {
            onMoveZoneEnclosedRef.current(
              zd.zoneId,
              zd.lastDx,
              zd.lastDy,
              !(e?.ctrlKey || e?.shiftKey)
            );
          } else {
            onUpdateZoneRef.current?.(zd.zoneId, {
              x: zd.origX + zd.lastDx,
              y: zd.origY + zd.lastDy,
            });
          }
        } else if (zd.mode !== 'move' && zd.lastBox) {
          onUpdateZoneRef.current?.(zd.zoneId, zd.lastBox);
        }
      }
      if (calloutDragRef.current) {
        const cd = calloutDragRef.current;
        calloutDragRef.current = null;
        setCalloutDragPreview(null);
        if (cd.active && (cd.lastDx !== 0 || cd.lastDy !== 0)) {
          onUpdateCalloutRef.current?.(cd.hostNodeId, cd.calloutId, {
            offsetX: cd.origOffX + cd.lastDx,
            offsetY: cd.origOffY + cd.lastDy,
          });
        }
        if (didCalloutDragRef.current) {
          setTimeout(() => {
            didCalloutDragRef.current = false;
          }, 0);
        }
      }
      if (boundaryRangeDragRef.current) {
        const br = boundaryRangeDragRef.current;
        boundaryRangeDragRef.current = null;
        setBoundaryRangePreview(null);
        if (
          (br.nextStart !== br.origStart || br.nextEnd !== br.origEnd) &&
          onUpdateBoundaryRef.current
        ) {
          onUpdateBoundaryRef.current(br.hostNodeId, br.boundaryId, {
            rangeStart: br.nextStart,
            rangeEnd: br.nextEnd,
          });
        }
      }

      if (marqueeRef.current) {
        const m = marqueeRef.current;
        const x1 = Math.min(m.startX, m.curX);
        const y1 = Math.min(m.startY, m.curY);
        const x2 = Math.max(m.startX, m.curX);
        const y2 = Math.max(m.startY, m.curY);
        const dist = Math.hypot(x2 - x1, y2 - y1);
        marqueeRef.current = null;
        setMarqueeBox(null);

        if (dist > 5 && onSelectNodesRef.current) {
          const hits = layoutResultRef.current.layouts
            .filter(
              (l) =>
                l.x < x2 &&
                l.x + l.width > x1 &&
                l.y < y2 &&
                l.y + l.height > y1
            )
            .map((l) => l.node.id);
          if (m.additive) {
            const merged = new Set(m.baseSelectedIds);
            for (const id of hits) {
              if (merged.has(id) && merged.size > 1) merged.delete(id);
              else merged.add(id);
            }
            if (merged.size > 0) {
              onSelectNodesRef.current(Array.from(merged), { toggle: true });
            }
          } else if (hits.length > 0) {
            onSelectNodesRef.current(hits);
          } else {
            onClearSelectionRef.current?.();
          }
        } else if (dist <= 5 && !m.additive) {
          onClearSelectionRef.current?.();
        }
      }

      const cand = nodeDragCandidateRef.current;
      const curDrag = dragVisualRef.current;
      let deferredTransformHandoff = false;
      if (cand?.active && cand.isMainRootDrag && cand.origRootOffset) {
        const delta = cand.lastDelta ?? { dx: 0, dy: 0 };
        const nextX = Math.round(cand.origRootOffset.x + delta.dx);
        const nextY = Math.round(cand.origRootOffset.y + delta.dy);
        if (nextX !== cand.origRootOffset.x || nextY !== cand.origRootOffset.y) {
          if (mainRigidGroupRef.current) {
            mainRigidGroupRef.current.style.transform = formatCrispGroupTransform(
              { dx: nextX - cand.origRootOffset.x, dy: nextY - cand.origRootOffset.y },
              DEFAULT_MINDMAP_TRANSFORM_POLICY
            );
          }
          pendingCommitTransformRef.current = { kind: 'main' };
          deferredTransformHandoff = true;
          onMoveMainTreeRef.current?.({ x: nextX, y: nextY }, cand.origRootOffset);
        } else if (mainRigidGroupRef.current) {
          mainRigidGroupRef.current.style.transform = '';
        }
        onSelectNodeRef.current(cand.nodeId);
      } else if (
        cand?.active &&
        cand.floatingId &&
        cand.origFloatX !== undefined &&
        cand.origFloatY !== undefined
      ) {
        const floatEl = floatingRigidGroupRefs.current.get(cand.floatingId);
        if (
          curDrag?.targetId &&
          curDrag.zone &&
          (onDropNodesRef.current || onDropNodeRef.current)
        ) {
          if (floatEl) {
            floatEl.style.transform = '';
          }
          if (onDropNodesRef.current) {
            onDropNodesRef.current(curDrag.draggedIds, curDrag.targetId, curDrag.zone);
          } else {
            onDropNodeRef.current?.(curDrag.draggedId, curDrag.targetId, curDrag.zone);
          }
        } else {
          const delta = cand.lastDelta ?? { dx: 0, dy: 0 };
          const nextX = Math.round(cand.origFloatX + delta.dx);
          const nextY = Math.round(cand.origFloatY + delta.dy);
          if (nextX !== cand.origFloatX || nextY !== cand.origFloatY) {
            if (floatEl) {
              floatEl.style.transform = formatCrispGroupTransform(
                { dx: nextX - cand.origFloatX, dy: nextY - cand.origFloatY },
                DEFAULT_MINDMAP_TRANSFORM_POLICY
              );
            }
            pendingCommitTransformRef.current = {
              kind: 'floating',
              floatingId: cand.floatingId,
            };
            deferredTransformHandoff = true;
            onMoveFloatingRef.current?.(cand.floatingId, nextX, nextY, {
              x: cand.origFloatX,
              y: cand.origFloatY,
            });
          } else if (floatEl) {
            floatEl.style.transform = '';
          }
          onSelectNodeRef.current(cand.nodeId);
        }
      } else if (cand?.active && !cand.floatingId && !cand.isMainRootDrag) {
        if (
          curDrag?.targetId &&
          curDrag.zone &&
          (onDropNodesRef.current || onDropNodeRef.current)
        ) {
          if (onDropNodesRef.current) {
            onDropNodesRef.current(curDrag.draggedIds, curDrag.targetId, curDrag.zone);
          } else {
            onDropNodeRef.current?.(curDrag.draggedId, curDrag.targetId, curDrag.zone);
          }
        } else if (curDrag?.detachPos && onDetachToFloatingRef.current) {
          onDetachToFloatingRef.current(cand.nodeId, curDrag.detachPos);
        }
      }
      nodeDragCandidateRef.current = null;
      updateDragVisual(null);
      if (!deferredTransformHandoff) {
        setMainDragDelta(null);
        setFloatingDragDelta(null);
      }
      if (panDragRef.current) {
        const pDrag = panDragRef.current;
        const wasRightPan = pDrag.button === 2 && pDrag.active;
        const finalPan = pDrag.lastPan;
        panDragRef.current = null;
        setIsPanning(false);
        if (finalPan) {
          onPanChange(snapViewportOffset(finalPan, DEFAULT_MINDMAP_TRANSFORM_POLICY));
        }
        if (wasRightPan) {
          setTimeout(() => {
            didRightPanRef.current = false;
          }, 120);
        }
      }

      if (didNodeDragRef.current) {
        setTimeout(() => {
          didNodeDragRef.current = false;
        }, 0);
      }
    };

    const handlePointerMove = (e: MouseEvent) => {
      // 外部窗口松手兜底：若任一拖拽进行中但鼠标键已释放（buttons === 0），立即安全收尾防止粘手
      const hasAnyActiveDrag = Boolean(
        relDragRef.current ||
          zoneDragRef.current ||
          calloutDragRef.current ||
          boundaryRangeDragRef.current ||
          marqueeRef.current ||
          nodeDragCandidateRef.current ||
          panDragRef.current
      );
      if (hasAnyActiveDrag && e.buttons === 0) {
        finishActiveGestures(e);
        return;
      }

      // 1. 关联线控制柄与端点锚点拖动（纯局部预览，零高延迟）
      if (relDragRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const cx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
        const cy = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
        const drag = relDragRef.current;

        if (drag.mode === 'c1' || drag.mode === 'c2') {
          const offset = {
            dx: Math.round(cx - drag.anchorX),
            dy: Math.round(cy - drag.anchorY),
          };
          const patch: Partial<MindMapRelationship> =
            drag.mode === 'c1'
              ? { ...(drag.basePatch ?? {}), style: 'curve', controlOffset: offset }
              : { ...(drag.basePatch ?? {}), style: 'curve', control2Offset: offset };
          drag.lastPatch = patch;
          setRelDragPreview({ relId: drag.relId, patch });
        } else {
          // 端点拖拽：检测是否悬浮在可改连节点上，或在原节点边上换锚点方向
          let hovered: NodeLayout | null = null;
          for (const l of layoutResultRef.current.layouts) {
            if (l.node.id === drag.otherNodeId) continue;
            if (
              cx >= l.x - 10 &&
              cx <= l.x + l.width + 10 &&
              cy >= l.y - 10 &&
              cy <= l.y + l.height + 10
            ) {
              hovered = l;
              break;
            }
          }
          if (hovered) {
            const side = detectAnchorSide(hovered, cx, cy);
            const patch: Partial<MindMapRelationship> =
              drag.mode === 'sourceEnd'
                ? { sourceId: hovered.node.id, sourceAnchor: side }
                : { targetId: hovered.node.id, targetAnchor: side };
            drag.lastPatch = patch;
            setRelDragPreview({
              relId: drag.relId,
              patch,
              hoverTargetNodeId: hovered.node.id,
            });
          } else {
            drag.lastPatch = null;
            setRelDragPreview({
              relId: drag.relId,
              patch: {},
              freeEndPt: { mode: drag.mode, x: cx, y: cy },
            });
          }
        }
        return;
      }

      // 2. 分区框移动/8向缩放（纯局部预览）
      if (zoneDragRef.current) {
        const z = zoneDragRef.current;
        const dx = Math.round((e.clientX - z.startClientX) / zoomRef.current);
        const dy = Math.round((e.clientY - z.startClientY) / zoomRef.current);
        if (z.mode === 'move') {
          z.lastDx = dx;
          z.lastDy = dy;
          const nextBox = {
            x: z.origX + dx,
            y: z.origY + dy,
            width: z.origW,
            height: z.origH,
          };
          z.lastBox = nextBox;
          setZoneDragPreview({ zoneId: z.zoneId, ...nextBox });
        } else {
          let x = z.origX;
          let y = z.origY;
          let w = z.origW;
          let h = z.origH;
          if (z.mode.includes('e')) w = Math.max(120, z.origW + dx);
          if (z.mode.includes('s')) h = Math.max(80, z.origH + dy);
          if (z.mode.includes('w')) {
            const nw = Math.max(120, z.origW - dx);
            x = z.origX + (z.origW - nw);
            w = nw;
          }
          if (z.mode.includes('n')) {
            const nh = Math.max(80, z.origH - dy);
            y = z.origY + (z.origH - nh);
            h = nh;
          }
          const nextBox = { x, y, width: w, height: h };
          z.lastBox = nextBox;
          setZoneDragPreview({ zoneId: z.zoneId, ...nextBox });
        }
        return;
      }

      // 2.5 标注气泡自由拖拽偏移
      if (calloutDragRef.current) {
        const cd = calloutDragRef.current;
        const dist = Math.hypot(e.clientX - cd.startClientX, e.clientY - cd.startClientY);
        if (!cd.active && dist < 5) return;
        cd.active = true;
        didCalloutDragRef.current = true;
        const dx = Math.round((e.clientX - cd.startClientX) / zoomRef.current);
        const dy = Math.round((e.clientY - cd.startClientY) / zoomRef.current);
        cd.lastDx = dx;
        cd.lastDy = dy;
        setCalloutDragPreview({ calloutId: cd.calloutId, dx, dy });
        return;
      }

      // 2.6 外框上下同级范围调节柄拖拽
      if (boundaryRangeDragRef.current && containerRef.current) {
        const br = boundaryRangeDragRef.current;
        const rect = containerRef.current.getBoundingClientRect();
        const cy = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
        let targetIdx = br.handle === 'start' ? br.origStart : br.origEnd;
        let bestDist = Infinity;
        for (let i = 0; i < br.childBoxes.length; i++) {
          const box = br.childBoxes[i];
          const midY = (box.minY + box.maxY) / 2;
          const dist = Math.abs(cy - midY);
          if (dist < bestDist) {
            bestDist = dist;
            targetIdx = i;
          }
        }
        const nextStart =
          br.handle === 'start' ? Math.min(targetIdx, br.origEnd) : br.origStart;
        const nextEnd =
          br.handle === 'end' ? Math.max(targetIdx, br.origStart) : br.origEnd;
        br.nextStart = nextStart;
        br.nextEnd = nextEnd;

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let i = nextStart; i <= nextEnd; i++) {
          const box = br.childBoxes[i];
          if (!box) continue;
          if (box.minX < minX) minX = box.minX;
          if (box.minY < minY) minY = box.minY;
          if (box.maxX > maxX) maxX = box.maxX;
          if (box.maxY > maxY) maxY = box.maxY;
        }
        if (Number.isFinite(minX)) {
          const pad = 12;
          const topPad = br.hasTitle ? pad + 6 : pad;
          setBoundaryRangePreview({
            boundaryId: br.boundaryId,
            x: minX - pad,
            y: minY - topPad,
            width: maxX - minX + pad * 2,
            height: maxY - minY + topPad + pad,
          });
        }
        return;
      }

      // 3. 空白框选矩形
      if (marqueeRef.current && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const cx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
        const cy = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
        marqueeRef.current.curX = cx;
        marqueeRef.current.curY = cy;
        const x = Math.min(marqueeRef.current.startX, cx);
        const y = Math.min(marqueeRef.current.startY, cy);
        const width = Math.abs(cx - marqueeRef.current.startX);
        const height = Math.abs(cy - marqueeRef.current.startY);
        setMarqueeBox({ x, y, width, height });
        return;
      }

      // 4. 节点拖拽（主图本体平移 / 自由主题平移+磁吸 / 树节点重组）
      const cand = nodeDragCandidateRef.current;
      if (cand) {
        const deltaRes = computeContinuousDragDelta({
          startX: cand.startX,
          startY: cand.startY,
          clientX: e.clientX,
          clientY: e.clientY,
          zoom: zoomRef.current,
          deadzonePx: 5,
          anchor: cand.dragAnchor,
        });
        if (!deltaRes.active) return;

        cand.dragAnchor = deltaRes.anchor;
        cand.active = true;
        didNodeDragRef.current = true;

        if (cand.isMainRootDrag && cand.origRootOffset) {
          const snappedDelta = snapViewportOffset(
            { x: deltaRes.dx, y: deltaRes.dy },
            DEFAULT_MINDMAP_TRANSFORM_POLICY
          );
          const dx = snappedDelta.x;
          const dy = snappedDelta.y;
          cand.lastDelta = { dx, dy };
          setGrabbingBodyCursor(true);
          const hasCrossLinks = (relationshipsRef.current?.length ?? 0) > 0;
          scheduleRaf(() => {
            if (mainRigidGroupRef.current) {
              mainRigidGroupRef.current.style.transform = formatCrispGroupTransform(
                { dx, dy },
                DEFAULT_MINDMAP_TRANSFORM_POLICY
              );
            }
            if (hasCrossLinks) {
              setMainDragDelta({ dx, dy });
            }
          });
          return;
        }

        const el = containerRef.current;
        const excludedTargetIds = new Set<string>();
        const collectSubtreeIds = (n: MindMapNode) => {
          excludedTargetIds.add(n.id);
          n.children?.forEach(collectSubtreeIds);
          n.summaries?.forEach((s) => collectSubtreeIds(s.topic));
        };
        for (const id of cand.draggedIds) {
          const dn = findNodeAcrossDoc(rootRef.current, floatingRef.current, id);
          if (dn) collectSubtreeIds(dn);
          else excludedTargetIds.add(id);
        }

        const dropCandidates = layoutResultRef.current.layouts.map((l) => ({
          nodeId: l.node.id,
          title: l.node.title,
          x: l.x,
          y: l.y,
          width: l.width,
          height: l.height,
          depth: l.depth,
          isFloatingRoot: l.isFloatingRoot,
          isSummaryTopic: l.isSummaryTopic,
        }));

        let cx = 0;
        let cy = 0;
        let dropHit: ReturnType<typeof resolveCanvasDropHit> = null;
        if (el) {
          const rect = el.getBoundingClientRect();
          cx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
          cy = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
          dropHit = resolveCanvasDropHit({
            cx,
            cy,
            layouts: dropCandidates,
            excludedTargetIds,
            policy: DEFAULT_MINDMAP_INTERACTION_POLICY,
          });
        }

        if (cand.floatingId && cand.origFloatX !== undefined && cand.origFloatY !== undefined) {
          let dx = deltaRes.dx;
          let dy = deltaRes.dy;
          let guides: SnapGuideLine[] = [];

          if (!dropHit && !e.altKey && cand.origFloatLayout) {
            const peers = layoutResultRef.current.layouts
              .filter(
                (l) =>
                  (l.depth === 0 && !l.isFloatingRoot) ||
                  (l.isFloatingRoot && l.floatingId !== cand.floatingId)
              )
              .map((l) => ({
                id: l.node.id,
                x: l.x,
                y: l.y,
                width: l.width,
                height: l.height,
              }));
            const threshold = Math.max(4, Math.min(12, 6 / Math.max(0.25, zoomRef.current)));
            const snapped = computeSnapGuidelines(
              {
                x: cand.origFloatLayout.x + dx,
                y: cand.origFloatLayout.y + dy,
                width: cand.origFloatLayout.width,
                height: cand.origFloatLayout.height,
              },
              peers,
              threshold
            );
            dx = snapped.x - cand.origFloatLayout.x;
            dy = snapped.y - cand.origFloatLayout.y;
            guides = snapped.guides;
          }

          const snappedDelta = snapViewportOffset({ x: dx, y: dy }, DEFAULT_MINDMAP_TRANSFORM_POLICY);
          dx = snappedDelta.x;
          dy = snappedDelta.y;
          cand.lastDelta = { dx, dy };
          setGrabbingBodyCursor(true);
          const fid = cand.floatingId;
          const hasCrossLinks = (relationshipsRef.current?.length ?? 0) > 0;
          const guidesKey = guides.map((g) => `${g.axis}:${g.pos}:${Math.round(g.from)}:${Math.round(g.to)}`).join('|');
          scheduleRaf(() => {
            const floatEl = floatingRigidGroupRefs.current.get(fid);
            if (floatEl) {
              floatEl.style.transform = formatCrispGroupTransform(
                { dx, dy },
                DEFAULT_MINDMAP_TRANSFORM_POLICY
              );
            }
            if (snapGuidesKeyRef.current !== guidesKey) {
              snapGuidesKeyRef.current = guidesKey;
              setSnapGuides(guides);
            }
            if (hasCrossLinks) {
              setFloatingDragDelta({ floatingId: fid, dx, dy });
            }
          });
          if (dropHit) {
            updateDragVisual({
              draggedId: cand.nodeId,
              draggedIds: cand.draggedIds,
              title: cand.title,
              clientX: e.clientX,
              clientY: e.clientY,
              targetId: dropHit.targetId,
              targetTitle: dropHit.targetTitle,
              zone: dropHit.zone,
              isFloatingDrag: true,
              detachPos: null,
            });
          } else if (dragVisualRef.current) {
            updateDragVisual(null);
          }
          return;
        }

        const canDetachToFloat =
          Boolean(el && cand.origNodeRect && onDetachToFloatingRef.current) &&
          cand.draggedIds.length === 1 &&
          shouldDetachDragToFloating({
            cx,
            cy,
            origRect: cand.origNodeRect!,
            hasDropTarget: Boolean(dropHit),
            isFloatingRoot: Boolean(cand.floatingId),
            isMainRoot: Boolean(cand.isMainRootDrag),
            policy: DEFAULT_MINDMAP_INTERACTION_POLICY,
          });
        const detachPos =
          canDetachToFloat && cand.origNodeRect
            ? {
                x: Math.round(cx - cand.origNodeRect.width / 2),
                y: Math.round(cy - cand.origNodeRect.height / 2),
              }
            : null;

        updateDragVisual({
          draggedId: cand.nodeId,
          draggedIds: cand.draggedIds,
          title: cand.title,
          clientX: e.clientX,
          clientY: e.clientY,
          targetId: dropHit?.targetId ?? null,
          targetTitle: dropHit?.targetTitle ?? null,
          zone: dropHit?.zone ?? null,
          detachPos,
        });
        return;
      }

      // 5. 画布平移（右键 / 中键 / Alt + 左键 / 手型工具 / 按住空格：rAF GPU 直写，零 React 重渲染）
      const pDrag = panDragRef.current;
      if (pDrag) {
        const panRes = computeContinuousDragDelta({
          startX: pDrag.startX,
          startY: pDrag.startY,
          clientX: e.clientX,
          clientY: e.clientY,
          zoom: 1,
          deadzonePx: pDrag.active ? 0 : 5,
          anchor: pDrag.dragAnchor,
        });
        if (!panRes.active) return;

        pDrag.dragAnchor = panRes.anchor;
        if (!pDrag.active) {
          pDrag.active = true;
          if (pDrag.button === 2) {
            didRightPanRef.current = true;
          }
          setIsPanning(true);
        }
        setGrabbingBodyCursor(true);

        if (!pDrag.notifiedActivity && Math.hypot(panRes.dx, panRes.dy) > 2) {
          pDrag.notifiedActivity = true;
          onCanvasPanActivityRef.current?.();
        }

        const snappedPan = snapViewportOffset(
          { x: pDrag.origPanX + panRes.dx, y: pDrag.origPanY + panRes.dy },
          DEFAULT_MINDMAP_TRANSFORM_POLICY
        );
        pDrag.lastPan = snappedPan;
        panRef.current = snappedPan;
        scheduleRaf(() => {
          if (viewportTransformRef.current) {
            viewportTransformRef.current.style.transform = formatCrispViewportTransform(
              snappedPan,
              zoomRef.current,
              DEFAULT_MINDMAP_TRANSFORM_POLICY
            );
          }
          if (bgTextureRef.current) {
            bgTextureRef.current.style.backgroundPosition = `${snappedPan.x}px ${snappedPan.y}px`;
          }
        });
      }
    };

    const handlePointerUp = (e: MouseEvent) => {
      finishActiveGestures(e);
    };

    const handleWindowBlur = () => {
      finishActiveGestures();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        finishActiveGestures();
      }
    };

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelPendingRaf();
      setGrabbingBodyCursor(false);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [onPanChange]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const handleMouseDownCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isHandMode || isMapShotMode) return;
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    e.preventDefault();
    e.stopPropagation();
    panDragRef.current = {
      button: 0,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panRef.current.x,
      origPanY: panRef.current.y,
      active: true,
      dragAnchor: { x: e.clientX, y: e.clientY },
      lastPan: null,
      notifiedActivity: false,
    };
    setIsPanning(true);
  };

  const handleMouseDownOnCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement;
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      activeEl &&
      activeEl !== document.body &&
      !targetEl.closest('input, textarea, select')
    ) {
      activeEl.blur?.();
    }
    // 1. 中键拖拽 / 右键拖拽 / Alt + 左键拖拽 -> 画布平移
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      if (e.button === 1) e.preventDefault();
      if (e.button === 2) didRightPanRef.current = false;
      const immediatePan = e.button === 1 || (e.button === 0 && e.altKey);
      panDragRef.current = {
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
        active: immediatePan,
        dragAnchor: immediatePan ? { x: e.clientX, y: e.clientY } : null,
        lastPan: null,
        notifiedActivity: false,
      };
      if (immediatePan) setIsPanning(true);
      return;
    }

    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.mindmap-node-card, .mindmap-interactive')) {
      return;
    }

    if (relationshipCreation && onCompleteRelationshipCreation) {
      e.stopPropagation();
      const pt = toCanvasCoords(e.clientX, e.clientY);
      onCompleteRelationshipCreation(undefined, pt, e.shiftKey);
      return;
    }

    // 2. 空白左键拖拽 -> 默认启动矩形框选（按住 Shift/Ctrl/Meta 叠加已有选区）
    if (onSelectNodes) {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      marqueeRef.current = {
        startX: pt.x,
        startY: pt.y,
        curX: pt.x,
        curY: pt.y,
        additive: e.shiftKey || e.ctrlKey || e.metaKey,
        baseSelectedIds: Array.from(effectiveSelectedSetRef.current),
      };
      setMarqueeBox({ x: pt.x, y: pt.y, width: 0, height: 0 });
    }
  };

  const [editingRelId, setEditingRelId] = useState<string | null>(null);
  const [relLabelDraft, setRelLabelDraft] = useState('');
  const [editingCalloutKey, setEditingCalloutKey] = useState<string | null>(null);
  const [calloutDraft, setCalloutDraft] = useState('');
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [zoneDraft, setZoneDraft] = useState('');
  const [editingBoundaryKey, setEditingBoundaryKey] = useState<string | null>(null);
  const [boundaryDraft, setBoundaryDraft] = useState('');

  useEffect(() => {
    if (!autoEditCalloutKey) return;
    setEditingCalloutKey(autoEditCalloutKey.id);
    setCalloutDraft('');
  }, [autoEditCalloutKey]);

  useEffect(() => {
    if (!autoEditBoundaryKey) return;
    const hit = layoutResultRef.current.boundaries.find((b) => b.id === autoEditBoundaryKey.id);
    setEditingBoundaryKey(autoEditBoundaryKey.id);
    setBoundaryDraft(hit?.boundary.title ?? '');
  }, [autoEditBoundaryKey]);

  const bgStep = Math.max(10, Math.round(24 * zoom));
  const snappedPan = snapViewportOffset(pan, DEFAULT_MINDMAP_TRANSFORM_POLICY);
  const gridLineRgba = isLightSurface ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.22)';
  const dotInkRgba = isLightSurface ? 'rgba(15, 23, 42, 0.30)' : 'rgba(255, 255, 255, 0.4)';
  const bgStyle: React.CSSProperties =
    canvasBg === 'plain'
      ? {}
      : canvasBg === 'grid'
      ? {
          backgroundImage: `linear-gradient(to right, ${gridLineRgba} 1px, transparent 1px), linear-gradient(to bottom, ${gridLineRgba} 1px, transparent 1px)`,
          backgroundSize: `${bgStep}px ${bgStep}px`,
          backgroundPosition: `${snappedPan.x}px ${snappedPan.y}px`,
        }
      : {
          backgroundImage: `radial-gradient(${dotInkRgba} 1px, transparent 1px)`,
          backgroundSize: `${bgStep}px ${bgStep}px`,
          backgroundPosition: `${snappedPan.x}px ${snappedPan.y}px`,
        };

  const incomingConnColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of layoutResult.connections) {
      if (c.color) map.set(c.to.node.id, c.color);
    }
    return map;
  }, [layoutResult.connections]);

  const floatingIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    (floatingTopics ?? []).forEach((f, idx) => map.set(f.id, idx));
    return map;
  }, [floatingTopics]);

  const rootLayout = layoutResult.layouts.find((l) => l.depth === 0 && !l.isFloatingRoot);
  const rootCenterX = rootLayout ? rootLayout.x + rootLayout.width / 2 : 0;

  const foldedZoneHiddenFloatingIds = useMemo(() => {
    const hidden = new Set<string>();
    const foldedZones = (zones ?? []).filter((z) => z.folded);
    if (foldedZones.length === 0 || !floatingTopics) return hidden;
    for (const ft of floatingTopics) {
      const ftLayout = layoutResult.layouts.find((l) => l.floatingId === ft.id && l.isFloatingRoot);
      const rect = ftLayout
        ? { x: ftLayout.x, y: ftLayout.y, width: ftLayout.width, height: ftLayout.height }
        : { x: ft.x, y: ft.y, width: 120, height: 36 };
      if (foldedZones.some((z) => isRectInsideZone(rect, z))) {
        hidden.add(ft.id);
      }
    }
    return hidden;
  }, [zones, floatingTopics, layoutResult.layouts]);

  // 按树分组切分要素，实现整树单容器 GPU 刚体同步平移（零断层、零重排）
  const groupedTreeLayers = useMemo(() => {
    const main = {
      layouts: [] as NodeLayout[],
      connections: [] as typeof layoutResult.connections,
      summaries: [] as typeof layoutResult.summaries,
      boundaries: [] as BoundaryLayout[],
      callouts: [] as CalloutLayout[],
    };
    const floating = new Map<string, typeof main>();
    const ensureFloat = (fid: string) => {
      let bucket = floating.get(fid);
      if (!bucket) {
        bucket = { layouts: [], connections: [], summaries: [], boundaries: [], callouts: [] };
        floating.set(fid, bucket);
      }
      return bucket;
    };

    for (const l of layoutResult.layouts) {
      if (l.floatingId && foldedZoneHiddenFloatingIds.has(l.floatingId)) continue;
      if (l.floatingId) ensureFloat(l.floatingId).layouts.push(l);
      else main.layouts.push(l);
    }
    for (const c of layoutResult.connections) {
      if (c.from.floatingId) ensureFloat(c.from.floatingId).connections.push(c);
      else main.connections.push(c);
    }
    for (const s of layoutResult.summaries ?? []) {
      const fid = layoutById.get(s.hostNodeId)?.floatingId;
      if (fid) ensureFloat(fid).summaries.push(s);
      else main.summaries.push(s);
    }
    for (const b of layoutResult.boundaries ?? []) {
      const fid = layoutById.get(b.hostNodeId)?.floatingId;
      if (fid) ensureFloat(fid).boundaries.push(b);
      else main.boundaries.push(b);
    }
    for (const cal of layoutResult.callouts ?? []) {
      const fid = layoutById.get(cal.hostNodeId)?.floatingId;
      if (fid) ensureFloat(fid).callouts.push(cal);
      else main.callouts.push(cal);
    }
    return { main, floating };
  }, [layoutResult, layoutById, foldedZoneHiddenFloatingIds]);

  const getEffectiveNodeRect = (l: NodeLayout) => {
    if (!l.floatingId && mainDragDelta) {
      return { ...l, x: l.x + mainDragDelta.dx, y: l.y + mainDragDelta.dy };
    }
    if (l.floatingId && floatingDragDelta?.floatingId === l.floatingId) {
      return {
        ...l,
        x: l.x + floatingDragDelta.dx,
        y: l.y + floatingDragDelta.dy,
      };
    }
    return l;
  };

  // Memoize obstacle-aware relationship routing so pan/zoom/hover/selection stay 0ms routing cost
  const routedRelationshipsById = useMemo(() => {
    const map = new Map<
      string,
      { rel: MindMapRelationship; routed: ReturnType<typeof routeRelationshipGeometry> }
    >();
    const relList = relationships ?? [];
    if (relList.length === 0) return map;
    const resolveRect = (l: NodeLayout): RectBox => {
      if (!l.floatingId && mainDragDelta) {
        return { x: l.x + mainDragDelta.dx, y: l.y + mainDragDelta.dy, width: l.width, height: l.height };
      }
      if (l.floatingId && floatingDragDelta?.floatingId === l.floatingId) {
        return {
          x: l.x + floatingDragDelta.dx,
          y: l.y + floatingDragDelta.dy,
          width: l.width,
          height: l.height,
        };
      }
      return { x: l.x, y: l.y, width: l.width, height: l.height };
    };
    const effectiveRectEntries = layoutResult.layouts.map((l) => ({
      id: l.node.id,
      rect: resolveRect(l),
    }));
    const defaultStyle = themeProfile.roles.relationship.style;
    for (const rawRel of relList) {
      const rel =
        relDragPreview?.relId === rawRel.id
          ? { ...rawRel, ...relDragPreview.patch }
          : rawRel;
      const rawSrc = layoutById.get(rel.sourceId);
      const rawDst = layoutById.get(rel.targetId);
      if (!rawSrc || !rawDst) continue;
      const obstacles: RectBox[] = [];
      for (const entry of effectiveRectEntries) {
        if (entry.id !== rel.sourceId && entry.id !== rel.targetId) {
          obstacles.push(entry.rect);
        }
      }
      const routed = routeRelationshipGeometry({
        srcRect: resolveRect(rawSrc),
        dstRect: resolveRect(rawDst),
        obstacles,
        rel,
        defaultStyle,
        freeEndPt:
          relDragPreview?.relId === rawRel.id ? relDragPreview.freeEndPt ?? null : null,
      });
      map.set(rawRel.id, { rel, routed });
    }
    return map;
  }, [
    relationships,
    layoutResult,
    layoutById,
    mainDragDelta,
    floatingDragDelta,
    relDragPreview,
    themeProfile.roles.relationship.style,
  ]);

  const startBoundaryRangeDrag = (
    handle: 'start' | 'end',
    b: BoundaryLayout,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (b.boundary.rangeType !== 'children') return;
    const hostNode = findNodeAcrossDoc(
      rootRef.current,
      floatingRef.current,
      b.hostNodeId
    );
    const children = hostNode?.children ?? [];
    if (children.length === 0) return;

    const layoutMap = new Map<string, NodeLayout>();
    for (const l of layoutResultRef.current.layouts) layoutMap.set(l.node.id, l);

    const childBoxes: Array<{ minX: number; minY: number; maxX: number; maxY: number }> = [];
    for (const child of children) {
      const ids = new Set<string>();
      collectSubtreeNodeIds(child, ids);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const id of ids) {
        const l = layoutMap.get(id);
        if (!l) continue;
        if (l.x < minX) minX = l.x;
        if (l.y < minY) minY = l.y;
        if (l.x + l.width > maxX) maxX = l.x + l.width;
        if (l.y + l.height > maxY) maxY = l.y + l.height;
      }
      childBoxes.push(
        Number.isFinite(minX)
          ? { minX, minY, maxX, maxY }
          : { minX: b.x, minY: b.y, maxX: b.x + b.width, maxY: b.y + b.height }
      );
    }

    const origStart = Math.max(0, Math.min(b.boundary.rangeStart, children.length - 1));
    const origEnd = Math.max(origStart, Math.min(b.boundary.rangeEnd, children.length - 1));
    boundaryRangeDragRef.current = {
      hostNodeId: b.hostNodeId,
      boundaryId: b.id,
      handle,
      origStart,
      origEnd,
      nextStart: origStart,
      nextEnd: origEnd,
      childBoxes,
      hasTitle: Boolean(b.boundary.title),
    };
  };

  const renderRigidTreeGroup = (
    groupKey: string,
    delta: { dx: number; dy: number } | null,
    group: typeof groupedTreeLayers.main,
    groupRef?: (el: HTMLDivElement | null) => void
  ) => (
    <div
      key={groupKey}
      data-rigid-group={groupKey}
      ref={groupRef}
      style={
        delta
          ? {
              transform: formatCrispGroupTransform(delta, DEFAULT_MINDMAP_TRANSFORM_POLICY),
            }
          : undefined
      }
      className="absolute inset-0 pointer-events-none"
    >
      {/* 外框图层 (Boundaries - 仅边框线、标题徽章与范围控制柄可点，内部透传框选) */}
      {group.boundaries.map((b: BoundaryLayout) => {
        const isBSel = selectedBoundaryId === b.id;
        const preview = boundaryRangePreview?.boundaryId === b.id ? boundaryRangePreview : null;
        const effX = preview ? preview.x : b.x;
        const effY = preview ? preview.y : b.y;
        const effW = preview ? preview.width : b.width;
        const effH = preview ? preview.height : b.height;

        const borderColor = b.boundary.borderColor || themeProfile.roles.boundary.borderColor;
        const strokeColor = borderColor;
        const fillBg =
          b.boundary.background !== undefined
            ? b.boundary.background
            : themeProfile.roles.boundary.background;
        const shape = b.boundary.shape ?? themeProfile.roles.boundary.shape;
        const lineStyle =
          b.boundary.lineStyle ??
          (b.boundary.dashed === false
            ? 'solid'
            : b.boundary.dashed === true
            ? 'dashed'
            : themeProfile.roles.boundary.lineStyle);
        const lineWidth = b.boundary.lineWidth ?? themeProfile.roles.boundary.lineWidth;
        const dashArray = resolveStrokeDashArray(lineStyle, lineWidth);

        const handleSelectBoundary = (e: React.MouseEvent) => {
          e.stopPropagation();
          onSelectBoundary?.(b.hostNodeId, b.id);
        };
        const openBoundaryContextMenu = (e: React.MouseEvent) => {
          if (!onBoundaryContextMenu) return;
          e.preventDefault();
          e.stopPropagation();
          onSelectBoundary?.(b.hostNodeId, b.id);
          onBoundaryContextMenu(
            b.hostNodeId,
            b.id,
            e.clientX,
            e.clientY,
            toAnchorRect(e.currentTarget)
          );
        };
        const isBEdit = editingBoundaryKey === b.id;
        const boundaryGeom = buildBoundaryOutlinePath(shape, effW, effH);
        const surfaceCutoutColor =
          canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
        const useDoubleStroke =
          lineStyle === 'double' && !boundaryGeom.inner && lineWidth > 0;

        return (
          <div
            key={b.id}
            data-boundary-shape={shape}
            style={{
              left: `${effX}px`,
              top: `${effY}px`,
              width: `${effW}px`,
              height: `${effH}px`,
            }}
            className="pointer-events-none absolute"
          >
            <svg
              className="absolute inset-0 overflow-visible pointer-events-none"
              width={effW}
              height={effH}
            >
              {isBSel && (
                <path
                  d={boundaryGeom.outer}
                  fill="none"
                  stroke="#FACC15"
                  strokeWidth={lineWidth + 4}
                  strokeOpacity={0.28}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              <path
                d={boundaryGeom.outer}
                fill={boundaryGeom.closed && fillBg !== 'transparent' ? fillBg : 'none'}
                stroke={lineWidth <= 0 ? 'none' : strokeColor}
                strokeWidth={useDoubleStroke ? Math.max(3, lineWidth + 1.5) : Math.max(0, lineWidth)}
                strokeDasharray={preview ? '4 4' : dashArray}
                strokeLinecap={lineStyle === 'dotted' ? 'round' : 'butt'}
                strokeLinejoin="round"
              />

              {useDoubleStroke && (
                <path
                  d={boundaryGeom.outer}
                  fill="none"
                  stroke={surfaceCutoutColor}
                  strokeWidth={Math.max(1, lineWidth * 0.45)}
                  strokeLinejoin="round"
                />
              )}

              {boundaryGeom.inner && lineWidth > 0 && (
                <path
                  d={boundaryGeom.inner}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={Math.max(1, lineWidth * 0.65)}
                  strokeDasharray={preview ? '4 4' : dashArray}
                  strokeLinejoin="round"
                />
              )}
            </svg>

            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleSelectBoundary}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onSelectBoundary?.(b.hostNodeId, b.id);
                setEditingBoundaryKey(b.id);
                setBoundaryDraft(b.boundary.title ?? '');
              }}
              onContextMenu={openBoundaryContextMenu}
              className="mindmap-interactive pointer-events-auto absolute -top-1.5 inset-x-0 h-3 cursor-pointer"
            />
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleSelectBoundary}
              onContextMenu={openBoundaryContextMenu}
              className="mindmap-interactive pointer-events-auto absolute -bottom-1.5 inset-x-0 h-3 cursor-pointer"
            />
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleSelectBoundary}
              onContextMenu={openBoundaryContextMenu}
              className="mindmap-interactive pointer-events-auto absolute inset-y-0 -left-1.5 w-3 cursor-pointer"
            />
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleSelectBoundary}
              onContextMenu={openBoundaryContextMenu}
              className="mindmap-interactive pointer-events-auto absolute inset-y-0 -right-1.5 w-3 cursor-pointer"
            />

            {isBEdit ? (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="mindmap-interactive pointer-events-auto absolute -top-3 left-3 min-w-[76px] max-w-[200px] px-2 py-0.5 rounded-md bg-slate-900/95 border z-30 shadow-sm flex items-center"
                style={{ borderColor: borderColor }}
              >
                <input
                  autoFocus
                  value={boundaryDraft}
                  onMouseDown={(e) => e.stopPropagation()}
                  onChange={(e) => setBoundaryDraft(e.target.value)}
                  onBlur={() => {
                    onUpdateBoundaryTitle?.(b.hostNodeId, b.id, boundaryDraft.trim() || undefined);
                    setEditingBoundaryKey(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      onUpdateBoundaryTitle?.(b.hostNodeId, b.id, boundaryDraft.trim() || undefined);
                      setEditingBoundaryKey(null);
                    } else if (e.key === 'Escape') {
                      setEditingBoundaryKey(null);
                    }
                  }}
                  placeholder="外框标题"
                  style={{
                    color: b.boundary.titleColor || borderColor,
                    fontSize: `${b.boundary.titleFontSize ?? 10}px`,
                  }}
                  className="vk-inline-editor w-28 font-medium select-text cursor-text"
                />
              </div>
            ) : b.boundary.title ? (
              <span
                onMouseDown={(e) => e.stopPropagation()}
                onClick={handleSelectBoundary}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectBoundary?.(b.hostNodeId, b.id);
                  setEditingBoundaryKey(b.id);
                  setBoundaryDraft(b.boundary.title ?? '');
                }}
                onContextMenu={openBoundaryContextMenu}
                className="mindmap-interactive pointer-events-auto absolute -top-3 left-3 px-2 py-0.5 rounded-md font-medium bg-slate-900/95 border cursor-pointer shadow-sm"
                style={{
                  color: b.boundary.titleColor || borderColor,
                  borderColor: `${borderColor}88`,
                  fontSize: `${b.boundary.titleFontSize ?? 10}px`,
                }}
              >
                {b.boundary.title}
              </span>
            ) : isBSel ? (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingBoundaryKey(b.id);
                  setBoundaryDraft('');
                }}
                className="mindmap-interactive pointer-events-auto absolute -top-3 left-3 px-2 py-0.5 rounded-md text-[10px] text-amber-200 bg-slate-900/95 border border-amber-400/50 hover:bg-amber-500/20 shadow-sm cursor-pointer"
              >
                + 标题
              </button>
            ) : null}

            {isBSel && onDeleteBoundary && (
              <button
                type="button"
                title="删除外框"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteBoundary(b.hostNodeId, b.id);
                }}
                className="mindmap-interactive pointer-events-auto absolute -top-2.5 -right-2.5 w-4 h-4 rounded-full bg-slate-900 border border-rose-500/60 text-rose-300 hover:bg-rose-500 hover:text-white flex items-center justify-center shadow cursor-pointer z-20"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}

            {isBSel && b.boundary.rangeType === 'children' && (
              <>
                <div
                  title="上下拖拽调整外框起始分支范围"
                  onMouseDown={(e) => startBoundaryRangeDrag('start', b, e)}
                  className="mindmap-interactive pointer-events-auto absolute -top-1.5 left-1/2 -translate-x-1/2 w-7 h-3 rounded-full bg-amber-400 border border-slate-900 shadow cursor-ns-resize flex items-center justify-center z-20"
                >
                  <div className="w-3 h-0.5 rounded-full bg-slate-900/80" />
                </div>
                <div
                  title="上下拖拽调整外框结束分支范围"
                  onMouseDown={(e) => startBoundaryRangeDrag('end', b, e)}
                  className="mindmap-interactive pointer-events-auto absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-7 h-3 rounded-full bg-amber-400 border border-slate-900 shadow cursor-ns-resize flex items-center justify-center z-20"
                >
                  <div className="w-3 h-0.5 rounded-full bg-slate-900/80" />
                </div>
              </>
            )}
          </div>
        );
      })}

      {/* 同树 SVG 连线、概要括号与标注尾线（随容器整块刚体平移） */}
      <svg
        className="absolute inset-0 overflow-visible pointer-events-none"
        style={{ width: '100%', height: '100%' }}
      >
        <defs>
          {group.connections.map((conn) => {
            if (!conn.arrowEnd || conn.arrowEnd === 'none') return null;
            const activeCol = conn.color ?? branchColor ?? (isLightSurface ? '#334155' : 'rgba(80,140,200,0.65)');
            const safeConnId = conn.id.replace(/[^a-zA-Z0-9_-]/g, '');
            const surfaceFill = canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
            return renderSvgArrowMarker(
              `mm-conn-arrow-${safeConnId}`,
              conn.arrowEnd,
              activeCol,
              resolveBranchStrokeWidth({
                localWidth: conn.lineWidth,
                globalWidth: globalBranchLineWidth,
                tapered: conn.tapered,
                depth: conn.to.depth,
                isDepthOne: conn.isDepthOne,
              }),
              false,
              surfaceFill
            );
          })}
        </defs>
        {group.connections.map((conn) => {
          const isRelatedToSelected =
            effectiveSelectedSet.has(conn.from.node.id) ||
            effectiveSelectedSet.has(conn.to.node.id);
          const strokeColor =
            conn.color ?? branchColor ?? (isLightSurface ? '#334155' : 'rgba(80,140,200,0.45)');
          const activeCol = strokeColor;
          const activeW = resolveBranchStrokeWidth({
            localWidth: conn.lineWidth,
            globalWidth: globalBranchLineWidth,
            tapered: conn.tapered,
            depth: conn.to.depth,
            isDepthOne: conn.isDepthOne,
          });
          const effBranchStyle = conn.branchStyle ?? branchStyle;
          const connLineStyle = conn.lineStyle ?? 'solid';
          const connDash = resolveStrokeDashArray(connLineStyle, activeW);
          const hasArrowEnd = Boolean(conn.arrowEnd && conn.arrowEnd !== 'none');
          const safeConnId = conn.id.replace(/[^a-zA-Z0-9_-]/g, '');
          const isDoubleBranch = connLineStyle === 'double';
          const surfaceCutoutColor =
            canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];

          if (
            conn.tapered &&
            conn.isDepthOne &&
            !connDash &&
            !isDoubleBranch &&
            !hasArrowEnd &&
            (conn.to.side === 'left' || conn.to.side === 'right') &&
            (effBranchStyle === 'curve' || effBranchStyle === 'straight') &&
            conn.from.node.id !== conn.to.node.id
          ) {
            const isLeft = conn.to.side === 'left';
            const sx = isLeft ? conn.from.x : conn.from.x + conn.from.width;
            const sy = getBranchAnchorY(conn.from, themeProfile);
            const tx = isLeft ? conn.to.x + conn.to.width : conn.to.x;
            const ty = getBranchAnchorY(conn.to, themeProfile);
            const dx = tx - sx;
            const c1x = sx + dx * 0.28;
            const c2x = tx - dx * 0.52;
            const halfBase = Math.max(3.6, activeW * 1.85);
            const halfEnd = Math.max(0.75, activeW * 0.36);
            const ribbonD =
              effBranchStyle === 'straight' || Math.abs(ty - sy) < 0.5
                ? `M ${sx} ${sy - halfBase} L ${tx} ${ty - halfEnd} L ${tx} ${ty + halfEnd} L ${sx} ${sy + halfBase} Z`
                : `M ${sx} ${sy - halfBase} C ${c1x} ${sy - halfBase * 0.42}, ${c2x} ${ty - halfEnd}, ${tx} ${ty - halfEnd} L ${tx} ${ty + halfEnd} C ${c2x} ${ty + halfEnd}, ${c1x} ${sy + halfBase * 0.42}, ${sx} ${sy + halfBase} Z`;
            return (
              <path
                key={conn.id}
                data-connection-id={conn.id}
                data-to-node-id={conn.to.node.id}
                data-line-style="solid"
                data-line-width={String(activeW)}
                data-tapered-ribbon="true"
                d={ribbonD}
                fill={activeCol}
                className="transition-colors duration-150"
              />
            );
          }

          return (
            <g key={conn.id}>
              {isRelatedToSelected && (
                <path
                  d={conn.path}
                  fill="none"
                  stroke={activeCol}
                  strokeOpacity={0.25}
                  strokeWidth={activeW + 4}
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
              )}
              <path
                data-connection-id={conn.id}
                data-to-node-id={conn.to.node.id}
                data-line-style={connLineStyle}
                data-arrow-end={conn.arrowEnd || 'none'}
                data-line-width={String(activeW)}
                d={conn.path}
                fill="none"
                stroke={activeCol}
                strokeWidth={isDoubleBranch ? Math.max(3.2, activeW + 2) : activeW}
                strokeDasharray={connDash}
                strokeLinecap={connLineStyle === 'solid' || connLineStyle === 'dotted' ? 'round' : 'butt'}
                markerEnd={hasArrowEnd ? `url(#mm-conn-arrow-${safeConnId})` : undefined}
                className="transition-colors duration-150"
              />
              {isDoubleBranch && (
                <path
                  d={conn.path}
                  fill="none"
                  stroke={surfaceCutoutColor}
                  strokeWidth={Math.max(1.1, activeW * 0.45)}
                  className="pointer-events-none"
                />
              )}
            </g>
          );
        })}

        {group.summaries.map((sum) => {
          const isSumSel = selectedSummaryId === sum.id;
          const sCol = sum.summary.borderColor || 'rgba(56, 189, 248, 0.75)';
          const sumLineStyle = sum.summary.lineStyle ?? 'solid';
          const sumIsDouble = sumLineStyle === 'double' && sum.lineWidth > 0;
          const sumDash = resolveStrokeDashArray(sumLineStyle, sum.lineWidth);
          const sumCutoutColor =
            canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
          return (
            <g key={sum.id}>
              {isSumSel && (
                <path
                  d={sum.bracketPath}
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth={sum.lineWidth + 4}
                  strokeOpacity={0.28}
                  strokeLinecap="round"
                />
              )}
              <path
                d={sum.bracketPath}
                fill="none"
                stroke={sCol}
                strokeWidth={sumIsDouble ? Math.max(3.2, sum.lineWidth + 1.8) : sum.lineWidth}
                strokeDasharray={sumDash}
                strokeLinecap={sumLineStyle === 'solid' || sumLineStyle === 'dotted' ? 'round' : 'butt'}
              />
              {sumIsDouble && (
                <path
                  d={sum.bracketPath}
                  fill="none"
                  stroke={sumCutoutColor}
                  strokeWidth={Math.max(1.1, sum.lineWidth * 0.45)}
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
              )}
              {onSelectSummary && (
                <path
                  d={sum.bracketPath}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="mindmap-interactive pointer-events-auto cursor-pointer"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectSummary(sum.hostNodeId, sum.id);
                  }}
                />
              )}
            </g>
          );
        })}

        {group.callouts.map((cal: CalloutLayout) => {
          const liveOff =
            calloutDragPreview?.calloutId === cal.id
              ? { dx: calloutDragPreview.dx, dy: calloutDragPreview.dy }
              : { dx: 0, dy: 0 };
          const hostL = layoutById.get(cal.hostNodeId);
          const cx = cal.x + liveOff.dx;
          const cy = cal.y + liveOff.dy;
          let dynamicTail = cal.tailPath;
          if (hostL && (liveOff.dx !== 0 || liveOff.dy !== 0)) {
            const ccx = cx + cal.width / 2;
            const ccy = cy + cal.height / 2;
            const ax = Math.max(hostL.x + 4, Math.min(hostL.x + hostL.width - 4, ccx));
            const ay = Math.max(hostL.y + 4, Math.min(hostL.y + hostL.height - 4, ccy));
            const dx = ax - ccx;
            const dy = ay - ccy;
            const len = Math.max(1, Math.hypot(dx, dy));
            const px = (-dy / len) * 6;
            const py = (dx / len) * 6;
            dynamicTail = `M ${(ccx + px).toFixed(1)} ${(ccy + py).toFixed(1)} L ${ax.toFixed(1)} ${ay.toFixed(1)} L ${(ccx - px).toFixed(1)} ${(ccy - py).toFixed(1)} Z`;
          }
          const tailBg = cal.callout.background || themeProfile.roles.callout.background;
          const tailBorder = cal.callout.borderColor || themeProfile.roles.callout.borderColor;
          const tailLw = cal.callout.lineWidth ?? themeProfile.roles.callout.lineWidth;
          return (
            <path
              key={`tail-${cal.id}`}
              d={dynamicTail}
              fill={tailBg === 'transparent' ? 'none' : tailBg}
              stroke={tailLw <= 0 ? 'none' : tailBorder}
              strokeWidth={tailLw <= 0 ? 0 : Math.min(2.5, Math.max(1, tailLw))}
            />
          );
        })}
      </svg>

      {/* 节点卡片图层 */}
      {group.layouts.map((layout) => {
        const ftWrap =
          layout.isFloatingRoot && layout.floatingId
            ? floatingTopics?.find((f) => f.id === layout.floatingId)
            : undefined;
        const canDragTreeNode =
          (onDropNodes || onDropNode) &&
          layout.depth > 0 &&
          !layout.isSummaryTopic &&
          !layout.isFloatingRoot;
        const canDragFloatingRoot = Boolean(
          ftWrap && (onMoveFloatingTopic || onDropNodes || onDropNode)
        );
        const batchDraggedIds =
          effectiveSelectedSet.has(layout.node.id) && effectiveSelectedSet.size > 1
            ? Array.from(effectiveSelectedSet)
            : [layout.node.id];
        const canDragMainRoot = Boolean(
          onMoveMainTree &&
            layout.depth === 0 &&
            !layout.isFloatingRoot &&
            !layout.isSummaryTopic
        );

        return (
          <NodeCardItem
            key={layout.node.id}
            layout={layout}
            globalFontFamily={globalFontFamily}
            cjkFontFamily={cjkFontFamily}
            docBranchColor={branchColor}
            themeProfile={themeProfile}
            surfaceCutoutColor={
              canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode]
            }
            autoColorFloating={autoColorFloating}
            floatingIndex={layout.floatingId ? floatingIndexMap.get(layout.floatingId) : undefined}
            rainbowPaletteId={rainbowPaletteId}
            isSelected={
              effectiveSelectedSet.has(layout.node.id) ||
              marqueePreviewSet.has(layout.node.id) ||
              relDragPreview?.hoverTargetNodeId === layout.node.id
            }
            isEditing={editingId === layout.node.id}
            editingSeed={editingSeed?.nodeId === layout.node.id ? editingSeed : null}
            editSelectionMode={editSelectionMode}
            onLiveDraftChange={(draftText) =>
              setLiveEditDraft(draftText === null ? null : { nodeId: layout.node.id, text: draftText })
            }
            onCancelEdit={onCancelEdit}
            onCommitAndAddChild={
              onCommitAndAddChild ? () => onCommitAndAddChild(layout.node.id) : undefined
            }
            onCommitAndNavigate={
              onCommitAndNavigate
                ? (dir) => onCommitAndNavigate(layout.node.id, dir)
                : undefined
            }
            isSearchMatch={Boolean(searchMatchIds?.includes(layout.node.id))}
            isActiveSearch={activeSearchId === layout.node.id}
            numberingLabel={
              numberingEntryMap?.get(layout.node.id)?.label ?? numberingMap?.get(layout.node.id)
            }
            numberingGap={numberingEntryMap?.get(layout.node.id)?.gap}
            isSpotlightDimmed={
              spotlightActive && !spotlightVisiblePathIds?.has(layout.node.id)
            }
            isSpotlightMatched={
              spotlightActive && Boolean(spotlightMatchedIds?.has(layout.node.id))
            }
            showTopicCount={showTopicCount}
            expandAllNotes={expandAllNotes}
            dataMasking={dataMasking}
            onPreviewImage={
              onPreviewImage ? () => onPreviewImage(layout.node.id) : undefined
            }
            docBadge={nodeDocBadges?.get(layout.node.id)}
            onOpenDoc={
              onOpenNodeDoc ? () => onOpenNodeDoc(layout.node.id) : undefined
            }
            isLeftBranch={
              layout.side === 'left' ||
              (layout.depth > 0 &&
                !layout.isFloatingRoot &&
                layout.x + layout.width / 2 < rootCenterX)
            }
            isDragged={
              Boolean(dragVisual && !dragVisual.isFloatingDrag) &&
              (dragVisual?.draggedIds.includes(layout.node.id) ?? false)
            }
            canMoveWholeTree={canDragMainRoot || canDragFloatingRoot}
            dropZone={
              dragVisual?.targetId === layout.node.id ? dragVisual.zone : null
            }
            onStartNodeDrag={
              canDragMainRoot
                ? (clientX, clientY) => {
                    pendingCommitTransformRef.current = null;
                    nodeDragCandidateRef.current = {
                      nodeId: layout.node.id,
                      draggedIds: [layout.node.id],
                      title: layout.node.title,
                      startX: clientX,
                      startY: clientY,
                      active: false,
                      dragAnchor: null,
                      isMainRootDrag: true,
                      origRootOffset: {
                        x: rootOffsetRef.current?.x ?? 0,
                        y: rootOffsetRef.current?.y ?? 0,
                      },
                    };
                  }
                : canDragFloatingRoot && ftWrap
                ? (clientX, clientY) => {
                    pendingCommitTransformRef.current = null;
                    nodeDragCandidateRef.current = {
                      nodeId: layout.node.id,
                      draggedIds: [layout.node.id],
                      title: layout.node.title,
                      startX: clientX,
                      startY: clientY,
                      active: false,
                      dragAnchor: null,
                      floatingId: ftWrap.id,
                      origFloatX: ftWrap.x,
                      origFloatY: ftWrap.y,
                      origFloatLayout: {
                        x: layout.x,
                        y: layout.y,
                        width: layout.width,
                        height: layout.height,
                      },
                    };
                  }
                : canDragTreeNode
                ? (clientX, clientY) => {
                    nodeDragCandidateRef.current = {
                      nodeId: layout.node.id,
                      draggedIds: batchDraggedIds,
                      title: layout.node.title,
                      startX: clientX,
                      startY: clientY,
                      active: false,
                      dragAnchor: null,
                      origNodeRect: {
                        x: layout.x,
                        y: layout.y,
                        width: layout.width,
                        height: layout.height,
                      },
                    };
                  }
                : undefined
            }
            onSelect={(shiftOrCtrl) => {
              if (didNodeDragRef.current) return;
              if (relationshipCreation && onCompleteRelationshipCreation) {
                onCompleteRelationshipCreation(layout.node.id, undefined, shiftOrCtrl);
                return;
              }
              if (shiftOrCtrl && onSelectNodes) {
                const next = new Set(effectiveSelectedSet);
                if (next.has(layout.node.id)) {
                  if (next.size > 1) next.delete(layout.node.id);
                } else {
                  next.add(layout.node.id);
                }
                onSelectNodes(Array.from(next), { toggle: true });
              } else {
                onSelectNode(layout.node.id);
              }
            }}
            onStartEdit={() => onStartEdit(layout.node.id)}
            onUpdateTitle={(val) => onUpdateTitle(layout.node.id, val)}
            onToggleCollapse={
              onToggleCollapse ? () => onToggleCollapse(layout.node.id) : undefined
            }
            onContextMenu={
              onNodeContextMenu
                ? (cx, cy, anchorRect) =>
                    onNodeContextMenu(layout.node.id, cx, cy, anchorRect)
                : undefined
            }
            onOpenLink={onOpenLink}
            onToggleTodo={onToggleTodo ? () => onToggleTodo(layout.node.id) : undefined}
            onOpenPopover={
              onOpenPopover ? (kind) => onOpenPopover(kind, layout.node.id) : undefined
            }
            onJumpTopicLink={onJumpTopicLink}
            onJumpCrossSheetLink={onJumpCrossSheetLink}
            onFilterLabel={onFilterLabel}
            onRemoveLabel={
              onUpdateLabels
                ? (lbl) =>
                    onUpdateLabels(
                      layout.node.id,
                      (layout.node.labels ?? []).filter((x) => x !== lbl)
                    )
                : undefined
            }
            onResizeImage={
              onUpdateImage && layout.node.image
                ? (w, h) =>
                    onUpdateImage(layout.node.id, {
                      ...layout.node.image!,
                      width: w,
                      height: h,
                    })
                : undefined
            }
          />
        );
      })}

      {/* 标注气泡图层 (Callouts - 支持自动编辑及拖拽围绕宿主节点自由摆位) */}
      {group.callouts.map((cal: CalloutLayout) => {
        const isCSel = selectedCalloutId === cal.id;
        const isCEdit = editingCalloutKey === cal.id;
        const calShape = cal.callout.shape ?? themeProfile.roles.callout.shape;
        const calIsVectorShell =
          calShape === 'cloud' || calShape === 'chamfer' || calShape === 'flag';
        const calShapeClass = calIsVectorShell
          ? 'rounded-none'
          : calShape === 'rect'
          ? 'rounded-sm'
          : calShape === 'rounded'
          ? 'rounded-lg'
          : 'rounded-full';
        const calRx = calShape === 'rect' ? 2 : calShape === 'rounded' ? 8 : cal.height / 2;
        const calBg = cal.callout.background || themeProfile.roles.callout.background;
        const calBorder = cal.callout.borderColor || themeProfile.roles.callout.borderColor;
        const calColor = cal.callout.color || themeProfile.roles.callout.color;
        const calLineStyle =
          cal.callout.lineStyle ??
          (cal.callout.dashed ? 'dashed' : themeProfile.roles.callout.lineStyle);
        const calLineWidth = cal.callout.lineWidth ?? themeProfile.roles.callout.lineWidth;
        const calNeedsSvgStroke =
          calIsVectorShell ||
          (calLineWidth > 0 &&
            (calLineStyle === 'dash-dot' ||
              calLineStyle === 'dash-dot-dot' ||
              calLineStyle === 'double'));
        const calDash = calNeedsSvgStroke
          ? resolveStrokeDashArray(calLineStyle, calLineWidth)
          : undefined;
        const calSurfaceCutout =
          canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
        const calVectorPath = calIsVectorShell
          ? buildCalloutOutlinePath(calShape, cal.width, cal.height)
          : '';
        const liveOff =
          calloutDragPreview?.calloutId === cal.id
            ? { dx: calloutDragPreview.dx, dy: calloutDragPreview.dy }
            : { dx: 0, dy: 0 };
        return (
          <div
            key={cal.id}
            data-callout-shape={calShape}
            style={{
              left: `${cal.x + liveOff.dx}px`,
              top: `${cal.y + liveOff.dy}px`,
              width: `${cal.width}px`,
              height: `${cal.height}px`,
              backgroundColor: calIsVectorShell ? 'transparent' : calBg,
              borderColor: calNeedsSvgStroke || calLineWidth <= 0 ? 'transparent' : calBorder,
              borderStyle: toCssBorderStyle(calLineStyle),
              borderWidth: calNeedsSvgStroke || calLineWidth <= 0 ? '0px' : `${calLineWidth}px`,
              color: calColor,
              fontSize: `${cal.callout.fontSize ?? 11}px`,
              fontWeight: cal.callout.bold ? 700 : 500,
            }}
            onMouseDown={(e) => {
              if (e.button !== 0 || isCEdit) return;
              e.stopPropagation();
              calloutDragRef.current = {
                hostNodeId: cal.hostNodeId,
                calloutId: cal.id,
                startClientX: e.clientX,
                startClientY: e.clientY,
                origOffX: cal.callout.offsetX ?? 0,
                origOffY: cal.callout.offsetY ?? 0,
                active: false,
                lastDx: 0,
                lastDy: 0,
              };
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (didCalloutDragRef.current) return;
              onSelectCallout?.(cal.hostNodeId, cal.id);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onSelectCallout?.(cal.hostNodeId, cal.id);
              setEditingCalloutKey(cal.id);
              setCalloutDraft(cal.callout.title);
            }}
            onContextMenu={(e) => {
              if (!onCalloutContextMenu) return;
              e.preventDefault();
              e.stopPropagation();
              onSelectCallout?.(cal.hostNodeId, cal.id);
              onCalloutContextMenu(
                cal.hostNodeId,
                cal.id,
                e.clientX,
                e.clientY,
                toAnchorRect(e.currentTarget)
              );
            }}
            className={`mindmap-interactive pointer-events-auto absolute ${calShapeClass} px-2 flex items-center justify-center cursor-move ${
              calIsVectorShell ? '' : 'shadow-md'
            } ${isCSel ? `ring-2 ring-sky-400/80 ring-offset-2 ${ringOffsetCls}` : ''}`}
          >
            {calNeedsSvgStroke && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                viewBox={`0 0 ${cal.width} ${cal.height}`}
              >
                {calIsVectorShell ? (
                  <>
                    <path
                      d={calVectorPath}
                      fill={calBg === 'transparent' ? 'none' : calBg}
                      stroke={calLineWidth <= 0 ? 'none' : calBorder}
                      strokeWidth={
                        calLineStyle === 'double' && calLineWidth > 0
                          ? Math.max(3, calLineWidth + 1.5)
                          : Math.max(0, calLineWidth)
                      }
                      strokeDasharray={calDash}
                      strokeLinejoin="round"
                    />
                    {calLineStyle === 'double' && calLineWidth > 0 && (
                      <path
                        d={calVectorPath}
                        fill="none"
                        stroke={calSurfaceCutout}
                        strokeWidth={Math.max(1, calLineWidth * 0.45)}
                        strokeLinejoin="round"
                      />
                    )}
                  </>
                ) : (
                  <>
                    <rect
                      x={0}
                      y={0}
                      width={cal.width}
                      height={cal.height}
                      rx={calRx}
                      fill="none"
                      stroke={calBorder}
                      strokeWidth={
                        calLineStyle === 'double'
                          ? Math.max(3, calLineWidth + 1.5)
                          : calLineWidth
                      }
                      strokeDasharray={calDash}
                    />
                    {calLineStyle === 'double' && (
                      <rect
                        x={0}
                        y={0}
                        width={cal.width}
                        height={cal.height}
                        rx={calRx}
                        fill="none"
                        stroke={calSurfaceCutout}
                        strokeWidth={Math.max(1, calLineWidth * 0.45)}
                      />
                    )}
                  </>
                )}
              </svg>
            )}
            {isCEdit ? (
              <input
                autoFocus
                value={calloutDraft}
                onChange={(e) => setCalloutDraft(e.target.value)}
                onBlur={() => {
                  onUpdateCallout?.(cal.hostNodeId, cal.id, {
                    title: calloutDraft.trim() || cal.callout.title || '标注',
                  });
                  setEditingCalloutKey(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onUpdateCallout?.(cal.hostNodeId, cal.id, {
                      title: calloutDraft.trim() || cal.callout.title || '标注',
                    });
                    setEditingCalloutKey(null);
                  } else if (e.key === 'Escape') {
                    setEditingCalloutKey(null);
                  }
                }}
                placeholder="输入标注"
                className="relative z-10 vk-inline-editor w-full text-center text-[11px] text-inherit select-text cursor-text"
              />
            ) : (
              <span className="relative z-10 truncate">{cal.callout.title}</span>
            )}
          </div>
        );
      })}
    </div>
  );

  const effectiveCanvasBgColor =
    canvasBgColor || (isLightSurface ? SURFACE_DEFAULT_CANVAS_BG.light : undefined);

  const resolveRelStrokeColor = (r: MindMapRelationship): string => {
    if (r.color) return r.color;
    if (autoColorRelationships) {
      const autoCol =
        incomingConnColorMap.get(r.sourceId) ||
        layoutById.get(r.sourceId)?.node.style?.branchColor ||
        layoutById.get(r.sourceId)?.node.style?.borderColor;
      if (autoCol) return autoCol;
    }
    return themeProfile.roles.relationship.color;
  };

  return (
    <div
      ref={containerRef}
      data-hand-mode={isHandMode ? 'true' : undefined}
      data-surface-mode={themeProfile.surfaceMode}
      data-theme-id={themeProfile.themeId}
      data-skeleton-id={themeProfile.skeletonId}
      onMouseDownCapture={handleMouseDownCapture}
      onClickCapture={(e) => {
        if (!isHandMode || isMapShotMode) return;
        if ((e.target as HTMLElement).closest('input, textarea')) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onDoubleClickCapture={(e) => {
        if (!isHandMode || isMapShotMode) return;
        if ((e.target as HTMLElement).closest('input, textarea')) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={handleMouseDownOnCanvas}
      onDoubleClick={(e) => {
        if (isHandMode) return;
        if ((e.target as HTMLElement).closest('.mindmap-node-card, .mindmap-interactive')) return;
        if (!onDoubleClickCanvas) return;
        const pt = toCanvasCoords(e.clientX, e.clientY);
        onDoubleClickCanvas(Math.round(pt.x), Math.round(pt.y));
      }}
      onContextMenuCapture={(e) => {
        if (didRightPanRef.current) {
          e.preventDefault();
          e.stopPropagation();
          didRightPanRef.current = false;
        }
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('.mindmap-node-card, .mindmap-interactive')) return;
        if (!onCanvasContextMenu) return;
        e.preventDefault();
        const pt = toCanvasCoords(e.clientX, e.clientY);
        onCanvasContextMenu(e.clientX, e.clientY, Math.round(pt.x), Math.round(pt.y));
      }}
      style={effectiveCanvasBgColor ? { backgroundColor: effectiveCanvasBgColor } : undefined}
      className={`relative flex-1 w-full h-full overflow-hidden select-none ${
        effectiveCanvasBgColor ? '' : 'bg-canvas-default/20'
      } ${
        relationshipCreation
          ? 'cursor-crosshair'
          : isPanning
          ? 'cursor-grabbing'
          : isHandMode
          ? 'cursor-grab [&_*]:!cursor-grab'
          : 'cursor-default'
      }`}
    >
      {/* 温和画布环境光晕（不遮挡自定义背景色） */}
      {!canvasBgColor && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: isLightSurface
              ? 'radial-gradient(ellipse 68% 62% at 50% 48%, rgba(255,255,255,0.48) 0%, rgba(226,232,240,0.22) 100%)'
              : 'radial-gradient(ellipse 68% 62% at 50% 48%, rgba(56,189,248,0.055) 0%, rgba(2,6,23,0.34) 100%)',
          }}
        />
      )}

      {/* 坐标纹理背景 */}
      {canvasBg !== 'plain' && (
        <div
          ref={bgTextureRef}
          data-canvas-texture={canvasBg}
          className="absolute inset-0 pointer-events-none opacity-30"
          style={bgStyle}
        />
      )}

      {/* 视口变换主容器 */}
      <div
        ref={viewportTransformRef}
        data-testid="mindmap-viewport-transform"
        style={{
          transform: formatCrispViewportTransform(pan, zoom, DEFAULT_MINDMAP_TRANSFORM_POLICY),
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* 1. 分区框图层 (Zones - 按 zIndex 排序、支持折叠整区与 8 向缩放) */}
        {[...(zones ?? [])]
          .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
          .map((z) => {
          const isZSel = selectedZoneId === z.id;
          const baseColor = z.color || '#38BDF8';
          const box =
            zoneDragPreview?.zoneId === z.id
              ? zoneDragPreview
              : { x: z.x, y: z.y, width: z.width, height: z.folded ? 32 : z.height };

          const startZoneDrag = (mode: ZoneResizeDir) => (e: React.MouseEvent) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('input, button')) return;
            e.stopPropagation();
            onSelectZone?.(z.id);
            zoneDragRef.current = {
              zoneId: z.id,
              mode,
              startClientX: e.clientX,
              startClientY: e.clientY,
              origX: box.x,
              origY: box.y,
              origW: box.width,
              origH: box.height,
              lastBox: null,
              lastDx: 0,
              lastDy: 0,
            };
          };

          const handleZoneCtx = (e: React.MouseEvent) => {
            if (!onZoneContextMenu) return;
            e.preventDefault();
            e.stopPropagation();
            onSelectZone?.(z.id);
            onZoneContextMenu(z.id, e.clientX, e.clientY, toAnchorRect(e.currentTarget));
          };

          const resizeHandles: Array<{
            dir: Exclude<ZoneResizeDir, 'move'>;
            posClass: string;
          }> = [
            { dir: 'nw', posClass: '-top-1.5 -left-1.5 cursor-nwse-resize' },
            { dir: 'n', posClass: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
            { dir: 'ne', posClass: '-top-1.5 -right-1.5 cursor-nesw-resize' },
            { dir: 'e', posClass: 'top-1/2 -translate-y-1/2 -right-1.5 cursor-ew-resize' },
            { dir: 'se', posClass: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
            { dir: 's', posClass: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
            { dir: 'sw', posClass: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
            { dir: 'w', posClass: 'top-1/2 -translate-y-1/2 -left-1.5 cursor-ew-resize' },
          ];

          const zoneAlphaHex =
            z.fillOpacity !== undefined
              ? Math.round(Math.max(0, Math.min(1, z.fillOpacity)) * 255)
                  .toString(16)
                  .padStart(2, '0')
              : '14';
          const zoneLineStyle: MindMapNodeLineStyle =
            z.lineStyle ?? (z.dashed ? 'dashed' : 'solid');
          const zoneLineWidth = z.lineWidth ?? 2;
          const zoneIsDouble = zoneLineStyle === 'double' && zoneLineWidth > 0;
          const zoneNeedsSvgBorder =
            zoneLineWidth > 0 &&
            (zoneLineStyle === 'dash-dot' ||
              zoneLineStyle === 'dash-dot-dot' ||
              zoneLineStyle === 'double');
          const zoneDash = zoneNeedsSvgBorder
            ? resolveStrokeDashArray(zoneLineStyle, zoneLineWidth)
            : undefined;
          const zoneSurfaceCutout =
            effectiveCanvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
          return (
            <div
              key={z.id}
              data-zone-id={z.id}
              data-zone-folded={z.folded ? 'true' : undefined}
              style={{
                left: `${box.x}px`,
                top: `${box.y}px`,
                width: `${box.width}px`,
                height: `${box.height}px`,
                borderColor:
                  zoneNeedsSvgBorder || zoneLineWidth <= 0 ? 'transparent' : `${baseColor}99`,
                backgroundColor: `${baseColor}${zoneAlphaHex}`,
                borderStyle: toCssBorderStyle(zoneLineStyle),
                borderWidth:
                  zoneNeedsSvgBorder || zoneLineWidth <= 0 ? '0px' : `${zoneLineWidth}px`,
              }}
              className={`pointer-events-none absolute rounded-xl transition-colors ${
                isZSel ? `ring-2 ring-sky-400/75 ring-offset-2 ${ringOffsetCls}` : ''
              }`}
            >
              {zoneNeedsSvgBorder && (
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                  viewBox={`0 0 ${box.width} ${box.height}`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={box.width}
                    height={box.height}
                    rx={12}
                    fill="none"
                    stroke={`${baseColor}99`}
                    strokeWidth={zoneIsDouble ? Math.max(3.2, zoneLineWidth + 1.8) : zoneLineWidth}
                    strokeDasharray={zoneDash}
                  />
                  {zoneIsDouble && (
                    <rect
                      x={0}
                      y={0}
                      width={box.width}
                      height={box.height}
                      rx={12}
                      fill="none"
                      stroke={zoneSurfaceCutout}
                      strokeWidth={Math.max(1.1, zoneLineWidth * 0.45)}
                    />
                  )}
                </svg>
              )}
              {/* 四周 12px 易命中边框移动区 */}
              <div
                onMouseDown={startZoneDrag('move')}
                onContextMenu={handleZoneCtx}
                className="mindmap-interactive pointer-events-auto absolute -top-1.5 inset-x-2 h-3 cursor-move"
              />
              <div
                onMouseDown={startZoneDrag('move')}
                onContextMenu={handleZoneCtx}
                className="mindmap-interactive pointer-events-auto absolute -bottom-1.5 inset-x-2 h-3 cursor-move"
              />
              <div
                onMouseDown={startZoneDrag('move')}
                onContextMenu={handleZoneCtx}
                className="mindmap-interactive pointer-events-auto absolute inset-y-2 -left-1.5 w-3 cursor-move"
              />
              <div
                onMouseDown={startZoneDrag('move')}
                onContextMenu={handleZoneCtx}
                className="mindmap-interactive pointer-events-auto absolute inset-y-2 -right-1.5 w-3 cursor-move"
              />

              {/* 顶部显式标题抓手栏 */}
              <div
                onMouseDown={startZoneDrag('move')}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectZone?.(z.id);
                  setEditingZoneId(z.id);
                  setZoneDraft(z.title || '分区');
                }}
                onContextMenu={handleZoneCtx}
                style={{ borderColor: `${baseColor}88` }}
                className="mindmap-interactive pointer-events-auto absolute -top-6 left-2 h-6 px-2 rounded-t-lg bg-slate-900/90 border border-b-0 flex items-center gap-1.5 text-[11px] font-medium text-slate-200 cursor-move shadow-sm"
              >
                <GripHorizontal className="w-3 h-3 opacity-60 shrink-0" />
                <button
                  type="button"
                  data-zone-fold-toggle={z.id}
                  title={z.folded ? '展开分区' : '折叠分区'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateZone?.(z.id, { folded: !z.folded });
                  }}
                  className="p-0.5 rounded text-slate-300 hover:bg-white/10 shrink-0"
                >
                  {z.folded ? (
                    <ChevronRight className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
                {editingZoneId === z.id ? (
                  <input
                    autoFocus
                    value={zoneDraft}
                    onChange={(e) => setZoneDraft(e.target.value)}
                    onBlur={() => {
                      onUpdateZone?.(z.id, { title: zoneDraft.trim() || '分区' });
                      setEditingZoneId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        onUpdateZone?.(z.id, { title: zoneDraft.trim() || '分区' });
                        setEditingZoneId(null);
                      } else if (e.key === 'Escape') {
                        setEditingZoneId(null);
                      }
                    }}
                    className="vk-inline-editor w-24 text-[11px] text-slate-100 select-text cursor-text"
                  />
                ) : (
                  <span className="truncate max-w-[140px]">{z.title || '分区'}</span>
                )}
                {isZSel && onDeleteZone && editingZoneId !== z.id && (
                  <button
                    type="button"
                    title="删除分区框"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteZone(z.id);
                    }}
                    className="ml-0.5 p-0.5 rounded text-slate-400 hover:text-rose-300 hover:bg-white/10"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>

              {/* 8 向全向缩放方形控制柄 */}
              {isZSel && !z.folded &&
                resizeHandles.map(({ dir, posClass }) => (
                  <div
                    key={dir}
                    onMouseDown={startZoneDrag(dir)}
                    className={`mindmap-interactive pointer-events-auto absolute w-2.5 h-2.5 rounded-[2px] bg-white border-2 border-sky-500 shadow ${posClass}`}
                  />
                ))}
            </div>
          );
        })}

        {/* 2. 主树刚体分组层（边界/连线/概要/卡片/标注随容器整块 GPU 平移） */}
        {renderRigidTreeGroup('main-tree-rigid', mainDragDelta, groupedTreeLayers.main, (el) => {
          mainRigidGroupRef.current = el;
        })}

        {/* 3. 各自由主题子树刚体分组层 */}
        {Array.from(groupedTreeLayers.floating.entries()).map(([fid, group]) =>
          renderRigidTreeGroup(
            `float-tree-rigid-${fid}`,
            floatingDragDelta?.floatingId === fid
              ? { dx: floatingDragDelta.dx, dy: floatingDragDelta.dy }
              : null,
            group,
            (el) => {
              if (el) floatingRigidGroupRefs.current.set(fid, el);
              else floatingRigidGroupRefs.current.delete(fid);
            }
          )
        )}

        {/* 4. 跨树关联线 & 交互橡皮筋预览图层 */}
        <svg
          className="absolute inset-0 overflow-visible pointer-events-none"
          style={{ width: '100%', height: '100%' }}
        >
          <defs>
            <marker
              id="mindmap-rel-arrow-end"
              markerWidth="8"
              markerHeight="8"
              refX="6.5"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#F59E0B" />
            </marker>
            <marker
              id="mindmap-rel-arrow-end-selected"
              markerWidth="8"
              markerHeight="8"
              refX="6.5"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#38BDF8" />
            </marker>
            <marker
              id="mindmap-rel-arrow-start"
              markerWidth="8"
              markerHeight="8"
              refX="1"
              refY="4"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#F59E0B" />
            </marker>
            <marker
              id="mindmap-rel-arrow-start-selected"
              markerWidth="8"
              markerHeight="8"
              refX="1"
              refY="4"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#38BDF8" />
            </marker>
            {(relationships ?? []).map((r) => {
              const markerColor = resolveRelStrokeColor(r);
              const strokeW = r.lineWidth ?? themeProfile.roles.relationship.lineWidth;
              const endShape = r.arrowEnd ?? themeProfile.roles.relationship.arrowEnd;
              const startShape = r.arrowStart ?? themeProfile.roles.relationship.arrowStart;
              const surfaceFill =
                effectiveCanvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
              return (
                <React.Fragment key={`rel-markers-${r.id}`}>
                  {renderSvgArrowMarker(
                    `mm-rel-end-${r.id}`,
                    endShape,
                    markerColor,
                    strokeW,
                    false,
                    surfaceFill
                  )}
                  {renderSvgArrowMarker(
                    `mm-rel-start-${r.id}`,
                    startShape,
                    markerColor,
                    strokeW,
                    true,
                    surfaceFill
                  )}
                </React.Fragment>
              );
            })}
          </defs>

          {/* 关联线 Relationships（L2 障碍物感知外绕路由 + Xmind 双三次贝塞尔控制柄 + 折线/直线 + 端点重连） */}
          {(relationships ?? []).map((rawRel) => {
            const entry = routedRelationshipsById.get(rawRel.id);
            if (!entry) return null;
            const { rel, routed } = entry;
            const relStyle = rel.style ?? themeProfile.roles.relationship.style;
            const isStraight = relStyle === 'straight';
            const isAngled = relStyle === 'angled';
            const {
              sx,
              sy,
              tx,
              ty,
              c1x,
              c1y,
              c2x,
              c2y,
              anchor1X,
              anchor1Y,
              anchor2X,
              anchor2Y,
              pathD,
              labelX,
              labelY,
            } = routed;
            const midX = (sx + tx) / 2;
            const midY = (sy + ty) / 2;

              const isRSel = selectedRelationshipId === rawRel.id;
              const strokeCol = resolveRelStrokeColor(rel);
              const relLineStyle =
                rel.lineStyle ??
                (rel.dashed === false
                  ? 'solid'
                  : rel.dashed === true
                  ? 'dashed'
                  : themeProfile.roles.relationship.lineStyle);
              const relStrokeW = rel.lineWidth ?? themeProfile.roles.relationship.lineWidth;
              const relDash = resolveStrokeDashArray(relLineStyle, relStrokeW);
              const arrowEndShape = rel.arrowEnd ?? themeProfile.roles.relationship.arrowEnd;
              const arrowStartShape = rel.arrowStart ?? themeProfile.roles.relationship.arrowStart;
              const useEndArrow = arrowEndShape !== 'none';
              const useStartArrow = arrowStartShape !== 'none';

              return (
                <g key={rawRel.id} className="mindmap-interactive pointer-events-auto">
                  <path
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectRelationship?.(rawRel.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onSelectRelationship?.(rawRel.id);
                      setEditingRelId(rawRel.id);
                      setRelLabelDraft(rel.label ?? '');
                    }}
                    onContextMenu={(e) => {
                      if (!onRelationshipContextMenu) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onSelectRelationship?.(rawRel.id);
                      onRelationshipContextMenu(rawRel.id, e.clientX, e.clientY);
                    }}
                  />
                  {isRSel && (
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#38BDF8"
                      strokeOpacity={0.28}
                      strokeWidth={relStrokeW + 5}
                      className="pointer-events-none"
                    />
                  )}
                  <path
                    data-relationship-id={rawRel.id}
                    data-rel-style={relStyle}
                    data-rel-line-style={relLineStyle}
                    data-rel-arrow-start={arrowStartShape}
                    data-rel-arrow-end={arrowEndShape}
                    data-rel-collisions={routed.collisionCount}
                    data-rel-label-collisions={routed.labelCollisionCount}
                    data-rel-auto-bypass={routed.usedAutoBypass ? 'true' : 'false'}
                    d={pathD}
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth={
                      relLineStyle === 'double' ? Math.max(3.2, relStrokeW + 2) : relStrokeW
                    }
                    strokeDasharray={relDash}
                    strokeLinecap={relLineStyle === 'dotted' ? 'round' : 'butt'}
                    strokeLinejoin={isAngled ? 'round' : undefined}
                    markerEnd={useEndArrow ? `url(#mm-rel-end-${rawRel.id})` : undefined}
                    markerStart={useStartArrow ? `url(#mm-rel-start-${rawRel.id})` : undefined}
                    className="pointer-events-none"
                  />
                {relLineStyle === 'double' && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={
                      effectiveCanvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode]
                    }
                    strokeWidth={Math.max(1.1, relStrokeW * 0.45)}
                    className="pointer-events-none"
                  />
                )}

                {/* 选中态：切线引导虚线 + 双控制柄 C1/C2 + 可重连端点手柄 */}
                {isRSel && (
                  <>
                    {!isStraight && !isAngled ? (
                      <>
                        <line
                          x1={sx}
                          y1={sy}
                          x2={c1x}
                          y2={c1y}
                          stroke="rgba(56,189,248,0.45)"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                          className="pointer-events-none"
                        />
                        <line
                          x1={tx}
                          y1={ty}
                          x2={c2x}
                          y2={c2y}
                          stroke="rgba(56,189,248,0.45)"
                          strokeWidth={1}
                          strokeDasharray="3 3"
                          className="pointer-events-none"
                        />
                        {/* C1 控制柄 */}
                        <g className="cursor-move">
                          <circle
                            cx={c1x}
                            cy={c1y}
                            r={11}
                            fill="transparent"
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              const needsAnchorFreeze =
                                !rel.controlOffset && !rel.control2Offset;
                              relDragRef.current = {
                                relId: rawRel.id,
                                mode: 'c1',
                                anchorX: anchor1X,
                                anchorY: anchor1Y,
                                otherNodeId: rel.targetId,
                                currentNodeId: rel.sourceId,
                                basePatch: needsAnchorFreeze
                                  ? {
                                      sourceAnchor: routed.resolvedSourceAnchor,
                                      targetAnchor: routed.resolvedTargetAnchor,
                                      control2Offset: {
                                        dx: Math.round(c2x - anchor2X),
                                        dy: Math.round(c2y - anchor2Y),
                                      },
                                    }
                                  : undefined,
                                lastPatch: null,
                              };
                            }}
                          />
                          <circle
                            cx={c1x}
                            cy={c1y}
                            r={5}
                            fill="#FBBF24"
                            stroke="#0F172A"
                            strokeWidth={1.5}
                            className="pointer-events-none"
                          />
                        </g>
                        {/* C2 控制柄 */}
                        <g className="cursor-move">
                          <circle
                            cx={c2x}
                            cy={c2y}
                            r={11}
                            fill="transparent"
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              const needsAnchorFreeze =
                                !rel.controlOffset && !rel.control2Offset;
                              relDragRef.current = {
                                relId: rawRel.id,
                                mode: 'c2',
                                anchorX: anchor2X,
                                anchorY: anchor2Y,
                                otherNodeId: rel.sourceId,
                                currentNodeId: rel.targetId,
                                basePatch: needsAnchorFreeze
                                  ? {
                                      sourceAnchor: routed.resolvedSourceAnchor,
                                      targetAnchor: routed.resolvedTargetAnchor,
                                      controlOffset: {
                                        dx: Math.round(c1x - anchor1X),
                                        dy: Math.round(c1y - anchor1Y),
                                      },
                                    }
                                  : undefined,
                                lastPatch: null,
                              };
                            }}
                          />
                          <circle
                            cx={c2x}
                            cy={c2y}
                            r={5}
                            fill="#FBBF24"
                            stroke="#0F172A"
                            strokeWidth={1.5}
                            className="pointer-events-none"
                          />
                        </g>
                      </>
                    ) : (
                      /* 直线模式也提供中点拉弯手柄：一拖即转为可调曲线 */
                      <g className="cursor-move">
                        <circle
                          cx={midX}
                          cy={midY}
                          r={11}
                          fill="transparent"
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            relDragRef.current = {
                              relId: rawRel.id,
                              mode: 'c1',
                              anchorX: anchor1X,
                              anchorY: anchor1Y,
                              otherNodeId: rel.targetId,
                              currentNodeId: rel.sourceId,
                              basePatch: {
                                sourceAnchor: routed.resolvedSourceAnchor,
                                targetAnchor: routed.resolvedTargetAnchor,
                              },
                              lastPatch: null,
                            };
                          }}
                        />
                        <circle
                          cx={midX}
                          cy={midY}
                          r={4.5}
                          fill="#38BDF8"
                          stroke="#0F172A"
                          strokeWidth={1.5}
                          className="pointer-events-none"
                        />
                      </g>
                    )}

                    {/* 起点改连/换边手柄 */}
                    <g className="cursor-grab">
                      <circle
                        cx={sx}
                        cy={sy}
                        r={10}
                        fill="transparent"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          relDragRef.current = {
                            relId: rawRel.id,
                            mode: 'sourceEnd',
                            anchorX: sx,
                            anchorY: sy,
                            otherNodeId: rel.targetId,
                            currentNodeId: rel.sourceId,
                            lastPatch: null,
                          };
                        }}
                      />
                      <circle
                        cx={sx}
                        cy={sy}
                        r={4.5}
                        fill="#FFFFFF"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        className="pointer-events-none"
                      />
                    </g>

                    {/* 终点改连/换边手柄 */}
                    <g className="cursor-grab">
                      <circle
                        cx={tx}
                        cy={ty}
                        r={10}
                        fill="transparent"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          relDragRef.current = {
                            relId: rawRel.id,
                            mode: 'targetEnd',
                            anchorX: tx,
                            anchorY: ty,
                            otherNodeId: rel.sourceId,
                            currentNodeId: rel.targetId,
                            lastPatch: null,
                          };
                        }}
                      />
                      <circle
                        cx={tx}
                        cy={ty}
                        r={4.5}
                        fill="#FFFFFF"
                        stroke="#38BDF8"
                        strokeWidth={2}
                        className="pointer-events-none"
                      />
                    </g>
                  </>
                )}

                {(rel.label || editingRelId === rawRel.id) && (
                  <foreignObject
                    x={labelX - 60}
                    y={labelY - 12}
                    width={120}
                    height={24}
                    className="overflow-visible"
                  >
                    <div className="h-full flex items-center justify-center">
                      {editingRelId === rawRel.id ? (
                        <div
                          className="px-1.5 py-0.5 rounded bg-slate-900/95 border flex items-center justify-center"
                          style={{ borderColor: rel.color || '#38BDF8' }}
                        >
                          <input
                            autoFocus
                            value={relLabelDraft}
                            onChange={(e) => setRelLabelDraft(e.target.value)}
                            onBlur={() => {
                              onUpdateRelationship?.(rawRel.id, {
                                label: relLabelDraft.trim() || undefined,
                              });
                              setEditingRelId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                onUpdateRelationship?.(rawRel.id, {
                                  label: relLabelDraft.trim() || undefined,
                                });
                                setEditingRelId(null);
                              } else if (e.key === 'Escape') {
                                setEditingRelId(null);
                              }
                            }}
                            placeholder="说明文字"
                            style={{
                              fontSize: `${rel.fontSize ?? 10}px`,
                              color: strokeCol,
                            }}
                            className="vk-inline-editor w-24 text-center select-text cursor-text"
                          />
                        </div>
                      ) : (
                        <span
                          data-rel-label-for={rawRel.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRelationship?.(rawRel.id);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingRelId(rawRel.id);
                            setRelLabelDraft(rel.label ?? '');
                          }}
                          style={{
                            fontSize: `${rel.fontSize ?? 10}px`,
                            color: strokeCol,
                            borderColor: `${strokeCol}80`,
                          }}
                          className={`px-1.5 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                            isLightSurface ? 'bg-white/95' : 'bg-slate-900/90'
                          }`}
                        >
                          {rel.label}
                        </span>
                      )}
                    </div>
                  </foreignObject>
                )}
              </g>
            );
          })}

          {/* 关联线交互橡皮筋预览 */}
          {relationshipCreation?.sourceId && relPreviewCursor && (() => {
            const rawSrc = layoutById.get(relationshipCreation.sourceId);
            if (!rawSrc) return null;
            const srcLayout = getEffectiveNodeRect(rawSrc);
            const sx = srcLayout.x + srcLayout.width / 2;
            const sy = srcLayout.y + srcLayout.height / 2;
            const tx = relPreviewCursor.x;
            const ty = relPreviewCursor.y;
            const d = relPreviewCursor.shift
              ? `M ${sx} ${sy} L ${tx} ${ty}`
              : `M ${sx} ${sy} Q ${(sx + tx) / 2} ${(sy + ty) / 2 - 30} ${tx} ${ty}`;
            return (
              <path
                d={d}
                fill="none"
                stroke="#38BDF8"
                strokeWidth={2}
                strokeDasharray="5 4"
                markerEnd="url(#mindmap-rel-arrow-selected)"
              />
            );
          })()}
          {/* 自由主题拖拽磁吸对齐参考线 */}
          {snapGuides.map((g, idx) =>
            g.axis === 'x' ? (
              <line
                key={`snap-x-${idx}`}
                data-snap-guide-axis="x"
                x1={g.pos}
                y1={g.from}
                x2={g.pos}
                y2={g.to}
                stroke="#38BDF8"
                strokeWidth={1.25}
                strokeDasharray="4 3"
                strokeOpacity={0.85}
              />
            ) : (
              <line
                key={`snap-y-${idx}`}
                data-snap-guide-axis="y"
                x1={g.from}
                y1={g.pos}
                x2={g.to}
                y2={g.pos}
                stroke="#38BDF8"
                strokeWidth={1.25}
                strokeDasharray="4 3"
                strokeOpacity={0.85}
              />
            )
          )}
        </svg>

        {/* 6. Shift 框选矩形 */}
        {marqueeBox && (
          <div
            style={{
              left: `${marqueeBox.x}px`,
              top: `${marqueeBox.y}px`,
              width: `${marqueeBox.width}px`,
              height: `${marqueeBox.height}px`,
            }}
            className="absolute border border-sky-400 bg-sky-400/15 rounded-sm pointer-events-none z-40"
          />
        )}
      </div>

      {/* 区域截图框选遮罩层 (Map Shot) */}
      {isMapShotMode && (
        <div
          data-testid="mapshot-overlay"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const rect = containerRef.current?.getBoundingClientRect();
            if (!rect) return;
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            setMapShotDraft({ startX: x, startY: y, curX: x, curY: y });
          }}
          onMouseMove={(e) => {
            if (!mapShotDraft) return;
            const rect = containerRef.current?.getBoundingClientRect();
            if (!rect) return;
            setMapShotDraft((prev) =>
              prev
                ? { ...prev, curX: e.clientX - rect.left, curY: e.clientY - rect.top }
                : null
            );
          }}
          onMouseUp={() => {
            if (!mapShotDraft) return;
            const x1 = Math.min(mapShotDraft.startX, mapShotDraft.curX);
            const y1 = Math.min(mapShotDraft.startY, mapShotDraft.curY);
            const w = Math.abs(mapShotDraft.curX - mapShotDraft.startX);
            const h = Math.abs(mapShotDraft.curY - mapShotDraft.startY);
            setMapShotDraft(null);
            if (w >= 24 && h >= 24 && onCompleteMapShot) {
              onCompleteMapShot({
                x: (x1 - pan.x) / zoom,
                y: (y1 - pan.y) / zoom,
                width: w / zoom,
                height: h / zoom,
              });
            }
          }}
          className="absolute inset-0 z-40 cursor-crosshair bg-black/30"
        >
          <div className="absolute top-14 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full vk-surface-popover border-brand-border text-xs text-[#99c7f2] flex items-center gap-2 pointer-events-auto">
            <span>框选画布区域导出高清 PNG</span>
            <button
              type="button"
              data-testid="mapshot-cancel-btn"
              onClick={(e) => {
                e.stopPropagation();
                setMapShotDraft(null);
                onCancelMapShot?.();
              }}
              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-fg-primary text-[11px]"
            >
              取消
            </button>
          </div>
          {mapShotDraft && (
            <div
              style={{
                left: Math.min(mapShotDraft.startX, mapShotDraft.curX),
                top: Math.min(mapShotDraft.startY, mapShotDraft.curY),
                width: Math.abs(mapShotDraft.curX - mapShotDraft.startX),
                height: Math.abs(mapShotDraft.curY - mapShotDraft.startY),
              }}
              className="absolute border-2 border-sky-400 bg-sky-400/15 pointer-events-none"
            />
          )}
        </div>
      )}

      {/* 拖拽预览浮标（Portal 至 document.body 防止祖先 transform 偏移 fixed 原点） */}
      {dragVisual &&
        (!dragVisual.isFloatingDrag || Boolean(dragVisual.targetId)) &&
        (() => {
          const actionHint = dragVisual.targetId
            ? dragVisual.zone === 'inside'
              ? `↳ 挂入「${dragVisual.targetTitle || ''}」子主题`
              : dragVisual.zone === 'before'
              ? `↑ 移至「${dragVisual.targetTitle || ''}」上方`
              : `↓ 移至「${dragVisual.targetTitle || ''}」下方`
            : dragVisual.detachPos
            ? `✦ 松手脱离为自由主题 · ${dragVisual.title}`
            : dragVisual.draggedIds.length > 1
            ? `${dragVisual.title} 等 ${dragVisual.draggedIds.length} 项`
            : dragVisual.title;
          const badge = (
            <div
              data-testid="mindmap-drag-pill"
              style={{
                left: `${dragVisual.clientX + 12}px`,
                top: `${dragVisual.clientY + 12}px`,
              }}
              className={`fixed z-[120] pointer-events-none px-2.5 py-1 rounded-md text-xs backdrop-blur-md shadow-xl max-w-[260px] truncate border ${
                dragVisual.detachPos
                  ? 'bg-violet-500/30 border-violet-400/80 text-violet-100'
                  : dragVisual.targetId
                  ? 'bg-emerald-500/30 border-emerald-400/80 text-emerald-100'
                  : 'bg-sky-500/25 border-sky-400/70 text-sky-100'
              }`}
            >
              {actionHint}
            </div>
          );
          return typeof document !== 'undefined' ? createPortal(badge, document.body) : badge;
        })()}
    </div>
  );
};

interface NodeCardItemProps {
  layout: NodeLayout;
  globalFontFamily?: MindMapFontFamily;
  cjkFontFamily?: MindMapFontFamily;
  docBranchColor?: string;
  themeProfile: EffectiveThemeProfile;
  surfaceCutoutColor?: string;
  autoColorFloating?: boolean;
  floatingIndex?: number;
  rainbowPaletteId?: string;
  isSelected: boolean;
  isEditing: boolean;
  editingSeed?: { nodeId: string; text: string; seq: number } | null;
  editSelectionMode?: 'end' | 'select-all';
  onLiveDraftChange?: (text: string | null) => void;
  onCancelEdit?: () => void;
  onCommitAndAddChild?: () => void;
  onCommitAndNavigate?: (dir: 'up' | 'down' | 'left' | 'right') => void;
  isSearchMatch: boolean;
  isActiveSearch: boolean;
  isLeftBranch: boolean;
  isDragged: boolean;
  canMoveWholeTree?: boolean;
  dropZone: NodeDropPosition | null;
  onStartNodeDrag?: (clientX: number, clientY: number) => void;
  onSelect: (shiftOrCtrl: boolean) => void;
  onStartEdit: () => void;
  onUpdateTitle: (title: string) => void;
  onToggleCollapse?: () => void;
  onContextMenu?: (
    clientX: number,
    clientY: number,
    anchorRect?: PopoverAnchorRect
  ) => void;
  onOpenLink?: (link: string) => void;
  onToggleTodo?: () => void;
  onOpenPopover?: (
    kind: 'note' | 'label' | 'topicLink' | 'equation' | 'task' | 'attachment'
  ) => void;
  onJumpTopicLink?: (targetId: string) => void;
  onJumpCrossSheetLink?: (target: { docId?: string; sheetId: string; nodeId: string }) => void;
  onFilterLabel?: (label: string) => void;
  onRemoveLabel?: (label: string) => void;
  onResizeImage?: (width: number, height: number) => void;
  numberingLabel?: string;
  numberingGap?: number;
  isSpotlightDimmed?: boolean;
  isSpotlightMatched?: boolean;
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  dataMasking?: boolean;
  onPreviewImage?: () => void;
  docBadge?: { wordCount: number; preview: string };
  onOpenDoc?: () => void;
}

const PRIORITY_COLORS = [
  '#F43F5E',
  '#F97316',
  '#EAB308',
  '#10B981',
  '#38BDF8',
  '#8B5CF6',
  '#64748B',
];

function resolveTitleCaretOffsetAtPoint(
  cardEl: HTMLElement,
  clientX: number,
  clientY: number
): number | null {
  const titleEl = cardEl.querySelector<HTMLElement>('[data-node-title="true"]');
  if (!titleEl) return null;
  const text = titleEl.textContent ?? '';
  if (!text) return 0;

  type CaretPosDoc = Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number
    ) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const doc = document as CaretPosDoc;

  const mapNodeOffsetToTitleIndex = (targetNode: Node, rawOffset: number): number | null => {
    if (!titleEl.contains(targetNode)) return null;
    if (targetNode.nodeType === Node.TEXT_NODE) {
      let prefixLen = 0;
      const walker = document.createTreeWalker(titleEl, NodeFilter.SHOW_TEXT);
      let cur = walker.nextNode();
      while (cur) {
        if (cur === targetNode) {
          return Math.max(0, Math.min(text.length, prefixLen + rawOffset));
        }
        prefixLen += cur.textContent?.length ?? 0;
        cur = walker.nextNode();
      }
    }
    return null;
  };

  if (typeof doc.caretPositionFromPoint === 'function') {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (pos) {
      const idx = mapNodeOffsetToTitleIndex(pos.offsetNode, pos.offset);
      if (idx !== null) return idx;
    }
  }
  if (typeof doc.caretRangeFromPoint === 'function') {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    if (range) {
      const idx = mapNodeOffsetToTitleIndex(range.startContainer, range.startOffset);
      if (idx !== null) return idx;
    }
  }

  const rect = titleEl.getBoundingClientRect();
  if (clientX <= rect.left + 2) return 0;
  if (clientX >= rect.right - 2) return text.length;
  return null;
}

const NodeCardItem: React.FC<NodeCardItemProps> = ({
  layout,
  globalFontFamily = 'system',
  cjkFontFamily,
  docBranchColor,
  themeProfile,
  surfaceCutoutColor,
  autoColorFloating = false,
  floatingIndex,
  rainbowPaletteId,
  isSelected,
  isEditing,
  editingSeed,
  editSelectionMode = 'end',
  onLiveDraftChange,
  onCancelEdit,
  onCommitAndAddChild,
  onCommitAndNavigate,
  isSearchMatch,
  isActiveSearch,
  isLeftBranch,
  isDragged,
  canMoveWholeTree = false,
  dropZone,
  onStartNodeDrag,
  onSelect,
  onStartEdit,
  onUpdateTitle,
  onToggleCollapse,
  onContextMenu,
  onOpenLink,
  onToggleTodo,
  onOpenPopover,
  onJumpTopicLink,
  onJumpCrossSheetLink,
  onFilterLabel,
  onRemoveLabel,
  onResizeImage,
  numberingLabel,
  numberingGap = DEFAULT_NUMBERING_GAP,
  isSpotlightDimmed = false,
  isSpotlightMatched = false,
  showTopicCount = false,
  expandAllNotes = false,
  dataMasking = false,
  onPreviewImage,
  docBadge,
  onOpenDoc,
}) => {
  const { node, x, y, width, height, depth, isSummaryTopic, isFloatingRoot } = layout;
  const [editText, setEditText] = useState(node.title);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isComposingRef = useRef(false);
  const cancelledRef = useRef(false);
  const committedRef = useRef(false);
  const dblClickCaretOffsetRef = useRef<number | null>(null);
  const [imgSizePreview, setImgSizePreview] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setEditText(node.title);
    }
  }, [node.title, isEditing]);

  useEffect(() => {
    if (!isEditing) return;
    cancelledRef.current = false;
    committedRef.current = false;
    isComposingRef.current = false;

    const initialVal = editingSeed ? editingSeed.text : node.title;
    setEditText(initialVal);
    onLiveDraftChange?.(initialVal);

    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      if (editingSeed) {
        const len = initialVal.length;
        el.setSelectionRange(len, len);
      } else if (dblClickCaretOffsetRef.current !== null) {
        const pos = Math.max(0, Math.min(initialVal.length, dblClickCaretOffsetRef.current));
        dblClickCaretOffsetRef.current = null;
        el.setSelectionRange(pos, pos);
      } else if (editSelectionMode === 'select-all') {
        el.select();
      } else {
        const len = initialVal.length;
        el.setSelectionRange(len, len);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, editingSeed?.seq]);

  const handleCommitEdit = () => {
    if (cancelledRef.current || committedRef.current) return;
    committedRef.current = true;
    onLiveDraftChange?.(null);
    const trimmed = editText.trim();
    onUpdateTitle(trimmed || node.title);
  };

  const handleCancelEdit = () => {
    cancelledRef.current = true;
    onLiveDraftChange?.(null);
    setEditText(node.title);
    if (onCancelEdit) onCancelEdit();
    else onUpdateTitle(node.title);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      handleCommitEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      handleCancelEdit();
    } else if (e.key === 'Tab' && !e.shiftKey) {
      if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      handleCommitEdit();
      onCommitAndAddChild?.();
    } else if (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      !e.altKey &&
      (e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight')
    ) {
      if (isComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      handleCommitEdit();
      const dirMap = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      } as const;
      onCommitAndNavigate?.(dirMap[e.key]);
    }
  };

  const equationHtml = useMemo(() => {
    if (!node.equation?.trim()) return '';
    try {
      return katex.renderToString(node.equation, {
        throwOnError: false,
        displayMode: false,
      });
    } catch {
      return '';
    }
  }, [node.equation]);

  const todoRollup = useMemo(() => {
    if (!node.children || node.children.length === 0) return null;
    const counts = countDescendantTodos(node);
    return counts.total > 0 ? counts : null;
  }, [node]);

  const isRoot = depth === 0 && !isFloatingRoot;
  const resolved = resolveEffectiveNodeStyle(node, {
    depth,
    isRoot,
    isFloatingRoot,
    isSummaryTopic,
    globalFontFamily,
    cjkFontFamily,
    branchColor: docBranchColor,
    themeProfile,
  });

  const isSvgPolygonShape = usesSvgNodeShell(
    resolved.shape,
    resolved.handDrawn,
    resolved.fillPattern,
    resolved.lineStyle
  );
  const exactLineHeight = Math.max(14, Math.round((resolved.fontSize * 1.35) / 2) * 2);
  const isUnderlineShape =
    resolved.shape === 'underline' &&
    !resolved.handDrawn &&
    resolved.lineStyle !== 'dash-dot' &&
    resolved.lineStyle !== 'dash-dot-dot';
  const isNoBorderShape = resolved.shape === 'none';

  const shapeClass =
    resolved.shape === 'rect'
      ? 'rounded-none'
      : resolved.shape === 'pill'
      ? 'rounded-full'
      : isUnderlineShape || isNoBorderShape || isSvgPolygonShape
      ? 'rounded-none'
      : isRoot
      ? 'rounded-xl'
      : depth === 1
      ? 'rounded-lg'
      : 'rounded-md';

  const hasChildren = node.children && node.children.length > 0;
  const hiddenDescendantCount = hasChildren && node.collapsed
    ? (function countDesc(n: MindMapNode): number {
        let total = 0;
        for (const ch of n.children ?? []) {
          total += 1 + countDesc(ch);
        }
        return total;
      })(node)
    : 0;
  const totalDescendantCount = useMemo(
    () => (showTopicCount && hasChildren ? countTotalDescendants(node) : 0),
    [showTopicCount, hasChildren, node]
  );
  const markers = (node.markers ?? [])
    .map((id) => MARKER_BY_ID.get(id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  const cleanLink = node.link?.trim();
  const hasNote = Boolean(node.note && node.note.trim().length > 0);
  const hasTopicLink = Boolean(node.topicLinkId);
  const hasAttachments = Boolean(node.attachments && node.attachments.length > 0);
  const hasLabels = Boolean(node.labels && node.labels.length > 0);
  const priority = node.task?.priority;

  const isLightSurface = themeProfile.surfaceMode === 'light';
  const nodeRingOffset = isLightSurface ? 'ring-offset-[#f8f5ee]' : 'ring-offset-[#1c2127]';

  const highlightClass =
    dropZone === 'inside'
      ? `ring-2 ring-[#52aa6f] ring-offset-2 ${nodeRingOffset} bg-[#2f9952]/15 z-20`
      : isEditing
      ? `ring-2 ring-brand-primary ring-offset-2 ${nodeRingOffset} shadow-[0_0_0_3px_rgba(59,149,235,0.20)] z-30`
      : isSelected
      ? `ring-2 ring-brand-primary/80 ring-offset-2 ${nodeRingOffset} z-20`
      : isActiveSearch
      ? `ring-2 ring-[#f4913a] ring-offset-2 ${nodeRingOffset} z-20`
      : isSpotlightMatched
      ? `ring-2 ring-cyan-400 ring-offset-2 ${nodeRingOffset} z-20`
      : isSearchMatch
      ? 'ring-1 ring-[#f4913a]/65 z-10'
      : 'z-10';

  const autoFloatPalette =
    autoColorFloating && isFloatingRoot && !node.style?.borderColor && !node.style?.background
      ? resolveRainbowPalette(rainbowPaletteId)
      : null;
  const autoFloatAccent = autoFloatPalette
    ? autoFloatPalette[(floatingIndex ?? 0) % autoFloatPalette.length]
    : null;

  const effBg =
    resolved.background === 'transparent' || isNoBorderShape || isUnderlineShape
      ? node.style?.background && node.style.background !== 'transparent'
        ? node.style.background
        : 'transparent'
      : autoFloatAccent
      ? `${autoFloatAccent}${isLightSurface ? '18' : '24'}`
      : resolved.background;
  const effBorderColor = autoFloatAccent ?? resolved.borderColor;
  const polyDash = resolveStrokeDashArray(resolved.lineStyle, resolved.borderWidth);

  const alignItemsClass =
    resolved.textAlign === 'left'
      ? 'items-start'
      : resolved.textAlign === 'right'
      ? 'items-end'
      : 'items-center';
  const justifyContentClass =
    resolved.textAlign === 'left'
      ? 'justify-start'
      : resolved.textAlign === 'right'
      ? 'justify-end'
      : 'justify-center';

  const cssBorderStyle = toCssBorderStyle(resolved.lineStyle);

  const elevationTokens = NODE_ELEVATION_SHADOW_TOKENS[themeProfile.surfaceMode];
  const cardBackground =
    isSvgPolygonShape || effBg === 'transparent'
      ? isSvgPolygonShape
        ? 'transparent'
        : effBg
      : isRoot
      ? `linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0) 58%), ${effBg}`
      : effBg;
  const rolePaddingClass = isRoot
    ? 'px-4 py-2'
    : depth === 1
    ? 'px-3.5 py-1.5'
    : 'px-2.5 py-1';

  const cardStyle: React.CSSProperties = {
    left: `${x}px`,
    top: `${y}px`,
    width: `${width}px`,
    height: `${height}px`,
    color: resolved.color,
    fontFamily: composeFontStack(resolved.fontFamily, cjkFontFamily),
    fontSize: `${resolved.fontSize}px`,
    fontWeight: resolved.bold ? 700 : 400,
    fontStyle: resolved.italic ? 'italic' : 'normal',
    fontSynthesis: 'weight style',
    textAlign: resolved.textAlign,
    background: cardBackground,
    boxShadow:
      resolved.shadow && !isSvgPolygonShape
        ? isRoot
          ? elevationTokens.central
          : elevationTokens.elevated
        : undefined,
    ...(isSvgPolygonShape || isNoBorderShape || resolved.borderWidth <= 0
      ? { borderWidth: 0, borderColor: 'transparent' }
      : isUnderlineShape
      ? {
          borderTopWidth: 0,
          borderLeftWidth: 0,
          borderRightWidth: 0,
          borderBottomWidth: resolved.borderWidth,
          borderBottomStyle: cssBorderStyle,
          borderBottomColor: effBorderColor,
        }
      : {
          borderWidth: `${resolved.borderWidth}px`,
          borderStyle: cssBorderStyle,
          borderColor: resolved.borderColor === 'transparent' ? 'transparent' : effBorderColor,
        }),
  };

  return (
    <div
      data-node-id={node.id}
      data-selected={isSelected ? 'true' : undefined}
      data-border-width={resolved.borderWidth}
      data-line-style={resolved.lineStyle}
      data-text-transform={resolved.textTransform}
      data-fixed-width={resolved.fixedWidth ?? undefined}
      data-spotlight-dimmed={isSpotlightDimmed ? 'true' : undefined}
      style={cardStyle}
      onMouseDown={(e) => {
        if (e.button !== 0 || isEditing) return;
        if ((e.target as HTMLElement).closest('button, input, textarea')) return;
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && activeEl !== document.body) {
          activeEl.blur?.();
        }
        e.stopPropagation();
        onStartNodeDrag?.(e.clientX, e.clientY);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (
          isEditing ||
          (e.target as HTMLElement).closest('button, input, textarea, [data-node-inline-editor]')
        ) {
          return;
        }
        onSelect(e.shiftKey || e.ctrlKey || e.metaKey);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (isEditing) return;
        dblClickCaretOffsetRef.current = resolveTitleCaretOffsetAtPoint(
          e.currentTarget,
          e.clientX,
          e.clientY
        );
        onStartEdit();
      }}
      onContextMenu={(e) => {
        if (!onContextMenu) return;
        e.preventDefault();
        e.stopPropagation();
        onContextMenu(e.clientX, e.clientY, toAnchorRect(e.currentTarget));
      }}
      className={`mindmap-node-card pointer-events-auto absolute ${rolePaddingClass} flex flex-col ${alignItemsClass} justify-center gap-1 ${
        isEditing
          ? 'transition-none'
          : 'transition-[color,background-color,border-color,box-shadow,opacity] duration-150'
      } ${canMoveWholeTree ? 'cursor-grab' : 'cursor-pointer'} ${shapeClass} ${highlightClass} ${
        isDragged ? 'opacity-40' : isSpotlightDimmed ? 'opacity-20' : ''
      }`}
    >
      {isSvgPolygonShape && (
        <NodeShapeSvg
          nodeId={node.id}
          shape={resolved.shape}
          width={width}
          height={height}
          fill={effBg}
          stroke={effBorderColor}
          strokeWidth={resolved.borderWidth}
          lineStyle={resolved.lineStyle}
          dash={polyDash}
          handDrawn={resolved.handDrawn}
          fillPattern={resolved.fillPattern}
          shadow={resolved.shadow}
          surfaceCutoutColor={
            surfaceCutoutColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode]
          }
        />
      )}
      {dropZone === 'before' && (
        <div className="absolute -top-1.5 left-0 right-0 h-0.5 rounded-full bg-brand-primary pointer-events-none" />
      )}
      {dropZone === 'after' && (
        <div className="absolute -bottom-1.5 left-0 right-0 h-0.5 rounded-full bg-brand-primary pointer-events-none" />
      )}

      {/* 图像槽（选中支持右下角等比缩放大小、旋转、边框、阴影、透明度与双击大图预览） */}
      {node.image && (() => {
        const imgW = imgSizePreview?.w ?? node.image.width;
        const imgH = imgSizePreview?.h ?? node.image.height;
        const imgBw = node.image.borderWidth ?? 0;
        const imgBs = node.image.borderStyle ?? 'solid';
        const imgBc = node.image.borderColor || effBorderColor;
        const imgIsDouble = imgBs === 'double' && imgBw > 0;
        const imgNeedsSvgBorder =
          imgBw > 0 && (imgBs === 'dash-dot' || imgBs === 'dash-dot-dot' || imgBs === 'double');
        const imgDash = imgNeedsSvgBorder ? resolveStrokeDashArray(imgBs, imgBw) : undefined;
        const imgCutoutColor =
          surfaceCutoutColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
        return (
          <div
            className="relative inline-block group/img"
            onDoubleClick={(e) => {
              e.stopPropagation();
              onPreviewImage?.();
            }}
          >
            <img
              src={node.image.dataUrl}
              alt={node.image.name || ''}
              style={{
                width: imgW,
                height: imgH,
                transform: node.image.rotation ? `rotate(${node.image.rotation}deg)` : undefined,
                opacity: node.image.opacity !== undefined ? node.image.opacity : 1,
                borderWidth: imgNeedsSvgBorder || imgBw <= 0 ? 0 : `${imgBw}px`,
                borderStyle: toCssBorderStyle(imgBs),
                borderColor: imgNeedsSvgBorder || imgBw <= 0 ? 'transparent' : imgBc,
                boxShadow: node.image.shadow ? '0 8px 18px rgba(0,0,0,0.45)' : undefined,
              }}
              className="rounded object-contain pointer-events-none transition-transform"
            />
            {imgNeedsSvgBorder && (
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                viewBox={`0 0 ${imgW} ${imgH}`}
                style={{
                  transform: node.image.rotation ? `rotate(${node.image.rotation}deg)` : undefined,
                  opacity: node.image.opacity !== undefined ? node.image.opacity : 1,
                }}
              >
                <rect
                  x={0}
                  y={0}
                  width={imgW}
                  height={imgH}
                  rx={4}
                  fill="none"
                  stroke={imgBc}
                  strokeWidth={imgIsDouble ? Math.max(3.2, imgBw + 1.8) : imgBw}
                  strokeDasharray={imgDash}
                />
                {imgIsDouble && (
                  <rect
                    x={0}
                    y={0}
                    width={imgW}
                    height={imgH}
                    rx={4}
                    fill="none"
                    stroke={imgCutoutColor}
                    strokeWidth={Math.max(1.1, imgBw * 0.45)}
                  />
                )}
              </svg>
            )}
            {isSelected && !isEditing && onResizeImage && (
              <div
                title="拖拽调整图片大小"
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  const startX = e.clientX;
                  const origW = node.image!.width;
                  const origH = node.image!.height;
                  const aspect = origH / Math.max(1, origW);
                  let finalW = origW;
                  let finalH = origH;
                  const onMove = (me: MouseEvent) => {
                    const nw = Math.max(48, Math.min(320, Math.round(origW + (me.clientX - startX))));
                    const nh = Math.max(36, Math.min(260, Math.round(nw * aspect)));
                    finalW = nw;
                    finalH = nh;
                    setImgSizePreview({ w: nw, h: nh });
                  };
                  const onUp = () => {
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                    setImgSizePreview(null);
                    if (finalW !== origW || finalH !== origH) {
                      onResizeImage(finalW, finalH);
                    }
                  };
                  window.addEventListener('mousemove', onMove);
                  window.addEventListener('mouseup', onUp);
                }}
                className="absolute -right-1 -bottom-1 w-2.5 h-2.5 rounded-[2px] bg-white border border-sky-500 cursor-nwse-resize opacity-85 hover:opacity-100"
              />
            )}
          </div>
        );
      })()}

      {/* 主标题与徽章行 */}
      <div className={`w-full flex items-center ${justifyContentClass} gap-1.5 min-w-0`}>
        {node.todo && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleTodo?.();
            }}
            className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 transition-colors ${
              node.todo.checked
                ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                : isLightSurface
                ? 'border-slate-500 hover:border-sky-600 bg-white'
                : 'border-white/40 hover:border-sky-400 bg-black/30'
            }`}
          >
            {node.todo.checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
          </button>
        )}

        {priority && (
          <span
            onClick={(e) => {
              e.stopPropagation();
              onOpenPopover?.('task');
            }}
            className="px-1 py-0.5 rounded text-[9px] font-bold leading-none text-slate-950 shrink-0"
            style={{ backgroundColor: PRIORITY_COLORS[priority - 1] }}
            title={`优先级 ${priority}`}
          >
            {priority}
          </span>
        )}

        {markers.length > 0 && (
          <div className="flex items-center gap-1 shrink-0">
            {markers.map((m) =>
              m.progress !== undefined ? (
                <span
                  key={m.id}
                  title={m.label}
                  className="inline-flex items-center justify-center w-3.5 h-3.5 shrink-0"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5">
                    <circle cx="8" cy="8" r="6.5" fill="none" stroke={m.color} strokeWidth="1.6" strokeOpacity="0.4" />
                    {m.progress >= 100 ? (
                      <circle cx="8" cy="8" r="5" fill={m.color} />
                    ) : m.progress > 0 ? (
                      <path
                        d={`M 8 8 L 8 2.5 A 5.5 5.5 0 ${m.progress > 50 ? 1 : 0} 1 ${(8 + 5.5 * Math.sin((m.progress / 100) * Math.PI * 2)).toFixed(2)} ${(8 - 5.5 * Math.cos((m.progress / 100) * Math.PI * 2)).toFixed(2)} Z`}
                        fill={m.color}
                      />
                    ) : null}
                  </svg>
                </span>
              ) : (
                <span
                  key={m.id}
                  title={m.label}
                  className="px-1 py-0.5 rounded text-[9px] font-semibold leading-none border"
                  style={{
                    color: m.color,
                    borderColor: `${m.color}55`,
                    backgroundColor: `${m.color}22`,
                  }}
                >
                  {m.symbol || m.label}
                </span>
              )
            )}
          </div>
        )}

        <div
          data-node-title-group="true"
          className={`flex-1 min-w-0 flex ${
            numberingLabel ? 'items-baseline' : 'items-center'
          } ${justifyContentClass}`}
          style={numberingLabel ? { columnGap: `${numberingGap}px` } : undefined}
        >
          {node.sticker && (
            <MindMapStickerGlyph stickerId={node.sticker} size={18} className="mr-1 shrink-0 self-center" />
          )}
          {numberingLabel && (() => {
            const numFontSize = resolveNumberingFontSize(resolved.fontSize, numberingLabel);
            return (
              <span
                data-numbering={numberingLabel}
                data-numbering-gap={numberingGap}
                data-numbering-font-size={numFontSize}
                style={{ fontSize: `${numFontSize}px`, lineHeight: 1 }}
                className={`font-semibold tabular-nums shrink-0 ${
                  isLightSurface ? 'text-sky-700' : 'text-sky-300/90'
                }`}
              >
                {numberingLabel}
              </span>
            );
          })()}

          {isEditing ? (
            <div className={`${numberingLabel ? 'min-w-[16px]' : 'flex-1 min-w-0'} grid`}>
              <span
                aria-hidden="true"
                style={{
                  textAlign: resolved.textAlign,
                  lineHeight: `${exactLineHeight}px`,
                }}
                className="col-start-1 row-start-1 invisible whitespace-pre-wrap break-words pointer-events-none select-none"
              >
                {(editText || '\u00a0') + (editText.endsWith('\n') ? '\u200b' : '')}
              </span>
              <textarea
                ref={inputRef}
                data-node-inline-editor="true"
                rows={1}
                value={editText}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditText(val);
                  onLiveDraftChange?.(val);
                }}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  isComposingRef.current = false;
                  const val = e.currentTarget.value;
                  setEditText(val);
                  onLiveDraftChange?.(val);
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleKeyDown}
                onBlur={handleCommitEdit}
                style={{
                  textAlign: resolved.textAlign,
                  lineHeight: `${exactLineHeight}px`,
                }}
                className="vk-inline-editor col-start-1 row-start-1 w-full h-full p-0 m-0 text-inherit resize-none overflow-hidden whitespace-pre-wrap break-words select-text cursor-text"
              />
            </div>
          ) : (
            <span
              data-node-title="true"
              style={{
                textAlign: resolved.textAlign,
                lineHeight: `${exactLineHeight}px`,
                textTransform:
                  resolved.textTransform !== 'none' ? resolved.textTransform : undefined,
                textDecoration: [
                  resolved.strikethrough || node.todo?.checked ? 'line-through' : '',
                  resolved.underline ? 'underline' : '',
                ]
                  .filter(Boolean)
                  .join(' ') || undefined,
              }}
              className={`${
                node.title.includes('\n') || resolved.fixedWidth
                  ? 'whitespace-pre-wrap break-words'
                  : 'truncate'
              } ${numberingLabel ? 'min-w-0' : 'flex-1 min-w-0'} ${
                node.todo?.checked || resolved.strikethrough ? 'opacity-65' : ''
              } ${dataMasking || node.masked ? 'blur-[4px] select-none' : ''}`}
            >
              {node.title}
            </span>
          )}
        </div>

        {showTopicCount && totalDescendantCount > 0 && !node.collapsed && (
          <span
            data-topic-count={totalDescendantCount}
            title={`下含 ${totalDescendantCount} 个子主题`}
            className={`px-1 py-0.5 rounded-full text-[9px] font-mono tabular-nums leading-none shrink-0 ${
              isLightSurface ? 'bg-slate-900/10 text-slate-700' : 'bg-white/10 text-fg-secondary'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            {totalDescendantCount}
          </span>
        )}

        {docBadge && (
          <button
            type="button"
            data-node-doc-badge={node.id}
            data-doc-words={docBadge.wordCount}
            title={
              docBadge.wordCount > 0
                ? `关联文档（${docBadge.wordCount} 字）${docBadge.preview ? `：${docBadge.preview}` : ''}`
                : '关联文档（点击打开编辑）'
            }
            onClick={(e) => {
              e.stopPropagation();
              onOpenDoc?.();
            }}
            className={`p-0.5 rounded shrink-0 ${
              isLightSurface
                ? 'text-sky-700 hover:text-sky-900 hover:bg-sky-500/15'
                : 'text-sky-300/90 hover:text-sky-200 hover:bg-sky-500/20'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            <FileText className="w-3 h-3" />
          </button>
        )}

        {hasNote && (
          <button
            type="button"
            title={node.note}
            onClick={(e) => {
              e.stopPropagation();
              onOpenPopover?.('note');
            }}
            className={`p-0.5 rounded shrink-0 ${
              isLightSurface
                ? 'text-amber-600 hover:text-amber-800 hover:bg-black/5'
                : 'text-amber-300/85 hover:text-amber-200 hover:bg-white/10'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            <StickyNote className="w-3 h-3" />
          </button>
        )}

        {hasTopicLink && node.topicLinkId && (
          <button
            type="button"
            title="跳转内链节点"
            onClick={(e) => {
              e.stopPropagation();
              onJumpTopicLink?.(node.topicLinkId!);
            }}
            className={`p-0.5 rounded shrink-0 ${
              isLightSurface
                ? 'text-cyan-700 hover:text-cyan-900 hover:bg-black/5'
                : 'text-cyan-300/85 hover:text-cyan-200 hover:bg-white/10'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            <Link2 className="w-3 h-3" />
          </button>
        )}

        {node.crossSheetLink && (
          <button
            type="button"
            data-cross-sheet-badge={node.crossSheetLink.sheetId}
            title={`跨画布跳转: ${node.crossSheetLink.sheetId}`}
            onClick={(e) => {
              e.stopPropagation();
              onJumpCrossSheetLink?.(node.crossSheetLink!);
            }}
            className={`px-1 py-0.5 rounded text-[9px] font-mono shrink-0 ${
              isLightSurface
                ? 'bg-amber-500/15 text-amber-800 hover:bg-amber-500/25'
                : 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            ↗表
          </button>
        )}

        {node.localPath?.trim() && (
          <button
            type="button"
            data-local-path-badge="true"
            title={`打开本地路径: ${node.localPath}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenLink?.(node.localPath!.trim());
            }}
            className={`px-1 py-0.5 rounded text-[9px] font-mono shrink-0 ${
              isLightSurface
                ? 'bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25'
                : 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            📁
          </button>
        )}

        {cleanLink && (
          <button
            type="button"
            title={cleanLink}
            onClick={(e) => {
              e.stopPropagation();
              if (onOpenLink) {
                onOpenLink(cleanLink);
              } else if (/^https?:\/\//i.test(cleanLink)) {
                window.open(cleanLink, '_blank', 'noopener,noreferrer');
              }
            }}
            className={`p-0.5 rounded transition-colors shrink-0 ${
              isLightSurface
                ? 'text-sky-700 hover:text-sky-900 hover:bg-black/5'
                : 'text-sky-300/80 hover:text-sky-200 hover:bg-white/10'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            <ExternalLink className="w-3 h-3" />
          </button>
        )}

        {hasAttachments && (
          <button
            type="button"
            title={`${node.attachments!.length} 附件`}
            onClick={(e) => {
              e.stopPropagation();
              const list = node.attachments ?? [];
              if (list.length === 1 && onOpenLink) {
                onOpenLink(list[0].pathOrUrl);
              } else {
                onOpenPopover?.('attachment');
              }
            }}
            className={`p-0.5 rounded shrink-0 ${
              isLightSurface
                ? 'text-emerald-700 hover:text-emerald-900 hover:bg-black/5'
                : 'text-emerald-300/85 hover:text-emerald-200 hover:bg-white/10'
            } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          >
            <Paperclip className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* 展开全部备注预览槽 */}
      {expandAllNotes && hasNote && (
        <div
          data-expanded-note="true"
          onClick={(e) => {
            e.stopPropagation();
            onOpenPopover?.('note');
          }}
          className={`w-full px-1.5 py-0.5 rounded border text-[10px] text-left line-clamp-2 leading-snug ${
            isLightSurface
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-900'
              : 'bg-amber-500/10 border-amber-400/25 text-amber-100/90'
          } ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
        >
          {node.note}
        </div>
      )}

      {/* KaTeX 公式槽 */}
      {equationHtml && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            onOpenPopover?.('equation');
          }}
          className={`text-[11px] leading-none max-w-full overflow-hidden ${isEditing ? 'pointer-events-none opacity-80' : ''}`}
          dangerouslySetInnerHTML={{ __html: equationHtml }}
        />
      )}

      {/* 标签与任务摘要底行（彻底无 #，完整显示且支持悬停直接 × 删除） */}
      {(hasLabels || (node.task && (node.task.endDate || node.task.progress !== undefined)) || todoRollup) && (
          <div className={`flex flex-wrap items-center justify-center gap-1 max-w-full ${isEditing ? 'pointer-events-none opacity-80' : ''}`}>
            {(node.labels ?? []).map((lbl) => (
              <span
                key={lbl}
                className={`group/lbl inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full border text-[9px] leading-tight ${
                  isLightSurface
                    ? 'bg-sky-600/15 hover:bg-sky-600/25 border-sky-600/30 text-sky-800'
                    : 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/25 text-sky-200'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFilterLabel?.(lbl);
                  }}
                  title={`筛选标签: ${lbl}`}
                  className="cursor-pointer"
                >
                  {lbl}
                </button>
                {onRemoveLabel && (
                  <button
                    type="button"
                    title="移除标签"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveLabel(lbl);
                    }}
                    className={`hover:text-rose-300 transition-opacity cursor-pointer ${
                      isSelected ? 'opacity-80' : 'opacity-0 group-hover/lbl:opacity-100'
                    }`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </span>
            ))}
            {todoRollup && (
              <span
                className={`px-1 py-0.2 rounded text-[9px] font-mono leading-tight ${
                  isLightSurface
                    ? 'bg-emerald-600/15 text-emerald-800'
                    : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {todoRollup.done}/{todoRollup.total}
              </span>
            )}
            {node.task && (node.task.progress !== undefined || node.task.endDate) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPopover?.('task');
                }}
                className={`px-1 py-0.2 rounded text-[9px] font-mono leading-tight ${
                  isLightSurface ? 'bg-sky-600/15 text-sky-800' : 'bg-sky-500/15 text-sky-300'
                }`}
              >
                {node.task.progress !== undefined ? `${node.task.progress}%` : ''}
                {node.task.endDate ? ` ${node.task.endDate.slice(5)}` : ''}
              </button>
            )}
          </div>
        )}

      {/* Xmind 风格折叠/展开数字胶囊指示器 */}
      {hasChildren && !isEditing && onToggleCollapse && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse();
          }}
          title={node.collapsed ? `展开 ${hiddenDescendantCount} 个子主题` : '折叠子树'}
          className={`absolute ${
            isLeftBranch ? '-left-3' : '-right-3'
          } top-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border transition-all z-30 cursor-pointer tabular-nums ${
            node.collapsed
              ? isLightSurface
                ? 'min-w-[18px] h-[18px] px-1 bg-white border-sky-600 text-[9.5px] font-semibold text-slate-800 shadow'
                : 'min-w-[18px] h-[18px] px-1 bg-canvas-card border-brand-primary text-[9.5px] font-semibold text-fg-primary shadow-vk-1'
              : isLightSurface
              ? 'w-3 h-3 bg-white border-slate-400 opacity-65 hover:opacity-100 hover:border-sky-600'
              : 'w-3 h-3 bg-canvas-elevated border-border-strong opacity-45 hover:opacity-100 hover:border-brand-primary'
          }`}
        >
          {node.collapsed ? hiddenDescendantCount : null}
        </button>
      )}
    </div>
  );
};
