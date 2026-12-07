import assert from 'node:assert/strict';
import { DEFAULT_TASK_LIST_ID } from '../src/types/tasks.ts';
import {
  createDefaultTasksStorage,
  normalizeTasksStorage,
  parseQuickTaskInput,
  createTaskListInStorage,
  renameTaskListInStorage,
  cycleTaskListColorInStorage,
  deleteTaskListSafely,
  moveTaskToList,
  getDueDateState,
  filterTasksForScope,
  computeTaskCounts,
  extractTasksFromMemo,
  shiftIsoDate,
} from '../src/utils/tasksEngine.ts';
import {
  parseMemoLines,
  hasMemoCheckboxes,
  toggleMemoLineCheckbox,
  convertMemoToChecklist,
  convertChecklistToPlainText,
  filterMemos,
} from '../src/utils/memoChecklist.ts';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const TODAY = '2026-12-07';

test('parseQuickTaskInput extracts priority, relative dates, ISO dates, and deduped tags', () => {
  const parsed = parseQuickTaskInput('整理月度复盘 !1 @今天 #汇报 #汇报', TODAY);
  assert.equal(parsed.title, '整理月度复盘');
  assert.equal(parsed.priority, 'p1');
  assert.equal(parsed.isToday, true);
  assert.equal(parsed.dueDate, TODAY);
  assert.deepEqual(parsed.tags, ['汇报']);

  const tomorrow = parseQuickTaskInput('同步发布计划 !3 @明天 #版本', TODAY);
  assert.equal(tomorrow.title, '同步发布计划');
  assert.equal(tomorrow.priority, 'p3');
  assert.equal(tomorrow.isToday, false);
  assert.equal(tomorrow.dueDate, '2026-12-08');
  assert.deepEqual(tomorrow.tags, ['版本']);

  const explicitDate = parseQuickTaskInput('季度审计 @2026-12-20', TODAY);
  assert.equal(explicitDate.title, '季度审计');
  assert.equal(explicitDate.dueDate, '2026-12-20');
});

test('parseQuickTaskInput preserves natural punctuation like C# and email@test.com untouched', () => {
  const natural = parseQuickTaskInput('检查 C# 语法与 email@test.com 报错', TODAY);
  assert.equal(natural.title, '检查 C# 语法与 email@test.com 报错');
  assert.equal(natural.priority, 'p2');
  assert.equal(natural.isToday, false);
  assert.equal(natural.dueDate, undefined);
  assert.deepEqual(natural.tags, []);
});

test('parseQuickTaskInput rejects invalid calendar dates and never produces empty title for non-blank input', () => {
  const badDate = parseQuickTaskInput('确认 @2026-02-31 排期', TODAY);
  assert.equal(badDate.dueDate, undefined);
  assert.equal(badDate.title, '确认 @2026-02-31 排期');

  const onlyTokens = parseQuickTaskInput('!1 @今天', TODAY);
  assert.equal(onlyTokens.title, '!1 @今天');
  assert.equal(onlyTokens.priority, 'p1');
  assert.equal(onlyTokens.isToday, true);
});

test('normalizeTasksStorage migrates legacy tasks and self-heals orphaned listIds', () => {
  const legacyTasks = [
    { id: 't1', title: '旧任务一', status: 'todo', priority: 'p2', createdAt: 100 },
  ];
  const migrated = normalizeTasksStorage(null, legacyTasks);
  assert.equal(migrated.lists.length, 1);
  assert.equal(migrated.lists[0].id, DEFAULT_TASK_LIST_ID);
  assert.equal(migrated.tasks[0].listId, DEFAULT_TASK_LIST_ID);

  const healed = normalizeTasksStorage({
    lists: [{ id: 'custom-a', name: '项目 A', color: 'invalid-color', createdAt: 200 }],
    activeScope: 'missing-list',
    tasks: [
      { id: 't2', title: '孤儿任务', status: 'todo', priority: 'p9', listId: 'deleted-list', createdAt: 300 },
    ],
  });
  assert.ok(healed.lists.some((l) => l.id === DEFAULT_TASK_LIST_ID && l.isDefault));
  assert.equal(healed.activeScope, DEFAULT_TASK_LIST_ID);
  assert.equal(healed.tasks[0].listId, DEFAULT_TASK_LIST_ID);
  assert.equal(healed.tasks[0].priority, 'p2');
});

test('custom list CRUD and safe deletion preserve 100% of tasks without deleting default list', () => {
  const base = createDefaultTasksStorage([
    { id: 't1', title: '任务 1', status: 'todo', priority: 'p2', createdAt: 1 },
    { id: 't2', title: '任务 2', status: 'todo', priority: 'p1', createdAt: 2 },
  ]);

  const { nextStorage: s1, createdList } = createTaskListInStorage(base, '研发迭代', 'emerald', 1000, 'abcd');
  assert.ok(createdList);
  assert.equal(s1.activeScope, createdList.id);

  const s2 = renameTaskListInStorage(s1, createdList.id, '核心研发');
  assert.equal(s2.lists.find((l) => l.id === createdList.id)?.name, '核心研发');

  const s3 = cycleTaskListColorInStorage(s2, createdList.id);
  assert.notEqual(s3.lists.find((l) => l.id === createdList.id)?.color, 'emerald');

  const s4 = { ...s3, tasks: moveTaskToList(s3.tasks, 't2', createdList.id) };
  assert.equal(s4.tasks.find((t) => t.id === 't2')?.listId, createdList.id);

  // Attempting to delete default list is blocked
  const blocked = deleteTaskListSafely(s4, DEFAULT_TASK_LIST_ID);
  assert.equal(blocked.movedCount, 0);
  assert.equal(blocked.nextStorage.lists.length, 2);

  // Deleting custom list re-homes t2 to default list cleanly
  const dissolved = deleteTaskListSafely(s4, createdList.id);
  assert.equal(dissolved.movedCount, 1);
  assert.equal(dissolved.nextStorage.lists.length, 1);
  assert.equal(dissolved.nextStorage.tasks.length, 2);
  assert.equal(dissolved.nextStorage.tasks.find((t) => t.id === 't2')?.listId, DEFAULT_TASK_LIST_ID);
  assert.equal(dissolved.nextStorage.activeScope, DEFAULT_TASK_LIST_ID);
});

test('getDueDateState classifies overdue, today, tomorrow, and upcoming accurately', () => {
  assert.equal(getDueDateState('2026-12-05', 'todo', TODAY)?.kind, 'overdue');
  assert.equal(getDueDateState('2026-12-05', 'done', TODAY)?.kind, 'upcoming');
  assert.equal(getDueDateState(TODAY, 'todo', TODAY)?.kind, 'today');
  assert.equal(getDueDateState(shiftIsoDate(TODAY, 1), 'todo', TODAY)?.kind, 'tomorrow');
  assert.equal(getDueDateState('2026-12-25', 'todo', TODAY)?.kind, 'upcoming');
  assert.equal(getDueDateState(undefined, 'todo', TODAY), null);
});

test('smart views and counts aggregate across multiple lists accurately', () => {
  const lists = [
    { id: DEFAULT_TASK_LIST_ID, name: '收集箱', color: 'blue', isDefault: true, createdAt: 1 },
    { id: 'list-b', name: '清单 B', color: 'amber', createdAt: 2 },
  ];
  const tasks = [
    { id: '1', title: '逾期任务', status: 'todo', priority: 'p1', listId: 'list-b', dueDate: '2026-12-05', createdAt: 1 },
    { id: '2', title: '今日任务', status: 'todo', priority: 'p2', listId: DEFAULT_TASK_LIST_ID, isToday: true, createdAt: 2 },
    { id: '3', title: '普通任务', status: 'todo', priority: 'p3', listId: 'list-b', createdAt: 3 },
    { id: '4', title: '已办任务', status: 'done', priority: 'p2', listId: 'list-b', createdAt: 4 },
  ];

  const counts = computeTaskCounts(tasks, lists, TODAY);
  assert.equal(counts.smartToday, 2);
  assert.equal(counts.smartAllPending, 3);
  assert.equal(counts.smartDone, 1);
  assert.equal(counts.byListPending[DEFAULT_TASK_LIST_ID], 1);
  assert.equal(counts.byListPending['list-b'], 2);

  assert.equal(filterTasksForScope(tasks, 'smart:today', 'all', '', TODAY).length, 2);
  assert.equal(filterTasksForScope(tasks, 'smart:done', 'all', '', TODAY).length, 1);
  assert.equal(filterTasksForScope(tasks, 'list-b', 'pending', '', TODAY).length, 2);
});

test('memo checklist parser, line toggle, and bidirectional conversion preserve sibling lines', () => {
  const plain = '第一条灵感\n• 第二条要点\n';
  const checklist = convertMemoToChecklist(plain);
  assert.equal(hasMemoCheckboxes(checklist), true);
  assert.equal(checklist, '- [ ] 第一条灵感\n- [ ] 第二条要点\n');

  const toggled = toggleMemoLineCheckbox(checklist, 1);
  const parsed = parseMemoLines(toggled);
  assert.equal(parsed[0].checked, false);
  assert.equal(parsed[1].checked, true);

  const restored = convertChecklistToPlainText(toggled);
  assert.equal(hasMemoCheckboxes(restored), false);
  assert.equal(restored, '第一条灵感\n第二条要点\n');
});

test('extractTasksFromMemo prefers unchecked checklist lines and falls back to title/body cleanly', () => {
  const fromChecklist = extractTasksFromMemo({
    title: '发版清单',
    content: '- [x] 已完成步骤\n- [ ] 核对哈希\n- [ ] 同步标签',
  });
  assert.equal(fromChecklist.length, 2);
  assert.equal(fromChecklist[0].title, '核对哈希');
  assert.equal(fromChecklist[1].title, '同步标签');

  const fromPlain = extractTasksFromMemo({
    title: '优化缓存策略',
    content: '检查 SQLite 读写延迟',
  });
  assert.equal(fromPlain.length, 1);
  assert.equal(fromPlain[0].title, '优化缓存策略');
  assert.equal(fromPlain[0].notes, '检查 SQLite 读写延迟');
});

test('filterMemos filters by keyword and theme while keeping pinned memos first', () => {
  const memos = [
    { id: 'm1', title: '普通笔记', content: '测试内容', isPinned: false, theme: 'blue', createdAt: 1, updatedAt: 1 },
    { id: 'm2', title: '置顶笔记', content: '测试重点', isPinned: true, theme: 'blue', createdAt: 2, updatedAt: 2 },
    { id: 'm3', title: '绿色卡片', content: '测试绿色', isPinned: false, theme: 'emerald', createdAt: 3, updatedAt: 3 },
  ];
  const blueFiltered = filterMemos(memos, '测试', 'blue');
  assert.deepEqual(
    blueFiltered.map((m) => m.id),
    ['m2', 'm1']
  );
  assert.equal(filterMemos(memos, '绿色', 'all').length, 1);
});

console.log(`ALL_PASSED (${passed} tests)`);
