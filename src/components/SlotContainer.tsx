import React from 'react';
import { ModuleId } from '../types/workbench.ts';
import { AppearanceSettings } from '../types/settings.ts';
import { LauncherDashboard } from './LauncherDashboard.tsx';
import { TasksView } from './TasksView.tsx';
import { MindMapView } from './MindMapView.tsx';
import { DocsView } from './DocsView.tsx';

interface SlotContainerProps {
  activeModule: ModuleId;
  settings: AppearanceSettings;
}

export const SlotContainer: React.FC<SlotContainerProps> = ({
  activeModule,
  settings,
}) => {
  const hasStageWallpaper =
    settings.scope === 'stage' && settings.type !== 'fluid' && Boolean(settings.imageUrl);
  const hasWindowWallpaper =
    settings.scope === 'window' && settings.type !== 'fluid' && Boolean(settings.imageUrl);

  return (
    <main className="flex-1 h-full w-full overflow-hidden box-border min-w-0 relative bg-canvas-default">
      {/* 无缝贴边主舞台：默认采用 Xmind 沉稳石墨表面 (#1f2326)，仅当用户显式配置图片壁纸时启用防眩磨砂层 */}
      <div
        style={
          hasWindowWallpaper
            ? {
                backgroundColor: `rgba(31, 35, 38, ${Math.max(0.75, settings.opacity)})`,
                backdropFilter: `blur(${Math.min(16, settings.blur)}px)`,
                WebkitBackdropFilter: `blur(${Math.min(16, settings.blur)}px)`,
              }
            : undefined
        }
        className="h-full w-full flex flex-col relative overflow-hidden box-border min-w-0"
      >
        {hasStageWallpaper && (
          <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
            <img
              src={settings.imageUrl}
              alt="主画板背景"
              className="h-full w-full object-cover"
            />
            <div
              style={{
                backgroundColor: `rgba(18, 20, 22, ${settings.overlayDarkness})`,
              }}
              className="absolute inset-0 transition-colors duration-150"
            />
          </div>
        )}

        {/* 内容展示区 */}
        <div
          key={activeModule}
          className="animate-view-fade relative z-10 flex-1 flex flex-col h-full w-full overflow-hidden min-w-0"
        >
          {activeModule === 'launcher' ? (
            <LauncherDashboard />
          ) : activeModule === 'mindmap' ? (
            <MindMapView />
          ) : activeModule === 'docs' ? (
            <DocsView />
          ) : (
            <TasksView />
          )}
        </div>
      </div>
    </main>
  );
};
