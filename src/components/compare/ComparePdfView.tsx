import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, FileWarning } from 'lucide-react';
import type { ComparePdfPageText, SearchMatchItem } from '../../types/compare.ts';

interface ComparePdfViewProps {
  binaryData: Uint8Array;
  pdfPages: ComparePdfPageText[];
  isScannedPdf?: boolean;
  zoomPercent: number;
  activePageNumber: number;
  onChangePageNumber: (page: number) => void;
  searchMatches: SearchMatchItem[];
  activeSearchQuery: string;
}

function highlightTextLayerSpans(container: HTMLElement, query: string): void {
  container.querySelectorAll('span').forEach((span) => {
    span.classList.remove('vk-pdf-text-hit');
  });
  const kw = query.trim().toLowerCase();
  if (!kw) return;
  container.querySelectorAll('span').forEach((span) => {
    if ((span.textContent || '').toLowerCase().includes(kw)) {
      span.classList.add('vk-pdf-text-hit');
    }
  });
}

const PdfCanvasPage: React.FC<{
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  isHighlighted: boolean;
  searchQuery: string;
}> = ({ pdfDoc, pageNumber, scale, isHighlighted, searchQuery }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let textLayerTask: pdfjsLib.TextLayer | null = null;

    const renderPage = async () => {
      const canvas = canvasRef.current;
      const textLayerEl = textLayerRef.current;
      if (!canvas) return;
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);

        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${cssW}px`;
        canvas.style.height = `${cssH}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, canvas, viewport });
        await renderTask.promise;
        if (cancelled) return;

        if (textLayerEl) {
          textLayerEl.innerHTML = '';
          textLayerEl.style.width = `${cssW}px`;
          textLayerEl.style.height = `${cssH}px`;
          textLayerEl.style.setProperty('--scale-factor', String(scale));
          textLayerEl.style.setProperty('--total-scale-factor', String(scale));

          const textContent = await page.getTextContent();
          if (cancelled) return;
          textLayerTask = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textLayerEl,
            viewport,
          });
          await textLayerTask.render();
          if (!cancelled && searchQuery.trim()) {
            highlightTextLayerSpans(textLayerEl, searchQuery);
          }
        }
        if (!cancelled) setRendered(true);
      } catch {
        // ignore cancelled render during zoom/page switch
      }
    };

    const el = hostRef.current;
    if (el && typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            void renderPage();
            observer.disconnect();
          }
        },
        { rootMargin: '300px 0px' }
      );
      observer.observe(el);
      return () => {
        cancelled = true;
        observer.disconnect();
        renderTask?.cancel();
        textLayerTask?.cancel();
      };
    }

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayerTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale, searchQuery]);

  useEffect(() => {
    if (!rendered || !textLayerRef.current) return;
    highlightTextLayerSpans(textLayerRef.current, searchQuery);
  }, [rendered, searchQuery]);

  return (
    <div
      ref={hostRef}
      data-pdf-page={pageNumber}
      className={`mx-auto w-fit rounded-control border bg-white p-1 shadow-vk-2 transition-all ${
        isHighlighted ? 'border-brand-primary ring-2 ring-brand-primary/30' : 'border-border-subtle'
      }`}
    >
      <div className="text-ui-2xs font-mono text-slate-500 px-1 pb-1 flex items-center justify-between">
        <span>第 {pageNumber} 页</span>
        {!rendered && <span>渲染中...</span>}
      </div>
      <div className="relative overflow-hidden select-text">
        <canvas ref={canvasRef} className="block" />
        <div ref={textLayerRef} className="textLayer" />
      </div>
    </div>
  );
};

export const ComparePdfView: React.FC<ComparePdfViewProps> = ({
  binaryData,
  pdfPages,
  isScannedPdf,
  zoomPercent,
  activePageNumber,
  onChangePageNumber,
  searchMatches,
  activeSearchQuery,
}) => {
  const [pdfProxy, setPdfProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [viewMode, setViewMode] = useState<'canvas' | 'text'>('canvas');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const copy = new Uint8Array(binaryData);
    const loadingTask = pdfjsLib.getDocument({ data: copy });

    loadingTask.promise
      .then((doc) => {
        if (!active) {
          void loadingTask.destroy();
          return;
        }
        setPdfProxy(doc);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : String(err));
        }
      });

    return () => {
      active = false;
      setPdfProxy(null);
      void loadingTask.destroy();
    };
  }, [binaryData]);

  const totalPages = pdfPages.length || pdfProxy?.numPages || 0;
  const highlightedPages = new Set(
    searchMatches.map((m) => m.pageNumber).filter((p): p is number => typeof p === 'number')
  );
  const scale = (zoomPercent / 100) * 1.18;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 py-1.5 border-b border-border-subtle flex items-center justify-between gap-2 text-ui-xs shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={activePageNumber <= 1}
            onClick={() => onChangePageNumber(Math.max(1, activePageNumber - 1))}
            className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35"
            aria-label="上一页"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-fg-secondary tabular-nums">
            {totalPages > 0 ? `${Math.min(activePageNumber, totalPages)} / ${totalPages} 页` : '0 页'}
          </span>
          <button
            type="button"
            disabled={activePageNumber >= totalPages}
            onClick={() => onChangePageNumber(Math.min(totalPages, activePageNumber + 1))}
            className="h-6 w-6 flex items-center justify-center rounded-control vk-btn-ghost disabled:opacity-35"
            aria-label="下一页"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-control vk-seg-track p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('canvas')}
            className={`h-5 px-2 rounded text-ui-2xs ${
              viewMode === 'canvas' ? 'vk-seg-active text-fg-primary' : 'text-fg-muted'
            }`}
          >
            原貌分页
          </button>
          <button
            type="button"
            onClick={() => setViewMode('text')}
            className={`h-5 px-2 rounded text-ui-2xs ${
              viewMode === 'text' ? 'vk-seg-active text-fg-primary' : 'text-fg-muted'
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

      {viewMode === 'canvas' ? (
        <div className="flex-1 overflow-auto p-3 space-y-3 min-h-0 vk-pdf-stage-bg">
          {pdfProxy &&
            Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
              <PdfCanvasPage
                key={pageNum}
                pdfDoc={pdfProxy}
                pageNumber={pageNum}
                scale={scale}
                isHighlighted={highlightedPages.has(pageNum)}
                searchQuery={activeSearchQuery}
              />
            ))}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
          {pdfPages.map((pg) => {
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
          })}
        </div>
      )}
    </div>
  );
};
