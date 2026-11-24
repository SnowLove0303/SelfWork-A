import React, { useEffect, useRef } from 'react';
import {
  CornerDownRight,
  Plus,
  Copy,
  Edit3,
  ArrowUp,
  ArrowDown,
  ChevronsDownUp,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { MindMapNode } from '../../types/mindmap.ts';

interface MindMapContextMenuProps {
  x: number;
  y: number;
  node: MindMapNode;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onAddChild: () => void;
  onAddSibling: () => void;
  onDuplicate: () => void;
  onRename: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onToggleCollapse: () => void;
  onResetStyle: () => void;
  onDelete: () => void;
  onClose: () => void;
}

interface MenuItemProps {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({
  icon,
  label,
  shortcut,
  disabled = false,
  danger = false,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] rounded transition-colors ${
      disabled
        ? 'opacity-30 cursor-not-allowed text-slate-500'
        : danger
        ? 'text-rose-300 hover:bg-rose-500/15'
        : 'text-slate-200 hover:bg-white/10'
    }`}
  >
    <span className="flex items-center gap-2">
      {icon}
      <span>{label}</span>
    </span>
    {shortcut && (
      <span className="text-[9px] font-mono text-slate-500">{shortcut}</span>
    )}
  </button>
);

export const MindMapContextMenu: React.FC<MindMapContextMenuProps> = ({
  x,
  y,
  node,
  canMoveUp,
  canMoveDown,
  onAddChild,
  onAddSibling,
  onDuplicate,
  onRename,
  onMoveUp,
  onMoveDown,
  onToggleCollapse,
  onResetStyle,
  onDelete,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const isRoot = Boolean(node.isRoot);
  const hasChildren = Boolean(node.children && node.children.length > 0);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const clampedX = Math.max(8, Math.min(x, window.innerWidth - 196));
  const clampedY = Math.max(8, Math.min(y, window.innerHeight - 300));

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      style={{ left: `${clampedX}px`, top: `${clampedY}px` }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 w-44 p-1 rounded-lg border border-white/15 bg-slate-900/95 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.6)] select-none"
    >
      <MenuItem
        icon={<CornerDownRight className="w-3.5 h-3.5 text-sky-400" />}
        label="子分支"
        shortcut="Tab"
        onClick={() => run(onAddChild)}
      />
      <MenuItem
        icon={<Plus className="w-3.5 h-3.5" />}
        label="同级"
        shortcut="Enter"
        disabled={isRoot}
        onClick={() => run(onAddSibling)}
      />
      <MenuItem
        icon={<Edit3 className="w-3.5 h-3.5" />}
        label="重命名"
        shortcut="F2"
        onClick={() => run(onRename)}
      />
      <MenuItem
        icon={<Copy className="w-3.5 h-3.5" />}
        label="复制分支"
        shortcut="Ctrl+D"
        disabled={isRoot}
        onClick={() => run(onDuplicate)}
      />

      <div className="my-1 h-px bg-white/10" />

      <MenuItem
        icon={<ArrowUp className="w-3.5 h-3.5" />}
        label="上移"
        disabled={isRoot || !canMoveUp}
        onClick={() => run(onMoveUp)}
      />
      <MenuItem
        icon={<ArrowDown className="w-3.5 h-3.5" />}
        label="下移"
        disabled={isRoot || !canMoveDown}
        onClick={() => run(onMoveDown)}
      />
      <MenuItem
        icon={<ChevronsDownUp className="w-3.5 h-3.5" />}
        label={node.collapsed ? '展开子树' : '折叠子树'}
        disabled={isRoot || !hasChildren}
        onClick={() => run(onToggleCollapse)}
      />

      <div className="my-1 h-px bg-white/10" />

      <MenuItem
        icon={<RotateCcw className="w-3.5 h-3.5" />}
        label="重置样式"
        onClick={() => run(onResetStyle)}
      />
      <MenuItem
        icon={<Trash2 className="w-3.5 h-3.5" />}
        label="删除"
        shortcut="Del"
        disabled={isRoot}
        danger
        onClick={() => run(onDelete)}
      />
    </div>
  );
};
