import React, { useEffect, useRef, useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingId]);

  const commitRename = () => {
    if (!editingId) return;
    const trimmed = draft.trim();
    if (trimmed) onRenameSheet(editingId, trimmed);
    setEditingId(null);
  };

  return (
    <div
      data-testid="mindmap-sheet-tabs"
      className="absolute bottom-3.5 left-3.5 z-30 h-8 max-w-[52%] flex items-center gap-1 px-1.5 rounded-[10px] vk-surface-popover select-none overflow-x-auto"
    >
      {sheets.map((sheet) => {
        const isActive = sheet.id === activeSheetId;
        const isEditing = editingId === sheet.id;
        return (
          <div
            key={sheet.id}
            data-sheet-tab={sheet.id}
            onClick={() => onSelectSheet(sheet.id)}
            onDoubleClick={() => {
              setEditingId(sheet.id);
              setDraft(sheet.title);
            }}
            className={`group h-6 px-2 rounded-[6px] flex items-center gap-1.5 text-[11.5px] cursor-pointer transition-colors shrink-0 max-w-[140px] ${
              isActive
                ? 'bg-brand-subtle text-[#99c7f2] border border-brand-border/60 font-medium'
                : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover border border-transparent'
            }`}
            title={sheet.title}
          >
            {isEditing ? (
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitRename}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') setEditingId(null);
                }}
                className="vk-inline-editor w-20 text-[11.5px] text-fg-primary select-text cursor-text"
              />
            ) : (
              <span className="truncate">{sheet.title || '画布'}</span>
            )}
            {isActive && !isEditing && (
              <span className="flex items-center gap-0.5 ml-0.5">
                <button
                  type="button"
                  title="复制画布"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicateSheet(sheet.id);
                  }}
                  className="p-0.5 rounded text-fg-muted hover:text-fg-primary hover:bg-white/10"
                >
                  <Copy className="w-2.5 h-2.5" />
                </button>
                {sheets.length > 1 && (
                  <button
                    type="button"
                    title="删除画布"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSheet(sheet.id);
                    }}
                    className="p-0.5 rounded text-fg-muted hover:text-rose-300 hover:bg-rose-500/15"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </span>
            )}
          </div>
        );
      })}
      <button
        type="button"
        data-testid="add-sheet-btn"
        onClick={onAddSheet}
        title="新建画布"
        className="h-6 w-6 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover shrink-0 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
