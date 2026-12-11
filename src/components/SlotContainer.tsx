import React from 'react';
import { ModuleId } from '../types/workbench.ts';
import { AppearanceSettings, type EffectiveTheme } from '../types/settings.ts';
import { AmbientBackdrop } from './ui/AmbientBackdrop.tsx';
import { LauncherDashboard } from './LauncherDashboard.tsx';
import { TasksView } from './TasksView.tsx';
import { MindMapView } from './MindMapView.tsx';
import { DocsView } from './DocsView.tsx';
import { CompareView } from './CompareView.tsx';
import type { SendToCompareDetail } from '../services/compareSyncBridge.ts';

interface SlotContainerProps {
  activeModule: ModuleId;
  settings: AppearanceSettings;
  effectiveTheme?: EffectiveTheme;
  isGlobalSettingsOpen?: boolean;
  pendingGraphGenSeq?: number;
  onConsumePendingGraphGen?: () => void;
  pendingComparePayload?: { seq: number; detail: SendToCompareDetail } | null;
  onConsumePendingCompare?: () => void;
}

export const SlotContainer: React.FC<SlotContainerProps> = ({
  activeModule,
  settings,
  effectiveTheme = 'dark',
  isGlobalSettingsOpen = false,
  pendingGraphGenSeq = 0,
  onConsumePendingGraphGen,
  pendingComparePayload = null,
  onConsumePendingCompare,
}) => {
  return (
    <main className="flex-1 h-full w-full overflow-hidden box-border min-w-0 relative bg-transparent">
      {/* 当 scope === 'stage' 时，在主舞台底层渲染玄枢精工氛围预设或自定义壁纸 */}
      {settings.scope === 'stage' && (
        <AmbientBackdrop settings={settings} effectiveTheme={effectiveTheme} />
      )}

      {/* 内容展示区：子模块主舞台采用透明透光表面令牌，使底层氛围与壁纸自然透出 */}
      <div
        key={activeModule}
        className="animate-view-fade relative z-10 flex-1 flex flex-col h-full w-full overflow-hidden min-w-0"
      >
        {activeModule === 'launcher' ? (
          <LauncherDashboard />
        ) : activeModule === 'mindmap' ? (
          <MindMapView
            isGlobalSettingsOpen={isGlobalSettingsOpen}
            pendingGraphGenSeq={pendingGraphGenSeq}
            onConsumePendingGraphGen={onConsumePendingGraphGen}
          />
        ) : activeModule === 'docs' ? (
          <DocsView />
        ) : activeModule === 'compare' ? (
          <CompareView
            pendingSendPayload={pendingComparePayload}
            onConsumePendingSend={onConsumePendingCompare}
          />
        ) : (
          <TasksView />
        )}
      </div>
    </main>
  );
};
