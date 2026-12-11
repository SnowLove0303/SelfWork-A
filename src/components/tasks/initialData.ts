import { TaskItem, MemoItem } from '../../types/tasks.ts';

/**
 * Clean neutral initial state for third-party / fresh installations.
 * Users start with an empty, uncluttered task inbox and memo board.
 */
export const INITIAL_TASKS: TaskItem[] = [];

export const INITIAL_MEMOS: MemoItem[] = [];
