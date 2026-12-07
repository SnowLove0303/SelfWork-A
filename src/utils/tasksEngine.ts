/**
 * L2 Pure Domain Engine for Multi-List Tasks, Quick-Capture Parsing,
 * Due-Date Classification, and Memo-to-Task Extraction.
 *
 * Strictly pure and content-agnostic: zero React/DOM/SQLite dependencies.
 */

import {
  DEFAULT_TASK_LIST_ID,
  TASK_LIST_COLOR_SPECS,
  type MemoItem,
  type TaskActiveScope,
  type TaskFilterTab,
  type TaskItem,
  type TaskList,
  type TaskListColor,
  type TaskPriority,
  type TaskSmartViewId,
  type TasksStorageData,
  type TaskStatus,
  type TaskSubtask,
} from '../types/tasks.ts';
import {
  extractMemoChecklistItems,
  memoHtmlToPlainText,
} from './memoRichContent.ts';

const VALID_PRIORITIES: ReadonlySet<TaskPriority> = new Set(['p1', 'p2', 'p3']);
const VALID_STATUSES: ReadonlySet<TaskStatus> = new Set(['todo', 'in_progress', 'done']);
const VALID_SMART_VIEWS: ReadonlySet<TaskSmartViewId> = new Set([
  'smart:today',
  'smart:all',
  'smart:done',
]);

function isValidListColor(color: unknown): color is TaskListColor {
  return typeof color === 'string' && TASK_LIST_COLOR_SPECS.some((spec) => spec.id === color);
}

/**
 * Formats a Date into local YYYY-MM-DD string.
 */
export function getLocalTodayIso(now: Date = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Validates a YYYY-MM-DD calendar date strictly (rejects e.g. 2026-02-31).
 */
export function isValidIsoDate(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val.trim());
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Shifts a valid YYYY-MM-DD date by `deltaDays` calendar days.
 */
export function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const safeBase = isValidIsoDate(baseIso) ? baseIso : getLocalTodayIso();
  const [y, m, d] = safeBase.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function isSmartViewScope(scope: TaskActiveScope): scope is TaskSmartViewId {
  return VALID_SMART_VIEWS.has(scope as TaskSmartViewId);
}

export function createDefaultTaskList(now = Date.now()): TaskList {
  return {
    id: DEFAULT_TASK_LIST_ID,
    name: '收集箱',
    color: 'blue',
    isDefault: true,
    createdAt: now,
  };
}

/**
 * Resolves the active fallback list ID from any non-empty list collection
 * without hardcoding a specific instance ID as undeletable.
 */
export function resolveFallbackListId(lists: readonly TaskList[]): string {
  return lists.find((l) => l.isDefault)?.id ?? lists[0]?.id ?? DEFAULT_TASK_LIST_ID;
}

export function createDefaultTasksStorage(seedTasks: TaskItem[] = []): TasksStorageData {
  const now = Date.now();
  const normalizedTasks = seedTasks.map((t) => ({
    ...t,
    listId: t.listId || DEFAULT_TASK_LIST_ID,
  }));
  return {
    lists: [createDefaultTaskList(now)],
    activeScope: DEFAULT_TASK_LIST_ID,
    tasks: normalizedTasks,
  };
}

function normalizeSubtasks(raw: unknown): TaskSubtask[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: TaskSubtask[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!title) continue;
    out.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : `sub-${out.length + 1}`,
      title,
      done: Boolean(obj.done),
    });
  }
  return out.length > 0 ? out : undefined;
}

function normalizeTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().replace(/^#+/, '');
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out.length > 0 ? out : undefined;
}

/**
 * Self-healing L2/L3 normalizer enforcing the structural invariant `lists.length >= 1`
 * with exactly one designated fallback (`isDefault`) list, without resurrecting deleted lists.
 */
export function normalizeTasksStorage(
  raw: unknown,
  fallbackTasks: TaskItem[] = []
): TasksStorageData {
  if (!raw || typeof raw !== 'object') {
    return createDefaultTasksStorage(fallbackTasks);
  }

  const input = raw as Record<string, unknown>;
  const now = Date.now();

  const rawLists = Array.isArray(input.lists) ? input.lists : [];
  const lists: TaskList[] = [];
  const seenListIds = new Set<string>();

  for (const item of rawLists) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
    if (!id || !name || seenListIds.has(id)) continue;
    seenListIds.add(id);
    lists.push({
      id,
      name,
      color: isValidListColor(obj.color) ? obj.color : 'blue',
      isDefault: Boolean(obj.isDefault),
      createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : now,
    });
  }

  if (lists.length === 0) {
    lists.push(createDefaultTaskList(now));
    seenListIds.add(DEFAULT_TASK_LIST_ID);
  }

  let hasDefault = false;
  for (const list of lists) {
    if (list.isDefault && !hasDefault) {
      hasDefault = true;
    } else {
      list.isDefault = false;
    }
  }
  if (!hasDefault) {
    lists[0].isDefault = true;
  }

  const fallbackListId = resolveFallbackListId(lists);

  const rawTasks = Array.isArray(input.tasks) ? input.tasks : fallbackTasks;
  const tasks: TaskItem[] = [];
  for (const item of rawTasks) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    if (!id || !title) continue;

    const rawListId = typeof obj.listId === 'string' ? obj.listId.trim() : '';
    const listId = rawListId && seenListIds.has(rawListId) ? rawListId : fallbackListId;
    const status: TaskStatus = VALID_STATUSES.has(obj.status as TaskStatus)
      ? (obj.status as TaskStatus)
      : 'todo';
    const priority: TaskPriority = VALID_PRIORITIES.has(obj.priority as TaskPriority)
      ? (obj.priority as TaskPriority)
      : 'p2';
    const dueDate = isValidIsoDate(obj.dueDate) ? obj.dueDate.trim() : undefined;
    const notes = typeof obj.notes === 'string' && obj.notes.trim() ? obj.notes : undefined;

    tasks.push({
      id,
      title,
      status,
      priority,
      listId,
      isToday: Boolean(obj.isToday),
      dueDate,
      notes,
      subtasks: normalizeSubtasks(obj.subtasks),
      tags: normalizeTags(obj.tags),
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : now,
      completedAt:
        typeof obj.completedAt === 'number' && Number.isFinite(obj.completedAt)
          ? obj.completedAt
          : undefined,
    });
  }

  const rawScope = typeof input.activeScope === 'string' ? input.activeScope : fallbackListId;
  const activeScope: TaskActiveScope =
    isSmartViewScope(rawScope) || seenListIds.has(rawScope)
      ? rawScope
      : fallbackListId;

  return { lists, activeScope, tasks };
}

export interface ParsedQuickTask {
  title: string;
  priority: TaskPriority;
  isToday: boolean;
  dueDate?: string;
  tags: string[];
  hadExplicitPriority: boolean;
  hadExplicitDate: boolean;
}

/**
 * Boundary-safe quick-capture parser.
 * Recognizes ONLY standalone whitespace-delimited tokens:
 * - `!1` / `!2` / `!3` -> priority p1 / p2 / p3
 * - `@今天` / `@today` -> isToday = true, dueDate = todayIso
 * - `@明天` / `@tomorrow` -> dueDate = today + 1d
 * - `@下周` / `@nextweek` -> dueDate = today + 7d
 * - `@YYYY-MM-DD` -> valid explicit due date
 * - `#tag` -> tag (never matches mid-word strings like `C#` or emails like `a@b.com`)
 */
export function parseQuickTaskInput(
  rawInput: string,
  todayIso: string = getLocalTodayIso()
): ParsedQuickTask {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      title: '',
      priority: 'p2',
      isToday: false,
      tags: [],
      hadExplicitPriority: false,
      hadExplicitDate: false,
    };
  }

  const tokens = trimmed.split(/\s+/);
  const keptWords: string[] = [];
  let priority: TaskPriority = 'p2';
  let hadExplicitPriority = false;
  let isToday = false;
  let dueDate: string | undefined;
  let hadExplicitDate = false;
  const tagSet = new Set<string>();

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower === '!1' || lower === '!p1') {
      priority = 'p1';
      hadExplicitPriority = true;
      continue;
    }
    if (lower === '!2' || lower === '!p2') {
      priority = 'p2';
      hadExplicitPriority = true;
      continue;
    }
    if (lower === '!3' || lower === '!p3') {
      priority = 'p3';
      hadExplicitPriority = true;
      continue;
    }
    if (tok === '@今天' || lower === '@today') {
      isToday = true;
      dueDate = todayIso;
      hadExplicitDate = true;
      continue;
    }
    if (tok === '@明天' || lower === '@tomorrow') {
      dueDate = shiftIsoDate(todayIso, 1);
      hadExplicitDate = true;
      continue;
    }
    if (tok === '@下周' || lower === '@nextweek') {
      dueDate = shiftIsoDate(todayIso, 7);
      hadExplicitDate = true;
      continue;
    }
    if (tok.startsWith('@') && isValidIsoDate(tok.slice(1))) {
      dueDate = tok.slice(1);
      if (dueDate === todayIso) isToday = true;
      hadExplicitDate = true;
      continue;
    }
    if (tok.startsWith('#') && tok.length > 1 && !tok.startsWith('##')) {
      const tagName = tok.slice(1).trim();
      if (tagName) {
        tagSet.add(tagName);
        continue;
      }
    }
    keptWords.push(tok);
  }

  const cleanTitle = keptWords.join(' ').trim() || trimmed;
  return {
    title: cleanTitle,
    priority,
    isToday,
    dueDate,
    tags: Array.from(tagSet),
    hadExplicitPriority,
    hadExplicitDate,
  };
}

export function createTaskListInStorage(
  storage: TasksStorageData,
  name: string,
  color: TaskListColor = 'blue',
  now = Date.now(),
  idSuffix?: string
): { nextStorage: TasksStorageData; createdList: TaskList | null } {
  const trimmed = name.trim();
  if (!trimmed) return { nextStorage: storage, createdList: null };
  const suffix = idSuffix ?? Math.random().toString(36).slice(2, 6);
  const createdList: TaskList = {
    id: `list-${now}-${suffix}`,
    name: trimmed,
    color: isValidListColor(color) ? color : 'blue',
    createdAt: now,
  };
  return {
    createdList,
    nextStorage: {
      ...storage,
      lists: [...storage.lists, createdList],
      activeScope: createdList.id,
    },
  };
}

export function renameTaskListInStorage(
  storage: TasksStorageData,
  listId: string,
  newName: string
): TasksStorageData {
  const trimmed = newName.trim();
  if (!trimmed) return storage;
  return {
    ...storage,
    lists: storage.lists.map((l) => (l.id === listId ? { ...l, name: trimmed } : l)),
  };
}

export function setTaskListColorInStorage(
  storage: TasksStorageData,
  listId: string,
  color: TaskListColor
): TasksStorageData {
  if (!isValidListColor(color)) return storage;
  return {
    ...storage,
    lists: storage.lists.map((l) => (l.id === listId ? { ...l, color } : l)),
  };
}

export function cycleTaskListColorInStorage(
  storage: TasksStorageData,
  listId: string
): TasksStorageData {
  return {
    ...storage,
    lists: storage.lists.map((l) => {
      if (l.id !== listId) return l;
      const idx = TASK_LIST_COLOR_SPECS.findIndex((s) => s.id === l.color);
      const next = TASK_LIST_COLOR_SPECS[(idx + 1) % TASK_LIST_COLOR_SPECS.length];
      return { ...l, color: next.id };
    }),
  };
}

export interface DeleteTaskListResult {
  nextStorage: TasksStorageData;
  movedCount: number;
  deletedList: TaskList | null;
  targetListName: string;
}

/**
 * Safely deletes any task list as long as `storage.lists.length >= 2`.
 * Reassigns all member tasks to the active fallback list (promoting `remainingLists[0]`
 * to `isDefault: true` if the deleted list was the default), ensuring zero task loss.
 */
export function deleteTaskListSafely(
  storage: TasksStorageData,
  listId: string
): DeleteTaskListResult {
  const target = storage.lists.find((l) => l.id === listId) ?? null;
  if (!target || storage.lists.length <= 1) {
    return { nextStorage: storage, movedCount: 0, deletedList: null, targetListName: '' };
  }

  const remainingLists = storage.lists.filter((l) => l.id !== listId);
  const hasDefaultRemaining = remainingLists.some((l) => l.isDefault);
  const nextLists: TaskList[] = hasDefaultRemaining
    ? remainingLists
    : remainingLists.map((l, idx) => (idx === 0 ? { ...l, isDefault: true } : l));

  const fallbackId = resolveFallbackListId(nextLists);
  const targetListName = nextLists.find((l) => l.id === fallbackId)?.name || '';
  const prevFallbackId = resolveFallbackListId(storage.lists);

  let movedCount = 0;
  const nextTasks = storage.tasks.map((t) => {
    if ((t.listId || prevFallbackId) === listId) {
      movedCount += 1;
      return { ...t, listId: fallbackId };
    }
    return t;
  });

  const nextScope: TaskActiveScope =
    storage.activeScope === listId ? fallbackId : storage.activeScope;

  return {
    movedCount,
    deletedList: target,
    targetListName,
    nextStorage: {
      lists: nextLists,
      activeScope: nextScope,
      tasks: nextTasks,
    },
  };
}

export function moveTaskToList(
  tasks: TaskItem[],
  taskId: string,
  targetListId: string
): TaskItem[] {
  if (!targetListId) return tasks;
  return tasks.map((t) => (t.id === taskId ? { ...t, listId: targetListId } : t));
}

export interface DueDateBadgeState {
  kind: 'overdue' | 'today' | 'tomorrow' | 'upcoming';
  label: string;
}

export function getDueDateState(
  dueDate: string | undefined,
  status: TaskStatus,
  todayIso: string = getLocalTodayIso()
): DueDateBadgeState | null {
  if (!dueDate || !isValidIsoDate(dueDate)) return null;
  if (dueDate === todayIso) {
    return { kind: 'today', label: '今天' };
  }
  const tomorrowIso = shiftIsoDate(todayIso, 1);
  if (dueDate === tomorrowIso) {
    return { kind: 'tomorrow', label: '明天' };
  }
  const [, mm, dd] = dueDate.split('-').map(Number);
  const shortDate = `${mm}/${dd}`;
  if (dueDate < todayIso && status !== 'done') {
    return { kind: 'overdue', label: `逾期 ${shortDate}` };
  }
  return { kind: 'upcoming', label: shortDate };
}

export function isTaskInTodayFocus(
  task: TaskItem,
  todayIso: string = getLocalTodayIso()
): boolean {
  if (task.status === 'done') return false;
  if (task.isToday || task.status === 'in_progress') return true;
  if (task.dueDate && isValidIsoDate(task.dueDate) && task.dueDate <= todayIso) return true;
  return false;
}

export function filterTasksForScope(
  tasks: TaskItem[],
  activeScope: TaskActiveScope,
  filterTab: TaskFilterTab,
  searchQuery = '',
  todayIso: string = getLocalTodayIso(),
  fallbackListId: string = DEFAULT_TASK_LIST_ID
): TaskItem[] {
  const q = searchQuery.trim().toLowerCase();

  return tasks.filter((task) => {
    // 1. Scope filter
    if (activeScope === 'smart:today') {
      if (!isTaskInTodayFocus(task, todayIso)) return false;
    } else if (activeScope === 'smart:done') {
      if (task.status !== 'done') return false;
    } else if (activeScope !== 'smart:all') {
      if ((task.listId || fallbackListId) !== activeScope) return false;
    }

    // 2. Status sub-tab filter (skipped when smart view already enforces status)
    if (activeScope !== 'smart:done' && activeScope !== 'smart:today') {
      if (filterTab === 'today') {
        if (!isTaskInTodayFocus(task, todayIso)) return false;
      } else if (filterTab === 'pending') {
        if (task.status === 'done') return false;
      } else if (filterTab === 'done') {
        if (task.status !== 'done') return false;
      }
    }

    // 3. Search filter
    if (q) {
      const inTitle = task.title.toLowerCase().includes(q);
      const inNotes = (task.notes || '').toLowerCase().includes(q);
      const inTags = (task.tags || []).some((tag) => tag.toLowerCase().includes(q));
      const inSubtasks = (task.subtasks || []).some((sub) => sub.title.toLowerCase().includes(q));
      if (!inTitle && !inNotes && !inTags && !inSubtasks) return false;
    }

    return true;
  });
}

export interface TaskScopeCounts {
  smartToday: number;
  smartAllPending: number;
  smartDone: number;
  byListPending: Record<string, number>;
}

export function computeTaskCounts(
  tasks: TaskItem[],
  lists: TaskList[],
  todayIso: string = getLocalTodayIso()
): TaskScopeCounts {
  const byListPending: Record<string, number> = {};
  for (const list of lists) {
    byListPending[list.id] = 0;
  }
  const fallbackListId = resolveFallbackListId(lists);

  let smartToday = 0;
  let smartAllPending = 0;
  let smartDone = 0;

  for (const t of tasks) {
    if (t.status === 'done') {
      smartDone += 1;
      continue;
    }
    smartAllPending += 1;
    if (isTaskInTodayFocus(t, todayIso)) {
      smartToday += 1;
    }
    const lid = t.listId || fallbackListId;
    if (byListPending[lid] !== undefined) {
      byListPending[lid] += 1;
    }
  }

  return { smartToday, smartAllPending, smartDone, byListPending };
}

export interface ExtractedTaskDraft {
  title: string;
  notes?: string;
}

/**
 * Extracts one or more actionable task drafts from a Memo card:
 * - If the memo contains unchecked Markdown checklist items (`- [ ] ...`), each becomes a task draft.
 * - Otherwise, uses `memo.title` (with `memo.content` as notes), or the first non-empty line (with remainder as notes).
 */
export function extractTasksFromMemo(
  memo: Pick<MemoItem, 'title' | 'content'>
): ExtractedTaskDraft[] {
  const checklistItems = extractMemoChecklistItems(memo.content || '');
  const uncheckedChecklist = checklistItems.filter((item) => !item.checked && item.text.trim());
  if (uncheckedChecklist.length > 0) {
    return uncheckedChecklist.map((item) => ({
      title: item.text.trim(),
      notes: memo.title?.trim() ? `来自便签：${memo.title.trim()}` : undefined,
    }));
  }

  const cleanTitle = (memo.title || '').trim();
  const cleanBody = memoHtmlToPlainText(memo.content || '').trim();

  if (cleanTitle) {
    return [{ title: cleanTitle, notes: cleanBody || undefined }];
  }

  const nonEmptyLines = cleanBody
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]\s+|\d+\.\s+|-\s+\[[ xX]\]\s+)/, '').trim())
    .filter(Boolean);

  if (nonEmptyLines.length === 0) return [];
  const [first, ...rest] = nonEmptyLines;
  return [
    {
      title: first,
      notes: rest.length > 0 ? rest.join('\n') : undefined,
    },
  ];
}
