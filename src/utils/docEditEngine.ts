/**
 * L2 Pure Engine: atomic block edit operations with scope validation, risk, diff and signature.
 * Pure: deep-clones input, injects clock/idFactory, zero IO/DB/UI prose literals.
 */
import type { BlockType, DocBlock } from '../types/docs.ts';
import type { DocsAiDiffEntry, DocsAiRisk, DocsAiSideEffects } from '../types/docsAi.ts';
import {
  applyInlineFormat,
  buildPageLinkHtml,
  htmlToPlainText,
  insertTextAt,
  plainTextToHtml,
  replaceTextLiteral,
  type InlineFormatStyle,
} from './docInlineHtmlEngine.ts';
import { normalizeTableRows, parseMarkdownToDocBlocks } from './docMarkdownBlockEngine.ts';

export interface DocEditContext {
  pageId: string;
  now: number;
  idFactory: () => string;
  maxBlocks?: number;
}

export interface DocEditOk {
  ok: true;
  nextBlocks: DocBlock[];
  summary: string;
  operationsSummary: string[];
  risk: DocsAiRisk;
  diff: DocsAiDiffEntry[];
  sideEffects?: DocsAiSideEffects;
}

export interface DocEditFailure {
  ok: false;
  code: string;
  message: string;
  blockId?: string;
  opIndex?: number;
}

export type DocEditResult = DocEditOk | DocEditFailure;

export const DOC_EDIT_BLOCK_TYPES: readonly BlockType[] = [
  'p',
  'h1',
  'h2',
  'h3',
  'todo',
  'bullet',
  'numbered',
  'callout',
  'quote',
  'code',
  'divider',
  'table',
  'toggle',
  'image',
  'mindmap',
  'math',
  'columns',
  'toc',
  'media',
  'synced',
];

const BLOCK_TYPE_SET = new Set<string>(DOC_EDIT_BLOCK_TYPES);
const TEXT_HTML_TYPES = new Set<string>([
  'p',
  'h1',
  'h2',
  'h3',
  'bullet',
  'numbered',
  'todo',
  'callout',
  'quote',
  'toggle',
]);

interface RawBlockInput {
  blockType?: string;
  content?: string;
  properties?: Record<string, unknown>;
  format?: DocBlock['format'];
}

function fail(code: string, detail?: string, extra?: Partial<DocEditFailure>): DocEditFailure {
  return { ok: false, code, message: detail ? `${code}:${detail}` : code, ...extra };
}

export function computeBlocksSignature(blocks: readonly DocBlock[]): string {
  const canonical = blocks.map((b) => {
    const props = b.properties
      ? Object.keys(b.properties)
          .sort()
          .map((k) => [k, b.properties?.[k]])
      : [];
    return {
      id: b.id,
      pageId: b.pageId,
      blockType: b.blockType,
      content: b.content ?? '',
      properties: props,
      format: b.format ?? null,
      sortOrder: b.sortOrder ?? 0,
    };
  });
  const text = JSON.stringify(canonical);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${blocks.length.toString(16)}-${hash.toString(16).padStart(8, '0')}`;
}

function previewBlock(block: DocBlock, maxChars = 120): string {
  let text: string;
  if (block.blockType === 'table') {
    const rows = Array.isArray(block.properties?.rows) ? (block.properties?.rows as unknown[]) : [];
    const firstRow = Array.isArray(rows[0]) ? (rows[0] as unknown[]).join(' | ') : '';
    text = `table ${rows.length}x${Array.isArray(rows[0]) ? (rows[0] as unknown[]).length : 0} ${firstRow}`;
  } else if (block.blockType === 'divider') {
    text = '───';
  } else if (block.blockType === 'code' || block.blockType === 'math') {
    text = block.content || '';
  } else {
    text = htmlToPlainText(block.content || '');
  }
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > maxChars ? `${flat.slice(0, maxChars)}…` : flat;
}

export function diffBlockSnapshots(
  before: readonly DocBlock[],
  after: readonly DocBlock[]
): DocsAiDiffEntry[] {
  const beforeMap = new Map(before.map((b, idx) => [b.id, { block: b, idx }]));
  const afterMap = new Map(after.map((b, idx) => [b.id, { block: b, idx }]));
  const entries: DocsAiDiffEntry[] = [];

  for (const [id, a] of afterMap) {
    const b = beforeMap.get(id);
    if (!b) {
      entries.push({
        kind: 'added',
        blockId: id,
        blockType: a.block.blockType,
        before: '',
        after: previewBlock(a.block),
      });
      continue;
    }
    const beforePreview = previewBlock(b.block);
    const afterPreview = previewBlock(a.block);
    const propsBefore = JSON.stringify(b.block.properties ?? {});
    const propsAfter = JSON.stringify(a.block.properties ?? {});
    const formatBefore = JSON.stringify(b.block.format ?? {});
    const formatAfter = JSON.stringify(a.block.format ?? {});
    const contentChanged =
      b.block.blockType !== a.block.blockType ||
      beforePreview !== afterPreview ||
      b.block.content !== a.block.content ||
      propsBefore !== propsAfter ||
      formatBefore !== formatAfter;
    if (contentChanged) {
      entries.push({
        kind: 'changed',
        blockId: id,
        blockType: a.block.blockType,
        before: beforePreview,
        after: afterPreview,
      });
    } else if (b.idx !== a.idx) {
      entries.push({
        kind: 'changed',
        blockId: id,
        blockType: a.block.blockType,
        before: `#${b.idx + 1} ${beforePreview}`,
        after: `#${a.idx + 1} ${afterPreview}`,
      });
    }
  }
  for (const [id, b] of beforeMap) {
    if (!afterMap.has(id)) {
      entries.push({
        kind: 'removed',
        blockId: id,
        blockType: b.block.blockType,
        before: previewBlock(b.block),
        after: '',
      });
    }
  }
  return entries;
}

export function shouldAutoApplyProposal(
  risk: DocsAiRisk,
  config: { autoApplyLowRisk?: boolean }
): boolean {
  return risk === 'low' && config.autoApplyLowRisk === true;
}

function maxRisk(a: DocsAiRisk, b: DocsAiRisk): DocsAiRisk {
  const rank: Record<DocsAiRisk, number> = { low: 1, medium: 2, high: 3 };
  return rank[b] > rank[a] ? b : a;
}

function cloneBlocks(blocks: readonly DocBlock[]): DocBlock[] {
  return (blocks || []).map((b) => JSON.parse(JSON.stringify(b)) as DocBlock);
}

function isEmptyPlaceholderBlock(block: DocBlock): boolean {
  if (htmlToPlainText(block.content || '').trim() !== '') return false;
  const props = block.properties;
  if (!props || typeof props !== 'object') return true;
  if (Array.isArray(props.rows) && props.rows.length > 0) return false;
  if (typeof props.url === 'string' && props.url.trim() !== '') return false;
  if (typeof props.latex === 'string' && props.latex.trim() !== '') return false;
  if (typeof props.syncId === 'string' && props.syncId.trim() !== '') return false;
  if (Array.isArray(props.columns) && props.columns.length > 0) return false;
  if (props.root && typeof props.root === 'object') return false;
  return true;
}

function normalizeRawBlock(
  raw: RawBlockInput,
  ctx: DocEditContext
): DocBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const type = String(raw.blockType || '');
  if (!BLOCK_TYPE_SET.has(type)) return null;
  const blockType = type as BlockType;
  const content = typeof raw.content === 'string' ? raw.content : '';
  const properties: Record<string, unknown> = raw.properties ? { ...raw.properties } : {};
  if (blockType === 'table') {
    properties.rows = normalizeTableRows(properties.rows);
    if (typeof properties.hasHeaderRow !== 'boolean') properties.hasHeaderRow = true;
  } else if (blockType === 'todo') {
    properties.checked = properties.checked === true;
  } else if (blockType === 'code') {
    properties.language = typeof properties.language === 'string' && properties.language ? properties.language : 'plaintext';
  } else if (blockType === 'math') {
    if (typeof properties.latex !== 'string') properties.latex = content;
  }
  return {
    id: ctx.idFactory(),
    pageId: ctx.pageId,
    blockType,
    content,
    properties,
    ...(raw.format ? { format: JSON.parse(JSON.stringify(raw.format)) } : {}),
    sortOrder: 0,
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
}

export function applyDocEditOperations(
  beforeBlocks: readonly DocBlock[],
  operations: readonly unknown[],
  ctx: DocEditContext
): DocEditResult {
  if (!Array.isArray(operations) || operations.length === 0) {
    return fail('OPERATION_INVALID', 'empty_operations');
  }
  const before = cloneBlocks(beforeBlocks || []);
  const work: DocBlock[] = cloneBlocks(before);
  const operationsSummary: string[] = [];
  const comments: Array<{ blockId?: string; quote: string; content: string }> = [];
  let risk: DocsAiRisk = 'low';
  let sideEffectOnly = true;
  const touchedIds = new Set<string>();

  const findBlock = (
    blockId: unknown,
    opIndex: number
  ): { index: number; block: DocBlock } | DocEditFailure => {
    if (typeof blockId !== 'string' || !blockId) {
      return fail('OPERATION_INVALID', 'blockId_required', { opIndex });
    }
    const index = work.findIndex((b) => b.id === blockId);
    if (index < 0) return fail('BLOCK_NOT_FOUND', blockId, { opIndex, blockId });
    if (work[index].pageId !== ctx.pageId) {
      return fail('BLOCK_NOT_IN_PAGE', blockId, { opIndex, blockId });
    }
    return { index, block: work[index] };
  };

  const markTouched = (block: DocBlock): void => {
    block.updatedAt = ctx.now;
    touchedIds.add(block.id);
    sideEffectOnly = false;
  };

  for (let opIndex = 0; opIndex < operations.length; opIndex += 1) {
    const rawOp = operations[opIndex] as Record<string, unknown> | null;
    if (!rawOp || typeof rawOp !== 'object' || typeof rawOp.op !== 'string') {
      return fail('OPERATION_INVALID', 'op_required', { opIndex });
    }
    const op = rawOp.op;
    switch (op) {
      case 'replace_text': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { index: number; block: DocBlock };
        if (!TEXT_HTML_TYPES.has(block.blockType)) {
          return fail('OPERATION_INVALID', `replace_text_not_supported_on_${block.blockType}`, { opIndex, blockId: block.id });
        }
        const search = typeof rawOp.search === 'string' ? rawOp.search : '';
        const replacement = typeof rawOp.replacement === 'string' ? rawOp.replacement : '';
        if (!search) return fail('OPERATION_INVALID', 'search_required', { opIndex, blockId: block.id });
        const res = replaceTextLiteral(block.content || '', search, replacement, {
          occurrence: typeof rawOp.occurrence === 'number' ? rawOp.occurrence : undefined,
          all: rawOp.all === true,
        });
        if (!res.ok) return fail(res.code, block.id, { opIndex, blockId: block.id });
        block.content = res.html;
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`replace_text:${block.id}:x${res.replaced}`);
        break;
      }
      case 'insert_text': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { index: number; block: DocBlock };
        if (!TEXT_HTML_TYPES.has(block.blockType) && block.blockType !== 'code' && block.blockType !== 'math') {
          return fail('OPERATION_INVALID', `insert_text_not_supported_on_${block.blockType}`, { opIndex, blockId: block.id });
        }
        const text = typeof rawOp.text === 'string' ? rawOp.text : '';
        if (!text) return fail('OPERATION_INVALID', 'text_required', { opIndex, blockId: block.id });
        const position = rawOp.position === 'start' ? 'start' : rawOp.position === 'end' ? 'end' : null;
        if (!position) return fail('OPERATION_INVALID', 'position_invalid', { opIndex, blockId: block.id });
        if (block.blockType === 'code' || block.blockType === 'math') {
          block.content = position === 'start' ? `${text}${block.content || ''}` : `${block.content || ''}${text}`;
          if (block.blockType === 'math') block.properties = { ...(block.properties || {}), latex: block.content };
        } else {
          block.content = insertTextAt(block.content || '', position, text);
        }
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`insert_text:${block.id}:${position}`);
        break;
      }
      case 'format_text': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { index: number; block: DocBlock };
        if (!TEXT_HTML_TYPES.has(block.blockType)) {
          return fail('OPERATION_INVALID', `format_text_not_supported_on_${block.blockType}`, { opIndex, blockId: block.id });
        }
        const search = typeof rawOp.search === 'string' ? rawOp.search : '';
        const style = rawOp.style as InlineFormatStyle;
        if (!search) return fail('OPERATION_INVALID', 'search_required', { opIndex, blockId: block.id });
        if (!['bold', 'italic', 'underline', 'strike', 'code', 'clear'].includes(String(style))) {
          return fail('OPERATION_INVALID', 'style_invalid', { opIndex, blockId: block.id });
        }
        const res = applyInlineFormat(block.content || '', search, style, {
          occurrence: typeof rawOp.occurrence === 'number' ? rawOp.occurrence : undefined,
          all: rawOp.all === true,
        });
        if (!res.ok) return fail(res.code, block.id, { opIndex, blockId: block.id });
        block.content = res.html;
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`format_text:${block.id}:${style}`);
        break;
      }
      case 'insert_blocks': {
        const markdown = typeof rawOp.markdown === 'string' ? rawOp.markdown : '';
        const rawBlocks = Array.isArray(rawOp.blocks) ? (rawOp.blocks as RawBlockInput[]) : [];
        let newBlocks: DocBlock[] = [];
        if (markdown.trim()) {
          newBlocks = parseMarkdownToDocBlocks(markdown, {
            pageId: ctx.pageId,
            idFactory: ctx.idFactory,
            now: ctx.now,
          });
        } else if (rawBlocks.length > 0) {
          for (const rb of rawBlocks) {
            const normalized = normalizeRawBlock(rb, ctx);
            if (!normalized) return fail('OPERATION_INVALID', 'block_invalid', { opIndex });
            newBlocks.push(normalized);
          }
        }
        if (newBlocks.length === 0) {
          return fail('OPERATION_INVALID', 'no_blocks_to_insert', { opIndex });
        }
        newBlocks = newBlocks.map((b) => ({ ...b, pageId: ctx.pageId, createdAt: ctx.now, updatedAt: ctx.now }));
        const replaceBlockId = typeof rawOp.replaceBlockId === 'string' ? rawOp.replaceBlockId : '';
        if (replaceBlockId) {
          const found = findBlock(replaceBlockId, opIndex);
          if ('code' in found) return found;
          const { index, block: replacedBlock } = found as { index: number; block: DocBlock };
          const replacedEmpty = isEmptyPlaceholderBlock(replacedBlock);
          work.splice(index, 1, ...newBlocks);
          risk = maxRisk(risk, replacedEmpty ? 'low' : 'high');
          operationsSummary.push(`insert_blocks:replace:${replaceBlockId}:+${newBlocks.length}`);
        } else if (typeof rawOp.afterBlockId === 'string' && rawOp.afterBlockId) {
          const found = findBlock(rawOp.afterBlockId, opIndex);
          if ('code' in found) return found;
          const { index } = found as { index: number; block: DocBlock };
          work.splice(index + 1, 0, ...newBlocks);
          risk = maxRisk(risk, 'low');
          operationsSummary.push(`insert_blocks:after:${rawOp.afterBlockId}:+${newBlocks.length}`);
        } else if (typeof rawOp.beforeBlockId === 'string' && rawOp.beforeBlockId) {
          const found = findBlock(rawOp.beforeBlockId, opIndex);
          if ('code' in found) return found;
          const { index } = found as { index: number; block: DocBlock };
          work.splice(index, 0, ...newBlocks);
          risk = maxRisk(risk, 'low');
          operationsSummary.push(`insert_blocks:before:${rawOp.beforeBlockId}:+${newBlocks.length}`);
        } else {
          work.push(...newBlocks);
          risk = maxRisk(risk, 'low');
          operationsSummary.push(`insert_blocks:append:+${newBlocks.length}`);
        }
        sideEffectOnly = false;
        break;
      }
      case 'delete_blocks': {
        const ids = Array.isArray(rawOp.blockIds)
          ? rawOp.blockIds.filter((v): v is string => typeof v === 'string' && Boolean(v))
          : [];
        if (ids.length === 0) return fail('OPERATION_INVALID', 'blockIds_required', { opIndex });
        const uniqueIds = Array.from(new Set(ids));
        for (const id of uniqueIds) {
          const found = findBlock(id, opIndex);
          if ('code' in found) return found;
        }
        const remaining = work.length - uniqueIds.length;
        if (remaining < 1) {
          return fail('LAST_BLOCK_PROTECTED', uniqueIds[0], { opIndex, blockId: uniqueIds[0] });
        }
        const idSet = new Set(uniqueIds);
        for (let i = work.length - 1; i >= 0; i -= 1) {
          if (idSet.has(work[i].id)) work.splice(i, 1);
        }
        sideEffectOnly = false;
        risk = maxRisk(risk, 'high');
        operationsSummary.push(`delete_blocks:${uniqueIds.length}`);
        break;
      }
      case 'move_block': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { index: number; block: DocBlock };
        const afterId = typeof rawOp.afterBlockId === 'string' ? rawOp.afterBlockId : '';
        const beforeId = typeof rawOp.beforeBlockId === 'string' ? rawOp.beforeBlockId : '';
        if (!afterId && !beforeId) return fail('OPERATION_INVALID', 'destination_required', { opIndex, blockId: block.id });
        if ((afterId && afterId === block.id) || (beforeId && beforeId === block.id)) {
          return fail('OPERATION_INVALID', 'destination_same_block', { opIndex, blockId: block.id });
        }
        const destId = afterId || beforeId;
        if (!work.some((b) => b.id === destId)) {
          return fail('BLOCK_NOT_FOUND', destId, { opIndex, blockId: destId });
        }
        const removeIdx = work.findIndex((b) => b.id === block.id);
        const moved = work[removeIdx];
        work.splice(removeIdx, 1);
        const destIdx = work.findIndex((b) => b.id === destId);
        const insertAt = afterId ? destIdx + 1 : destIdx;
        work.splice(insertAt, 0, moved);
        moved.updatedAt = ctx.now;
        touchedIds.add(moved.id);
        sideEffectOnly = false;
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`move_block:${block.id}`);
        break;
      }
      case 'change_block_type': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        const nextType = String(rawOp.blockType || '');
        if (!BLOCK_TYPE_SET.has(nextType)) {
          return fail('OPERATION_INVALID', 'blockType_invalid', { opIndex, blockId: block.id });
        }
        block.blockType = nextType as BlockType;
        const mergeProps =
          rawOp.properties && typeof rawOp.properties === 'object'
            ? (rawOp.properties as Record<string, unknown>)
            : {};
        block.properties = { ...(block.properties || {}), ...mergeProps };
        if (block.blockType === 'table') {
          block.properties.rows = normalizeTableRows(block.properties.rows);
          if (!Array.isArray(block.properties.rows) || (block.properties.rows as string[][]).length === 0) {
            block.properties.rows = [
              ['', ''],
              ['', ''],
            ];
          }
          if (typeof block.properties.hasHeaderRow !== 'boolean') block.properties.hasHeaderRow = true;
        } else if (block.blockType === 'todo') {
          block.properties.checked = block.properties.checked === true;
        } else if (block.blockType === 'code') {
          if (typeof block.properties.language !== 'string' || !block.properties.language) {
            block.properties.language = 'plaintext';
          }
        } else if (block.blockType === 'math') {
          if (typeof block.properties.latex !== 'string') block.properties.latex = block.content || '';
        } else if (block.blockType === 'divider') {
          block.content = '';
        }
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`change_block_type:${block.id}:${block.blockType}`);
        break;
      }
      case 'set_todo_checked': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        if (block.blockType !== 'todo') {
          return fail('OPERATION_INVALID', 'not_a_todo_block', { opIndex, blockId: block.id });
        }
        if (typeof rawOp.checked !== 'boolean') {
          return fail('OPERATION_INVALID', 'checked_boolean_required', { opIndex, blockId: block.id });
        }
        block.properties = { ...(block.properties || {}), checked: rawOp.checked };
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`set_todo_checked:${block.id}:${rawOp.checked}`);
        break;
      }
      case 'update_table_cells': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        if (block.blockType !== 'table') {
          return fail('OPERATION_INVALID', 'not_a_table_block', { opIndex, blockId: block.id });
        }
        const updates = Array.isArray(rawOp.updates) ? (rawOp.updates as Array<Record<string, unknown>>) : [];
        if (updates.length === 0) return fail('OPERATION_INVALID', 'updates_required', { opIndex, blockId: block.id });
        const rows = normalizeTableRows(block.properties?.rows);
        if (rows.length === 0) return fail('TABLE_BOUNDS', block.id, { opIndex, blockId: block.id });
        const colCount = rows[0].length;
        for (const upd of updates) {
          const r = typeof upd.row === 'number' ? Math.floor(upd.row) : NaN;
          const c = typeof upd.col === 'number' ? Math.floor(upd.col) : NaN;
          if (!Number.isFinite(r) || !Number.isFinite(c) || r < 0 || r >= rows.length || c < 0 || c >= colCount) {
            return fail('TABLE_BOUNDS', `${r},${c}`, { opIndex, blockId: block.id });
          }
          const value = upd.value === undefined || upd.value === null ? '' : String(upd.value);
          rows[r][c] = plainTextToHtml(value);
        }
        block.properties = { ...(block.properties || {}), rows, hasHeaderRow: block.properties?.hasHeaderRow !== false };
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`update_table_cells:${block.id}:x${updates.length}`);
        break;
      }
      case 'add_table_row': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        if (block.blockType !== 'table') {
          return fail('OPERATION_INVALID', 'not_a_table_block', { opIndex, blockId: block.id });
        }
        const rows = normalizeTableRows(block.properties?.rows);
        const colCount = rows.length > 0 ? rows[0].length : 0;
        const rawCells = Array.isArray(rawOp.cells) ? (rawOp.cells as unknown[]) : [];
        if (colCount === 0 && rawCells.length === 0) {
          return fail('TABLE_BOUNDS', block.id, { opIndex, blockId: block.id });
        }
        const width = Math.max(colCount, rawCells.length, 1);
        const cells: string[] = [];
        for (let c = 0; c < width; c += 1) {
          cells.push(c < rawCells.length ? plainTextToHtml(String(rawCells[c] ?? '')) : '');
        }
        const normalizedRows =
          rows.length > 0 ? rows.map((r) => (r.length < width ? [...r, ...new Array(width - r.length).fill('')] : r)) : [];
        let index =
          typeof rawOp.index === 'number' && Number.isFinite(rawOp.index)
            ? Math.floor(rawOp.index)
            : normalizedRows.length;
        if (index < 0) index = 0;
        if (index > normalizedRows.length) index = normalizedRows.length;
        normalizedRows.splice(index, 0, cells);
        block.properties = { ...(block.properties || {}), rows: normalizedRows, hasHeaderRow: block.properties?.hasHeaderRow !== false };
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`add_table_row:${block.id}:@${index}`);
        break;
      }
      case 'delete_table_row': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        if (block.blockType !== 'table') {
          return fail('OPERATION_INVALID', 'not_a_table_block', { opIndex, blockId: block.id });
        }
        const rows = normalizeTableRows(block.properties?.rows);
        const row = typeof rawOp.row === 'number' ? Math.floor(rawOp.row) : NaN;
        if (!Number.isFinite(row) || row < 0 || row >= rows.length) {
          return fail('TABLE_BOUNDS', String(rawOp.row), { opIndex, blockId: block.id });
        }
        if (rows.length <= 1) {
          return fail('TABLE_BOUNDS', 'last_row', { opIndex, blockId: block.id });
        }
        rows.splice(row, 1);
        block.properties = { ...(block.properties || {}), rows };
        markTouched(block);
        risk = maxRisk(risk, 'high');
        operationsSummary.push(`delete_table_row:${block.id}:${row}`);
        break;
      }
      case 'add_table_col': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        if (block.blockType !== 'table') {
          return fail('OPERATION_INVALID', 'not_a_table_block', { opIndex, blockId: block.id });
        }
        const rows = normalizeTableRows(block.properties?.rows);
        if (rows.length === 0) return fail('TABLE_BOUNDS', block.id, { opIndex, blockId: block.id });
        const colCount = rows[0].length;
        let index =
          typeof rawOp.index === 'number' && Number.isFinite(rawOp.index)
            ? Math.floor(rawOp.index)
            : colCount;
        if (index < 0) index = 0;
        if (index > colCount) index = colCount;
        const header = typeof rawOp.header === 'string' ? plainTextToHtml(rawOp.header) : '';
        const extraCells = Array.isArray(rawOp.cells) ? (rawOp.cells as unknown[]) : [];
        const hasHeader = block.properties?.hasHeaderRow !== false;
        for (let r = 0; r < rows.length; r += 1) {
          let value = '';
          if (r === 0 && hasHeader) value = header;
          else value = extraCells[r - (hasHeader ? 1 : 0)] !== undefined ? plainTextToHtml(String(extraCells[r - (hasHeader ? 1 : 0)] ?? '')) : '';
          rows[r].splice(index, 0, value);
        }
        block.properties = { ...(block.properties || {}), rows, hasHeaderRow: hasHeader };
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`add_table_col:${block.id}:@${index}`);
        break;
      }
      case 'delete_table_col': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        if (block.blockType !== 'table') {
          return fail('OPERATION_INVALID', 'not_a_table_block', { opIndex, blockId: block.id });
        }
        const rows = normalizeTableRows(block.properties?.rows);
        if (rows.length === 0) return fail('TABLE_BOUNDS', block.id, { opIndex, blockId: block.id });
        const col = typeof rawOp.col === 'number' ? Math.floor(rawOp.col) : NaN;
        const colCount = rows[0].length;
        if (!Number.isFinite(col) || col < 0 || col >= colCount) {
          return fail('TABLE_BOUNDS', String(rawOp.col), { opIndex, blockId: block.id });
        }
        if (colCount <= 1) {
          return fail('TABLE_BOUNDS', 'last_col', { opIndex, blockId: block.id });
        }
        for (const row of rows) row.splice(col, 1);
        block.properties = { ...(block.properties || {}), rows };
        markTouched(block);
        risk = maxRisk(risk, 'high');
        operationsSummary.push(`delete_table_col:${block.id}:${col}`);
        break;
      }
      case 'insert_page_link': {
        const found = findBlock(rawOp.blockId, opIndex);
        if ('code' in found) return found;
        const { block } = found as { block: DocBlock };
        if (!TEXT_HTML_TYPES.has(block.blockType)) {
          return fail('OPERATION_INVALID', 'insert_page_link_not_supported', { opIndex, blockId: block.id });
        }
        const targetPageId = typeof rawOp.targetPageId === 'string' ? rawOp.targetPageId.trim() : '';
        if (!targetPageId) return fail('OPERATION_INVALID', 'targetPageId_required', { opIndex, blockId: block.id });
        const label = typeof rawOp.label === 'string' && rawOp.label.trim() ? rawOp.label : targetPageId;
        const icon = typeof rawOp.icon === 'string' ? rawOp.icon : undefined;
        const linkHtml = buildPageLinkHtml(targetPageId, label, icon);
        const position = rawOp.position === 'start' ? 'start' : 'end';
        block.content = position === 'start' ? `${linkHtml}${block.content || ''}` : `${block.content || ''}${linkHtml}`;
        markTouched(block);
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`insert_page_link:${block.id}:${targetPageId}`);
        break;
      }
      case 'add_comment': {
        const quote = typeof rawOp.quote === 'string' ? rawOp.quote.trim() : '';
        const content = typeof rawOp.content === 'string' ? rawOp.content.trim() : '';
        if (!quote || !content) return fail('OPERATION_INVALID', 'quote_and_content_required', { opIndex });
        let blockId: string | undefined;
        if (typeof rawOp.blockId === 'string' && rawOp.blockId) {
          const found = findBlock(rawOp.blockId, opIndex);
          if ('code' in found) return found;
          blockId = rawOp.blockId;
        }
        comments.push({ blockId, quote, content });
        risk = maxRisk(risk, 'medium');
        operationsSummary.push(`add_comment:${blockId || '-'}`);
        break;
      }
      default:
        return fail('UNSUPPORTED_OP', op, { opIndex });
    }
  }

  if (work.length < 1) {
    return fail('LAST_BLOCK_PROTECTED', 'no_blocks_remaining');
  }
  if (typeof ctx.maxBlocks === 'number' && work.length > ctx.maxBlocks) {
    return fail('OPERATION_INVALID', `max_blocks_exceeded:${work.length}>${ctx.maxBlocks}`);
  }

  if (!sideEffectOnly) {
    for (let i = 0; i < work.length; i += 1) {
      work[i].sortOrder = i + 1;
    }
    for (const b of work) {
      if (touchedIds.has(b.id)) b.updatedAt = ctx.now;
    }
  }

  const diff = diffBlockSnapshots(before, work);
  const sideEffects: DocsAiSideEffects | undefined =
    comments.length > 0 ? { addComments: comments } : undefined;

  return {
    ok: true,
    nextBlocks: work,
    summary: operationsSummary.join('; '),
    operationsSummary,
    risk,
    diff,
    ...(sideEffects ? { sideEffects } : {}),
  };
}
