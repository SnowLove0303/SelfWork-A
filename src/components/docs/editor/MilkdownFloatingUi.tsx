/**
 * L4 Presentation: Floating selection toolbar (format + comment + Ask AI),
 * selection context menu (AI quick actions), and slash `/` command menu for MilkdownDocSurface.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Copy,
  Scissors,
  ClipboardPaste,
  CheckCheck,
  MessageSquarePlus,
  Sparkles,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Code2,
  Table as TableIcon,
  Minus,
  Pilcrow,
} from 'lucide-react';
import { DOCS_AI_QUICK_ACTIONS } from '../ai/docsAiCatalog.ts';
import type { DocEditorCommandId, DocMilkdownSlashItem } from './docEditorPolicies.ts';

export interface MilkdownSelectionBarProps {
  position: { top: number; left: number };
  readOnly: boolean;
  onFormat: (cmd: 'bold' | 'italic' | 'strike' | 'code') => void;
  onAddComment?: () => void;
  onAskAi?: () => void;
}

export const MilkdownSelectionBar: React.FC<MilkdownSelectionBarProps> = ({
  position,
  readOnly,
  onFormat,
  onAddComment,
  onAskAi,
}) => {
  return (
    <div
      data-testid="milkdown-floating-toolbar"
      style={{ top: `${position.top}px`, left: `${position.left}px` }}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 -translate-x-1/2 -translate-y-full vk-surface-popover rounded-control px-1 py-1 shadow-vk-3 flex items-center gap-0.5 select-none"
    >
      {!readOnly && (
        <>
          <button
            type="button"
            onClick={() => onFormat('bold')}
            title="加粗 (Ctrl+B)"
            aria-label="加粗"
            className="p-1.5 rounded hover:bg-white/10 text-fg-secondary hover:text-fg-primary transition-colors cursor-pointer"
          >
            <Bold size={13} />
          </button>
          <button
            type="button"
            onClick={() => onFormat('italic')}
            title="斜体 (Ctrl+I)"
            aria-label="斜体"
            className="p-1.5 rounded hover:bg-white/10 text-fg-secondary hover:text-fg-primary transition-colors cursor-pointer"
          >
            <Italic size={13} />
          </button>
          <button
            type="button"
            onClick={() => onFormat('strike')}
            title="删除线"
            aria-label="删除线"
            className="p-1.5 rounded hover:bg-white/10 text-fg-secondary hover:text-fg-primary transition-colors cursor-pointer"
          >
            <Strikethrough size={13} />
          </button>
          <button
            type="button"
            onClick={() => onFormat('code')}
            title="行内代码"
            aria-label="行内代码"
            className="p-1.5 rounded hover:bg-white/10 text-fg-secondary hover:text-fg-primary transition-colors cursor-pointer"
          >
            <Code size={13} />
          </button>
          <div className="w-px h-4 bg-border-default mx-0.5" />
        </>
      )}

      {onAddComment && (
        <button
          type="button"
          onClick={onAddComment}
          title="添加划词批注"
          aria-label="添加划词批注"
          className="p-1.5 rounded hover:bg-white/10 text-fg-secondary hover:text-fg-primary transition-colors cursor-pointer"
        >
          <MessageSquarePlus size={13} />
        </button>
      )}

      {onAskAi && (
        <button
          type="button"
          data-testid="floating-ai-btn"
          onClick={onAskAi}
          title="问 AI 处理选中内容"
          className="px-2 py-1 rounded flex items-center gap-1 text-ui-xs font-medium text-sky-300 hover:bg-sky-500/15 hover:text-sky-200 transition-colors cursor-pointer"
        >
          <Sparkles size={12} />
          <span>问 AI</span>
        </button>
      )}
    </div>
  );
};

export interface MilkdownSelectionContextMenuProps {
  x: number;
  y: number;
  readOnly?: boolean;
  onClose: () => void;
  onExecCommand?: (cmd: DocEditorCommandId) => void;
  onSelectAiAction: (actionId: string) => void;
  onOpenAi: () => void;
  onAddComment?: () => void;
}

export const MilkdownSelectionContextMenu: React.FC<MilkdownSelectionContextMenuProps> = ({
  x,
  y,
  readOnly = false,
  onClose,
  onExecCommand,
  onSelectAiAction,
  onOpenAi,
  onAddComment,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    const width = el?.offsetWidth || 252;
    const height = el?.offsetHeight || 340;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const left = Math.max(10, Math.min(x, vw - width - 10));
    const top = Math.max(10, Math.min(y, vh - height - 10));
    setCoords({ left: Math.round(left), top: Math.round(top) });
  }, [x, y]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  const selectionActions = DOCS_AI_QUICK_ACTIONS.filter(
    (a) => a.scope === 'selection' || a.scope === 'any'
  );

  const runCmd = (cmd: DocEditorCommandId) => {
    onExecCommand?.(cmd);
    onClose();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      data-testid="block-context-menu"
      onMouseDown={(e) => e.preventDefault()}
      style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
      className="fixed z-50 w-64 max-h-[calc(100vh-20px)] overflow-y-auto vk-surface-popover rounded-panel p-1.5 shadow-vk-3 select-none text-xs text-fg-primary"
    >
      {/* 1. 基础编辑与剪贴板快捷栏 */}
      {onExecCommand && (
        <div className="flex items-center justify-between gap-0.5 px-1 pb-1.5 mb-1 border-b border-border-subtle">
          <button
            type="button"
            data-testid="milkdown-ctx-copy"
            onClick={() => runCmd('copy')}
            title="复制 (Ctrl+C)"
            className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center gap-1 text-ui-xs text-fg-secondary hover:text-fg-primary cursor-pointer"
          >
            <Copy size={12} />
            <span>复制</span>
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                data-testid="milkdown-ctx-cut"
                onClick={() => runCmd('cut')}
                title="剪切 (Ctrl+X)"
                className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center gap-1 text-ui-xs text-fg-secondary hover:text-fg-primary cursor-pointer"
              >
                <Scissors size={12} />
                <span>剪切</span>
              </button>
              <button
                type="button"
                data-testid="milkdown-ctx-paste"
                onClick={() => runCmd('paste')}
                title="粘贴 (Ctrl+V)"
                className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center gap-1 text-ui-xs text-fg-secondary hover:text-fg-primary cursor-pointer"
              >
                <ClipboardPaste size={12} />
                <span>粘贴</span>
              </button>
            </>
          )}
          <button
            type="button"
            data-testid="milkdown-ctx-select-all"
            onClick={() => runCmd('selectAll')}
            title="全选整篇 (Ctrl+A)"
            className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center gap-1 text-ui-xs text-fg-secondary hover:text-fg-primary cursor-pointer"
          >
            <CheckCheck size={12} />
            <span>全选</span>
          </button>
        </div>
      )}

      {/* 2. 行内格式 & 块类型转换 */}
      {onExecCommand && !readOnly && (
        <div className="space-y-1 pb-1.5 mb-1 border-b border-border-subtle">
          <div className="flex items-center gap-0.5 px-1">
            <button
              type="button"
              data-testid="milkdown-ctx-bold"
              onClick={() => runCmd('bold')}
              title="加粗 (Ctrl+B)"
              className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center text-fg-secondary hover:text-fg-primary cursor-pointer"
            >
              <Bold size={13} />
            </button>
            <button
              type="button"
              data-testid="milkdown-ctx-italic"
              onClick={() => runCmd('italic')}
              title="斜体 (Ctrl+I)"
              className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center text-fg-secondary hover:text-fg-primary cursor-pointer"
            >
              <Italic size={13} />
            </button>
            <button
              type="button"
              data-testid="milkdown-ctx-strike"
              onClick={() => runCmd('strike')}
              title="删除线"
              className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center text-fg-secondary hover:text-fg-primary cursor-pointer"
            >
              <Strikethrough size={13} />
            </button>
            <button
              type="button"
              data-testid="milkdown-ctx-code"
              onClick={() => runCmd('code')}
              title="行内代码"
              className="flex-1 h-7 rounded-item hover:bg-white/10 flex items-center justify-center text-fg-secondary hover:text-fg-primary cursor-pointer"
            >
              <Code size={13} />
            </button>
          </div>
          <div className="grid grid-cols-5 gap-0.5 px-1">
            {(
              [
                { cmd: 'paragraph', label: '正文', icon: <Pilcrow size={11} /> },
                { cmd: 'h1', label: 'H1', icon: <Heading1 size={11} /> },
                { cmd: 'h2', label: 'H2', icon: <Heading2 size={11} /> },
                { cmd: 'h3', label: 'H3', icon: <Heading3 size={11} /> },
                { cmd: 'bullet', label: '列表', icon: <List size={11} /> },
                { cmd: 'numbered', label: '编号', icon: <ListOrdered size={11} /> },
                { cmd: 'todo', label: '待办', icon: <CheckSquare size={11} /> },
                { cmd: 'quote', label: '引用', icon: <Quote size={11} /> },
                { cmd: 'codeBlock', label: '代码', icon: <Code2 size={11} /> },
                { cmd: 'table', label: '表格', icon: <TableIcon size={11} /> },
              ] as Array<{ cmd: DocEditorCommandId; label: string; icon: React.ReactNode }>
            ).map((item) => (
              <button
                key={item.cmd}
                type="button"
                data-testid={`milkdown-ctx-block-${item.cmd}`}
                onClick={() => runCmd(item.cmd)}
                title={`转为${item.label}`}
                className="h-6 rounded-item hover:bg-white/10 flex items-center justify-center text-fg-muted hover:text-fg-primary cursor-pointer"
              >
                {item.icon}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. AI 快捷处理 */}
      <button
        type="button"
        data-testid="block-ctx-ai-open"
        onClick={() => {
          onOpenAi();
          onClose();
        }}
        className="w-full text-left px-2 py-1.5 rounded-item hover:bg-white/10 flex items-center gap-2 text-sky-300 cursor-pointer font-medium"
      >
        <Sparkles size={13} />
        <span>问 AI 处理选区</span>
      </button>
      <div className="grid grid-cols-2 gap-0.5 mt-0.5 px-0.5">
        {selectionActions.map((action) => (
          <button
            key={action.id}
            type="button"
            data-testid={`block-ctx-ai-${action.id}`}
            onClick={() => {
              onSelectAiAction(action.id);
              onClose();
            }}
            className="text-left px-2 py-1 rounded-item hover:bg-white/10 flex items-center justify-between text-ui-xs text-fg-secondary hover:text-fg-primary cursor-pointer truncate"
          >
            <span className="truncate">{action.label}</span>
          </button>
        ))}
      </div>

      {onAddComment && (
        <>
          <div className="h-px bg-border-subtle my-1" />
          <button
            type="button"
            onClick={() => {
              onAddComment();
              onClose();
            }}
            className="w-full text-left px-2 py-1.5 rounded-item hover:bg-white/10 flex items-center gap-2 text-fg-secondary hover:text-fg-primary cursor-pointer"
          >
            <MessageSquarePlus size={13} />
            <span>添加划词批注</span>
          </button>
        </>
      )}
    </div>
  );
};

function renderSlashIcon(kind: DocMilkdownSlashItem['kind']) {
  switch (kind) {
    case 'ai':
      return <Sparkles size={13} className="text-sky-400" />;
    case 'h1':
      return <Heading1 size={13} />;
    case 'h2':
      return <Heading2 size={13} />;
    case 'h3':
      return <Heading3 size={13} />;
    case 'bullet':
      return <List size={13} />;
    case 'numbered':
      return <ListOrdered size={13} />;
    case 'todo':
      return <CheckSquare size={13} />;
    case 'quote':
      return <Quote size={13} />;
    case 'code':
      return <Code2 size={13} />;
    case 'table':
      return <TableIcon size={13} />;
    case 'divider':
      return <Minus size={13} />;
  }
}

export interface MilkdownSlashMenuProps {
  position: { top: number; left: number };
  items: readonly DocMilkdownSlashItem[];
  activeIndex: number;
  onSelect: (item: DocMilkdownSlashItem) => void;
  onHover: (idx: number) => void;
}

export const MilkdownSlashMenu: React.FC<MilkdownSlashMenuProps> = ({
  position,
  items,
  activeIndex,
  onSelect,
  onHover,
}) => {
  if (items.length === 0) return null;
  return (
    <div
      role="listbox"
      data-testid="milkdown-slash-menu"
      style={{
        top: `${Math.min(position.top, Math.max(16, window.innerHeight - 280))}px`,
        left: `${Math.min(position.left, Math.max(16, window.innerWidth - 230))}px`,
      }}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-50 w-56 max-h-64 overflow-y-auto vk-surface-popover rounded-panel p-1 shadow-vk-3 select-none custom-scrollbar"
    >
      {items.map((item, idx) => (
        <button
          key={item.id}
          type="button"
          role="option"
          aria-selected={idx === activeIndex}
          data-testid={`milkdown-slash-${item.id}`}
          onMouseEnter={() => onHover(idx)}
          onClick={() => onSelect(item)}
          className={`w-full text-left px-2.5 py-1.5 rounded-item flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
            idx === activeIndex
              ? 'bg-mist-active text-fg-primary font-medium'
              : 'text-fg-secondary hover:bg-mist-hover hover:text-fg-primary'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            {renderSlashIcon(item.kind)}
            <span className="truncate">{item.label}</span>
          </span>
          {item.shortcut && (
            <span className="font-mono text-ui-2xs text-fg-muted shrink-0">{item.shortcut}</span>
          )}
        </button>
      ))}
    </div>
  );
};
