import React, { useState } from 'react';
import { BookmarkPlus, FolderClock, Trash2 } from 'lucide-react';
import type { CompareWorkspaceSnapshot } from '../../types/compare.ts';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/Popover.tsx';

interface CompareSessionPopoverProps {
  savedSessions: CompareWorkspaceSnapshot[];
  onSaveSession: (name: string) => void;
  onLoadSession: (session: CompareWorkspaceSnapshot) => void;
  onDeleteSession: (sessionId: string) => void;
}

export const CompareSessionPopover: React.FC<CompareSessionPopoverProps> = ({
  savedSessions,
  onSaveSession,
  onLoadSession,
  onDeleteSession,
}) => {
  const [open, setOpen] = useState(false);
  const [sessionName, setSessionName] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sessionName.trim();
    if (!cleaned) return;
    onSaveSession(cleaned);
    setSessionName('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="compare-sessions-trigger"
          className="h-7 px-2.5 rounded-control vk-btn-ghost text-ui-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          title="保存或恢复多栏比对工作集"
        >
          <FolderClock className="w-3.5 h-3.5 text-brand-sky" />
          <span>工作集</span>
          {savedSessions.length > 0 && (
            <span className="font-mono text-ui-2xs text-fg-muted tabular-nums">
              {savedSessions.length}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-3 space-y-2.5">
        <form onSubmit={handleSave} className="flex items-center gap-1.5">
          <input
            type="text"
            value={sessionName}
            onChange={(e) => setSessionName(e.target.value)}
            placeholder="输入工作集名称..."
            className="flex-1 min-w-0 h-7 px-2 rounded-control vk-input text-ui-xs"
          />
          <button
            type="submit"
            disabled={!sessionName.trim()}
            className="h-7 px-2 rounded-control vk-btn-primary text-ui-xs flex items-center gap-1 shrink-0 disabled:opacity-40"
          >
            <BookmarkPlus className="w-3 h-3" />
            <span>保存</span>
          </button>
        </form>

        <div className="max-h-48 overflow-y-auto space-y-1">
          {savedSessions.length === 0 ? (
            <div className="py-4 text-center text-ui-xs text-fg-muted">
              暂无已保存的比对工作集
            </div>
          ) : (
            savedSessions.map((snap) => (
              <div
                key={snap.id}
                className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-control hover:bg-mist-hover"
              >
                <button
                  type="button"
                  onClick={() => {
                    onLoadSession(snap);
                    setOpen(false);
                  }}
                  className="flex-1 min-w-0 text-left"
                >
                  <div className="text-ui-xs text-fg-primary truncate">{snap.name}</div>
                  <div className="text-ui-2xs text-fg-muted font-mono">
                    {snap.layoutMode} · {snap.panes.filter((p) => p.activeFile).length} 文档
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSession(snap.id)}
                  aria-label={`删除工作集 ${snap.name}`}
                  className="h-6 w-6 flex items-center justify-center rounded-control text-fg-muted hover:text-intent-danger"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
