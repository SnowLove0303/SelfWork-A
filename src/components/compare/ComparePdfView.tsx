import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  EventBus,
  PDFFindController,
  PDFLinkService,
  PDFViewer,
} from 'pdfjs-dist/web/pdf_viewer.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';
import { ChevronLeft, ChevronRight, FileWarning } from 'lucide-react';
import type { CompareFileRef, ComparePdfPageText, SearchMatchItem } from '../../types/compare.ts';
import { readCompareFileBytes } from '../../services/compareBridge.ts';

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
  activePageNumber: number;
  onChangePageNumber: (page: number) => void;
  searchMatches: SearchMatchItem[];
  activeSearchQuery: string;
  onRequestIndex?: () => void;
  onScrollRatioChange?: (paneId: string, ratio: number) => void;
  registerScrollContainer?: (paneId: string, el: HTMLDivElement | null) => void;
}

type PdfViewEngineMode = 'native' | 'pdfjs' | 'text';

function supportsNativePdfPlugin(): boolean {
  if (typeof navigator === 'undefined') return false;
  return navigator.pdfViewerEnabled !== false;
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
  activePageNumber,
  onChangePageNumber,
  searchMatches,
  activeSearchQuery,
  onRequestIndex,
  onScrollRatioChange,
  registerScrollContainer,
}) => {
  const nativeSupported = supportsNativePdfPlugin();
  const [userMode, setUserMode] = useState<PdfViewEngineMode>('pdfjs');
  const [numPages, setNumPages] = useState<number>(pdfPages.length);
  const [error, setError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewerElRef = useRef<HTMLDivElement>(null);
  const eventBusRef = useRef<EventBus | null>(null);
  const pdfViewerRef = useRef<PDFViewer | null>(null);

  // Switch automatically to Mozilla official PDFViewer when cross-pane global search highlights are needed
  const effectiveMode: PdfViewEngineMode =
    userMode === 'text'
      ? 'text'
      : activeSearchQuery.trim().length > 0
      ? 'pdfjs'
      : userMode === 'native' && !nativeSupported
      ? 'pdfjs'
      : userMode;

  const blobUrl = useMemo(() => {
    if (streamUrl || !binaryData || effectiveMode !== 'native') return '';
    const copy = new Uint8Array(binaryData);
    return URL.createObjectURL(new Blob([copy], { type: 'application/pdf' }));
  }, [streamUrl, binaryData, effectiveMode]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  const nativeIframeSrc = useMemo(() => {
    const base = streamUrl || blobUrl;
    if (!base) return '';
    const pageFrag = Math.max(1, activePageNumber);
    return `${base}#page=${pageFrag}&zoom=${zoomPercent}`;
  }, [streamUrl, blobUrl, activePageNumber, zoomPercent]);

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
    });
    linkService.setViewer(pdfViewer);

    eventBusRef.current = eventBus;
    pdfViewerRef.current = pdfViewer;

    const onPagesInit = () => {
      pdfViewer.currentScaleValue = String(zoomPercent / 100);
      if (activePageNumber > 1 && activePageNumber <= (pdfViewer.pagesCount || 1)) {
        pdfViewer.currentPageNumber = activePageNumber;
      }
      if (activeSearchQuery.trim()) {
        eventBus.dispatch('find', {
          type: '',
          query: activeSearchQuery.trim(),
          caseSensitive: false,
          entireWord: false,
          findPrevious: false,
          highlightAll: true,
          phraseSearch: true,
        });
      }
    };

    const onPageChanging = (evt: { pageNumber?: number }) => {
      if (evt.pageNumber && evt.pageNumber !== activePageNumber) {
        onChangePageNumber(evt.pageNumber);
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
            setNumPages(pdfDoc.numPages);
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
        setNumPages(pdfDoc.numPages);
        linkService.setDocument(pdfDoc);
        pdfViewer.setDocument(pdfDoc);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    void openDocument();

    return () => {
      active = false;
      registerScrollContainer?.(paneId, null);
      eventBusRef.current = null;
      pdfViewerRef.current = null;
      void loadingTask?.destroy();
    };
    // Mount PDFViewer when mode or source asset changes; zoom/search updates flow via separate effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveMode, streamUrl, binaryData, paneId]);

  // Live sync zoom changes into official PDFViewer
  useEffect(() => {
    if (effectiveMode !== 'pdfjs' || !pdfViewerRef.current) return;
    if (pdfViewerRef.current.pagesCount > 0) {
      pdfViewerRef.current.currentScaleValue = String(zoomPercent / 100);
    }
  }, [effectiveMode, zoomPercent]);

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

  const totalPages = numPages || pdfPages.length || 0;
  const highlightedPages = new Set(
    searchMatches.map((m) => m.pageNumber).filter((p): p is number => typeof p === 'number')
  );

  const stepPage = (targetPage: number) => {
    onChangePageNumber(targetPage);
    if (effectiveMode === 'pdfjs' && pdfViewerRef.current) {
      pdfViewerRef.current.currentPageNumber = targetPage;
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0" data-testid={`compare-pdf-viewer-${paneId}`}>
      <div className="px-3 py-1 border-b border-border-subtle flex items-center justify-between gap-2 text-ui-xs shrink-0">
        <div className="flex items-center gap-1.5">
          {effectiveMode !== 'native' && totalPages > 0 ? (
            <>
              <button
                type="button"
                disabled={activePageNumber <= 1}
                onClick={() => stepPage(Math.max(1, activePageNumber - 1))}
                className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35"
                aria-label="上一页"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-fg-secondary tabular-nums">
                {Math.min(activePageNumber, totalPages)} / {totalPages} 页
              </span>
              <button
                type="button"
                disabled={activePageNumber >= totalPages}
                onClick={() => stepPage(Math.min(totalPages, activePageNumber + 1))}
                className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35"
                aria-label="下一页"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <span className="text-ui-2xs text-fg-muted">
              {effectiveMode === 'native' ? '原生 PDFium 硬件直出（内置缩放/目录/Ctrl+F）' : '开源 PDF.js'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-control vk-track p-0.5 shrink-0">
          {nativeSupported && (
            <button
              type="button"
              data-testid={`compare-pdf-mode-native-${paneId}`}
              onClick={() => setUserMode('native')}
              className={`h-5 px-2 rounded text-ui-2xs ${
                effectiveMode === 'native' ? 'vk-seg-active text-fg-primary font-medium' : 'text-fg-muted'
              }`}
            >
              原生极速
            </button>
          )}
          <button
            type="button"
            data-testid={`compare-pdf-mode-pdfjs-${paneId}`}
            onClick={() => setUserMode('pdfjs')}
            className={`h-5 px-2 rounded text-ui-2xs ${
              effectiveMode === 'pdfjs' ? 'vk-seg-active text-fg-primary font-medium' : 'text-fg-muted'
            }`}
          >
            开源 PDF.js
          </button>
          <button
            type="button"
            data-testid={`compare-pdf-mode-text-${paneId}`}
            onClick={() => {
              setUserMode('text');
              if (!isIndexed) onRequestIndex?.();
            }}
            className={`h-5 px-2 rounded text-ui-2xs ${
              effectiveMode === 'text' ? 'vk-seg-active text-fg-primary font-medium' : 'text-fg-muted'
            }`}
          >
            抽取文本
          </button>
        </div>
      </div>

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
            className="absolute inset-0 overflow-auto"
          >
            <div ref={viewerElRef} className="pdfViewer" />
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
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
