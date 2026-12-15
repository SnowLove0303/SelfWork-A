import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  attachNativePreviewSlot,
  detachNativePreviewSlot,
  resizeNativePreviewSlot,
  type NativePreviewRect,
} from '../../services/compareBridge.ts';
import { COMPARE_SWITCH_POLICY } from './formatRegistry.ts';

let globalNativeAttachSeq = 0;

function nextNativeAttachSeq(): number {
  globalNativeAttachSeq += 1;
  return globalNativeAttachSeq;
}

interface CompareNativePreviewSlotProps {
  paneId: string;
  filePath: string;
  handlerName?: string;
  suspended: boolean;
  onAttachFailed: (reason: string, timedOut?: boolean) => void;
}

function measurePhysicalRect(el: HTMLElement): NativePreviewRect {
  const r = el.getBoundingClientRect();
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return {
    x: Math.round(r.left * dpr),
    y: Math.round(r.top * dpr),
    width: Math.max(1, Math.round(r.width * dpr)),
    height: Math.max(1, Math.round(r.height * dpr)),
  };
}

export const CompareNativePreviewSlot: React.FC<CompareNativePreviewSlotProps> = ({
  paneId,
  filePath,
  handlerName = '系统原生预览器',
  suspended,
  onAttachFailed,
}) => {
  const slotRef = useRef<HTMLDivElement>(null);
  const suspendedRef = useRef(suspended);
  suspendedRef.current = suspended;
  const onAttachFailedRef = useRef(onAttachFailed);
  onAttachFailedRef.current = onAttachFailed;
  const attachedRef = useRef(false);
  const attachSeqRef = useRef<number>(0);
  const [attaching, setAttaching] = useState(true);

  useEffect(() => {
    return () => {
      void detachNativePreviewSlot(paneId);
    };
  }, [paneId]);

  useEffect(() => {
    const el = slotRef.current;
    if (!el) return;
    let active = true;
    let mountRafId = 0;
    let resizeRafId = 0;
    let settleTimerId: ReturnType<typeof setTimeout> | null = null;
    attachedRef.current = false;
    setAttaching(true);

    const startAttach = () => {
      if (!active || !slotRef.current) return;
      const rect = measurePhysicalRect(slotRef.current);
      if (rect.width < 16 || rect.height < 16) {
        mountRafId = requestAnimationFrame(startAttach);
        return;
      }

      const seq = nextNativeAttachSeq();
      attachSeqRef.current = seq;
      void attachNativePreviewSlot(
        paneId,
        filePath,
        rect,
        !suspendedRef.current,
        seq,
        COMPARE_SWITCH_POLICY.nativeAttachTimeoutMs
      )
        .then((res) => {
          if (!active || attachSeqRef.current !== seq) {
            if (res.attached) void detachNativePreviewSlot(paneId, seq);
            return;
          }
          setAttaching(false);
          if (!res.attached) {
            onAttachFailedRef.current(res.reason || '原生预览器挂载失败', res.timedOut);
            return;
          }
          attachedRef.current = true;
          if (slotRef.current) {
            const latest = measurePhysicalRect(slotRef.current);
            void resizeNativePreviewSlot(paneId, latest, !suspendedRef.current, seq);
          }
        })
        .catch((err) => {
          if (!active || attachSeqRef.current !== seq) return;
          setAttaching(false);
          onAttachFailedRef.current(err instanceof Error ? err.message : String(err));
        });
    };

    const settleMs = Math.max(0, COMPARE_SWITCH_POLICY.nativeAttachSettleMs);
    if (settleMs > 0) {
      settleTimerId = setTimeout(() => {
        settleTimerId = null;
        startAttach();
      }, settleMs);
    } else {
      startAttach();
    }

    const syncRect = () => {
      if (!active || !attachedRef.current || !slotRef.current) return;
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        if (!active || !slotRef.current) return;
        const nextRect = measurePhysicalRect(slotRef.current);
        void resizeNativePreviewSlot(paneId, nextRect, !suspendedRef.current, attachSeqRef.current);
      });
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncRect) : null;
    ro?.observe(el);
    window.addEventListener('resize', syncRect);

    return () => {
      active = false;
      attachedRef.current = false;
      if (settleTimerId !== null) clearTimeout(settleTimerId);
      if (mountRafId) cancelAnimationFrame(mountRafId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      ro?.disconnect();
      window.removeEventListener('resize', syncRect);
    };
  }, [paneId, filePath]);

  useEffect(() => {
    if (!attachedRef.current || !slotRef.current) return;
    const rect = measurePhysicalRect(slotRef.current);
    void resizeNativePreviewSlot(paneId, rect, !suspended, attachSeqRef.current || undefined);
  }, [paneId, suspended]);

  return (
    <div
      ref={slotRef}
      data-testid={`compare-native-preview-slot-${paneId}`}
      className="w-full h-full min-h-0 relative bg-canvas-inset flex items-center justify-center"
    >
      <div className="flex flex-col items-center gap-2 text-xs text-fg-muted select-none">
        {attaching ? (
          <>
            <RefreshCw className="w-4 h-4 animate-spin text-brand-sky" />
            <span>正在挂载 {handlerName}...</span>
          </>
        ) : suspended ? (
          <span>弹窗/找差面板展开中，已暂时避让原生预览视口</span>
        ) : null}
      </div>
    </div>
  );
};
