/**
 * L2 Pure Engine: Viewport-Adaptive Fit-Width & Continuous Monotonic Zoom State Transitions.
 * Strictly zero domain, file-format, vendor, or UI literals; all bounds are injected via L1 policy.
 */

import type { CompareZoomMode, CompareZoomPolicy } from '../types/compare.ts';

export interface PaneZoomState {
  readonly zoomMode?: CompareZoomMode;
  readonly zoomPercent: number;
}

export function normalizeZoomMode(
  raw: unknown,
  fallback: CompareZoomMode = 'fit_width'
): CompareZoomMode {
  return raw === 'manual' ? 'manual' : raw === 'fit_width' ? 'fit_width' : fallback;
}

function resolveBounds(policy: CompareZoomPolicy): {
  minPercent: number;
  maxPercent: number;
  fitMaxPercent: number;
  fitPaddingPx: number;
  fallbackContentWidthPx: number;
} {
  const minPercent = Math.max(1, Math.round(policy.minPercent));
  const maxPercent = Math.max(minPercent, Math.round(policy.maxPercent));
  const fitMaxPercent = Math.max(
    minPercent,
    Math.min(maxPercent, Math.round(policy.fitMaxPercent))
  );
  const fitPaddingPx = Math.max(0, Math.round(policy.fitPaddingPx));
  const fallbackContentWidthPx = Math.max(1, Math.round(policy.fallbackContentWidthPx));
  return {
    minPercent,
    maxPercent,
    fitMaxPercent,
    fitPaddingPx,
    fallbackContentWidthPx,
  };
}

export function clampZoomPercent(percent: number, policy: CompareZoomPolicy): number {
  const { minPercent, maxPercent } = resolveBounds(policy);
  if (typeof percent !== 'number' || !Number.isFinite(percent)) {
    return Math.max(minPercent, Math.min(maxPercent, 100));
  }
  return Math.max(minPercent, Math.min(maxPercent, Math.round(percent)));
}

export function computeFitWidthZoomPercent(
  viewportWidth: number,
  naturalContentWidth: number,
  policy: CompareZoomPolicy
): number {
  const { minPercent, fitMaxPercent, fitPaddingPx, fallbackContentWidthPx } =
    resolveBounds(policy);
  if (typeof viewportWidth !== 'number' || !Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return Math.max(minPercent, Math.min(fitMaxPercent, 100));
  }
  const safeContentWidth =
    typeof naturalContentWidth === 'number' &&
    Number.isFinite(naturalContentWidth) &&
    naturalContentWidth > 0
      ? naturalContentWidth
      : fallbackContentWidthPx;
  const availableWidth = Math.max(1, viewportWidth - fitPaddingPx);
  const rawPercent = Math.floor((availableWidth / safeContentWidth) * 100);
  return Math.max(minPercent, Math.min(fitMaxPercent, rawPercent));
}

export function resolveEffectiveZoomPercent(
  state: PaneZoomState,
  fittedPercent: number | undefined,
  policy: CompareZoomPolicy
): number {
  const mode = normalizeZoomMode(state.zoomMode);
  if (mode === 'fit_width') {
    const { minPercent, fitMaxPercent } = resolveBounds(policy);
    if (typeof fittedPercent === 'number' && Number.isFinite(fittedPercent)) {
      return Math.max(minPercent, Math.min(fitMaxPercent, Math.round(fittedPercent)));
    }
    return clampZoomPercent(100, policy);
  }
  return clampZoomPercent(state.zoomPercent, policy);
}

export function stepPaneZoom(
  state: PaneZoomState,
  delta: number,
  fittedPercent: number | undefined,
  policy: CompareZoomPolicy
): { zoomMode: CompareZoomMode; zoomPercent: number } {
  const mode = normalizeZoomMode(state.zoomMode);
  if (typeof delta !== 'number' || !Number.isFinite(delta) || delta === 0) {
    return {
      zoomMode: mode,
      zoomPercent: clampZoomPercent(state.zoomPercent, policy),
    };
  }
  const basePercent = resolveEffectiveZoomPercent(state, fittedPercent, policy);
  return {
    zoomMode: 'manual',
    zoomPercent: clampZoomPercent(basePercent + delta, policy),
  };
}

export function resetPaneZoomFitWidth(): { zoomMode: CompareZoomMode; zoomPercent: number } {
  return {
    zoomMode: 'fit_width',
    zoomPercent: 100,
  };
}
