/**
 * Cohesive Hook for External Agent Live Sync & Viewport Control (`selfwork://mindmap-*` Tauri events).
 *
 * Guarantees:
 * - Cancels any pending debounced local save timer BEFORE applying incoming Agent state so stale
 *   local debounces can never overwrite an Agent's SQLite commit.
 * - Guards async `listen()` cleanup against unmount races (`if (!active) { unlisten(); return; }`).
 * - Pushes exactly 1 Undo checkpoint so `Ctrl+Z` reverts an entire external Agent transaction.
 */

import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import type {
  MindMapDocument,
  MindMapStorageData,
  MindMapViewMode,
} from '../../types/mindmap.ts';
import { loadMindMapStorage } from '../../services/db.ts';
import { normalizeDocumentSheets } from './catalogs.ts';

export interface ExternalViewCommandPayload {
  docId?: string;
  sheetId?: string;
  focusNodeId?: string;
  fitMap?: boolean;
  viewMode?: MindMapViewMode;
}

export interface ExternalUpdateEventPayload {
  revision?: number;
  docId?: string;
  actor?: string;
  summary?: string;
  viewCommand?: ExternalViewCommandPayload | null;
}

interface UseMindMapExternalSyncOptions {
  activeDocId: string | null;
  storageRef: MutableRefObject<MindMapStorageData>;
  saveTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  pendingSaveRef: MutableRefObject<boolean>;
  suppressNextSaveRef: MutableRefObject<boolean>;
  pendingFocusNodeIdRef: MutableRefObject<string | null>;
  pushUndoSnapshot: (doc: MindMapDocument) => void;
  setStorage: React.Dispatch<React.SetStateAction<MindMapStorageData>>;
  setStorageRevision: React.Dispatch<React.SetStateAction<number>>;
  setActiveDocId: React.Dispatch<React.SetStateAction<string | null>>;
  setCurrentView: React.Dispatch<React.SetStateAction<'partitions' | 'canvas'>>;
  setViewMode: React.Dispatch<React.SetStateAction<MindMapViewMode>>;
  setIoNotice: React.Dispatch<
    React.SetStateAction<{ kind: 'success' | 'error'; text: string; path?: string } | null>
  >;
  focusNodeInViewport: (nodeId: string) => void;
  handleFitToCanvas: () => void;
}

export function useMindMapExternalSync({
  activeDocId,
  storageRef,
  saveTimerRef,
  pendingSaveRef,
  suppressNextSaveRef,
  pendingFocusNodeIdRef,
  pushUndoSnapshot,
  setStorage,
  setStorageRevision,
  setActiveDocId,
  setCurrentView,
  setViewMode,
  setIoNotice,
  focusNodeInViewport,
  handleFitToCanvas,
}: UseMindMapExternalSyncOptions): void {
  useEffect(() => {
    let unlistenUpdate: (() => void) | null = null;
    let unlistenView: (() => void) | null = null;
    let active = true;

    const applyViewCommand = (cmd: ExternalViewCommandPayload) => {
      if (cmd.docId) {
        setActiveDocId(cmd.docId);
        setCurrentView('canvas');
      }
      if (cmd.docId && cmd.sheetId) {
        setStorage((prev) => ({
          ...prev,
          documents: prev.documents.map((d) => {
            if (d.id !== cmd.docId) return d;
            const norm = normalizeDocumentSheets(d);
            const hit = norm.sheets?.find((s) => s.id === cmd.sheetId);
            if (!hit) return d;
            return { ...norm, activeSheetId: hit.id, root: hit.root };
          }),
        }));
      }
      if (cmd.viewMode) setViewMode(cmd.viewMode);
      if (cmd.focusNodeId) {
        pendingFocusNodeIdRef.current = cmd.focusNodeId;
        setTimeout(() => {
          if (active) focusNodeInViewport(cmd.focusNodeId!);
        }, 80);
      } else if (cmd.fitMap) {
        setTimeout(() => {
          if (active) handleFitToCanvas();
        }, 100);
      }
    };

    (async () => {
      if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
        return;
      }
      const { listen } = await import('@tauri-apps/api/event');
      if (!active) return;

      const u1 = await listen<ExternalUpdateEventPayload>(
        'selfwork://mindmap-external-update',
        async (event) => {
          // Cancel any in-flight local debounced save so it cannot overwrite the Agent's commit
          if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
          }
          pendingSaveRef.current = false;

          const payload = event.payload ?? {};
          const prevDoc = storageRef.current.documents.find(
            (d) => d.id === (payload.docId || activeDocId),
          );
          if (prevDoc) {
            pushUndoSnapshot(normalizeDocumentSheets(prevDoc));
          }

          const latest = await loadMindMapStorage();
          if (!active) return;

          suppressNextSaveRef.current = true;
          setStorage(latest);
          if (typeof payload.revision === 'number') {
            setStorageRevision(payload.revision);
          }
          setIoNotice({
            kind: 'success',
            text: `Agent 实时更新：${payload.summary || payload.actor || '已同步'}（Ctrl+Z 可撤销）`,
          });
          if (payload.viewCommand) {
            applyViewCommand(payload.viewCommand);
          }
        },
      );
      if (!active) {
        u1();
        return;
      }
      unlistenUpdate = u1;

      const u2 = await listen<ExternalViewCommandPayload>(
        'selfwork://mindmap-view-command',
        (event) => {
          if (event.payload) applyViewCommand(event.payload);
        },
      );
      if (!active) {
        u2();
        return;
      }
      unlistenView = u2;
    })();

    return () => {
      active = false;
      unlistenUpdate?.();
      unlistenView?.();
    };
  }, [
    activeDocId,
    storageRef,
    saveTimerRef,
    pendingSaveRef,
    suppressNextSaveRef,
    pendingFocusNodeIdRef,
    pushUndoSnapshot,
    setStorage,
    setStorageRevision,
    setActiveDocId,
    setCurrentView,
    setViewMode,
    setIoNotice,
    focusNodeInViewport,
    handleFitToCanvas,
  ]);
}
