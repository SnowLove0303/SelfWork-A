/**
 * L4 Hook: Document editor viewport preferences (zoom 70%-200%, full/reading width, markdown/blocks mode).
 * Delegates all clamping, stepping, and custom-block fallback rules to L2 `docViewportEngine`.
 */
import { useState, useEffect, useCallback, useMemo, type RefObject } from 'react';
import type { DocBlock } from '../../../types/docs.ts';
import {
  DOC_EDITOR_MODE_POLICY,
  DOC_EDITOR_WIDTH_POLICY,
  DOC_EDITOR_ZOOM_POLICY,
  type DocEditorMode,
  type DocWidthMode,
} from './docEditorPolicies.ts';
import {
  clampZoom,
  formatZoomPercent,
  resolveEditorMode,
  resolveWidthMode,
  stepZoom,
  toggleWidthMode,
} from '../../../utils/docViewportEngine.ts';

function safeReadLocal(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch (err) {
    console.warn('[useDocEditorViewport] localStorage read failed:', key, err);
    return null;
  }
}

function safeWriteLocal(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch (err) {
    console.warn('[useDocEditorViewport] localStorage write failed:', key, err);
  }
}

export interface UseDocEditorViewportOptions {
  blocks: readonly DocBlock[];
  compact: boolean;
  rootContainerRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLDivElement | null>;
}

export interface UseDocEditorViewportResult {
  zoom: number;
  zoomLabel: string;
  canZoomIn: boolean;
  canZoomOut: boolean;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  widthMode: DocWidthMode;
  toggleWidth: () => void;
  preferredMode: DocEditorMode;
  effectiveMode: DocEditorMode;
  forcedModeReason: 'custom_blocks' | null;
  unsupportedCustomTypes: readonly string[];
  toggleEditorMode: () => void;
  setEditorMode: (mode: DocEditorMode) => void;
}

export function useDocEditorViewport({
  blocks,
  compact,
  rootContainerRef,
  canvasRef,
}: UseDocEditorViewportOptions): UseDocEditorViewportResult {
  const [zoom, setZoomState] = useState<number>(() =>
    clampZoom(safeReadLocal(DOC_EDITOR_ZOOM_POLICY.storageKey), DOC_EDITOR_ZOOM_POLICY)
  );
  const [widthMode, setWidthModeState] = useState<DocWidthMode>(() =>
    compact ? 'full' : resolveWidthMode(safeReadLocal(DOC_EDITOR_WIDTH_POLICY.storageKey), DOC_EDITOR_WIDTH_POLICY)
  );
  const [preferredMode, setPreferredModeState] = useState<DocEditorMode>(() => {
    const saved = safeReadLocal(DOC_EDITOR_MODE_POLICY.storageKey);
    if (saved === 'markdown' || saved === 'blocks') return saved;
    return DOC_EDITOR_MODE_POLICY.defaultMode;
  });

  const updateZoom = useCallback((updater: (prev: number) => number) => {
    setZoomState((prev) => {
      const next = clampZoom(updater(prev), DOC_EDITOR_ZOOM_POLICY);
      safeWriteLocal(DOC_EDITOR_ZOOM_POLICY.storageKey, String(next));
      return next;
    });
  }, []);

  const zoomIn = useCallback(() => {
    updateZoom((prev) => stepZoom(prev, 1, DOC_EDITOR_ZOOM_POLICY));
  }, [updateZoom]);

  const zoomOut = useCallback(() => {
    updateZoom((prev) => stepZoom(prev, -1, DOC_EDITOR_ZOOM_POLICY));
  }, [updateZoom]);

  const resetZoom = useCallback(() => {
    updateZoom(() => DOC_EDITOR_ZOOM_POLICY.defaultZoom);
  }, [updateZoom]);

  const toggleWidth = useCallback(() => {
    setWidthModeState((prev) => {
      const next = toggleWidthMode(prev, DOC_EDITOR_WIDTH_POLICY);
      if (!compact) safeWriteLocal(DOC_EDITOR_WIDTH_POLICY.storageKey, next);
      return next;
    });
  }, [compact]);

  const setEditorMode = useCallback((mode: DocEditorMode) => {
    setPreferredModeState(mode);
    safeWriteLocal(DOC_EDITOR_MODE_POLICY.storageKey, mode);
  }, []);

  const modeResolution = useMemo(
    () => resolveEditorMode(blocks, preferredMode, DOC_EDITOR_MODE_POLICY),
    [blocks, preferredMode]
  );

  const toggleEditorMode = useCallback(() => {
    if (modeResolution.forcedReason === 'custom_blocks') return;
    setEditorMode(modeResolution.effectiveMode === 'markdown' ? 'blocks' : 'markdown');
  }, [modeResolution.effectiveMode, modeResolution.forcedReason, setEditorMode]);

  // Keyboard zoom: Ctrl+= / Ctrl+- / Ctrl+0 (focus-scoped when embedded in compact mode)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const root = rootContainerRef.current;
      if (!root) return;
      if (compact && !root.contains(document.activeElement)) return;
      // Do not hijack zoom keys if a modal dialog outside the editor is focused
      const active = document.activeElement as HTMLElement | null;
      if (active && !root.contains(active) && active.closest('[role="dialog"]')) return;

      if (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd') {
        e.preventDefault();
        zoomIn();
      } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        zoomOut();
      } else if (e.key === '0' || e.code === 'Numpad0') {
        e.preventDefault();
        resetZoom();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compact, rootContainerRef, zoomIn, zoomOut, resetZoom]);

  // Mouse wheel zoom: Ctrl+Wheel over the document canvas only
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (compact && !rootContainerRef.current?.contains(e.target as Node | null)) return;
      if (e.deltaY === 0) return;
      e.preventDefault();
      if (e.deltaY < 0) zoomIn();
      else zoomOut();
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [canvasRef, compact, rootContainerRef, zoomIn, zoomOut]);

  return {
    zoom,
    zoomLabel: formatZoomPercent(zoom),
    canZoomIn: zoom < DOC_EDITOR_ZOOM_POLICY.max,
    canZoomOut: zoom > DOC_EDITOR_ZOOM_POLICY.min,
    zoomIn,
    zoomOut,
    resetZoom,
    widthMode: compact ? 'full' : widthMode,
    toggleWidth,
    preferredMode,
    effectiveMode: modeResolution.effectiveMode,
    forcedModeReason: modeResolution.forcedReason,
    unsupportedCustomTypes: modeResolution.unsupportedTypes,
    toggleEditorMode,
    setEditorMode,
  };
}
