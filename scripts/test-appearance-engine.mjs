import assert from 'node:assert/strict';
import {
  AMBIENT_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
} from '../src/types/settings.ts';
import {
  APPEARANCE_BOUNDS,
  normalizeAppearanceSettings,
  isWallpaperActive,
  resolveBackdropSurfaceVars,
  resolveEffectiveTheme,
} from '../src/utils/appearanceEngine.ts';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('default settings use celestial-mist preset with subtle motion, stage scope and dark themeMode', () => {
  assert.equal(DEFAULT_APPEARANCE_SETTINGS.themeMode, 'dark');
  assert.equal(DEFAULT_APPEARANCE_SETTINGS.type, 'preset');
  assert.equal(DEFAULT_APPEARANCE_SETTINGS.presetId, 'celestial-mist');
  assert.equal(DEFAULT_APPEARANCE_SETTINGS.motion, 'subtle');
  assert.equal(DEFAULT_APPEARANCE_SETTINGS.scope, 'stage');
  assert.ok(AMBIENT_PRESETS.length >= 4);
});

test('legacy fluid settings migrate seamlessly to default ambient preset', () => {
  const migrated = normalizeAppearanceSettings({
    scope: 'stage',
    type: 'fluid',
    imageUrl: '',
    opacity: 0.35,
    blur: 24,
    overlayDarkness: 0.30,
  });
  assert.equal(migrated.type, 'preset');
  assert.equal(migrated.presetId, 'celestial-mist');
  assert.equal(migrated.motion, 'subtle');
  assert.equal(isWallpaperActive(migrated), false);
});

test('corrupt and out-of-range values self-heal and respect readability floor', () => {
  const healed = normalizeAppearanceSettings({
    themeMode: 'neon-invalid',
    scope: 'invalid-scope',
    type: 'unknown-type',
    presetId: 'nonexistent-preset',
    motion: 'hyper',
    imageUrl: 12345,
    opacity: -5,
    blur: 999,
    overlayDarkness: 0,
  });
  assert.equal(healed.themeMode, 'dark');
  assert.equal(healed.scope, 'stage');
  assert.equal(healed.type, 'preset');
  assert.equal(healed.presetId, 'celestial-mist');
  assert.equal(healed.motion, 'subtle');
  assert.equal(healed.imageUrl, '');
  assert.equal(healed.opacity, APPEARANCE_BOUNDS.minOpacity);
  assert.equal(healed.blur, APPEARANCE_BOUNDS.maxBlur);
  assert.equal(healed.overlayDarkness, APPEARANCE_BOUNDS.minDarkness);
});

test('null or primitive inputs fall back cleanly to defaults', () => {
  assert.deepEqual(normalizeAppearanceSettings(null), DEFAULT_APPEARANCE_SETTINGS);
  assert.deepEqual(normalizeAppearanceSettings('bad'), DEFAULT_APPEARANCE_SETTINGS);
});

test('wallpaper active detection distinguishes populated image sources from blank urls', () => {
  const withUrl = normalizeAppearanceSettings({
    type: 'image_url',
    imageUrl: ' https://example.com/bg.webp ',
  });
  assert.equal(withUrl.imageUrl, 'https://example.com/bg.webp');
  assert.equal(isWallpaperActive(withUrl), true);

  const blankUpload = normalizeAppearanceSettings({
    type: 'image_upload',
    imageUrl: '   ',
  });
  assert.equal(isWallpaperActive(blankUpload), false);
});

test('resolveBackdropSurfaceVars maps stage vs window scope and motion intensity deterministically', () => {
  const stageVars = resolveBackdropSurfaceVars({
    ...DEFAULT_APPEARANCE_SETTINGS,
    scope: 'stage',
    motion: 'subtle',
  });
  assert.equal(stageVars['--stage-surface-bg'], 'transparent');
  assert.equal(stageVars['--sidebar-surface-bg'], 'var(--color-canvas-sidebar)');
  assert.equal(stageVars['--sidebar-surface-blur'], '0px');
  assert.equal(stageVars['--ambient-motion-opacity'], '1');

  const windowVars = resolveBackdropSurfaceVars({
    ...DEFAULT_APPEARANCE_SETTINGS,
    scope: 'window',
    motion: 'vivid',
  });
  assert.equal(windowVars['--stage-surface-bg'], 'transparent');
  assert.ok(windowVars['--sidebar-surface-bg'].startsWith('rgba('));
  assert.equal(windowVars['--sidebar-surface-blur'], '16px');
  assert.equal(windowVars['--ambient-motion-opacity'], '1.35');

  const offVars = resolveBackdropSurfaceVars({
    ...DEFAULT_APPEARANCE_SETTINGS,
    motion: 'off',
  });
  assert.equal(offVars['--ambient-motion-opacity'], '0.82');

  const lightWindowVars = resolveBackdropSurfaceVars(
    { ...DEFAULT_APPEARANCE_SETTINGS, scope: 'window' },
    'light'
  );
  assert.equal(lightWindowVars['--sidebar-surface-bg'], 'rgba(246, 248, 251, 0.78)');
});

test('resolveEffectiveTheme resolves dark, light and system modes deterministically', () => {
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
});

console.log(`ALL_PASSED (${passed} tests)`);
