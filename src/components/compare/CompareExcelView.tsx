import React, { useEffect, useRef, useState } from 'react';
import jsPreviewExcel, { type JsExcelPreview } from '@js-preview/excel';
import '@js-preview/excel/lib/index.css';
import type { CompareTabularSheet, SearchMatchItem } from '../../types/compare.ts';
import { CompareTabularView } from './CompareTabularView.tsx';

export type ExcelViewMode = 'native' | 'search_grid';

interface CompareExcelViewProps {
  paneId: string;
  xlsxBytes?: Uint8Array;
  sheets: CompareTabularSheet[];
  isIndexed?: boolean;
  viewMode?: ExcelViewMode;
  activeSheetIndex: number;
  onSelectSheet: (idx: number) => void;
  searchMatches: SearchMatchItem[];
  activeSearchQuery: string;
}

export const CompareExcelView: React.FC<CompareExcelViewProps> = ({
  paneId,
  xlsxBytes,
  sheets,
  isIndexed = true,
  viewMode = 'native',
  activeSheetIndex,
  onSelectSheet,
  searchMatches,
  activeSearchQuery,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<JsExcelPreview | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);

  useEffect(() => {
    setNativeError(null);
  }, [viewMode, xlsxBytes]);

  const effectiveFallback = !xlsxBytes || Boolean(nativeError) || viewMode === 'search_grid';

  useEffect(() => {
    if (effectiveFallback || !xlsxBytes || !hostRef.current) return;
    let active = true;
    const container = hostRef.current;
    let runHost: HTMLDivElement | null = null;
    let previewer: JsExcelPreview | null = null;
    let inflightPreview: Promise<void> | null = null;

    // Isolate each async mount into its own child element so deferred cleanup never clobbers the next file's DOM.
    const mountTimer = setTimeout(() => {
      if (!active || !hostRef.current) return;
      container.innerHTML = '';
      runHost = document.createElement('div');
      runHost.className = 'w-full h-full';
      container.appendChild(runHost);
      try {
        previewer = jsPreviewExcel.init(runHost, {
          minColLength: 8,
          minRowLength: 24,
          showContextmenu: false,
        });
        instanceRef.current = previewer;
        const copy = new Uint8Array(xlsxBytes);
        inflightPreview = previewer
          .preview(copy.buffer)
          .then(() => undefined)
          .catch((err) => {
            if (active) {
              setNativeError(err instanceof Error ? err.message : String(err));
            }
          });
      } catch (err) {
        if (active) {
          setNativeError(err instanceof Error ? err.message : String(err));
        }
      }
    }, 0);

    return () => {
      active = false;
      clearTimeout(mountTimer);
      const targetPreviewer = previewer ?? instanceRef.current;
      const ownedHost = runHost;
      instanceRef.current = null;
      const dispose = () => {
        try {
          targetPreviewer?.destroy();
        } catch {
          // ignore cleanup error
        }
        ownedHost?.remove();
      };
      if (inflightPreview) {
        void inflightPreview.finally(dispose);
      } else {
        dispose();
      }
    };
  }, [viewMode, xlsxBytes, effectiveFallback]);

  return (
    <div className="flex flex-col h-full min-h-0" data-testid={`compare-excel-viewer-${paneId}`}>
      {effectiveFallback ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          {!isIndexed && sheets.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-fg-muted">
              正在按需构建表格检索与 Diff 索引...
            </div>
          ) : (
            <CompareTabularView
              sheets={sheets}
              activeSheetIndex={activeSheetIndex}
              onSelectSheet={onSelectSheet}
              searchMatches={searchMatches}
              activeSearchQuery={activeSearchQuery}
            />
          )}
        </div>
      ) : (
        <div
          ref={hostRef}
          className="flex-1 min-h-0 w-full overflow-hidden vk-excel-preview-host"
        />
      )}
    </div>
  );
};
