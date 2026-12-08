/**
 * L2 Pure Deterministic Semantic DOM Range Engine for WYSIWYG Rich-Text Editors.
 *
 * Strictly zero `document.execCommand` style-span leaks, zero React state, zero business literals:
 * - Data-driven L1 format registry (`INLINE_FORMAT_SPEC`) maps format keys to canonical semantic tags.
 * - Handles collapsed carets (including empty editors), full-range toggle, multi-line wrapping,
 *   and exact partial sub-range boundary splitting (without stripping adjacent unselected text).
 * - Reports active format states accurately by inspecting every selected text slice.
 */

export type MemoSemanticFormat =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'code'
  | 'highlight';

export interface MemoFormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  highlight: boolean;
  link: boolean;
}

export const EMPTY_MEMO_FORMAT_STATE: MemoFormatState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  highlight: false,
  link: false,
};

interface SemanticFormatSpec {
  tag: 'strong' | 'em' | 'u' | 's' | 'code' | 'mark';
  aliases: readonly string[];
}

export const INLINE_FORMAT_SPEC: Readonly<Record<MemoSemanticFormat, SemanticFormatSpec>> = {
  bold: { tag: 'strong', aliases: ['STRONG', 'B'] },
  italic: { tag: 'em', aliases: ['EM', 'I'] },
  underline: { tag: 'u', aliases: ['U'] },
  strike: { tag: 's', aliases: ['S', 'DEL', 'STRIKE'] },
  code: { tag: 'code', aliases: ['CODE'] },
  highlight: { tag: 'mark', aliases: ['MARK'] },
};

const ALL_INLINE_FORMAT_ALIASES: readonly string[] = [
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'DEL',
  'STRIKE',
  'CODE',
  'MARK',
  'A',
];

export interface SelectedTextSlice {
  node: Text;
  start: number;
  end: number;
}

export function findInlineAncestor(
  node: Node | null,
  root: HTMLElement,
  tagNames: readonly string[]
): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as HTMLElement;
      if (tagNames.includes(el.tagName)) {
        if (!(el.tagName === 'CODE' && el.closest('pre'))) {
          return el;
        }
      }
    }
    cur = cur.parentNode;
  }
  return null;
}

function unwrapElement(el: HTMLElement): Node[] {
  const parent = el.parentNode;
  if (!parent) return [];
  const moved: Node[] = [];
  while (el.firstChild) {
    const child = el.firstChild;
    parent.insertBefore(child, el);
    moved.push(child);
  }
  parent.removeChild(el);
  return moved;
}

/**
 * Collects exact non-empty text slices covered by `range` inside editable areas of `root`.
 * Filters out zero-length boundary intersections, code blocks (`<pre>`), and non-editable chrome.
 */
export function collectSelectedTextSlices(root: HTMLElement, range: Range): SelectedTextSlice[] {
  const slices: SelectedTextSlice[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let cur: Node | null;

  while ((cur = walker.nextNode()) !== null) {
    const textNode = cur as Text;
    const len = textNode.nodeValue?.length ?? 0;
    if (len === 0) continue;
    const parentEl = textNode.parentElement;
    if (!parentEl) continue;
    if (parentEl.closest('[contenteditable="false"]') || parentEl.closest('pre')) continue;

    let intersects = false;
    try {
      intersects = range.intersectsNode(textNode);
    } catch {
      intersects = false;
    }
    if (!intersects) continue;

    let start = 0;
    let end = len;
    if (textNode === range.startContainer) {
      start = range.startOffset;
    } else if (range.startContainer.nodeType === Node.ELEMENT_NODE) {
      const nodeRange = document.createRange();
      nodeRange.selectNode(textNode);
      if (range.compareBoundaryPoints(Range.START_TO_END, nodeRange) <= 0) {
        continue;
      }
    }

    if (textNode === range.endContainer) {
      end = range.endOffset;
    } else if (range.endContainer.nodeType === Node.ELEMENT_NODE) {
      const nodeRange = document.createRange();
      nodeRange.selectNode(textNode);
      if (range.compareBoundaryPoints(Range.END_TO_START, nodeRange) >= 0) {
        continue;
      }
    }

    if (end <= start) continue;
    const selectedText = textNode.nodeValue!.slice(start, end);
    if (selectedText.replace(/\u200B/g, '').length === 0) continue;

    slices.push({ node: textNode, start, end });
  }

  return slices;
}

function isolateTextSlice(slice: SelectedTextSlice): Text {
  let target = slice.node;
  const fullLen = target.nodeValue?.length ?? 0;
  if (slice.end < fullLen) {
    target.splitText(slice.end);
  }
  if (slice.start > 0) {
    target = target.splitText(slice.start);
  }
  return target;
}

/**
 * Splits ancestor inline elements around `textNode` up through `targetTag`, then unwraps ONLY
 * `targetTag` around `textNode` — leaving sibling unselected text formatting 100% intact.
 */
function unwrapMatchingAncestorsFromTextNode(
  textNode: Text,
  root: HTMLElement,
  aliases: readonly string[]
): void {
  let targetTag = findInlineAncestor(textNode, root, aliases);
  while (targetTag) {
    let cur: Node = textNode;
    while (cur && cur !== targetTag) {
      const parent = cur.parentNode as HTMLElement | null;
      if (!parent || parent === root) break;

      if (cur.previousSibling) {
        const leftClone = parent.cloneNode(false) as HTMLElement;
        while (parent.firstChild && parent.firstChild !== cur) {
          leftClone.appendChild(parent.firstChild);
        }
        parent.parentNode?.insertBefore(leftClone, parent);
      }

      if (cur.nextSibling) {
        const rightClone = parent.cloneNode(false) as HTMLElement;
        while (cur.nextSibling) {
          rightClone.appendChild(cur.nextSibling);
        }
        parent.parentNode?.insertBefore(rightClone, parent.nextSibling);
      }

      cur = parent;
    }

    if (root.contains(targetTag)) {
      unwrapElement(targetTag);
    }
    targetTag = findInlineAncestor(textNode, root, aliases);
  }
}

function buildRangeFromTextNodes(nodes: Text[]): Range | null {
  if (nodes.length === 0) return null;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const next = document.createRange();
  next.setStart(first, 0);
  next.setEnd(last, last.nodeValue?.length ?? 0);
  return next;
}

/**
 * Queries active inline format flags across the current selection or collapsed caret.
 * For non-collapsed selections, a format is active iff every selected text slice carries it.
 */
export function queryActiveFormatsInRange(root: HTMLElement): MemoFormatState {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !root.contains(sel.anchorNode)) {
    return EMPTY_MEMO_FORMAT_STATE;
  }

  const range = sel.getRangeAt(0);
  if (range.collapsed) {
    const node = range.startContainer;
    return {
      bold: Boolean(findInlineAncestor(node, root, INLINE_FORMAT_SPEC.bold.aliases)),
      italic: Boolean(findInlineAncestor(node, root, INLINE_FORMAT_SPEC.italic.aliases)),
      underline: Boolean(findInlineAncestor(node, root, INLINE_FORMAT_SPEC.underline.aliases)),
      strike: Boolean(findInlineAncestor(node, root, INLINE_FORMAT_SPEC.strike.aliases)),
      code: Boolean(findInlineAncestor(node, root, INLINE_FORMAT_SPEC.code.aliases)),
      highlight: Boolean(findInlineAncestor(node, root, INLINE_FORMAT_SPEC.highlight.aliases)),
      link: Boolean(findInlineAncestor(node, root, ['A'])),
    };
  }

  const slices = collectSelectedTextSlices(root, range);
  if (slices.length === 0) {
    return EMPTY_MEMO_FORMAT_STATE;
  }

  const allHave = (aliases: readonly string[]): boolean =>
    slices.every((slice) => Boolean(findInlineAncestor(slice.node, root, aliases)));

  return {
    bold: allHave(INLINE_FORMAT_SPEC.bold.aliases),
    italic: allHave(INLINE_FORMAT_SPEC.italic.aliases),
    underline: allHave(INLINE_FORMAT_SPEC.underline.aliases),
    strike: allHave(INLINE_FORMAT_SPEC.strike.aliases),
    code: allHave(INLINE_FORMAT_SPEC.code.aliases),
    highlight: allHave(INLINE_FORMAT_SPEC.highlight.aliases),
    link: allHave(['A']),
  };
}

/**
 * Deterministically toggles a semantic inline format (`bold`, `italic`, `underline`, `strike`,
 * `code`, `highlight`) on either a collapsed caret or a single/multi-line range.
 */
export function toggleSemanticInlineFormat(
  root: HTMLElement,
  range: Range,
  format: MemoSemanticFormat
): Range | null {
  const spec = INLINE_FORMAT_SPEC[format];

  // 1. Collapsed caret: toggle live semantic typing carrier into or out of tag
  if (range.collapsed) {
    const existing = findInlineAncestor(range.startContainer, root, spec.aliases);
    if (existing) {
      const onlyPlaceholder = (existing.textContent || '').replace(/\u200B/g, '').length === 0;
      if (onlyPlaceholder) {
        const parent = existing.parentNode;
        const spacer = document.createTextNode('\u200B');
        if (parent) {
          parent.insertBefore(spacer, existing);
          parent.removeChild(existing);
          const next = document.createRange();
          next.setStart(spacer, 1);
          next.collapse(true);
          return next;
        }
        return null;
      }

      // Split if caret is inside the middle of an existing formatted node; otherwise step out after it
      const afterRange = document.createRange();
      afterRange.setStart(range.startContainer, range.startOffset);
      afterRange.setEnd(existing, existing.childNodes.length);
      const trailingText = afterRange.toString().replace(/\u200B/g, '');
      const spacer = document.createTextNode('\u200B');

      if (trailingText.length > 0) {
        const tailFrag = afterRange.extractContents();
        const rightClone = existing.cloneNode(false) as HTMLElement;
        rightClone.appendChild(tailFrag);
        existing.parentNode?.insertBefore(rightClone, existing.nextSibling);
        existing.parentNode?.insertBefore(spacer, rightClone);
      } else {
        existing.parentNode?.insertBefore(spacer, existing.nextSibling);
      }

      const next = document.createRange();
      next.setStart(spacer, 1);
      next.collapse(true);
      return next;
    }

    const wrapper = document.createElement(spec.tag);
    const zwsp = document.createTextNode('\u200B');
    wrapper.appendChild(zwsp);
    range.insertNode(wrapper);
    const next = document.createRange();
    next.setStart(zwsp, 1);
    next.collapse(true);
    return next;
  }

  // 2. Non-collapsed range: collect exact text slices first
  const slices = collectSelectedTextSlices(root, range);
  if (slices.length === 0) return null;

  const allAlreadyFormatted = slices.every((slice) =>
    Boolean(findInlineAncestor(slice.node, root, spec.aliases))
  );

  // Isolate every text slice before mutating ancestor wrappers so partial bounds split accurately
  const isolatedNodes = slices.map((slice) => isolateTextSlice(slice));

  if (allAlreadyFormatted) {
    for (const tn of isolatedNodes) {
      unwrapMatchingAncestorsFromTextNode(tn, root, spec.aliases);
    }
    return buildRangeFromTextNodes(isolatedNodes);
  }

  for (const tn of isolatedNodes) {
    if (findInlineAncestor(tn, root, spec.aliases)) continue;
    const wrapper = document.createElement(spec.tag);
    tn.parentNode?.insertBefore(wrapper, tn);
    wrapper.appendChild(tn);
  }

  return buildRangeFromTextNodes(isolatedNodes);
}

/**
 * Clears all inline formatting (`strong/b/em/i/u/s/del/strike/code/mark/a`) strictly within
 * the selected range, preserving surrounding unselected text formatting intact.
 */
export function clearAllInlineFormattingInRange(root: HTMLElement, range: Range): Range | null {
  if (range.collapsed) {
    const existing = findInlineAncestor(range.startContainer, root, ALL_INLINE_FORMAT_ALIASES);
    if (!existing) return range;
    let outermost: HTMLElement = existing;
    let upper = findInlineAncestor(outermost.parentNode, root, ALL_INLINE_FORMAT_ALIASES);
    while (upper) {
      outermost = upper;
      upper = findInlineAncestor(outermost.parentNode, root, ALL_INLINE_FORMAT_ALIASES);
    }
    const spacer = document.createTextNode('\u200B');
    outermost.parentNode?.insertBefore(spacer, outermost.nextSibling);
    const next = document.createRange();
    next.setStart(spacer, 1);
    next.collapse(true);
    return next;
  }

  const slices = collectSelectedTextSlices(root, range);
  if (slices.length === 0) return null;

  const isolatedNodes = slices.map((slice) => isolateTextSlice(slice));
  for (const tn of isolatedNodes) {
    unwrapMatchingAncestorsFromTextNode(tn, root, ALL_INLINE_FORMAT_ALIASES);
  }
  return buildRangeFromTextNodes(isolatedNodes);
}

/**
 * Wraps the selected range (or updates an existing anchor / inserts at collapsed caret) with a
 * strictly validated external `<a>` element.
 */
export function applyLinkToSelectionRange(
  root: HTMLElement,
  range: Range,
  safeUrl: string
): Range | null {
  if (range.collapsed) {
    const a = document.createElement('a');
    a.href = safeUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = safeUrl;
    range.insertNode(a);
    const next = document.createRange();
    next.setStartAfter(a);
    next.collapse(true);
    return next;
  }

  const slices = collectSelectedTextSlices(root, range);
  if (slices.length === 0) return null;

  const isolatedNodes = slices.map((slice) => isolateTextSlice(slice));
  let lastAnchor: HTMLAnchorElement | null = null;

  for (const tn of isolatedNodes) {
    const existingLink = findInlineAncestor(tn, root, ['A']) as HTMLAnchorElement | null;
    if (existingLink) {
      existingLink.href = safeUrl;
      existingLink.target = '_blank';
      existingLink.rel = 'noopener noreferrer';
      lastAnchor = existingLink;
      continue;
    }

    const a = document.createElement('a');
    a.href = safeUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    tn.parentNode?.insertBefore(a, tn);
    a.appendChild(tn);
    lastAnchor = a;
  }

  if (!lastAnchor) return null;
  const next = document.createRange();
  next.setStartAfter(lastAnchor);
  next.collapse(true);
  return next;
}
