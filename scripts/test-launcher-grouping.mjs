import assert from 'node:assert/strict';
import {
  getCategorySubGroups,
  partitionStandardItems,
  createSubGroupInStorage,
  renameSubGroupInStorage,
  removeSubGroupSafely,
  moveItemsToSubGroup,
  deleteCategoryAndCleanGroups,
  resolveEffectiveCollapsed,
  makeSectionCollapseKey,
  makeComboCollapseKey,
} from '../src/components/launcher/launcherGrouping.ts';

function makeFixtureStorage() {
  return {
    categories: [
      { id: 'cat-a', name: 'Category A', createdAt: 1000, isDefault: true },
      { id: 'cat-b', name: 'Category B', createdAt: 2000 },
      { id: 'cat-c', name: 'Category C', createdAt: 3000 },
    ],
    groups: [
      { id: 'grp-a2', categoryId: 'cat-a', name: 'Group Beta', order: 2, createdAt: 1020 },
      { id: 'grp-a1', categoryId: 'cat-a', name: 'Group Alpha', order: 1, createdAt: 1010 },
      { id: 'grp-b1', categoryId: 'cat-b', name: 'Group Gamma', order: 0, createdAt: 2010 },
    ],
    items: [
      {
        id: 'item-1',
        categoryId: 'cat-a',
        groupId: 'grp-a1',
        name: 'Item 1',
        type: 'app',
        target: 'a1.exe',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'item-2',
        categoryId: 'cat-a',
        groupId: 'grp-a2',
        name: 'Item 2',
        type: 'folder',
        target: 'C:\\Dir2',
        createdAt: 2,
        updatedAt: 2,
      },
      {
        id: 'item-3',
        categoryId: 'cat-a',
        name: 'Item 3',
        type: 'script',
        target: 'echo 3',
        createdAt: 3,
        updatedAt: 3,
      },
      {
        id: 'item-stale',
        categoryId: 'cat-a',
        groupId: 'grp-nonexistent',
        name: 'Stale Ref Item',
        type: 'url',
        target: 'https://example.com',
        createdAt: 4,
        updatedAt: 4,
      },
      {
        id: 'item-cross',
        categoryId: 'cat-a',
        groupId: 'grp-b1', // cross-category dirty reference
        name: 'Cross Ref Item',
        type: 'folder',
        target: 'C:\\Cross',
        createdAt: 5,
        updatedAt: 5,
      },
      {
        id: 'bundle-1',
        categoryId: 'cat-a',
        groupId: 'grp-a1', // bundle must never be placed in standard item buckets
        name: 'Workflow 1',
        type: 'bundle',
        target: 'bundle',
        bundleItemIds: ['item-1', 'item-2'],
        createdAt: 6,
        updatedAt: 6,
      },
      {
        id: 'item-b1',
        categoryId: 'cat-b',
        groupId: 'grp-b1',
        name: 'Item B1',
        type: 'app',
        target: 'b1.exe',
        createdAt: 7,
        updatedAt: 7,
      },
      {
        id: 'item-c1',
        categoryId: 'cat-c',
        name: 'Item C1',
        type: 'app',
        target: 'c1.exe',
        createdAt: 8,
        updatedAt: 8,
      },
    ],
    activeCategoryId: 'cat-a',
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 1. Positive: Sub-group sorting & orthogonal multi-category isolation
test('getCategorySubGroups sorts by order and isolates categories', () => {
  const storage = makeFixtureStorage();
  const catAGroups = getCategorySubGroups(storage.groups, 'cat-a');
  assert.deepEqual(catAGroups.map((g) => g.id), ['grp-a1', 'grp-a2']);

  const catBGroups = getCategorySubGroups(storage.groups, 'cat-b');
  assert.deepEqual(catBGroups.map((g) => g.id), ['grp-b1']);

  // Orthogonal zero-group category
  const catCGroups = getCategorySubGroups(storage.groups, 'cat-c');
  assert.deepEqual(catCGroups, []);
});

// 2. Positive + Negative/Boundary: Partitioning self-heals stale/cross-category refs and excludes bundles
test('partitionStandardItems distributes valid items, self-heals dirty groupIds, and excludes bundles', () => {
  const storage = makeFixtureStorage();
  const catAGroups = getCategorySubGroups(storage.groups, 'cat-a');
  const catAItems = storage.items.filter((i) => i.categoryId === 'cat-a');

  const res = partitionStandardItems(catAItems, catAGroups, false);
  assert.equal(res.groupedSections.length, 2);
  assert.deepEqual(res.groupedSections[0].items.map((i) => i.id), ['item-1']);
  assert.deepEqual(res.groupedSections[1].items.map((i) => i.id), ['item-2']);
  // item-3 (ungrouped), item-stale (deleted group), item-cross (other category group) all flow safely to ungrouped; bundle-1 excluded
  assert.deepEqual(
    res.ungroupedItems.map((i) => i.id),
    ['item-3', 'item-stale', 'item-cross']
  );
});

// 3. Boundary: Search active hides 0-match sub-groups while idle preserves empty sub-groups
test('partitionStandardItems hides empty sub-groups during active search and shows them when idle', () => {
  const storage = makeFixtureStorage();
  const { nextStorage } = createSubGroupInStorage(storage, 'cat-a', 'Empty Group', 5000, 'empt');
  const catAGroups = getCategorySubGroups(nextStorage.groups, 'cat-a');
  const filteredOnlyAlpha = nextStorage.items.filter((i) => i.id === 'item-1');

  const idleRes = partitionStandardItems(filteredOnlyAlpha, catAGroups, false);
  assert.equal(idleRes.groupedSections.length, 3);

  const searchRes = partitionStandardItems(filteredOnlyAlpha, catAGroups, true);
  assert.deepEqual(searchRes.groupedSections.map((s) => s.group.id), ['grp-a1']);
});

// 4. Negative: Blank / whitespace sub-group names rejected without mutating storage
test('createSubGroupInStorage and renameSubGroupInStorage reject blank names safely', () => {
  const storage = makeFixtureStorage();
  const created = createSubGroupInStorage(storage, 'cat-a', '   ', 9000);
  assert.equal(created.createdGroup, null);
  assert.equal(created.nextStorage, storage);

  const renamed = renameSubGroupInStorage(storage, 'grp-a1', '   ');
  assert.equal(renamed, storage);
});

// 5. Positive: Create & rename sub-group updates order monotonically
test('createSubGroupInStorage assigns next order and renameSubGroupInStorage updates target only', () => {
  const storage = makeFixtureStorage();
  const { nextStorage, createdGroup } = createSubGroupInStorage(storage, 'cat-a', '  Group Delta  ', 9000, 'dlta');
  assert.ok(createdGroup);
  assert.equal(createdGroup.name, 'Group Delta');
  assert.equal(createdGroup.order, 3);

  const renamed = renameSubGroupInStorage(nextStorage, createdGroup.id, 'Group Omega');
  assert.equal(
    renamed.groups.find((g) => g.id === createdGroup.id)?.name,
    'Group Omega'
  );
  assert.equal(
    renamed.groups.find((g) => g.id === 'grp-a1')?.name,
    'Group Alpha'
  );
});

// 6. Safety Invariant: Removing a sub-group NEVER deletes launcher items
test('removeSubGroupSafely ungroups member items and preserves total item count', () => {
  const storage = makeFixtureStorage();
  const next = removeSubGroupSafely(storage, 'grp-a1');
  assert.equal(next.items.length, storage.items.length);
  assert.equal(next.groups.some((g) => g.id === 'grp-a1'), false);
  assert.equal(next.items.find((i) => i.id === 'item-1')?.groupId, undefined);
  assert.equal(next.items.find((i) => i.id === 'item-2')?.groupId, 'grp-a2');
});

// 7. Positive + Negative: Batch move respects category isolation, skips bundles, rejects cross-category targetGroupId
test('moveItemsToSubGroup moves valid standard items, ignores bundles, and guards cross-category targets', () => {
  const storage = makeFixtureStorage();
  // Valid batch move in cat-a (includes bundle-1 and cross-category item-b1 which must be untouched)
  const moved = moveItemsToSubGroup(
    storage,
    ['item-3', 'bundle-1', 'item-b1'],
    'cat-a',
    'grp-a2',
    7777
  );
  assert.equal(moved.items.find((i) => i.id === 'item-3')?.groupId, 'grp-a2');
  assert.equal(moved.items.find((i) => i.id === 'bundle-1')?.groupId, 'grp-a1'); // untouched
  assert.equal(moved.items.find((i) => i.id === 'item-b1')?.groupId, 'grp-b1'); // untouched

  // Negative: passing another category's groupId falls back to undefined (ungrouped)
  const guarded = moveItemsToSubGroup(moved, ['item-3'], 'cat-a', 'grp-b1', 8888);
  assert.equal(guarded.items.find((i) => i.id === 'item-3')?.groupId, undefined);
});

// 8. Negative/Boundary: Deleting a category cleans its sub-groups and resets reassigned items' groupId
test('deleteCategoryAndCleanGroups removes deleted category groups and clears groupId on reassigned items', () => {
  const storage = makeFixtureStorage();
  const next = deleteCategoryAndCleanGroups(storage, 'cat-b', 'cat-a');
  assert.equal(next.categories.some((c) => c.id === 'cat-b'), false);
  assert.equal(next.groups.some((g) => g.categoryId === 'cat-b'), false);
  const movedItem = next.items.find((i) => i.id === 'item-b1');
  assert.equal(movedItem?.categoryId, 'cat-a');
  assert.equal(movedItem?.groupId, undefined);
});

// 9. Boundary: Search override expands collapsed sections with matches without altering persisted state
test('resolveEffectiveCollapsed expands collapsed sections on search match and preserves key namespaces', () => {
  assert.equal(resolveEffectiveCollapsed(true, false, 3), true);
  assert.equal(resolveEffectiveCollapsed(true, true, 2), false);
  assert.equal(resolveEffectiveCollapsed(true, true, 0), true);
  assert.equal(resolveEffectiveCollapsed(false, false, 0), false);

  assert.equal(makeSectionCollapseKey('cat-a', 'bundles'), 'section:cat-a:bundles');
  assert.equal(makeSectionCollapseKey('cat-a', 'ungrouped'), 'section:cat-a:ungrouped');
  assert.equal(makeSectionCollapseKey('cat-a', 'group', 'grp-a1'), 'section:cat-a:group:grp-a1');
  assert.equal(makeComboCollapseKey('combo-1'), 'combo:combo-1');
});

console.log(`\nAll ${passed} launcher grouping unit tests passed.`);
