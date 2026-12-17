import assert from 'node:assert/strict';
import {
  SETTINGS_NAV_SECTIONS,
  resolveSettingsSectionId,
} from '../src/components/settings/settingsCatalog.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('default settings catalog contains appearance, ai, mcp, and general with unique IDs', () => {
  const ids = SETTINGS_NAV_SECTIONS.map((s) => s.id);
  assert.deepEqual(ids, ['appearance', 'ai', 'mcp', 'general']);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of SETTINGS_NAV_SECTIONS) {
    assert.ok(s.label.trim().length > 0);
    assert.ok(s.shortDesc.trim().length > 0);
  }
});

test('resolveSettingsSectionId resolves valid IDs and safely falls back on invalid/blank input', () => {
  assert.equal(resolveSettingsSectionId('mcp', SETTINGS_NAV_SECTIONS), 'mcp');
  assert.equal(resolveSettingsSectionId('  general  ', SETTINGS_NAV_SECTIONS), 'general');
  assert.equal(resolveSettingsSectionId('nonexistent', SETTINGS_NAV_SECTIONS), 'appearance');
  assert.equal(resolveSettingsSectionId('', SETTINGS_NAV_SECTIONS), 'appearance');
  assert.equal(resolveSettingsSectionId(undefined, SETTINGS_NAV_SECTIONS), 'appearance');
  assert.equal(resolveSettingsSectionId('mcp', []), null);
});

test('schema-swap blind test: orthogonal 2-section custom catalog works with zero engine edits', () => {
  const customCatalog = [
    { id: 'shortcuts', label: '快捷键' },
    { id: 'backup', label: '备份恢复' },
  ];
  assert.equal(resolveSettingsSectionId('backup', customCatalog), 'backup');
  assert.equal(resolveSettingsSectionId('appearance', customCatalog), 'shortcuts');
});

console.log(`ALL_PASSED (${passed} tests)`);
