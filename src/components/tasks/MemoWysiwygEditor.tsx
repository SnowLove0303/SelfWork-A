import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getCaretOffset,
  restoreCaretOffset,
} from '../docs/editor/codeHighlight.ts';
import {
  isSafeHttpUrl,
  normalizeSafeLinkUrl,
} from '../../utils/memoMarkdown.ts';
import {
  memoContentToRichHtml,
  sanitizeMemoHtml,
} from '../../utils/memoRichContent.ts';
import {
  EMPTY_ACTIVE_FORMATS,
  MemoFloatingFormatToolbar,
  type MemoActiveFormats,
  type MemoWysiwygFormat,
} from './MemoFloatingFormatToolbar.tsx';

export interface MemoWysiwygEditorProps {
  memoId: string;
  content: string;
  autoFocus?: boolean;
  externalSyncNonce: number;
  pendingCaret?: { start: number; end: number } | null;
  onCommitContent: (
    nextHtml: string,
    caret: { start: number; end: number },
    options: { coalesce: boolean }
  ) => void;
  onRequestUndo: () => void;
  onRequestRedo: () => void;
}

async function openExternalHref(href: string): Promise<void> {
  if (!isSafeHttpUrl(href)) return;
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    try {
      const { open } = await import('@tauri-apps/plugin-shell');
      await open(href);
      return;
    } catch {
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
  }
  window.open(href, '_blank', 'noopener,noreferrer');
}

function findAncestorTag(
  node: Node | null,
  root: HTMLElement,
  tagNames: readonly string[]
): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as HTMLElement;
      if (tagNames.includes(el.tagName)) return el;
    }
    cur = cur.parentNode;
  }
  return null;
}

function queryActiveFormats(root: HTMLElement): MemoActiveFormats {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !root.contains(sel.anchorNode)) {
    return EMPTY_ACTIVE_FORMATS;
  }

  let bold = false;
  let italic = false;
  let underline = false;
  let strike = false;
  try {
    bold = document.queryCommandState('bold');
    italic = document.queryCommandState('italic');
    underline = document.queryCommandState('underline');
    strike = document.queryCommandState('strikeThrough');
  } catch {
    // Fallback to DOM ancestor inspection
  }

  const anchor = sel.anchorNode;
  if (!bold) bold = Boolean(findAncestorTag(anchor, root, ['STRONG', 'B']));
  if (!italic) italic = Boolean(findAncestorTag(anchor, root, ['EM', 'I']));
  if (!underline) underline = Boolean(findAncestorTag(anchor, root, ['U']));
  if (!strike) strike = Boolean(findAncestorTag(anchor, root, ['S', 'DEL', 'STRIKE']));

  const codeEl = findAncestorTag(anchor, root, ['CODE']);
  const code = Boolean(codeEl && !codeEl.closest('pre'));
  const highlight = Boolean(findAncestorTag(anchor, root, ['MARK']));
  const link = Boolean(findAncestorTag(anchor, root, ['A']));

  return { bold, italic, underline, strike, code, highlight, link };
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

function collectIntersectingTextNodes(root: HTMLElement, range: Range): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let cur: Node | null;
  while ((cur = walker.nextNode()) !== null) {
    const textNode = cur as Text;
    if (!textNode.nodeValue || textNode.nodeValue.length === 0) continue;
    const parentEl = textNode.parentElement;
    if (!parentEl) continue;
    if (parentEl.closest('[contenteditable="false"]') || parentEl.closest('pre')) continue;
    if (!range.intersectsNode(textNode)) continue;
    nodes.push(textNode);
  }
  return nodes;
}

/**
 * Wraps or unwraps a single or multi-line DOM Range with an inline semantic tag (`code` / `mark`)
 * while preserving nested formatting (`strong`, `em`, `u`, `del`) and clean selection bounds.
 */
function toggleInlineTagOnRange(
  root: HTMLElement,
  range: Range,
  tagName: 'code' | 'mark'
): Range | null {
  const upperTag = tagName.toUpperCase();

  // Collapsed caret: toggle typing mode into/out of tag
  if (range.collapsed) {
    const existing = findAncestorTag(range.startContainer, root, [upperTag]);
    if (existing && !(upperTag === 'CODE' && existing.closest('pre'))) {
      const spacer = document.createTextNode('\u200B');
      existing.parentNode?.insertBefore(spacer, existing.nextSibling);
      const next = document.createRange();
      next.setStart(spacer, 1);
      next.collapse(true);
      return next;
    }
    const el = document.createElement(tagName);
    const zwsp = document.createTextNode('\u200B');
    el.appendChild(zwsp);
    range.insertNode(el);
    const next = document.createRange();
    next.setStart(zwsp, 1);
    next.collapse(true);
    return next;
  }

  // Non-collapsed selection: if wholly inside existing tag, unwrap cleanly
  const commonTag = findAncestorTag(range.commonAncestorContainer, root, [upperTag]);
  if (commonTag && !(upperTag === 'CODE' && commonTag.closest('pre'))) {
    const moved = unwrapElement(commonTag);
    if (moved.length > 0) {
      const next = document.createRange();
      next.setStartBefore(moved[0]);
      next.setEndAfter(moved[moved.length - 1]);
      return next;
    }
    return null;
  }

  const textNodes = collectIntersectingTextNodes(root, range);
  if (textNodes.length === 0) return null;

  const allAlreadyWrapped = textNodes.every((tn) => {
    const anc = findAncestorTag(tn, root, [upperTag]);
    return Boolean(anc && !(upperTag === 'CODE' && anc.closest('pre')));
  });

  if (allAlreadyWrapped) {
    const seen = new Set<HTMLElement>();
    const allMoved: Node[] = [];
    for (const tn of textNodes) {
      const anc = findAncestorTag(tn, root, [upperTag]);
      if (anc && !seen.has(anc)) {
        seen.add(anc);
        allMoved.push(...unwrapElement(anc));
      }
    }
    if (allMoved.length > 0) {
      const next = document.createRange();
      next.setStartBefore(allMoved[0]);
      next.setEndAfter(allMoved[allMoved.length - 1]);
      return next;
    }
    return null;
  }

  // Wrap each intersecting text slice individually (100% multi-line & nested-format safe)
  const wrappedEls: HTMLElement[] = [];
  for (const tn of textNodes) {
    const already = findAncestorTag(tn, root, [upperTag]);
    if (already && !(upperTag === 'CODE' && already.closest('pre'))) continue;

    const fullLen = tn.nodeValue?.length ?? 0;
    const startOffset = tn === range.startContainer ? range.startOffset : 0;
    const endOffset = tn === range.endContainer ? range.endOffset : fullLen;
    if (endOffset <= startOffset) continue;

    let targetNode: Text = tn;
    if (endOffset < fullLen) {
      targetNode.splitText(endOffset);
    }
    if (startOffset > 0) {
      targetNode = targetNode.splitText(startOffset);
    }

    const wrapper = document.createElement(tagName);
    targetNode.parentNode?.insertBefore(wrapper, targetNode);
    wrapper.appendChild(targetNode);
    wrappedEls.push(wrapper);
  }

  if (wrappedEls.length === 0) return null;
  const next = document.createRange();
  next.setStartBefore(wrappedEls[0]);
  next.setEndAfter(wrappedEls[wrappedEls.length - 1]);
  return next;
}

function applyLinkToRange(root: HTMLElement, range: Range, safeUrl: string): Range | null {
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

  const existingLink = findAncestorTag(range.commonAncestorContainer, root, ['A']) as HTMLAnchorElement | null;
  if (existingLink) {
    existingLink.href = safeUrl;
    const next = document.createRange();
    next.setStartAfter(existingLink);
    next.collapse(true);
    return next;
  }

  const textNodes = collectIntersectingTextNodes(root, range);
  let lastAnchor: HTMLAnchorElement | null = null;

  for (const tn of textNodes) {
    const fullLen = tn.nodeValue?.length ?? 0;
    const startOffset = tn === range.startContainer ? range.startOffset : 0;
    const endOffset = tn === range.endContainer ? range.endOffset : fullLen;
    if (endOffset <= startOffset) continue;

    let targetNode: Text = tn;
    if (endOffset < fullLen) targetNode.splitText(endOffset);
    if (startOffset > 0) targetNode = targetNode.splitText(startOffset);

    const a = document.createElement('a');
    a.href = safeUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    targetNode.parentNode?.insertBefore(a, targetNode);
    a.appendChild(targetNode);
    lastAnchor = a;
  }

  if (!lastAnchor) return null;
  const next = document.createRange();
  next.setStartAfter(lastAnchor);
  next.collapse(true);
  return next;
}

function clearFormattingInRange(root: HTMLElement, range: Range): Range | null {
  // First unwrap custom/inline elements intersecting the valid range BEFORE removeFormat mutates DOM
  const inlineEls = Array.from(
    root.querySelectorAll('strong, b, em, i, u, s, del, strike, code, mark, a')
  ) as HTMLElement[];
  const intersecting = inlineEls.filter((el) => {
    if (el.tagName === 'CODE' && el.closest('pre')) return false;
    try {
      return range.intersectsNode(el);
    } catch {
      return false;
    }
  });

  // Unwrap innermost-first so nested <b><mark><strike>...</strike></mark></b> cleanly flatten
  const allMoved: Node[] = [];
  for (let i = intersecting.length - 1; i >= 0; i -= 1) {
    const el = intersecting[i];
    if (root.contains(el)) {
      allMoved.push(...unwrapElement(el));
    }
  }

  let nextRange: Range | null = null;
  if (allMoved.length > 0) {
    const liveNodes = allMoved.filter((n) => root.contains(n));
    if (liveNodes.length > 0) {
      const sel = window.getSelection();
      nextRange = document.createRange();
      nextRange.setStartBefore(liveNodes[0]);
      nextRange.setEndAfter(liveNodes[liveNodes.length - 1]);
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(nextRange);
      }
    }
  }

  try {
    document.execCommand('removeFormat', false);
  } catch {
    // ignore
  }

  // Final sweep using live selection in case removeFormat left any custom tag behind
  const liveSel = window.getSelection();
  if (liveSel && liveSel.rangeCount > 0) {
    const liveRange = liveSel.getRangeAt(0);
    const remaining = Array.from(root.querySelectorAll('mark, code, a')) as HTMLElement[];
    for (const el of remaining) {
      if (el.tagName === 'CODE' && el.closest('pre')) continue;
      try {
        if (root.contains(el) && liveRange.intersectsNode(el)) {
          unwrapElement(el);
        }
      } catch {
        // ignore
      }
    }
    return liveSel.rangeCount > 0 ? liveSel.getRangeAt(0) : nextRange;
  }

  return nextRange;
}

function createCheckboxRowElement(checked: boolean): HTMLDivElement {
  const row = document.createElement('div');
  row.setAttribute('data-memo-todo', checked ? 'true' : 'false');
  return row;
}

function getDirectBlockChild(node: Node | null, root: HTMLElement): HTMLElement | null {
  if (!node || node === root) return null;
  let cur: Node | null = node;
  while (cur && cur.parentNode !== root) {
    cur = cur.parentNode;
  }
  return cur && cur.nodeType === Node.ELEMENT_NODE ? (cur as HTMLElement) : null;
}

function normalizeEditorHtmlForStorage(root: HTMLElement): string {
  const hasBlockContent = Boolean(
    root.querySelector('[data-memo-todo], [data-memo-code-block], hr, ul, ol, blockquote, h1, h2, h3')
  );
  const rawText = (root.textContent || '').replace(/\u200B/g, '').trim();
  if (!hasBlockContent && !rawText) {
    if (root.innerHTML !== '') {
      root.innerHTML = '';
    }
    return '';
  }
  return sanitizeMemoHtml(root.innerHTML);
}

export const MemoWysiwygEditor: React.FC<MemoWysiwygEditorProps> = ({
  memoId,
  content,
  autoFocus = false,
  externalSyncNonce,
  pendingCaret,
  onCommitContent,
  onRequestUndo,
  onRequestRedo,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEmittedHtmlRef = useRef<string | null>(null);
  const hasInitializedRef = useRef(false);
  const lastSyncedNonceRef = useRef(externalSyncNonce);
  const isComposingRef = useRef(false);
  const isProgrammaticEditRef = useRef(false);

  const [toolbarState, setToolbarState] = useState<{
    top: number;
    left: number;
    openLink?: boolean;
  } | null>(null);
  const [activeFormats, setActiveFormats] = useState<MemoActiveFormats>(EMPTY_ACTIVE_FORMATS);

  // Sync incoming content into DOM ONLY on initial mount, explicit external sync (Undo / Redo / Checklist toggle),
  // or unfocused external hydration — never overwrite DOM while the user is actively typing.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const isInitialMount = !hasInitializedRef.current;
    const isExplicitExternalSync = externalSyncNonce !== lastSyncedNonceRef.current;
    const isFocused = document.activeElement === el || el.contains(document.activeElement);

    if (!isInitialMount && !isExplicitExternalSync && isFocused) {
      return;
    }

    const richHtml = memoContentToRichHtml(content);
    hasInitializedRef.current = true;
    lastSyncedNonceRef.current = externalSyncNonce;

    if (!isExplicitExternalSync && lastEmittedHtmlRef.current === richHtml && el.innerHTML === richHtml) {
      return;
    }

    el.innerHTML = richHtml;
    lastEmittedHtmlRef.current = richHtml;

    if (isExplicitExternalSync && pendingCaret) {
      el.focus();
      restoreCaretOffset(el, pendingCaret);
      setActiveFormats(queryActiveFormats(el));
    }
  }, [content, externalSyncNonce, pendingCaret]);

  useEffect(() => {
    if (autoFocus && editorRef.current) {
      editorRef.current.focus();
    }
  }, [autoFocus]);

  const commitNow = useCallback(
    (coalesce: boolean) => {
      const el = editorRef.current;
      if (!el) return;
      const sanitized = normalizeEditorHtmlForStorage(el);
      const caret = getCaretOffset(el);
      lastEmittedHtmlRef.current = sanitized;
      onCommitContent(sanitized, caret, { coalesce });
    },
    [onCommitContent]
  );

  const commitNowRef = useRef(commitNow);
  commitNowRef.current = commitNow;

  const syncSelectionToolbar = useCallback((openLink = false) => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      if (!openLink) setToolbarState(null);
      return;
    }

    const range = sel.getRangeAt(0);
    savedRangeRef.current = range.cloneRange();
    setActiveFormats(queryActiveFormats(el));

    if (!openLink && range.collapsed) {
      setToolbarState(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    const fallbackRect = el.getBoundingClientRect();
    const targetRect = rect.width > 0 || rect.height > 0 ? rect : fallbackRect;
    const rawTop = targetRect.top >= 54 ? targetRect.top - 44 : targetRect.bottom + 8;
    const rawLeft = targetRect.left + targetRect.width / 2 - 138;
    setToolbarState({ top: rawTop, left: rawLeft, openLink });
  }, []);

  // Keep savedRange fresh while selecting inside this editor
  useEffect(() => {
    const handleSelectionChange = () => {
      const el = editorRef.current;
      if (!el) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return;
      const range = sel.getRangeAt(0);
      savedRangeRef.current = range.cloneRange();
      setActiveFormats(queryActiveFormats(el));
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, []);

  const restoreSavedRange = (): Range | null => {
    const el = editorRef.current;
    if (!el) return null;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return null;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
      return sel.getRangeAt(0);
    }
    if (sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      return sel.getRangeAt(0);
    }
    return null;
  };

  const applyFormat = useCallback(
    (format: MemoWysiwygFormat, linkUrl?: string) => {
      const el = editorRef.current;
      if (!el) return;
      const range = restoreSavedRange();
      if (!range) return;

      const sel = window.getSelection();
      const wasCollapsed = range.collapsed;

      // Guard against synchronous DOM `input` events fired by execCommand coalescing discrete toolbar steps
      isProgrammaticEditRef.current = true;
      try {
        if (format === 'bold') {
          document.execCommand('bold', false);
        } else if (format === 'italic') {
          document.execCommand('italic', false);
        } else if (format === 'underline') {
          document.execCommand('underline', false);
        } else if (format === 'strike') {
          document.execCommand('strikeThrough', false);
        } else if (format === 'code' || format === 'highlight') {
          const nextRange = toggleInlineTagOnRange(el, range, format === 'code' ? 'code' : 'mark');
          if (nextRange && sel) {
            sel.removeAllRanges();
            sel.addRange(nextRange);
            savedRangeRef.current = nextRange.cloneRange();
          }
        } else if (format === 'link') {
          const safe = normalizeSafeLinkUrl(linkUrl || '');
          if (safe) {
            const nextRange = applyLinkToRange(el, range, safe);
            if (nextRange && sel) {
              sel.removeAllRanges();
              sel.addRange(nextRange);
              savedRangeRef.current = nextRange.cloneRange();
            }
            setToolbarState(null);
          }
        } else if (format === 'clear') {
          const nextRange = clearFormattingInRange(el, range);
          if (nextRange && sel) {
            savedRangeRef.current = nextRange.cloneRange();
          }
        }
      } finally {
        isProgrammaticEditRef.current = false;
      }

      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      }
      setActiveFormats(queryActiveFormats(el));

      // Commit discrete undo checkpoint whenever DOM content mutated (always for non-collapsed or structural edits)
      const nextSanitized = normalizeEditorHtmlForStorage(el);
      if (!wasCollapsed || nextSanitized !== lastEmittedHtmlRef.current) {
        const caret = getCaretOffset(el);
        lastEmittedHtmlRef.current = nextSanitized;
        onCommitContent(nextSanitized, caret, { coalesce: false });
      }
    },
    [onCommitContent]
  );

  // Handle instant Markdown shortcuts (Space / atomic `- [ ] `) and checklist Enter continuation
  // via native W3C `beforeinput` so `e.preventDefault()` reliably prevents native `&nbsp;` or double-Enter
  // across real typing, IME commits, and CDP key/char streams.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const tryLiveMarkdownTrigger = (incomingText: string): boolean => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
      const range = sel.getRangeAt(0);
      if (findAncestorTag(range.startContainer, el, ['PRE', 'OL', 'BLOCKQUOTE'])) {
        return false;
      }
      if (range.startContainer.parentElement?.closest('[data-memo-todo]')) {
        return false;
      }

      // Upgrade bullet `<li>` to interactive checkbox row when user types `- ` then `[ ] `
      const li = findAncestorTag(range.startContainer, el, ['LI']);
      const ul = li ? findAncestorTag(li, el, ['UL']) : null;
      if (li && ul) {
        const liPrefixRange = document.createRange();
        liPrefixRange.setStart(li, 0);
        liPrefixRange.setEnd(range.startContainer, range.startOffset);
        const liExisting = liPrefixRange.toString().replace(/\u00A0/g, ' ').replace(/\u200B/g, '');
        const liCombined = (liExisting + incomingText).slice(0, -1).trim();
        if (liCombined === '[ ]' || liCombined === '[]') {
          liPrefixRange.deleteContents();
          const row = createCheckboxRowElement(false);
          while (li.firstChild) {
            row.appendChild(li.firstChild);
          }
          while (row.firstChild) {
            if (row.firstChild.nodeType === Node.TEXT_NODE) {
              const cleaned = (row.firstChild.nodeValue || '').replace(/^[\s\u00A0\u200B]+/, '');
              if (!cleaned) {
                row.removeChild(row.firstChild);
                continue;
              }
              row.firstChild.nodeValue = cleaned;
              break;
            }
            if (row.firstChild.nodeName === 'BR') {
              row.removeChild(row.firstChild);
              continue;
            }
            break;
          }
          if (!row.firstChild) {
            row.appendChild(document.createElement('br'));
          }
          const parentOfUl = ul.parentNode;
          if (parentOfUl) {
            if (ul.children.length === 1) {
              parentOfUl.replaceChild(row, ul);
            } else {
              li.remove();
              parentOfUl.insertBefore(row, ul.nextSibling);
            }
          }
          const nextRange = document.createRange();
          nextRange.setStart(row, 0);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          commitNowRef.current(false);
          return true;
        }
        return false;
      }

      const block = getDirectBlockChild(range.startContainer, el);
      const prefixRange = document.createRange();
      if (block) {
        prefixRange.setStart(block, 0);
      } else {
        prefixRange.setStart(el, 0);
      }
      prefixRange.setEnd(range.startContainer, range.startOffset);
      const existingPrefix = prefixRange.toString().replace(/\u00A0/g, ' ').replace(/\u200B/g, '');
      const typedPrefix = (existingPrefix + incomingText).slice(0, -1);

      let replacement: HTMLElement | null = null;
      let caretTarget: HTMLElement | null = null;

      if (typedPrefix === '#' || typedPrefix === '##' || typedPrefix === '###') {
        const h = document.createElement(`h${typedPrefix.length}`);
        h.appendChild(document.createElement('br'));
        replacement = h;
        caretTarget = h;
      } else if (typedPrefix === '- [ ]' || typedPrefix === '[]') {
        const row = createCheckboxRowElement(false);
        row.appendChild(document.createElement('br'));
        replacement = row;
        caretTarget = row;
      } else if (typedPrefix === '-' || typedPrefix === '*') {
        const nextUl = document.createElement('ul');
        const nextLi = document.createElement('li');
        nextLi.appendChild(document.createElement('br'));
        nextUl.appendChild(nextLi);
        replacement = nextUl;
        caretTarget = nextLi;
      } else if (typedPrefix === '1.') {
        const ol = document.createElement('ol');
        const nextLi = document.createElement('li');
        nextLi.appendChild(document.createElement('br'));
        ol.appendChild(nextLi);
        replacement = ol;
        caretTarget = nextLi;
      } else if (typedPrefix === '>') {
        const bq = document.createElement('blockquote');
        const inner = document.createElement('div');
        inner.appendChild(document.createElement('br'));
        bq.appendChild(inner);
        replacement = bq;
        caretTarget = inner;
      }

      if (!replacement || !caretTarget) return false;

      prefixRange.deleteContents();
      if (block && block.parentNode === el) {
        while (block.firstChild) {
          if (caretTarget.lastChild?.nodeName === 'BR') {
            caretTarget.removeChild(caretTarget.lastChild);
          }
          caretTarget.appendChild(block.firstChild);
        }
        if (!caretTarget.textContent?.trim() && !caretTarget.querySelector('br')) {
          caretTarget.appendChild(document.createElement('br'));
        }
        el.replaceChild(replacement, block);
      } else {
        el.insertBefore(replacement, el.firstChild);
      }

      const nextRange = document.createRange();
      nextRange.setStart(caretTarget, 0);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      commitNowRef.current(false);
      return true;
    };

    const handleEnterInChecklistRow = (): boolean => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return false;
      const range = sel.getRangeAt(0);
      const todoRow = (
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement
      )?.closest('[data-memo-todo]') as HTMLElement | null;

      if (!todoRow || !el.contains(todoRow)) return false;

      const rowText = (todoRow.textContent || '').replace(/\u200B/g, '').trim();
      if (!rowText) {
        // Empty checklist row: exit checklist into normal paragraph cleanly
        const p = document.createElement('div');
        p.appendChild(document.createElement('br'));
        todoRow.parentNode?.replaceChild(p, todoRow);
        const next = document.createRange();
        next.setStart(p, 0);
        next.collapse(true);
        sel.removeAllRanges();
        sel.addRange(next);
        commitNowRef.current(false);
        return true;
      }

      if (!range.collapsed) {
        range.deleteContents();
      }

      // Split trailing content after caret into a brand-new unchecked row below
      const tailRange = document.createRange();
      tailRange.setStart(range.endContainer, range.endOffset);
      tailRange.setEnd(todoRow, todoRow.childNodes.length);
      const tailFrag = tailRange.extractContents();

      const newRow = createCheckboxRowElement(false);
      newRow.appendChild(tailFrag);
      const hasRealText = Boolean((newRow.textContent || '').replace(/\u200B/g, '').trim());
      if (!hasRealText) {
        newRow.innerHTML = '<br>';
      }
      if (!todoRow.firstChild) {
        todoRow.appendChild(document.createElement('br'));
      }

      todoRow.parentNode?.insertBefore(newRow, todoRow.nextSibling);
      const next = document.createRange();
      next.setStart(newRow, 0);
      next.collapse(true);
      sel.removeAllRanges();
      sel.addRange(next);
      commitNowRef.current(false);
      return true;
    };

    const handleBeforeInput = (e: InputEvent) => {
      if (e.isComposing || isComposingRef.current || isProgrammaticEditRef.current) return;
      if (e.inputType === 'insertParagraph') {
        if (handleEnterInChecklistRow()) {
          e.preventDefault();
        }
        return;
      }
      if (
        e.inputType === 'insertText' &&
        typeof e.data === 'string' &&
        e.data.endsWith(' ') &&
        !e.data.includes('\n')
      ) {
        if (tryLiveMarkdownTrigger(e.data)) {
          e.preventDefault();
        }
      }
    };

    el.addEventListener('beforeinput', handleBeforeInput);
    return () => el.removeEventListener('beforeinput', handleBeforeInput);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = editorRef.current;
    if (!el) return;

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const lower = e.key.toLowerCase();
      if (lower === 'z' && !e.shiftKey) {
        e.preventDefault();
        setToolbarState(null);
        onRequestUndo();
        return;
      }
      if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
        e.preventDefault();
        setToolbarState(null);
        onRequestRedo();
        return;
      }
      if (lower === 'b') {
        e.preventDefault();
        applyFormat('bold');
        return;
      }
      if (lower === 'i') {
        e.preventDefault();
        applyFormat('italic');
        return;
      }
      if (lower === 'u') {
        e.preventDefault();
        applyFormat('underline');
        return;
      }
      if (lower === 'e') {
        e.preventDefault();
        applyFormat('code');
        return;
      }
      if (lower === 'k') {
        e.preventDefault();
        syncSelectionToolbar(true);
        return;
      }
      if (e.shiftKey && lower === 'x') {
        e.preventDefault();
        applyFormat('strike');
        return;
      }
      if (e.shiftKey && lower === 'h') {
        e.preventDefault();
        applyFormat('highlight');
        return;
      }
    }

    if (e.key === 'Escape') {
      setToolbarState(null);
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 1. Toggle interactive checkbox cleanly when clicking the left checkbox hitbox of a checklist row
    const todoRow = target.closest('[data-memo-todo]') as HTMLElement | null;
    if (todoRow) {
      const rect = todoRow.getBoundingClientRect();
      if (e.clientX - rect.left <= 20 && e.clientY - rect.top <= 22) {
        e.preventDefault();
        e.stopPropagation();
        const nextChecked = todoRow.getAttribute('data-memo-todo') !== 'true';
        todoRow.setAttribute('data-memo-todo', nextChecked ? 'true' : 'false');
        commitNow(false);
        return;
      }
    }

    // 2. Copy fenced code block snippet cleanly
    const copyBtn = target.closest('[data-memo-code-copy]') as HTMLButtonElement | null;
    if (copyBtn) {
      e.preventDefault();
      e.stopPropagation();
      const block = copyBtn.closest('[data-memo-code-block]');
      const codeText = block?.querySelector('pre')?.textContent || '';
      if (codeText) {
        navigator.clipboard?.writeText(codeText).catch(() => {
          const ta = document.createElement('textarea');
          ta.value = codeText;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        });
        copyBtn.setAttribute('data-copied', 'true');
        copyBtn.textContent = '已复制';
        window.setTimeout(() => {
          copyBtn.removeAttribute('data-copied');
          copyBtn.textContent = '复制';
        }, 1400);
      }
      return;
    }

    // 3. Open safe external links cleanly on click (unless user dragged a selection)
    const linkEl = target.closest('a') as HTMLAnchorElement | null;
    if (linkEl && linkEl.href) {
      const selected = window.getSelection()?.toString();
      if (!selected) {
        e.preventDefault();
        e.stopPropagation();
        void openExternalHref(linkEl.getAttribute('href') || '');
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    if (!plain) return;
    isProgrammaticEditRef.current = true;
    try {
      document.execCommand('insertText', false, plain);
    } finally {
      isProgrammaticEditRef.current = false;
    }
    commitNow(false);
  };

  return (
    <>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        draggable={false}
        data-memo-wysiwyg-editor={memoId}
        data-placeholder="随时记录灵感、命令或备忘（划词排版，支持 Ctrl+B/I/U 与 Ctrl+Z 撤回）..."
        onMouseDown={(e) => {
          e.stopPropagation();
          const todoRow = (e.target as HTMLElement | null)?.closest('[data-memo-todo]') as HTMLElement | null;
          if (todoRow) {
            const rect = todoRow.getBoundingClientRect();
            if (e.clientX - rect.left <= 20 && e.clientY - rect.top <= 22) {
              e.preventDefault();
            }
          }
        }}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        onMouseUp={() => syncSelectionToolbar(false)}
        onKeyUp={(e) => {
          if (e.shiftKey || e.key.startsWith('Arrow')) {
            syncSelectionToolbar(false);
          }
        }}
        onCompositionStart={() => {
          isComposingRef.current = true;
        }}
        onCompositionEnd={() => {
          isComposingRef.current = false;
          commitNow(true);
        }}
        onInput={() => {
          if (isComposingRef.current || isProgrammaticEditRef.current) return;
          commitNow(true);
        }}
        onPaste={handlePaste}
        onBlur={(e) => {
          const nextFocused = e.relatedTarget as HTMLElement | null;
          if (nextFocused?.closest('[data-memo-format-toolbar]')) return;
          setToolbarState(null);
        }}
        className="vk-memo-editor min-w-0"
      />

      {toolbarState && (
        <MemoFloatingFormatToolbar
          position={{ top: toolbarState.top, left: toolbarState.left }}
          activeFormats={activeFormats}
          initialLinkMode={Boolean(toolbarState.openLink)}
          onApplyFormat={applyFormat}
          onClose={() => setToolbarState(null)}
        />
      )}
    </>
  );
};
