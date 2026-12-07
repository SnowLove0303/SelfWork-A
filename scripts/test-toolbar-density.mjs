import assert from 'node:assert/strict';
import {
  resolveToolbarDensity,
  computeElasticSlotWidth,
} from '../src/utils/toolbarDensity.ts';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

const THREE_TIER_POLICY = [
  { mode: 'comfortable', minWidth: 900 },
  { mode: 'compact', minWidth: 640 },
];

test('unmeasured width (0, negative, NaN) resolves safely to widest tier or explicit default', () => {
  assert.equal(resolveToolbarDensity(0, THREE_TIER_POLICY, 'tight'), 'comfortable');
  assert.equal(resolveToolbarDensity(-10, THREE_TIER_POLICY, 'tight'), 'comfortable');
  assert.equal(resolveToolbarDensity(Number.NaN, THREE_TIER_POLICY, 'tight'), 'comfortable');
  assert.equal(
    resolveToolbarDensity(0, THREE_TIER_POLICY, 'tight', 'compact'),
    'compact'
  );
  assert.equal(resolveToolbarDensity(0, [], 'tight'), 'tight');
});

test('exact threshold boundaries match comfortable / compact / tight monotonically', () => {
  assert.equal(resolveToolbarDensity(1240, THREE_TIER_POLICY, 'tight'), 'comfortable');
  assert.equal(resolveToolbarDensity(900, THREE_TIER_POLICY, 'tight'), 'comfortable');
  assert.equal(resolveToolbarDensity(899, THREE_TIER_POLICY, 'tight'), 'compact');
  assert.equal(resolveToolbarDensity(758, THREE_TIER_POLICY, 'tight'), 'compact');
  assert.equal(resolveToolbarDensity(640, THREE_TIER_POLICY, 'tight'), 'compact');
  assert.equal(resolveToolbarDensity(639, THREE_TIER_POLICY, 'tight'), 'tight');
  assert.equal(resolveToolbarDensity(460, THREE_TIER_POLICY, 'tight'), 'tight');
});

test('tier resolution is independent of caller array ordering', () => {
  const unsorted = [
    { mode: 'compact', minWidth: 640 },
    { mode: 'spacious', minWidth: 1200 },
    { mode: 'comfortable', minWidth: 900 },
  ];
  assert.equal(resolveToolbarDensity(1280, unsorted, 'tight'), 'spacious');
  assert.equal(resolveToolbarDensity(960, unsorted, 'tight'), 'comfortable');
  assert.equal(resolveToolbarDensity(700, unsorted, 'tight'), 'compact');
  assert.equal(resolveToolbarDensity(500, unsorted, 'tight'), 'tight');
});

test('schema-swap blind test: orthogonal 2-tier split-panel policy works with zero engine edits', () => {
  const splitPolicy = [{ mode: 'comfortable', minWidth: 460 }];
  assert.equal(resolveToolbarDensity(520, splitPolicy, 'compact'), 'comfortable');
  assert.equal(resolveToolbarDensity(460, splitPolicy, 'compact'), 'comfortable');
  assert.equal(resolveToolbarDensity(459, splitPolicy, 'compact'), 'compact');
  assert.equal(resolveToolbarDensity(340, splitPolicy, 'compact'), 'compact');
});

test('computeElasticSlotWidth clamps smoothly across min, mid, max, and unmeasured widths', () => {
  assert.equal(computeElasticSlotWidth(0, 620, 112, 168), 168);
  assert.equal(computeElasticSlotWidth(Number.NaN, 620, 112, 168), 168);
  assert.equal(computeElasticSlotWidth(900, 620, 112, 168), 168);
  assert.equal(computeElasticSlotWidth(758, 620, 112, 168), 138);
  assert.equal(computeElasticSlotWidth(680, 620, 112, 168), 112);
  assert.equal(computeElasticSlotWidth(460, 400, 96, 136), 96);
});

test('computeElasticSlotWidth handles inverted bounds defensively', () => {
  assert.equal(computeElasticSlotWidth(800, 500, 160, 100), 160);
});

test('monotonicity invariant holds across full 320px..1920px sweep', () => {
  const rank = { tight: 0, compact: 1, comfortable: 2 };
  let prevRank = -1;
  let prevSlot = -1;
  for (let w = 320; w <= 1920; w += 8) {
    const mode = resolveToolbarDensity(w, THREE_TIER_POLICY, 'tight');
    assert.ok(rank[mode] >= prevRank, `Non-monotonic mode at width ${w}`);
    prevRank = rank[mode];

    const slot = computeElasticSlotWidth(w, 620, 96, 176);
    assert.ok(slot >= 96 && slot <= 176, `Slot out of bounds at width ${w}: ${slot}`);
    assert.ok(slot >= prevSlot, `Non-monotonic slot at width ${w}`);
    prevSlot = slot;
  }
});

console.log(`ALL_PASSED (${passed} tests)`);
