import React, { useEffect, useRef, useState } from 'react';
import {
  clampPanForScrollSpan,
  computeAxisScrollbar,
  computePanDeltaFromThumbDelta,
  computePanFromTrackClick,
} from './canvasViewportMath.ts';

interface MindMapCanvasScrollbarsProps {
  bounds: { minX: number; maxX: number; minY: number; maxY: number } | null;
  viewportSize: { width: number; height: number };
  pan: { x: number; y: number };
  zoom: number;
  isLightSurface?: boolean;
  onPanChange: (nextPan: { x: number; y: number }) => void;
}

const H_INSET_PX = 16;
const V_TOP_INSET_PX = 64;
const V_BOTTOM_INSET_PX = 24;
const INFINITE_CANVAS_OVERSCAN_RATIO = 0.65;

interface ActiveScrollbarDrag {
  axis: 'x' | 'y';
  startClient: number;
  startPan: { x: number; y: number };
  trackPx: number;
  thumbLengthPx: number;
  scrollMin: number;
  scrollMax: number;
  scrollSpan: number;
  viewSpan: number;
  zoom: number;
}

export const MindMapCanvasScrollbars: React.FC<MindMapCanvasScrollbarsProps> = ({
  bounds,
  viewportSize,
  pan,
  zoom,
  isLightSurface = false,
  onPanChange,
}) => {
  const [dragSession, setDragSession] = useState<{
    axis: 'x' | 'y';
    scrollMin: number;
    scrollMax: number;
  } | null>(null);
  const dragRef = useRef<ActiveScrollbarDrag | null>(null);

  useEffect(() => {
    return () => {
      dragRef.current = null;
    };
  }, []);

  const isViewportInvalid =
    !bounds || viewportSize.width <= 0 || viewportSize.height <= 0 || zoom <= 0;

  useEffect(() => {
    if (isViewportInvalid && (dragRef.current || dragSession)) {
      dragRef.current = null;
      setDragSession(null);
    }
  }, [isViewportInvalid, dragSession]);

  if (isViewportInvalid) {
    return null;
  }

  const viewMinX = -pan.x / zoom;
  const viewMaxX = (viewportSize.width - pan.x) / zoom;
  const viewMinY = -pan.y / zoom;
  const viewMaxY = (viewportSize.height - pan.y) / zoom;

  const hTrackPx = Math.max(0, viewportSize.width - H_INSET_PX * 2);
  const vTrackPx = Math.max(0, viewportSize.height - V_TOP_INSET_PX - V_BOTTOM_INSET_PX);

  const hMetrics = computeAxisScrollbar({
    contentMin: bounds.minX,
    contentMax: bounds.maxX,
    viewMin: viewMinX,
    viewMax: viewMaxX,
    trackPx: hTrackPx,
    paddingWorld: 140,
    minThumbPx: 44,
    overscanRatio: INFINITE_CANVAS_OVERSCAN_RATIO,
    frozenRange:
      dragSession?.axis === 'x'
        ? { scrollMin: dragSession.scrollMin, scrollMax: dragSession.scrollMax }
        : null,
  });

  const vMetrics = computeAxisScrollbar({
    contentMin: bounds.minY,
    contentMax: bounds.maxY,
    viewMin: viewMinY,
    viewMax: viewMaxY,
    trackPx: vTrackPx,
    paddingWorld: 140,
    minThumbPx: 36,
    overscanRatio: INFINITE_CANVAS_OVERSCAN_RATIO,
    frozenRange:
      dragSession?.axis === 'y'
        ? { scrollMin: dragSession.scrollMin, scrollMax: dragSession.scrollMax }
        : null,
  });

  const showH = hMetrics.needed || dragSession?.axis === 'x';
  const showV = vMetrics.needed || dragSession?.axis === 'y';
  if (!showH && !showV) return null;

  const handleThumbPointerDown = (
    axis: 'x' | 'y',
    e: React.PointerEvent<HTMLDivElement>,
    trackPx: number,
    thumbLengthPx: number,
    scrollMin: number,
    scrollMax: number,
    scrollSpan: number,
    viewSpan: number
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragSession({ axis, scrollMin, scrollMax });
    dragRef.current = {
      axis,
      startClient: axis === 'x' ? e.clientX : e.clientY,
      startPan: { ...pan },
      trackPx,
      thumbLengthPx,
      scrollMin,
      scrollMax,
      scrollSpan,
      viewSpan,
      zoom,
    };
  };

  const handleThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (e.buttons === 0) {
      dragRef.current = null;
      setDragSession(null);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const curClient = drag.axis === 'x' ? e.clientX : e.clientY;
    const deltaPx = curClient - drag.startClient;
    const panDelta = computePanDeltaFromThumbDelta({
      deltaPx,
      trackPx: drag.trackPx,
      thumbLengthPx: drag.thumbLengthPx,
      scrollSpan: drag.scrollSpan,
      viewSpan: drag.viewSpan,
      zoom: drag.zoom,
    });
    if (drag.axis === 'x') {
      const clampedX = clampPanForScrollSpan({
        panPx: drag.startPan.x + panDelta,
        scrollMin: drag.scrollMin,
        scrollMax: drag.scrollMax,
        viewSpan: drag.viewSpan,
        zoom: drag.zoom,
      });
      onPanChange({ x: Math.round(clampedX), y: drag.startPan.y });
    } else {
      const clampedY = clampPanForScrollSpan({
        panPx: drag.startPan.y + panDelta,
        scrollMin: drag.scrollMin,
        scrollMax: drag.scrollMax,
        viewSpan: drag.viewSpan,
        zoom: drag.zoom,
      });
      onPanChange({ x: drag.startPan.x, y: Math.round(clampedY) });
    }
  };

  const handleThumbPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setDragSession(null);
  };

  const isDraggingX = dragSession?.axis === 'x';
  const isDraggingY = dragSession?.axis === 'y';

  return (
    <>
      {/* 底部纤细自适应水平滑动条（外层 12px 易命中热区，内层常态 4px -> 悬停/拖拽 6px） */}
      {showH && (
        <div
          data-testid="mindmap-h-scrollbar"
          onPointerDown={(e) => {
            if (e.button !== 0 || e.target !== e.currentTarget) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const clickPx = e.clientX - rect.left;
            const nextPanX = computePanFromTrackClick({
              clickPx,
              trackPx: hTrackPx,
              thumbLengthPx: hMetrics.thumbLengthPx,
              scrollMin: hMetrics.scrollMin,
              scrollSpan: hMetrics.scrollSpan,
              viewSpan: hMetrics.viewSpan,
              zoom,
            });
            onPanChange({ x: Math.round(nextPanX), y: pan.y });
          }}
          style={{ left: H_INSET_PX, right: H_INSET_PX }}
          className="group absolute bottom-0.5 z-30 h-3 flex items-center cursor-pointer select-none"
          title="左右滑动浏览画布"
        >
          <div
            data-testid="mindmap-h-scrollbar-rail"
            className={`pointer-events-none w-full rounded-full transition-all duration-150 ${
              isDraggingX
                ? isLightSurface
                  ? 'h-1.5 bg-slate-900/10'
                  : 'h-1.5 bg-white/10'
                : isLightSurface
                ? 'h-1 group-hover:h-1.5 bg-transparent group-hover:bg-slate-900/10'
                : 'h-1 group-hover:h-1.5 bg-transparent group-hover:bg-white/10'
            }`}
          />
          <div
            data-testid="mindmap-h-scrollbar-thumb"
            onPointerDown={(e) =>
              handleThumbPointerDown(
                'x',
                e,
                hTrackPx,
                hMetrics.thumbLengthPx,
                hMetrics.scrollMin,
                hMetrics.scrollMax,
                hMetrics.scrollSpan,
                hMetrics.viewSpan
              )
            }
            onPointerMove={handleThumbPointerMove}
            onPointerUp={handleThumbPointerUp}
            onPointerCancel={handleThumbPointerUp}
            onLostPointerCapture={handleThumbPointerUp}
            style={{
              left: `${hMetrics.thumbStartPx}px`,
              width: `${hMetrics.thumbLengthPx}px`,
            }}
            className="absolute inset-y-0 flex items-center cursor-grab active:cursor-grabbing"
          >
            <div
              data-testid="mindmap-h-scrollbar-thumb-pill"
              className={`w-full rounded-full transition-all duration-150 ${
                isDraggingX
                  ? 'h-1.5 bg-sky-400/80'
                  : isLightSurface
                  ? 'h-1 group-hover:h-1.5 bg-slate-900/20 group-hover:bg-slate-900/40'
                  : 'h-1 group-hover:h-1.5 bg-white/25 group-hover:bg-white/50'
              }`}
            />
          </div>
        </div>
      )}

      {/* 右侧纤细自适应垂直滑动条（外层 12px 易命中热区，内层常态 4px -> 悬停/拖拽 6px） */}
      {showV && (
        <div
          data-testid="mindmap-v-scrollbar"
          onPointerDown={(e) => {
            if (e.button !== 0 || e.target !== e.currentTarget) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const clickPx = e.clientY - rect.top;
            const nextPanY = computePanFromTrackClick({
              clickPx,
              trackPx: vTrackPx,
              thumbLengthPx: vMetrics.thumbLengthPx,
              scrollMin: vMetrics.scrollMin,
              scrollSpan: vMetrics.scrollSpan,
              viewSpan: vMetrics.viewSpan,
              zoom,
            });
            onPanChange({ x: pan.x, y: Math.round(nextPanY) });
          }}
          style={{ top: V_TOP_INSET_PX, bottom: V_BOTTOM_INSET_PX }}
          className="group absolute right-0.5 z-30 w-3 flex justify-center cursor-pointer select-none"
          title="上下滑动浏览画布"
        >
          <div
            data-testid="mindmap-v-scrollbar-rail"
            className={`pointer-events-none h-full rounded-full transition-all duration-150 ${
              isDraggingY
                ? isLightSurface
                  ? 'w-1.5 bg-slate-900/10'
                  : 'w-1.5 bg-white/10'
                : isLightSurface
                ? 'w-1 group-hover:w-1.5 bg-transparent group-hover:bg-slate-900/10'
                : 'w-1 group-hover:w-1.5 bg-transparent group-hover:bg-white/10'
            }`}
          />
          <div
            data-testid="mindmap-v-scrollbar-thumb"
            onPointerDown={(e) =>
              handleThumbPointerDown(
                'y',
                e,
                vTrackPx,
                vMetrics.thumbLengthPx,
                vMetrics.scrollMin,
                vMetrics.scrollMax,
                vMetrics.scrollSpan,
                vMetrics.viewSpan
              )
            }
            onPointerMove={handleThumbPointerMove}
            onPointerUp={handleThumbPointerUp}
            onPointerCancel={handleThumbPointerUp}
            onLostPointerCapture={handleThumbPointerUp}
            style={{
              top: `${vMetrics.thumbStartPx}px`,
              height: `${vMetrics.thumbLengthPx}px`,
            }}
            className="absolute inset-x-0 flex justify-center cursor-grab active:cursor-grabbing"
          >
            <div
              data-testid="mindmap-v-scrollbar-thumb-pill"
              className={`h-full rounded-full transition-all duration-150 ${
                isDraggingY
                  ? 'w-1.5 bg-sky-400/80'
                  : isLightSurface
                  ? 'w-1 group-hover:w-1.5 bg-slate-900/20 group-hover:bg-slate-900/40'
                  : 'w-1 group-hover:w-1.5 bg-white/25 group-hover:bg-white/50'
              }`}
            />
          </div>
        </div>
      )}
    </>
  );
};
