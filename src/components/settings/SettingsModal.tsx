import React, { useEffect } from 'react';
import { Bot, Palette, Settings, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import type { AppearanceSettings, EffectiveTheme } from '../../types/settings.ts';
import type { WorkbenchKernelStatus } from '../../types/workbench.ts';
import type { LocalApiStatusInfo } from '../../services/db.ts';
import { Dialog, DialogContent } from '../ui/Dialog.tsx';
import {
  SETTINGS_NAV_SECTIONS,
  resolveSettingsSectionId,
  type SettingsNavIconKey,
  type SettingsSectionId,
} from './settingsCatalog.ts';
import { AppearanceSettingsSection } from './AppearanceSettingsSection.tsx';
import { AiSettingsSection } from './AiSettingsSection.tsx';
import { McpSettingsSection } from './McpSettingsSection.tsx';
import { GeneralSettingsSection } from './GeneralSettingsSection.tsx';

interface SettingsModalProps {
  isOpen: boolean;
  activeSection: SettingsSectionId;
  onSelectSection: (section: SettingsSectionId) => void;
  onClose: () => void;
  appearanceSettings: AppearanceSettings;
  effectiveTheme?: EffectiveTheme;
  onUpdateAppearance: (next: AppearanceSettings) => void;
  kernelStatus: WorkbenchKernelStatus;
  localApiRunning: boolean;
  onLocalApiStatusChange?: (status: LocalApiStatusInfo) => void;
  onGenerateCapabilityGraphMap: () => void;
}

function renderNavIcon(iconKey: SettingsNavIconKey, isActive: boolean): React.JSX.Element {
  const cls = `w-4 h-4 shrink-0 transition-colors ${
    isActive ? 'text-brand-sky' : 'text-fg-muted group-hover:text-fg-secondary'
  }`;
  switch (iconKey) {
    case 'palette':
      return <Palette className={cls} />;
    case 'sparkles':
      return <Sparkles className={cls} />;
    case 'bot':
      return <Bot className={cls} />;
    case 'sliders':
      return <SlidersHorizontal className={cls} />;
  }
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  activeSection,
  onSelectSection,
  onClose,
  appearanceSettings,
  effectiveTheme = 'dark',
  onUpdateAppearance,
  kernelStatus,
  localApiRunning,
  onLocalApiStatusChange,
  onGenerateCapabilityGraphMap,
}) => {
  // 捕获阶段优先拦截 Escape，防止底层导图选区或编辑态同时响应
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const resolvedId =
    resolveSettingsSectionId(activeSection, SETTINGS_NAV_SECTIONS) ?? 'appearance';
  const currentMeta =
    SETTINGS_NAV_SECTIONS.find((s) => s.id === resolvedId) ?? SETTINGS_NAV_SECTIONS[0];

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        data-testid="global-settings-modal"
        ariaTitle="系统设置"
        hideCloseButton
        className="max-w-settings-max h-[min(600px,84vh)] rounded-dialog border border-border-default shadow-vk-4 overflow-hidden flex min-w-0 p-0"
      >
        {/* 弹窗内独立左侧导航栏 */}
        <aside
          data-testid="settings-modal-nav"
          className="w-modal-nav shrink-0 border-r border-border-subtle bg-canvas-sidebar/90 flex flex-col overflow-hidden"
        >
          <div className="h-12 px-4 border-b border-border-subtle flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Settings className="w-4 h-4 text-brand-sky shrink-0" />
              <span className="text-ui font-semibold text-fg-primary truncate">设置</span>
            </div>
            <span className="text-ui-2xs font-mono text-fg-muted">Ctrl+,</span>
          </div>

          <nav className="flex-1 p-2 space-y-1 overflow-y-auto overflow-x-hidden">
            {SETTINGS_NAV_SECTIONS.map((section) => {
              const isActive = section.id === resolvedId;
              return (
                <button
                  key={section.id}
                  type="button"
                  data-testid={`settings-nav-${section.id}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onSelectSection(section.id)}
                  className={`group w-full h-9 px-2.5 rounded-panel flex items-center gap-2.5 text-ui-md transition-all cursor-pointer ${
                    isActive
                      ? 'vk-seg-active text-fg-primary font-medium'
                      : 'border border-transparent text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                  }`}
                >
                  {renderNavIcon(section.iconKey, isActive)}
                  <span className="truncate flex-1 text-left">{section.label}</span>
                  {section.id === 'mcp' && localApiRunning && (
                    <span
                      title="本地 HTTP 桥接服务在线"
                      className="w-1.5 h-1.5 rounded-full bg-intent-success shrink-0"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* 右侧独立滚动内容区 */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-canvas-default/95">
          <div className="h-12 px-5 border-b border-border-subtle flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h2 className="text-ui-135 font-semibold text-fg-primary truncate">
                {currentMeta.label}
              </h2>
              <p className="text-ui-xs text-fg-muted truncate">{currentMeta.shortDesc}</p>
            </div>
            <button
              type="button"
              data-testid="settings-modal-close-btn"
              onClick={onClose}
              title="关闭 (Esc)"
              aria-label="关闭设置弹窗"
              className="w-7 h-7 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden p-5 min-w-0">
            {resolvedId === 'appearance' && (
              <AppearanceSettingsSection
                settings={appearanceSettings}
                effectiveTheme={effectiveTheme}
                onChange={onUpdateAppearance}
              />
            )}
            {resolvedId === 'ai' && <AiSettingsSection />}
            {resolvedId === 'mcp' && (
              <McpSettingsSection
                onStatusLoaded={onLocalApiStatusChange}
                onGenerateCapabilityGraphMap={() => {
                  onClose();
                  onGenerateCapabilityGraphMap();
                }}
              />
            )}
            {resolvedId === 'general' && (
              <GeneralSettingsSection kernelStatus={kernelStatus} />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
