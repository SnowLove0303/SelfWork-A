/**
 * L2 Pure Engine: Continuous ordered-list numbering across interleaved nested sub-blocks.
 * All continuation and reset block-type sets are injected via L1 policy.
 */
import type { DocOrderedListPolicy } from '../components/docs/editor/docEditorPolicies.ts';

export interface NumberedBlockLike {
  readonly id: string;
  readonly blockType: string;
  readonly properties?: Record<string, unknown>;
}

function readPositiveInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const floored = Math.floor(value);
  return floored >= 1 ? floored : null;
}

function readIndent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

/**
 * Computes 1-based sequence numbers for every `numbered` block in `blocks`.
 * - Maintains an active sequence across `policy.continuableBlockTypes` (nested bullets/todos or indented sub-blocks).
 * - Resets on `policy.resetBlockTypes` (headings/dividers/tables).
 * - When an unindented non-list block (`p`/`code`/`quote`, indent === 0) separates two ordered lists and the
 *   following ordered item explicitly begins at `listNumber === 1`, restarts the sequence at `1` instead of merging.
 */
export function computeOrderedListNumbers(
  blocks: readonly NumberedBlockLike[] | null | undefined,
  policy: DocOrderedListPolicy
): Map<string, number> {
  const result = new Map<string, number>();
  if (!Array.isArray(blocks) || blocks.length === 0) return result;

  const continuableSet = new Set(policy.continuableBlockTypes);
  const resetSet = new Set(policy.resetBlockTypes);
  let activeCounter = 0;
  let sawTopLevelNonList = false;

  for (const block of blocks) {
    if (!block || typeof block.id !== 'string') continue;

    if (block.blockType === 'numbered') {
      const explicitStart = readPositiveInt(block.properties?.listStart);
      const importedNum = readPositiveInt(block.properties?.listNumber);
      if (explicitStart !== null) {
        activeCounter = explicitStart;
      } else if (activeCounter === 0) {
        activeCounter = importedNum ?? 1;
      } else if (sawTopLevelNonList && importedNum === 1) {
        activeCounter = 1;
      } else {
        activeCounter += 1;
      }
      sawTopLevelNonList = false;
      result.set(block.id, activeCounter);
      continue;
    }

    if (resetSet.has(block.blockType)) {
      activeCounter = 0;
      sawTopLevelNonList = false;
      continue;
    }

    if (continuableSet.has(block.blockType)) {
      if (
        block.blockType !== 'bullet' &&
        block.blockType !== 'todo' &&
        readIndent(block.properties?.indent) === 0
      ) {
        sawTopLevelNonList = true;
      }
      continue;
    }

    activeCounter = 0;
    sawTopLevelNonList = false;
  }

  return result;
}
