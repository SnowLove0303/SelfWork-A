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
  width?: number;
  isResizing?: boolean;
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

export const MODULE_ACCENTS: Record<
  ModuleId,
  {
    iconIdle: string;
    iconActive: string;
    dot: string;
    pillActive: string;
  }
> = {
  launcher: {
    iconIdle: 'bg-[#3b95eb]/10 text-[#6cbaff]/80 border-[#53a8f8]/20 group-hover:bg-[#3b95eb]/18 group-hover:text-[#7cc4ff]',
    iconActive: 'bg-gradient-to-b from-[#459ff4]/30 to-[#2b7fd0]/22 text-[#82c6ff] border-[#6bb8ff]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]',
    dot: 'bg-[#53a8f8]',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
  tasks: {
    iconIdle: 'bg-[#3fb97d]/10 text-[#66d49e]/80 border-[#4cc38a]/20 group-hover:bg-[#3fb97d]/18 group-hover:text-[#7ae0ae]',
    iconActive: 'bg-gradient-to-b from-[#47c488]/30 to-[#2e9964]/22 text-[#7ce2b0] border-[#62d49c]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]',
    dot: 'bg-[#4cc38a]',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
  mindmap: {
    iconIdle: 'bg-[#8c78f5]/10 text-[#b5a7ff]/80 border-[#9d8bfa]/20 group-hover:bg-[#8c78f5]/18 group-hover:text-[#c4b8ff]',
    iconActive: 'bg-gradient-to-b from-[#9c89fa]/30 to-[#7561db]/22 text-[#c8bdff] border-[#b0a2ff]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]',
    dot: 'bg-[#9d8bfa]',
    pillActive: 'vk-seg-active text-fg-primary font-medium',
  },
  docs: {
    iconIdle: 'bg-[#e59234]/10 text-[#f4b362]/80 border-[#eb9e42]/20 group-hover:bg-[#e59234]/18 group-hover:text-[#f8c179]',
    iconActive: 'bg-gradient-to-b from-[#ef9e3f]/30 to-[#c97b22]/22 text-[#f9c47f] border-[#f4b362]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]',
    dot: 'bg-[#eb9e42]',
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
}) => {
  return (
    <aside
      style={{ width: collapsed ? 54 : width }}
      className={`relative z-10 flex flex-col bg-canvas-sidebar vk-seam-r select-none overflow-x-hidden shrink-0 ${
        isResizing ? '' : 'transition-[width] duration-200 ease-out'
      }`}
    >
      {/* 顶部控制行：严格对齐各模块 h-[49px] 水平基线 */}
      <div className="flex h-[49px] items-center vk-header-bar border-b border-border-subtle px-2.5 overflow-hidden box-border shrink-0">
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
            <span className="text-[11.5px] font-semibold text-fg-muted tracking-wide truncate">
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

      {/* 主模块导航列表 (精工全边框顶光激活胶囊 + 四模块宝石语义色徽章，无单侧装饰条) */}
      <nav className="flex-1 space-y-1.5 p-2 overflow-y-auto overflow-x-hidden">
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
              className={`group relative flex w-full h-9 items-center rounded-[8px] px-1.5 text-[12.5px] transition-all overflow-hidden ${
                collapsed ? 'justify-center gap-0' : 'gap-2.5'
              } ${
                isActive
                  ? accent.pillActive
                  : 'border border-transparent text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-[6px] border flex items-center justify-center shrink-0 transition-all ${
                  isActive ? accent.iconActive : accent.iconIdle
                }`}
              >
                {renderIcon(mod.iconName, 'h-3.5 w-3.5')}
              </span>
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
    </aside>
  );
};
