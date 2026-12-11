import React from 'react';
import { ChevronDown, Plus, Edit2, Trash2, Check, X } from 'lucide-react';

export interface CollapsibleSectionHeaderProps {
  title: string;
  count: number;
  isCollapsed: boolean;
  onToggle: () => void;
  runningCount?: number;
  icon?: React.ComponentType<{ className?: string }>;
  isCustomGroup?: boolean;
  isSelectMode?: boolean;
  isRenaming?: boolean;
  renameValue?: string;
  onRenameValueChange?: (value: string) => void;
  onStartRename?: () => void;
  onConfirmRename?: () => void;
  onCancelRename?: () => void;
  onAddItemToGroup?: () => void;
  onDeleteGroup?: () => void;
}

/**
 * 统一无框柔深可折叠区块头（适用于内置分区与自定义二级子分组，零冗余边框）
 */
export const CollapsibleSectionHeader: React.FC<CollapsibleSectionHeaderProps> = ({
  title,
  count,
  isCollapsed,
  onToggle,
  runningCount = 0,
  icon: Icon,
  isCustomGroup = false,
  isSelectMode = false,
  isRenaming = false,
  renameValue = '',
  onRenameValueChange,
  onStartRename,
  onConfirmRename,
  onCancelRename,
  onAddItemToGroup,
  onDeleteGroup,
}) => {
  return (
    <div className="group/sec flex items-center justify-between gap-2 min-h-ctrl-xs">
      {isRenaming ? (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            autoFocus
            value={renameValue}
            onChange={(e) => onRenameValueChange?.(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onConfirmRename?.();
              if (e.key === 'Escape') onCancelRename?.();
            }}
            onBlur={() => onConfirmRename?.()}
            placeholder="分组名称..."
            className="h-6 w-44 px-2 rounded-item vk-input text-xs"
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onConfirmRename?.()}
            title="确认重命名"
            className="p-1 rounded-item text-brand-primary hover:bg-mist-hover transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onCancelRename?.()}
            title="取消"
            className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!isCollapsed}
          title={isCollapsed ? `展开「${title}」` : `折叠「${title}」`}
          className="flex items-center gap-1.5 min-w-0 py-0.5 px-1.5 -ml-1.5 rounded-control text-left hover:bg-mist-hover transition-colors cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 text-fg-muted group-hover/sec:text-fg-secondary shrink-0 transition-transform duration-150 ${
              isCollapsed ? '-rotate-90' : 'rotate-0'
            }`}
          />
          {Icon && <Icon className="w-3.5 h-3.5 text-fg-muted shrink-0" />}
          <span className="text-xs font-semibold text-fg-secondary group-hover/sec:text-fg-primary truncate transition-colors">
            {title}
          </span>
          <span className="text-ui-115 tabular-nums text-fg-muted shrink-0">
            ({count})
          </span>
          {isCollapsed && runningCount > 0 && (
            <span
              className="inline-flex items-center gap-1 ml-1 text-ui-xs font-medium tabular-nums text-intent-success-fg shrink-0"
              title={`${runningCount} 项运行中`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-intent-success" />
              <span>{runningCount}</span>
            </span>
          )}
        </button>
      )}

      {isCustomGroup && !isSelectMode && !isRenaming && (
        <div className="flex items-center gap-0.5 opacity-0 group-hover/sec:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
          {onAddItemToGroup && (
            <button
              type="button"
              onClick={onAddItemToGroup}
              title="新建启动项到此分组"
              className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
          {onStartRename && (
            <button
              type="button"
              onClick={onStartRename}
              title="重命名分组"
              className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Edit2 className="w-3 h-3" />
            </button>
          )}
          {onDeleteGroup && (
            <button
              type="button"
              onClick={onDeleteGroup}
              title="解散分组（保留启动项）"
              className="p-1 rounded-item text-fg-muted hover:text-intent-danger-fg hover:bg-intent-danger-bg transition-colors"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
