import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  FolderOpen,
  ListTree,
} from 'lucide-react';
import type {
  DecodedCompareDocument,
  SearchMatchItem,
} from '../../types/compare.ts';
import { ComparePdfView } from './ComparePdfView.tsx';
import { CompareDocxView } from './CompareDocxView.tsx';
import { CompareExcelView } from './CompareExcelView.tsx';
import { CompareNativePreviewSlot } from './CompareNativePreviewSlot.tsx';

interface CompareDocumentBodyProps {
  paneId: string;
  doc: DecodedCompareDocument;
  zoomPercent: number;
  activeSheetIndex: number;
  onChangeSheetIndex: (idx: number) => void;
  activePageNumber: number;
  onChangePageNumber: (page: number) => void;
  searchQuery: string;
  searchMatches: SearchMatchItem[];
  convertingToPdf?: boolean;
  nativeSuspended?: boolean;
  onEnsureFallbackView?: () => void;
  onRequestIndex?: () => void;
  onConvertDocxToPdf?: () => void;
  onRevealExternal: (path: string, openDirect: boolean) => void;
  onScrollRatioChange?: (paneId: string, ratio: number) => void;
  registerScrollContainer?: (paneId: string, el: HTMLDivElement | null) => void;
}

function highlightHtmlString(html: string, query: string): string {
  const q = query.trim();
  if (!q || typeof DOMParser === 'undefined') return html;
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  const walker = parsed.createTreeWalker(parsed.body, NodeFilter.SHOW_TEXT);
  const targets: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.nodeValue && re.test(node.nodeValue)) {
      re.lastIndex = 0;
      targets.push(node as Text);
    }
  }
  for (const textNode of targets) {
    const frag = parsed.createDocumentFragment();
    const parts = (textNode.nodeValue || '').split(re);
    parts.forEach((part, idx) => {
      if (idx % 2 === 1) {
        const mark = parsed.createElement('mark');
        mark.className = 'vk-search-mark';
        mark.textContent = part;
        frag.appendChild(mark);
      } else if (part) {
        frag.appendChild(parsed.createTextNode(part));
      }
    });
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  return parsed.body.innerHTML;
}

export const CompareDocumentBody: React.FC<CompareDocumentBodyProps> = ({
  paneId,
  doc,
  zoomPercent,
  activeSheetIndex,
  onChangeSheetIndex,
  activePageNumber,
  onChangePageNumber,
  searchQuery,
  searchMatches,
  convertingToPdf = false,
  nativeSuspended = false,
  onEnsureFallbackView,
  onRequestIndex,
  onConvertDocxToPdf,
  onRevealExternal,
  onScrollRatioChange,
  registerScrollContainer,
}) => {
  const [showOutline, setShowOutline] = useState(false);
  const [nativeEngineOff, setNativeEngineOff] = useState(false);
  const [nativeFailedReason, setNativeFailedReason] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNativeEngineOff(false);
    setNativeFailedReason(null);
  }, [doc.fileRef.path, doc.loadedAtMs]);

  useEffect(() => {
    registerScrollContainer?.(paneId, scrollRef.current);
    return () => registerScrollContainer?.(paneId, null);
  }, [paneId, registerScrollContainer]);

  const highlightedHtml = useMemo(() => {
    if (!doc.htmlContent) return '';
    return highlightHtmlString(doc.htmlContent, searchQuery);
  }, [doc.htmlContent, searchQuery]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || !onScrollRatioChange) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    onScrollRatioChange(paneId, el.scrollTop / maxScroll);
  };

  if (doc.nativePreviewAvailable && !nativeEngineOff && !nativeFailedReason) {
    return (
      <div className="flex flex-col h-full min-h-0">
        <div className="px-3 py-1 border-b border-border-subtle flex items-center justify-between gap-2 text-ui-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-brand-sky font-medium truncate">
              原生预览 · {doc.nativeHandlerName || '系统预览器'}
            </span>
            {searchQuery.trim() && searchMatches.length > 0 && (
              <span className="text-ui-2xs text-fg-muted truncate">
                （命中 {searchMatches.length} 处 · 切「内置检索」可高亮）
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid={`compare-switch-oss-view-${paneId}`}
              onClick={() => {
                setNativeEngineOff(true);
                onEnsureFallbackView?.();
              }}
              className="h-5 px-2 rounded-control vk-btn-ghost text-ui-2xs text-fg-secondary hover:text-fg-primary"
              title="切换至内置跨格式定位视图（支持全文搜索高亮）"
            >
              内置定位视图
            </button>
            <button
              type="button"
              onClick={() => onRevealExternal(doc.fileRef.path, true)}
              className="h-5 px-2 rounded-control vk-btn-ghost text-ui-2xs text-brand-sky flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              <span>独立窗口打开</span>
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0">
          <CompareNativePreviewSlot
            paneId={paneId}
            filePath={doc.fileRef.path}
            handlerName={doc.nativeHandlerName}
            suspended={nativeSuspended}
            onAttachFailed={(reason) => {
              setNativeFailedReason(reason);
              onEnsureFallbackView?.();
            }}
          />
        </div>
      </div>
    );
  }

  if (
    doc.nativePreviewAvailable &&
    (nativeEngineOff || nativeFailedReason) &&
    !doc.binaryData &&
    !doc.streamUrl &&
    !doc.normalizedXlsxBytes &&
    !doc.htmlContent &&
    !doc.plainText
  ) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-fg-muted">
        <span>正在加载内置定位视图...</span>
        {doc.nativePreviewAvailable && !nativeFailedReason && (
          <button
            type="button"
            onClick={() => setNativeEngineOff(false)}
            className="h-6 px-2.5 rounded-control vk-btn-ghost text-ui-xs text-brand-sky"
          >
            切回原生预览
          </button>
        )}
      </div>
    );
  }

  const restoreNativeBar =
    doc.nativePreviewAvailable && !nativeFailedReason ? (
      <div className="px-3 py-1 border-b border-border-subtle flex items-center justify-between gap-2 text-ui-xs shrink-0">
        <span className="text-fg-muted">当前为内置定位视图</span>
        <button
          type="button"
          onClick={() => setNativeEngineOff(false)}
          className="h-5 px-2 rounded-control vk-seg-active text-ui-2xs text-brand-sky"
        >
          切回 {doc.nativeHandlerName || '原生 WPS/Office 预览'}
        </button>
      </div>
    ) : null;

  if (doc.decoderKind === 'pdf' && (doc.streamUrl || doc.binaryData)) {
    return (
      <div className="flex flex-col h-full min-h-0">
        {restoreNativeBar}
        {doc.warnings.length > 0 && (
          <div className="px-3 py-1 border-b border-border-subtle flex items-center justify-between gap-2 text-ui-xs shrink-0">
            <span className="text-brand-sky truncate">{doc.warnings[0]}</span>
            {doc.fileRef.sourceKind === 'local_file' && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onRevealExternal(doc.fileRef.path, true)}
                  className="h-5 px-1.5 rounded-control vk-btn-ghost text-brand-sky flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>外部打开</span>
                </button>
              </div>
            )}
          </div>
        )}
        <div className="flex-1 min-h-0">
          <ComparePdfView
            paneId={paneId}
            title={doc.title}
            streamUrl={doc.streamUrl}
            binaryData={doc.binaryData}
            pdfPages={doc.pdfPages || []}
            isScannedPdf={doc.isScannedPdf}
            isIndexed={doc.indexed}
            zoomPercent={zoomPercent}
            activePageNumber={activePageNumber}
            onChangePageNumber={onChangePageNumber}
            searchMatches={searchMatches}
            activeSearchQuery={searchQuery}
            onRequestIndex={onRequestIndex}
            onScrollRatioChange={onScrollRatioChange}
            registerScrollContainer={registerScrollContainer}
          />
        </div>
      </div>
    );
  }

  if (doc.decoderKind === 'tabular') {
    return (
      <div className="flex flex-col h-full min-h-0">
        {restoreNativeBar}
        <div className="flex-1 min-h-0">
          <CompareExcelView
            paneId={paneId}
            xlsxBytes={doc.binaryData ?? doc.normalizedXlsxBytes}
            sheets={doc.sheets || []}
            isIndexed={doc.indexed}
            activeSheetIndex={activeSheetIndex}
            onSelectSheet={onChangeSheetIndex}
            searchMatches={searchMatches}
            activeSearchQuery={searchQuery}
            onRequestIndex={onRequestIndex}
          />
        </div>
      </div>
    );
  }

  if (doc.decoderKind === 'docx' && doc.binaryData) {
    const canConvertOfficePdf = doc.fileRef.sourceKind === 'local_file' && Boolean(onConvertDocxToPdf);
    return (
      <div className="flex flex-col h-full min-h-0 relative">
        {restoreNativeBar}
        {(doc.warnings.length > 0 || doc.outline.length > 0 || canConvertOfficePdf) && (
          <div className="px-3 py-1 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2 text-ui-xs shrink-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  const next = !showOutline;
                  setShowOutline(next);
                  if (next && !doc.indexed) onRequestIndex?.();
                }}
                className={`h-6 px-2 rounded-control flex items-center gap-1 shrink-0 ${
                  showOutline ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-secondary'
                }`}
              >
                <ListTree className="w-3 h-3" />
                <span>大纲{doc.outline.length > 0 ? ` (${doc.outline.length})` : ''}</span>
              </button>
              {doc.warnings.length > 0 && (
                <span className="text-brand-sky truncate">{doc.warnings[0]}</span>
              )}
            </div>

            {canConvertOfficePdf && (
              <button
                type="button"
                disabled={convertingToPdf}
                data-testid={`compare-docx-to-pdf-${paneId}`}
                onClick={onConvertDocxToPdf}
                className="h-6 px-2 rounded-control vk-btn-ghost text-brand-sky flex items-center gap-1 shrink-0 disabled:opacity-50"
                title="调用本机 LibreOffice/Office 转为印刷级 PDF（复杂中文表格不跑版且缓存秒开）"
              >
                <FileText className="w-3 h-3" />
                <span>{convertingToPdf ? '正在生成 PDF...' : 'Office 印刷 PDF'}</span>
              </button>
            )}
          </div>
        )}

        <div className="flex flex-1 min-h-0 overflow-hidden">
          {showOutline && (
            <div className="w-44 border-r border-border-subtle overflow-y-auto p-2 space-y-0.5 shrink-0">
              {!doc.indexed ? (
                <div className="px-2 py-2 text-ui-2xs text-fg-muted">正在提取大纲...</div>
              ) : doc.outline.length === 0 ? (
                <div className="px-2 py-2 text-ui-2xs text-fg-muted">未检测到标题大纲</div>
              ) : (
                doc.outline.map((item) => (
                  <div
                    key={item.id}
                    className="px-2 py-1 text-ui-xs text-fg-secondary truncate"
                    style={{ paddingLeft: `${Math.min(4, item.level) * 8}px` }}
                    title={item.title}
                  >
                    {item.title}
                  </div>
                ))
              )}
            </div>
          )}

          <CompareDocxView
            paneId={paneId}
            binaryData={doc.binaryData}
            zoomPercent={zoomPercent}
            searchQuery={searchQuery}
            fallbackHtml={highlightedHtml}
            onScrollRatioChange={onScrollRatioChange}
            registerScrollContainer={registerScrollContainer}
          />
        </div>
      </div>
    );
  }

  const scrollToBlock = (anchorIdx: number) => {
    const container = scrollRef.current;
    if (!container) return;
    const target = container.querySelector(`[data-block-index="${anchorIdx}"], h1, h2, h3, h4`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 relative">
      {/* 警告 / .doc 转换提示横幅 / 大纲开关 */}
      {(doc.warnings.length > 0 || doc.outline.length > 0 || doc.docConversion) && (
        <div className="px-3 py-1.5 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2 text-ui-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {doc.outline.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOutline((v) => !v)}
                className={`h-6 px-2 rounded-control flex items-center gap-1 shrink-0 ${
                  showOutline ? 'vk-seg-active text-brand-sky' : 'vk-btn-ghost text-fg-secondary'
                }`}
              >
                <ListTree className="w-3 h-3" />
                <span>大纲 ({doc.outline.length})</span>
              </button>
            )}
            {doc.warnings.length > 0 && (
              <span className="text-intent-warning-fg truncate flex items-center gap-1" title={doc.warnings.join('；')}>
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span className="truncate">{doc.warnings[0]}</span>
              </span>
            )}
          </div>

          {doc.fileRef.sourceKind === 'local_file' && doc.docConversion && doc.docConversion.status !== 'converted' && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onRevealExternal(doc.fileRef.path, true)}
                className="h-6 px-2 rounded-control vk-btn-ghost text-brand-sky flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" />
                <span>系统默认打开</span>
              </button>
              <button
                type="button"
                onClick={() => onRevealExternal(doc.fileRef.path, false)}
                className="h-6 px-2 rounded-control vk-btn-ghost flex items-center gap-1"
              >
                <FolderOpen className="w-3 h-3" />
                <span>定位文件</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {showOutline && doc.outline.length > 0 && (
          <div className="w-48 border-r border-border-subtle overflow-y-auto p-2 space-y-0.5 shrink-0">
            {doc.outline.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToBlock(item.anchorIndex)}
                className="w-full text-left px-2 py-1 rounded-item hover:bg-mist-hover text-ui-xs text-fg-secondary hover:text-fg-primary truncate"
                style={{ paddingLeft: `${Math.min(4, item.level) * 8}px` }}
                title={item.title}
              >
                {item.title}
              </button>
            ))}
          </div>
        )}

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto p-4 min-h-0 select-text"
          style={{ fontSize: `${Math.round(14 * (zoomPercent / 100))}px` }}
        >
          {highlightedHtml ? (
            <div
              className="vk-compare-prose max-w-none"
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          ) : doc.plainText ? (
            <div className="space-y-1 font-mono text-xs text-fg-primary">
              {doc.plainText.split('\n').map((line, i) => {
                const hit =
                  searchQuery.trim() &&
                  line.toLowerCase().includes(searchQuery.trim().toLowerCase());
                return (
                  <div
                    key={i}
                    className={`flex gap-3 px-1.5 py-0.5 rounded-sm ${
                      hit ? 'bg-intent-warning/20' : ''
                    }`}
                  >
                    <span className="w-9 text-right text-fg-muted select-none shrink-0 tabular-nums">
                      {i + 1}
                    </span>
                    <span className="whitespace-pre-wrap break-words flex-1">{line || ' '}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-12 text-center space-y-2 text-xs text-fg-muted">
              <FileText className="w-6 h-6 mx-auto opacity-50" />
              <div>{doc.warnings[0] || '该文件暂无可预览文本内容'}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
