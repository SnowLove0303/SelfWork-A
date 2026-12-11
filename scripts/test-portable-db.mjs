import assert from 'node:assert/strict';
import {
  mergeKeyedCollections,
  classifyDatabaseCompatibility,
  selectCacheKeysForReset,
  formatStorageBytes,
} from '../src/utils/portableDbEngine.ts';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('mergeKeyedCollections performs idempotent timestamp-aware union across MindMap & Doc records', () => {
  const primary = [
    { id: 'doc-1', title: 'Local Map', updatedAt: 1000 },
    { id: 'doc-shared', title: 'Old Shared', updatedAt: 2000 },
  ];
  const incoming = [
    { id: 'doc-shared', title: 'Newer Shared', updatedAt: 3500 },
    { id: 'doc-2', title: 'Remote Map', updatedAt: 1500 },
  ];

  const mergedOnce = mergeKeyedCollections(primary, incoming, true);
  assert.equal(mergedOnce.length, 3);
  assert.equal(mergedOnce.find((d) => d.id === 'doc-shared')?.title, 'Newer Shared');
  assert.equal(mergedOnce.find((d) => d.id === 'doc-2')?.title, 'Remote Map');

  // Idempotency invariant
  const mergedTwice = mergeKeyedCollections(mergedOnce, incoming, true);
  assert.deepEqual(mergedTwice, mergedOnce);
});

test('Schema-Swap Blind Test: custom orthogonal telemetry schema merges with zero engine edits', () => {
  const deviceA = [
    { id: 'sensor-01', updatedAt: 500, zone: 'North', calibrated: false },
    { id: 'sensor-02', updatedAt: 900, zone: 'East', calibrated: true },
  ];
  const deviceB = [
    { id: 'sensor-01', updatedAt: 800, zone: 'North-Calibrated', calibrated: true },
    { id: 'sensor-03', updatedAt: 300, zone: 'West', calibrated: true },
  ];

  const merged = mergeKeyedCollections(deviceA, deviceB, true);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((s) => s.id === 'sensor-01')?.zone, 'North-Calibrated');
  assert.equal(merged.find((s) => s.id === 'sensor-02')?.calibrated, true);
  assert.equal(merged.find((s) => s.id === 'sensor-03')?.zone, 'West');
});

test('classifyDatabaseCompatibility handles valid, legacy-upgrade, future-too-new, and invalid files', () => {
  assert.equal(
    classifyDatabaseCompatibility({
      isValidSqlite: false,
      schemaVersion: 0,
      supportedSchemaVersion: 2,
      isActive: false,
    }).statusKind,
    'invalid',
  );
  const legacy = classifyDatabaseCompatibility({
    isValidSqlite: true,
    schemaVersion: 0,
    supportedSchemaVersion: 2,
    isActive: false,
  });
  assert.equal(legacy.statusKind, 'upgrade');
  assert.equal(legacy.canImport, true);
  assert.equal(legacy.canSwitch, true);
  assert.equal(legacy.schemaVersion, 0);

  const tooNew = classifyDatabaseCompatibility({
    isValidSqlite: true,
    schemaVersion: 99,
    supportedSchemaVersion: 2,
    isActive: false,
  });
  assert.equal(tooNew.statusKind, 'too_new');
  assert.equal(tooNew.canImport, false);
  assert.equal(tooNew.canSwitch, false);
  assert.equal(tooNew.schemaVersion, 99);

  const activeCurrent = classifyDatabaseCompatibility({
    isValidSqlite: true,
    schemaVersion: 2,
    supportedSchemaVersion: 2,
    isActive: true,
  });
  assert.equal(activeCurrent.statusKind, 'ready');
  assert.equal(activeCurrent.canImport, false);
  assert.equal(activeCurrent.canSwitch, false);
});

test('selectCacheKeysForReset matches arbitrary L1 key/prefix schemas without leaking unrelated keys', () => {
  const existing = [
    'app_a_items',
    'app_a_block_1',
    'app_a_block_2',
    'unrelated_browser_pref',
  ];
  const keys = selectCacheKeysForReset(existing, ['app_a_items'], ['app_a_block_']);
  assert.deepEqual(keys.sort(), ['app_a_block_1', 'app_a_block_2', 'app_a_items']);
  assert.equal(formatStorageBytes(0), '0 B');
  assert.equal(formatStorageBytes(1536), '1.5 KB');
});

console.log(`ALL_PORTABLE_DB_TESTS_PASSED (${passed} tests)`);
