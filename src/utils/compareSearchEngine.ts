/**
 * L2 Pure Engine: Cross-Pane Multi-Format Search Indexer.
 * Supports literal & safe regex search across text blocks, PDF pages, and Excel/CSV grids.
 */

import type {
  ComparePaneState,
  DecodedCompareDocument,
  PaneSearchResult,
  SearchMatchItem,
} from '../types/compare.ts';

export interface CompareSearchOptions {
  caseSensitive?: boolean;
  isRegex?: boolean;
  maxMatchesPerPane?: number;
}

export type CompiledSearchQuery =
  | { ok: true; regex: RegExp | null; rawQuery: string }
  | { ok: false; error: string };

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function compileCompareSearchQuery(
  query: string,
  options: CompareSearchOptions = {}
): CompiledSearchQuery {
  const trimmed = String(query || '').trim();
  if (!trimmed) {
    return { ok: true, regex: null, rawQuery: '' };
  }
  const flags = options.caseSensitive ? 'g' : 'gi';
  const source = options.isRegex ? trimmed : escapeRegExp(trimmed);
  try {
    const regex = new RegExp(source, flags);
    return { ok: true, regex, rawQuery: trimmed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `无效检索表达式: ${msg}` };
  }
}

function buildSnippet(text: string, matchStart: number, matchLen: number, radius = 28): string {
  const lo = Math.max(0, matchStart - radius);
  const hi = Math.min(text.length, matchStart + matchLen + radius);
  const prefix = lo > 0 ? '...' : '';
  const suffix = hi < text.length ? '...' : '';
  return `${prefix}${text.slice(lo, hi).replace(/\s+/g, ' ')}${suffix}`;
}

export function searchDecodedDocument(
  paneId: string,
  doc: DecodedCompareDocument | undefined,
  matcher: RegExp,
  maxMatches = 200
): PaneSearchResult {
  if (!doc) {
    return { paneId, totalHits: 0, matches: [] };
  }

  const matches: SearchMatchItem[] = [];
  let totalHits = 0;

  if (doc.decoderKind === 'tabular' && doc.sheets && doc.sheets.length > 0) {
    for (const sheet of doc.sheets) {
      for (let r = 0; r < sheet.rows.length; r++) {
        const row = sheet.rows[r];
        for (let c = 0; c < row.length; c++) {
          const cellText = String(row[c] ?? '');
          if (!cellText) continue;
          matcher.lastIndex = 0;
          let m: RegExpExecArray | null;
          while ((m = matcher.exec(cellText)) !== null) {
            if (m[0].length === 0) {
              matcher.lastIndex += 1;
              continue;
            }
            totalHits += 1;
            if (matches.length < maxMatches) {
              matches.push({
                paneId,
                matchIndex: matches.length,
                snippet: `[${sheet.name} R${r + 1}C${c + 1}] ${buildSnippet(cellText, m.index, m[0].length)}`,
                blockIndex: r,
                sheetName: sheet.name,
                rowIndex: r,
                colIndex: c,
              });
            }
          }
        }
      }
    }
    return { paneId, totalHits, matches };
  }

  for (const block of doc.textBlocks) {
    if (!block.text) continue;
    matcher.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = matcher.exec(block.text)) !== null) {
      if (m[0].length === 0) {
        matcher.lastIndex += 1;
        continue;
      }
      totalHits += 1;
      if (matches.length < maxMatches) {
        matches.push({
          paneId,
          matchIndex: matches.length,
          snippet: buildSnippet(block.text, m.index, m[0].length),
          blockIndex: block.index,
          pageNumber: block.pageNumber,
          sheetName: block.sheetName,
          rowIndex: block.rowIndex,
        });
      }
    }
  }

  return { paneId, totalHits, matches };
}

export function searchAcrossComparePanes(
  panes: readonly ComparePaneState[],
  visibleCount: number,
  docsByPaneId: Readonly<Record<string, DecodedCompareDocument | undefined>>,
  query: string,
  options: CompareSearchOptions = {}
): { compiled: CompiledSearchQuery; results: PaneSearchResult[]; totalHits: number } {
  const compiled = compileCompareSearchQuery(query, options);
  const activePanes = panes.slice(0, Math.max(1, visibleCount));

  if (!compiled.ok || !compiled.regex) {
    return {
      compiled,
      results: activePanes.map((p) => ({ paneId: p.id, totalHits: 0, matches: [] })),
      totalHits: 0,
    };
  }

  const maxPerPane = options.maxMatchesPerPane ?? 200;
  const results = activePanes.map((pane) =>
    searchDecodedDocument(pane.id, docsByPaneId[pane.id], compiled.regex!, maxPerPane)
  );
  const totalHits = results.reduce((sum, item) => sum + item.totalHits, 0);
  return { compiled, results, totalHits };
}
