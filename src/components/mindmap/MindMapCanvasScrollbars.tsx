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
  onPanChange: (nextPan: { x: number; y: number }) => void;
}

const H_INSET_PX = 16;
const V_TOP_INSET_PX = 64;
const V_BOTTOM_INSET_PX = 24;

export const MindMapCanvasScrollbars: React.FC<MindMapCanvasScrollbarsProps> = ({
  bounds,
  viewportSize,
  pan,
  zoom,
  onPanChange,
}) => {
  const [draggingAxis, setDraggingAxis] = useState<'x' | 'y' | null>(null);
  const dragRef = useRef<{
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
  } | null>(null);

  useEffect(() => {
    return () => {
      dragRef.current = null;
    };
  }, []);

  if (!bounds || viewportSize.width <= 0 || viewportSize.height <= 0 || zoom <= 0) {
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
    minThumbPx: 48,
  });

  const vMetrics = computeAxisScrollbar({
    contentMin: bounds.minY,
    contentMax: bounds.maxY,
    viewMin: viewMinY,
    viewMax: viewMaxY,
    trackPx: vTrackPx,
    paddingWorld: 140,
    minThumbPx: 40,
  });

  if (!hMetrics.needed && !vMetrics.needed) return null;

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
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingAxis(axis);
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
    setDraggingAxis(null);
  };

  return (
    <>
      {/* 底部水平滑动框（左右滑动条，严格位于多画布标签与右下角 HUD 下方不重叠） */}
      {hMetrics.needed && (
        <div
          data-testid="mindmap-h-scrollbar"
          onPointerDown={(e) => {
            if (e.target !== e.currentTarget) return;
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
          className="absolute bottom-1 z-30 h-2.5 rounded-full bg-white/10 hover:bg-white/15 transition-colors cursor-pointer select-none"
          title="左右滑动浏览画布"
        >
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
            style={{
              left: `${hMetrics.thumbStartPx}px`,
              width: `${hMetrics.thumbLengthPx}px`,
            }}
            className={`absolute top-0 bottom-0 rounded-full transition-colors cursor-grab active:cursor-grabbing ${
              draggingAxis === 'x'
                ? 'bg-sky-400/80'
                : 'bg-white/30 hover:bg-white/50'
            }`}
          />
        </div>
      )}

      {/* 右侧垂直细轨滑动条 */}
      {vMetrics.needed && (
        <div
          data-testid="mindmap-v-scrollbar"
          onPointerDown={(e) => {
            if (e.target !== e.currentTarget) return;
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
          className="absolute right-1 z-30 w-2 rounded-full bg-white/10 hover:bg-white/15 transition-colors cursor-pointer select-none"
          title="上下滑动浏览画布"
        >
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
            style={{
              top: `${vMetrics.thumbStartPx}px`,
              height: `${vMetrics.thumbLengthPx}px`,
            }}
            className={`absolute left-0 right-0 rounded-full transition-colors cursor-grab active:cursor-grabbing ${
              draggingAxis === 'y'
                ? 'bg-sky-400/80'
                : 'bg-white/30 hover:bg-white/50'
            }`}
          />
        </div>
      )}
    </>
  );
};
