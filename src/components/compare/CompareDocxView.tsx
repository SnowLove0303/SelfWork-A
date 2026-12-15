import React, { useCallback, useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import type { CompareZoomMode } from '../../types/compare.ts';
import { COMPARE_ZOOM_POLICY } from './formatRegistry.ts';
import {
  computeFitWidthZoomPercent,
  resolveEffectiveZoomPercent,
} from '../../utils/compareZoomEngine.ts';

interface CompareDocxViewProps {
  paneId: string;
  binaryData: Uint8Array;
  zoomPercent: number;
  zoomMode?: CompareZoomMode;
  onFittedPercentChange?: (fittedPercent: number) => void;
  searchQuery: string;
  fallbackHtml?: string;
  onScrollRatioChange?: (paneId: string, ratio: number) => void;
  registerScrollContainer?: (paneId: string, el: HTMLDivElement | null) => void;
}

function applySearchHighlightToDom(root: HTMLElement, query: string): void {
  // Remove previous marks first
  root.querySelectorAll('mark.vk-docx-search-mark').forEach((mark) => {
    const parent = mark.parentNode;
    if (parent) {
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parent.normalize();
    }
  });

  const q = query.trim();
  if (!q) return;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const pTag = node.parentElement?.tagName;
    if (pTag === 'STYLE' || pTag === 'SCRIPT') continue;
    if (node.nodeValue && re.test(node.nodeValue)) {
      re.lastIndex = 0;
      textNodes.push(node as Text);
    }
  }

  for (const textNode of textNodes) {
    const parts = (textNode.nodeValue || '').split(re);
    const frag = document.createDocumentFragment();
    parts.forEach((part, idx) => {
      if (idx % 2 === 1) {
        const mark = document.createElement('mark');
        mark.className = 'vk-docx-search-mark';
        mark.textContent = part;
        frag.appendChild(mark);
      } else if (part) {
        frag.appendChild(document.createTextNode(part));
      }
    });
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

export const CompareDocxView: React.FC<CompareDocxViewProps> = ({
  paneId,
  binaryData,
  zoomPercent,
  zoomMode = 'fit_width',
  onFittedPercentChange,
  searchQuery,
  fallbackHtml,
  onScrollRatioChange,
  registerScrollContainer,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedReady, setRenderedReady] = useState(false);
  const [fittedPercent, setFittedPercent] = useState<number>(100);
  const onFittedPercentChangeRef = useRef(onFittedPercentChange);
  onFittedPercentChangeRef.current = onFittedPercentChange;

  const recomputeFitWidth = useCallback(() => {
    const scrollEl = scrollRef.current;
    const stageEl = stageRef.current;
    if (!scrollEl || !stageEl) return;
    const viewportWidth = scrollEl.clientWidth;
    if (viewportWidth <= 0) return;

    const sections = stageEl.querySelectorAll('section');
    let maxSectionWidth = 0;
    sections.forEach((sec) => {
      const w = (sec as HTMLElement).offsetWidth;
      if (w > maxSectionWidth) maxSectionWidth = w;
    });

    const wrapper = stageEl.querySelector('.docx-wrapper') as HTMLElement | null;
    let wrapperPaddingX = 0;
    if (wrapper) {
      const style = window.getComputedStyle(wrapper);
      wrapperPaddingX =
        (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    }

    const naturalContentWidth =
      maxSectionWidth > 0
        ? maxSectionWidth + wrapperPaddingX
        : COMPARE_ZOOM_POLICY.fallbackContentWidthPx;

    const nextFit = computeFitWidthZoomPercent(
      viewportWidth,
      naturalContentWidth,
      COMPARE_ZOOM_POLICY
    );
    setFittedPercent((prev) => (prev === nextFit ? prev : nextFit));
    onFittedPercentChangeRef.current?.(nextFit);
  }, []);

  useEffect(() => {
    registerScrollContainer?.(paneId, scrollRef.current);
    return () => registerScrollContainer?.(paneId, null);
  }, [paneId, registerScrollContainer]);

  useEffect(() => {
    let active = true;
    const host = stageRef.current;
    if (!host) return;
    setRenderError(null);
    setRenderedReady(false);

    let runHost: HTMLDivElement | null = null;
    let inflightRender: Promise<void> | null = null;
    const mountTimer = setTimeout(() => {
      if (!active || !stageRef.current) return;
      host.innerHTML = '';
      runHost = document.createElement('div');
      runHost.className = 'w-full';
      host.appendChild(runHost);
      const copy = new Uint8Array(binaryData);
      inflightRender = renderAsync(copy.buffer, runHost, undefined, {
        className: 'docx',
        inWrapper: true,
        ignoreWidth: false,
        ignoreHeight: false,
        ignoreFonts: false,
        breakPages: true,
        renderHeaders: true,
        renderFooters: true,
        renderFootnotes: true,
        renderEndnotes: true,
        useBase64URL: true,
        ignoreLastRenderedPageBreak: false,
      })
        .then(() => {
          if (!active || !runHost) return;
          setRenderedReady(true);
          if (searchQuery.trim()) {
            applySearchHighlightToDom(runHost, searchQuery);
          }
        })
        .catch((err) => {
          if (!active) return;
          setRenderError(err instanceof Error ? err.message : String(err));
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(mountTimer);
      const ownedHost = runHost;
      if (inflightRender) {
        void inflightRender.finally(() => {
          ownedHost?.remove();
        });
      } else {
        ownedHost?.remove();
      }
    };
    // Re-render document only when binaryData buffer updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [binaryData]);

  useEffect(() => {
    if (!renderedReady || !stageRef.current) return;
    applySearchHighlightToDom(stageRef.current, searchQuery);
  }, [renderedReady, searchQuery]);

  useEffect(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;
    recomputeFitWidth();
    if (typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(recomputeFitWidth);
    });
    ro.observe(scrollEl);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [renderedReady, recomputeFitWidth]);

  const effectiveZoom = resolveEffectiveZoomPercent(
    { zoomMode, zoomPercent },
    fittedPercent,
    COMPARE_ZOOM_POLICY
  );

  if (renderError && fallbackHtml) {
    return (
      <div
        ref={scrollRef}
        className="flex-1 overflow-auto vk-compare-scroll p-4 min-h-0 select-text"
      >
        <div className="mb-3 px-2.5 py-1.5 rounded-control border border-intent-warning/30 bg-intent-warning/10 text-ui-xs text-intent-warning-fg">
          原貌渲染回退为兼容视图：{renderError}
        </div>
        <div
          className="vk-compare-prose max-w-none"
          dangerouslySetInnerHTML={{ __html: fallbackHtml }}
        />
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      onScroll={() => {
        const el = scrollRef.current;
        if (!el || !onScrollRatioChange) return;
        const max = Math.max(1, el.scrollHeight - el.clientHeight);
        onScrollRatioChange(paneId, el.scrollTop / max);
      }}
      data-testid={`compare-docx-viewer-${paneId}`}
      className="flex-1 overflow-auto min-h-0 vk-docx-preview-scroll vk-compare-scroll select-text"
    >
      <div
        ref={stageRef}
        data-testid={`compare-docx-stage-${paneId}`}
        className="vk-docx-preview-host"
        style={{ zoom: effectiveZoom / 100 }}
      />
    </div>
  );
};
