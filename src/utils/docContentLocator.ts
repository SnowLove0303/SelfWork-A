/**
 * L2 Pure Engine: locate content anchors inside a structural DocBlock[] page.
 * Supports blockId, selection/quote occurrence, heading path scope, list ordinal, table row/col/colName/cellText.
 */
import type { BlockType, DocBlock } from '../types/docs.ts';
import { blockToPlainText, findTextMatches, htmlToPlainText } from './docInlineHtmlEngine.ts';

export interface ContentLocator {
  blockId?: string;
  selectedText?: string;
  occurrence?: number;
  headingPath?: string[];
  quote?: string;
  listIndex?: number;
  tableIndex?: number;
  rowIndex?: number;
  colIndex?: number;
  colName?: string;
  cellText?: string;
  caseSensitive?: boolean;
}

export interface ContentMatch {
  blockId: string;
  blockType: BlockType;
  headingPath: string[];
  preview: string;
  range?: { start: number; end: number };
  listIndex?: number;
  tableIndex?: number;
  row?: number;
  col?: number;
}

export interface ContentLocatorPolicy {
  maxPreviewChars?: number;
}

export interface ContentLocatorResult {
  matches: ContentMatch[];
  ambiguous: boolean;
  notFound: boolean;
}

interface IndexedBlock {
  block: DocBlock;
  headingPath: string[];
  order: number;
}

function normalizeHeadingText(raw: string): string {
  const trimmed = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  const stripped = trimmed.replace(/^[\d.、)）\s]+/, '').trim();
  return stripped || trimmed;
}

function headingMatches(actual: string, wanted: string): boolean {
  if (!wanted.trim()) return true;
  const a = normalizeHeadingText(actual);
  const w = normalizeHeadingText(wanted);
  if (!a || !w) return false;
  return a === w || a.includes(w) || w.includes(a);
}

function pathMatches(blockPath: string[], wantedPath: string[] | undefined): boolean {
  if (!wantedPath || wantedPath.length === 0) return true;
  const wanted = wantedPath.map((s) => String(s).trim()).filter(Boolean);
  if (wanted.length === 0) return true;
  let cursor = 0;
  for (const segment of wanted) {
    let found = false;
    while (cursor < blockPath.length) {
      if (headingMatches(blockPath[cursor], segment)) {
        cursor += 1;
        found = true;
        break;
      }
      cursor += 1;
    }
    if (!found) return false;
  }
  return true;
}

function isHeadingType(t: BlockType): boolean {
  return t === 'h1' || t === 'h2' || t === 'h3';
}

function headingLevel(t: BlockType): number {
  return t === 'h1' ? 1 : t === 'h2' ? 2 : 3;
}

function indexBlocks(blocks: readonly DocBlock[]): IndexedBlock[] {
  const sorted = blocks
    .map((block, idx) => ({ block, idx }))
    .sort((a, b) => {
      const diff = (a.block.sortOrder ?? 0) - (b.block.sortOrder ?? 0);
      return diff !== 0 ? diff : a.idx - b.idx;
    });
  const stack: Array<{ level: number; text: string }> = [];
  const indexed: IndexedBlock[] = [];
  for (let order = 0; order < sorted.length; order += 1) {
    const block = sorted[order].block;
    if (isHeadingType(block.blockType)) {
      const level = headingLevel(block.blockType);
      while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, text: htmlToPlainText(block.content || '') });
    }
    indexed.push({
      block,
      headingPath: stack.map((s) => s.text).filter(Boolean),
      order,
    });
  }
  return indexed;
}

function makePreview(text: string, maxChars: number): string {
  const flat = (text || '').replace(/\s+/g, ' ').trim();
  if (flat.length <= maxChars) return flat;
  return `${flat.slice(0, maxChars)}…`;
}

function getTableRows(block: DocBlock): string[][] {
  const raw = block.properties?.rows;
  if (!Array.isArray(raw)) return [];
  return raw.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []
  );
}

function isTableLocator(locator: ContentLocator): boolean {
  return (
    locator.tableIndex !== undefined ||
    locator.rowIndex !== undefined ||
    locator.colIndex !== undefined ||
    Boolean(locator.colName) ||
    Boolean(locator.cellText)
  );
}

function findCellTextMatches(
  cell: string,
  needle: string,
  caseSensitive: boolean
): Array<{ start: number; end: number; snippet: string }> {
  const result = findTextMatches(cell || '', needle, { caseSensitive });
  return result.matches.map((m) => ({ start: m.start, end: m.end, snippet: m.snippet }));
}

export function findContentMatches(
  input: { blocks: readonly DocBlock[]; locator: ContentLocator; policy?: ContentLocatorPolicy }
): ContentLocatorResult {
  const { blocks, locator } = input;
  const maxPreview = Math.max(20, Math.floor(input.policy?.maxPreviewChars ?? 120));
  const caseSensitive = locator.caseSensitive === true;
  const indexed = indexBlocks(blocks || []);

  let scoped = indexed;
  if (locator.blockId) {
    scoped = scoped.filter((item) => item.block.id === locator.blockId);
    if (scoped.length === 0) return { matches: [], ambiguous: false, notFound: true };
  }
  if (locator.headingPath && locator.headingPath.length > 0) {
    scoped = scoped.filter((item) => pathMatches(item.headingPath, locator.headingPath));
    if (scoped.length === 0) return { matches: [], ambiguous: false, notFound: true };
  }

  const quote = (locator.quote ?? locator.selectedText ?? '').trim();

  // 1. Quote / selected text search across scoped text blocks
  if (quote) {
    const occurrences: ContentMatch[] = [];
    for (const item of scoped) {
      const block = item.block;
      if (block.blockType === 'table' || block.blockType === 'divider') continue;
      const isRawText = block.blockType === 'code' || block.blockType === 'math';
      if (isRawText) {
        const hay = caseSensitive ? block.content || '' : (block.content || '').toLowerCase();
        const needle = caseSensitive ? quote : quote.toLowerCase();
        let from = 0;
        while (needle && from <= hay.length - needle.length) {
          const hit = hay.indexOf(needle, from);
          if (hit < 0) break;
          occurrences.push({
            blockId: block.id,
            blockType: block.blockType,
            headingPath: item.headingPath,
            preview: makePreview(block.content.slice(Math.max(0, hit - 20), hit + quote.length + 40), maxPreview),
            range: { start: hit, end: hit + needle.length },
          });
          from = hit + Math.max(1, needle.length);
        }
      } else {
        const found = findTextMatches(block.content || '', quote, { caseSensitive });
        for (const m of found.matches) {
          occurrences.push({
            blockId: block.id,
            blockType: block.blockType,
            headingPath: item.headingPath,
            preview: makePreview(m.snippet || found.plainText, maxPreview),
            range: { start: m.start, end: m.end },
          });
        }
      }
    }
    if (occurrences.length === 0) return { matches: [], ambiguous: false, notFound: true };
    if (typeof locator.occurrence === 'number' && Number.isFinite(locator.occurrence)) {
      const wanted = Math.floor(locator.occurrence);
      const hit = wanted >= 1 ? occurrences[wanted - 1] : undefined;
      if (!hit) return { matches: [], ambiguous: false, notFound: true };
      return { matches: [hit], ambiguous: false, notFound: false };
    }
    return {
      matches: occurrences,
      ambiguous: occurrences.length > 1,
      notFound: false,
    };
  }

  // 2. List item ordinal (1-based within scoped list blocks)
  if (typeof locator.listIndex === 'number' && Number.isFinite(locator.listIndex)) {
    const listBlocks = scoped.filter(
      (item) =>
        item.block.blockType === 'bullet' ||
        item.block.blockType === 'numbered' ||
        item.block.blockType === 'todo'
    );
    const wanted = Math.floor(locator.listIndex);
    const hit = wanted >= 1 ? listBlocks[wanted - 1] : undefined;
    if (!hit) return { matches: [], ambiguous: false, notFound: true };
    return {
      matches: [
        {
          blockId: hit.block.id,
          blockType: hit.block.blockType,
          headingPath: hit.headingPath,
          preview: makePreview(blockToPlainText(hit.block), maxPreview),
          listIndex: wanted,
        },
      ],
      ambiguous: false,
      notFound: false,
    };
  }

  // 3. Table locator
  if (isTableLocator(locator)) {
    let tableItems = scoped.filter((item) => item.block.blockType === 'table');
    if (typeof locator.tableIndex === 'number' && Number.isFinite(locator.tableIndex)) {
      const ti = Math.floor(locator.tableIndex);
      const picked = ti >= 0 ? tableItems[ti] : undefined;
      tableItems = picked ? [picked] : [];
      if (tableItems.length === 0) return { matches: [], ambiguous: false, notFound: true };
    }
    const matches: ContentMatch[] = [];
    for (const item of tableItems) {
      const block = item.block;
      const rows = getTableRows(block);
      if (rows.length === 0) continue;
      const colCount = rows.reduce((m, r) => Math.max(m, r.length), 0);
      let resolvedCol: number | undefined =
        typeof locator.colIndex === 'number' && Number.isFinite(locator.colIndex)
          ? Math.floor(locator.colIndex)
          : undefined;
      if (locator.colName) {
        const headerRow = rows[0] || [];
        const wantedName = locator.colName.trim().toLowerCase();
        let exactCol = -1;
        let partialCol = -1;
        for (let c = 0; c < headerRow.length; c += 1) {
          const cellPlain = htmlToPlainText(headerRow[c]).trim().toLowerCase();
          if (cellPlain === wantedName) {
            exactCol = c;
            break;
          }
          if (partialCol < 0 && cellPlain.includes(wantedName)) {
            partialCol = c;
          }
        }
        const foundCol = exactCol >= 0 ? exactCol : partialCol;
        if (foundCol < 0) continue;
        resolvedCol = foundCol;
      }
      const rowIndex =
        typeof locator.rowIndex === 'number' && Number.isFinite(locator.rowIndex)
          ? Math.floor(locator.rowIndex)
          : undefined;
      const globalTableIdx = indexed
        .filter((it) => it.block.blockType === 'table')
        .findIndex((it) => it.block.id === block.id);

      if (locator.cellText) {
        const needle = locator.cellText.trim();
        if (!needle) continue;
        for (let r = 0; r < rows.length; r += 1) {
          if (rowIndex !== undefined && r !== rowIndex) continue;
          for (let c = 0; c < colCount; c += 1) {
            if (resolvedCol !== undefined && c !== resolvedCol) continue;
            if (resolvedCol !== undefined && resolvedCol >= colCount) continue;
            const cell = rows[r]?.[c] ?? '';
            const hits = findCellTextMatches(cell, needle, caseSensitive);
            if (hits.length === 0) continue;
            matches.push({
              blockId: block.id,
              blockType: block.blockType,
              headingPath: item.headingPath,
              preview: makePreview(
                `[${r},${c}] ${htmlToPlainText(cell)}${hits[0].snippet ? ` — ${hits[0].snippet}` : ''}`,
                maxPreview
              ),
              tableIndex: globalTableIdx >= 0 ? globalTableIdx : undefined,
              row: r,
              col: c,
              range: { start: hits[0].start, end: hits[0].end },
            });
          }
        }
        continue;
      }

      if (rowIndex !== undefined) {
        if (rowIndex < 0 || rowIndex >= rows.length) continue;
        if (resolvedCol !== undefined) {
          if (resolvedCol < 0 || resolvedCol >= colCount) continue;
          const cell = rows[rowIndex]?.[resolvedCol] ?? '';
          matches.push({
            blockId: block.id,
            blockType: block.blockType,
            headingPath: item.headingPath,
            preview: makePreview(`[${rowIndex},${resolvedCol}] ${htmlToPlainText(cell)}`, maxPreview),
            tableIndex: globalTableIdx >= 0 ? globalTableIdx : undefined,
            row: rowIndex,
            col: resolvedCol,
          });
        } else {
          for (let c = 0; c < colCount; c += 1) {
            const cell = rows[rowIndex]?.[c] ?? '';
            matches.push({
              blockId: block.id,
              blockType: block.blockType,
              headingPath: item.headingPath,
              preview: makePreview(`[${rowIndex},${c}] ${htmlToPlainText(cell)}`, maxPreview),
              tableIndex: globalTableIdx >= 0 ? globalTableIdx : undefined,
              row: rowIndex,
              col: c,
            });
          }
        }
        continue;
      }

      if (resolvedCol !== undefined) {
        if (resolvedCol < 0 || resolvedCol >= colCount) continue;
        const hasHeader = block.properties?.hasHeaderRow !== false;
        const startRow = hasHeader && rows.length > 1 ? 1 : 0;
        for (let r = startRow; r < rows.length; r += 1) {
          const cell = rows[r]?.[resolvedCol] ?? '';
          matches.push({
            blockId: block.id,
            blockType: block.blockType,
            headingPath: item.headingPath,
            preview: makePreview(`[${r},${resolvedCol}] ${htmlToPlainText(cell)}`, maxPreview),
            tableIndex: globalTableIdx >= 0 ? globalTableIdx : undefined,
            row: r,
            col: resolvedCol,
          });
        }
        continue;
      }

      // Table-level match (e.g. tableIndex only)
      matches.push({
        blockId: block.id,
        blockType: block.blockType,
        headingPath: item.headingPath,
        preview: makePreview(blockToPlainText(block), maxPreview),
        tableIndex: globalTableIdx >= 0 ? globalTableIdx : undefined,
      });
    }
    if (matches.length === 0) return { matches: [], ambiguous: false, notFound: true };
    return { matches, ambiguous: matches.length > 1, notFound: false };
  }

  // 4. Scope-only matches (headingPath / empty locator)
  const matches: ContentMatch[] = scoped.map((item) => ({
    blockId: item.block.id,
    blockType: item.block.blockType,
    headingPath: item.headingPath,
    preview: makePreview(blockToPlainText(item.block), maxPreview),
  }));
  if (matches.length === 0) return { matches: [], ambiguous: false, notFound: true };
  return { matches, ambiguous: matches.length > 1, notFound: false };
}
