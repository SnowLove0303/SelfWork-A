/**
 * L2 Pure Engine: HTML inline text mapping, matching, safe range replacement and formatting.
 * No DOM/IO/business literals. Operates purely on HTML fragment strings.
 */
import type { DocBlock } from '../types/docs.ts';

export interface InlineMatch {
  start: number;
  end: number;
  index: number;
  snippet: string;
}

export interface InlineFindResult {
  plainText: string;
  matches: InlineMatch[];
}

export type InlineReplaceResult =
  | { ok: true; html: string; replaced: number }
  | { ok: false; code: 'TEXT_NOT_FOUND' | 'TEXT_AMBIGUOUS'; matchCount: number };

export interface InlineMatchOptions {
  caseSensitive?: boolean;
}

export interface InlineLiteralOptions extends InlineMatchOptions {
  occurrence?: number;
  all?: boolean;
}

export type InlineFormatStyle = 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'clear';

interface RawUnit {
  kind: 'tag' | 'text';
  raw: string;
  plain: string;
  start: number;
  end: number;
  tagName?: string;
  closing?: boolean;
  selfClosing?: boolean;
  pairIndex?: number;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function decodeEntity(token: string): string | null {
  if (!token.startsWith('&') || !token.endsWith(';')) return null;
  const body = token.slice(1, -1);
  if (!body) return null;
  if (body[0] === '#') {
    const isHex = body[1] === 'x' || body[1] === 'X';
    const digits = isHex ? body.slice(2) : body.slice(1);
    if (!digits) return null;
    const code = Number.parseInt(digits, isHex ? 16 : 10);
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return null;
    if (code >= 0xd800 && code <= 0xdfff) return '\ufffd';
    try {
      return String.fromCodePoint(code);
    } catch {
      return null;
    }
  }
  const lower = body.toLowerCase();
  return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : null;
}

function parseTagShape(raw: string): { name: string; closing: boolean; selfClosing: boolean } | null {
  const match = /^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(raw);
  if (!match) return null;
  const closing = match[1] === '/';
  const name = match[2].toLowerCase();
  const selfClosing = closing ? false : /\/\s*>$/.test(raw) || VOID_TAGS.has(name);
  return { name, closing, selfClosing };
}

function tokenize(html: string): { units: RawUnit[]; plain: string } {
  const units: RawUnit[] = [];
  let plain = '';
  let i = 0;
  const len = html.length;
  while (i < len) {
    if (html[i] === '<') {
      let end = -1;
      if (html.startsWith('<!--', i)) {
        const close = html.indexOf('-->', i + 4);
        end = close >= 0 ? close + 3 : len;
      } else {
        let quote: string | null = null;
        for (let j = i + 1; j < len; j += 1) {
          const ch = html[j];
          if (quote) {
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === '>') {
            end = j + 1;
            break;
          }
        }
      }
      if (end > i) {
        const raw = html.slice(i, end);
        const shape = parseTagShape(raw);
        units.push({
          kind: 'tag',
          raw,
          plain: '',
          start: plain.length,
          end: plain.length,
          tagName: shape?.name,
          closing: shape?.closing,
          selfClosing: shape?.selfClosing,
        });
        i = end;
        continue;
      }
    }
    if (html[i] === '&') {
      const semi = html.indexOf(';', i + 1);
      if (semi > i && semi - i <= 12) {
        const raw = html.slice(i, semi + 1);
        const decoded = decodeEntity(raw);
        if (decoded !== null && decoded.length > 0) {
          const start = plain.length;
          plain += decoded;
          units.push({ kind: 'text', raw, plain: decoded, start, end: plain.length });
          i = semi + 1;
          continue;
        }
      }
    }
    const ch = html[i];
    const start = plain.length;
    plain += ch;
    units.push({ kind: 'text', raw: ch, plain: ch, start, end: plain.length });
    i += 1;
  }
  pairTags(units);
  return { units, plain };
}

function pairTags(units: RawUnit[]): void {
  const stack: number[] = [];
  for (let idx = 0; idx < units.length; idx += 1) {
    const u = units[idx];
    if (u.kind !== 'tag' || !u.tagName) continue;
    if (u.selfClosing) continue;
    if (u.closing) {
      for (let s = stack.length - 1; s >= 0; s -= 1) {
        const openIdx = stack[s];
        if (units[openIdx].tagName === u.tagName) {
          u.pairIndex = openIdx;
          units[openIdx].pairIndex = idx;
          stack.length = s;
          break;
        }
      }
    } else {
      stack.push(idx);
    }
  }
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  return tokenize(html).plain;
}

export function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, ' ');
}

export function plainTextToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br>');
}

function makeSnippet(plain: string, start: number, end: number): string {
  const from = Math.max(0, start - 24);
  const to = Math.min(plain.length, end + 40);
  const prefix = from > 0 ? '…' : '';
  const suffix = to < plain.length ? '…' : '';
  return `${prefix}${plain.slice(from, to).replace(/\s+/g, ' ').trim()}${suffix}`;
}

export function findTextMatches(
  html: string,
  query: string,
  options: InlineMatchOptions = {}
): InlineFindResult {
  const { plain } = tokenize(html || '');
  if (!query) return { plainText: plain, matches: [] };
  const caseSensitive = options.caseSensitive === true;
  const haystack = caseSensitive ? plain : plain.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  if (!needle) return { plainText: plain, matches: [] };
  const matches: InlineMatch[] = [];
  let searchFrom = 0;
  while (searchFrom <= haystack.length - needle.length) {
    const hit = haystack.indexOf(needle, searchFrom);
    if (hit < 0) break;
    matches.push({
      start: hit,
      end: hit + needle.length,
      index: matches.length,
      snippet: makeSnippet(plain, hit, hit + needle.length),
    });
    searchFrom = hit + Math.max(1, needle.length);
  }
  return { plainText: plain, matches };
}

export function countPlainOccurrences(
  plainText: string,
  needle: string,
  caseSensitive = false
): number {
  if (!needle || !plainText) return 0;
  const hay = caseSensitive ? plainText : plainText.toLowerCase();
  const target = caseSensitive ? needle : needle.toLowerCase();
  if (!target) return 0;
  let count = 0;
  let from = 0;
  while (from <= hay.length - target.length) {
    const hit = hay.indexOf(target, from);
    if (hit < 0) break;
    count += 1;
    from = hit + Math.max(1, target.length);
  }
  return count;
}

export function blockToPlainText(
  block: Pick<DocBlock, 'blockType' | 'content' | 'properties'>
): string {
  if (block.blockType === 'table') {
    const rows = block.properties?.rows;
    if (!Array.isArray(rows)) return '';
    return rows
      .map((row) =>
        Array.isArray(row) ? row.map((c) => htmlToPlainText(String(c ?? ''))).join(' | ') : ''
      )
      .join('\n');
  }
  if (block.blockType === 'code' || block.blockType === 'math') return block.content || '';
  if (block.blockType === 'divider') return '';
  return htmlToPlainText(block.content || '');
}

export function countOccurrencesBefore(
  plainText: string,
  needle: string,
  position: number,
  caseSensitive = false
): number {
  if (!needle || position <= 0) return 0;
  return countPlainOccurrences(plainText.slice(0, position), needle, caseSensitive);
}

export function replacePlainRange(
  html: string,
  start: number,
  end: number,
  replacementHtml: string
): string {
  const source = html || '';
  const { units, plain } = tokenize(source);
  const plainLen = plain.length;
  const safeStart = Math.max(0, Math.min(plainLen, Math.floor(start)));
  const safeEnd = Math.max(safeStart, Math.min(plainLen, Math.floor(end)));
  const out: string[] = [];
  let inserted = false;

  const shouldDropTag = (idx: number): boolean => {
    const u = units[idx];
    const pos = u.start;
    if (safeStart === safeEnd) return false;
    if (pos > safeStart && pos < safeEnd) return true;
    if (pos === safeStart || pos === safeEnd) {
      if (typeof u.pairIndex === 'number') {
        const partnerPos = units[u.pairIndex].start;
        if (partnerPos > safeStart && partnerPos < safeEnd) return true;
      }
    }
    return false;
  };

  for (let idx = 0; idx < units.length; idx += 1) {
    const u = units[idx];
    if (u.kind === 'tag') {
      if (!shouldDropTag(idx)) out.push(u.raw);
      continue;
    }
    const reachesStart = safeStart === safeEnd ? u.end > safeStart : u.end > safeStart && u.start < safeEnd;
    if (!inserted && reachesStart) {
      out.push(replacementHtml);
      inserted = true;
    }
    const overlaps = safeStart < safeEnd && u.start < safeEnd && u.end > safeStart;
    if (!overlaps) out.push(u.raw);
  }
  if (!inserted) out.push(replacementHtml);
  return out.join('');
}

export function getPlainRange(html: string, start: number, end: number): string {
  const { plain } = tokenize(html || '');
  const s = Math.max(0, Math.min(plain.length, Math.floor(start)));
  const e = Math.max(s, Math.min(plain.length, Math.floor(end)));
  return plain.slice(s, e);
}

export function sliceRawRange(html: string, start: number, end: number): string {
  const { units } = tokenize(html || '');
  const out: string[] = [];
  for (let idx = 0; idx < units.length; idx += 1) {
    const u = units[idx];
    if (u.kind === 'tag') {
      if (!u.tagName) continue;
      const pos = u.start;
      const strictlyInside = pos > start && pos < end;
      if (!strictlyInside) continue;
      if (typeof u.pairIndex === 'number') {
        const partner = units[u.pairIndex];
        if (partner.start > start && partner.start < end) out.push(u.raw);
      } else {
        out.push(u.raw);
      }
      continue;
    }
    const overlaps = u.start < end && u.end > start;
    if (overlaps) out.push(u.raw);
  }
  return out.join('');
}

function resolveTargetMatches(
  matches: InlineMatch[],
  options: InlineLiteralOptions
): { ok: true; targets: InlineMatch[] } | { ok: false; code: 'TEXT_NOT_FOUND' | 'TEXT_AMBIGUOUS'; matchCount: number } {
  if (matches.length === 0) return { ok: false, code: 'TEXT_NOT_FOUND', matchCount: 0 };
  if (options.all === true) return { ok: true, targets: matches };
  if (typeof options.occurrence === 'number' && Number.isFinite(options.occurrence)) {
    const wanted = Math.floor(options.occurrence);
    const hit = matches.find((m) => m.index === wanted - 1);
    if (!hit) return { ok: false, code: 'TEXT_NOT_FOUND', matchCount: matches.length };
    return { ok: true, targets: [hit] };
  }
  if (matches.length > 1) {
    return { ok: false, code: 'TEXT_AMBIGUOUS', matchCount: matches.length };
  }
  return { ok: true, targets: [matches[0]] };
}

export function replaceTextLiteral(
  html: string,
  search: string,
  replacement: string,
  options: InlineLiteralOptions = {}
): InlineReplaceResult {
  if (!search) return { ok: false, code: 'TEXT_NOT_FOUND', matchCount: 0 };
  const source = html || '';
  const { matches } = findTextMatches(source, search, options);
  const resolved = resolveTargetMatches(matches, options);
  if (!resolved.ok) return resolved;
  const replacementHtml = plainTextToHtml(replacement);
  let next = source;
  const ordered = [...resolved.targets].sort((a, b) => b.start - a.start);
  for (const target of ordered) {
    next = replacePlainRange(next, target.start, target.end, replacementHtml);
  }
  return { ok: true, html: next, replaced: ordered.length };
}

const FORMAT_TAGS: Record<Exclude<InlineFormatStyle, 'clear'>, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strike: 'del',
  code: 'code',
};

const FORMATTING_TAG_NAMES = new Set(['strong', 'em', 'u', 'del', 'code', 'b', 'i', 's', 'mark', 'span']);

function removeExactFormattingWrappers(html: string, start: number, end: number): string {
  const { units } = tokenize(html);
  const drop = new Set<number>();
  for (let idx = 0; idx < units.length; idx += 1) {
    const u = units[idx];
    if (u.kind !== 'tag' || !u.tagName || !FORMATTING_TAG_NAMES.has(u.tagName)) continue;
    if (typeof u.pairIndex !== 'number') continue;
    const partner = units[u.pairIndex];
    const open = u.closing ? partner : u;
    const close = u.closing ? u : partner;
    if (open.start === start && close.start === end) {
      drop.add(idx);
      drop.add(u.pairIndex);
    }
  }
  if (drop.size === 0) return html;
  return units.map((u, idx) => (drop.has(idx) ? '' : u.raw)).join('');
}

export function applyInlineFormat(
  html: string,
  search: string,
  style: InlineFormatStyle,
  options: InlineLiteralOptions = {}
): InlineReplaceResult {
  if (!search) return { ok: false, code: 'TEXT_NOT_FOUND', matchCount: 0 };
  const source = html || '';
  const { plainText, matches } = findTextMatches(source, search, options);
  const resolved = resolveTargetMatches(matches, options);
  if (!resolved.ok) return resolved;
  let next = source;
  const ordered = [...resolved.targets].sort((a, b) => b.start - a.start);
  for (const target of ordered) {
    let replacementHtml: string;
    if (style === 'clear') {
      next = removeExactFormattingWrappers(next, target.start, target.end);
      replacementHtml = plainTextToHtml(plainText.slice(target.start, target.end));
    } else {
      const tag = FORMAT_TAGS[style];
      const inner = sliceRawRange(next, target.start, target.end) || plainTextToHtml(plainText.slice(target.start, target.end));
      replacementHtml = `<${tag}>${inner}</${tag}>`;
    }
    next = replacePlainRange(next, target.start, target.end, replacementHtml);
  }
  return { ok: true, html: next, replaced: ordered.length };
}

export function insertTextAt(html: string, position: 'start' | 'end', text: string): string {
  const fragment = plainTextToHtml(text);
  if (position === 'start') return `${fragment}${html || ''}`;
  return `${html || ''}${fragment}`;
}

export function buildPageLinkHtml(targetPageId: string, label: string, icon?: string): string {
  const idAttr = escapeAttr(targetPageId);
  const safeLabel = escapeHtml(label || targetPageId);
  const iconPrefix = icon ? `${escapeHtml(icon)} ` : '';
  return `<a data-page-link="true" href="#/page/${idAttr}" class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 hover:text-sky-200 border border-sky-500/30 font-medium text-xs mx-0.5 select-none no-underline cursor-pointer transition-colors" contenteditable="false">${iconPrefix}${safeLabel}</a>&nbsp;`;
}
