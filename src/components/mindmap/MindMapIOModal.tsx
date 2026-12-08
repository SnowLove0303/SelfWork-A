import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  Upload,
  FileText,
  Code2,
  Image as ImageIcon,
  FolderOpen,
  FileArchive,
  Printer,
  ListTree,
} from 'lucide-react';
import type { MindMapDocument, MindMapSheet } from '../../types/mindmap.ts';
import { getActiveSheet } from './catalogs.ts';
import {
  buildHighFidelitySvg,
  exportDocumentToJson,
  exportDocumentToXmindBytes,
  ImportedMindMapPayload,
  importDocumentFromJson,
  importXmindBytesToDocument,
  markdownToTree,
  opmlToSheet,
  sheetToOpml,
  treeToMarkdown,
} from './xmindCodec.ts';

interface MindMapIOModalProps {
  isOpen: boolean;
  mode: 'import' | 'export';
  document?: MindMapDocument | null;
  activeSheet?: MindMapSheet | null;
  numberingMap?: ReadonlyMap<string, string>;
  dataMasking?: boolean;
  onClose: () => void;
  onImportPayload: (payload: ImportedMindMapPayload, replaceMode: 'new-doc' | 'replace-sheet') => void;
}

type ExportFormatTab = 'xmind' | 'svg' | 'markdown' | 'opml' | 'json';
type ImportFormatTab = 'file' | 'markdown' | 'opml' | 'json';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportSvgAsPng(svg: string, width: number, height: number, filename: string, scale = 2): Promise<void> {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('CANVAS_CONTEXT_UNAVAILABLE'));
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((pngBlob) => {
        URL.revokeObjectURL(url);
        if (!pngBlob) {
          reject(new Error('PNG_ENCODE_FAILED'));
          return;
        }
        triggerBlobDownload(pngBlob, filename);
        resolve();
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('SVG_RENDER_FAILED'));
    };
    img.src = url;
  });
}

export function printSvgToPdf(svg: string, title: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><title>${title.replace(/</g, '&lt;')}</title><style>@page{margin:10mm;size:landscape;}html,body{margin:0;padding:0;background:#0b111e;display:flex;align-items:center;justify-content:center;width:100%;height:100%;}svg{max-width:100%;max-height:100vh;height:auto;}</style></head><body>${svg}</body></html>`);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  }, 120);
}

export const MindMapIOModal: React.FC<MindMapIOModalProps> = ({
  isOpen,
  mode,
  document: activeDoc,
  activeSheet: propSheet,
  numberingMap,
  dataMasking = false,
  onClose,
  onImportPayload,
}) => {
  const [exportTab, setExportTab] = useState<ExportFormatTab>('xmind');
  const [importTab, setImportTab] = useState<ImportFormatTab>('file');
  const [textValue, setTextValue] = useState('');
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [replaceMode, setReplaceMode] = useState<'new-doc' | 'replace-sheet'>(
    activeDoc ? 'replace-sheet' : 'new-doc'
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sheet: MindMapSheet | null = propSheet ?? (activeDoc ? getActiveSheet(activeDoc) : null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setCopied(false);
    setReplaceMode(activeDoc ? 'replace-sheet' : 'new-doc');

    if (mode === 'export' && activeDoc && sheet) {
      if (exportTab === 'markdown') {
        setTextValue(treeToMarkdown(sheet.root));
      } else if (exportTab === 'opml') {
        setTextValue(sheetToOpml(sheet));
      } else if (exportTab === 'json') {
        setTextValue(exportDocumentToJson(activeDoc));
      } else if (exportTab === 'svg') {
        setTextValue(
          buildHighFidelitySvg({
            sheet,
            numberingMap,
            dataMasking,
          }).svg
        );
      } else {
        setTextValue('');
      }
    } else {
      setTextValue('');
    }
  }, [isOpen, mode, exportTab, activeDoc, sheet, numberingMap, dataMasking]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const safeFileName = (activeDoc?.title || sheet?.root.title || 'mindmap')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim() || 'mindmap';

  const handleCopy = async () => {
    if (!textValue) return;
    try {
      await navigator.clipboard.writeText(textValue);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = textValue;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadXmind = async () => {
    if (!activeDoc) return;
    setErrorMsg(null);
    try {
      const bytes = await exportDocumentToXmindBytes(activeDoc);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      triggerBlobDownload(new Blob([buffer], { type: 'application/vnd.xmind.workbook' }), `${safeFileName}.xmind`);
      setStatusMsg(`已导出 ${safeFileName}.xmind`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导出 .xmind 失败');
    }
  };

  const handleDownloadText = () => {
    const ext =
      exportTab === 'markdown'
        ? 'md'
        : exportTab === 'opml'
        ? 'opml'
        : exportTab === 'json'
        ? 'json'
        : 'svg';
    const mime =
      exportTab === 'svg'
        ? 'image/svg+xml;charset=utf-8'
        : exportTab === 'json'
        ? 'application/json;charset=utf-8'
        : exportTab === 'opml'
        ? 'text/xml;charset=utf-8'
        : 'text/markdown;charset=utf-8';
    triggerBlobDownload(new Blob([textValue], { type: mime }), `${safeFileName}.${ext}`);
    setStatusMsg(`已下载 ${safeFileName}.${ext}`);
  };

  const handleDownloadPng = async () => {
    if (!sheet) return;
    setErrorMsg(null);
    try {
      const { svg, width, height } = buildHighFidelitySvg({
        sheet,
        numberingMap,
        dataMasking,
      });
      await exportSvgAsPng(svg, width, height, `${safeFileName}.png`, 2);
      setStatusMsg(`已导出高清 PNG (${width * 2}×${height * 2})`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PNG 导出失败');
    }
  };

  const handlePrintPdf = () => {
    if (!sheet) return;
    const { svg } = buildHighFidelitySvg({
      sheet,
      numberingMap,
      dataMasking,
    });
    printSvgToPdf(svg, safeFileName);
    setStatusMsg('已唤起打印 / 另存为 PDF');
  };

  const handleImportBinaryOrTextFile = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const lower = file.name.toLowerCase();
    const baseName = file.name.replace(/\.[^.]+$/, '') || '导入导图';

    if (lower.endsWith('.xmind') || lower.endsWith('.zip')) {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = await importXmindBytesToDocument(buf, baseName);
      if (!res.ok) {
        setErrorMsg(`无法解析 Xmind 文件：${res.error}`);
        return;
      }
      onImportPayload(res.value, replaceMode);
      onClose();
      return;
    }

    const text = await file.text();
    if (lower.endsWith('.opml') || lower.endsWith('.xml')) {
      const res = opmlToSheet(text);
      if (!res.ok) {
        setErrorMsg(`OPML 格式无效：${res.error}`);
        return;
      }
      onImportPayload({ title: res.value.title || baseName, sheets: [res.value] }, replaceMode);
      onClose();
      return;
    }

    if (lower.endsWith('.json')) {
      const res = importDocumentFromJson(text);
      if (!res.ok) {
        setErrorMsg(`JSON 格式无效：${res.error}`);
        return;
      }
      onImportPayload(res.value, replaceMode);
      onClose();
      return;
    }

    const root = markdownToTree(text);
    onImportPayload(
      {
        title: root.title || baseName,
        sheets: [
          {
            id: `sheet-md-${Date.now()}`,
            title: root.title || baseName,
            root,
            relationships: [],
            floatingTopics: [],
            zones: [],
            layout: 'right',
            branchStyle: 'curve',
          },
        ],
      },
      replaceMode
    );
    onClose();
  };

  const handleConfirmTextImport = () => {
    setErrorMsg(null);
    const trimmed = textValue.trim();
    if (!trimmed) {
      setErrorMsg('请输入或选择导入内容');
      return;
    }
    if (importTab === 'json') {
      const res = importDocumentFromJson(trimmed);
      if (!res.ok) {
        setErrorMsg(`JSON 格式无效：${res.error}`);
        return;
      }
      onImportPayload(res.value, replaceMode);
      onClose();
      return;
    }
    if (importTab === 'opml') {
      const res = opmlToSheet(trimmed);
      if (!res.ok) {
        setErrorMsg(`OPML 格式无效：${res.error}`);
        return;
      }
      onImportPayload({ title: res.value.title, sheets: [res.value] }, replaceMode);
      onClose();
      return;
    }
    const root = markdownToTree(trimmed);
    onImportPayload(
      {
        title: root.title || 'Markdown 导入导图',
        sheets: [
          {
            id: `sheet-md-${Date.now()}`,
            title: root.title || '画布 1',
            root,
            relationships: [],
            floatingTopics: [],
            zones: [],
            layout: 'right',
            branchStyle: 'curve',
          },
        ],
      },
      replaceMode
    );
    onClose();
  };

  const exportTabs: Array<{ id: ExportFormatTab; label: string; icon: React.ReactNode }> = [
    { id: 'xmind', label: 'Xmind', icon: <FileArchive className="w-3.5 h-3.5" /> },
    { id: 'svg', label: '图像/PDF', icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { id: 'markdown', label: 'Markdown', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'opml', label: 'OPML', icon: <ListTree className="w-3.5 h-3.5" /> },
    { id: 'json', label: 'JSON', icon: <Code2 className="w-3.5 h-3.5" /> },
  ];

  const importTabs: Array<{ id: ImportFormatTab; label: string; icon: React.ReactNode }> = [
    { id: 'file', label: '文件导入', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    { id: 'markdown', label: 'Markdown', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'opml', label: 'OPML', icon: <ListTree className="w-3.5 h-3.5" /> },
    { id: 'json', label: 'JSON', icon: <Code2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      data-testid="mindmap-io-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] select-none"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-[12px] vk-surface-modal overflow-hidden flex flex-col max-h-[82vh]"
      >
        {/* Header */}
        <div className="h-11 px-4 border-b border-border-default flex items-center justify-between bg-canvas-sidebar shrink-0">
          <div className="flex items-center gap-2">
            {mode === 'export' ? (
              <Download className="w-4 h-4 text-brand-primary" />
            ) : (
              <Upload className="w-4 h-4 text-brand-primary" />
            )}
            <span className="text-[13px] font-semibold text-fg-primary">
              {mode === 'export' ? '导出导图' : '导入导图'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1 rounded-[5px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Tabs */}
        <div className="px-4 py-2.5 border-b border-border-subtle flex items-center justify-between gap-2 bg-canvas-default shrink-0">
          <div className="flex items-center gap-1 flex-wrap">
            {(mode === 'export' ? exportTabs : importTabs).map((t) => {
              const active = mode === 'export' ? exportTab === t.id : importTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-io-tab={t.id}
                  onClick={() => {
                    setErrorMsg(null);
                    setStatusMsg(null);
                    if (mode === 'export') setExportTab(t.id as ExportFormatTab);
                    else setImportTab(t.id as ImportFormatTab);
                  }}
                  className={`h-7 px-2.5 rounded-[6px] text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-brand-subtle text-[#69aeee] border border-brand-border'
                      : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover border border-transparent'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {mode === 'import' && activeDoc && (
            <div className="flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => setReplaceMode('replace-sheet')}
                className={`px-2 py-1 rounded-[5px] transition-colors ${
                  replaceMode === 'replace-sheet'
                    ? 'bg-brand-subtle text-[#69aeee]'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                覆盖当前
              </button>
              <button
                type="button"
                onClick={() => setReplaceMode('new-doc')}
                className={`px-2 py-1 rounded-[5px] transition-colors ${
                  replaceMode === 'new-doc'
                    ? 'bg-brand-subtle text-[#69aeee]'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                新建文档
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-3 min-h-[260px]">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xmind,.opml,.xml,.md,.markdown,.json,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportBinaryOrTextFile(f);
              e.target.value = '';
            }}
          />

          {mode === 'export' && exportTab === 'xmind' && activeDoc && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 py-6">
              <div className="w-12 h-12 rounded-[12px] bg-brand-subtle border border-brand-border flex items-center justify-center">
                <FileArchive className="w-6 h-6 text-[#69aeee]" />
              </div>
              <div className="text-center space-y-1">
                <div className="text-sm font-semibold text-fg-primary">
                  {safeFileName}.xmind
                </div>
                <div className="text-xs text-fg-muted tabular-nums">
                  {(activeDoc.sheets?.length ?? 1)} 个画布 · 兼容 Xmind 桌面端与无损回导
                </div>
              </div>
              <button
                type="button"
                data-testid="export-xmind-btn"
                onClick={() => void handleDownloadXmind()}
                className="h-8 px-4 rounded-[7px] text-xs font-medium vk-btn-primary flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>导出 .xmind</span>
              </button>
            </div>
          )}

          {mode === 'export' && exportTab === 'svg' && sheet && (
            <div className="flex flex-col gap-3 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  data-testid="export-png-btn"
                  onClick={() => void handleDownloadPng()}
                  className="h-7 px-3 rounded-[6px] text-xs font-medium vk-btn-primary flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>高清 PNG (2x)</span>
                </button>
                <button
                  type="button"
                  data-testid="export-svg-btn"
                  onClick={handleDownloadText}
                  className="h-7 px-3 rounded-[6px] text-xs font-medium vk-btn-ghost border border-border-default flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>矢量 SVG</span>
                </button>
                <button
                  type="button"
                  data-testid="export-pdf-btn"
                  onClick={handlePrintPdf}
                  className="h-7 px-3 rounded-[6px] text-xs font-medium vk-btn-ghost border border-border-default flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>打印 / PDF</span>
                </button>
              </div>
              <div
                className="flex-1 min-h-[200px] max-h-[300px] rounded-[8px] border border-border-default bg-[#0B111E] overflow-auto flex items-center justify-center p-2"
                dangerouslySetInnerHTML={{ __html: textValue }}
              />
            </div>
          )}

          {mode === 'export' &&
            (exportTab === 'markdown' || exportTab === 'opml' || exportTab === 'json') && (
              <textarea
                readOnly
                value={textValue}
                rows={12}
                className="w-full flex-1 p-3 rounded-[8px] bg-black/35 border border-border-default text-xs font-mono text-fg-primary focus:outline-none select-text resize-none"
              />
            )}

          {mode === 'import' && importTab === 'file' && (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void handleImportBinaryOrTextFile(f);
              }}
              className="flex-1 flex flex-col items-center justify-center gap-3 py-8 rounded-[10px] border border-dashed border-border-default bg-white/[0.02]"
            >
              <FolderOpen className="w-8 h-8 text-brand-primary" />
              <div className="text-xs text-fg-secondary">
                拖入或选择 `.xmind` / `.opml` / `.md` / `.json` 文件
              </div>
              <button
                type="button"
                data-testid="import-file-picker-btn"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-4 rounded-[7px] text-xs font-medium vk-btn-primary flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>选择文件</span>
              </button>
            </div>
          )}

          {mode === 'import' && importTab !== 'file' && (
            <textarea
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              rows={12}
              placeholder={
                importTab === 'markdown'
                  ? '# 中心主题\n## 分支 1\n- [ ] 待办要点 (#标签)\n  > 节点备注'
                  : importTab === 'opml'
                  ? '<?xml version="1.0"?><opml version="2.0"><body><outline text="中心主题" /></body></opml>'
                  : '{"format":"selfwork-mindmap-v2","sheets":[...]}'
              }
              className="w-full flex-1 p-3 rounded-[8px] bg-black/35 border border-border-default text-xs font-mono text-fg-primary placeholder:text-fg-muted focus:outline-none focus:border-brand-primary select-text resize-none"
            />
          )}

          {errorMsg && (
            <div
              data-testid="io-error-banner"
              className="px-3 py-2 rounded-[6px] bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div
              data-testid="io-status-banner"
              className="px-3 py-2 rounded-[6px] bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200"
            >
              {statusMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border-subtle flex items-center justify-between bg-canvas-sidebar shrink-0">
          <div className="flex items-center gap-2">
            {mode === 'export' && exportTab !== 'xmind' && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="h-7 px-2.5 rounded-[6px] text-xs vk-btn-ghost border border-border-default flex items-center gap-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? '已复制' : '复制'}</span>
                </button>
                {exportTab !== 'svg' && (
                  <button
                    type="button"
                    onClick={handleDownloadText}
                    className="h-7 px-2.5 rounded-[6px] text-xs font-medium vk-btn-primary flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>下载文件</span>
                  </button>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 rounded-[6px] text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover"
            >
              {mode === 'export' ? '关闭' : '取消'}
            </button>
            {mode === 'import' && importTab !== 'file' && (
              <button
                type="button"
                data-testid="import-confirm-btn"
                onClick={handleConfirmTextImport}
                className="h-7 px-3 rounded-[6px] text-xs font-medium vk-btn-primary"
              >
                导入
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
