import React, { useRef, useState, useEffect, useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  ExternalLink,
  StickyNote,
  Link2,
  Paperclip,
  Check,
} from 'lucide-react';
import {
  MindMapBranchStyle,
  MindMapCanvasBg,
  MindMapFloatingNode,
  MindMapNode,
  MindMapRelationship,
  MindMapZone,
  MINDMAP_MARKER_PRESETS,
  NodeLayout,
} from '../../types/mindmap.ts';
import {
  BoundaryLayout,
  calculateBothLayout,
  calculateFullDocumentLayout,
  calculateMindMapLayout,
  CalloutLayout,
  MindMapLayoutResult,
  RAINBOW_COLORS,
} from './layout.ts';
import { countDescendantTodos, isDescendantNode } from './treeOps.ts';

export type NodeDropPosition = 'before' | 'inside' | 'after';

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

function computeEdgeAnchors(
  src: { x: number; y: number; width: number; height: number },
  dst: { x: number; y: number; width: number; height: number }
): { sx: number; sy: number; tx: number; ty: number } {
  const scx = src.x + src.width / 2;
  const scy = src.y + src.height / 2;
  const dcx = dst.x + dst.width / 2;
  const dcy = dst.y + dst.height / 2;
  const dx = dcx - scx;
  const dy = dcy - scy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { sx: src.x + src.width, sy: scy, tx: dst.x, ty: dcy }
      : { sx: src.x, sy: scy, tx: dst.x + dst.width, ty: dcy };
  }
  return dy >= 0
    ? { sx: scx, sy: src.y + src.height, tx: dcx, ty: dst.y }
    : { sx: scx, sy: src.y, tx: dcx, ty: dst.y + dst.height };
}

interface MindMapCanvasProps {
  root: MindMapNode;
  selectedId: string | null;
  selectedIds?: string[];
  editingId: string | null;
  onSelectNode: (id: string) => void;
  onSelectNodes?: (ids: string[], opts?: { toggle?: boolean }) => void;
  onClearSelection?: () => void;
  onStartEdit: (id: string) => void;
  onUpdateTitle: (id: string, newTitle: string) => void;
  pan: { x: number; y: number };
  onPanChange: (newPan: { x: number; y: number }) => void;
  zoom?: number;
  onZoomChange?: (newZoom: number, newPan?: { x: number; y: number }) => void;
  layoutDirection?: 'right' | 'both';
  branchStyle?: MindMapBranchStyle;
  canvasBg?: MindMapCanvasBg;
  rainbowBranch?: boolean;
  branchColor?: string;
  onToggleCollapse?: (id: string) => void;
  onLayoutResultChange?: (result: MindMapLayoutResult) => void;
  onNodeContextMenu?: (nodeId: string, clientX: number, clientY: number) => void;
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
  // Xmind 全量扩展对象与会话
  floatingTopics?: MindMapFloatingNode[];
  relationships?: MindMapRelationship[];
  zones?: MindMapZone[];
  selectedRelationshipId?: string | null;
  selectedBoundaryId?: string | null;
  selectedZoneId?: string | null;
  selectedCalloutId?: string | null;
  relationshipCreation?: { sourceId: string | null } | null;
  onCompleteRelationshipCreation?: (
    targetNodeId?: string,
    canvasPos?: { x: number; y: number },
    prefersStraight?: boolean
  ) => void;
  onSelectRelationship?: (id: string | null) => void;
  onUpdateRelationship?: (id: string, patch: Partial<MindMapRelationship>) => void;
  onSelectBoundary?: (hostNodeId: string, boundaryId: string) => void;
  onSelectZone?: (id: string | null) => void;
  onUpdateZone?: (id: string, patch: Partial<MindMapZone>) => void;
  onSelectCallout?: (hostNodeId: string, calloutId: string) => void;
  onUpdateCalloutTitle?: (hostNodeId: string, calloutId: string, title: string) => void;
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
  onOpenPopover?: (
    kind: 'note' | 'label' | 'topicLink' | 'equation' | 'task' | 'attachment',
    nodeId: string
  ) => void;
  onJumpTopicLink?: (targetId: string) => void;
  onFilterLabel?: (label: string) => void;
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.0;

export const MindMapCanvas: React.FC<MindMapCanvasProps> = ({
  root,
  selectedId,
  selectedIds,
  editingId,
  onSelectNode,
  onSelectNodes,
  onClearSelection,
  onStartEdit,
  onUpdateTitle,
  pan,
  onPanChange,
  zoom = 1,
  onZoomChange,
  layoutDirection = 'right',
  branchStyle = 'curve',
  canvasBg = 'dots',
  rainbowBranch = false,
  branchColor,
  onToggleCollapse,
  onLayoutResultChange,
  onNodeContextMenu,
  onCanvasContextMenu,
  onOpenLink,
  searchMatchIds,
  activeSearchId,
  onViewportSizeChange,
  onDropNode,
  floatingTopics,
  relationships,
  zones,
  selectedRelationshipId,
  selectedBoundaryId,
  selectedZoneId,
  selectedCalloutId,
  relationshipCreation,
  onCompleteRelationshipCreation,
  onSelectRelationship,
  onUpdateRelationship,
  onSelectBoundary,
  onSelectZone,
  onUpdateZone,
  onSelectCallout,
  onUpdateCalloutTitle,
  onDoubleClickCanvas,
  onMoveFloatingTopic,
  rootOffset,
  onMoveMainTree,
  onToggleTodo,
  onOpenPopover,
  onJumpTopicLink,
  onFilterLabel,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const effectiveSelectedSet = useMemo(() => {
    if (selectedIds && selectedIds.length > 0) return new Set(selectedIds);
    return selectedId ? new Set([selectedId]) : new Set<string>();
  }, [selectedIds, selectedId]);

  const layoutResult = useMemo<MindMapLayoutResult>(() => {
    if (floatingTopics && floatingTopics.length > 0) {
      return calculateFullDocumentLayout({
        root,
        floatingTopics,
        layout: layoutDirection,
        branchStyle,
        rainbowBranch,
        rootOffset,
      });
    }
    const opts = {
      rainbowColors: rainbowBranch ? RAINBOW_COLORS : undefined,
      branchStyle,
      rootOffset,
    };
    return layoutDirection === 'both'
      ? calculateBothLayout(root, opts)
      : calculateMindMapLayout(root, opts);
  }, [
    root,
    floatingTopics,
    layoutDirection,
    branchStyle,
    rainbowBranch,
    rootOffset,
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
  panRef.current = pan;
  zoomRef.current = zoom;
  layoutResultRef.current = layoutResult;
  rootRef.current = root;
  floatingRef.current = floatingTopics;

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
      onZoomChange(nextZoom, {
        x: mx - (mx - curPan.x) * scaleRatio,
        y: my - (my - curPan.y) * scaleRatio,
      });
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

  // 节点拖拽（普通节点重构 / 自由主题平移 / 主图本体整体平移）
  const nodeDragCandidateRef = useRef<{
    nodeId: string;
    title: string;
    startX: number;
    startY: number;
    active: boolean;
    floatingId?: string;
    origFloatX?: number;
    origFloatY?: number;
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
    title: string;
    clientX: number;
    clientY: number;
    targetId: string | null;
    zone: NodeDropPosition | null;
    isFloatingDrag?: boolean;
  } | null>(null);
  const dragVisualRef = useRef(dragVisual);
  dragVisualRef.current = dragVisual;
  const onDropNodeRef = useRef(onDropNode);
  onDropNodeRef.current = onDropNode;
  const onMoveFloatingRef = useRef(onMoveFloatingTopic);
  onMoveFloatingRef.current = onMoveFloatingTopic;
  const onMoveMainTreeRef = useRef(onMoveMainTree);
  onMoveMainTreeRef.current = onMoveMainTree;
  const rootOffsetRef = useRef(rootOffset);
  rootOffsetRef.current = rootOffset;
  const onSelectNodeRef = useRef(onSelectNode);
  onSelectNodeRef.current = onSelectNode;

  // 关联线控制柄拖动
  const relCtrlDragRef = useRef<{
    relId: string;
    midX: number;
    midY: number;
  } | null>(null);
  const onUpdateRelRef = useRef(onUpdateRelationship);
  onUpdateRelRef.current = onUpdateRelationship;

  // Zone 分区移动/缩放拖动
  const zoneDragRef = useRef<{
    zoneId: string;
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const onUpdateZoneRef = useRef(onUpdateZone);
  onUpdateZoneRef.current = onUpdateZone;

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

  // 画布平移（右键拖拽 / 中键拖拽 / Alt + 左键拖拽）
  const [isPanning, setIsPanning] = useState(false);
  const panDragRef = useRef<{
    button: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    active: boolean;
  } | null>(null);
  const didRightPanRef = useRef(false);

  useEffect(() => {
    const handlePointerMove = (e: MouseEvent) => {
      // 1. 关联线控制柄拖动
      if (relCtrlDragRef.current && containerRef.current && onUpdateRelRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const cx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
        const cy = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
        const { relId, midX, midY } = relCtrlDragRef.current;
        onUpdateRelRef.current(relId, {
          controlOffset: { dx: Math.round(cx - midX), dy: Math.round(cy - midY) },
        });
        return;
      }

      // 2. 分区框移动/缩放
      if (zoneDragRef.current && onUpdateZoneRef.current) {
        const z = zoneDragRef.current;
        const dx = (e.clientX - z.startClientX) / zoomRef.current;
        const dy = (e.clientY - z.startClientY) / zoomRef.current;
        if (z.mode === 'move') {
          onUpdateZoneRef.current(z.zoneId, {
            x: Math.round(z.origX + dx),
            y: Math.round(z.origY + dy),
          });
        } else {
          onUpdateZoneRef.current(z.zoneId, {
            width: Math.max(120, Math.round(z.origW + dx)),
            height: Math.max(80, Math.round(z.origH + dy)),
          });
        }
        return;
      }

      // 3. Shift 框选矩形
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

      // 4. 节点拖拽（主图本体平移 / 自由主题平移 / 树节点重组）
      const cand = nodeDragCandidateRef.current;
      if (cand) {
        const dist = Math.hypot(e.clientX - cand.startX, e.clientY - cand.startY);
        if (!cand.active && dist < 6) return;

        cand.active = true;
        didNodeDragRef.current = true;

        if (cand.isMainRootDrag && cand.origRootOffset) {
          const dx = Math.round((e.clientX - cand.startX) / zoomRef.current);
          const dy = Math.round((e.clientY - cand.startY) / zoomRef.current);
          cand.lastDelta = { dx, dy };
          setMainDragDelta({ dx, dy });
          return;
        }

        if (cand.floatingId && cand.origFloatX !== undefined && cand.origFloatY !== undefined) {
          const dx = Math.round((e.clientX - cand.startX) / zoomRef.current);
          const dy = Math.round((e.clientY - cand.startY) / zoomRef.current);
          cand.lastDelta = { dx, dy };
          setFloatingDragDelta({ floatingId: cand.floatingId, dx, dy });
          return;
        }

        const el = containerRef.current;
        let targetId: string | null = null;
        let zone: NodeDropPosition | null = null;

        if (el) {
          const rect = el.getBoundingClientRect();
          const cx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
          const cy = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
          const draggedNode = findNodeAcrossDoc(
            rootRef.current,
            floatingRef.current,
            cand.nodeId
          );

          for (const l of layoutResultRef.current.layouts) {
            if (l.node.id === cand.nodeId || l.isSummaryTopic) continue;
            if (draggedNode && isDescendantNode(draggedNode, l.node.id)) continue;

            if (
              cx >= l.x - 10 &&
              cx <= l.x + l.width + 10 &&
              cy >= l.y - 8 &&
              cy <= l.y + l.height + 8
            ) {
              targetId = l.node.id;
              if (l.depth === 0 || l.isFloatingRoot) {
                zone = 'inside';
              } else {
                const relY = (cy - l.y) / l.height;
                zone = relY < 0.25 ? 'before' : relY > 0.75 ? 'after' : 'inside';
              }
              break;
            }
          }
        }

        setDragVisual({
          draggedId: cand.nodeId,
          title: cand.title,
          clientX: e.clientX,
          clientY: e.clientY,
          targetId,
          zone,
        });
        return;
      }

      // 5. 画布平移（右键拖拽 / 中键拖拽 / Alt + 左键拖拽）
      const pDrag = panDragRef.current;
      if (pDrag) {
        const dx = e.clientX - pDrag.startX;
        const dy = e.clientY - pDrag.startY;
        if (!pDrag.active) {
          if (Math.hypot(dx, dy) <= 5) return;
          pDrag.active = true;
          if (pDrag.button === 2) {
            didRightPanRef.current = true;
          }
          setIsPanning(true);
        }
        onPanChange({
          x: pDrag.origPanX + dx,
          y: pDrag.origPanY + dy,
        });
      }
    };

    const handlePointerUp = () => {
      if (relCtrlDragRef.current) relCtrlDragRef.current = null;
      if (zoneDragRef.current) zoneDragRef.current = null;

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
      if (cand?.active && cand.isMainRootDrag && cand.origRootOffset) {
        const delta = cand.lastDelta ?? { dx: 0, dy: 0 };
        setMainDragDelta(null);
        if (delta.dx !== 0 || delta.dy !== 0) {
          onMoveMainTreeRef.current?.(
            {
              x: cand.origRootOffset.x + delta.dx,
              y: cand.origRootOffset.y + delta.dy,
            },
            cand.origRootOffset
          );
        }
        onSelectNodeRef.current(cand.nodeId);
      } else if (
        cand?.active &&
        cand.floatingId &&
        cand.origFloatX !== undefined &&
        cand.origFloatY !== undefined
      ) {
        const delta = cand.lastDelta ?? { dx: 0, dy: 0 };
        setFloatingDragDelta(null);
        if (delta.dx !== 0 || delta.dy !== 0) {
          onMoveFloatingRef.current?.(
            cand.floatingId,
            cand.origFloatX + delta.dx,
            cand.origFloatY + delta.dy,
            { x: cand.origFloatX, y: cand.origFloatY }
          );
        }
        onSelectNodeRef.current(cand.nodeId);
      } else if (
        cand?.active &&
        !cand.floatingId &&
        curDrag?.targetId &&
        curDrag.zone &&
        onDropNodeRef.current
      ) {
        onDropNodeRef.current(curDrag.draggedId, curDrag.targetId, curDrag.zone);
      }
      nodeDragCandidateRef.current = null;
      setDragVisual(null);
      setMainDragDelta(null);
      setFloatingDragDelta(null);
      if (panDragRef.current) {
        const wasRightPan = panDragRef.current.button === 2 && panDragRef.current.active;
        panDragRef.current = null;
        setIsPanning(false);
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

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);
    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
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

  const handleMouseDownOnCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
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
        origPanX: pan.x,
        origPanY: pan.y,
        active: immediatePan,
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

  const bgStep = Math.max(10, Math.round(24 * zoom));
  const bgStyle: React.CSSProperties =
    canvasBg === 'plain'
      ? {}
      : canvasBg === 'grid'
      ? {
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
          backgroundSize: `${bgStep}px ${bgStep}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }
      : {
          backgroundImage:
            'radial-gradient(rgba(255, 255, 255, 0.4) 1px, transparent 1px)',
          backgroundSize: `${bgStep}px ${bgStep}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        };

  const rootLayout = layoutResult.layouts.find((l) => l.depth === 0 && !l.isFloatingRoot);
  const rootCenterX = rootLayout ? rootLayout.x + rootLayout.width / 2 : 0;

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
  }, [layoutResult, layoutById]);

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

  const renderRigidTreeGroup = (
    groupKey: string,
    delta: { dx: number; dy: number } | null,
    group: typeof groupedTreeLayers.main
  ) => (
    <div
      key={groupKey}
      style={
        delta
          ? {
              transform: `translate3d(${delta.dx}px, ${delta.dy}px, 0)`,
              willChange: 'transform',
            }
          : undefined
      }
      className="absolute inset-0 pointer-events-none"
    >
      {/* 外框图层 (Boundaries - 仅边框线与标题徽章可点，内部透传框选) */}
      {group.boundaries.map((b: BoundaryLayout) => {
        const isBSel = selectedBoundaryId === b.id;
        const borderColor = b.boundary.borderColor || '#38BDF8';
        const bg = b.boundary.background || `${borderColor}14`;
        const handleSelectBoundary = (e: React.MouseEvent) => {
          e.stopPropagation();
          onSelectBoundary?.(b.hostNodeId, b.id);
        };
        return (
          <div
            key={b.id}
            style={{
              left: `${b.x}px`,
              top: `${b.y}px`,
              width: `${b.width}px`,
              height: `${b.height}px`,
              borderColor: isBSel ? '#FACC15' : borderColor,
              backgroundColor: bg,
              borderStyle: b.boundary.dashed === false ? 'solid' : 'dashed',
            }}
            className={`pointer-events-none absolute rounded-xl border-2 transition-colors ${
              isBSel ? 'ring-2 ring-amber-400/50' : ''
            }`}
          >
            <div
              onClick={handleSelectBoundary}
              className="mindmap-interactive pointer-events-auto absolute -top-1 inset-x-0 h-2 cursor-pointer"
            />
            <div
              onClick={handleSelectBoundary}
              className="mindmap-interactive pointer-events-auto absolute -bottom-1 inset-x-0 h-2 cursor-pointer"
            />
            <div
              onClick={handleSelectBoundary}
              className="mindmap-interactive pointer-events-auto absolute inset-y-0 -left-1 w-2 cursor-pointer"
            />
            <div
              onClick={handleSelectBoundary}
              className="mindmap-interactive pointer-events-auto absolute inset-y-0 -right-1 w-2 cursor-pointer"
            />
            {b.boundary.title && (
              <span
                onClick={handleSelectBoundary}
                className="mindmap-interactive pointer-events-auto absolute -top-2.5 left-3 px-1.5 py-0.2 rounded text-[10px] font-medium bg-slate-900/90 border cursor-pointer"
                style={{ color: borderColor, borderColor: `${borderColor}66` }}
              >
                {b.boundary.title}
              </span>
            )}
          </div>
        );
      })}

      {/* 同树 SVG 连线、概要括号与标注尾线（随容器整块刚体平移） */}
      <svg
        className="absolute inset-0 overflow-visible pointer-events-none"
        style={{ width: '100%', height: '100%' }}
      >
        {group.connections.map((conn) => {
          const isRelatedToSelected =
            effectiveSelectedSet.has(conn.from.node.id) ||
            effectiveSelectedSet.has(conn.to.node.id);
          const strokeColor = rainbowBranch
            ? (conn.color ?? 'rgba(80,140,200,0.5)')
            : (branchColor ?? 'rgba(80,140,200,0.35)');
          return (
            <path
              key={conn.id}
              d={conn.path}
              fill="none"
              stroke={isRelatedToSelected ? 'rgba(56, 189, 248, 0.85)' : strokeColor}
              strokeWidth={isRelatedToSelected ? 2.5 : 1.8}
              strokeLinecap="round"
              className="transition-colors duration-150"
            />
          );
        })}

        {group.summaries.map((sum) => (
          <path
            key={sum.id}
            d={sum.bracketPath}
            fill="none"
            stroke={sum.summary.borderColor || 'rgba(56, 189, 248, 0.75)'}
            strokeWidth={2}
            strokeLinecap="round"
          />
        ))}

        {group.callouts.map((cal: CalloutLayout) => (
          <path
            key={`tail-${cal.id}`}
            d={cal.tailPath}
            fill={cal.callout.background || 'rgba(245, 158, 11, 0.22)'}
            stroke={
              selectedCalloutId === cal.id
                ? '#38BDF8'
                : cal.callout.borderColor || 'rgba(245, 158, 11, 0.7)'
            }
            strokeWidth={1.2}
          />
        ))}
      </svg>

      {/* 节点卡片图层 */}
      {group.layouts.map((layout) => {
        const ftWrap =
          layout.isFloatingRoot && layout.floatingId
            ? floatingTopics?.find((f) => f.id === layout.floatingId)
            : undefined;
        const canDragTreeNode =
          onDropNode &&
          layout.depth > 0 &&
          !layout.isSummaryTopic &&
          !layout.isFloatingRoot;
        const canDragFloatingRoot = Boolean(ftWrap && onMoveFloatingTopic);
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
            isSelected={
              effectiveSelectedSet.has(layout.node.id) ||
              marqueePreviewSet.has(layout.node.id)
            }
            isEditing={editingId === layout.node.id}
            isSearchMatch={Boolean(searchMatchIds?.includes(layout.node.id))}
            isActiveSearch={activeSearchId === layout.node.id}
            isLeftBranch={
              layout.side === 'left' ||
              (layout.depth > 0 &&
                !layout.isFloatingRoot &&
                layout.x + layout.width / 2 < rootCenterX)
            }
            isDragged={dragVisual?.draggedId === layout.node.id}
            dropZone={
              dragVisual?.targetId === layout.node.id ? dragVisual.zone : null
            }
            onStartNodeDrag={
              canDragMainRoot
                ? (clientX, clientY) => {
                    nodeDragCandidateRef.current = {
                      nodeId: layout.node.id,
                      title: layout.node.title,
                      startX: clientX,
                      startY: clientY,
                      active: false,
                      isMainRootDrag: true,
                      origRootOffset: {
                        x: rootOffsetRef.current?.x ?? 0,
                        y: rootOffsetRef.current?.y ?? 0,
                      },
                    };
                  }
                : canDragFloatingRoot && ftWrap
                ? (clientX, clientY) => {
                    nodeDragCandidateRef.current = {
                      nodeId: layout.node.id,
                      title: layout.node.title,
                      startX: clientX,
                      startY: clientY,
                      active: false,
                      floatingId: ftWrap.id,
                      origFloatX: ftWrap.x,
                      origFloatY: ftWrap.y,
                    };
                  }
                : canDragTreeNode
                ? (clientX, clientY) => {
                    nodeDragCandidateRef.current = {
                      nodeId: layout.node.id,
                      title: layout.node.title,
                      startX: clientX,
                      startY: clientY,
                      active: false,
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
                ? (cx, cy) => onNodeContextMenu(layout.node.id, cx, cy)
                : undefined
            }
            onOpenLink={onOpenLink}
            onToggleTodo={onToggleTodo ? () => onToggleTodo(layout.node.id) : undefined}
            onOpenPopover={
              onOpenPopover ? (kind) => onOpenPopover(kind, layout.node.id) : undefined
            }
            onJumpTopicLink={onJumpTopicLink}
            onFilterLabel={onFilterLabel}
          />
        );
      })}

      {/* 标注气泡图层 (Callouts) */}
      {group.callouts.map((cal: CalloutLayout) => {
        const isCSel = selectedCalloutId === cal.id;
        const isCEdit = editingCalloutKey === cal.id;
        return (
          <div
            key={cal.id}
            style={{
              left: `${cal.x}px`,
              top: `${cal.y}px`,
              width: `${cal.width}px`,
              height: `${cal.height}px`,
              backgroundColor: cal.callout.background || 'rgba(245, 158, 11, 0.22)',
              borderColor: isCSel
                ? '#38BDF8'
                : cal.callout.borderColor || 'rgba(245, 158, 11, 0.7)',
              color: cal.callout.color || '#FDE68A',
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectCallout?.(cal.hostNodeId, cal.id);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onSelectCallout?.(cal.hostNodeId, cal.id);
              setEditingCalloutKey(cal.id);
              setCalloutDraft(cal.callout.title);
            }}
            className={`mindmap-interactive pointer-events-auto absolute rounded-full border px-2 flex items-center justify-center text-[11px] font-medium cursor-pointer shadow-md ${
              isCSel ? 'ring-2 ring-sky-400' : ''
            }`}
          >
            {isCEdit ? (
              <input
                autoFocus
                value={calloutDraft}
                onChange={(e) => setCalloutDraft(e.target.value)}
                onBlur={() => {
                  onUpdateCalloutTitle?.(
                    cal.hostNodeId,
                    cal.id,
                    calloutDraft.trim() || cal.callout.title
                  );
                  setEditingCalloutKey(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onUpdateCalloutTitle?.(
                      cal.hostNodeId,
                      cal.id,
                      calloutDraft.trim() || cal.callout.title
                    );
                    setEditingCalloutKey(null);
                  } else if (e.key === 'Escape') {
                    setEditingCalloutKey(null);
                  }
                }}
                className="w-full bg-transparent border-none text-center text-[11px] outline-none select-text"
              />
            ) : (
              <span className="truncate">{cal.callout.title}</span>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDownOnCanvas}
      onDoubleClick={(e) => {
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
      className={`relative flex-1 w-full h-full overflow-hidden select-none bg-canvas-default/20 ${
        relationshipCreation
          ? 'cursor-crosshair'
          : isPanning || Boolean(mainDragDelta) || Boolean(floatingDragDelta)
          ? 'cursor-grabbing'
          : 'cursor-default'
      }`}
    >
      {/* 坐标纹理背景 */}
      {canvasBg !== 'plain' && (
        <div
          className="absolute inset-0 pointer-events-none opacity-15"
          style={bgStyle}
        />
      )}

      {/* 视口变换主容器 */}
      <div
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* 1. 分区框图层 (Zones - 仅标题栏/边框热区/缩放柄可交互，内部透传框选) */}
        {(zones ?? []).map((z) => {
          const isZSel = selectedZoneId === z.id;
          const baseColor = z.color || '#38BDF8';
          const startZoneMove = (e: React.MouseEvent) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest('input')) return;
            e.stopPropagation();
            onSelectZone?.(z.id);
            zoneDragRef.current = {
              zoneId: z.id,
              mode: 'move',
              startClientX: e.clientX,
              startClientY: e.clientY,
              origX: z.x,
              origY: z.y,
              origW: z.width,
              origH: z.height,
            };
          };
          return (
            <div
              key={z.id}
              style={{
                left: `${z.x}px`,
                top: `${z.y}px`,
                width: `${z.width}px`,
                height: `${z.height}px`,
                borderColor: isZSel ? '#38BDF8' : `${baseColor}66`,
                backgroundColor: `${baseColor}14`,
              }}
              className={`pointer-events-none absolute rounded-xl border transition-colors ${
                isZSel ? 'ring-2 ring-sky-400/60' : ''
              }`}
            >
              {/* 边框四周 6px 热区 */}
              <div
                onMouseDown={startZoneMove}
                className="mindmap-interactive pointer-events-auto absolute -top-1 inset-x-2 h-2 cursor-move"
              />
              <div
                onMouseDown={startZoneMove}
                className="mindmap-interactive pointer-events-auto absolute -bottom-1 inset-x-2 h-2 cursor-move"
              />
              <div
                onMouseDown={startZoneMove}
                className="mindmap-interactive pointer-events-auto absolute inset-y-2 -left-1 w-2 cursor-move"
              />
              <div
                onMouseDown={startZoneMove}
                className="mindmap-interactive pointer-events-auto absolute inset-y-2 -right-1 w-2 cursor-move"
              />
              <div
                onMouseDown={startZoneMove}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingZoneId(z.id);
                  setZoneDraft(z.title || '分区');
                }}
                className="mindmap-interactive pointer-events-auto px-2.5 py-1 text-[11px] font-medium text-slate-300/90 inline-block cursor-move"
              >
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
                    className="bg-black/50 border border-sky-400/50 rounded px-1.5 py-0.5 text-[11px] text-slate-100 outline-none select-text"
                  />
                ) : (
                  <span>{z.title || '分区'}</span>
                )}
              </div>
              {isZSel && (
                <div
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    zoneDragRef.current = {
                      zoneId: z.id,
                      mode: 'resize',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: z.x,
                      origY: z.y,
                      origW: z.width,
                      origH: z.height,
                    };
                  }}
                  className="mindmap-interactive pointer-events-auto absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-sm bg-sky-400 border border-slate-900 cursor-nwse-resize"
                />
              )}
            </div>
          );
        })}

        {/* 2. 主树刚体分组层（边界/连线/概要/卡片/标注随容器整块 GPU 平移） */}
        {renderRigidTreeGroup('main-tree-rigid', mainDragDelta, groupedTreeLayers.main)}

        {/* 3. 各自由主题子树刚体分组层 */}
        {Array.from(groupedTreeLayers.floating.entries()).map(([fid, group]) =>
          renderRigidTreeGroup(
            `float-tree-rigid-${fid}`,
            floatingDragDelta?.floatingId === fid
              ? { dx: floatingDragDelta.dx, dy: floatingDragDelta.dy }
              : null,
            group
          )
        )}

        {/* 4. 跨树关联线 & 交互橡皮筋预览图层 */}
        <svg
          className="absolute inset-0 overflow-visible pointer-events-none"
          style={{ width: '100%', height: '100%' }}
        >
          <defs>
            <marker
              id="mindmap-rel-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="6.5"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#F59E0B" />
            </marker>
            <marker
              id="mindmap-rel-arrow-selected"
              markerWidth="8"
              markerHeight="8"
              refX="6.5"
              refY="4"
              orient="auto"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="#38BDF8" />
            </marker>
          </defs>

          {/* 关联线 Relationships（实时叠加拖动位移保持不断钩） */}
          {(relationships ?? []).map((rel) => {
            const rawSrc = layoutById.get(rel.sourceId);
            const rawDst = layoutById.get(rel.targetId);
            if (!rawSrc || !rawDst) return null;
            const srcLayout = getEffectiveNodeRect(rawSrc);
            const dstLayout = getEffectiveNodeRect(rawDst);

            const { sx, sy, tx, ty } = computeEdgeAnchors(srcLayout, dstLayout);
            const midX = (sx + tx) / 2;
            const midY = (sy + ty) / 2;
            const dx = tx - sx;
            const dy = ty - sy;
            const len = Math.max(1, Math.hypot(dx, dy));
            const defaultOffX = (-dy / len) * Math.min(48, len * 0.16);
            const defaultOffY = (dx / len) * Math.min(48, len * 0.16);
            const offX = rel.controlOffset?.dx ?? defaultOffX;
            const offY = rel.controlOffset?.dy ?? defaultOffY;
            const cx = midX + offX;
            const cy = midY + offY;

            const isStraight = rel.style === 'straight';
            const pathD = isStraight
              ? `M ${sx} ${sy} L ${tx} ${ty}`
              : `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`;

            const labelX = isStraight ? midX : 0.25 * sx + 0.5 * cx + 0.25 * tx;
            const labelY = isStraight ? midY : 0.25 * sy + 0.5 * cy + 0.25 * ty;

            const isRSel = selectedRelationshipId === rel.id;
            const strokeCol = isRSel ? '#38BDF8' : rel.color || '#F59E0B';

            return (
              <g key={rel.id} className="mindmap-interactive pointer-events-auto">
                <path
                  d={pathD}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectRelationship?.(rel.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectRelationship?.(rel.id);
                    setEditingRelId(rel.id);
                    setRelLabelDraft(rel.label ?? '');
                  }}
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeCol}
                  strokeWidth={isRSel ? 2.4 : 1.8}
                  strokeDasharray="6 4"
                  markerEnd={
                    isRSel ? 'url(#mindmap-rel-arrow-selected)' : 'url(#mindmap-rel-arrow)'
                  }
                  className="pointer-events-none"
                />
                {isRSel && !isStraight && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={5}
                    fill="#38BDF8"
                    stroke="#0F172A"
                    strokeWidth={1.5}
                    className="cursor-move"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      relCtrlDragRef.current = { relId: rel.id, midX, midY };
                    }}
                  />
                )}
                {(rel.label || editingRelId === rel.id) && (
                  <foreignObject
                    x={labelX - 60}
                    y={labelY - 12}
                    width={120}
                    height={24}
                    className="overflow-visible"
                  >
                    <div className="flex items-center justify-center">
                      {editingRelId === rel.id ? (
                        <input
                          autoFocus
                          value={relLabelDraft}
                          onChange={(e) => setRelLabelDraft(e.target.value)}
                          onBlur={() => {
                            onUpdateRelationship?.(rel.id, {
                              label: relLabelDraft.trim() || undefined,
                            });
                            setEditingRelId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onUpdateRelationship?.(rel.id, {
                                label: relLabelDraft.trim() || undefined,
                              });
                              setEditingRelId(null);
                            } else if (e.key === 'Escape') {
                              setEditingRelId(null);
                            }
                          }}
                          className="w-24 px-1.5 py-0.5 rounded bg-slate-900 border border-sky-400 text-[10px] text-center text-slate-100 outline-none select-text"
                        />
                      ) : (
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectRelationship?.(rel.id);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingRelId(rel.id);
                            setRelLabelDraft(rel.label ?? '');
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-900/90 border border-amber-400/50 text-[10px] text-amber-200 cursor-pointer whitespace-nowrap"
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

      {/* 拖拽预览浮标 */}
      {dragVisual && !dragVisual.isFloatingDrag && (
        <div
          style={{
            left: `${dragVisual.clientX + 12}px`,
            top: `${dragVisual.clientY + 12}px`,
          }}
          className="fixed z-50 pointer-events-none px-2.5 py-1 rounded-md bg-sky-500/25 border border-sky-400/70 text-xs text-sky-100 backdrop-blur-md shadow-xl max-w-[180px] truncate"
        >
          {dragVisual.title}
        </div>
      )}
    </div>
  );
};

interface NodeCardItemProps {
  layout: NodeLayout;
  isSelected: boolean;
  isEditing: boolean;
  isSearchMatch: boolean;
  isActiveSearch: boolean;
  isLeftBranch: boolean;
  isDragged: boolean;
  dropZone: NodeDropPosition | null;
  onStartNodeDrag?: (clientX: number, clientY: number) => void;
  onSelect: (shiftOrCtrl: boolean) => void;
  onStartEdit: () => void;
  onUpdateTitle: (title: string) => void;
  onToggleCollapse?: () => void;
  onContextMenu?: (clientX: number, clientY: number) => void;
  onOpenLink?: (link: string) => void;
  onToggleTodo?: () => void;
  onOpenPopover?: (
    kind: 'note' | 'label' | 'topicLink' | 'equation' | 'task' | 'attachment'
  ) => void;
  onJumpTopicLink?: (targetId: string) => void;
  onFilterLabel?: (label: string) => void;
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

const NodeCardItem: React.FC<NodeCardItemProps> = ({
  layout,
  isSelected,
  isEditing,
  isSearchMatch,
  isActiveSearch,
  isLeftBranch,
  isDragged,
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
  onFilterLabel,
}) => {
  const { node, x, y, width, height, depth, isSummaryTopic, isFloatingRoot } = layout;
  const [editText, setEditText] = useState(node.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditText(node.title);
  }, [node.title]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const handleCommitEdit = () => {
    const trimmed = editText.trim();
    onUpdateTitle(trimmed || node.title);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.stopPropagation();
      handleCommitEdit();
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setEditText(node.title);
      onUpdateTitle(node.title);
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
  const isMain = depth === 1;
  const nodeStyle = node.style ?? {};
  const hasCustomBg = nodeStyle.background && nodeStyle.background !== 'transparent';
  const hasCustomBorder = nodeStyle.borderColor && nodeStyle.borderColor !== 'transparent';

  let baseStyle =
    'bg-black/40 border-white/[0.12] text-fg-secondary text-xs hover:border-white/[0.25] shadow-sm';
  if (isRoot) {
    baseStyle =
      'bg-sky-500/[0.16] border-sky-400/80 text-sky-100 font-semibold shadow-[0_0_20px_rgba(56,189,248,0.25)] text-sm tracking-tight';
  } else if (isFloatingRoot) {
    baseStyle =
      'bg-violet-500/[0.15] border-violet-400/70 text-violet-100 font-medium text-xs shadow-md';
  } else if (isSummaryTopic) {
    baseStyle =
      'bg-cyan-500/[0.12] border-cyan-400/60 text-cyan-100 font-medium text-xs shadow-sm';
  } else if (isMain) {
    baseStyle =
      'bg-white/[0.07] border-white/[0.18] text-fg-primary font-medium text-xs hover:border-sky-400/50 shadow-md';
  }

  const shapeClass =
    nodeStyle.shape === 'rect'
      ? 'rounded-none'
      : nodeStyle.shape === 'pill'
      ? 'rounded-full'
      : 'rounded-lg';

  const hasChildren = node.children && node.children.length > 0;
  const markers = (node.markers ?? [])
    .map((id) => MINDMAP_MARKER_PRESETS.find((m) => m.id === id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  const cleanLink = node.link?.trim();
  const hasNote = Boolean(node.note && node.note.trim().length > 0);
  const hasTopicLink = Boolean(node.topicLinkId);
  const hasAttachments = Boolean(node.attachments && node.attachments.length > 0);
  const hasLabels = Boolean(node.labels && node.labels.length > 0);
  const priority = node.task?.priority;

  const highlightClass =
    dropZone === 'inside'
      ? 'ring-2 ring-emerald-400 border-emerald-400 bg-emerald-500/15 z-20'
      : isSelected
      ? 'ring-2 ring-brand-primary shadow-[0_0_16px_rgba(56,189,248,0.4)] border-brand-primary z-20 scale-[1.02]'
      : isActiveSearch
      ? 'ring-2 ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.45)] border-amber-400 z-20'
      : isSearchMatch
      ? 'ring-1 ring-amber-400/60 border-amber-400/60 z-10'
      : 'z-10';

  return (
    <div
      style={{
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`,
        ...(hasCustomBg ? { background: nodeStyle.background } : {}),
        ...(hasCustomBorder ? { borderColor: nodeStyle.borderColor } : {}),
        ...(nodeStyle.color ? { color: nodeStyle.color } : {}),
        ...(nodeStyle.fontSize ? { fontSize: `${nodeStyle.fontSize}px` } : {}),
        ...(nodeStyle.bold !== undefined ? { fontWeight: nodeStyle.bold ? 700 : 400 } : {}),
        ...(nodeStyle.italic !== undefined
          ? { fontStyle: nodeStyle.italic ? 'italic' : 'normal' }
          : {}),
      }}
      onMouseDown={(e) => {
        if (e.button !== 0 || isEditing) return;
        if ((e.target as HTMLElement).closest('button, input')) return;
        e.stopPropagation();
        onStartNodeDrag?.(e.clientX, e.clientY);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(e.shiftKey || e.ctrlKey || e.metaKey);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onStartEdit();
      }}
      onContextMenu={(e) => {
        if (!onContextMenu) return;
        e.preventDefault();
        e.stopPropagation();
        onContextMenu(e.clientX, e.clientY);
      }}
      className={`mindmap-node-card pointer-events-auto absolute border px-2.5 py-1 flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer ${shapeClass} ${baseStyle} ${highlightClass} ${
        isDragged ? 'opacity-40' : ''
      }`}
    >
      {dropZone === 'before' && (
        <div className="absolute -top-1.5 left-0 right-0 h-0.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)] pointer-events-none" />
      )}
      {dropZone === 'after' && (
        <div className="absolute -bottom-1.5 left-0 right-0 h-0.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)] pointer-events-none" />
      )}

      {/* 图像槽 */}
      {node.image && (
        <img
          src={node.image.dataUrl}
          alt={node.image.name || ''}
          className="rounded max-w-[180px] max-h-[116px] object-contain pointer-events-none"
        />
      )}

      {/* 主标题与徽章行 */}
      <div className="w-full flex items-center justify-center gap-1.5 min-w-0">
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

        {markers.length > 0 && !isEditing && (
          <div className="flex items-center gap-1 shrink-0">
            {markers.map((m) => (
              <span
                key={m.id}
                className="px-1 py-0.5 rounded text-[9px] font-semibold leading-none border"
                style={{
                  color: m.color,
                  borderColor: `${m.color}55`,
                  backgroundColor: `${m.color}22`,
                }}
              >
                {m.label}
              </span>
            ))}
          </div>
        )}

        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={handleCommitEdit}
            className="w-full bg-transparent border-none text-center outline-none ring-0 p-0 text-inherit font-inherit select-text cursor-text"
          />
        ) : (
          <span
            className={`truncate flex-1 text-center leading-tight ${
              node.todo?.checked ? 'line-through opacity-60' : ''
            }`}
          >
            {node.title}
          </span>
        )}

        {hasNote && !isEditing && (
          <button
            type="button"
            title={node.note}
            onClick={(e) => {
              e.stopPropagation();
              onOpenPopover?.('note');
            }}
            className="p-0.5 rounded text-amber-300/85 hover:text-amber-200 hover:bg-white/10 shrink-0"
          >
            <StickyNote className="w-3 h-3" />
          </button>
        )}

        {hasTopicLink && node.topicLinkId && !isEditing && (
          <button
            type="button"
            title="跳转内链节点"
            onClick={(e) => {
              e.stopPropagation();
              onJumpTopicLink?.(node.topicLinkId!);
            }}
            className="p-0.5 rounded text-cyan-300/85 hover:text-cyan-200 hover:bg-white/10 shrink-0"
          >
            <Link2 className="w-3 h-3" />
          </button>
        )}

        {cleanLink && !isEditing && (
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
            className="p-0.5 rounded text-sky-300/80 hover:text-sky-200 hover:bg-white/10 transition-colors shrink-0"
          >
            <ExternalLink className="w-3 h-3" />
          </button>
        )}

        {hasAttachments && !isEditing && (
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
            className="p-0.5 rounded text-emerald-300/85 hover:text-emerald-200 hover:bg-white/10 shrink-0"
          >
            <Paperclip className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* KaTeX 公式槽 */}
      {equationHtml && !isEditing && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            onOpenPopover?.('equation');
          }}
          className="text-[11px] leading-none max-w-full overflow-hidden"
          dangerouslySetInnerHTML={{ __html: equationHtml }}
        />
      )}

      {/* 标签与任务摘要底行 */}
      {(hasLabels || (node.task && (node.task.endDate || node.task.progress !== undefined)) || todoRollup) &&
        !isEditing && (
          <div className="flex flex-wrap items-center justify-center gap-1 max-w-full">
            {(node.labels ?? []).slice(0, 3).map((lbl) => (
              <button
                key={lbl}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFilterLabel?.(lbl);
                }}
                className="px-1 py-0.2 rounded bg-white/10 hover:bg-sky-500/25 text-[9px] text-slate-300 leading-tight"
              >
                #{lbl}
              </button>
            ))}
            {todoRollup && (
              <span className="px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-300 text-[9px] font-mono leading-tight">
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
                className="px-1 py-0.2 rounded bg-sky-500/15 text-sky-300 text-[9px] font-mono leading-tight"
              >
                {node.task.progress !== undefined ? `${node.task.progress}%` : ''}
                {node.task.endDate ? ` ${node.task.endDate.slice(5)}` : ''}
              </button>
            )}
          </div>
        )}

      {/* 折叠/展开圆点指示器 */}
      {hasChildren && !isEditing && onToggleCollapse && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse();
          }}
          title={node.collapsed ? '展开子树' : '折叠子树'}
          className={`absolute ${
            isLeftBranch ? '-left-2.5' : '-right-2.5'
          } top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border border-white/40 transition-colors z-30 ${
            node.collapsed
              ? 'bg-sky-400 border-sky-300'
              : 'bg-transparent hover:bg-white/30'
          }`}
        />
      )}
    </div>
  );
};
