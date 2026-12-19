import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCheck,
  CheckSquare,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  Heading1,
  Heading2,
  List,
  Minus,
  Search,
  Sparkles,
  Table as TableIcon,
} from 'lucide-react';
import { DOC_TEMPLATES, DocTemplateDefinition } from '../../../services/docTemplates.ts';
import { DOCS_AI_QUICK_ACTIONS } from '../ai/docsAiCatalog.ts';
import type { DocEditorCommandId } from './docEditorPolicies.ts';

export interface DocEditorContextMenuProps {
  position: { x: number; y: number } | null;
  triggerRef?: React.RefObject<HTMLElement | null>;
  hasSelection: boolean;
  canApplyTemplate: boolean;
  onSelectTemplate: (template: DocTemplateDefinition) => void;
  onCopySelection: () => void;
  onExecCommand?: (cmd: DocEditorCommandId) => void;
  onOpenFind: () => void;
  onExportMarkdown: () => void;
  onAiAction?: (actionId?: string) => void;
  onClose: () => void;
}

const VIEWPORT_MARGIN = 10;

export const DocEditorContextMenu: React.FC<DocEditorContextMenuProps> = ({
  position,
  triggerRef,
  hasSelection,
  canApplyTemplate,
  onSelectTemplate,
  onCopySelection,
  onExecCommand,
  onOpenFind,
  onExportMarkdown,
  onAiAction,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null);
  const posX = position?.x ?? null;
  const posY = position?.y ?? null;

  useLayoutEffect(() => {
    if (posX === null || posY === null) {
      setCoords(null);
      return;
    }
    const el = menuRef.current;
    const width = el?.offsetWidth || 268;
    const height = el?.offsetHeight || 290;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    let left = posX;
    let top = posY;
    if (left + width + VIEWPORT_MARGIN > vw) {
      left = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
    }
    if (top + height + VIEWPORT_MARGIN > vh) {
      top = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);
    }
    setCoords({
      left: Math.max(VIEWPORT_MARGIN, Math.round(left)),
      top: Math.max(VIEWPORT_MARGIN, Math.round(top)),
    });
  }, [posX, posY, hasSelection, canApplyTemplate]);

  useEffect(() => {
    if (posX === null || posY === null) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      if (triggerRef?.current && target && triggerRef.current.contains(target)) {
        return;
      }
      onCloseRef.current();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    const handleResize = () => onCloseRef.current();

    document.addEventListener('mousedown', handleOutside, true);
    document.addEventListener('contextmenu', handleOutside, true);
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside, true);
      document.removeEventListener('contextmenu', handleOutside, true);
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [posX, posY, triggerRef]);

  if (!position) return null;

  const left = coords?.left ?? position.x;
  const top = coords?.top ?? position.y;

  return createPortal(
    <div
      ref={menuRef}
      data-testid="doc-editor-context-menu"
      data-synergy-scope="doc-context-menu"
      role="menu"
      aria-label="文档编辑器右键菜单"
      style={{ left: `${left}px`, top: `${top}px` }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 w-popover max-h-[calc(100vh-20px)] overflow-y-auto rounded-surface vk-surface-popover border border-border-default shadow-2xl p-1.5 select-none text-xs text-fg-primary"
    >
      {canApplyTemplate && (
        <>
          <div className="px-2 py-1 flex items-center gap-1.5 text-ui-105 font-medium text-fg-muted">
            <Sparkles size={12} className="text-sky-400 shrink-0" />
            <span>载入文档模板</span>
          </div>
          <div className="space-y-0.5">
            {DOC_TEMPLATES.map((tmpl) => (
              <button
                key={tmpl.id}
                type="button"
                role="menuitem"
                data-doc-template-option={tmpl.id}
                title={tmpl.description}
                onClick={() => {
                  onSelectTemplate(tmpl);
                  onClose();
                }}
                className="w-full px-2 py-1.5 rounded-control text-left flex items-center justify-between gap-2 text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm leading-none shrink-0">{tmpl.icon}</span>
                  <span className="truncate text-ui-sm">{tmpl.name}</span>
                </div>
                <span className="text-ui-95 px-1.5 py-0.5 rounded bg-white/5 text-fg-subtle font-mono shrink-0">
                  {tmpl.category}
                </span>
              </button>
            ))}
          </div>
          <div className="h-px bg-border-subtle my-1.5" />
        </>
      )}

      {onAiAction && (
        <div className="mb-1.5 pb-1.5 border-b border-border-subtle">
          <div className="px-2 py-1 flex items-center justify-between gap-2 text-ui-105 font-medium text-fg-muted">
            <span className="flex items-center gap-1.5">
              <Sparkles size={12} className="text-sky-400 shrink-0" />
              <span>AI 助手</span>
            </span>
            <button
              type="button"
              data-testid="doc-editor-ctx-ai-open"
              onClick={() => {
                onAiAction();
                onClose();
              }}
              className="px-1.5 py-0.5 rounded-control text-ui-2xs text-sky-500 hover:bg-mist-hover transition-colors cursor-pointer"
            >
              打开
            </button>
          </div>
          <div className="flex flex-wrap gap-1 px-1.5 pb-1">
            {DOCS_AI_QUICK_ACTIONS.filter((action) =>
              hasSelection ? action.group === 'selection' : action.group === 'document'
            ).map((action) => (
              <button
                key={action.id}
                type="button"
                data-testid={`doc-editor-ctx-ai-${action.id}`}
                onClick={() => {
                  onAiAction(action.id);
                  onClose();
                }}
                className="px-2 py-1 rounded-control bg-sky-500/10 hover:bg-sky-500/20 text-ui-xs text-sky-600 transition-colors cursor-pointer"
              >
                {action.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-0.5">
        {hasSelection && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopySelection();
              onClose();
            }}
            className="w-full px-2 py-1.5 rounded-control text-left flex items-center gap-2 text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <Copy size={13} className="text-fg-muted shrink-0" />
            <span>复制选中文本</span>
          </button>
        )}
        {onExecCommand && (
          <>
            <div className="flex items-center gap-1 px-1 pb-1">
              {canApplyTemplate && (
                <button
                  type="button"
                  data-testid="doc-editor-ctx-paste"
                  onClick={() => {
                    onExecCommand('paste');
                    onClose();
                  }}
                  className="flex-1 px-2 py-1 rounded-control text-left flex items-center justify-center gap-1 text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
                >
                  <ClipboardPaste size={12} />
                  <span>粘贴</span>
                </button>
              )}
              <button
                type="button"
                data-testid="doc-editor-ctx-select-all"
                onClick={() => {
                  onExecCommand('selectAll');
                  onClose();
                }}
                className="flex-1 px-2 py-1 rounded-control text-left flex items-center justify-center gap-1 text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
              >
                <CheckCheck size={12} />
                <span>全选文档</span>
              </button>
            </div>
            {canApplyTemplate && (
              <div className="grid grid-cols-7 gap-0.5 px-1 pb-1.5 mb-1 border-b border-border-subtle">
                {(
                  [
                    { cmd: 'h1', label: 'H1', icon: <Heading1 size={12} /> },
                    { cmd: 'h2', label: 'H2', icon: <Heading2 size={12} /> },
                    { cmd: 'bullet', label: '无序列表', icon: <List size={12} /> },
                    { cmd: 'todo', label: '待办清单', icon: <CheckSquare size={12} /> },
                    { cmd: 'codeBlock', label: '代码块', icon: <Code2 size={12} /> },
                    { cmd: 'table', label: '表格', icon: <TableIcon size={12} /> },
                    { cmd: 'divider', label: '分割线', icon: <Minus size={12} /> },
                  ] as Array<{ cmd: DocEditorCommandId; label: string; icon: React.ReactNode }>
                ).map((item) => (
                  <button
                    key={item.cmd}
                    type="button"
                    onClick={() => {
                      onExecCommand(item.cmd);
                      onClose();
                    }}
                    title={`插入${item.label}`}
                    className="h-6 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
                  >
                    {item.icon}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onOpenFind();
            onClose();
          }}
          className="w-full px-2 py-1.5 rounded-control text-left flex items-center justify-between gap-2 text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search size={13} className="text-fg-muted shrink-0" />
            <span>查找与替换</span>
          </span>
          <span className="text-ui-2xs font-mono text-fg-subtle">Ctrl+F</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onExportMarkdown();
            onClose();
          }}
          className="w-full px-2 py-1.5 rounded-control text-left flex items-center gap-2 text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
        >
          <Download size={13} className="text-fg-muted shrink-0" />
          <span>导出为 Markdown (.md)</span>
        </button>
      </div>
    </div>,
    document.body
  );
};
