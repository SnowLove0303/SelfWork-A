import React, { useRef, useState, useEffect } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  MindMapBranchStyle,
  MindMapCanvasBg,
  MindMapNode,
  MINDMAP_MARKER_PRESETS,
  NodeLayout,
} from '../../types/mindmap.ts';
import {
  calculateMindMapLayout,
  calculateBothLayout,
  MindMapLayoutResult,
  RAINBOW_COLORS,
} from './layout.ts';

export type NodeDropPosition = 'before' | 'inside' | 'after';

function findNodeInTree(cur: MindMapNode, targetId: string): MindMapNode | null {
  if (cur.id === targetId) return cur;
  if (cur.children) {
    for (const c of cur.children) {
      const hit = findNodeInTree(c, targetId);
      if (hit) return hit;
    }
  }
  return null;
}

function isDescendantNode(ancestor: MindMapNode, targetId: string): boolean {
  if (!ancestor.children) return false;
  for (const c of ancestor.children) {
    if (c.id === targetId || isDescendantNode(c, targetId)) return true;
  }
  return false;
}

interface MindMapCanvasProps {
  root: MindMapNode;
  selectedId: string | null;
  editingId: string | null;
  onSelectNode: (id: string) => void;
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
  onOpenLink?: (link: string) => void;
  searchMatchIds?: string[];
  activeSearchId?: string | null;
  onViewportSizeChange?: (size: { width: number; height: number }) => void;
  onDropNode?: (draggedId: string, targetId: string, position: NodeDropPosition) => void;
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.0;

export const MindMapCanvas: React.FC<MindMapCanvasProps> = ({
  root,
  selectedId,
  editingId,
  onSelectNode,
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
  onOpenLink,
  searchMatchIds,
  activeSearchId,
  onViewportSizeChange,
  onDropNode,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const [layoutResult, setLayoutResult] = useState<MindMapLayoutResult>(() => {
    const opts = {
      rainbowColors: rainbowBranch ? RAINBOW_COLORS : undefined,
      branchStyle,
    };
    return layoutDirection === 'both'
      ? calculateBothLayout(root, opts)
      : calculateMindMapLayout(root, opts);
  });

  // 动态重算排版
  useEffect(() => {
    const opts = {
      rainbowColors: rainbowBranch ? RAINBOW_COLORS : undefined,
      branchStyle,
    };
    const result =
      layoutDirection === 'both'
        ? calculateBothLayout(root, opts)
        : calculateMindMapLayout(root, opts);
    setLayoutResult(result);
    onLayoutResultChange?.(result);
  }, [root, layoutDirection, branchStyle, rainbowBranch, onLayoutResultChange]);

  // 上报画布真实视口尺寸（用于包围盒真实居中与搜索聚焦）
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

  // 指针锚定滚轮缩放
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const layoutResultRef = useRef(layoutResult);
  const rootRef = useRef(root);
  panRef.current = pan;
  zoomRef.current = zoom;
  layoutResultRef.current = layoutResult;
  rootRef.current = root;

  // 节点拖拽重构状态
  const nodeDragCandidateRef = useRef<{
    nodeId: string;
    title: string;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const didNodeDragRef = useRef(false);
  const [dragVisual, setDragVisual] = useState<{
    draggedId: string;
    title: string;
    clientX: number;
    clientY: number;
    targetId: string | null;
    zone: NodeDropPosition | null;
  } | null>(null);
  const dragVisualRef = useRef(dragVisual);
  dragVisualRef.current = dragVisual;
  const onDropNodeRef = useRef(onDropNode);
  onDropNodeRef.current = onDropNode;

  useEffect(() => {
    const handlePointerMove = (e: MouseEvent) => {
      const cand = nodeDragCandidateRef.current;
      if (!cand) return;

      const dist = Math.hypot(e.clientX - cand.startX, e.clientY - cand.startY);
      if (!cand.active && dist < 6) return;

      cand.active = true;
      didNodeDragRef.current = true;

      const el = containerRef.current;
      let targetId: string | null = null;
      let zone: NodeDropPosition | null = null;

      if (el) {
        const rect = el.getBoundingClientRect();
        const cx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
        const cy = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
        const draggedNode = findNodeInTree(rootRef.current, cand.nodeId);

        for (const l of layoutResultRef.current.layouts) {
          if (l.node.id === cand.nodeId) continue;
          if (draggedNode && isDescendantNode(draggedNode, l.node.id)) continue;

          if (
            cx >= l.x - 10 &&
            cx <= l.x + l.width + 10 &&
            cy >= l.y - 8 &&
            cy <= l.y + l.height + 8
          ) {
            targetId = l.node.id;
            if (l.depth === 0) {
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
    };

    const handlePointerUp = () => {
      const cand = nodeDragCandidateRef.current;
      const curDrag = dragVisualRef.current;
      if (cand?.active && curDrag?.targetId && curDrag.zone && onDropNodeRef.current) {
        onDropNodeRef.current(curDrag.draggedId, curDrag.targetId, curDrag.zone);
      }
      nodeDragCandidateRef.current = null;
      setDragVisual(null);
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
  }, []);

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
      const nextPan = {
        x: mx - (mx - curPan.x) * scaleRatio,
        y: my - (my - curPan.y) * scaleRatio,
      };
      onZoomChange(nextZoom, nextPan);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [onZoomChange]);

  // 画布拖拽平移状态
  const isDraggingCanvasRef = useRef(false);
  const dragStartPosRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });

  const handleMouseDownOnCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // 仅在点击画布空白处时触发平移
    if ((e.target as HTMLElement).closest('.mindmap-node-card')) {
      return;
    }
    isDraggingCanvasRef.current = true;
    dragStartPosRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { ...pan };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingCanvasRef.current) return;
      const dx = e.clientX - dragStartPosRef.current.x;
      const dy = e.clientY - dragStartPosRef.current.y;
      onPanChange({
        x: panStartRef.current.x + dx,
        y: panStartRef.current.y + dy,
      });
    };

    const handleMouseUp = () => {
      isDraggingCanvasRef.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [onPanChange]);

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

  const rootLayout = layoutResult.layouts.find((l) => l.depth === 0);
  const rootCenterX = rootLayout ? rootLayout.x + rootLayout.width / 2 : 0;

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDownOnCanvas}
      className="relative flex-1 w-full h-full overflow-hidden select-none bg-canvas-default/20 cursor-grab active:cursor-grabbing"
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
        {/* SVG 连接线图层（彩虹分支） */}
        <svg
          className="absolute inset-0 overflow-visible pointer-events-none"
          style={{ width: '100%', height: '100%' }}
        >
          {layoutResult.connections.map((conn) => {
            const isRelatedToSelected =
              selectedId === conn.from.node.id || selectedId === conn.to.node.id;

            // 彩虹分支模式：使用 layout 计算出的 color；单色模式：使用 branchColor 或默认
            const strokeColor = rainbowBranch
              ? (conn.color ?? 'rgba(80,140,200,0.5)')
              : (branchColor ?? 'rgba(80,140,200,0.35)');

            return (
              <path
                key={conn.id}
                d={conn.path}
                fill="none"
                stroke={
                  isRelatedToSelected
                    ? 'rgba(56, 189, 248, 0.85)'
                    : strokeColor
                }
                strokeWidth={isRelatedToSelected ? 2.5 : 1.8}
                strokeLinecap="round"
                className="transition-colors duration-150"
              />
            );
          })}
        </svg>

        {/* HTML 节点卡片图层 */}
        {layoutResult.layouts.map((layout) => (
          <NodeCardItem
            key={layout.node.id}
            layout={layout}
            isSelected={selectedId === layout.node.id}
            isEditing={editingId === layout.node.id}
            isSearchMatch={Boolean(searchMatchIds?.includes(layout.node.id))}
            isActiveSearch={activeSearchId === layout.node.id}
            isLeftBranch={layout.depth > 0 && layout.x + layout.width / 2 < rootCenterX}
            isDragged={dragVisual?.draggedId === layout.node.id}
            dropZone={
              dragVisual?.targetId === layout.node.id ? dragVisual.zone : null
            }
            onStartNodeDrag={
              onDropNode && layout.depth > 0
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
            onSelect={() => {
              if (didNodeDragRef.current) return;
              onSelectNode(layout.node.id);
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
          />
        ))}
      </div>

      {/* 拖拽预览浮标 */}
      {dragVisual && (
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
  onSelect: () => void;
  onStartEdit: () => void;
  onUpdateTitle: (title: string) => void;
  onToggleCollapse?: () => void;
  onContextMenu?: (clientX: number, clientY: number) => void;
  onOpenLink?: (link: string) => void;
}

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
}) => {
  const { node, x, y, width, height, depth } = layout;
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

  // 根据节点层级构建视觉层级
  const isRoot = depth === 0;
  const isMain = depth === 1;
  const nodeStyle = node.style ?? {};

  // 自定义样式覆盖（来自 MindMapStylePanel）
  const hasCustomBg = nodeStyle.background && nodeStyle.background !== 'transparent';
  const hasCustomBorder = nodeStyle.borderColor && nodeStyle.borderColor !== 'transparent';

  let baseStyle =
    'bg-black/40 border-white/[0.12] text-fg-secondary text-xs hover:border-white/[0.25] shadow-sm';
  if (isRoot) {
    baseStyle =
      'bg-sky-500/[0.16] border-sky-400/80 text-sky-100 font-semibold shadow-[0_0_20px_rgba(56,189,248,0.25)] text-sm tracking-tight';
  } else if (isMain) {
    baseStyle =
      'bg-white/[0.07] border-white/[0.18] text-fg-primary font-medium text-xs hover:border-sky-400/50 shadow-md';
  }

  // 形状类名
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
        if (e.button !== 0 || isEditing || !onStartNodeDrag) return;
        if ((e.target as HTMLElement).closest('button, input')) return;
        e.stopPropagation();
        onStartNodeDrag(e.clientX, e.clientY);
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onStartEdit();
      }}
      onContextMenu={(e) => {
        if (!onContextMenu) return;
        e.preventDefault();
        e.stopPropagation();
        onSelect();
        onContextMenu(e.clientX, e.clientY);
      }}
      className={`mindmap-node-card pointer-events-auto absolute border px-2.5 flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer ${shapeClass} ${baseStyle} ${highlightClass} ${
        isDragged ? 'opacity-40' : ''
      }`}
    >
      {dropZone === 'before' && (
        <div className="absolute -top-1.5 left-0 right-0 h-0.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)] pointer-events-none" />
      )}
      {dropZone === 'after' && (
        <div className="absolute -bottom-1.5 left-0 right-0 h-0.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)] pointer-events-none" />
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
        <span className="truncate flex-1 text-center leading-tight">
          {node.title}
        </span>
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
