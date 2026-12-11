/**
 * L2 Pure Engine: Cross-Format Text Myers Diff & Spreadsheet Key-Column Row/Cell Diff.
 * Zero React/DOM/external side-effects.
 */

import { diffLines, diffWordsWithSpace, type Change } from 'diff';
import type {
  CompareTabularSheet,
  DiffTextHunk,
  TabularDiffResult,
  TabularRowDiffItem,
  TabularRowDiffStatus,
  TextDiffResult,
} from '../types/compare.ts';

function normalizeDiffLineEnding(text: string): string {
  return String(text || '').replace(/\r\n/g, '\n');
}

function splitNonTrailingLines(value: string): string[] {
  if (!value) return [];
  const lines = value.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

export function computeTextDiff(
  leftPaneId: string,
  rightPaneId: string,
  leftText: string,
  rightText: string
): TextDiffResult {
  const normLeft = normalizeDiffLineEnding(leftText);
  const normRight = normalizeDiffLineEnding(rightText);
  const changes: Change[] = diffLines(normLeft, normRight);

  let leftCursor = 1;
  let rightCursor = 1;
  let addedCount = 0;
  let removedCount = 0;
  const hunks: DiffTextHunk[] = [];
  const changeHunkIndices: number[] = [];

  changes.forEach((part, idx) => {
    const lineCount = Math.max(1, splitNonTrailingLines(part.value).length);
    const type: DiffTextHunk['type'] = part.added ? 'added' : part.removed ? 'removed' : 'equal';
    const leftLineStart = leftCursor;
    const rightLineStart = rightCursor;

    if (type !== 'added') {
      leftCursor += lineCount;
    }
    if (type !== 'removed') {
      rightCursor += lineCount;
    }

    if (type === 'added') {
      addedCount += lineCount;
      changeHunkIndices.push(idx);
    }
    if (type === 'removed') {
      removedCount += lineCount;
      changeHunkIndices.push(idx);
    }

    hunks.push({
      id: `hunk-${idx}`,
      type,
      value: part.value,
      leftLineStart,
      leftLineEnd: type === 'added' ? leftLineStart : leftCursor - 1,
      rightLineStart,
      rightLineEnd: type === 'removed' ? rightLineStart : rightCursor - 1,
      anchorIndex: type === 'equal' ? undefined : changeHunkIndices.length - 1,
    });
  });

  return {
    leftPaneId,
    rightPaneId,
    hunks,
    addedCount,
    removedCount,
    changeHunkIndices,
    computedAtMs: Date.now(),
  };
}

export interface InlineWordSegment {
  type: 'equal' | 'added' | 'removed';
  value: string;
}

export function computeInlineWordDiff(leftSnippet: string, rightSnippet: string): InlineWordSegment[] {
  const raw = diffWordsWithSpace(normalizeDiffLineEnding(leftSnippet), normalizeDiffLineEnding(rightSnippet));
  return raw.map((part) => ({
    type: part.added ? 'added' : part.removed ? 'removed' : 'equal',
    value: part.value,
  }));
}

interface IndexedTabularRow {
  uniqueKey: string;
  displayKey: string;
  rowIndex: number;
  row: string[];
}

function indexSheetRowsByKey(sheet: CompareTabularSheet, keyColumnIndex: number): IndexedTabularRow[] {
  const seenCounts = new Map<string, number>();
  return sheet.rows.map((row, rowIndex) => {
    const rawKey = String(row[keyColumnIndex] ?? '').trim();
    const baseKey = rawKey || `__row_${rowIndex + 1}`;
    const prevCount = seenCounts.get(baseKey) ?? 0;
    seenCounts.set(baseKey, prevCount + 1);
    const uniqueKey = prevCount === 0 ? baseKey : `${baseKey}#${prevCount + 1}`;
    return {
      uniqueKey,
      displayKey: rawKey || `#${rowIndex + 1}`,
      rowIndex,
      row,
    };
  });
}

export function diffTabularSheetsByKey(
  leftPaneId: string,
  rightPaneId: string,
  sheetName: string,
  leftSheet: CompareTabularSheet,
  rightSheet: CompareTabularSheet,
  keyColumnIndex = 0
): TabularDiffResult {
  const safeKeyCol = Math.max(0, Math.trunc(keyColumnIndex));
  const maxCols = Math.max(leftSheet.headers.length, rightSheet.headers.length, safeKeyCol + 1);
  const headers = Array.from({ length: maxCols }, (_, colIdx) => {
    const l = leftSheet.headers[colIdx];
    const r = rightSheet.headers[colIdx];
    if (l && r && l !== r) return `${l} / ${r}`;
    return l || r || `列 ${colIdx + 1}`;
  });

  const leftIndexed = indexSheetRowsByKey(leftSheet, safeKeyCol);
  const rightIndexed = indexSheetRowsByKey(rightSheet, safeKeyCol);
  const rightByUniqueKey = new Map(rightIndexed.map((item) => [item.uniqueKey, item]));
  const matchedRightKeys = new Set<string>();

  const rows: TabularRowDiffItem[] = [];
  const counts: Record<TabularRowDiffStatus, number> = {
    added: 0,
    removed: 0,
    modified: 0,
    unchanged: 0,
  };

  for (const leftItem of leftIndexed) {
    const rightItem = rightByUniqueKey.get(leftItem.uniqueKey);
    if (!rightItem) {
      counts.removed += 1;
      rows.push({
        key: leftItem.displayKey,
        status: 'removed',
        leftRowIndex: leftItem.rowIndex,
        rightRowIndex: null,
        leftRow: leftItem.row,
        rightRow: null,
        changedColIndices: [],
      });
      continue;
    }

    matchedRightKeys.add(rightItem.uniqueKey);
    const changedColIndices: number[] = [];
    for (let c = 0; c < maxCols; c++) {
      const lv = String(leftItem.row[c] ?? '').trim();
      const rv = String(rightItem.row[c] ?? '').trim();
      if (lv !== rv) {
        changedColIndices.push(c);
      }
    }

    const status: TabularRowDiffStatus = changedColIndices.length > 0 ? 'modified' : 'unchanged';
    counts[status] += 1;
    rows.push({
      key: leftItem.displayKey,
      status,
      leftRowIndex: leftItem.rowIndex,
      rightRowIndex: rightItem.rowIndex,
      leftRow: leftItem.row,
      rightRow: rightItem.row,
      changedColIndices,
    });
  }

  for (const rightItem of rightIndexed) {
    if (matchedRightKeys.has(rightItem.uniqueKey)) continue;
    counts.added += 1;
    rows.push({
      key: rightItem.displayKey,
      status: 'added',
      leftRowIndex: null,
      rightRowIndex: rightItem.rowIndex,
      leftRow: null,
      rightRow: rightItem.row,
      changedColIndices: [],
    });
  }

  return {
    leftPaneId,
    rightPaneId,
    sheetName,
    keyColumnIndex: safeKeyCol,
    headers,
    rows,
    counts,
    computedAtMs: Date.now(),
  };
}
