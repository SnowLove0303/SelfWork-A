/**
 * L2 Pure Engine: Lossless bidirectional DocBlock[] <-> Markdown codec for Milkdown (ProseMirror).
 * - Preserves inline formatting, internal `#/page/<id>` links, GFM tables, fenced code, todos, math, and nested lists.
 * - Aligns parsed blocks back onto existing DocBlock IDs deterministically so comments, outline anchors, and Docs AI citations survive edits.
 * - Zero DOM/localStorage/DB dependencies; custom block types & list continuity rules are injected via L1 policies.
 */
import type { BlockType, DocBlock } from '../types/docs.ts';
import type { DocOrderedListPolicy } from '../components/docs/editor/docEditorPolicies.ts';
import {
  buildPageLinkHtml,
  escapeAttr,
  escapeHtml,
  htmlToPlainText,
} from './docInlineHtmlEngine.ts';
import {
  MARKDOWN_HEADING_TYPES,
  isTableSeparatorRow,
  normalizeTableRows,
  splitMarkdownTableRow,
} from './docMarkdownBlockEngine.ts';
import { computeOrderedListNumbers } from './docListNumberingEngine.ts';
import { findUnsupportedCustomBlockTypes } from './docViewportEngine.ts';

export interface DocBlocksToMarkdownOptions {
  readonly orderedListPolicy: DocOrderedListPolicy;
  readonly customBlockTypes: readonly string[];
}

export interface DocBlocksToMarkdownResult {
  readonly markdown: string;
  readonly hasCustomBlocks: boolean;
  readonly unsupportedTypes: readonly string[];
}

export interface MarkdownToDocBlocksOptions {
  readonly pageId: string;
  readonly now: number;
  readonly idFactory: () => string;
}

const INLINE_CODE_PLACEHOLDER_PREFIX = '\u0001mdcode';
const INLINE_CODE_PLACEHOLDER_SUFFIX = '\u0002';

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function escapeMarkdownUrl(url: string): string {
  return (url || '').trim().replace(/\s+/g, '%20');
}

/**
 * Converts stored inline HTML inside a DocBlock into clean CommonMark/GFM inline Markdown.
 */
export function inlineHtmlToMarkdown(html: string): string {
  if (!html) return '';
  let out = String(html);

  // Extract inline <code> spans first so inner symbols are not mangled by subsequent regexes.
  const codeTokens: string[] = [];
  out = out.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
    const plain = decodeBasicEntities(inner.replace(/<[^>]+>/g, ''));
    const fence = plain.includes('`') ? '``' : '`';
    const padded = plain.startsWith('`') || plain.endsWith('`') ? ` ${plain} ` : plain;
    const idx = codeTokens.length;
    codeTokens.push(`${fence}${padded}${fence}`);
    return `${INLINE_CODE_PLACEHOLDER_PREFIX}${idx}${INLINE_CODE_PLACEHOLDER_SUFFIX}`;
  });

  // Convert anchors (including internal page links `#/page/<id>` and safe external http(s)/mailto links).
  out = out.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_m, attrs: string, inner: string) => {
    const hrefMatch = /href=["']([^"']+)["']/i.exec(attrs);
    const label = decodeBasicEntities(inner.replace(/<[^>]+>/g, '')).trim();
    if (!hrefMatch) return label;
    const decodedHref = decodeBasicEntities(hrefMatch[1]);
    const safeUrl = safeHrefForHtml(decodedHref);
    if (!safeUrl) return label;
    const href = escapeMarkdownUrl(safeUrl);
    return `[${label || href}](${href})`;
  });

  out = out
    .replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**')
    .replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*')
    .replace(/<(?:del|strike|s)\b[^>]*>([\s\S]*?)<\/(?:del|strike|s)>/gi, '~~$1~~')
    .replace(/<br\s*\/?>/gi, '  \n')
    .replace(/<[^>]+>/g, '');

  out = decodeBasicEntities(out);

  out = out.replace(
    new RegExp(`${INLINE_CODE_PLACEHOLDER_PREFIX}(\\d+)${INLINE_CODE_PLACEHOLDER_SUFFIX}`, 'g'),
    (_m, idx: string) => codeTokens[Number(idx)] ?? ''
  );

  return out.trim();
}

export function safeHrefForHtml(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^#\/page\/[A-Za-z0-9_.:-]+$/i.test(trimmed)) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^mailto:/i.test(trimmed)) return trimmed;
  return null;
}

export function safeImageSrc(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Converts CommonMark/GFM inline Markdown into safe DocBlock inline HTML (no raw HTML passthrough).
 */
export function markdownInlineToBlockHtml(raw: string): string {
  if (!raw) return '';
  let text = escapeHtml(raw);
  const codeStore: string[] = [];

  // Handle backtick spans (double backticks allow inner single backticks; single backticks forbid backticks)
  text = text.replace(
    /``((?:(?!``)[\s\S])+?)``|`([^`\n]+)`/g,
    (_m, dbl: string | undefined, sgl: string | undefined) => {
      const inner = (dbl ?? sgl ?? '').trim();
      const idx = codeStore.length;
      codeStore.push(
        `<code class="px-1.5 py-0.5 mx-0.5 rounded bg-white/[0.08] text-amber-200/90 font-mono text-ui-sm border border-white/[0.06]">${inner}</code>`
      );
      return `${INLINE_CODE_PLACEHOLDER_PREFIX}${idx}${INLINE_CODE_PLACEHOLDER_SUFFIX}`;
    }
  );

  // Links (internal `#/page/<id>` page links or safe external URLs)
  text = text.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_m, label: string, encodedUrl: string) => {
    const decodedUrl = decodeBasicEntities(encodedUrl);
    const safeUrl = safeHrefForHtml(decodedUrl);
    if (!safeUrl) return label;
    const pageMatch = /^#\/page\/([A-Za-z0-9_.:-]+)$/i.exec(safeUrl);
    if (pageMatch) {
      return buildPageLinkHtml(pageMatch[1], decodeBasicEntities(label)).replace(/&nbsp;$/, '');
    }
    return `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-sky-400 underline underline-offset-2 hover:text-sky-300 transition-colors cursor-pointer">${label}</a>`;
  });

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  text = text.replace(/~~([^~\n]+)~~/g, '<del class="line-through">$1</del>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  text = text.replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?)]|$)/g, '$1<em>$2</em>');

  text = text.replace(
    new RegExp(`${INLINE_CODE_PLACEHOLDER_PREFIX}(\\d+)${INLINE_CODE_PLACEHOLDER_SUFFIX}`, 'g'),
    (_m, idx: string) => codeStore[Number(idx)] ?? ''
  );

  return text;
}

function readCodeText(block: DocBlock): string {
  if (typeof block.properties?.code === 'string' && block.properties.code.length > 0) {
    return block.properties.code;
  }
  return block.content || '';
}

function readIndentLevel(block: DocBlock): number {
  const raw = block.properties?.indent;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(6, Math.floor(raw)));
}

/**
 * Serializes a DocBlock[] stream into CommonMark + GFM Markdown for Milkdown.
 * Preserves continuous ordered-list numbering by nesting interleaved sub-items under active ordered list items.
 */
export function docBlocksToMilkdownMarkdown(
  blocks: readonly DocBlock[],
  options: DocBlocksToMarkdownOptions
): DocBlocksToMarkdownResult {
  const unsupportedTypes = findUnsupportedCustomBlockTypes(blocks, options.customBlockTypes);
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { markdown: '', hasCustomBlocks: false, unsupportedTypes };
  }

  const orderedNumbers = computeOrderedListNumbers(blocks, options.orderedListPolicy);
  const continuableSet = new Set(options.orderedListPolicy.continuableBlockTypes);
  const resetSet = new Set(options.orderedListPolicy.resetBlockTypes);

  // Pre-scan which block indices sit strictly inside a continuing ordered list (next numbered item has seq > 1).
  const hasContinuingNumberedAhead = new Array<boolean>(blocks.length).fill(false);
  let continuingAhead = false;
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const bt = blocks[i].blockType;
    if (bt === 'numbered') {
      const seq = orderedNumbers.get(blocks[i].id) ?? 1;
      hasContinuingNumberedAhead[i] = continuingAhead;
      continuingAhead = seq > 1;
    } else if (resetSet.has(bt)) {
      continuingAhead = false;
    } else if (continuableSet.has(bt)) {
      hasContinuingNumberedAhead[i] = continuingAhead;
    } else {
      continuingAhead = false;
    }
  }

  const out: string[] = [];
  let inOrderedList = false;
  let currentOrderedSeq = 1;

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const bt = block.blockType;
    const text = inlineHtmlToMarkdown(block.content || '');
    const indent = readIndentLevel(block);
    const orderedNestUnit = ' '.repeat(String(currentOrderedSeq).length + 2);

    if (bt === 'numbered') {
      const seq = orderedNumbers.get(block.id) ?? 1;
      const prefix = indent > 0 ? orderedNestUnit.repeat(indent) : '';
      out.push(`${prefix}${seq}. ${text}`);
      inOrderedList = true;
      currentOrderedSeq = seq;
      continue;
    }

    if (bt === 'bullet' || bt === 'todo') {
      const marker = bt === 'todo' ? `- [${block.properties?.checked === true ? 'x' : ' '}] ` : '- ';
      const shouldNestUnderOrdered = inOrderedList && (indent > 0 || hasContinuingNumberedAhead[i]);
      const nestingSpaces = shouldNestUnderOrdered
        ? orderedNestUnit.repeat(Math.max(1, indent))
        : '  '.repeat(indent);
      out.push(`${nestingSpaces}${marker}${text}`);
      if (!shouldNestUnderOrdered && !hasContinuingNumberedAhead[i]) {
        inOrderedList = false;
      }
      continue;
    }

    // Continuable paragraph/code/quote between continuing ordered list items stays indented inside the list item.
    const nestInsideOrdered =
      inOrderedList &&
      hasContinuingNumberedAhead[i] &&
      continuableSet.has(bt) &&
      (bt === 'p' || bt === 'code' || bt === 'quote');

    if (nestInsideOrdered) {
      if (bt === 'p') {
        if (text) out.push('', `${orderedNestUnit}${text}`, '');
        continue;
      }
      if (bt === 'quote') {
        out.push('', `${orderedNestUnit}> ${text}`, '');
        continue;
      }
      if (bt === 'code') {
        const lang = typeof block.properties?.language === 'string' ? block.properties.language : '';
        const codeLines = readCodeText(block)
          .split('\n')
          .map((l) => `${orderedNestUnit}${l}`)
          .join('\n');
        out.push('', `${orderedNestUnit}\`\`\`${lang}`, codeLines, `${orderedNestUnit}\`\`\``, '');
        continue;
      }
    }

    inOrderedList = false;

    switch (bt) {
      case 'h1':
        out.push('', `# ${text}`, '');
        break;
      case 'h2':
        out.push('', `## ${text}`, '');
        break;
      case 'h3':
        out.push('', `### ${text}`, '');
        break;
      case 'p':
        out.push('', text, '');
        break;
      case 'quote':
        out.push('', `> ${text.replace(/\n/g, '\n> ')}`, '');
        break;
      case 'callout': {
        const icon = typeof block.properties?.icon === 'string' && block.properties.icon ? block.properties.icon : '💡';
        out.push('', `> ${icon} ${text}`, '');
        break;
      }
      case 'code': {
        const lang = typeof block.properties?.language === 'string' ? block.properties.language : '';
        const code = readCodeText(block);
        const fence = code.includes('```') ? '~~~~' : '```';
        out.push('', `${fence}${lang}`, code, fence, '');
        break;
      }
      case 'math': {
        const latex =
          typeof block.properties?.latex === 'string' && block.properties.latex.trim()
            ? block.properties.latex.trim()
            : block.content || '';
        out.push('', '$$', latex, '$$', '');
        break;
      }
      case 'divider':
        out.push('', '---', '');
        break;
      case 'image': {
        const alt = typeof block.properties?.caption === 'string' ? block.properties.caption : '';
        const src = safeImageSrc(typeof block.properties?.src === 'string' ? block.properties.src : '');
        if (src) out.push('', `![${alt}](${escapeMarkdownUrl(src)})`, '');
        break;
      }
      case 'table': {
        const rows = Array.isArray(block.properties?.rows) ? (block.properties.rows as unknown[][]) : [];
        if (rows.length > 0) {
          const normalized = normalizeTableRows(rows);
          const tableLines: string[] = [];
          normalized.forEach((row, rIdx) => {
            const cells = row.map((cell) => inlineHtmlToMarkdown(cell).replace(/\|/g, '\\|'));
            tableLines.push(`| ${cells.join(' | ')} |`);
            if (rIdx === 0) {
              tableLines.push(`| ${cells.map(() => '---').join(' | ')} |`);
            }
          });
          out.push('', ...tableLines, '');
        }
        break;
      }
      default:
        if (text) out.push('', text, '');
        break;
    }
  }

  // Collapse excess blank lines to at most a single blank separator line.
  const collapsed: string[] = [];
  for (const line of out) {
    if (line === '' && (collapsed.length === 0 || collapsed[collapsed.length - 1] === '')) {
      continue;
    }
    collapsed.push(line);
  }
  while (collapsed.length > 0 && collapsed[collapsed.length - 1] === '') {
    collapsed.pop();
  }

  return {
    markdown: collapsed.join('\n'),
    hasCustomBlocks: unsupportedTypes.length > 0,
    unsupportedTypes,
  };
}

function leadingSpaces(line: string): number {
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === ' ') count += 1;
    else if (line[i] === '\t') count += 2;
    else break;
  }
  return count;
}

function blockFingerprint(block: Pick<DocBlock, 'blockType' | 'content' | 'properties'>): string {
  if (block.blockType === 'code') {
    const lang = typeof block.properties?.language === 'string' ? block.properties.language : '';
    return `code:${lang}:${readCodeText(block as DocBlock).trim()}`;
  }
  if (block.blockType === 'table') {
    const rows = Array.isArray(block.properties?.rows) ? block.properties.rows : [];
    return `table:${JSON.stringify(rows)}`;
  }
  if (block.blockType === 'image') {
    return `image:${String(block.properties?.src || '')}`;
  }
  if (block.blockType === 'math') {
    return `math:${String(block.properties?.latex || block.content || '').trim()}`;
  }
  return `${block.blockType}:${htmlToPlainText(block.content || '').trim()}`;
}

function alignBlockIds(
  parsed: DocBlock[],
  existing: readonly DocBlock[],
  idFactory: () => string
): DocBlock[] {
  if (!Array.isArray(existing) || existing.length === 0) {
    return parsed.map((b, idx) => ({ ...b, id: b.id || idFactory(), sortOrder: idx + 1 }));
  }

  const assigned = new Array<string | null>(parsed.length).fill(null);
  const usedExisting = new Set<number>();

  // Pass 1: exact (blockType + normalized text/payload) match in order.
  const buckets = new Map<string, number[]>();
  existing.forEach((b, idx) => {
    const fp = blockFingerprint(b);
    const list = buckets.get(fp);
    if (list) list.push(idx);
    else buckets.set(fp, [idx]);
  });

  for (let i = 0; i < parsed.length; i += 1) {
    const fp = blockFingerprint(parsed[i]);
    const list = buckets.get(fp);
    if (list && list.length > 0) {
      const matchIdx = list.shift()!;
      usedExisting.add(matchIdx);
      assigned[i] = existing[matchIdx].id;
    }
  }

  // Pass 2: positional same-blockType match for in-place text edits.
  for (let i = 0; i < parsed.length; i += 1) {
    if (assigned[i] !== null) continue;
    if (i < existing.length && !usedExisting.has(i) && existing[i].blockType === parsed[i].blockType) {
      usedExisting.add(i);
      assigned[i] = existing[i].id;
    }
  }

  // Pass 3: remaining same-blockType reuse in order, otherwise fresh ID.
  for (let i = 0; i < parsed.length; i += 1) {
    if (assigned[i] !== null) continue;
    let foundIdx = -1;
    for (let j = 0; j < existing.length; j += 1) {
      if (!usedExisting.has(j) && existing[j].blockType === parsed[i].blockType) {
        foundIdx = j;
        break;
      }
    }
    if (foundIdx >= 0) {
      usedExisting.add(foundIdx);
      assigned[i] = existing[foundIdx].id;
    } else {
      assigned[i] = idFactory();
    }
  }

  const existingById = new Map(existing.map((b) => [b.id, b]));
  return parsed.map((b, idx) => {
    const id = assigned[idx] || idFactory();
    const prev = existingById.get(id);
    return {
      ...b,
      id,
      createdAt: prev?.createdAt ?? b.createdAt,
      sortOrder: idx + 1,
    };
  });
}

/**
 * Parses Milkdown Markdown back into SelfWork DocBlock[] while deterministically preserving existing block IDs.
 */
export function milkdownMarkdownToDocBlocks(
  markdown: string,
  existingBlocks: readonly DocBlock[],
  options: MarkdownToDocBlocksOptions
): DocBlock[] {
  const source = (markdown || '').replace(/\r\n?/g, '\n');
  const { pageId, now, idFactory } = options;

  if (!source.trim()) {
    const blankId = existingBlocks[0]?.id || idFactory();
    return [
      {
        id: blankId,
        pageId,
        blockType: 'p',
        content: '',
        sortOrder: 1,
        createdAt: existingBlocks[0]?.createdAt ?? now,
        updatedAt: now,
      },
    ];
  }

  const lines = source.split('\n');
  const draft: DocBlock[] = [];

  const pushDraft = (
    blockType: BlockType,
    content: string,
    properties?: Record<string, unknown>
  ): void => {
    draft.push({
      id: '',
      pageId,
      blockType,
      content,
      ...(properties && Object.keys(properties).length > 0 ? { properties } : {}),
      sortOrder: draft.length + 1,
      createdAt: now,
      updatedAt: now,
    });
  };

  let paragraphLines: string[] = [];
  const flushParagraph = (): void => {
    if (paragraphLines.length === 0) return;
    const merged = paragraphLines.map((l) => l.trim()).filter(Boolean).join(' ');
    paragraphLines = [];
    if (!merged) return;
    pushDraft('p', markdownInlineToBlockHtml(merged));
  };

  let quoteLines: string[] = [];
  const flushQuote = (): void => {
    if (quoteLines.length === 0) return;
    const html = quoteLines.map((l) => markdownInlineToBlockHtml(l.trim())).join('<br>');
    quoteLines = [];
    pushDraft('quote', html);
  };

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const spaces = leadingSpaces(rawLine);
    const trimmed = rawLine.trim();

    // 1. Fenced code block
    const fenceMatch = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
    if (fenceMatch) {
      flushParagraph();
      flushQuote();
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const lang = fenceMatch[2].trim().split(/\s+/)[0] || 'plaintext';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const candidate = lines[i].trim();
        if (
          candidate.startsWith(fenceChar.repeat(fenceLen)) &&
          candidate.replace(new RegExp(`^\\${fenceChar}+`), '').trim() === ''
        ) {
          i += 1;
          break;
        }
        // Strip common list-nesting indent when code block was nested inside a list item.
        const lineContent = spaces > 0 && leadingSpaces(lines[i]) >= spaces ? lines[i].slice(spaces) : lines[i];
        codeLines.push(lineContent);
        i += 1;
      }
      const codeStr = codeLines.join('\n');
      pushDraft('code', codeStr, { language: lang, code: codeStr });
      continue;
    }

    // 2. Math block $$...$$
    if (trimmed.startsWith('$$')) {
      flushParagraph();
      flushQuote();
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const latex = trimmed.slice(2, -2).trim();
        pushDraft('math', latex, { latex });
        i += 1;
        continue;
      }
      const inner: string[] = [];
      const afterOpen = trimmed.slice(2).trim();
      if (afterOpen) inner.push(afterOpen);
      i += 1;
      while (i < lines.length) {
        const lTrim = lines[i].trim();
        if (lTrim.endsWith('$$')) {
          const before = lTrim.slice(0, -2).trim();
          if (before) inner.push(before);
          i += 1;
          break;
        }
        inner.push(lines[i]);
        i += 1;
      }
      const latex = inner.join('\n').trim();
      pushDraft('math', latex, { latex });
      continue;
    }

    // 3. GFM Table
    if (trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.length > 2) {
      flushParagraph();
      flushQuote();
      const tableRows: string[][] = [];
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine.startsWith('|') || !rowLine.endsWith('|') || rowLine.length <= 2) break;
        if (isTableSeparatorRow(rowLine)) {
          i += 1;
          continue;
        }
        tableRows.push(splitMarkdownTableRow(rowLine).map(markdownInlineToBlockHtml));
        i += 1;
      }
      if (tableRows.length > 0) {
        pushDraft('table', '', { rows: normalizeTableRows(tableRows), hasHeaderRow: true });
      }
      continue;
    }

    // 4. Blank line
    if (!trimmed) {
      flushParagraph();
      flushQuote();
      i += 1;
      continue;
    }

    // 5. Headings
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      flushParagraph();
      flushQuote();
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      pushDraft(
        MARKDOWN_HEADING_TYPES[Math.min(level - 1, MARKDOWN_HEADING_TYPES.length - 1)],
        markdownInlineToBlockHtml(headingText)
      );
      i += 1;
      continue;
    }

    // 6. Divider
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushParagraph();
      flushQuote();
      pushDraft('divider', '');
      i += 1;
      continue;
    }

    // 7. Standalone Image ![alt](src) — strictly allow only http(s) or safe raster data URLs
    const imgMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (imgMatch) {
      flushParagraph();
      flushQuote();
      const validatedSrc = safeImageSrc(imgMatch[2].trim());
      if (validatedSrc) {
        pushDraft('image', '', { caption: imgMatch[1].trim(), src: validatedSrc });
      } else {
        pushDraft('p', escapeHtml(imgMatch[1].trim() || trimmed));
      }
      i += 1;
      continue;
    }

    // 8. Todo list item
    const todoMatch = /^[-*+]\s+\[([ xX])\]\s*(.*)$/.exec(trimmed);
    if (todoMatch) {
      flushParagraph();
      flushQuote();
      const indent = Math.floor(spaces / 2);
      pushDraft('todo', markdownInlineToBlockHtml(todoMatch[2].trim()), {
        checked: todoMatch[1].toLowerCase() === 'x',
        ...(indent > 0 ? { indent } : {}),
      });
      i += 1;
      continue;
    }

    // 9. Bullet list item
    const bulletMatch = /^[-*+]\s+(.*)$/.exec(trimmed);
    if (bulletMatch) {
      flushParagraph();
      flushQuote();
      const indent = Math.floor(spaces / 2);
      pushDraft('bullet', markdownInlineToBlockHtml(bulletMatch[1].trim()), {
        ...(indent > 0 ? { indent } : {}),
      });
      i += 1;
      continue;
    }

    // 10. Ordered list item
    const numberedMatch = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
    if (numberedMatch) {
      flushParagraph();
      flushQuote();
      const indent = Math.floor(spaces / 2);
      const listNumber = Number.parseInt(numberedMatch[1], 10);
      pushDraft('numbered', markdownInlineToBlockHtml(numberedMatch[2].trim()), {
        ...(Number.isFinite(listNumber) && listNumber >= 1 ? { listNumber } : {}),
        ...(indent > 0 ? { indent } : {}),
      });
      i += 1;
      continue;
    }

    // 11. Blockquote
    if (/^>\s?/.test(trimmed)) {
      flushParagraph();
      quoteLines.push(trimmed.replace(/^>\s?/, ''));
      i += 1;
      continue;
    }
    flushQuote();

    // 12. Paragraph line
    paragraphLines.push(trimmed);
    i += 1;
  }

  flushParagraph();
  flushQuote();

  return alignBlockIds(draft, existingBlocks, idFactory);
}
