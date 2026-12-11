export type BackgroundScope = 'window' | 'stage';
export type BackgroundType = 'preset' | 'fluid' | 'image_upload' | 'image_url';
export type WorkbenchThemeMode = 'dark' | 'light' | 'system';
export type EffectiveTheme = 'dark' | 'light';
export type AmbientPresetId =
  | 'celestial-mist'
  | 'star-grid'
  | 'arctic-aurora'
  | 'obsidian-still';
export type MotionIntensity = 'off' | 'subtle' | 'vivid';

export const THEME_MODE_OPTIONS: readonly {
  id: WorkbenchThemeMode;
  label: string;
}[] = [
  { id: 'dark', label: '深色' },
  { id: 'light', label: '浅色' },
  { id: 'system', label: '跟随系统' },
];

export interface AmbientPresetSpec {
  readonly id: AmbientPresetId;
  readonly label: string;
  readonly supportsMotion: boolean;
  readonly previewStyle: string;
  readonly lightPreviewStyle: string;
  readonly accentDot: string;
}

/**
 * L1 Declarative Catalog of Restrained Obsidian Ambient Presets.
 * Adding or reordering presets requires zero edits to L2 engine logic.
 */
export const AMBIENT_PRESETS: readonly AmbientPresetSpec[] = [
  {
    id: 'celestial-mist',
    label: '天枢星雾',
    supportsMotion: true,
    previewStyle:
      'radial-gradient(circle at 76% 24%, rgba(74, 158, 245, 0.42) 0%, transparent 56%), radial-gradient(circle at 22% 80%, rgba(44, 148, 174, 0.34) 0%, transparent 58%), linear-gradient(155deg, #12171e 0%, #1a222d 100%)',
    lightPreviewStyle:
      'radial-gradient(circle at 76% 24%, rgba(59, 149, 235, 0.24) 0%, transparent 56%), radial-gradient(circle at 22% 80%, rgba(36, 154, 180, 0.18) 0%, transparent 58%), linear-gradient(155deg, #f3f7fc 0%, #e7eff9 100%)',
    accentDot: '#58aef9',
  },
  {
    id: 'star-grid',
    label: '星轨微格',
    supportsMotion: true,
    previewStyle:
      'radial-gradient(rgba(196, 222, 248, 0.24) 1px, transparent 1px), radial-gradient(circle at 50% 35%, rgba(72, 152, 236, 0.26) 0%, transparent 60%), linear-gradient(180deg, #13181f 0%, #192029 100%)',
    lightPreviewStyle:
      'radial-gradient(rgba(58, 114, 178, 0.22) 1px, transparent 1px), radial-gradient(circle at 50% 35%, rgba(59, 149, 235, 0.16) 0%, transparent 60%), linear-gradient(180deg, #f6f8fb 0%, #ecf1f7 100%)',
    accentDot: '#74c0fc',
  },
  {
    id: 'arctic-aurora',
    label: '暗曜极光',
    supportsMotion: true,
    previewStyle:
      'linear-gradient(125deg, rgba(46, 174, 152, 0.34) 0%, rgba(56, 134, 224, 0.30) 48%, rgba(20, 26, 34, 0.92) 86%), #13181e',
    lightPreviewStyle:
      'linear-gradient(125deg, rgba(40, 172, 148, 0.22) 0%, rgba(59, 149, 235, 0.20) 48%, rgba(242, 246, 252, 0.95) 86%), #f4f7fb',
    accentDot: '#4cc3a8',
  },
  {
    id: 'obsidian-still',
    label: '静谧石墨',
    supportsMotion: false,
    previewStyle:
      'radial-gradient(ellipse 90% 50% at 50% 0%, rgba(120, 176, 236, 0.14) 0%, transparent 72%), linear-gradient(180deg, #191e24 0%, #14181d 100%)',
    lightPreviewStyle:
      'radial-gradient(ellipse 90% 50% at 50% 0%, rgba(59, 149, 235, 0.10) 0%, transparent 72%), linear-gradient(180deg, #f8fafc 0%, #eef2f6 100%)',
    accentDot: '#7e8a98',
  },
];

export interface AppearanceSettings {
  themeMode: WorkbenchThemeMode;
  scope: BackgroundScope;
  type: BackgroundType;
  presetId: AmbientPresetId;
  motion: MotionIntensity;
  imageUrl: string;
  opacity: number;         // 0.15 ~ 0.90 (surface veil translucency)
  blur: number;            // 0 ~ 24 (wallpaper blur px)
  overlayDarkness: number; // 0.25 ~ 0.85 (safe readability floor)
}

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  themeMode: 'dark',
  scope: 'stage',
  type: 'preset',
  presetId: 'celestial-mist',
  motion: 'subtle',
  imageUrl: '',
  opacity: 0.40,
  blur: 10,
  overlayDarkness: 0.48,
};
