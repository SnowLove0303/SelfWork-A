import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  Check,
  ExternalLink,
  FileText,
  Link2,
  Paperclip,
  StickyNote,
  X,
} from 'lucide-react';
import type {
  MindMapFontFamily,
  MindMapNodeLineStyle,
  NodeLayout,
} from '../../types/mindmap.ts';
import type { PopoverAnchorRect } from './canvasTools.ts';
import {
  countTotalDescendants,
  resolveNumberingFontSize,
} from './focusAndFilter.ts';
import { MindMapStickerGlyph } from './MindMapStickerGlyph.tsx';
import { NodeShapeSvg, usesSvgNodeShell } from './nodeShapeSvg.tsx';
import { getNodeDimensions } from './layout.ts';
import {
  clampFontScale,
  clampTopicFixedWidth,
  composeFontStack,
  DEFAULT_NODE_WIDTH_POLICY,
  type EffectiveThemeProfile,
  type NodeWidthPolicy,
  resolveEffectiveNodeStyle,
  resolveStrokeDashArray,
} from './styleEngine.ts';
import {
  DEFAULT_NUMBERING_GAP,
  NODE_ELEVATION_SHADOW_TOKENS,
  NODE_SELECTION_HALO_TOKENS,
  resolveRainbowPalette,
  SURFACE_DEFAULT_CANVAS_BG,
} from './themeCatalog.ts';
import { MARKER_BY_ID } from './catalogs.ts';
import { countDescendantTodos, type NodeDropPosition } from './treeOps.ts';

export function toCssBorderStyle(
  style?: MindMapNodeLineStyle
): 'solid' | 'dashed' | 'dotted' | 'double' {
  if (style === 'dashed') return 'dashed';
  if (style === 'dotted') return 'dotted';
  if (style === 'double') return 'double';
  return 'solid';
}

export function toAnchorRect(el: Element | null): PopoverAnchorRect | undefined {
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

export interface NodeCardItemProps {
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
  /** Commit a new fixed width (px) on drag release; omit to hide the handle. */
  onResizeNodeWidth?: (width: number) => void;
  widthPolicy?: NodeWidthPolicy;
  numberingLabel?: string;
  numberingGap?: number;
  isSpotlightDimmed?: boolean;
  isSpotlightMatched?: boolean;
  showTopicCount?: boolean;
  expandAllNotes?: boolean;
  fontScale?: number;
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

export const NodeCardItem: React.FC<NodeCardItemProps> = ({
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
  onResizeNodeWidth,
  widthPolicy = DEFAULT_NODE_WIDTH_POLICY,
  numberingLabel,
  numberingGap = DEFAULT_NUMBERING_GAP,
  isSpotlightDimmed = false,
  isSpotlightMatched = false,
  showTopicCount = false,
  expandAllNotes = false,
  fontScale,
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
  const [nodeWidthPreview, setNodeWidthPreview] = useState<number | null>(null);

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
  const resolvedStyle = resolveEffectiveNodeStyle(node, {
    depth,
    isRoot,
    isFloatingRoot,
    isSummaryTopic,
    globalFontFamily,
    cjkFontFamily,
    branchColor: docBranchColor,
    themeProfile,
  });
  const resolvedFontScale = clampFontScale(fontScale);
  const resolved = resolvedFontScale === 1
    ? resolvedStyle
    : { ...resolvedStyle, fontSize: Math.round(resolvedStyle.fontSize * resolvedFontScale * 100) / 100 };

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
    ? (function countDesc(n: typeof node): number {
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
  const haloTokens = NODE_SELECTION_HALO_TOKENS[themeProfile.surfaceMode];

  const highlightClass =
    dropZone === 'inside'
      ? `ring-2 ring-emerald-400 ring-offset-2 ${nodeRingOffset} bg-emerald-500/15 z-20`
      : isEditing
      ? `ring-2 ring-brand-primary ring-offset-2 ${nodeRingOffset} z-30`
      : isSelected
      ? `ring-2 ring-sky-400 ring-offset-2 ${nodeRingOffset} z-20`
      : isActiveSearch
      ? `ring-2 ring-[#f4913a] ring-offset-2 ${nodeRingOffset} z-20`
      : isSpotlightMatched
      ? `ring-2 ring-cyan-400 ring-offset-2 ${nodeRingOffset} z-20`
      : isSearchMatch
      ? 'ring-1 ring-[#f4913a]/65 z-10'
      : 'hover:brightness-110 z-10';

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

  // While width-dragging, height must follow the preview width so the box
  // only ever shows rows that fit; released width re-derives via layout.
  const previewHeight = (() => {
    if (nodeWidthPreview === null) return null;
    try {
      const applied = clampTopicFixedWidth(nodeWidthPreview, widthPolicy);
      if (applied === undefined) return null;
      const probe = { ...node, style: { ...(node.style ?? {}), fixedWidth: applied } };
      return getNodeDimensions(depth, node.title, probe, { widthPolicy, expandAllNotes, fontScale: resolvedFontScale }).height;
    } catch {
      return null;
    }
  })();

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

  const baseElevationShadow =
    resolved.shadow && !isSvgPolygonShape
      ? isRoot
        ? elevationTokens.central
        : elevationTokens.elevated
      : undefined;
  const activeStateHalo = !isSvgPolygonShape
    ? dropZone === 'inside'
      ? haloTokens.dropInsideShadow
      : isEditing
      ? haloTokens.editingShadow
      : isSelected
      ? haloTokens.selectedShadow
      : undefined
    : undefined;
  const combinedBoxShadow = [activeStateHalo, baseElevationShadow].filter(Boolean).join(', ') || undefined;

  const cardStyle: React.CSSProperties = {
    left: `${x}px`,
    top: `${y}px`,
    width: `${nodeWidthPreview ?? width}px`,
    height: `${previewHeight ?? height}px`,
    color: resolved.color,
    fontFamily: composeFontStack(resolved.fontFamily, cjkFontFamily),
    fontSize: `${resolved.fontSize}px`,
    fontWeight: resolved.bold ? 700 : 400,
    fontStyle: resolved.italic ? 'italic' : 'normal',
    fontSynthesis: 'weight style',
    textAlign: resolved.textAlign,
    background: cardBackground,
    boxShadow: combinedBoxShadow,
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
          : 'transition-[color,background-color,border-color,box-shadow,filter,opacity] duration-100 active:brightness-90'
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

      {/* 节点宽度拉伸手柄（选中时出现，拖右缘/右下角改宽，松手写回 fixedWidth） */}
      {isSelected && !isEditing && onResizeNodeWidth && (
        <>
          <div
            title="拖拽调整节点宽度"
            data-node-width-handle="ew"
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              const startX = e.clientX;
              const origW = width;
              let finalW = origW;
              const cl = (v: number) =>
                Math.max(widthPolicy.minFixedWidth, Math.min(widthPolicy.maxFixedWidth, Math.round(v)));
              const onMove = (me: MouseEvent) => {
                finalW = cl(origW + (me.clientX - startX));
                setNodeWidthPreview(finalW);
              };
              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                setNodeWidthPreview(null);
                if (finalW !== origW) onResizeNodeWidth(finalW);
              };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
            className="absolute top-0 right-0 bottom-0 w-1.5 translate-x-1/2 cursor-ew-resize z-40 hover:bg-sky-400/40 rounded-r"
          />
          <div
            title="拖拽调整节点宽度"
            data-node-width-handle="se"
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              const startX = e.clientX;
              const origW = width;
              let finalW = origW;
              const cl = (v: number) =>
                Math.max(widthPolicy.minFixedWidth, Math.min(widthPolicy.maxFixedWidth, Math.round(v)));
              const onMove = (me: MouseEvent) => {
                finalW = cl(origW + (me.clientX - startX));
                setNodeWidthPreview(finalW);
              };
              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
                setNodeWidthPreview(null);
                if (finalW !== origW) onResizeNodeWidth(finalW);
              };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
            className="absolute -right-1.5 -bottom-1.5 w-2.5 h-2.5 rounded-[2px] bg-white border border-sky-500 cursor-nwse-resize opacity-85 hover:opacity-100 z-40"
          />
        </>
      )}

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
                title="Shift+Enter 换行，Enter 提交"
                placeholder={editText ? undefined : 'Shift+Enter 换行'}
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
                className="vk-inline-editor col-start-1 row-start-1 w-full h-full p-0 m-0 text-inherit resize-none overflow-y-auto whitespace-pre-wrap break-words select-text cursor-text"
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
                'whitespace-pre-wrap break-words'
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
          className={`w-full px-1.5 py-0.5 rounded border text-[10px] text-left whitespace-pre-wrap break-words leading-snug ${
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
