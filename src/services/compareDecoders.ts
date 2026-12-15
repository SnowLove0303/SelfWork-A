import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  CompareDecoderKind,
  CompareFileRef,
  CompareOutlineItem,
  ComparePdfPageText,
  CompareTabularSheet,
  CompareTextBlock,
  DecodedCompareDocument,
} from '../types/compare.ts';
import { resolveFormatSpec } from '../components/compare/formatRegistry.ts';
import {
  convertOfficeToPdf,
  fetchCompareFileBytesFast,
  getLocalRawStreamUrl,
  getNativePreviewCapability,
  isNativeHandlerTripped,
  isNativePreviewRuntimeEnabled,
  probeCachedOfficePdf,
  readCompareFileBytes,
  resolveNativeBreakerKey,
} from './compareBridge.ts';
import { loadDocBlocks, loadDocPages } from './docsDb.ts';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const MAX_TABULAR_ROWS_PER_SHEET = 5000;
const MAX_FAST_DECODED_CACHE = 16;
const indexingPromiseCache = new Map<string, Promise<DecodedCompareDocument>>();
const decodedFastCache = new Map<string, DecodedCompareDocument>();

function buildCacheKey(fileRef: CompareFileRef): string {
  return `${fileRef.sourceKind}:${fileRef.path}::${fileRef.modifiedMs}::${fileRef.sizeBytes}`;
}

function getCachedDecodedDoc(fileRef: CompareFileRef): DecodedCompareDocument | null {
  const key = buildCacheKey(fileRef);
  const hit = decodedFastCache.get(key);
  if (!hit) return null;
  // Refresh LRU recency
  decodedFastCache.delete(key);
  decodedFastCache.set(key, hit);
  return hit;
}

function setCachedDecodedDoc(doc: DecodedCompareDocument): void {
  if (doc.decoderKind === 'doc' && doc.fileRef.sourceKind === 'local_file') {
    // Do not pin temporary pre-conversion fallback; wait for converted PDF
    return;
  }
  const key = buildCacheKey(doc.fileRef);
  if (decodedFastCache.has(key)) {
    decodedFastCache.delete(key);
  } else if (decodedFastCache.size >= MAX_FAST_DECODED_CACHE) {
    const oldest = decodedFastCache.keys().next().value;
    if (oldest) decodedFastCache.delete(oldest);
  }
  decodedFastCache.set(key, doc);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const mdParser = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  breaks: true,
  highlight(str: string, lang: string): string {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return `<pre class="hljs"><code class="language-${escapeHtml(lang)}">${hljs.highlight(str, {
          language: lang,
          ignoreIllegals: true,
        }).value}</code></pre>`;
      } catch {
        // Fallback to plain escaped pre block
      }
    }
    return `<pre class="hljs"><code>${escapeHtml(str)}</code></pre>`;
  },
});

function sanitizeRenderedHtml(rawHtml: string): string {
  if (typeof window === 'undefined' || typeof DOMPurify?.sanitize !== 'function') {
    return rawHtml;
  }
  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'style', 'form'],
  });
}

function attachBlockIndices(html: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let cursor = 0;
  doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, pre, table, blockquote').forEach((el) => {
    el.setAttribute('data-block-index', String(cursor++));
  });
  return doc.body.innerHTML;
}

export function renderMarkdownToSafeHtml(md: string): string {
  const rendered = mdParser.render(String(md || ''));
  const sanitized = sanitizeRenderedHtml(rendered);
  return attachBlockIndices(sanitized);
}

function decodeTextSmart(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) return '';
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

function buildTextBlocksAndOutline(lines: string[], isMarkdown: boolean): {
  textBlocks: CompareTextBlock[];
  outline: CompareOutlineItem[];
} {
  const textBlocks: CompareTextBlock[] = [];
  const outline: CompareOutlineItem[] = [];
  let idx = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    let headingLevel: number | undefined;
    let display = trimmed;
    if (isMarkdown) {
      const m = /^(#{1,6})\s+(.+)$/.exec(trimmed);
      if (m) {
        headingLevel = m[1].length;
        display = m[2].replace(/#+\s*$/, '').trim();
        outline.push({
          id: `toc-${idx}`,
          title: display,
          level: headingLevel,
          anchorIndex: idx,
        });
      }
    }
    textBlocks.push({
      index: idx,
      id: `blk-${idx}`,
      text: display,
      headingLevel,
    });
    idx += 1;
  }

  return { textBlocks, outline };
}

function extractHtmlOutlineAndBlocks(html: string): {
  outline: CompareOutlineItem[];
  textBlocks: CompareTextBlock[];
  plainText: string;
} {
  if (typeof DOMParser === 'undefined') {
    return { outline: [], textBlocks: [], plainText: '' };
  }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const outline: CompareOutlineItem[] = [];
  const textBlocks: CompareTextBlock[] = [];
  const blockNodes = parsed.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, tr, pre, blockquote');

  let idx = 0;
  blockNodes.forEach((el) => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const tag = el.tagName.toLowerCase();
    let headingLevel: number | undefined;
    if (tag.startsWith('h') && tag.length === 2) {
      const lv = Number(tag[1]);
      if (lv >= 1 && lv <= 6) {
        headingLevel = lv;
        outline.push({
          id: `docx-toc-${idx}`,
          title: text,
          level: lv,
          anchorIndex: idx,
        });
      }
    }
    textBlocks.push({
      index: idx,
      id: `docx-blk-${idx}`,
      text,
      headingLevel,
    });
    idx += 1;
  });

  if (textBlocks.length === 0) {
    const fallback = (parsed.body.textContent || '').trim();
    if (fallback) {
      const lines = fallback.split(/\n+/).map((l) => l.trim()).filter(Boolean);
      lines.forEach((line, i) => {
        textBlocks.push({ index: i, id: `docx-line-${i}`, text: line });
      });
    }
  }

  return {
    outline,
    textBlocks,
    plainText: textBlocks.map((b) => b.text).join('\n'),
  };
}

async function decodeMarkdownOrText(
  fileRef: CompareFileRef,
  isMarkdown: boolean,
  signal?: AbortSignal
): Promise<DecodedCompareDocument> {
  const { bytes, updatedRef } = await fetchCompareFileBytesFast(fileRef, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const formatSpec = resolveFormatSpec(updatedRef.ext || updatedRef.name);
  const text = decodeTextSmart(bytes);
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const { textBlocks, outline } = buildTextBlocksAndOutline(lines, isMarkdown);
  const htmlContent = isMarkdown ? renderMarkdownToSafeHtml(text) : undefined;

  return {
    fileRef: updatedRef,
    formatSpec,
    title: updatedRef.name,
    decoderKind: isMarkdown ? 'markdown' : 'text',
    indexed: true,
    plainText: text,
    textBlocks,
    outline,
    htmlContent,
    markdownContent: isMarkdown ? text : undefined,
    warnings: [],
    loadedAtMs: Date.now(),
  };
}

async function decodeInternalSwDoc(fileRef: CompareFileRef): Promise<DecodedCompareDocument> {
  const formatSpec = resolveFormatSpec('swdoc');
  const pageId = fileRef.internalPageId || fileRef.path.replace(/^swdoc:\/\//, '');
  const pages = await loadDocPages();
  const page = pages.find((p) => p.id === pageId);
  const blocks = await loadDocBlocks(pageId);

  const mdLines: string[] = [];
  const headingPrefixMap: Record<string, string> = {
    h1: '# ',
    h2: '## ',
    h3: '### ',
    bullet: '- ',
    numbered: '1. ',
    quote: '> ',
    callout: '> ',
  };

  for (const blk of blocks) {
    const content = String(blk.content || '').trim();
    if (!content) continue;
    if (blk.blockType === 'code') {
      mdLines.push('```\n' + content + '\n```');
    } else if (blk.blockType === 'todo') {
      const checked = Boolean(blk.properties?.checked);
      mdLines.push(`- [${checked ? 'x' : ' '}] ${content}`);
    } else {
      const prefix = headingPrefixMap[blk.blockType] ?? '';
      mdLines.push(`${prefix}${content}`);
    }
  }

  const markdown = mdLines.join('\n\n');
  const { textBlocks, outline } = buildTextBlocksAndOutline(mdLines, true);

  return {
    fileRef,
    formatSpec,
    title: page?.title || fileRef.name,
    decoderKind: 'swdoc',
    indexed: true,
    plainText: markdown,
    textBlocks,
    outline,
    htmlContent: renderMarkdownToSafeHtml(markdown),
    markdownContent: markdown,
    warnings: [],
    loadedAtMs: Date.now(),
  };
}

/**
 * Fast zero-pre-decode open for PDF: streams straight to Chrome PDFium / PDF.js
 * without reading or extracting text from all pages upfront.
 */
async function openPdfFast(fileRef: CompareFileRef, signal?: AbortSignal): Promise<DecodedCompareDocument> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const formatSpec = resolveFormatSpec('pdf');
  if (fileRef.sourceKind === 'local_file') {
    const streamUrl = await getLocalRawStreamUrl(fileRef.path);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (streamUrl) {
      return {
        fileRef,
        formatSpec,
        title: fileRef.name,
        decoderKind: 'pdf',
        indexed: false,
        plainText: '',
        textBlocks: [],
        outline: [],
        streamUrl,
        warnings: [],
        loadedAtMs: Date.now(),
      };
    }
  }

  const { bytes, updatedRef, streamUrl } = await fetchCompareFileBytesFast(fileRef, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  return {
    fileRef: updatedRef,
    formatSpec,
    title: updatedRef.name,
    decoderKind: 'pdf',
    indexed: false,
    plainText: '',
    textBlocks: [],
    outline: [],
    streamUrl,
    binaryData: bytes,
    warnings: [],
    loadedAtMs: Date.now(),
  };
}

/**
 * Fast zero-pre-decode open for `.docx`: passes bytes straight to `docx-preview`
 * without blocking on synchronous `mammoth` HTML parsing.
 */
async function openDocxFast(fileRef: CompareFileRef, signal?: AbortSignal): Promise<DecodedCompareDocument> {
  const { bytes, updatedRef, streamUrl } = await fetchCompareFileBytesFast(fileRef, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const formatSpec = resolveFormatSpec(updatedRef.ext || updatedRef.name);
  return {
    fileRef: updatedRef,
    formatSpec,
    title: updatedRef.name,
    decoderKind: 'docx',
    indexed: false,
    plainText: '',
    textBlocks: [],
    outline: [],
    streamUrl,
    binaryData: bytes,
    warnings: [],
    loadedAtMs: Date.now(),
  };
}

const OFFICE_CONVERTER_NOTICE_POLICY: Readonly<
  Record<string, { immediate: string; upgraded: string }>
> = {
  'LibreOffice': {
    immediate: '当前由本地 LibreOffice 回退转换渲染（如排版偏差请确认本机 WPS / Word 可用后重试）',
    upgraded: '当前由本地 LibreOffice 回退转换渲染（如排版偏差请确认本机 WPS / Word 可用后重试）',
  },
  'LibreOffice-Cache': {
    immediate: '当前由本地 LibreOffice 回退转换渲染（如排版偏差请确认本机 WPS / Word 可用后重试）',
    upgraded: '当前由本地 LibreOffice 回退转换渲染（如排版偏差请确认本机 WPS / Word 可用后重试）',
  },
  'Cache': {
    immediate: '已命中本地印刷级 PDF 缓存（秒开）',
    upgraded: '已切换为本地印刷级 PDF 缓存',
  },
};

function formatOfficePdfNotice(
  converterName?: string | null,
  isImmediateCacheHit = false
): string {
  const entry = converterName ? OFFICE_CONVERTER_NOTICE_POLICY[converterName] : undefined;
  if (entry) {
    return isImmediateCacheHit ? entry.immediate : entry.upgraded;
  }
  return `已通过 ${converterName || 'Office'} 直转为印刷级 PDF 视图`;
}

/**
 * Direct Office `.doc` open: converts `.doc -> .pdf` (cached) and streams directly to native PDFium
 * to guarantee print-exact layout with zero `.doc -> .docx -> docx-preview` margin drift.
 */
async function openLegacyDocFast(fileRef: CompareFileRef, signal?: AbortSignal): Promise<DecodedCompareDocument> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const formatSpec = resolveFormatSpec('doc');
  const probed = await probeCachedOfficePdf(fileRef);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  if (probed.info.status === 'converted' && (probed.streamUrl || probed.pdfPath)) {
    return {
      fileRef,
      formatSpec,
      title: fileRef.name,
      decoderKind: 'pdf',
      indexed: false,
      plainText: '',
      textBlocks: [],
      outline: [],
      streamUrl: probed.streamUrl,
      convertedPdfPath: probed.pdfPath,
      docConversion: probed.info,
      warnings: [formatOfficePdfNotice(probed.info.converterName, true)],
      loadedAtMs: Date.now(),
    };
  }

  const text = probed.fallbackText || '';
  const lines = text ? text.split(/\n+/) : [];
  const { textBlocks, outline } = buildTextBlocksAndOutline(lines, false);

  return {
    fileRef,
    formatSpec,
    title: fileRef.name,
    decoderKind: 'doc',
    indexed: true,
    plainText: text,
    textBlocks,
    outline,
    docConversion: probed.info,
    warnings: probed.info.reason ? [probed.info.reason] : [],
    loadedAtMs: Date.now(),
  };
}

/**
 * Background-upgrades an uncached `.doc` fallback document into a print-exact PDF view once ready.
 */
export async function upgradeLegacyDocToPdfAsync(
  doc: DecodedCompareDocument
): Promise<DecodedCompareDocument | null> {
  const converted = await convertOfficeToPdf(doc.fileRef);
  if (converted.info.status === 'converted' && (converted.streamUrl || converted.pdfPath)) {
    const upgraded: DecodedCompareDocument = {
      ...doc,
      decoderKind: 'pdf',
      indexed: false,
      streamUrl: converted.streamUrl,
      convertedPdfPath: converted.pdfPath,
      docConversion: converted.info,
      warnings: [formatOfficePdfNotice(converted.info.converterName, false)],
    };
    setCachedDecodedDoc(upgraded);
    return upgraded;
  }
  return null;
}

/**
 * Fast open for `.xlsx` / `.xls` / `.csv`: passes bytes immediately to `@js-preview/excel`
 * and defers 5,000-row SheetJS matrix/search indexing until Search, Diff, or Lookup Grid is used.
 */
async function openTabularFast(fileRef: CompareFileRef, signal?: AbortSignal): Promise<DecodedCompareDocument> {
  const { bytes, updatedRef, streamUrl } = await fetchCompareFileBytesFast(fileRef, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const formatSpec = resolveFormatSpec(updatedRef.ext || updatedRef.name);

  let normalizedXlsxBytes: Uint8Array | undefined;
  if (updatedRef.ext === 'xls' || updatedRef.ext === 'csv') {
    try {
      const workbook =
        updatedRef.ext === 'csv'
          ? XLSX.read(decodeTextSmart(bytes), { type: 'string' })
          : XLSX.read(bytes, { type: 'array' });
      const convertedBuf = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
      normalizedXlsxBytes = new Uint8Array(convertedBuf);
    } catch {
      normalizedXlsxBytes = undefined;
    }
  }

  return {
    fileRef: updatedRef,
    formatSpec,
    title: updatedRef.name,
    decoderKind: 'tabular',
    indexed: false,
    plainText: '',
    textBlocks: [],
    outline: [],
    streamUrl,
    binaryData: updatedRef.ext === 'xlsx' ? bytes : undefined,
    normalizedXlsxBytes,
    warnings: [],
    loadedAtMs: Date.now(),
  };
}

async function resolvePdfBytes(doc: DecodedCompareDocument): Promise<Uint8Array> {
  if (doc.binaryData && doc.binaryData.byteLength > 0) {
    return doc.binaryData;
  }
  if (doc.streamUrl) {
    const res = await fetch(doc.streamUrl);
    if (res.ok) {
      return new Uint8Array(await res.arrayBuffer());
    }
  }
  if (doc.convertedPdfPath) {
    const { bytes } = await readCompareFileBytes({
      ...doc.fileRef,
      path: doc.convertedPdfPath,
      ext: 'pdf',
    });
    return bytes;
  }
  const { bytes } = await readCompareFileBytes(doc.fileRef);
  return bytes;
}

async function indexPdfDocumentLazy(doc: DecodedCompareDocument): Promise<DecodedCompareDocument> {
  const bytes = await resolvePdfBytes(doc);
  const copy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const pdf = await loadingTask.promise;

  const pdfPages: ComparePdfPageText[] = [];
  const textBlocks: CompareTextBlock[] = [];
  let totalChars = 0;

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const parts: string[] = [];
    for (const item of tc.items) {
      if ('str' in item && item.str) {
        parts.push(item.str);
        if ('hasEOL' in item && item.hasEOL) {
          parts.push('\n');
        } else {
          parts.push(' ');
        }
      }
    }
    const pageText = parts.join('').replace(/[ \t]+\n/g, '\n').trim();
    totalChars += pageText.length;
    pdfPages.push({ pageNumber: p, text: pageText, charCount: pageText.length });

    const pageLines = pageText ? pageText.split(/\n+/).map((l) => l.trim()).filter(Boolean) : [];
    for (const line of pageLines) {
      textBlocks.push({
        index: textBlocks.length,
        id: `pdf-p${p}-${textBlocks.length}`,
        pageNumber: p,
        text: line,
      });
    }
  }

  const isScannedPdf = pdf.numPages > 0 && totalChars === 0;
  const warnings = [...doc.warnings];
  if (isScannedPdf) {
    warnings.push('该 PDF 未检测到可提取文本层（可能是纯图像扫描件），原貌翻页查看正常，已暂停字符级 Diff。');
  }

  let outline: CompareOutlineItem[] = [];
  try {
    const rawOutline = await pdf.getOutline();
    if (Array.isArray(rawOutline)) {
      outline = rawOutline.slice(0, 80).map((item, idx) => ({
        id: `pdf-toc-${idx}`,
        title: String(item.title || `书签 ${idx + 1}`),
        level: 1,
        anchorIndex: idx,
      }));
    }
  } catch {
    outline = [];
  }

  await loadingTask.destroy();

  return {
    ...doc,
    indexed: true,
    binaryData: doc.binaryData ?? bytes,
    pdfPages,
    isScannedPdf,
    outline,
    textBlocks,
    plainText: textBlocks.map((b) => b.text).join('\n'),
    warnings,
  };
}

async function indexDocxDocumentLazy(doc: DecodedCompareDocument): Promise<DecodedCompareDocument> {
  const bytes = doc.binaryData ?? (await fetchCompareFileBytesFast(doc.fileRef)).bytes;
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const safeHtml = sanitizeRenderedHtml(result.value || '');
  const { outline, textBlocks, plainText } = extractHtmlOutlineAndBlocks(safeHtml);
  return {
    ...doc,
    indexed: true,
    binaryData: bytes,
    htmlContent: safeHtml,
    outline,
    textBlocks,
    plainText,
  };
}

async function indexTabularDocumentLazy(doc: DecodedCompareDocument): Promise<DecodedCompareDocument> {
  let bytes = doc.binaryData ?? doc.normalizedXlsxBytes;
  let ext = doc.fileRef.ext;
  if (!bytes) {
    bytes = (await fetchCompareFileBytesFast(doc.fileRef)).bytes;
  } else if (doc.normalizedXlsxBytes) {
    ext = 'xlsx';
  }

  const workbook =
    ext === 'csv'
      ? XLSX.read(decodeTextSmart(bytes), { type: 'string' })
      : XLSX.read(bytes, { type: 'array' });

  const sheets: CompareTabularSheet[] = [];
  const textBlocks: CompareTextBlock[] = [];
  const textLines: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    const maxCols = rawMatrix.reduce((mx, row) => Math.max(mx, Array.isArray(row) ? row.length : 0), 0);
    const headerRaw = rawMatrix.length > 0 && Array.isArray(rawMatrix[0]) ? rawMatrix[0] : [];
    const headers = Array.from({ length: Math.max(1, maxCols) }, (_, idx) => {
      const h = String(headerRaw[idx] ?? '').trim();
      return h || `列 ${idx + 1}`;
    });

    const dataSlice = rawMatrix.slice(1, 1 + MAX_TABULAR_ROWS_PER_SHEET);
    const truncated = rawMatrix.length - 1 > MAX_TABULAR_ROWS_PER_SHEET;
    const rows: string[][] = dataSlice.map((row) =>
      Array.from({ length: headers.length }, (_, idx) => String((Array.isArray(row) ? row[idx] : '') ?? ''))
    );

    sheets.push({
      name: sheetName,
      headers,
      rows,
      totalRows: Math.max(0, rawMatrix.length - 1),
      totalCols: headers.length,
      truncated,
    });

    textLines.push(`# [${sheetName}] ${headers.join(' | ')}`);
    rows.forEach((r, rowIdx) => {
      const joined = r.join(' | ').trim();
      if (!joined) return;
      textLines.push(joined);
      textBlocks.push({
        index: textBlocks.length,
        id: `tbl-${sheetName}-${rowIdx}`,
        sheetName,
        rowIndex: rowIdx,
        text: joined,
      });
    });
  }

  const warnings = [...doc.warnings];
  if (sheets.some((s) => s.truncated)) {
    warnings.push(`部分工作表行数超过 ${MAX_TABULAR_ROWS_PER_SHEET} 行，检索仅索引前段数据以保障交互流畅。`);
  }

  return {
    ...doc,
    indexed: true,
    sheets,
    plainText: textLines.join('\n'),
    textBlocks,
    outline: sheets.map((s, idx) => ({
      id: `sheet-${idx}`,
      title: `${s.name} (${s.totalRows} 行)`,
      level: 1,
      anchorIndex: idx,
    })),
    warnings,
  };
}

/**
 * Lazily extracts text blocks, sheets, and outline on demand when Search, Diff, or Grid view requires it.
 */
export async function ensureCompareDocumentIndexed(
  doc: DecodedCompareDocument
): Promise<DecodedCompareDocument> {
  if (doc.indexed) return doc;
  const cacheKey = `${doc.fileRef.id}::${doc.loadedAtMs}`;
  const inflight = indexingPromiseCache.get(cacheKey);
  if (inflight) return inflight;

  const job = (async () => {
    try {
      let sourceDoc = doc;
      // If opened via Native Shell Previewer, hydrate stream/bytes lazily on first Search/Diff
      if (
        sourceDoc.nativePreviewAvailable &&
        !sourceDoc.binaryData &&
        !sourceDoc.streamUrl &&
        !sourceDoc.normalizedXlsxBytes
      ) {
        const hydrated = await decodeDocumentWithoutNative(sourceDoc.fileRef);
        sourceDoc = {
          ...hydrated,
          nativePreviewAvailable: sourceDoc.nativePreviewAvailable,
          nativeHandlerName: sourceDoc.nativeHandlerName,
          nativeClsid: sourceDoc.nativeClsid,
          loadedAtMs: sourceDoc.loadedAtMs,
        };
      }

      let indexedDoc: DecodedCompareDocument;
      if (sourceDoc.decoderKind === 'pdf') indexedDoc = await indexPdfDocumentLazy(sourceDoc);
      else if (sourceDoc.decoderKind === 'docx') indexedDoc = await indexDocxDocumentLazy(sourceDoc);
      else if (sourceDoc.decoderKind === 'tabular') indexedDoc = await indexTabularDocumentLazy(sourceDoc);
      else indexedDoc = { ...sourceDoc, indexed: true };
      setCachedDecodedDoc(indexedDoc);
      return indexedDoc;
    } finally {
      indexingPromiseCache.delete(cacheKey);
    }
  })();

  indexingPromiseCache.set(cacheKey, job);
  return job;
}

/**
 * Converts a local `.docx` document to cached print-exact PDF when requested by the user on Desktop.
 */
export async function convertDocxDocToPrintPdf(
  doc: DecodedCompareDocument
): Promise<DecodedCompareDocument> {
  const converted = await convertOfficeToPdf(doc.fileRef);
  if (converted.info.status === 'converted' && (converted.streamUrl || converted.pdfPath)) {
    return {
      ...doc,
      decoderKind: 'pdf',
      indexed: false,
      streamUrl: converted.streamUrl,
      convertedPdfPath: converted.pdfPath,
      docConversion: converted.info,
      warnings: [formatOfficePdfNotice(converted.info.converterName, false)],
    };
  }
  throw new Error(converted.info.reason || '本机未检测到 LibreOffice / Word / WPS 排版引擎');
}

const DECODER_DISPATCH_TABLE: Record<
  CompareDecoderKind,
  (fileRef: CompareFileRef, signal?: AbortSignal) => Promise<DecodedCompareDocument>
> = {
  swdoc: (ref) => decodeInternalSwDoc(ref),
  markdown: (ref, signal) => decodeMarkdownOrText(ref, true, signal),
  text: (ref, signal) => decodeMarkdownOrText(ref, false, signal),
  docx: (ref, signal) => openDocxFast(ref, signal),
  doc: (ref, signal) => openLegacyDocFast(ref, signal),
  pdf: (ref, signal) => openPdfFast(ref, signal),
  tabular: (ref, signal) => openTabularFast(ref, signal),
  unsupported: async (ref) => ({
    fileRef: ref,
    formatSpec: resolveFormatSpec(ref.ext || ref.name),
    title: ref.name,
    decoderKind: 'unsupported',
    indexed: true,
    plainText: '',
    textBlocks: [],
    outline: [],
    warnings: [`暂不支持在工作台内直接预览 .${ref.ext || '未知'} 格式，可点击右侧按钮交由系统默认程序打开。`],
    loadedAtMs: Date.now(),
  }),
};

export async function decodeDocumentWithoutNative(
  fileRef: CompareFileRef,
  signal?: AbortSignal
): Promise<DecodedCompareDocument> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const spec =
    fileRef.sourceKind === 'internal_doc'
      ? resolveFormatSpec('swdoc')
      : resolveFormatSpec(fileRef.ext || fileRef.name);
  const decoder = DECODER_DISPATCH_TABLE[spec.decoderKind] ?? DECODER_DISPATCH_TABLE.unsupported;
  return await decoder(fileRef, signal);
}

export async function openCompareDocumentFast(
  fileRef: CompareFileRef,
  signal?: AbortSignal
): Promise<DecodedCompareDocument> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const spec =
    fileRef.sourceKind === 'internal_doc'
      ? resolveFormatSpec('swdoc')
      : resolveFormatSpec(fileRef.ext || fileRef.name);
  const isNativeEligible =
    isNativePreviewRuntimeEnabled(fileRef.sourceKind) &&
    (spec.decoderKind === 'doc' ||
      spec.decoderKind === 'docx' ||
      spec.decoderKind === 'tabular');

  const cached = getCachedDecodedDoc(fileRef);
  let trippedNativeMeta: { handlerName: string; clsid?: string } | null = null;

  if (cached) {
    if (cached.nativePreviewAvailable) {
      const cachedKey = resolveNativeBreakerKey(cached.nativeClsid, cached.fileRef.ext || cached.fileRef.name);
      if (!isNativeHandlerTripped(cachedKey)) {
        return cached;
      }
      trippedNativeMeta = {
        handlerName: cached.nativeHandlerName ?? '系统原生预览器',
        clsid: cached.nativeClsid,
      };
    } else if (!isNativeEligible) {
      return cached;
    } else {
      const cap = await getNativePreviewCapability(fileRef.ext || fileRef.name);
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const breakerKey = resolveNativeBreakerKey(cap.clsid, fileRef.ext || fileRef.name);
      if (!cap.supported) {
        return cached;
      }
      if (isNativeHandlerTripped(breakerKey)) {
        return {
          ...cached,
          nativePreviewAvailable: true,
          nativeHandlerName: cap.handlerName ?? '系统原生预览器',
          nativeClsid: cap.clsid ?? undefined,
        };
      }
    }
  }

  if (isNativeEligible && !trippedNativeMeta) {
    const cap = await getNativePreviewCapability(fileRef.ext || fileRef.name);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const breakerKey = resolveNativeBreakerKey(cap.clsid, fileRef.ext || fileRef.name);
    if (cap.supported) {
      if (!isNativeHandlerTripped(breakerKey)) {
        const nativeDoc: DecodedCompareDocument = {
          fileRef,
          formatSpec: spec,
          title: fileRef.name,
          decoderKind: spec.decoderKind,
          indexed: false,
          plainText: '',
          textBlocks: [],
          outline: [],
          nativePreviewAvailable: true,
          nativeHandlerName: cap.handlerName ?? '系统原生预览器',
          nativeClsid: cap.clsid ?? undefined,
          warnings: [],
          loadedAtMs: Date.now(),
        };
        setCachedDecodedDoc(nativeDoc);
        return nativeDoc;
      }
      trippedNativeMeta = {
        handlerName: cap.handlerName ?? '系统原生预览器',
        clsid: cap.clsid ?? undefined,
      };
    }
  }

  const doc = await decodeDocumentWithoutNative(fileRef, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!trippedNativeMeta) {
    setCachedDecodedDoc(doc);
    return doc;
  }
  return {
    ...doc,
    nativePreviewAvailable: true,
    nativeHandlerName: trippedNativeMeta.handlerName,
    nativeClsid: trippedNativeMeta.clsid,
  };
}

export const decodeCompareDocument = openCompareDocumentFast;
