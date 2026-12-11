/**
 * L2 Pure Appearance Engine: Settings Normalization, Readability Clamping & Surface Token Mapper.
 *
 * Strictly side-effect-free for core normalization & CSS token computation:
 * - Zero SQLite/React dependencies in core pure functions.
 * - Preset validity is derived dynamically from the L1 `AMBIENT_PRESETS` catalog.
 */

import {
  AMBIENT_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
  type AmbientPresetId,
  type AppearanceSettings,
  type BackgroundScope,
  type BackgroundType,
  type EffectiveTheme,
  type MotionIntensity,
  type WorkbenchThemeMode,
} from '../types/settings.ts';

export const APPEARANCE_BOUNDS = {
  minOpacity: 0.15,
  maxOpacity: 0.90,
  minBlur: 0,
  maxBlur: 24,
  minDarkness: 0.25,
  maxDarkness: 0.85,
} as const;

const VALID_THEME_MODES: ReadonlySet<WorkbenchThemeMode> = new Set(['dark', 'light', 'system']);
const VALID_SCOPES: ReadonlySet<BackgroundScope> = new Set(['window', 'stage']);
const VALID_TYPES: ReadonlySet<BackgroundType> = new Set([
  'preset',
  'fluid',
  'image_upload',
  'image_url',
]);
const VALID_MOTIONS: ReadonlySet<MotionIntensity> = new Set(['off', 'subtle', 'vivid']);

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(max, Math.max(min, num)) * 100) / 100;
}

function isValidPresetId(id: unknown): id is AmbientPresetId {
  return typeof id === 'string' && AMBIENT_PRESETS.some((p) => p.id === id);
}

/**
 * Normalizes raw/legacy persisted appearance settings into a strictly valid,
 * readability-safe `AppearanceSettings` contract.
 *
 * - Migrates legacy `type: 'fluid'` seamlessly to `type: 'preset'` using `presetId` (default `celestial-mist`).
 * - Enforces WCAG readability safety bounds (`overlayDarkness >= 0.25`, `blur <= 24`).
 */
export function normalizeAppearanceSettings(raw: unknown): AppearanceSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_APPEARANCE_SETTINGS };
  }

  const input = raw as Record<string, unknown>;
  const themeMode: WorkbenchThemeMode = VALID_THEME_MODES.has(
    input.themeMode as WorkbenchThemeMode
  )
    ? (input.themeMode as WorkbenchThemeMode)
    : DEFAULT_APPEARANCE_SETTINGS.themeMode;

  const scope: BackgroundScope = VALID_SCOPES.has(input.scope as BackgroundScope)
    ? (input.scope as BackgroundScope)
    : DEFAULT_APPEARANCE_SETTINGS.scope;

  const rawType = VALID_TYPES.has(input.type as BackgroundType)
    ? (input.type as BackgroundType)
    : DEFAULT_APPEARANCE_SETTINGS.type;

  const imageUrl = typeof input.imageUrl === 'string' ? input.imageUrl.trim() : '';
  const type: BackgroundType = rawType === 'fluid' ? 'preset' : rawType;

  const presetId: AmbientPresetId = isValidPresetId(input.presetId)
    ? input.presetId
    : DEFAULT_APPEARANCE_SETTINGS.presetId;

  const motion: MotionIntensity = VALID_MOTIONS.has(input.motion as MotionIntensity)
    ? (input.motion as MotionIntensity)
    : DEFAULT_APPEARANCE_SETTINGS.motion;

  const opacity = clampNumber(
    input.opacity,
    DEFAULT_APPEARANCE_SETTINGS.opacity,
    APPEARANCE_BOUNDS.minOpacity,
    APPEARANCE_BOUNDS.maxOpacity
  );
  const blur = Math.round(
    clampNumber(
      input.blur,
      DEFAULT_APPEARANCE_SETTINGS.blur,
      APPEARANCE_BOUNDS.minBlur,
      APPEARANCE_BOUNDS.maxBlur
    )
  );
  const overlayDarkness = clampNumber(
    input.overlayDarkness,
    DEFAULT_APPEARANCE_SETTINGS.overlayDarkness,
    APPEARANCE_BOUNDS.minDarkness,
    APPEARANCE_BOUNDS.maxDarkness
  );

  return {
    themeMode,
    scope,
    type,
    presetId,
    motion,
    imageUrl,
    opacity,
    blur,
    overlayDarkness,
  };
}

/**
 * Pure L2 resolver mapping user themeMode + OS color-scheme signal to a concrete 'dark' | 'light' token.
 */
export function resolveEffectiveTheme(
  themeMode: WorkbenchThemeMode,
  systemPrefersDark: boolean
): EffectiveTheme {
  if (themeMode === 'light') return 'light';
  if (themeMode === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

/**
 * Returns true when an active custom wallpaper (upload or URL) has a non-empty image source.
 */
export function isWallpaperActive(settings: AppearanceSettings): boolean {
  return (
    (settings.type === 'image_upload' || settings.type === 'image_url') &&
    settings.imageUrl.trim().length > 0
  );
}

/**
 * Computes L1 CSS custom property overrides driving stage & sidebar translucency
 * cleanly from a single source of truth without scattering backdrop conditionals in views.
 */
export function resolveBackdropSurfaceVars(
  settings: AppearanceSettings,
  effectiveTheme: EffectiveTheme = 'dark'
): Record<string, string> {
  const isWindowScope = settings.scope === 'window';
  const motionOpacity =
    settings.motion === 'vivid' ? '1.35' : settings.motion === 'off' ? '0.82' : '1';
  const translucentSidebarBg =
    effectiveTheme === 'light'
      ? 'rgba(246, 248, 251, 0.78)'
      : 'rgba(20, 24, 30, 0.72)';

  return {
    '--stage-surface-bg': 'transparent',
    '--sidebar-surface-bg': isWindowScope
      ? translucentSidebarBg
      : 'var(--color-canvas-sidebar)',
    '--sidebar-surface-blur': isWindowScope ? '16px' : '0px',
    '--ambient-motion-opacity': motionOpacity,
  };
}

/**
 * Browser-side helper: downscales and compresses a local uploaded image file
 * so multi-megabyte 4K photos fit safely within localStorage + SQLite budgets (< ~300 KB).
 */
export function compressImageFileToDataUrl(
  file: File,
  maxLongestEdge = 1920
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('请选择有效的图片文件 (PNG / JPG / WebP)'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (srcW <= 0 || srcH <= 0) {
          reject(new Error('图片尺寸无效'));
          return;
        }
        const scale = Math.min(1, maxLongestEdge / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('无法创建图片处理画布'));
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let encoded = canvas.toDataURL('image/webp', 0.84);
        if (!encoded.startsWith('data:image/webp')) {
          encoded = canvas.toDataURL('image/jpeg', 0.86);
        }
        resolve(encoded);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('图片压缩失败'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('图片解码失败，请尝试其他图片格式'));
    };
    img.src = objectUrl;
  });
}
