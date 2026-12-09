/**
 * L2 Pure Canvas Scrollbar Viewport Projection & Inverse Kinematics Math.
 * Zero React/DOM dependencies; guarantees monotonic thumb clamping and 1:1 pan sync.
 */

export interface AxisScrollbarInput {
  contentMin: number;
  contentMax: number;
  viewMin: number;
  viewMax: number;
  trackPx: number;
  paddingWorld?: number;
  minThumbPx?: number;
}

export interface AxisScrollbarMetrics {
  needed: boolean;
  thumbStartPx: number;
  thumbLengthPx: number;
  scrollMin: number;
  scrollMax: number;
  scrollSpan: number;
  viewSpan: number;
}

export function computeAxisScrollbar(input: AxisScrollbarInput): AxisScrollbarMetrics {
  const trackPx = Math.max(0, input.trackPx);
  const paddingWorld = Math.max(0, input.paddingWorld ?? 140);
  const requestedMinThumbPx = Math.max(16, input.minThumbPx ?? 42);
  const minThumbPx = Math.min(trackPx, requestedMinThumbPx);

  const viewSpan = Math.max(1, input.viewMax - input.viewMin);
  const paddedMin = input.contentMin - paddingWorld;
  const paddedMax = input.contentMax + paddingWorld;

  const scrollMin = Math.min(paddedMin, input.viewMin);
  const scrollMax = Math.max(paddedMax, input.viewMax);
  const scrollSpan = Math.max(viewSpan, scrollMax - scrollMin);

  // Require trackPx > requestedMinThumbPx so thumbLengthPx < trackPx strictly (never 1px overflow)
  const overflowWorld = scrollSpan - viewSpan;
  const needed = trackPx > requestedMinThumbPx && overflowWorld > 8;

  if (!needed) {
    return {
      needed: false,
      thumbStartPx: 0,
      thumbLengthPx: trackPx,
      scrollMin,
      scrollMax,
      scrollSpan,
      viewSpan,
    };
  }

  const rawThumbPx = (viewSpan / scrollSpan) * trackPx;
  const thumbLengthPx = Math.max(minThumbPx, Math.min(trackPx - 1, rawThumbPx));
  const maxThumbTravelPx = Math.max(1, trackPx - thumbLengthPx);
  const progress = Math.max(0, Math.min(1, (input.viewMin - scrollMin) / overflowWorld));
  const thumbStartPx = Math.max(0, Math.min(maxThumbTravelPx, progress * maxThumbTravelPx));

  return {
    needed: true,
    thumbStartPx,
    thumbLengthPx,
    scrollMin,
    scrollMax,
    scrollSpan,
    viewSpan,
  };
}

/**
 * Convert a pointer drag delta (in screen px along the scrollbar track) into a canvas `pan` delta.
 * Moving thumb right/down (+deltaPx) moves viewMin right/down (+world), which moves pan left/up (-pan).
 */
export function computePanDeltaFromThumbDelta(params: {
  deltaPx: number;
  trackPx: number;
  thumbLengthPx: number;
  scrollSpan: number;
  viewSpan: number;
  zoom: number;
}): number {
  const { deltaPx, trackPx, thumbLengthPx, scrollSpan, viewSpan, zoom } = params;
  const maxThumbTravelPx = Math.max(1, trackPx - thumbLengthPx);
  const overflowWorld = Math.max(0, scrollSpan - viewSpan);
  if (overflowWorld <= 0 || zoom <= 0) return 0;
  const worldDelta = (deltaPx / maxThumbTravelPx) * overflowWorld;
  return -worldDelta * zoom;
}

/**
 * Convert a click coordinate along the scrollbar track into a target canvas `pan` coordinate
 * centering the thumb at `clickPx`.
 */
export function computePanFromTrackClick(params: {
  clickPx: number;
  trackPx: number;
  thumbLengthPx: number;
  scrollMin: number;
  scrollSpan: number;
  viewSpan: number;
  zoom: number;
}): number {
  const { clickPx, trackPx, thumbLengthPx, scrollMin, scrollSpan, viewSpan, zoom } = params;
  const maxThumbTravelPx = Math.max(1, trackPx - thumbLengthPx);
  const overflowWorld = Math.max(0, scrollSpan - viewSpan);
  const targetThumbStart = Math.max(0, Math.min(maxThumbTravelPx, clickPx - thumbLengthPx / 2));
  const targetProgress = targetThumbStart / maxThumbTravelPx;
  const targetViewMin = scrollMin + targetProgress * overflowWorld;
  return -targetViewMin * zoom;
}

/**
 * Clamp a proposed pan coordinate strictly within a frozen [scrollMin, scrollMax] world range
 * so dragging a scrollbar thumb past the track end never expands `scrollSpan` into empty void.
 */
export function clampPanForScrollSpan(params: {
  panPx: number;
  scrollMin: number;
  scrollMax: number;
  viewSpan: number;
  zoom: number;
}): number {
  const { panPx, scrollMin, scrollMax, viewSpan, zoom } = params;
  if (zoom <= 0) return panPx;
  const maxViewMin = Math.max(scrollMin, scrollMax - viewSpan);
  const minPanPx = -maxViewMin * zoom;
  const maxPanPx = -scrollMin * zoom;
  return Math.max(minPanPx, Math.min(maxPanPx, panPx));
}
