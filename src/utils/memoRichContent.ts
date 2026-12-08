/**
 * L2 Pure Rich-Content Bridge, Strict XSS HTML Sanitizer, Recursive Nested Inline Markdown
 * Converter, and Checklist/Plain-Text Extractor for WYSIWYG Memo Cards.
 *
 * Strictly pure and DOM-free: runs identically in Node unit tests and browser/Tauri runtime.
 */

import { isSafeHttpUrl, parseMemoBlocks } from './memoMarkdown.ts';
import { escapeHtml, highlightCode } from '../components/docs/editor/codeHighlight.ts';

export interface MemoChecklistEntry {
  text: string;
  checked: boolean;
}

const RICH_HTML_TAG_RE =
  /<(?:div|p|br|h[1-3]|strong|b|em|i|u|s|del|strike|code|pre|mark|a|ul|ol|li|blockquote|hr|span)(?:\s[^>]*)?>/i;
const FENCE_LINE_RE = /^\s*```/m;
const TRAILING_URL_PUNCT_RE = /[.,;:!?，。；：！？]+$/;

const ALLOWED_TAGS = new Set([
  'div',
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'strike',
  'code',
  'pre',
  'mark',
  'a',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'span',
  'button',
]);

const VOID_TAGS = new Set(['br', 'hr']);

const SAFE_HIGHLIGHT_CLASS_RE =
  /^(?:text-(?:purple|emerald|slate|amber|sky|blue|teal|rose)-[1-9]00|font-medium|font-mono|italic)$/;

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeBasicEntities(val: string): string {
  return val
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

/**
 * Determines whether stored `MemoItem.content` is already rich WYSIWYG HTML
 * rather than legacy plain text or Markdown (including Markdown containing HTML inside code fences).
 */
export function isRichMemoHtml(content: string): boolean {
  if (!content) return false;
  if (content.includes('data-memo-todo=') || content.includes('data-memo-code-block=')) {
    return true;
  }
  if (FENCE_LINE_RE.test(content)) {
    return false;
  }
  return RICH_HTML_TAG_RE.test(content);
}

interface InlineRule {
  regex: RegExp;
  render: (match: RegExpExecArray, depth: number) => { html: string; length: number } | null;
}

const RECURSIVE_INLINE_RULES: readonly InlineRule[] = [
  {
    // Inline code protects inner punctuation verbatim
    regex: /`([^`\n]+)`/g,
    render: (m) => ({
      html: `<code>${escapeHtml(m[1])}</code>`,
      length: m[0].length,
    }),
  },
  {
    // Markdown link [label](url) — strictly safe http/https only
    regex: /\[([^\]\n]+)\]\(([^)\s]+)\)/g,
    render: (m, depth) => {
      if (!isSafeHttpUrl(m[2])) {
        return { html: escapeHtml(m[0]), length: m[0].length };
      }
      const inner = renderInlineMarkdownToHtml(m[1], depth + 1);
      return {
        html: `<a href="${escapeAttr(m[2])}" target="_blank" rel="noopener noreferrer">${inner}</a>`,
        length: m[0].length,
      };
    },
  },
  {
    // Bare http/https URL
    regex: /https?:\/\/[^\s<>()]+/g,
    render: (m) => {
      const cleanUrl = m[0].replace(TRAILING_URL_PUNCT_RE, '');
      if (!isSafeHttpUrl(cleanUrl)) return null;
      return {
        html: `<a href="${escapeAttr(cleanUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanUrl)}</a>`,
        length: cleanUrl.length,
      };
    },
  },
  {
    // Bold + Italic combined ***text***
    regex: /\*\*\*([^\n]+?)\*\*\*/g,
    render: (m, depth) => ({
      html: `<strong><em>${renderInlineMarkdownToHtml(m[1], depth + 1)}</em></strong>`,
      length: m[0].length,
    }),
  },
  {
    // Bold **text** (supports nested ==highlight==, ~~strike~~, *italic*, `code`)
    regex: /\*\*([^\n]+?)\*\*/g,
    render: (m, depth) => ({
      html: `<strong>${renderInlineMarkdownToHtml(m[1], depth + 1)}</strong>`,
      length: m[0].length,
    }),
  },
  {
    // Highlight ==text== (supports nested **bold**, *italic*, etc.)
    regex: /==([^\n]+?)==/g,
    render: (m, depth) => ({
      html: `<mark>${renderInlineMarkdownToHtml(m[1], depth + 1)}</mark>`,
      length: m[0].length,
    }),
  },
  {
    // Strikethrough ~~text~~
    regex: /~~([^\n]+?)~~/g,
    render: (m, depth) => ({
      html: `<del>${renderInlineMarkdownToHtml(m[1], depth + 1)}</del>`,
      length: m[0].length,
    }),
  },
  {
    // Single-asterisk italic (never steals **bold** or arithmetic `3 * 4 * 5`)
    regex: /(?<!\*)\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*(?!\*)/g,
    render: (m, depth) => ({
      html: `<em>${renderInlineMarkdownToHtml(m[1], depth + 1)}</em>`,
      length: m[0].length,
    }),
  },
];

/**
 * Recursively renders inline Markdown (including layered `**==bold highlight==**` and `***bold italic***`)
 * into strictly escaped, XSS-safe HTML.
 */
export function renderInlineMarkdownToHtml(text: string, depth = 0): string {
  if (!text) return '';
  if (depth > 4) return escapeHtml(text);

  let out = '';
  let cursor = 0;

  while (cursor < text.length) {
    let bestIndex = Infinity;
    let bestHtml = '';
    let bestLen = 0;

    for (const rule of RECURSIVE_INLINE_RULES) {
      const rx = new RegExp(rule.regex.source, rule.regex.flags);
      rx.lastIndex = cursor;
      const m = rx.exec(text);
      if (!m || m.index < cursor || m.index >= bestIndex) continue;
      const rendered = rule.render(m, depth);
      if (!rendered || rendered.length <= 0) continue;
      bestIndex = m.index;
      bestHtml = rendered.html;
      bestLen = rendered.length;
      if (bestIndex === cursor) break;
    }

    if (bestIndex === Infinity) {
      out += escapeHtml(text.slice(cursor));
      break;
    }

    if (bestIndex > cursor) {
      out += escapeHtml(text.slice(cursor, bestIndex));
    }
    out += bestHtml;
    cursor = bestIndex + bestLen;
  }

  return out;
}

export function buildCheckboxRowHtml(checked: boolean, innerHtml: string): string {
  const flag = checked ? 'true' : 'false';
  const safeBody = innerHtml || '<br>';
  return `<div data-memo-todo="${flag}">${safeBody}</div>`;
}

/**
 * Converts legacy plain text / Markdown memo strings into sanitized WYSIWYG HTML.
 */
export function markdownToRichMemoHtml(markdown: string): string {
  if (!markdown || !markdown.trim()) return '';
  const blocks = parseMemoBlocks(markdown);
  if (blocks.length === 0) return '';

  const htmlParts: string[] = [];
  let i = 0;

  while (i < blocks.length) {
    const block = blocks[i];

    if (block.type === 'bullet') {
      const items: string[] = [];
      while (i < blocks.length && blocks[i].type === 'bullet') {
        const b = blocks[i];
        if (b.type === 'bullet') {
          items.push(`<li>${renderInlineMarkdownToHtml(b.text)}</li>`);
        }
        i += 1;
      }
      htmlParts.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    if (block.type === 'numbered') {
      const items: string[] = [];
      while (i < blocks.length && blocks[i].type === 'numbered') {
        const b = blocks[i];
        if (b.type === 'numbered') {
          items.push(`<li>${renderInlineMarkdownToHtml(b.text)}</li>`);
        }
        i += 1;
      }
      htmlParts.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    switch (block.type) {
      case 'heading':
        htmlParts.push(`<h${block.level}>${renderInlineMarkdownToHtml(block.text)}</h${block.level}>`);
        break;
      case 'checkbox':
        htmlParts.push(buildCheckboxRowHtml(block.checked, renderInlineMarkdownToHtml(block.text)));
        break;
      case 'quote':
        htmlParts.push(
          `<blockquote>${block.lines.map((l) => `<div>${renderInlineMarkdownToHtml(l) || '<br>'}</div>`).join('')}</blockquote>`
        );
        break;
      case 'divider':
        htmlParts.push('<hr>');
        break;
      case 'code': {
        const lang = /^[a-z0-9_+-]+$/i.test(block.language) ? block.language.toLowerCase() : 'plaintext';
        const langLabel = lang === 'plaintext' ? 'code' : lang;
        const highlighted = highlightCode(block.code, lang);
        htmlParts.push(
          `<div data-memo-code-block="true" data-lang="${escapeAttr(lang)}"><div data-memo-code-header="true" contenteditable="false"><span>${escapeHtml(langLabel)}</span><button type="button" data-memo-code-copy="true" contenteditable="false" aria-label="复制代码">复制</button></div><pre><code>${highlighted}</code></pre></div>`
        );
        break;
      }
      case 'paragraph':
      default:
        for (const line of block.lines) {
          htmlParts.push(`<div>${renderInlineMarkdownToHtml(line) || '<br>'}</div>`);
        }
        break;
    }

    i += 1;
  }

  return htmlParts.join('');
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrString)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[key] = decodeBasicEntities(val);
  }
  return attrs;
}

function filterHighlightClasses(rawClass: string): string {
  return rawClass
    .split(/\s+/)
    .filter((token) => SAFE_HIGHLIGHT_CLASS_RE.test(token))
    .join(' ');
}

/**
 * Strict XSS allowlist sanitizer for WYSIWYG memo HTML (pure string-level, zero DOM deps).
 */
export function sanitizeMemoHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  // Remove dangerous non-text container blocks, legacy checkbox spans, and redundant typing placeholders
  const stripped = rawHtml
    .replace(/<(script|style|iframe|object|embed|noscript|svg|math)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<span\b[^>]*data-memo-check="[^"]*"[^>]*><\/span>/gi, '')
    .replace(/\u200B/g, '');

  const tagRe = /<(\/?)([a-zA-Z0-9]+)([^>]*)>/g;
  return stripped.replace(tagRe, (_full, closingSlash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (closingSlash) {
      return VOID_TAGS.has(tag) ? '' : `</${tag}>`;
    }

    const attrs = parseAttributes(rawAttrs || '');
    const outAttrs: string[] = [];

    if (tag === 'a') {
      const href = attrs.href || '';
      if (!isSafeHttpUrl(href)) {
        return '<span>';
      }
      outAttrs.push(`href="${escapeAttr(href)}"`);
      outAttrs.push('target="_blank"');
      outAttrs.push('rel="noopener noreferrer"');
    } else if (tag === 'div') {
      if (attrs['data-memo-todo'] === 'true' || attrs['data-memo-todo'] === 'false') {
        outAttrs.push(`data-memo-todo="${attrs['data-memo-todo']}"`);
      }
      if (attrs['data-memo-code-block'] === 'true') {
        outAttrs.push('data-memo-code-block="true"');
        if (attrs['data-lang'] && /^[a-z0-9_+-]+$/i.test(attrs['data-lang'])) {
          outAttrs.push(`data-lang="${escapeAttr(attrs['data-lang'].toLowerCase())}"`);
        }
      }
      if (attrs['data-memo-code-header'] === 'true') {
        outAttrs.push('data-memo-code-header="true"');
        outAttrs.push('contenteditable="false"');
      }
    } else if (tag === 'span') {
      if (attrs.class) {
        const safeClass = filterHighlightClasses(attrs.class);
        if (safeClass) outAttrs.push(`class="${escapeAttr(safeClass)}"`);
      }
    } else if (tag === 'button') {
      if (attrs['data-memo-code-copy'] === 'true') {
        outAttrs.push('type="button"');
        outAttrs.push('data-memo-code-copy="true"');
        outAttrs.push('contenteditable="false"');
        outAttrs.push('aria-label="复制代码"');
      } else {
        return '';
      }
    }

    const attrPart = outAttrs.length > 0 ? ` ${outAttrs.join(' ')}` : '';
    return `<${tag}${attrPart}>`;
  });
}

/**
 * Unified L2 entry: ensures ANY memo content (legacy Markdown, plain text, or WYSIWYG HTML)
 * resolves to clean, strictly sanitized WYSIWYG HTML ready for `MemoWysiwygEditor`.
 */
export function memoContentToRichHtml(content: string): string {
  if (!content) return '';
  if (isRichMemoHtml(content)) {
    return sanitizeMemoHtml(content);
  }
  return markdownToRichMemoHtml(content);
}

function stripAllHtmlTags(fragment: string): string {
  return decodeBasicEntities(
    fragment
      .replace(/<div\b[^>]*data-memo-code-header="true"[^>]*>[\s\S]*?<\/div>/gi, '')
      .replace(/<span\b[^>]*data-memo-check="[^"]*"[^>]*><\/span>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
  );
}

/**
 * Extracts clean human-readable plain text from either legacy Markdown or rich WYSIWYG HTML
 * (used for keyword search, clean clipboard copy, and memo-to-task fallback).
 */
export function memoHtmlToPlainText(content: string): string {
  if (!content) return '';
  if (!isRichMemoHtml(content)) {
    return content;
  }

  let text = content
    // Remove non-content code block chrome headers (`powershell 复制`)
    .replace(/<div\b[^>]*data-memo-code-header="true"[^>]*>[\s\S]*?<\/div>/gi, '')
    // Convert checklist rows to portable `- [ ]` / `- [x]` prefixes
    .replace(
      /<div\b[^>]*data-memo-todo="(true|false)"[^>]*>([\s\S]*?)<\/div>/gi,
      (_m, checked: string, body: string) => {
        const cleanBody = stripAllHtmlTags(body).replace(/\u200B/g, '').trim();
        return `${checked === 'true' ? '- [x]' : '- [ ]'} ${cleanBody}\n`;
      }
    )
    .replace(/<hr\s*\/?>/gi, '\n---\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:div|p|h[1-3]|li|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  text = decodeBasicEntities(text)
    .replace(/\u200B/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}

/**
 * Extracts structured checklist items from either legacy Markdown (`- [ ]`) or WYSIWYG HTML (`data-memo-todo`).
 */
export function extractMemoChecklistItems(content: string): MemoChecklistEntry[] {
  if (!content) return [];
  const items: MemoChecklistEntry[] = [];

  if (isRichMemoHtml(content)) {
    const todoRe = /<div\b[^>]*data-memo-todo="(true|false)"[^>]*>([\s\S]*?)<\/div>/gi;
    let m: RegExpExecArray | null;
    while ((m = todoRe.exec(content)) !== null) {
      const checked = m[1].toLowerCase() === 'true';
      const text = stripAllHtmlTags(m[2]).replace(/\u200B/g, '').trim();
      items.push({ text, checked });
    }
    return items;
  }

  const lineRe = /^\s*-\s+\[([ xX])\]\s?(.*)$/;
  for (const rawLine of content.split(/\r?\n/)) {
    const m = lineRe.exec(rawLine);
    if (m) {
      items.push({
        checked: m[1].toLowerCase() === 'x',
        text: m[2].trim(),
      });
    }
  }
  return items;
}

export function hasMemoRichCheckboxes(content: string): boolean {
  return extractMemoChecklistItems(content).length > 0;
}

function isMeaningfulHtmlFragment(fragment: string): boolean {
  const cleaned = fragment
    .replace(/<br\s*\/?>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u200B/g, '')
    .trim();
  return cleaned.length > 0;
}

/**
 * Splits rich memo HTML into ordered top-level logical lines, preserving BOTH leading/interstitial
 * bare inline runs (common on line 1 of newly typed `contentEditable` notes) AND block elements
 * (`div`, `p`, `h1`-`h3`, `li`, `blockquote`) while keeping inline tags intact.
 */
function splitRichMemoTopLevelLines(html: string): string[] {
  const lines: string[] = [];

  const pushInlineSegment = (segment: string) => {
    for (const part of segment.split(/<br\s*\/?>|\r?\n/i)) {
      const trimmed = part.trim();
      if (isMeaningfulHtmlFragment(trimmed)) {
        lines.push(trimmed);
      }
    }
  };

  // Unwrap list/quote containers so child <li>/<div> blocks flatten cleanly into top-level lines
  const normalized = html
    .replace(/<\/?(?:ul|ol|blockquote)\b[^>]*>/gi, '');

  const topBlockRe = /<(div|p|h[1-3]|li)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = topBlockRe.exec(normalized)) !== null) {
    if (m.index > lastIndex) {
      pushInlineSegment(normalized.slice(lastIndex, m.index));
    }
    const attrs = m[2] || '';
    const inner = m[3] || '';
    // Keep fenced code block content intact without splitting into empty lines
    if (attrs.includes('data-memo-code-block="true"')) {
      const plainCode = stripAllHtmlTags(inner).trim();
      if (plainCode) {
        lines.push(`<code>${escapeHtml(plainCode)}</code>`);
      }
    } else {
      const cleanInner = inner.replace(/^(?:<br\s*\/?>)+|(?:<br\s*\/?>)+$/gi, '').trim();
      if (isMeaningfulHtmlFragment(cleanInner)) {
        lines.push(cleanInner);
      }
    }
    lastIndex = topBlockRe.lastIndex;
  }

  if (lastIndex < normalized.length) {
    pushInlineSegment(normalized.slice(lastIndex));
  }

  return lines;
}

/**
 * Converts a memo cleanly between checklist rows and normal paragraphs while preserving inline HTML styles
 * and conserving 100% of non-empty top-level logical lines (including bare first-line content).
 */
export function convertMemoHtmlChecklistMode(content: string): string {
  const html = memoContentToRichHtml(content);
  if (!html.trim()) {
    return buildCheckboxRowHtml(false, '');
  }

  if (hasMemoRichCheckboxes(html)) {
    // Checklist -> normal blocks (preserving inner <strong>/<mark>/<a> formatting)
    return html.replace(
      /<div\b[^>]*data-memo-todo="(?:true|false)"[^>]*>(?:<span\b[^>]*data-memo-check="(?:true|false)"[^>]*><\/span>)?([\s\S]*?)<\/div>/gi,
      (_m, body: string) => `<div>${body || '<br>'}</div>`
    );
  }

  const logicalLines = splitRichMemoTopLevelLines(html);
  if (logicalLines.length === 0) {
    return buildCheckboxRowHtml(false, '');
  }
  return logicalLines.map((line) => buildCheckboxRowHtml(false, line)).join('');
}
