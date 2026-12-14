import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  attachNativePreviewSlot,
  detachNativePreviewSlot,
  resizeNativePreviewSlot,
  type NativePreviewRect,
} from '../../services/compareBridge.ts';

interface CompareNativePreviewSlotProps {
  paneId: string;
  filePath: string;
  handlerName?: string;
  suspended: boolean;
  onAttachFailed: (reason: string) => void;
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
    attachedRef.current = false;
    setAttaching(true);

    const startAttach = () => {
      if (!active || !slotRef.current) return;
      const rect = measurePhysicalRect(slotRef.current);
      if (rect.width < 16 || rect.height < 16) {
        mountRafId = requestAnimationFrame(startAttach);
        return;
      }

      void attachNativePreviewSlot(paneId, filePath, rect, !suspendedRef.current)
        .then((res) => {
          if (!active) {
            if (res.attached) void detachNativePreviewSlot(paneId);
            return;
          }
          setAttaching(false);
          if (!res.attached) {
            onAttachFailedRef.current(res.reason || '原生预览器挂载失败');
            return;
          }
          attachedRef.current = true;
          if (slotRef.current) {
            const latest = measurePhysicalRect(slotRef.current);
            void resizeNativePreviewSlot(paneId, latest, !suspendedRef.current);
          }
        })
        .catch((err) => {
          if (!active) return;
          setAttaching(false);
          onAttachFailedRef.current(err instanceof Error ? err.message : String(err));
        });
    };

    startAttach();

    const syncRect = () => {
      if (!active || !attachedRef.current || !slotRef.current) return;
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        if (!active || !slotRef.current) return;
        const nextRect = measurePhysicalRect(slotRef.current);
        void resizeNativePreviewSlot(paneId, nextRect, !suspendedRef.current);
      });
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncRect) : null;
    ro?.observe(el);
    window.addEventListener('resize', syncRect);

    return () => {
      active = false;
      attachedRef.current = false;
      if (mountRafId) cancelAnimationFrame(mountRafId);
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      ro?.disconnect();
      window.removeEventListener('resize', syncRect);
    };
  }, [paneId, filePath]);

  useEffect(() => {
    if (!attachedRef.current || !slotRef.current) return;
    const rect = measurePhysicalRect(slotRef.current);
    void resizeNativePreviewSlot(paneId, rect, !suspended);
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
