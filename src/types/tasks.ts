export type TaskPriority = 'p1' | 'p2' | 'p3'; // p1: 高 (红), p2: 中 (黄), p3: 低 (绿)
export type TaskStatus = 'todo' | 'in_progress' | 'done';

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskItem {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  listId?: string;
  isToday?: boolean;
  dueDate?: string; // YYYY-MM-DD
  notes?: string;
  subtasks?: TaskSubtask[];
  tags?: string[];
  createdAt: number; // Unix timestamp ms
  completedAt?: number;
}

export type TaskListColor = 'slate' | 'blue' | 'emerald' | 'amber' | 'purple' | 'rose';

export interface TaskListColorSpec {
  readonly id: TaskListColor;
  readonly label: string;
  readonly dotClass: string;
  readonly badgeClass: string;
}

/**
 * L1 Declarative Semantic Color Catalog for Custom Task Lists.
 */
export const TASK_LIST_COLOR_SPECS: readonly TaskListColorSpec[] = [
  {
    id: 'blue',
    label: '海蓝',
    dotClass: 'bg-[#58aef9]',
    badgeClass: 'bg-[#3b95eb]/[0.14] text-[#85c5ff] border-[#52a6f5]/25',
  },
  {
    id: 'emerald',
    label: '青翠',
    dotClass: 'bg-[#52cc92]',
    badgeClass: 'bg-[#3fb97d]/[0.14] text-[#84dfb3] border-[#4cc38a]/25',
  },
  {
    id: 'amber',
    label: '琥珀',
    dotClass: 'bg-[#f49c46]',
    badgeClass: 'bg-[#e59234]/[0.14] text-[#f7be76] border-[#eb9e42]/25',
  },
  {
    id: 'purple',
    label: '星紫',
    dotClass: 'bg-[#a390fb]',
    badgeClass: 'bg-[#8c78f5]/[0.14] text-[#c2b5ff] border-[#9d8bfa]/25',
  },
  {
    id: 'rose',
    label: '绯红',
    dotClass: 'bg-[#ee6c74]',
    badgeClass: 'bg-[#e95454]/[0.14] text-[#f6a2a8] border-[#e95454]/25',
  },
  {
    id: 'slate',
    label: '冷灰',
    dotClass: 'bg-[#8b98a8]',
    badgeClass: 'bg-white/[0.06] text-fg-secondary border-white/[0.10]',
  },
];

export const DEFAULT_TASK_LIST_ID = 'list-inbox';

export interface TaskList {
  id: string;
  name: string;
  color: TaskListColor;
  isDefault?: boolean;
  createdAt: number;
}

export type TaskSmartViewId = 'smart:today' | 'smart:all' | 'smart:done';
export type TaskActiveScope = TaskSmartViewId | string;

export interface TasksStorageData {
  lists: TaskList[];
  activeScope: TaskActiveScope;
  tasks: TaskItem[];
}

export type MemoTheme = 'neutral' | 'blue' | 'emerald' | 'purple' | 'amber';

export interface MemoItem {
  id: string;
  title?: string;
  content: string;
  isPinned: boolean;
  theme: MemoTheme;
  createdAt: number;
  updatedAt: number;
}

export type TaskFilterTab = 'all' | 'today' | 'pending' | 'done';
