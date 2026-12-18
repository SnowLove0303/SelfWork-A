/**
 * L2 Pure Engine: generic Markdown -> DocBlock[] parser.
 * No DOM/IO/workspace-specific cleanup heuristics. Model HTML is escaped before inline formatting.
 */
import type { BlockType, DocBlock } from '../types/docs.ts';
import { escapeHtml } from './docInlineHtmlEngine.ts';

export interface MarkdownBlockOptions {
  pageId: string;
  idFactory: () => string;
  now: number;
}

export const MARKDOWN_HEADING_TYPES: readonly BlockType[] = ['h1', 'h2', 'h3', 'h3', 'h3', 'h3'];

const INLINE_CODE_PLACEHOLDER_PREFIX = '\u0001code';
const INLINE_CODE_PLACEHOLDER_SUFFIX = '\u0002';

function markdownInlineToHtml(raw: string): string {
  if (!raw) return '';
  let text = escapeHtml(raw);
  const codeStore: string[] = [];
  text = text.replace(/`([^`\n]+)`/g, (_m, inner: string) => {
    const idx = codeStore.length;
    codeStore.push(`<code class="px-1.5 py-0.5 mx-0.5 rounded bg-white/[0.08] text-amber-200/90 font-mono text-ui-sm border border-white/[0.06]">${inner}</code>`);
    return `${INLINE_CODE_PLACEHOLDER_PREFIX}${idx}${INLINE_CODE_PLACEHOLDER_SUFFIX}`;
  });
  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="text-sky-400 underline underline-offset-2 hover:text-sky-300 transition-colors cursor-pointer">${label}</a>`;
  });
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del class="line-through">$1</del>');
  text = text.replace(/==([^=\n]+)==/g, '<mark style="background:#FFD93D40; border-radius:3px; padding:0 2px;">$1</mark>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?)]|$)/g, '$1<em>$2</em>');
  text = text.replace(
    new RegExp(`${INLINE_CODE_PLACEHOLDER_PREFIX}(\\d+)${INLINE_CODE_PLACEHOLDER_SUFFIX}`, 'g'),
    (_m, idx: string) => codeStore[Number(idx)] ?? ''
  );
  return text;
}

function markdownInlineToPlain(raw: string): string {
  let text = raw
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/==([^=\n]+)==/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?)]|$)/g, '$1$2');
  text = text.replace(/<[^>]*>/g, '');
  return escapeHtml(text.trim());
}

export function splitMarkdownTableRow(line: string): string[] {
  let inner = line.trim();
  if (inner.startsWith('|')) inner = inner.slice(1);
  if (inner.endsWith('|')) inner = inner.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '\\' && inner[i + 1] === '|') {
      cur += '|';
      i += 1;
      continue;
    }
    if (ch === '|') {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

export function isTableSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-') || !trimmed.includes('|')) return false;
  const cells = splitMarkdownTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell.replace(/\s+/g, '')));
}

export function normalizeTableRows(raw: unknown): string[][] {
  if (!Array.isArray(raw)) return [];
  const rows = raw.map((row) =>
    Array.isArray(row) ? row.map((cell) => (typeof cell === 'string' ? cell : String(cell ?? ''))) : []
  );
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return rows.map((row) => {
    const next = row.slice(0, width);
    while (next.length < width) next.push('');
    return next;
  });
}

function isFenceLine(trimmed: string): { char: '`' | '~'; length: number; info: string } | null {
  const match = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
  if (!match) return null;
  return { char: match[1][0] as '`' | '~', length: match[1].length, info: match[2].trim() };
}

export function parseMarkdownToDocBlocks(markdown: string, options: MarkdownBlockOptions): DocBlock[] {
  const source = (markdown || '').replace(/\r\n?/g, '\n');
  if (!source.trim()) return [];
  const lines = source.split('\n');
  const blocks: DocBlock[] = [];
  const { pageId, idFactory, now } = options;

  const pushBlock = (
    blockType: BlockType,
    content: string,
    properties?: Record<string, unknown>
  ): void => {
    const block: DocBlock = {
      id: idFactory(),
      pageId,
      blockType,
      content,
      ...(properties ? { properties } : {}),
      sortOrder: blocks.length + 1,
      createdAt: now,
      updatedAt: now,
    };
    blocks.push(block);
  };

  let paragraphLines: string[] = [];
  const flushParagraph = (): void => {
    if (paragraphLines.length === 0) return;
    const merged = paragraphLines.map((l) => l.trim()).filter(Boolean).join(' ');
    paragraphLines = [];
    if (!merged) return;
    pushBlock('p', markdownInlineToHtml(merged));
  };

  let quoteLines: string[] = [];
  const flushQuote = (): void => {
    if (quoteLines.length === 0) return;
    const html = quoteLines.map((l) => markdownInlineToHtml(l.trim())).join('<br>');
    quoteLines = [];
    pushBlock('quote', html);
  };

  let tableRows: string[][] = [];
  const flushTable = (): void => {
    if (tableRows.length === 0) return;
    const normalized = normalizeTableRows(tableRows);
    tableRows = [];
    pushBlock('table', '', { rows: normalized, hasHeaderRow: true });
  };

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    // 1. Fenced code blocks (unterminated fence still flushes at EOF)
    const fence = isFenceLine(trimmed);
    if (fence) {
      flushParagraph();
      flushQuote();
      flushTable();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const candidate = lines[i].trim();
        if (
          candidate.startsWith(fence.char.repeat(fence.length)) &&
          candidate.replace(new RegExp(`^\\${fence.char}+`), '').trim() === ''
        ) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      const langToken = fence.info.split(/\s+/)[0] || 'plaintext';
      pushBlock('code', codeLines.join('\n'), { language: langToken });
      continue;
    }

    // 2. Math block: $$ ... $$ (single line or multi-line)
    if (trimmed.startsWith('$$')) {
      flushParagraph();
      flushQuote();
      flushTable();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const latex = trimmed.slice(2, -2).trim();
        pushBlock('math', latex, { latex });
        i += 1;
        continue;
      }
      const inner: string[] = [];
      const afterOpen = trimmed.slice(2).trim();
      if (afterOpen) inner.push(afterOpen);
      i += 1;
      while (i < lines.length) {
        const line = lines[i];
        const lineTrim = line.trim();
        if (lineTrim.endsWith('$$')) {
          const beforeClose = lineTrim.slice(0, -2).trim();
          if (beforeClose) inner.push(beforeClose);
          i += 1;
          break;
        }
        inner.push(line);
        i += 1;
      }
      const latex = inner.join('\n').trim();
      pushBlock('math', latex, { latex });
      continue;
    }

    // 3. Tables
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      flushParagraph();
      flushQuote();
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine.startsWith('|') || !rowLine.endsWith('|') || rowLine.length <= 2) break;
        if (isTableSeparatorRow(rowLine)) {
          i += 1;
          continue;
        }
        const cells = splitMarkdownTableRow(rowLine).map(markdownInlineToPlain);
        tableRows.push(cells);
        i += 1;
      }
      flushTable();
      continue;
    }
    flushTable();

    // 4. Blank line
    if (!trimmed) {
      flushParagraph();
      flushQuote();
      i += 1;
      continue;
    }

    // 5. ATX headings
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      flushParagraph();
      flushQuote();
      const level = headingMatch[1].length;
      const text = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      pushBlock(MARKDOWN_HEADING_TYPES[Math.min(level - 1, 5)], markdownInlineToHtml(text));
      i += 1;
      continue;
    }

    // 6. Divider
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      flushQuote();
      pushBlock('divider', '');
      i += 1;
      continue;
    }

    // 7. Todo item
    const todoMatch = /^[-*+]\s+\[([ xX])\]\s*(.*)$/.exec(trimmed);
    if (todoMatch) {
      flushParagraph();
      flushQuote();
      const checked = todoMatch[1].toLowerCase() === 'x';
      pushBlock('todo', markdownInlineToHtml(todoMatch[2].trim()), { checked });
      i += 1;
      continue;
    }

    // 8. Bullet item
    const bulletMatch = /^[-*+]\s+(.*)$/.exec(trimmed);
    if (bulletMatch) {
      flushParagraph();
      flushQuote();
      pushBlock('bullet', markdownInlineToHtml(bulletMatch[1].trim()));
      i += 1;
      continue;
    }

    // 9. Numbered item
    const numberedMatch = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (numberedMatch) {
      flushParagraph();
      flushQuote();
      pushBlock('numbered', markdownInlineToHtml(numberedMatch[1].trim()));
      i += 1;
      continue;
    }

    // 10. Blockquote (merge consecutive quote lines)
    if (/^>\s?/.test(trimmed)) {
      flushParagraph();
      quoteLines.push(trimmed.replace(/^>\s?/, ''));
      i += 1;
      continue;
    }
    flushQuote();

    // 11. Paragraph accumulation
    paragraphLines.push(trimmed);
    i += 1;
  }

  flushParagraph();
  flushQuote();
  flushTable();
  return blocks;
}
