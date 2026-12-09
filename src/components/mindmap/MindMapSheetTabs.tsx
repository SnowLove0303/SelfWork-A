import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import type { MindMapSheet } from '../../types/mindmap.ts';

interface MindMapSheetTabsProps {
  sheets: MindMapSheet[];
  activeSheetId: string;
  onSelectSheet: (sheetId: string) => void;
  onAddSheet: () => void;
  onRenameSheet: (sheetId: string, title: string) => void;
  onDuplicateSheet: (sheetId: string) => void;
  onDeleteSheet: (sheetId: string) => void;
}

export const MindMapSheetTabs: React.FC<MindMapSheetTabsProps> = ({
  sheets,
  activeSheetId,
  onSelectSheet,
  onAddSheet,
  onRenameSheet,
  onDuplicateSheet,
  onDeleteSheet,
}) => {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeIndex = Math.max(
    0,
    sheets.findIndex((s) => s.id === activeSheetId)
  );
  const activeSheet = sheets[activeIndex] ?? sheets[0];

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setEditingId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (editingId) {
          setEditingId(null);
        } else {
          setOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [open, editingId]);

  if (sheets.length === 0) return null;

  const commitRename = () => {
    if (!editingId) return;
    const trimmed = draft.trim();
    if (trimmed) onRenameSheet(editingId, trimmed);
    setEditingId(null);
  };

  const startRename = (sheet: MindMapSheet) => {
    setEditingId(sheet.id);
    setDraft(sheet.title || '');
  };

  return (
    <div
      ref={rootRef}
      data-testid="mindmap-sheet-tabs"
      data-sheet-count={sheets.length}
      data-active-sheet-id={activeSheetId}
      className="absolute bottom-5 left-3.5 z-30 select-none"
    >
      {/* 向上弹出的纵向画布收纳面板 */}
      {open && (
        <div
          data-testid="sheet-picker-popover"
          role="dialog"
          aria-label="画布收纳"
          className="absolute bottom-full left-0 mb-1.5 w-64 rounded-[10px] vk-surface-popover border border-border-default shadow-xl overflow-hidden"
        >
          <div className="px-2.5 py-1.5 border-b border-border-subtle flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-fg-muted">
              画布收纳 ({sheets.length})
            </span>
            <button
              type="button"
              data-testid="sheet-popover-add-btn"
              onClick={() => onAddSheet()}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[11px] text-[#99c7f2] hover:bg-mist-hover transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>新建画布</span>
            </button>
          </div>
          <div
            role="listbox"
            aria-label="画布列表"
            className="max-h-60 overflow-y-auto p-1 space-y-0.5"
          >
            {sheets.map((sheet, idx) => {
              const isActive = sheet.id === activeSheetId;
              const isEditing = editingId === sheet.id;
              return (
                <div
                  key={sheet.id}
                  data-sheet-tab={sheet.id}
                  role="option"
                  tabIndex={0}
                  aria-selected={isActive}
                  onClick={() => {
                    if (isEditing) return;
                    onSelectSheet(sheet.id);
                    setOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectSheet(sheet.id);
                      setOpen(false);
                    } else if (e.key === 'F2') {
                      e.preventDefault();
                      startRename(sheet);
                    }
                  }}
                  title={sheet.title || '画布'}
                  className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-[7px] text-[12px] cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-brand-subtle text-[#99c7f2] border border-brand-border/60 font-medium'
                      : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover border border-transparent'
                  }`}
                >
                  <span className="w-4 text-[10px] font-mono text-fg-muted shrink-0 text-center">
                    {isActive ? <Check className="w-3 h-3 text-sky-400 inline" /> : idx + 1}
                  </span>
                  {isEditing ? (
                    <input
                      ref={inputRef}
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onBlur={commitRename}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') commitRename();
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      className="vk-inline-editor flex-1 min-w-0 text-[12px] text-fg-primary select-text cursor-text"
                    />
                  ) : (
                    <span className="flex-1 min-w-0 truncate">{sheet.title || '画布'}</span>
                  )}
                  {!isEditing && (
                    <span className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        title="重命名画布"
                        aria-label="重命名画布"
                        onClick={(e) => {
                          e.stopPropagation();
                          startRename(sheet);
                        }}
                        className="p-1 rounded text-fg-muted hover:text-fg-primary hover:bg-white/10"
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        title="复制画布"
                        aria-label="复制画布"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateSheet(sheet.id);
                        }}
                        className="p-1 rounded text-fg-muted hover:text-fg-primary hover:bg-white/10"
                      >
                        <Copy className="w-2.5 h-2.5" />
                      </button>
                      {sheets.length > 1 && (
                        <button
                          type="button"
                          title="删除画布"
                          aria-label="删除画布"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSheet(sheet.id);
                          }}
                          className="p-1 rounded text-fg-muted hover:text-rose-300 hover:bg-rose-500/15"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 左下角固定紧凑宽度胶囊：无论多少画布绝不向右伸长 */}
      <div className="h-8 max-w-[240px] flex items-center gap-0.5 px-1.5 rounded-[10px] vk-surface-popover">
        <button
          type="button"
          data-testid="sheet-picker-trigger"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((v) => !v)}
          title={`${activeSheet?.title || '画布'}（共 ${sheets.length} 个画布，点击展开收纳列表）`}
          className="h-6 px-1.5 rounded-[6px] flex items-center gap-1.5 min-w-0 text-[11.5px] text-fg-primary hover:bg-mist-hover transition-colors"
        >
          <Layers className="w-3.5 h-3.5 shrink-0 text-sky-400" />
          <span className="truncate max-w-[126px] font-medium">
            {activeSheet?.title || '画布'}
          </span>
          <span
            data-testid="sheet-count-badge"
            className="px-1 py-0 rounded bg-white/10 text-[10px] font-mono text-fg-muted shrink-0 tabular-nums"
          >
            {activeIndex + 1}/{sheets.length}
          </span>
          {open ? (
            <ChevronDown className="w-3 h-3 shrink-0 text-fg-muted" />
          ) : (
            <ChevronUp className="w-3 h-3 shrink-0 text-fg-muted" />
          )}
        </button>
        <div className="w-px h-3.5 bg-border-default mx-0.5 shrink-0" />
        <button
          type="button"
          data-testid="add-sheet-btn"
          onClick={() => onAddSheet()}
          title="新建画布"
          className="h-6 w-6 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover shrink-0 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
