import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCcw,
  Upload,
  Check,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Link2,
  Monitor,
  Moon,
  Sun,
} from 'lucide-react';
import {
  AMBIENT_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
  THEME_MODE_OPTIONS,
  type AmbientPresetId,
  type AppearanceSettings,
  type BackgroundScope,
  type EffectiveTheme,
  type MotionIntensity,
} from '../../types/settings.ts';
import {
  APPEARANCE_BOUNDS,
  compressImageFileToDataUrl,
  isWallpaperActive,
} from '../../utils/appearanceEngine.ts';

interface AppearanceSettingsSectionProps {
  settings: AppearanceSettings;
  effectiveTheme?: EffectiveTheme;
  onChange: (next: AppearanceSettings) => void;
}

const MOTION_OPTIONS: readonly { id: MotionIntensity; label: string }[] = [
  { id: 'off', label: '关闭' },
  { id: 'subtle', label: '微动' },
  { id: 'vivid', label: '灵动' },
];

const SCOPE_OPTIONS: readonly { id: BackgroundScope; label: string }[] = [
  { id: 'stage', label: '仅主区' },
  { id: 'window', label: '全窗口' },
];

export const AppearanceSettingsSection: React.FC<AppearanceSettingsSectionProps> = ({
  settings,
  effectiveTheme = 'dark',
  onChange,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<'preset' | 'wallpaper'>(() =>
    isWallpaperActive(settings) ? 'wallpaper' : 'preset'
  );
  const [urlDraft, setUrlDraft] = useState<string>(
    settings.type === 'image_url' ? settings.imageUrl : ''
  );
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const hasWallpaper = isWallpaperActive(settings);
  const prevHasWallpaperRef = useRef(hasWallpaper);

  useEffect(() => {
    setUrlDraft(settings.type === 'image_url' ? settings.imageUrl : '');
  }, [settings.type, settings.imageUrl]);

  useEffect(() => {
    if (!prevHasWallpaperRef.current && hasWallpaper) {
      setActiveTab('wallpaper');
    }
    prevHasWallpaperRef.current = hasWallpaper;
  }, [hasWallpaper]);

  const currentPreset =
    AMBIENT_PRESETS.find((p) => p.id === settings.presetId) || AMBIENT_PRESETS[0];

  const handleSelectPreset = (presetId: AmbientPresetId) => {
    setErrorMessage(null);
    onChange({
      ...settings,
      type: 'preset',
      presetId,
    });
  };

  const handleFileUpload = async (file: File) => {
    setErrorMessage(null);
    setIsProcessingImage(true);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file);
      onChange({
        ...settings,
        type: 'image_upload',
        imageUrl: compressedDataUrl,
        overlayDarkness: Math.max(settings.overlayDarkness, 0.45),
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : '图片加载失败');
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('data:image/')) {
      setErrorMessage('请输入 http(s) 图片链接');
      return;
    }
    setErrorMessage(null);
    onChange({
      ...settings,
      type: 'image_url',
      imageUrl: trimmed,
      overlayDarkness: Math.max(settings.overlayDarkness, 0.45),
    });
  };

  const handleClearWallpaper = () => {
    setErrorMessage(null);
    setUrlDraft('');
    onChange({
      ...settings,
      type: 'preset',
      imageUrl: '',
    });
  };

  const handleReset = () => {
    setErrorMessage(null);
    setUrlDraft('');
    setActiveTab('preset');
    onChange({ ...DEFAULT_APPEARANCE_SETTINGS });
  };

  return (
    <div data-testid="settings-section-appearance" className="space-y-4">
      {/* 工作台主题模式切换 (深色默认 / 浅色 / 跟随系统) */}
      <div className="p-3.5 rounded-surface bg-canvas-inset/60 border border-border-subtle flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="text-xs font-medium text-fg-primary">工作台主题</div>
          <div className="text-ui-xs text-fg-muted mt-0.5">
            切换深色石墨或纸瓷浅色外观，支持跟随系统配色
          </div>
        </div>
        <div
          role="group"
          aria-label="工作台主题模式"
          className="grid grid-cols-3 gap-0.5 vk-track p-0.5 rounded-track w-56 shrink-0"
        >
          {THEME_MODE_OPTIONS.map((opt) => {
            const active = settings.themeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`settings-theme-${opt.id}`}
                aria-pressed={active}
                onClick={() => onChange({ ...settings, themeMode: opt.id })}
                className={`h-6 rounded-item text-ui-xs font-medium transition-all cursor-pointer flex items-center justify-center gap-1 ${
                  active
                    ? 'vk-seg-active text-fg-primary'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                {opt.id === 'dark' ? (
                  <Moon className="w-3 h-3 shrink-0" />
                ) : opt.id === 'light' ? (
                  <Sun className="w-3 h-3 shrink-0" />
                ) : (
                  <Monitor className="w-3 h-3 shrink-0" />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 顶部模式切换 + 恢复默认 */}
      <div className="flex items-center justify-between gap-3">
        <div className="grid grid-cols-2 gap-1 vk-track p-0.5 rounded-panel w-60">
          <button
            type="button"
            onClick={() => {
              setActiveTab('preset');
              if (settings.type !== 'preset') {
                onChange({ ...settings, type: 'preset' });
              }
            }}
            className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'preset'
                ? 'vk-seg-active text-fg-primary'
                : 'text-fg-muted hover:text-fg-primary'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>氛围预设</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('wallpaper');
              if (settings.imageUrl.trim()) {
                onChange({
                  ...settings,
                  type: settings.imageUrl.startsWith('data:image/')
                    ? 'image_upload'
                    : 'image_url',
                });
              }
            }}
            className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'wallpaper'
                ? 'vk-seg-active text-fg-primary'
                : 'text-fg-muted hover:text-fg-primary'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span>自定义壁纸</span>
          </button>
        </div>

        <button
          type="button"
          data-testid="settings-appearance-reset-btn"
          onClick={handleReset}
          title="恢复默认外观"
          className="flex items-center gap-1.5 h-7 px-2.5 rounded-control text-xs vk-btn-ghost cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>恢复默认</span>
        </button>
      </div>

      {activeTab === 'preset' ? (
        <div className="space-y-4">
          {/* 2x2 氛围预设卡片 */}
          <div className="grid grid-cols-2 gap-3">
            {AMBIENT_PRESETS.map((preset) => {
              const isSelected = !hasWallpaper && settings.presetId === preset.id;
              const swatchBg =
                effectiveTheme === 'light' ? preset.lightPreviewStyle : preset.previewStyle;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`settings-preset-${preset.id}`}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`group relative rounded-surface overflow-hidden border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-brand-primary/60 ring-1 ring-brand-primary/35'
                      : 'border-border-default hover:border-border-emphasis'
                  }`}
                >
                  <div
                    style={{
                      background: swatchBg,
                      backgroundSize:
                        preset.id === 'star-grid'
                          ? '10px 10px, 100% 100%, 100% 100%'
                          : undefined,
                    }}
                    className="h-16 w-full relative"
                  >
                    {isSelected && (
                      <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-brand-primary text-fg-on-brand flex items-center justify-center shadow-sm">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <div className="px-3 py-2 bg-canvas-elevated flex items-center gap-2 border-t border-border-subtle">
                    <span
                      style={{ backgroundColor: preset.accentDot }}
                      className="w-2 h-2 rounded-full shrink-0"
                    />
                    <span
                      className={`text-xs truncate ${
                        isSelected ? 'text-fg-primary font-medium' : 'text-fg-secondary'
                      }`}
                    >
                      {preset.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 动态效果强度 */}
          <div className="p-3.5 rounded-surface bg-canvas-inset/60 border border-border-subtle flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-fg-primary">动效强度</div>
              <div className="text-ui-xs text-fg-muted mt-0.5">
                控制氛围流光的呼吸速率与能耗占比
              </div>
            </div>
            <div
              title={currentPreset.supportsMotion ? undefined : '当前预设为纯静态样式'}
              className={`grid grid-cols-3 gap-0.5 vk-track p-0.5 rounded-track w-44 shrink-0 ${
                currentPreset.supportsMotion ? '' : 'opacity-45 pointer-events-none'
              }`}
            >
              {MOTION_OPTIONS.map((opt) => {
                const active = settings.motion === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!currentPreset.supportsMotion}
                    onClick={() => onChange({ ...settings, motion: opt.id })}
                    className={`h-6 rounded-item text-ui-xs font-medium transition-all cursor-pointer ${
                      active
                        ? 'vk-seg-active text-fg-primary'
                        : 'text-fg-muted hover:text-fg-primary'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleFileUpload(file);
              }
              e.target.value = '';
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFileUpload(file);
            }}
            className={`relative rounded-surface border overflow-hidden transition-colors ${
              isDraggingFile
                ? 'border-brand-primary bg-brand-subtle'
                : 'border-border-default bg-canvas-inset/80'
            }`}
          >
            {hasWallpaper ? (
              <div className="relative h-32 w-full group">
                <img
                  src={settings.imageUrl}
                  alt="当前壁纸"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-7 px-3 rounded-control text-xs font-medium vk-btn cursor-pointer"
                  >
                    更换图片
                  </button>
                  <button
                    type="button"
                    onClick={handleClearWallpaper}
                    title="移除壁纸"
                    className="h-7 w-7 rounded-control flex items-center justify-center bg-intent-danger-bg hover:bg-intent-danger/35 text-intent-danger-fg border border-intent-danger-border cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={isProcessingImage}
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-28 flex flex-col items-center justify-center gap-2 text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-5 h-5 text-brand-sky" />
                <span className="text-xs font-medium">
                  {isProcessingImage ? '正在压缩处理图片...' : '点击选择或拖入本地壁纸图片'}
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Link2 className="w-3.5 h-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleApplyUrl();
                }}
                placeholder="输入远程图片链接 http(s)://..."
                className="w-full h-8 pl-8 pr-2.5 rounded-track vk-input text-xs"
              />
            </div>
            <button
              type="button"
              disabled={!urlDraft.trim()}
              onClick={handleApplyUrl}
              className="h-8 px-3 rounded-track text-xs font-medium vk-btn-primary shrink-0 cursor-pointer"
            >
              应用链接
            </button>
          </div>

          {errorMessage && (
            <div className="text-ui-115 text-intent-danger-fg px-1">{errorMessage}</div>
          )}

          <div className="p-3.5 rounded-surface bg-canvas-inset/60 border border-border-subtle space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-fg-secondary">遮罩浓度</span>
                <span className="text-fg-muted tabular-nums">
                  {Math.round(settings.overlayDarkness * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={APPEARANCE_BOUNDS.minDarkness}
                max={APPEARANCE_BOUNDS.maxDarkness}
                step={0.01}
                value={settings.overlayDarkness}
                onChange={(e) =>
                  onChange({ ...settings, overlayDarkness: Number(e.target.value) })
                }
                className="glass-slider"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-fg-secondary">背景高斯模糊</span>
                <span className="text-fg-muted tabular-nums">{settings.blur}px</span>
              </div>
              <input
                type="range"
                min={APPEARANCE_BOUNDS.minBlur}
                max={APPEARANCE_BOUNDS.maxBlur}
                step={1}
                value={settings.blur}
                onChange={(e) => onChange({ ...settings, blur: Number(e.target.value) })}
                className="glass-slider"
              />
            </div>
          </div>
        </div>
      )}

      {/* 通用作用范围 */}
      <div className="p-3.5 rounded-surface bg-canvas-inset/60 border border-border-subtle flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-fg-primary">背景作用范围</div>
          <div className="text-ui-xs text-fg-muted mt-0.5">
            选择仅作用于右侧主舞台或覆盖全窗口（含侧边栏）
          </div>
        </div>
        <div className="grid grid-cols-2 gap-0.5 vk-track p-0.5 rounded-track w-44 shrink-0">
          {SCOPE_OPTIONS.map((opt) => {
            const active = settings.scope === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`settings-scope-${opt.id}`}
                onClick={() => onChange({ ...settings, scope: opt.id })}
                className={`h-6 rounded-item text-ui-xs font-medium transition-all cursor-pointer ${
                  active
                    ? 'vk-seg-active text-fg-primary'
                    : 'text-fg-muted hover:text-fg-primary'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
