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
import { convertLegacyDocToDocx, readCompareFileBytes } from './compareBridge.ts';
import { loadDocBlocks, loadDocPages } from './docsDb.ts';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const MAX_TABULAR_ROWS_PER_SHEET = 5000;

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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeDecodedHtml(rawHtml: string): string {
  if (typeof DOMParser === 'undefined') return rawHtml;
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  doc.querySelectorAll('script, iframe, object, embed, link[rel="import"], style').forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on') || ((name === 'href' || name === 'src') && val.startsWith('javascript:'))) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

function renderInlineMarkdownToHtml(line: string): string {
  let out = escapeHtml(line);
  out = out.replace(/`([^`]+)`/g, '<code class="vk-inline-code">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

export function renderMarkdownToSafeHtml(md: string): string {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inCodeFence = false;
  let codeLines: string[] = [];
  let inList: 'ul' | 'ol' | null = null;
  let blockCursor = 0;

  const closeList = () => {
    if (inList) {
      htmlParts.push(`</${inList}>`);
      inList = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (trimmed.startsWith('```')) {
      closeList();
      if (!inCodeFence) {
        inCodeFence = true;
        codeLines = [];
      } else {
        inCodeFence = false;
        htmlParts.push(
          `<pre data-block-index="${blockCursor++}"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`
        );
      }
      continue;
    }
    if (inCodeFence) {
      codeLines.push(raw);
      continue;
    }

    if (!trimmed) {
      closeList();
      continue;
    }

    // Simple pipe table block detection
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|/.test(lines[i + 1].trim())) {
      closeList();
      const parseCells = (rowStr: string) =>
        rowStr
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => renderInlineMarkdownToHtml(c.trim()));

      const headers = parseCells(raw);
      i += 1; // skip separator
      const rows: string[][] = [];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        i += 1;
        rows.push(parseCells(lines[i]));
      }
      htmlParts.push(
        `<table data-block-index="${blockCursor++}"><thead><tr>${headers
          .map((h) => `<th>${h}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      );
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      closeList();
      const level = headingMatch[1].length;
      htmlParts.push(
        `<h${level} data-block-index="${blockCursor++}">${renderInlineMarkdownToHtml(
          headingMatch[2]
        )}</h${level}>`
      );
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeList();
      htmlParts.push('<hr />');
      continue;
    }

    if (trimmed.startsWith('> ')) {
      closeList();
      htmlParts.push(
        `<blockquote data-block-index="${blockCursor++}">${renderInlineMarkdownToHtml(
          trimmed.slice(2)
        )}</blockquote>`
      );
      continue;
    }

    const ulMatch = /^[-*+]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      if (inList !== 'ul') {
        closeList();
        inList = 'ul';
        htmlParts.push('<ul>');
      }
      htmlParts.push(`<li data-block-index="${blockCursor++}">${renderInlineMarkdownToHtml(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      if (inList !== 'ol') {
        closeList();
        inList = 'ol';
        htmlParts.push('<ol>');
      }
      htmlParts.push(`<li data-block-index="${blockCursor++}">${renderInlineMarkdownToHtml(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    htmlParts.push(`<p data-block-index="${blockCursor++}">${renderInlineMarkdownToHtml(trimmed)}</p>`);
  }

  closeList();
  if (inCodeFence && codeLines.length > 0) {
    htmlParts.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  return htmlParts.join('\n');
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

async function decodeDocxBytes(
  fileRef: CompareFileRef,
  bytes: Uint8Array,
  extraWarnings: string[] = []
): Promise<DecodedCompareDocument> {
  const formatSpec = resolveFormatSpec(fileRef.ext || fileRef.name);
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const safeHtml = sanitizeDecodedHtml(result.value || '');
  const { outline, textBlocks, plainText } = extractHtmlOutlineAndBlocks(safeHtml);
  return {
    fileRef,
    formatSpec,
    title: fileRef.name,
    decoderKind: 'docx',
    plainText,
    textBlocks,
    outline,
    htmlContent: safeHtml,
    binaryData: bytes,
    warnings: extraWarnings,
    loadedAtMs: Date.now(),
  };
}

async function decodeMarkdownOrText(
  fileRef: CompareFileRef,
  isMarkdown: boolean
): Promise<DecodedCompareDocument> {
  const { bytes, updatedRef } = await readCompareFileBytes(fileRef);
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
    plainText: markdown,
    textBlocks,
    outline,
    htmlContent: renderMarkdownToSafeHtml(markdown),
    markdownContent: markdown,
    warnings: [],
    loadedAtMs: Date.now(),
  };
}

async function decodePdfDocument(fileRef: CompareFileRef): Promise<DecodedCompareDocument> {
  const { bytes, updatedRef } = await readCompareFileBytes(fileRef);
  const formatSpec = resolveFormatSpec('pdf');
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
  const warnings = isScannedPdf
    ? ['该 PDF 未检测到可提取文本层（可能是纯图像扫描件），原貌翻页查看正常，已暂停字符级 Diff。']
    : [];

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
    fileRef: updatedRef,
    formatSpec,
    title: updatedRef.name,
    decoderKind: 'pdf',
    plainText: textBlocks.map((b) => b.text).join('\n'),
    textBlocks,
    outline,
    binaryData: bytes,
    pdfPages,
    isScannedPdf,
    warnings,
    loadedAtMs: Date.now(),
  };
}

async function decodeTabularWorkbook(fileRef: CompareFileRef): Promise<DecodedCompareDocument> {
  const { bytes, updatedRef } = await readCompareFileBytes(fileRef);
  const formatSpec = resolveFormatSpec(updatedRef.ext || updatedRef.name);

  const workbook =
    updatedRef.ext === 'csv'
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

  let normalizedXlsxBytes: Uint8Array | undefined;
  if (updatedRef.ext === 'xls' || updatedRef.ext === 'csv') {
    try {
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
    plainText: textLines.join('\n'),
    textBlocks,
    outline: sheets.map((s, idx) => ({
      id: `sheet-${idx}`,
      title: `${s.name} (${s.totalRows} 行)`,
      level: 1,
      anchorIndex: idx,
    })),
    binaryData: updatedRef.ext === 'xlsx' ? bytes : undefined,
    normalizedXlsxBytes,
    sheets,
    warnings: sheets.some((s) => s.truncated)
      ? [`部分工作表行数超过 ${MAX_TABULAR_ROWS_PER_SHEET} 行，仅加载前段数据以保障交互流畅。`]
      : [],
    loadedAtMs: Date.now(),
  };
}

async function decodeLegacyDoc(fileRef: CompareFileRef): Promise<DecodedCompareDocument> {
  const formatSpec = resolveFormatSpec('doc');
  const converted = await convertLegacyDocToDocx(fileRef);

  if (converted.info.status === 'converted' && converted.docxBytes) {
    const docDecoded = await decodeDocxBytes(fileRef, converted.docxBytes, [
      `已通过本机 ${converted.info.converterName || 'Office'} 无头转换为高质量视图`,
    ]);
    return {
      ...docDecoded,
      docConversion: converted.info,
    };
  }

  const text = converted.fallbackText || '';
  const lines = text ? text.split(/\n+/) : [];
  const { textBlocks, outline } = buildTextBlocksAndOutline(lines, false);

  return {
    fileRef,
    formatSpec,
    title: fileRef.name,
    decoderKind: 'doc',
    plainText: text,
    textBlocks,
    outline,
    docConversion: converted.info,
    warnings: converted.info.reason ? [converted.info.reason] : [],
    loadedAtMs: Date.now(),
  };
}

const DECODER_DISPATCH_TABLE: Record<
  CompareDecoderKind,
  (fileRef: CompareFileRef) => Promise<DecodedCompareDocument>
> = {
  swdoc: (ref) => decodeInternalSwDoc(ref),
  markdown: (ref) => decodeMarkdownOrText(ref, true),
  text: (ref) => decodeMarkdownOrText(ref, false),
  docx: async (ref) => {
    const { bytes, updatedRef } = await readCompareFileBytes(ref);
    return decodeDocxBytes(updatedRef, bytes);
  },
  doc: (ref) => decodeLegacyDoc(ref),
  pdf: (ref) => decodePdfDocument(ref),
  tabular: (ref) => decodeTabularWorkbook(ref),
  unsupported: async (ref) => ({
    fileRef: ref,
    formatSpec: resolveFormatSpec(ref.ext || ref.name),
    title: ref.name,
    decoderKind: 'unsupported',
    plainText: '',
    textBlocks: [],
    outline: [],
    warnings: [`暂不支持在工作台内直接预览 .${ref.ext || '未知'} 格式，可点击右侧按钮交由系统默认程序打开。`],
    loadedAtMs: Date.now(),
  }),
};

export async function decodeCompareDocument(fileRef: CompareFileRef): Promise<DecodedCompareDocument> {
  const spec =
    fileRef.sourceKind === 'internal_doc'
      ? resolveFormatSpec('swdoc')
      : resolveFormatSpec(fileRef.ext || fileRef.name);
  const decoder = DECODER_DISPATCH_TABLE[spec.decoderKind] ?? DECODER_DISPATCH_TABLE.unsupported;
  return await decoder(fileRef);
}
