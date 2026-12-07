/**
 * L2 Pure Memo Checklist & Filtering Engine.
 *
 * Uses portable GitHub-Flavored Markdown task syntax (`- [ ]` / `- [x]`) directly inside
 * `MemoItem.content` so existing SQLite `memos` storage requires zero schema migration.
 */

import type { MemoItem, MemoTheme } from '../types/tasks.ts';
import { memoHtmlToPlainText } from './memoRichContent.ts';

export interface ParsedMemoLine {
  index: number;
  raw: string;
  isCheckbox: boolean;
  checked: boolean;
  text: string;
}

const CHECKBOX_LINE_RE = /^(\s*)-\s+\[([ xX])\]\s?(.*)$/;

export function parseMemoLines(content: string): ParsedMemoLine[] {
  if (!content) return [];
  const rawLines = content.split(/\r?\n/);
  return rawLines.map((raw, index) => {
    const match = CHECKBOX_LINE_RE.exec(raw);
    if (!match) {
      return {
        index,
        raw,
        isCheckbox: false,
        checked: false,
        text: raw,
      };
    }
    return {
      index,
      raw,
      isCheckbox: true,
      checked: match[2].toLowerCase() === 'x',
      text: match[3],
    };
  });
}

export function hasMemoCheckboxes(content: string): boolean {
  return parseMemoLines(content).some((line) => line.isCheckbox);
}

/**
 * Toggles ONLY the specified line's `- [ ]` / `- [x]` marker, leaving every other line untouched.
 */
export function toggleMemoLineCheckbox(content: string, lineIndex: number): string {
  const rawLines = content.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= rawLines.length) return content;

  const target = rawLines[lineIndex];
  const match = CHECKBOX_LINE_RE.exec(target);
  if (!match) return content;

  const indent = match[1];
  const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x';
  const body = match[3];
  rawLines[lineIndex] = `${indent}- [${nextMark}] ${body}`;
  return rawLines.join('\n');
}

/**
 * Converts plain lines in a memo into Markdown checklist items (`- [ ] ...`).
 * Preserves existing checklist lines and blank separator lines cleanly.
 */
export function convertMemoToChecklist(content: string): string {
  const trimmed = (content || '').trim();
  if (!trimmed) return '- [ ] ';
  return content
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim()) return line;
      if (CHECKBOX_LINE_RE.test(line)) return line;
      const cleaned = line.replace(/^\s*(?:[-*•]\s+)/, '').trim();
      return `- [ ] ${cleaned}`;
    })
    .join('\n');
}

/**
 * Strips `- [ ] ` / `- [x] ` prefixes back to clean plain lines.
 */
export function convertChecklistToPlainText(content: string): string {
  return (content || '')
    .split(/\r?\n/)
    .map((line) => {
      const match = CHECKBOX_LINE_RE.exec(line);
      return match ? match[3] : line;
    })
    .join('\n');
}

/**
 * Filters memos by keyword (title + content) and optional theme color, preserving pin-first order.
 */
export function filterMemos(
  memos: MemoItem[],
  searchQuery: string,
  themeFilter: MemoTheme | 'all' = 'all'
): MemoItem[] {
  const q = searchQuery.trim().toLowerCase();
  const filtered = memos.filter((memo) => {
    if (themeFilter !== 'all' && memo.theme !== themeFilter) return false;
    if (!q) return true;
    const inTitle = (memo.title || '').toLowerCase().includes(q);
    const plainBody = memoHtmlToPlainText(memo.content || '').toLowerCase();
    const inContent = plainBody.includes(q);
    return inTitle || inContent;
  });

  return [...filtered].sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
}
