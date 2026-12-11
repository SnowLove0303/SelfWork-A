import React, { useEffect, useRef, useState } from 'react';
import jsPreviewExcel, { type JsExcelPreview } from '@js-preview/excel';
import '@js-preview/excel/lib/index.css';
import type { CompareTabularSheet, SearchMatchItem } from '../../types/compare.ts';
import { CompareTabularView } from './CompareTabularView.tsx';

interface CompareExcelViewProps {
  paneId: string;
  xlsxBytes?: Uint8Array;
  sheets: CompareTabularSheet[];
  isIndexed?: boolean;
  activeSheetIndex: number;
  onSelectSheet: (idx: number) => void;
  searchMatches: SearchMatchItem[];
  activeSearchQuery: string;
  onRequestIndex?: () => void;
}

export const CompareExcelView: React.FC<CompareExcelViewProps> = ({
  paneId,
  xlsxBytes,
  sheets,
  isIndexed = true,
  activeSheetIndex,
  onSelectSheet,
  searchMatches,
  activeSearchQuery,
  onRequestIndex,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<JsExcelPreview | null>(null);
  const [viewMode, setViewMode] = useState<'native' | 'search_grid'>('native');
  const [nativeError, setNativeError] = useState<string | null>(null);

  useEffect(() => {
    if (viewMode !== 'native' || !xlsxBytes || !hostRef.current) return;
    let active = true;
    setNativeError(null);

    const container = hostRef.current;
    container.innerHTML = '';

    try {
      const previewer = jsPreviewExcel.init(container, {
        minColLength: 8,
        minRowLength: 24,
        showContextmenu: false,
      });
      instanceRef.current = previewer;
      const copy = new Uint8Array(xlsxBytes);
      previewer
        .preview(copy.buffer)
        .catch((err) => {
          if (active) {
            setNativeError(err instanceof Error ? err.message : String(err));
          }
        });
    } catch (err) {
      setNativeError(err instanceof Error ? err.message : String(err));
    }

    return () => {
      active = false;
      try {
        instanceRef.current?.destroy();
      } catch {
        // ignore cleanup error
      }
      instanceRef.current = null;
      container.innerHTML = '';
    };
  }, [viewMode, xlsxBytes]);

  const effectiveFallback = !xlsxBytes || Boolean(nativeError) || viewMode === 'search_grid';

  return (
    <div className="flex flex-col h-full min-h-0" data-testid={`compare-excel-viewer-${paneId}`}>
      <div className="px-2.5 py-1 border-b border-border-subtle flex items-center justify-between gap-2 text-ui-xs shrink-0">
        <div className="flex items-center gap-1 rounded-control vk-seg-track p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('native')}
            disabled={!xlsxBytes}
            className={`h-5 px-2 rounded text-ui-2xs ${
              viewMode === 'native' && xlsxBytes && !nativeError
                ? 'vk-seg-active text-fg-primary font-medium'
                : 'text-fg-muted'
            }`}
          >
            原生工作簿
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode('search_grid');
              if (!isIndexed) onRequestIndex?.();
            }}
            className={`h-5 px-2 rounded text-ui-2xs ${
              effectiveFallback ? 'vk-seg-active text-fg-primary font-medium' : 'text-fg-muted'
            }`}
          >
            检索定位表
          </button>
        </div>

        {activeSearchQuery.trim() && (
          <span className="text-ui-2xs font-mono text-brand-sky tabular-nums">
            命中 {searchMatches.length} 处{viewMode === 'native' && searchMatches.length > 0 ? ' · 可切「检索定位表」查看高亮单元格' : ''}
          </span>
        )}
      </div>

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
