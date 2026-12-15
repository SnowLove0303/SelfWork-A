import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from 'pdfjs-dist/web/pdf_viewer.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';
import { FileWarning } from 'lucide-react';
import type {
  CompareFileRef,
  ComparePdfPageText,
  CompareZoomMode,
  SearchMatchItem,
} from '../../types/compare.ts';
import { COMPARE_ZOOM_POLICY } from './formatRegistry.ts';
import {
  clampZoomPercent,
  normalizeZoomMode,
  resolveEffectiveZoomPercent,
} from '../../utils/compareZoomEngine.ts';
import { readCompareFileBytes } from '../../services/compareBridge.ts';

export type PdfViewEngineMode = 'native' | 'pdfjs' | 'text';

export function supportsNativePdfPlugin(): boolean {
  if (typeof navigator === 'undefined') return false;
  return navigator.pdfViewerEnabled !== false;
}

function applyPdfViewerScale(
  viewer: PDFViewer,
  containerEl: HTMLDivElement | null,
  zoomMode: CompareZoomMode | undefined,
  zoomPercent: number,
  onFittedPercentChange?: (fittedPercent: number) => void
): void {
  const mode = normalizeZoomMode(zoomMode);
  if (mode === 'fit_width') {
    if (containerEl && containerEl.clientWidth <= 48) return;
    viewer.currentScaleValue = 'page-width';
    const rawPercent = Math.round((viewer.currentScale || 1) * 100);
    const boundedFit = resolveEffectiveZoomPercent(
      { zoomMode: 'fit_width', zoomPercent: 100 },
      rawPercent,
      COMPARE_ZOOM_POLICY
    );
    if (rawPercent > boundedFit) {
      viewer.currentScaleValue = String(boundedFit / 100);
    }
    onFittedPercentChange?.(boundedFit);
  } else {
    viewer.currentScaleValue = String(clampZoomPercent(zoomPercent, COMPARE_ZOOM_POLICY) / 100);
  }
}

interface ComparePdfViewProps {
  paneId: string;
  fileRef?: CompareFileRef;
  title?: string;
  streamUrl?: string;
  binaryData?: Uint8Array;
  pdfPages: ComparePdfPageText[];
  isScannedPdf?: boolean;
  isIndexed?: boolean;
  zoomPercent: number;
  zoomMode?: CompareZoomMode;
  onFittedPercentChange?: (fittedPercent: number) => void;
  activePageNumber: number;
  onChangePageNumber: (page: number) => void;
  viewMode?: PdfViewEngineMode;
  onTotalPagesChange?: (totalPages: number) => void;
  searchMatches: SearchMatchItem[];
  activeSearchQuery: string;
  onRequestIndex?: () => void;
  onScrollRatioChange?: (paneId: string, ratio: number) => void;
  registerScrollContainer?: (paneId: string, el: HTMLDivElement | null) => void;
}

export const ComparePdfView: React.FC<ComparePdfViewProps> = ({
  paneId,
  fileRef,
  title = 'PDF 预览',
  streamUrl,
  binaryData,
  pdfPages,
  isScannedPdf,
  isIndexed,
  zoomPercent,
  zoomMode = 'fit_width',
  onFittedPercentChange,
  activePageNumber,
  onChangePageNumber,
  viewMode = 'pdfjs',
  onTotalPagesChange,
  searchMatches,
  activeSearchQuery,
  onRequestIndex,
  onScrollRatioChange,
  registerScrollContainer,
}) => {
  const nativeSupported = supportsNativePdfPlugin();
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewerElRef = useRef<HTMLDivElement>(null);
  const eventBusRef = useRef<EventBus | null>(null);
  const pdfViewerRef = useRef<PDFViewer | null>(null);
  const activePageNumberRef = useRef(activePageNumber);
  activePageNumberRef.current = activePageNumber;
  const onChangePageNumberRef = useRef(onChangePageNumber);
  onChangePageNumberRef.current = onChangePageNumber;
  const zoomPercentRef = useRef(zoomPercent);
  zoomPercentRef.current = zoomPercent;
  const zoomModeRef = useRef(zoomMode);
  zoomModeRef.current = zoomMode;
  const onFittedPercentChangeRef = useRef(onFittedPercentChange);
  onFittedPercentChangeRef.current = onFittedPercentChange;
  const activeSearchQueryRef = useRef(activeSearchQuery);
  activeSearchQueryRef.current = activeSearchQuery;
  const onTotalPagesChangeRef = useRef(onTotalPagesChange);
  onTotalPagesChangeRef.current = onTotalPagesChange;

  // Switch automatically to Mozilla official PDFViewer when cross-pane global search highlights are needed
  const effectiveMode: PdfViewEngineMode =
    viewMode === 'text'
      ? 'text'
      : activeSearchQuery.trim().length > 0
      ? 'pdfjs'
      : viewMode === 'native' && !nativeSupported
      ? 'pdfjs'
      : viewMode;

  const blobUrl = useMemo(() => {
    if (streamUrl || !binaryData || effectiveMode !== 'native') return '';
    const copy = new Uint8Array(binaryData);
    return URL.createObjectURL(new Blob([copy], { type: 'application/pdf' }));
  }, [streamUrl, binaryData, effectiveMode]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        const timer = setTimeout(() => URL.revokeObjectURL(blobUrl), 250);
        void timer;
      }
    };
  }, [blobUrl]);

  const nativeIframeSrc = useMemo(() => {
    const base = streamUrl || blobUrl;
    if (!base) return '';
    const pageFrag = Math.max(1, activePageNumber);
    const zoomFrag =
      normalizeZoomMode(zoomMode) === 'fit_width'
        ? 'page-width'
        : String(clampZoomPercent(zoomPercent, COMPARE_ZOOM_POLICY));
    return `${base}#page=${pageFrag}&zoom=${zoomFrag}`;
  }, [streamUrl, blobUrl, activePageNumber, zoomMode, zoomPercent]);

  useEffect(() => {
    if (effectiveMode === 'text') {
      registerScrollContainer?.(paneId, containerRef.current);
      if (!isIndexed) {
        onRequestIndex?.();
      }
      return () => registerScrollContainer?.(paneId, null);
    }
    if (effectiveMode !== 'pdfjs') {
      registerScrollContainer?.(paneId, null);
      return;
    }

    const containerEl = containerRef.current;
    const viewerEl = viewerElRef.current;
    if (!containerEl || !viewerEl) return;
    registerScrollContainer?.(paneId, containerEl);

    let active = true;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    const viewerAbort = new AbortController();
    viewerEl.innerHTML = '';

    const eventBus = new EventBus();
    const linkService = new PDFLinkService({ eventBus });
    const findController = new PDFFindController({ eventBus, linkService });
    const pdfViewer = new PDFViewer({
      container: containerEl,
      viewer: viewerEl,
      eventBus,
      linkService,
      findController,
      abortSignal: viewerAbort.signal,
    } as ConstructorParameters<typeof PDFViewer>[0]);
    linkService.setViewer(pdfViewer);

    eventBusRef.current = eventBus;
    pdfViewerRef.current = pdfViewer;

    const onPagesInit = () => {
      if (!active) return;
      applyPdfViewerScale(
        pdfViewer,
        containerRef.current,
        zoomModeRef.current,
        zoomPercentRef.current,
        onFittedPercentChangeRef.current
      );
      const curPage = activePageNumberRef.current;
      if (curPage > 1 && curPage <= (pdfViewer.pagesCount || 1)) {
        pdfViewer.currentPageNumber = curPage;
      }
      const curQuery = activeSearchQueryRef.current.trim();
      if (curQuery) {
        eventBus.dispatch('find', {
          type: '',
          query: curQuery,
          caseSensitive: false,
          entireWord: false,
          findPrevious: false,
          highlightAll: true,
          phraseSearch: true,
        });
      }
    };

    const onPageChanging = (evt: { pageNumber?: number }) => {
      if (!active) return;
      if (evt.pageNumber && evt.pageNumber !== activePageNumberRef.current) {
        onChangePageNumberRef.current(evt.pageNumber);
      }
    };

    eventBus.on('pagesinit', onPagesInit);
    eventBus.on('pagechanging', onPageChanging);

    const openDocument = async () => {
      try {
        if (binaryData && binaryData.byteLength > 0) {
          loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(binaryData) });
        } else if (streamUrl) {
          try {
            loadingTask = pdfjsLib.getDocument({
              url: streamUrl,
              rangeChunkSize: 65536,
            });
            const pdfDoc = await loadingTask.promise;
            if (!active) {
              await loadingTask.destroy();
              return;
            }
            setError(null);
            onTotalPagesChangeRef.current?.(pdfDoc.numPages);
            linkService.setDocument(pdfDoc);
            pdfViewer.setDocument(pdfDoc);
            return;
          } catch (streamErr) {
            void loadingTask?.destroy();
            if (!fileRef) throw streamErr;
            const { bytes } = await readCompareFileBytes(fileRef);
            if (!active) return;
            loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(bytes) });
          }
        } else if (fileRef) {
          const { bytes } = await readCompareFileBytes(fileRef);
          if (!active) return;
          loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(bytes) });
        } else {
          return;
        }
        const pdfDoc = await loadingTask.promise;
        if (!active) {
          await loadingTask.destroy();
          return;
        }
        setError(null);
        onTotalPagesChangeRef.current?.(pdfDoc.numPages);
        linkService.setDocument(pdfDoc);
        pdfViewer.setDocument(pdfDoc);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    const mountTimer = setTimeout(() => {
      if (active && !viewerAbort.signal.aborted) {
        void openDocument();
      }
    }, 0);

    return () => {
      active = false;
      clearTimeout(mountTimer);
      viewerAbort.abort();
      eventBus.off('pagesinit', onPagesInit);
      eventBus.off('pagechanging', onPageChanging);
      registerScrollContainer?.(paneId, null);
      eventBusRef.current = null;
      pdfViewerRef.current = null;
      void loadingTask?.destroy().catch(() => undefined);
    };
    // Mount PDFViewer when mode or source asset changes; zoom/search updates flow via separate effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveMode, streamUrl, binaryData, paneId]);

  // Live sync zoom & container width (auto fit-width when zoomMode === 'fit_width') into official PDFViewer
  useEffect(() => {
    if (effectiveMode !== 'pdfjs') return;
    const mode = normalizeZoomMode(zoomMode);
    const applyScale = () => {
      const viewer = pdfViewerRef.current;
      if (!viewer || viewer.pagesCount <= 0) return;
      applyPdfViewerScale(
        viewer,
        containerRef.current,
        mode,
        zoomPercent,
        onFittedPercentChangeRef.current
      );
    };
    applyScale();

    if (mode !== 'fit_width' || !containerRef.current || typeof ResizeObserver === 'undefined') {
      return;
    }
    let rafId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(applyScale);
    });
    ro.observe(containerRef.current);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [effectiveMode, zoomMode, zoomPercent]);

  // Live sync Global Search highlights via Mozilla PDFFindController
  useEffect(() => {
    if (effectiveMode !== 'pdfjs' || !eventBusRef.current) return;
    const q = activeSearchQuery.trim();
    eventBusRef.current.dispatch('find', {
      type: '',
      query: q,
      caseSensitive: false,
      entireWord: false,
      findPrevious: false,
      highlightAll: Boolean(q),
      phraseSearch: true,
    });
  }, [effectiveMode, activeSearchQuery]);

  // Live sync page navigation triggered from parent header
  useEffect(() => {
    const viewer = pdfViewerRef.current;
    if (effectiveMode !== 'pdfjs' || !viewer || viewer.pagesCount <= 0) return;
    const clamped = Math.max(1, Math.min(viewer.pagesCount, activePageNumber));
    if (viewer.currentPageNumber !== clamped) {
      viewer.currentPageNumber = clamped;
    }
  }, [effectiveMode, activePageNumber]);

  const highlightedPages = new Set(
    searchMatches.map((m) => m.pageNumber).filter((p): p is number => typeof p === 'number')
  );

  return (
    <div className="flex flex-col h-full min-h-0" data-testid={`compare-pdf-viewer-${paneId}`}>

      {isScannedPdf && (
        <div className="mx-3 mt-2 px-2.5 py-1.5 rounded-control border border-intent-warning/30 bg-intent-warning/10 text-ui-xs text-intent-warning-fg flex items-center gap-2 shrink-0">
          <FileWarning className="w-3.5 h-3.5 shrink-0" />
          <span>纯图像扫描 PDF（无文本层），支持视觉并排对照，已自动屏蔽文字差异计算。</span>
        </div>
      )}

      {error && (
        <div className="m-3 p-3 rounded-control border border-intent-danger/30 bg-intent-danger/10 text-xs text-intent-danger-fg">
          PDF 渲染失败：{error}
        </div>
      )}

      {effectiveMode === 'native' && nativeIframeSrc ? (
        <div className="flex-1 min-h-0 relative bg-canvas-inset">
          <iframe
            data-testid={`compare-pdf-native-frame-${paneId}`}
            src={nativeIframeSrc}
            title={title}
            className="w-full h-full border-0 block"
          />
        </div>
      ) : effectiveMode === 'pdfjs' ? (
        <div className="flex-1 min-h-0 relative vk-pdf-stage-bg">
          <div
            ref={containerRef}
            onScroll={() => {
              const el = containerRef.current;
              if (!el || !onScrollRatioChange) return;
              const max = Math.max(1, el.scrollHeight - el.clientHeight);
              onScrollRatioChange(paneId, el.scrollTop / max);
            }}
            className="absolute inset-0 overflow-auto vk-compare-scroll"
          >
            <div ref={viewerElRef} className="pdfViewer" />
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="flex-1 overflow-auto vk-compare-scroll p-3 space-y-2 min-h-0">
          {!isIndexed ? (
            <div className="py-10 text-center text-xs text-fg-muted">
              正在按需提取 PDF 文本层...
            </div>
          ) : pdfPages.length === 0 ? (
            <div className="py-10 text-center text-xs text-fg-muted">
              未检测到可提取文本层
            </div>
          ) : (
            pdfPages.map((pg) => {
              const hasHit = highlightedPages.has(pg.pageNumber);
              return (
                <div
                  key={pg.pageNumber}
                  className={`p-2.5 rounded-control border ${
                    hasHit
                      ? 'border-brand-primary bg-brand-primary/10'
                      : 'border-border-subtle bg-canvas-elevated/40'
                  }`}
                >
                  <div className="text-ui-2xs font-mono text-fg-muted mb-1 flex items-center justify-between">
                    <span>第 {pg.pageNumber} 页</span>
                    {activeSearchQuery && hasHit && (
                      <span className="text-brand-sky">含检索命中</span>
                    )}
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-fg-primary leading-relaxed">
                    {pg.text || '（本页无可提取文本）'}
                  </pre>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
