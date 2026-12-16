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
  /**
   * Optional proportional roaming margin per side relative to `viewSpan` (0 = strict content-only bounds).
   * Setting > 0.5 (e.g. 0.65) guarantees stable infinite-canvas scrollbars at any zoom level without collapsing on center re-entry.
   */
  overscanRatio?: number;
  /**
   * Optional frozen world scroll range locked during an active pointer drag.
   * Guarantees invariant `needed`, invariant `thumbLengthPx`, and 1:1 cursor-to-thumb tracking until release.
   */
  frozenRange?: { scrollMin: number; scrollMax: number } | null;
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
  const trackPx = Math.max(0, Number.isFinite(input.trackPx) ? input.trackPx : 0);
  const paddingWorld = Math.max(
    0,
    Number.isFinite(input.paddingWorld) ? input.paddingWorld! : 140
  );
  const overscanRatio = Math.max(
    0,
    Number.isFinite(input.overscanRatio) ? input.overscanRatio! : 0
  );
  const requestedMinThumbPx = Math.max(16, input.minThumbPx ?? 42);
  const minThumbPx = Math.min(trackPx, requestedMinThumbPx);

  const viewSpan = Math.max(1, input.viewMax - input.viewMin);
  const effectivePaddingWorld = Math.max(paddingWorld, viewSpan * overscanRatio);
  const paddedMin = input.contentMin - effectivePaddingWorld;
  const paddedMax = input.contentMax + effectivePaddingWorld;

  const hasValidFrozen =
    Boolean(input.frozenRange) &&
    Number.isFinite(input.frozenRange!.scrollMin) &&
    Number.isFinite(input.frozenRange!.scrollMax) &&
    input.frozenRange!.scrollMax > input.frozenRange!.scrollMin;

  const scrollMin = hasValidFrozen
    ? input.frozenRange!.scrollMin
    : Math.min(paddedMin, input.viewMin);
  const scrollMax = hasValidFrozen
    ? input.frozenRange!.scrollMax
    : Math.max(paddedMax, input.viewMax);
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

export interface CrispTransformPolicy {
  readonly snapToIntegerPx: boolean;
  readonly use2dTransform: boolean;
}

function normalizeAxisCoordinate(value: number, snapToIntegerPx: boolean): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const normalized = snapToIntegerPx ? Math.round(value) : value;
  return Object.is(normalized, -0) ? 0 : normalized;
}

export function snapViewportOffset(
  offset: { x: number; y: number },
  policy: CrispTransformPolicy
): { x: number; y: number } {
  return {
    x: normalizeAxisCoordinate(offset.x, policy.snapToIntegerPx),
    y: normalizeAxisCoordinate(offset.y, policy.snapToIntegerPx),
  };
}

export function formatCrispViewportTransform(
  pan: { x: number; y: number },
  zoom: number,
  policy: CrispTransformPolicy
): string {
  const snapped = snapViewportOffset(pan, policy);
  const safeZoom = typeof zoom === 'number' && Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return policy.use2dTransform
    ? `translate(${snapped.x}px, ${snapped.y}px) scale(${safeZoom})`
    : `translate3d(${snapped.x}px, ${snapped.y}px, 0) scale(${safeZoom})`;
}

export function formatCrispGroupTransform(
  delta: { dx: number; dy: number },
  policy: CrispTransformPolicy
): string {
  const snapped = snapViewportOffset({ x: delta.dx, y: delta.dy }, policy);
  return policy.use2dTransform
    ? `translate(${snapped.x}px, ${snapped.y}px)`
    : `translate3d(${snapped.x}px, ${snapped.y}px, 0)`;
}

export interface ViewportCenterRectInput {
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly viewport: { readonly width: number; readonly height: number };
  readonly zoom: number;
  readonly policy: CrispTransformPolicy;
}

/**
 * Computes pixel-snapped viewport pan coordinates centering `rect` at `zoom`
 * inside `viewport`. Returns {0, 0} safely when viewport dimensions are unmeasured.
 */
export function computeCenterViewportOnRect(
  input: ViewportCenterRectInput
): { x: number; y: number } {
  const { rect, viewport, zoom, policy } = input;
  if (
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return { x: 0, y: 0 };
  }
  const rx = Number.isFinite(rect.x) ? rect.x : 0;
  const ry = Number.isFinite(rect.y) ? rect.y : 0;
  const rw = Number.isFinite(rect.width) && rect.width >= 0 ? rect.width : 0;
  const rh = Number.isFinite(rect.height) && rect.height >= 0 ? rect.height : 0;
  const safeZoom = typeof zoom === 'number' && Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  return snapViewportOffset(
    {
      x: viewport.width / 2 - cx * safeZoom,
      y: viewport.height / 2 - cy * safeZoom,
    },
    policy
  );
}

export interface ViewportRevealRectInput {
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly pan: { readonly x: number; readonly y: number };
  readonly viewport: { readonly width: number; readonly height: number };
  readonly zoom: number;
  readonly marginPx: number;
  readonly policy: CrispTransformPolicy;
}

export interface ViewportRevealRectResult {
  readonly changed: boolean;
  readonly pan: { readonly x: number; readonly y: number };
}

function revealAxisPan(
  rectPos: number,
  rectSize: number,
  panCoord: number,
  viewportSize: number,
  zoom: number,
  marginPx: number
): number {
  const screenSpan = rectSize * zoom;
  const maxSafeMargin = Math.max(0, Math.min(marginPx, viewportSize / 2 - 4));
  const availableSpan = viewportSize - maxSafeMargin * 2;
  if (screenSpan > availableSpan) {
    return viewportSize / 2 - (rectPos + rectSize / 2) * zoom;
  }
  const screenMin = rectPos * zoom + panCoord;
  const screenMax = screenMin + screenSpan;
  if (screenMin < maxSafeMargin) {
    return panCoord + (maxSafeMargin - screenMin);
  }
  if (screenMax > viewportSize - maxSafeMargin) {
    return panCoord - (screenMax - (viewportSize - maxSafeMargin));
  }
  return panCoord;
}

/**
 * Computes the minimal pan adjustment needed so `rect` fits inside `[marginPx, viewport - marginPx]`.
 * Preserves current `pan` (`changed: false`) when `rect` is already comfortably visible or viewport is unmeasured.
 */
export function computePanToRevealRect(
  input: ViewportRevealRectInput
): ViewportRevealRectResult {
  const { rect, pan, viewport, zoom, marginPx, policy } = input;
  const origPan = snapViewportOffset(pan, policy);
  if (
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return { changed: false, pan: origPan };
  }
  const rx = Number.isFinite(rect.x) ? rect.x : 0;
  const ry = Number.isFinite(rect.y) ? rect.y : 0;
  const rw = Number.isFinite(rect.width) && rect.width >= 0 ? rect.width : 0;
  const rh = Number.isFinite(rect.height) && rect.height >= 0 ? rect.height : 0;
  const safeZoom = typeof zoom === 'number' && Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const safeMargin = typeof marginPx === 'number' && Number.isFinite(marginPx) && marginPx >= 0 ? marginPx : 0;

  const nextX = revealAxisPan(rx, rw, origPan.x, viewport.width, safeZoom, safeMargin);
  const nextY = revealAxisPan(ry, rh, origPan.y, viewport.height, safeZoom, safeMargin);
  const snapped = snapViewportOffset({ x: nextX, y: nextY }, policy);
  return {
    changed: snapped.x !== origPan.x || snapped.y !== origPan.y,
    pan: snapped,
  };
}
