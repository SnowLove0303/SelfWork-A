import React from 'react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import { ModuleId, ModuleItem } from '../types/workbench.ts';
import appIcon from '../assets/app-icon.png';
import { XuanshuModuleIcon } from './ui/XuanshuIcons.tsx';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  width?: number;
  isResizing?: boolean;
  isSettingsOpen?: boolean;
  localApiRunning?: boolean;
  onOpenSettings?: () => void;
}

export const MODULES: ModuleItem[] = [
  { id: 'launcher', name: '快速启动', shortDesc: '本地应用调度', iconName: 'Rocket', category: 'workspace' },
  { id: 'tasks', name: '待办清单', shortDesc: '任务管理', iconName: 'CheckSquare', category: 'workspace' },
  { id: 'mindmap', name: '思维导图', shortDesc: '灵感脑图构思', iconName: 'GitFork', category: 'workspace' },
  { id: 'docs', name: '文档表格', shortDesc: '知识库与多维表', iconName: 'FileText', category: 'workspace' },
  { id: 'compare', name: '多栏阅览', shortDesc: '跨格式并排对照', iconName: 'Columns2', category: 'knowledge' },
];

/**
 * 品牌图标（「玄枢」天枢星仪透明超椭圆原生图标）
 */
export const BrandLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className = '' }) => (
  <div
    style={{ width: size, height: size }}
    className={`relative shrink-0 flex items-center justify-center ${className}`}
  >
    <img src={appIcon} alt="玄枢" className="h-full w-full object-contain select-none pointer-events-none" />
  </div>
);

export const MODULE_ACCENTS: Record<
  ModuleId,
  {
    dot: string;
    pillActive: string;
  }
> = {
  launcher: {
    dot: 'bg-brand-primary',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
  tasks: {
    dot: 'bg-intent-success',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
  mindmap: {
    dot: 'bg-intent-violet',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
  docs: {
    dot: 'bg-intent-warning',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
  compare: {
    dot: 'bg-brand-sky',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  width = 162,
  isResizing = false,
  isSettingsOpen = false,
  localApiRunning = false,
  onOpenSettings,
}) => {
  return (
    <aside
      style={{ width: collapsed ? 54 : width }}
      className={`relative z-10 flex flex-col vk-sidebar-surface vk-seam-r select-none overflow-x-hidden shrink-0 ${
        isResizing ? '' : 'transition-[width] duration-200 ease-out'
      }`}
    >
      {/* 顶部控制行：严格对齐各模块 h-header 水平基线 */}
      <div className="flex h-header items-center vk-header-bar border-b border-border-subtle px-2.5 overflow-hidden box-border shrink-0">
        {collapsed ? (
          <div className="w-full flex items-center justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="展开侧边栏"
              aria-label="展开侧边栏"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="w-full flex items-center justify-between min-w-0 pl-1">
            <span className="text-ui-115 font-medium text-fg-muted tracking-wide truncate">
              工作区
            </span>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="收起侧边栏"
              aria-label="收起侧边栏"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* 主模块导航列表（去廉价彩框盒：静息冷银灰精工符号 + 激活双色宝石渐变发光） */}
      <nav className="flex-1 space-y-1 p-2 overflow-y-auto overflow-x-hidden">
        {MODULES.map((mod) => {
          const isActive = activeModule === mod.id;
          const accent = MODULE_ACCENTS[mod.id];
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              title={collapsed ? mod.name : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={`group relative flex w-full h-9 items-center rounded-panel text-ui transition-all overflow-hidden ${
                collapsed ? 'justify-center px-0 gap-0' : 'px-2.5 gap-2.5'
              } ${
                isActive
                  ? accent.pillActive
                  : 'border border-transparent text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <XuanshuModuleIcon
                moduleId={mod.id}
                tone={isActive ? 'accent' : 'muted'}
                className="w-icon-18 h-icon-18 shrink-0 transition-transform duration-150 group-hover:scale-[1.05]"
              />
              <span
                className={`truncate text-left transition-opacity duration-150 ${
                  collapsed
                    ? 'opacity-0 max-w-0 pointer-events-none'
                    : 'opacity-100 flex-1 min-w-0'
                }`}
              >
                {mod.name}
              </span>
            </button>
          );
        })}
      </nav>

      {/* 底部独立全局设置入口（严格位于 <nav> 之外，保持四大模块导航索引纯净） */}
      {onOpenSettings && (
        <div className="p-2 border-t border-border-subtle shrink-0">
          <button
            type="button"
            data-testid="sidebar-settings-btn"
            data-settings-trigger="true"
            aria-expanded={isSettingsOpen}
            onClick={onOpenSettings}
            title={collapsed ? '设置 (Ctrl+,)' : '系统设置：外观背景、MCP 接入与常规 (Ctrl+,)'}
            className={`group relative flex w-full h-8 items-center rounded-track text-ui-md transition-all overflow-hidden cursor-pointer ${
              collapsed ? 'justify-center px-0 gap-0' : 'px-2.5 gap-2.5'
            } ${
              isSettingsOpen
                ? 'vk-seg-active text-fg-primary font-medium'
                : 'border border-transparent text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
            }`}
          >
            <span className="relative flex items-center justify-center shrink-0">
              <Settings
                className={`w-4 h-4 shrink-0 transition-colors ${
                  isSettingsOpen ? 'text-brand-sky' : 'text-fg-muted group-hover:text-fg-secondary'
                }`}
              />
              {localApiRunning && collapsed && (
                <span
                  title="本地 MCP API 在线"
                  className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400"
                />
              )}
            </span>
            <span
              className={`truncate text-left transition-opacity duration-150 ${
                collapsed
                  ? 'opacity-0 max-w-0 pointer-events-none'
                  : 'opacity-100 flex-1 min-w-0'
              }`}
            >
              设置
            </span>
            {localApiRunning && !collapsed && (
              <span
                title="本地 MCP API 在线"
                className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
              />
            )}
          </button>
        </div>
      )}
    </aside>
  );
};
