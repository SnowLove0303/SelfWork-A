import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  RotateCcw,
  Upload,
  Check,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Link2,
} from 'lucide-react';
import {
  AMBIENT_PRESETS,
  DEFAULT_APPEARANCE_SETTINGS,
  type AmbientPresetId,
  type AppearanceSettings,
  type BackgroundScope,
  type MotionIntensity,
} from '../types/settings.ts';
import {
  APPEARANCE_BOUNDS,
  compressImageFileToDataUrl,
  isWallpaperActive,
} from '../utils/appearanceEngine.ts';

interface AppearanceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppearanceSettings;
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

export const AppearanceDrawer: React.FC<AppearanceDrawerProps> = ({
  isOpen,
  onClose,
  settings,
  onChange,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(isWallpaperActive(settings) ? 'wallpaper' : 'preset');
    setUrlDraft(settings.type === 'image_url' ? settings.imageUrl : '');
    setErrorMessage(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('[data-appearance-trigger="true"]')) return;
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentPreset = AMBIENT_PRESETS.find((p) => p.id === settings.presetId) || AMBIENT_PRESETS[0];
  const hasWallpaper = isWallpaperActive(settings);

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
    <div
      ref={panelRef}
      role="dialog"
      aria-label="外观背景设置"
      className="fixed bottom-3.5 right-4 z-50 w-[312px] rounded-[12px] vk-surface-modal overflow-hidden select-none animate-view-fade"
    >
      {/* 顶栏 */}
      <div className="h-10 px-3.5 flex items-center justify-between border-b border-border-subtle">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#6cbaff] shrink-0" />
          <h3 className="text-[12.5px] font-semibold text-fg-primary tracking-tight">
            外观背景
          </h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            title="恢复默认"
            className="flex items-center gap-1 h-6 px-2 rounded-[5px] text-[11px] vk-btn-ghost cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>重置</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭 (Esc)"
            aria-label="关闭外观面板"
            className="w-6 h-6 rounded-[5px] flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 主体：实时无遮挡预览控制区 */}
      <div className="p-3.5 space-y-3.5">
        {/* 模式分段切换 */}
        <div className="grid grid-cols-2 gap-1 vk-track p-0.5 rounded-[8px]">
          <button
            type="button"
            onClick={() => {
              setActiveTab('preset');
              if (settings.type !== 'preset') {
                onChange({ ...settings, type: 'preset' });
              }
            }}
            className={`flex items-center justify-center gap-1.5 h-7 rounded-[6px] text-xs font-medium transition-all cursor-pointer ${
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
                  type: settings.imageUrl.startsWith('data:image/') ? 'image_upload' : 'image_url',
                });
              }
            }}
            className={`flex items-center justify-center gap-1.5 h-7 rounded-[6px] text-xs font-medium transition-all cursor-pointer ${
              activeTab === 'wallpaper'
                ? 'vk-seg-active text-fg-primary'
                : 'text-fg-muted hover:text-fg-primary'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            <span>自定义壁纸</span>
          </button>
        </div>

        {activeTab === 'preset' ? (
          <div className="space-y-3">
            {/* 2x2 精工氛围预设卡片 */}
            <div className="grid grid-cols-2 gap-2">
              {AMBIENT_PRESETS.map((preset) => {
                const isSelected = !hasWallpaper && settings.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`group relative rounded-[9px] overflow-hidden border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#6cbaff]/60 ring-1 ring-[#6cbaff]/35'
                        : 'border-white/[0.07] hover:border-white/[0.16]'
                    }`}
                  >
                    <div
                      style={{
                        background: preset.previewStyle,
                        backgroundSize: preset.id === 'star-grid' ? '10px 10px, 100% 100%, 100% 100%' : undefined,
                      }}
                      className="h-12 w-full relative"
                    >
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#3b95eb]/85 text-white flex items-center justify-center shadow-sm">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="px-2.5 py-1.5 bg-[#1b2028] flex items-center gap-1.5">
                      <span
                        style={{ backgroundColor: preset.accentDot }}
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                      />
                      <span
                        className={`text-[11.5px] truncate ${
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-fg-secondary shrink-0">动效强度</span>
              <div
                title={currentPreset.supportsMotion ? undefined : '当前预设为纯静态样式'}
                className={`grid grid-cols-3 gap-0.5 vk-track p-0.5 rounded-[7px] w-[164px] ${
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
                      className={`h-6 rounded-[5px] text-[11px] font-medium transition-all cursor-pointer ${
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
          <div className="space-y-3">
            {/* 本地选图 / 拖拽上传槽 */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleFileUpload(file);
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
                if (file) handleFileUpload(file);
              }}
              className={`relative rounded-[9px] border overflow-hidden transition-colors ${
                isDraggingFile
                  ? 'border-[#6cbaff] bg-[#3b95eb]/10'
                  : 'border-white/[0.08] bg-canvas-inset/80'
              }`}
            >
              {hasWallpaper ? (
                <div className="relative h-24 w-full group">
                  <img
                    src={settings.imageUrl}
                    alt="当前壁纸"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-7 px-2.5 rounded-[6px] text-xs font-medium vk-btn cursor-pointer"
                    >
                      更换
                    </button>
                    <button
                      type="button"
                      onClick={handleClearWallpaper}
                      title="移除壁纸"
                      className="h-7 w-7 rounded-[6px] flex items-center justify-center bg-[#e95454]/20 hover:bg-[#e95454]/35 text-[#f8a0a0] border border-[#e95454]/30 cursor-pointer"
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
                  className="w-full h-24 flex flex-col items-center justify-center gap-1.5 text-fg-muted hover:text-fg-primary hover:bg-white/[0.025] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4 text-[#6cbaff]" />
                  <span className="text-xs font-medium">
                    {isProcessingImage ? '处理中...' : '选择或拖入本地图片'}
                  </span>
                </button>
              )}
            </div>

            {/* 远程图片链接行 */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyUrl();
                  }}
                  placeholder="图片链接 URL..."
                  className="w-full h-7 pl-8 pr-2 rounded-[6px] vk-input text-xs"
                />
              </div>
              <button
                type="button"
                disabled={!urlDraft.trim()}
                onClick={handleApplyUrl}
                className="h-7 px-2.5 rounded-[6px] text-xs font-medium vk-btn-primary shrink-0 cursor-pointer"
              >
                应用
              </button>
            </div>

            {errorMessage && (
              <div className="text-[11px] text-[#f29999] px-1">{errorMessage}</div>
            )}

            {/* 暗化遮罩深度 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-fg-secondary">暗化遮罩</span>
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

            {/* 背景高斯模糊 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-fg-secondary">背景模糊</span>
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
        )}

        {/* 通用作用范围 */}
        <div className="pt-2.5 border-t border-border-subtle flex items-center justify-between gap-2">
          <span className="text-[11.5px] text-fg-secondary shrink-0">作用范围</span>
          <div className="grid grid-cols-2 gap-0.5 vk-track p-0.5 rounded-[7px] w-[164px]">
            {SCOPE_OPTIONS.map((opt) => {
              const active = settings.scope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...settings, scope: opt.id })}
                  className={`h-6 rounded-[5px] text-[11px] font-medium transition-all cursor-pointer ${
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
    </div>
  );
};
