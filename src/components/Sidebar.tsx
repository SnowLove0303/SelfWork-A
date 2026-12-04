import React from 'react';
import {
  Rocket,
  CheckSquare,
  GitFork,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { ModuleId, ModuleItem } from '../types/workbench.ts';
import appIcon from '../assets/app-icon.png';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export const MODULES: ModuleItem[] = [
  { id: 'launcher', name: '快速启动', shortDesc: '本地应用调度', iconName: 'Rocket', category: 'workspace' },
  { id: 'tasks', name: '待办清单', shortDesc: '任务管理', iconName: 'CheckSquare', category: 'workspace' },
  { id: 'mindmap', name: '思维导图', shortDesc: '灵感脑图构思', iconName: 'GitFork', category: 'workspace' },
  { id: 'docs', name: '文档表格', shortDesc: '知识库与多维表', iconName: 'FileText', category: 'workspace' },
];

/**
 * 品牌图标 (克制桌面徽标，移除多余重投影)
 */
export const BrandLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className = '' }) => (
  <div
    style={{ width: size, height: size }}
    className={`relative shrink-0 overflow-hidden rounded-[4px] border border-border-default flex items-center justify-center ${className}`}
  >
    <img src={appIcon} alt="SW工作台" className="h-full w-full object-cover select-none pointer-events-none" />
  </div>
);

const renderIcon = (name: string, className: string): React.JSX.Element => {
  switch (name) {
    case 'Rocket': return <Rocket className={className} />;
    case 'CheckSquare': return <CheckSquare className={className} />;
    case 'GitFork': return <GitFork className={className} />;
    case 'FileText': return <FileText className={className} />;
    default: return <Rocket className={className} />;
  }
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
}) => {
  return (
    <aside
      className={`relative z-10 flex flex-col bg-canvas-sidebar border-r border-border-default transition-[width] duration-200 ease-out select-none overflow-x-hidden shrink-0 ${
        collapsed ? 'w-[50px]' : 'w-[156px]'
      }`}
    >
      {/* 顶部控制行：严格对齐各模块 h-[49px] 水平基线 */}
      <div className="flex h-[49px] items-center border-b border-border-subtle px-2.5 overflow-hidden box-border shrink-0">
        {collapsed ? (
          <div className="w-full flex items-center justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              title="展开侧边栏"
              aria-label="展开侧边栏"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="w-full flex items-center justify-between min-w-0 pl-1">
            <span className="text-[11px] font-medium text-fg-muted tracking-wide truncate">
              工作区
            </span>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="收起侧边栏"
              aria-label="收起侧边栏"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* 主模块导航列表 (Xmind VanaKit 静谧中性激活块) */}
      <nav className="flex-1 space-y-1 p-2 overflow-y-auto overflow-x-hidden">
        {MODULES.map((mod) => {
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              title={collapsed ? mod.name : undefined}
              aria-current={isActive ? 'page' : undefined}
              className={`group relative flex w-full h-8 items-center rounded-[6px] px-2 text-[12.5px] transition-colors overflow-hidden ${
                collapsed ? 'justify-center gap-0' : 'gap-2.5'
              } ${
                isActive
                  ? 'bg-mist-active text-fg-primary font-medium'
                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              {isActive && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r-full bg-brand-primary" />
              )}
              <span
                className={`shrink-0 transition-colors ${
                  isActive ? 'text-brand-primary' : 'text-fg-muted group-hover:text-fg-secondary'
                }`}
              >
                {renderIcon(mod.iconName, 'h-4 w-4')}
              </span>
              <span
                className={`truncate transition-all duration-150 ${
                  collapsed
                    ? 'opacity-0 max-w-0 pointer-events-none'
                    : 'opacity-100 max-w-[100px]'
                }`}
              >
                {mod.name}
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
