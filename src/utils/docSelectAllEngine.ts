/**
 * L2 Pure Engine: Scoped Ctrl+A select-all decision state machine and multi-block clipboard serializer.
 * Zero DOM/browser globals; all scoping and ignored tag rules are injected via L1 policy.
 */
import type { DocBlock } from '../types/docs.ts';
import type { DocSelectAllPolicy } from '../components/docs/editor/docEditorPolicies.ts';
import { htmlToPlainText } from './docInlineHtmlEngine.ts';

export interface SelectAllContext {
  readonly targetTag?: string | null;
  readonly insideEditor: boolean;
  readonly scopeNodeType?: string | null;
  readonly isScopeFullySelected?: boolean;
  readonly isDocumentFullySelected?: boolean;
}

export type SelectAllDecision = 'ignore' | 'select_scope' | 'select_document';

export function isIgnoredSelectAllTarget(
  targetTag: string | null | undefined,
  policy: DocSelectAllPolicy
): boolean {
  const normalizedTag = (targetTag || '').trim().toUpperCase();
  if (!normalizedTag) return false;
  for (const ignored of policy.ignoredTags) {
    if (ignored.toUpperCase() === normalizedTag) {
      return true;
    }
  }
  return false;
}

export function decideSelectAllAction(
  ctx: SelectAllContext,
  policy: DocSelectAllPolicy
): SelectAllDecision {
  if (!ctx.insideEditor) return 'ignore';
  if (isIgnoredSelectAllTarget(ctx.targetTag, policy)) return 'ignore';

  const scope = (ctx.scopeNodeType || '').trim();
  if (scope && policy.scopedNodeTypes.includes(scope) && ctx.isScopeFullySelected !== true) {
    return 'select_scope';
  }

  return 'select_document';
}

export function serializeBlocksForClipboard(
  blocks: readonly DocBlock[],
  orderedNumbers?: ReadonlyMap<string, number>
): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';
  const lines: string[] = [];

  for (const block of blocks) {
    if (!block) continue;
    const plain = htmlToPlainText(block.content || '').trim();
    switch (block.blockType) {
      case 'h1':
        lines.push(`# ${plain}`);
        break;
      case 'h2':
        lines.push(`## ${plain}`);
        break;
      case 'h3':
        lines.push(`### ${plain}`);
        break;
      case 'bullet':
        lines.push(`- ${plain}`);
        break;
      case 'numbered': {
        const seq = orderedNumbers?.get(block.id) ?? 1;
        lines.push(`${seq}. ${plain}`);
        break;
      }
      case 'todo': {
        const mark = block.properties?.checked === true ? 'x' : ' ';
        lines.push(`- [${mark}] ${plain}`);
        break;
      }
      case 'quote':
        lines.push(`> ${plain}`);
        break;
      case 'callout': {
        const icon = typeof block.properties?.icon === 'string' && block.properties.icon ? block.properties.icon : '';
        lines.push(icon ? `> ${icon} ${plain}` : `> ${plain}`);
        break;
      }
      case 'code': {
        const lang = typeof block.properties?.language === 'string' ? block.properties.language : '';
        const codeText =
          typeof block.properties?.code === 'string' && block.properties.code.length > 0
            ? block.properties.code
            : block.content || '';
        lines.push(`\`\`\`${lang}\n${codeText}\n\`\`\``);
        break;
      }
      case 'table': {
        const rows = Array.isArray(block.properties?.rows) ? (block.properties.rows as unknown[][]) : [];
        if (rows.length > 0) {
          rows.forEach((row, rIdx) => {
            if (!Array.isArray(row)) return;
            const cells = row.map((c) => htmlToPlainText(String(c ?? '')).replace(/\|/g, '\\|').trim());
            lines.push(`| ${cells.join(' | ')} |`);
            if (rIdx === 0) {
              lines.push(`| ${cells.map(() => '---').join(' | ')} |`);
            }
          });
        }
        break;
      }
      case 'math': {
        const latex =
          typeof block.properties?.latex === 'string' && block.properties.latex.trim()
            ? block.properties.latex.trim()
            : block.content || '';
        lines.push(`$$\n${latex}\n$$`);
        break;
      }
      case 'divider':
        lines.push('---');
        break;
      case 'image': {
        const alt = typeof block.properties?.caption === 'string' ? block.properties.caption : '';
        const src = typeof block.properties?.src === 'string' ? block.properties.src : '';
        if (src) lines.push(`![${alt}](${src})`);
        break;
      }
      default:
        lines.push(plain);
        break;
    }
  }

  return lines.join('\n');
}
