/**
 * L2 Pure Engine for Portable Lightweight Markdown Parsing, XSS-Safe Inline ASTs,
 * Selection Format Toggling, and Smart List Continuation on Enter.
 *
 * Strictly pure and content-agnostic: zero React, DOM, or SQLite dependencies.
 */

export type MemoBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string; lineIndex: number }
  | { type: 'checkbox'; checked: boolean; text: string; lineIndex: number }
  | { type: 'bullet'; text: string; lineIndex: number }
  | { type: 'numbered'; order: number; text: string; lineIndex: number }
  | { type: 'quote'; lines: string[]; startLine: number }
  | { type: 'divider'; lineIndex: number }
  | { type: 'code'; language: string; code: string; startLine: number }
  | { type: 'paragraph'; lines: string[]; startLine: number };

export type MemoInlineToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'strike'; text: string }
  | { type: 'highlight'; text: string }
  | { type: 'link'; label: string; href: string };

export type MemoInlineFormat =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'highlight'
  | 'link'
  | 'clear';

export interface TextSelectionUpdate {
  nextText: string;
  nextStart: number;
  nextEnd: number;
}

const FENCE_OPEN_RE = /^\s*```([a-zA-Z0-9_+-]*)\s*$/;
const FENCE_CLOSE_RE = /^\s*```\s*$/;
const DIVIDER_RE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const HEADING_RE = /^\s*(#{1,3})\s+(.+)$/;
const CHECKBOX_RE = /^\s*-\s+\[([ xX])\]\s?(.*)$/;
const BULLET_RE = /^\s*(?:[-*•])\s+(.+)$/;
const NUMBERED_RE = /^\s*(\d+)\.\s+(.+)$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;

const FORMAT_DELIMITERS: Readonly<Record<'bold' | 'italic' | 'strike' | 'code' | 'highlight', string>> = {
  bold: '**',
  italic: '*',
  strike: '~~',
  code: '`',
  highlight: '==',
};

const TRAILING_URL_PUNCT_RE = /[.,;:!?，。；：！？]+$/;
const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/**
 * Validates that a URL uses strictly `http:` or `https:` protocol (blocks `javascript:`, `data:`, etc.).
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Normalizes user-entered URLs (defaulting bare hostnames to `https://`) while rejecting unsafe schemes.
 */
export function normalizeSafeLinkUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (EXPLICIT_SCHEME_RE.test(trimmed)) {
    return isSafeHttpUrl(trimmed) ? trimmed : null;
  }
  const candidate = `https://${trimmed}`;
  return isSafeHttpUrl(candidate) ? candidate : null;
}

/**
 * Parses portable Markdown into typed lightweight block AST nodes while preserving exact
 * line indices for interactive checkboxes (`toggleMemoLineCheckbox` compatibility).
 */
export function parseMemoBlocks(content: string): MemoBlock[] {
  if (!content) return [];
  const rawLines = content.split(/\r?\n/);
  const blocks: MemoBlock[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // 1. Fenced code block (gracefully recovers if closing fence is omitted at EOF)
    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const startLine = i;
      const language = (fenceMatch[1] || 'plaintext').toLowerCase();
      const codeLines: string[] = [];
      i += 1;
      while (i < rawLines.length && !FENCE_CLOSE_RE.test(rawLines[i])) {
        codeLines.push(rawLines[i]);
        i += 1;
      }
      if (i < rawLines.length && FENCE_CLOSE_RE.test(rawLines[i])) {
        i += 1;
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
        startLine,
      });
      continue;
    }

    // 2. Horizontal divider
    if (DIVIDER_RE.test(line)) {
      blocks.push({ type: 'divider', lineIndex: i });
      i += 1;
      continue;
    }

    // 3. Heading H1-H3
    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2].trim(),
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    // 4. Interactive checkbox (must be tested before generic bullet `- `)
    const checkboxMatch = CHECKBOX_RE.exec(line);
    if (checkboxMatch) {
      blocks.push({
        type: 'checkbox',
        checked: checkboxMatch[1].toLowerCase() === 'x',
        text: checkboxMatch[2],
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    // 5. Bullet list item
    const bulletMatch = BULLET_RE.exec(line);
    if (bulletMatch) {
      blocks.push({
        type: 'bullet',
        text: bulletMatch[1],
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    // 6. Numbered list item
    const numberedMatch = NUMBERED_RE.exec(line);
    if (numberedMatch) {
      blocks.push({
        type: 'numbered',
        order: Number(numberedMatch[1]),
        text: numberedMatch[2],
        lineIndex: i,
      });
      i += 1;
      continue;
    }

    // 7. Blockquote (coalesce consecutive quote lines)
    const quoteMatch = QUOTE_RE.exec(line);
    if (quoteMatch) {
      const startLine = i;
      const quoteLines: string[] = [quoteMatch[1]];
      i += 1;
      while (i < rawLines.length) {
        const nextQuote = QUOTE_RE.exec(rawLines[i]);
        if (!nextQuote) break;
        quoteLines.push(nextQuote[1]);
        i += 1;
      }
      blocks.push({ type: 'quote', lines: quoteLines, startLine });
      continue;
    }

    // 8. Normal paragraph (coalesce consecutive plain lines until blank or block starter)
    const startLine = i;
    const paraLines: string[] = [line];
    i += 1;
    while (i < rawLines.length) {
      const next = rawLines[i];
      if (
        !next.trim() ||
        FENCE_OPEN_RE.test(next) ||
        DIVIDER_RE.test(next) ||
        HEADING_RE.test(next) ||
        CHECKBOX_RE.test(next) ||
        BULLET_RE.test(next) ||
        NUMBERED_RE.test(next) ||
        QUOTE_RE.test(next)
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paraLines, startLine });
  }

  return blocks;
}

interface InlineMatchCandidate {
  index: number;
  length: number;
  token: MemoInlineToken;
}

const INLINE_RULES: readonly {
  regex: RegExp;
  toToken: (match: RegExpExecArray) => { token: MemoInlineToken; consumeLength: number } | null;
}[] = [
  {
    // Inline code takes highest priority so syntax markers inside backticks stay literal
    regex: /`([^`\n]+)`/g,
    toToken: (m) => ({
      token: { type: 'code', text: m[1] },
      consumeLength: m[0].length,
    }),
  },
  {
    // Markdown link [label](url) — strictly safe http/https only
    regex: /\[([^\]\n]+)\]\(([^)\s]+)\)/g,
    toToken: (m) => {
      if (!isSafeHttpUrl(m[2])) {
        return {
          token: { type: 'text', text: m[0] },
          consumeLength: m[0].length,
        };
      }
      return {
        token: { type: 'link', label: m[1], href: m[2] },
        consumeLength: m[0].length,
      };
    },
  },
  {
    // Bare http/https URL (strips trailing sentence punctuation cleanly)
    regex: /https?:\/\/[^\s<>()]+/g,
    toToken: (m) => {
      const cleanUrl = m[0].replace(TRAILING_URL_PUNCT_RE, '');
      if (!isSafeHttpUrl(cleanUrl)) return null;
      return {
        token: { type: 'link', label: cleanUrl, href: cleanUrl },
        consumeLength: cleanUrl.length,
      };
    },
  },
  {
    regex: /\*\*([^*\n]+?)\*\*/g,
    toToken: (m) => ({
      token: { type: 'bold', text: m[1] },
      consumeLength: m[0].length,
    }),
  },
  {
    regex: /==([^=\n]+?)==/g,
    toToken: (m) => ({
      token: { type: 'highlight', text: m[1] },
      consumeLength: m[0].length,
    }),
  },
  {
    regex: /~~([^~\n]+?)~~/g,
    toToken: (m) => ({
      token: { type: 'strike', text: m[1] },
      consumeLength: m[0].length,
    }),
  },
  {
    // Single-asterisk italic that never matches **bold** or space-padded arithmetic like `a * b * c`
    regex: /(?<!\*)\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*(?!\*)/g,
    toToken: (m) => ({
      token: { type: 'italic', text: m[1] },
      consumeLength: m[0].length,
    }),
  },
];

function pushInlineToken(out: MemoInlineToken[], token: MemoInlineToken): void {
  if (token.type === 'text' && !token.text) return;
  const prev = out[out.length - 1];
  if (token.type === 'text' && prev && prev.type === 'text') {
    prev.text += token.text;
    return;
  }
  out.push(token);
}

/**
 * Parses a single line into XSS-safe inline AST tokens (zero HTML string injection).
 */
export function parseMemoInline(text: string): MemoInlineToken[] {
  if (!text) return [];
  const tokens: MemoInlineToken[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    let best: InlineMatchCandidate | null = null;

    for (const rule of INLINE_RULES) {
      const rx = new RegExp(rule.regex.source, rule.regex.flags);
      rx.lastIndex = cursor;
      const match = rx.exec(text);
      if (!match || match.index < cursor) continue;
      if (best && match.index >= best.index) continue;

      const built = rule.toToken(match);
      if (!built || built.consumeLength <= 0) continue;

      best = {
        index: match.index,
        length: built.consumeLength,
        token: built.token,
      };
      if (best.index === cursor) break;
    }

    if (!best) {
      pushInlineToken(tokens, { type: 'text', text: text.slice(cursor) });
      break;
    }

    if (best.index > cursor) {
      pushInlineToken(tokens, { type: 'text', text: text.slice(cursor, best.index) });
    }
    pushInlineToken(tokens, best.token);
    cursor = best.index + best.length;
  }

  return tokens;
}

function isSingleStarWrapped(text: string, start: number, end: number): boolean {
  if (start < 1 || end >= text.length) return false;
  if (text[start - 1] !== '*' || text[end] !== '*') return false;
  const doubleBefore = start >= 2 && text[start - 2] === '*';
  const doubleAfter = end + 1 < text.length && text[end + 1] === '*';
  const tripleBefore = start >= 3 && text[start - 3] === '*';
  const tripleAfter = end + 2 < text.length && text[end + 2] === '*';
  if (doubleBefore && doubleAfter && !(tripleBefore && tripleAfter)) {
    return false;
  }
  return true;
}

function stripInlineFormatting(slice: string): string {
  return slice
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/~~([^~\n]+?)~~/g, '$1')
    .replace(/==([^=\n]+?)==/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/(?<!\*)\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*(?!\*)/g, '$1');
}

/**
 * Pure selection-preserving inline formatter for textarea editors.
 * Toggles delimiter wrappers cleanly (unwrap instead of double-wrapping) and validates safe links.
 */
export function applyMemoInlineFormat(
  text: string,
  selStart: number,
  selEnd: number,
  format: MemoInlineFormat,
  linkUrl?: string
): TextSelectionUpdate {
  const start = Math.max(0, Math.min(selStart, selEnd, text.length));
  const end = Math.max(start, Math.min(Math.max(selStart, selEnd), text.length));
  const selected = text.slice(start, end);

  if (format === 'clear') {
    if (start === end) return { nextText: text, nextStart: start, nextEnd: end };
    const cleaned = stripInlineFormatting(selected);
    const nextText = text.slice(0, start) + cleaned + text.slice(end);
    return { nextText, nextStart: start, nextEnd: start + cleaned.length };
  }

  if (format === 'link') {
    const safeUrl = normalizeSafeLinkUrl(linkUrl || '');
    if (!safeUrl) return { nextText: text, nextStart: start, nextEnd: end };
    const label = selected.trim() || safeUrl;
    const replacement = `[${label}](${safeUrl})`;
    const nextText = text.slice(0, start) + replacement + text.slice(end);
    const caret = start + replacement.length;
    return { nextText, nextStart: caret, nextEnd: caret };
  }

  const delim = FORMAT_DELIMITERS[format];
  const dLen = delim.length;

  // 1. Toggle off if selection is immediately surrounded by delimiter
  const hasOuterWrap =
    format === 'italic'
      ? isSingleStarWrapped(text, start, end)
      : start >= dLen &&
        text.slice(start - dLen, start) === delim &&
        text.slice(end, end + dLen) === delim;

  if (hasOuterWrap) {
    const nextText = text.slice(0, start - dLen) + selected + text.slice(end + dLen);
    return {
      nextText,
      nextStart: start - dLen,
      nextEnd: end - dLen,
    };
  }

  // 2. Toggle off if selection itself includes the matching wrapper
  const hasInnerWrap =
    selected.length > dLen * 2 &&
    selected.startsWith(delim) &&
    selected.endsWith(delim) &&
    (format !== 'italic' || !(selected.startsWith('**') && selected.endsWith('**')));

  if (hasInnerWrap) {
    const inner = selected.slice(dLen, selected.length - dLen);
    const nextText = text.slice(0, start) + inner + text.slice(end);
    return {
      nextText,
      nextStart: start,
      nextEnd: start + inner.length,
    };
  }

  // 3. Wrap selection (or insert pair with caret centered when selection is empty)
  const wrapped = `${delim}${selected}${delim}`;
  const nextText = text.slice(0, start) + wrapped + text.slice(end);
  return {
    nextText,
    nextStart: start + dLen,
    nextEnd: end + dLen,
  };
}

/**
 * Smart Enter continuation for checklists, bullets, numbered lists, and blockquotes.
 * - Non-empty list item -> inserts newline with next matching prefix (`1.` -> `2.`, `- [x]` -> `- [ ]`).
 * - Empty marker item -> cleanly exits list mode by clearing the bare marker line.
 * - Regular prose line -> returns `null` so browser default newline runs.
 */
export function continueMemoListOnEnter(
  text: string,
  caretPos: number
): TextSelectionUpdate | null {
  const pos = Math.max(0, Math.min(caretPos, text.length));
  const prevNewline = text.lastIndexOf('\n', pos - 1);
  const lineStart = prevNewline === -1 ? 0 : prevNewline + 1;
  const nextNewline = text.indexOf('\n', pos);
  const lineEnd = nextNewline === -1 ? text.length : nextNewline;

  const beforeCaret = text.slice(lineStart, pos);
  const afterCaret = text.slice(pos, lineEnd);

  let nextPrefix: string | null = null;
  let bodyBefore = '';

  const chk = /^(\s*)-\s+\[([ xX])\]\s?(.*)$/.exec(beforeCaret);
  if (chk) {
    nextPrefix = `${chk[1]}- [ ] `;
    bodyBefore = chk[3];
  } else {
    const bul = /^(\s*)([-*•])\s+(.*)$/.exec(beforeCaret);
    if (bul) {
      nextPrefix = `${bul[1]}${bul[2]} `;
      bodyBefore = bul[3];
    } else {
      const num = /^(\s*)(\d+)\.\s+(.*)$/.exec(beforeCaret);
      if (num) {
        nextPrefix = `${num[1]}${Number(num[2]) + 1}. `;
        bodyBefore = num[3];
      } else {
        const qt = /^(\s*)>\s?(.*)$/.exec(beforeCaret);
        if (qt) {
          nextPrefix = `${qt[1]}> `;
          bodyBefore = qt[2];
        }
      }
    }
  }

  if (nextPrefix === null) return null;

  // Pressing Enter on an empty marker exits list mode cleanly
  if (!bodyBefore.trim() && !afterCaret.trim()) {
    const nextText = text.slice(0, lineStart) + text.slice(lineEnd);
    return { nextText, nextStart: lineStart, nextEnd: lineStart };
  }

  const insertion = `\n${nextPrefix}`;
  const nextText = text.slice(0, pos) + insertion + text.slice(pos);
  const nextCaret = pos + insertion.length;
  return { nextText, nextStart: nextCaret, nextEnd: nextCaret };
}
