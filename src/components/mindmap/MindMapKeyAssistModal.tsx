import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { MINDMAP_SHORTCUT_GROUPS } from './catalogs.ts';

interface MindMapKeyAssistModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MindMapKeyAssistModal: React.FC<MindMapKeyAssistModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="mindmap-keyassist-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] select-none"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-[12px] vk-surface-modal overflow-hidden"
      >
        <div className="h-11 px-4 border-b border-border-default flex items-center justify-between bg-canvas-sidebar">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-brand-primary" />
            <span className="text-[13px] font-semibold text-fg-primary">快捷键速查</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1 rounded-[5px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 max-h-[70vh] overflow-y-auto">
          {MINDMAP_SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-2">
              <div className="text-[11.5px] font-semibold text-fg-secondary pb-1 border-b border-border-subtle">
                {group.title}
              </div>
              <div className="flex flex-col gap-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-2 text-[11.5px]"
                  >
                    <span className="text-fg-secondary truncate">{item.desc}</span>
                    <kbd className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] border border-border-default font-mono text-[10px] text-fg-primary shrink-0">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
