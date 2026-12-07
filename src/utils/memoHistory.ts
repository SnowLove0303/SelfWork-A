/**
 * L2 Pure Multi-Step Undo/Redo History State Machine for Memo Cards.
 *
 * Strictly pure and DOM-free: survives controlled React re-renders, programmatic formatting,
 * checklist conversions, and blur/refocus cycles without losing undo history.
 */

export interface MemoHistorySnapshot {
  content: string;
  caretStart?: number;
  caretEnd?: number;
  timestamp: number;
  sealed?: boolean;
}

export interface MemoHistoryState {
  past: MemoHistorySnapshot[];
  present: MemoHistorySnapshot;
  future: MemoHistorySnapshot[];
}

export interface PushMemoHistoryOptions {
  maxDepth?: number;
  coalesce?: boolean;
  coalesceWindowMs?: number;
}

const DEFAULT_MAX_DEPTH = 100;
const DEFAULT_COALESCE_WINDOW_MS = 550;

export function createMemoHistory(
  initialContent: string,
  now = Date.now()
): MemoHistoryState {
  return {
    past: [],
    present: { content: initialContent, timestamp: now, sealed: true },
    future: [],
  };
}

/**
 * Records a new snapshot into the history stack.
 * - Deduplicates identical content commits.
 * - When `coalesce: true` and within `coalesceWindowMs`, merges rapid keystrokes into the active
 *   present entry while keeping the pre-typing entry safely in `past`.
 * - When `coalesce: false` (toolbar format, shortcut, paste, checklist toggle), always seals a
 *   discrete checkpoint so `Ctrl+Z` reverts that exact operation in one step.
 */
export function pushMemoHistory(
  state: MemoHistoryState,
  nextContent: string,
  caret?: { start?: number; end?: number },
  options: PushMemoHistoryOptions = {},
  now = Date.now()
): MemoHistoryState {
  if (nextContent === state.present.content) {
    return state;
  }

  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const coalesceWindowMs = options.coalesceWindowMs ?? DEFAULT_COALESCE_WINDOW_MS;
  const isCoalescedTyping = Boolean(options.coalesce);
  const nextSnapshot: MemoHistorySnapshot = {
    content: nextContent,
    caretStart: caret?.start,
    caretEnd: caret?.end,
    timestamp: now,
    sealed: !isCoalescedTyping,
  };

  const canCoalesce =
    isCoalescedTyping &&
    !state.present.sealed &&
    state.past.length > 0 &&
    now - state.present.timestamp <= coalesceWindowMs;

  if (canCoalesce) {
    return {
      past: state.past,
      present: nextSnapshot,
      future: [],
    };
  }

  const nextPast = [...state.past, state.present];
  if (nextPast.length > maxDepth) {
    nextPast.splice(0, nextPast.length - maxDepth);
  }

  return {
    past: nextPast,
    present: nextSnapshot,
    future: [],
  };
}

export function canUndoMemoHistory(state: MemoHistoryState | undefined): boolean {
  return Boolean(state && state.past.length > 0);
}

export function canRedoMemoHistory(state: MemoHistoryState | undefined): boolean {
  return Boolean(state && state.future.length > 0);
}

export function undoMemoHistory(
  state: MemoHistoryState
): { nextState: MemoHistoryState; snapshot: MemoHistorySnapshot } | null {
  if (state.past.length === 0) return null;
  const previous = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  return {
    snapshot: previous,
    nextState: {
      past: nextPast,
      present: previous,
      future: [state.present, ...state.future],
    },
  };
}

export function redoMemoHistory(
  state: MemoHistoryState
): { nextState: MemoHistoryState; snapshot: MemoHistorySnapshot } | null {
  if (state.future.length === 0) return null;
  const next = state.future[0];
  const nextFuture = state.future.slice(1);
  return {
    snapshot: next,
    nextState: {
      past: [...state.past, state.present],
      present: next,
      future: nextFuture,
    },
  };
}
