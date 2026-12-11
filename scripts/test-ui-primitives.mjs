import assert from 'node:assert/strict';
import {
  SELECT_EMPTY_SENTINEL,
  encodeSelectValue,
  decodeSelectValue,
} from '../src/utils/selectValue.ts';
import { cn } from '../src/utils/cn.ts';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('select value codec preserves empty string bijectively without colliding with non-empty values', () => {
  const encodedEmpty = encodeSelectValue('');
  assert.equal(encodedEmpty, SELECT_EMPTY_SENTINEL);
  assert.notEqual(encodedEmpty, '');
  assert.equal(decodeSelectValue(encodedEmpty), '');

  const samples = ['part_private', 'cat_1', 'sheet-2', 'default'];
  for (const s of samples) {
    assert.equal(encodeSelectValue(s), s);
    assert.equal(decodeSelectValue(encodeSelectValue(s)), s);
  }
});

test('cn helper keeps custom font-size and text-color classes independent while resolving same-group conflicts', () => {
  const merged = cn('px-2 py-1 text-ui-sm', false && 'hidden', 'px-4 text-fg-primary');
  assert.equal(merged, 'py-1 text-ui-sm px-4 text-fg-primary');

  const overridden = cn('text-ui-sm text-fg-muted rounded-control', 'text-ui-xs text-fg-primary rounded-panel');
  assert.equal(overridden, 'text-ui-xs text-fg-primary rounded-panel');
});

console.log(`ALL_PASSED (${passed} tests)`);
