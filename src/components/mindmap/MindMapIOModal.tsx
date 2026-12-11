import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  FolderSearch,
  FileSpreadsheet,
  Presentation,
  GitBranch,
} from 'lucide-react';
import type {
  MindMapColorThemePreset,
  MindMapDocument,
  MindMapSheet,
} from '../../types/mindmap.ts';
import {
  pickLocalFileWithDialog,
  printSvgDocument,
  revealSavedFile,
  saveBinaryFile,
  saveSvgAsPng,
  saveTextFile,
  type SaveFileResult,
} from '../../services/fileExport.ts';
import { getActiveSheet } from './catalogs.ts';
import type { NodeNumberingEntry } from './focusAndFilter.ts';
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
import {
  exportSheetToCsvTasks,
  exportSheetToDocxBytes,
  exportSheetToPptxBytes,
  freemindXmlToTree,
  mermaidMindmapToTree,
  treeToMermaidMindmap,
} from './richExportCodec.ts';

interface MindMapIOModalProps {
  isOpen: boolean;
  mode: 'import' | 'export';
  document?: MindMapDocument | null;
  activeSheet?: MindMapSheet | null;
  numberingMap?: ReadonlyMap<string, string>;
  numberingEntryMap?: ReadonlyMap<string, NodeNumberingEntry>;
  dataMasking?: boolean;
  customThemes?: MindMapColorThemePreset[];
  onClose: () => void;
  onImportPayload: (payload: ImportedMindMapPayload, replaceMode: 'new-doc' | 'replace-sheet') => void;
}

type ExportFormatTab = 'xmind' | 'office' | 'svg' | 'markdown' | 'mermaid' | 'csv' | 'opml' | 'json';
type ImportFormatTab = 'file' | 'markdown' | 'mermaid' | 'freemind' | 'opml' | 'json';

export const exportSvgAsPng = saveSvgAsPng;
export const printSvgToPdf = printSvgDocument;

function formatImportError(code: string): string {
  switch (code) {
    case 'LEGACY_XMIND_8_XML_UNSUPPORTED':
      return '该文件为旧版 Xmind 8 (XML) 格式，请先在 Xmind 中另存为新版 .xmind 后再导入';
    case 'MISSING_XMIND_CONTENT_JSON':
      return '压缩包内未找到 content.json，不是有效的 Xmind 导图文件';
    case 'INVALID_XMIND_CONTENT_JSON':
      return 'Xmind 文件内 content.json 损坏，无法解析';
    case 'INVALID_ZIP_ARCHIVE':
      return '文件不是有效的压缩包（.xmind）';
    default:
      return code;
  }
}

export const MindMapIOModal: React.FC<MindMapIOModalProps> = ({
  isOpen,
  mode,
  document: activeDoc,
  activeSheet: propSheet,
  numberingMap,
  numberingEntryMap,
  dataMasking = false,
  customThemes,
  onClose,
  onImportPayload,
}) => {
  const [exportTab, setExportTab] = useState<ExportFormatTab>('xmind');
  const [importTab, setImportTab] = useState<ImportFormatTab>('file');
  const [textValue, setTextValue] = useState('');
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [savedNativePath, setSavedNativePath] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [replaceMode, setReplaceMode] = useState<'new-doc' | 'replace-sheet'>(
    activeDoc ? 'replace-sheet' : 'new-doc'
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sheet: MindMapSheet | null = propSheet ?? (activeDoc ? getActiveSheet(activeDoc) : null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSavedNativePath(null);
    setCopied(false);
    setReplaceMode(activeDoc ? 'replace-sheet' : 'new-doc');

    if (mode === 'export' && activeDoc && sheet) {
      if (exportTab === 'markdown') {
        setTextValue(treeToMarkdown(sheet.root));
      } else if (exportTab === 'mermaid') {
        setTextValue(treeToMermaidMindmap(sheet.root));
      } else if (exportTab === 'csv') {
        setTextValue(exportSheetToCsvTasks(sheet));
      } else if (exportTab === 'opml') {
        setTextValue(sheetToOpml(sheet));
      } else if (exportTab === 'json') {
        setTextValue(exportDocumentToJson(activeDoc));
      } else if (exportTab === 'svg') {
        setTextValue(
          buildHighFidelitySvg({
            sheet,
            numberingMap,
            numberingEntryMap,
            dataMasking,
            customThemes,
          }).svg
        );
      } else {
        setTextValue('');
      }
    } else {
      setTextValue('');
    }
  }, [isOpen, mode, exportTab, activeDoc, sheet, numberingMap, numberingEntryMap, dataMasking, customThemes]);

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

  const reportSaveResult = (res: SaveFileResult, label: string) => {
    if (res.status === 'cancelled') {
      setSavedNativePath(null);
      setStatusMsg('已取消导出');
      return;
    }
    setSavedNativePath(res.isNativePath ? res.path : null);
    setStatusMsg(res.isNativePath ? `已保存 ${label}：${res.path}` : `已导出 ${res.path}`);
  };

  const handleDownloadXmind = async () => {
    if (!activeDoc || isExporting) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSavedNativePath(null);
    setIsExporting(true);
    try {
      const bytes = await exportDocumentToXmindBytes(activeDoc);
      const res = await saveBinaryFile({
        defaultName: `${safeFileName}.xmind`,
        bytes,
        mime: 'application/vnd.xmind.workbook',
        filters: [{ name: 'Xmind 导图', extensions: ['xmind'] }],
        title: '导出 Xmind 导图',
      });
      reportSaveResult(res, '.xmind');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导出 .xmind 失败');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadOffice = async (kind: 'docx' | 'pptx') => {
    if (!sheet || isExporting) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSavedNativePath(null);
    setIsExporting(true);
    try {
      const bytes =
        kind === 'docx'
          ? await exportSheetToDocxBytes(sheet, activeDoc?.title)
          : await exportSheetToPptxBytes(sheet, activeDoc?.title);
      const isDocx = kind === 'docx';
      const res = await saveBinaryFile({
        defaultName: `${safeFileName}.${kind}`,
        bytes,
        mime: isDocx
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        filters: [
          {
            name: isDocx ? 'Word 文档 (.docx)' : 'PowerPoint 演示文稿 (.pptx)',
            extensions: [kind],
          },
        ],
        title: isDocx ? '导出 Word 文档' : '导出 PowerPoint 演示文稿',
      });
      reportSaveResult(res, `.${kind}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `导出 .${kind} 失败`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadText = async () => {
    if (isExporting) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSavedNativePath(null);
    setIsExporting(true);
    const meta =
      exportTab === 'markdown'
        ? { ext: 'md', mime: 'text/markdown;charset=utf-8', label: 'Markdown 文档' }
        : exportTab === 'mermaid'
        ? { ext: 'mmd', mime: 'text/plain;charset=utf-8', label: 'Mermaid 导图' }
        : exportTab === 'csv'
        ? { ext: 'csv', mime: 'text/csv;charset=utf-8', label: 'Excel 任务表 (CSV)' }
        : exportTab === 'opml'
        ? { ext: 'opml', mime: 'text/xml;charset=utf-8', label: 'OPML 大纲' }
        : exportTab === 'json'
        ? { ext: 'json', mime: 'application/json;charset=utf-8', label: 'JSON 数据' }
        : { ext: 'svg', mime: 'image/svg+xml;charset=utf-8', label: 'SVG 矢量图' };
    try {
      const res = await saveTextFile({
        defaultName: `${safeFileName}.${meta.ext}`,
        content: textValue,
        mime: meta.mime,
        filters: [{ name: meta.label, extensions: [meta.ext] }],
        title: `导出 ${meta.label}`,
      });
      reportSaveResult(res, `.${meta.ext}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `导出 .${meta.ext} 失败`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!sheet || isExporting) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSavedNativePath(null);
    setIsExporting(true);
    try {
      const { svg, width, height } = buildHighFidelitySvg({
        sheet,
        numberingMap,
        numberingEntryMap,
        dataMasking,
        customThemes,
      });
      const res = await saveSvgAsPng(svg, width, height, `${safeFileName}.png`, 2);
      reportSaveResult(res, `高清 PNG (${width * 2}×${height * 2})`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PNG 导出失败');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrintPdf = () => {
    if (!sheet) return;
    setErrorMsg(null);
    setSavedNativePath(null);
    const { svg } = buildHighFidelitySvg({
      sheet,
      numberingMap,
      numberingEntryMap,
      dataMasking,
      customThemes,
    });
    printSvgDocument(svg, safeFileName);
    setStatusMsg('已唤起系统打印 / 另存为 PDF');
  };

  const handleImportBytesAndName = async (fileName: string, rawBytes: Uint8Array) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSavedNativePath(null);
    const lower = fileName.toLowerCase();
    const baseName = fileName.replace(/\.[^.]+$/, '') || '导入导图';

    if (lower.endsWith('.xmind') || lower.endsWith('.zip')) {
      const res = await importXmindBytesToDocument(rawBytes, baseName);
      if (!res.ok) {
        setErrorMsg(`无法解析 Xmind 文件：${formatImportError(res.error)}`);
        return;
      }
      onImportPayload(res.value, replaceMode);
      onClose();
      return;
    }

    const text = new TextDecoder('utf-8').decode(rawBytes).replace(/^\uFEFF/, '');
    if (lower.endsWith('.mm')) {
      const res = freemindXmlToTree(text);
      if (!res.ok) {
        setErrorMsg(`FreeMind (.mm) 格式无效：${res.error}`);
        return;
      }
      onImportPayload(
        {
          title: res.value.title || baseName,
          sheets: [
            {
              id: `sheet-mm-${Date.now()}`,
              title: res.value.title || baseName,
              root: res.value,
              relationships: [],
              floatingTopics: [],
              zones: [],
              layout: 'both',
              branchStyle: 'curve',
            },
          ],
        },
        replaceMode,
      );
      onClose();
      return;
    }

    if (lower.endsWith('.mmd')) {
      const res = mermaidMindmapToTree(text);
      if (!res.ok) {
        setErrorMsg(`Mermaid 导图格式无效：${res.error}`);
        return;
      }
      onImportPayload(
        {
          title: res.value.title || baseName,
          sheets: [
            {
              id: `sheet-mmd-${Date.now()}`,
              title: res.value.title || baseName,
              root: res.value,
              relationships: [],
              floatingTopics: [],
              zones: [],
              layout: 'both',
              branchStyle: 'curve',
            },
          ],
        },
        replaceMode,
      );
      onClose();
      return;
    }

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

  const handleImportBinaryOrTextFile = async (file: File) => {
    const buf = new Uint8Array(await file.arrayBuffer());
    await handleImportBytesAndName(file.name, buf);
  };

  const handlePickImportFile = async () => {
    setErrorMsg(null);
    try {
      const res = await pickLocalFileWithDialog({
        title: '选择导图导入文件',
        filters: [
          { name: '支持的导图格式', extensions: ['xmind', 'mm', 'mmd', 'opml', 'xml', 'md', 'markdown', 'json', 'txt'] },
          { name: 'Xmind / FreeMind 导图', extensions: ['xmind', 'mm'] },
          { name: 'Markdown / Mermaid / OPML / JSON', extensions: ['md', 'markdown', 'mmd', 'opml', 'xml', 'json'] },
        ],
      });
      if (res.handled) {
        if (res.file) {
          await handleImportBytesAndName(res.file.name, res.file.bytes);
        }
        return;
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '打开文件对话框失败');
      return;
    }
    fileInputRef.current?.click();
  };

  const handleConfirmTextImport = () => {
    setErrorMsg(null);
    const trimmed = textValue.replace(/^\uFEFF/, '').trim();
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
    if (importTab === 'mermaid') {
      const res = mermaidMindmapToTree(trimmed);
      if (!res.ok) {
        setErrorMsg(`Mermaid 导图语法无效：${res.error}`);
        return;
      }
      onImportPayload(
        {
          title: res.value.title || 'Mermaid 导入导图',
          sheets: [
            {
              id: `sheet-mmd-${Date.now()}`,
              title: res.value.title || '画布 1',
              root: res.value,
              relationships: [],
              floatingTopics: [],
              zones: [],
              layout: 'both',
              branchStyle: 'curve',
            },
          ],
        },
        replaceMode,
      );
      onClose();
      return;
    }
    if (importTab === 'freemind') {
      const res = freemindXmlToTree(trimmed);
      if (!res.ok) {
        setErrorMsg(`FreeMind XML 无效：${res.error}`);
        return;
      }
      onImportPayload(
        {
          title: res.value.title || 'FreeMind 导入导图',
          sheets: [
            {
              id: `sheet-mm-${Date.now()}`,
              title: res.value.title || '画布 1',
              root: res.value,
              relationships: [],
              floatingTopics: [],
              zones: [],
              layout: 'both',
              branchStyle: 'curve',
            },
          ],
        },
        replaceMode,
      );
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
    { id: 'office', label: 'Word/PPT', icon: <Presentation className="w-3.5 h-3.5" /> },
    { id: 'svg', label: '图像/PDF', icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { id: 'markdown', label: 'Markdown', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'mermaid', label: 'Mermaid', icon: <GitBranch className="w-3.5 h-3.5" /> },
    { id: 'csv', label: 'Excel CSV', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'opml', label: 'OPML', icon: <ListTree className="w-3.5 h-3.5" /> },
    { id: 'json', label: 'JSON', icon: <Code2 className="w-3.5 h-3.5" /> },
  ];

  const importTabs: Array<{ id: ImportFormatTab; label: string; icon: React.ReactNode }> = [
    { id: 'file', label: '文件导入', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    { id: 'markdown', label: 'Markdown', icon: <FileText className="w-3.5 h-3.5" /> },
    { id: 'mermaid', label: 'Mermaid', icon: <GitBranch className="w-3.5 h-3.5" /> },
    { id: 'freemind', label: 'FreeMind', icon: <ListTree className="w-3.5 h-3.5" /> },
    { id: 'opml', label: 'OPML', icon: <ListTree className="w-3.5 h-3.5" /> },
    { id: 'json', label: 'JSON', icon: <Code2 className="w-3.5 h-3.5" /> },
  ];

  const modalNode = (
    <div
      data-testid="mindmap-io-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] select-none"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-modal vk-surface-modal overflow-hidden flex flex-col max-h-[82vh]"
      >
        {/* Header */}
        <div className="h-11 px-4 border-b border-border-default flex items-center justify-between bg-canvas-sidebar shrink-0">
          <div className="flex items-center gap-2">
            {mode === 'export' ? (
              <Download className="w-4 h-4 text-brand-primary" />
            ) : (
              <Upload className="w-4 h-4 text-brand-primary" />
            )}
            <span className="text-ui font-semibold text-fg-primary">
              {mode === 'export' ? '导出导图' : '导入导图'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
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
                    setSavedNativePath(null);
                    if (mode === 'export') setExportTab(t.id as ExportFormatTab);
                    else setImportTab(t.id as ImportFormatTab);
                  }}
                  className={`h-7 px-2.5 rounded-control text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'bg-brand-subtle text-intent-info-fg border border-brand-border'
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
            <div className="flex items-center gap-1 text-ui-xs">
              <button
                type="button"
                onClick={() => setReplaceMode('replace-sheet')}
                className={`px-2 py-1 rounded-item transition-colors ${
                  replaceMode === 'replace-sheet'
                    ? 'bg-brand-subtle text-intent-info-fg'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                覆盖当前
              </button>
              <button
                type="button"
                onClick={() => setReplaceMode('new-doc')}
                className={`px-2 py-1 rounded-item transition-colors ${
                  replaceMode === 'new-doc'
                    ? 'bg-brand-subtle text-intent-info-fg'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                新建文档
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-3 min-h-editor-md">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xmind,.mm,.mmd,.opml,.xml,.md,.markdown,.json,.txt"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportBinaryOrTextFile(f);
              e.target.value = '';
            }}
          />

          {mode === 'export' && exportTab === 'xmind' && activeDoc && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 py-6">
              <div className="w-12 h-12 rounded-modal bg-brand-subtle border border-brand-border flex items-center justify-center">
                <FileArchive className="w-6 h-6 text-intent-info-fg" />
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
                className="h-8 px-4 rounded-track text-xs font-medium vk-btn-primary flex items-center gap-1.5"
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
                  className="h-7 px-3 rounded-control text-xs font-medium vk-btn-primary flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>高清 PNG (2x)</span>
                </button>
                <button
                  type="button"
                  data-testid="export-svg-btn"
                  onClick={() => void handleDownloadText()}
                  className="h-7 px-3 rounded-control text-xs font-medium vk-btn-ghost border border-border-default flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>矢量 SVG</span>
                </button>
                <button
                  type="button"
                  data-testid="export-pdf-btn"
                  onClick={handlePrintPdf}
                  className="h-7 px-3 rounded-control text-xs font-medium vk-btn-ghost border border-border-default flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>打印 / PDF</span>
                </button>
              </div>
              <div
                className="flex-1 min-h-52 max-h-panel-lg rounded-panel border border-border-default bg-canvas-code overflow-auto flex items-center justify-center p-2"
                dangerouslySetInnerHTML={{ __html: textValue }}
              />
            </div>
          )}

          {mode === 'export' && exportTab === 'office' && sheet && (
            <div className="flex-1 grid grid-cols-2 gap-3 py-4">
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 flex flex-col items-center justify-center gap-3 text-center">
                <FileText className="w-7 h-7 text-sky-400" />
                <div>
                  <div className="text-sm font-semibold text-fg-primary">Word 文档 (.docx)</div>
                  <div className="text-ui-xs text-fg-muted mt-1">
                    标准 OOXML 标题层级、任务进度与节点备注
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="export-docx-btn"
                  disabled={isExporting}
                  onClick={() => void handleDownloadOffice('docx')}
                  className="h-8 px-4 rounded-track text-xs font-medium vk-btn-primary flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出 .docx</span>
                </button>
              </div>
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 flex flex-col items-center justify-center gap-3 text-center">
                <Presentation className="w-7 h-7 text-amber-400" />
                <div>
                  <div className="text-sm font-semibold text-fg-primary">PowerPoint (.pptx)</div>
                  <div className="text-ui-xs text-fg-muted mt-1">
                    按演说引擎自动生成封面、总览与分枝幻灯片
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="export-pptx-btn"
                  disabled={isExporting}
                  onClick={() => void handleDownloadOffice('pptx')}
                  className="h-8 px-4 rounded-track text-xs font-medium vk-btn-primary flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>导出 .pptx</span>
                </button>
              </div>
            </div>
          )}

          {mode === 'export' &&
            (exportTab === 'markdown' ||
              exportTab === 'mermaid' ||
              exportTab === 'csv' ||
              exportTab === 'opml' ||
              exportTab === 'json') && (
              <textarea
                readOnly
                value={textValue}
                rows={12}
                className="w-full flex-1 p-3 rounded-panel bg-black/35 border border-border-default text-xs font-mono text-fg-primary focus:outline-none select-text resize-none"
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
              className="flex-1 flex flex-col items-center justify-center gap-3 py-8 rounded-surface border border-dashed border-border-default bg-white/[0.02]"
            >
              <FolderOpen className="w-8 h-8 text-brand-primary" />
              <div className="text-xs text-fg-secondary">
                拖入或选择 `.xmind` / `.mm` (FreeMind) / `.mmd` (Mermaid) / `.opml` / `.md` / `.json` 文件
              </div>
              <button
                type="button"
                data-testid="import-file-picker-btn"
                onClick={() => void handlePickImportFile()}
                className="h-8 px-4 rounded-track text-xs font-medium vk-btn-primary flex items-center gap-1.5"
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
                  : importTab === 'mermaid'
                  ? 'mindmap\n  root((中心主题))\n    分支 A\n      子要点 1'
                  : importTab === 'freemind'
                  ? '<map version="1.0.1"><node TEXT="中心主题"><node TEXT="分支 1"/></node></map>'
                  : importTab === 'opml'
                  ? '<?xml version="1.0"?><opml version="2.0"><body><outline text="中心主题" /></body></opml>'
                  : '{"format":"selfwork-mindmap-v2","sheets":[...]}'
              }
              className="w-full flex-1 p-3 rounded-panel bg-black/35 border border-border-default text-xs font-mono text-fg-primary placeholder:text-fg-muted focus:outline-none focus:border-brand-primary select-text resize-none"
            />
          )}

          {errorMsg && (
            <div
              data-testid="io-error-banner"
              className="px-3 py-2 rounded-control bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div
              data-testid="io-status-banner"
              className="px-3 py-2 rounded-control bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-200 flex items-center justify-between gap-2"
            >
              <span className="break-all">{statusMsg}</span>
              {savedNativePath && (
                <button
                  type="button"
                  data-testid="io-reveal-folder-btn"
                  onClick={() => void revealSavedFile(savedNativePath)}
                  className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-100 text-ui-xs flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <FolderSearch className="w-3 h-3" />
                  <span>打开所在文件夹</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border-subtle flex items-center justify-between bg-canvas-sidebar shrink-0">
          <div className="flex items-center gap-2">
            {mode === 'export' && exportTab !== 'xmind' && exportTab !== 'office' && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="h-7 px-2.5 rounded-control text-xs vk-btn-ghost border border-border-default flex items-center gap-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? '已复制' : '复制'}</span>
                </button>
                {exportTab !== 'svg' && (
                  <button
                    type="button"
                    data-testid="export-text-download-btn"
                    onClick={() => void handleDownloadText()}
                    className="h-7 px-2.5 rounded-control text-xs font-medium vk-btn-primary flex items-center gap-1"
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
              className="h-7 px-3 rounded-control text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover"
            >
              {mode === 'export' ? '关闭' : '取消'}
            </button>
            {mode === 'import' && importTab !== 'file' && (
              <button
                type="button"
                data-testid="import-confirm-btn"
                onClick={handleConfirmTextImport}
                className="h-7 px-3 rounded-control text-xs font-medium vk-btn-primary"
              >
                导入
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
