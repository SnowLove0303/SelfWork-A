import React from 'react';
import { PanelLeft } from 'lucide-react';
import { ModuleId, WorkbenchKernelStatus } from '../types/workbench.ts';
import { MODULES } from './Sidebar.tsx';

interface HeaderProps {
  activeModule: ModuleId;
  kernelStatus: WorkbenchKernelStatus;
  onRefreshKernel: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeModule,
  kernelStatus,
  onRefreshKernel,
  sidebarCollapsed,
  onToggleSidebar,
}) => {
  const currentMod = MODULES.find((m) => m.id === activeModule) || MODULES[0];

  return (
    <header className="flex h-11 w-full items-center justify-between bg-canvas-default/35 backdrop-blur-xl border-b border-border-default px-4 select-none box-border">
      {/* 左侧：折叠展开按钮 + 当前模块标题与副标 */}
      <div className="flex items-center gap-2.5 min-w-0">
        {sidebarCollapsed && onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            title="展开侧边栏"
            className="flex h-6 w-6 items-center justify-center rounded border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/[0.16] text-fg-muted hover:text-fg-primary tactile-btn transition-colors mr-0.5"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
        )}
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-xs font-semibold text-fg-primary tracking-tight font-mono whitespace-nowrap">
            {currentMod.name}
          </h1>
          <span className="text-ui-2xs text-fg-muted/40 font-mono hidden sm:inline select-none">
            ·
          </span>
          <span className="text-ui-xs text-fg-muted/60 font-mono hidden sm:inline truncate max-w-crumb select-none">
            {currentMod.shortDesc}
          </span>
        </div>
      </div>

      {/* 右侧：状态探测胶囊 */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onRefreshKernel}
          title="点击重新探测连接状态"
          className="flex items-center gap-1.5 rounded-full border border-border-default bg-mist-hover hover:bg-mist-active hover:border-border-emphasis px-2.5 py-0.5 text-ui-xs font-mono text-fg-muted hover:text-fg-secondary tactile-pill transition-colors shrink-0"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full transition-colors ${
              kernelStatus.status === 'ready'
                ? 'bg-intent-success'
                : kernelStatus.status === 'fallback_web'
                ? 'bg-intent-warning'
                : 'bg-intent-danger'
            }`}
          />
          <span>{kernelStatus.status === 'ready' ? 'Desktop' : 'Web Preview'}</span>
        </button>
      </div>
    </header>
  );
};
