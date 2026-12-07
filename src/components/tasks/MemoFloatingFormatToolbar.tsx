import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Highlighter,
  Link2,
  Eraser,
  Check,
  X,
} from 'lucide-react';
import {
  normalizeSafeLinkUrl,
  type MemoInlineFormat,
} from '../../utils/memoMarkdown.ts';

export interface MemoFloatingFormatToolbarProps {
  position: { top: number; left: number };
  initialLinkMode?: boolean;
  onApplyFormat: (format: MemoInlineFormat, linkUrl?: string) => void;
  onClose: () => void;
}

export const MemoFloatingFormatToolbar: React.FC<MemoFloatingFormatToolbarProps> = ({
  position,
  initialLinkMode = false,
  onApplyFormat,
  onClose,
}) => {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const [linkMode, setLinkMode] = useState(initialLinkMode);
  const [linkDraft, setLinkDraft] = useState('');
  const [linkInvalid, setLinkInvalid] = useState(false);

  useEffect(() => {
    setLinkMode(initialLinkMode);
  }, [initialLinkMode]);

  useEffect(() => {
    if (linkMode) {
      window.setTimeout(() => linkInputRef.current?.focus(), 16);
    }
  }, [linkMode]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (toolbarRef.current?.contains(target)) return;
      if (target?.closest('[data-memo-editor-textarea]')) return;
      onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (linkMode) {
          setLinkMode(false);
          setLinkDraft('');
          setLinkInvalid(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [linkMode, onClose]);

  const handleConfirmLink = () => {
    const safe = normalizeSafeLinkUrl(linkDraft);
    if (!safe) {
      setLinkInvalid(true);
      return;
    }
    onApplyFormat('link', safe);
    setLinkMode(false);
    setLinkDraft('');
    setLinkInvalid(false);
  };

  if (typeof document === 'undefined') return null;

  const width = linkMode ? 284 : 244;
  const top = Math.max(10, Math.min(position.top, window.innerHeight - 48));
  const left = Math.max(10, Math.min(position.left, window.innerWidth - width - 10));

  return createPortal(
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="便签排版格式条"
      data-memo-format-toolbar="true"
      style={{ left, top }}
      className="fixed z-50 flex items-center gap-0.5 rounded-[9px] vk-surface-popover p-1 text-fg-secondary select-none"
    >
      {linkMode ? (
        <div className="flex items-center gap-1 px-1">
          <Link2 className="w-3.5 h-3.5 text-[#7cc4ff] shrink-0" />
          <input
            ref={linkInputRef}
            type="text"
            value={linkDraft}
            onChange={(e) => {
              setLinkDraft(e.target.value);
              if (linkInvalid) setLinkInvalid(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleConfirmLink();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setLinkMode(false);
                setLinkDraft('');
                setLinkInvalid(false);
              }
            }}
            placeholder="https://..."
            aria-label="链接地址"
            className={`w-[186px] h-6 px-2 rounded-[5px] vk-input text-xs ${
              linkInvalid ? '!border-[#e95454]' : ''
            }`}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleConfirmLink}
            title="确认插入链接"
            aria-label="确认插入链接"
            className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#7cc4ff] hover:bg-[#3b95eb]/[0.18] transition-colors cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setLinkMode(false);
              setLinkDraft('');
              setLinkInvalid(false);
            }}
            title="取消"
            aria-label="取消链接"
            className="w-6 h-6 rounded-[5px] flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('bold')}
            title="加粗 (Ctrl+B)"
            aria-label="加粗"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('italic')}
            title="斜体 (Ctrl+I)"
            aria-label="斜体"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('strike')}
            title="删除线 (Ctrl+Shift+X)"
            aria-label="删除线"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('code')}
            title="行内代码 (Ctrl+E)"
            aria-label="行内代码"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-[#f6c982] hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <Code className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('highlight')}
            title="荧光高亮 (Ctrl+Shift+H)"
            aria-label="荧光高亮"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[#f6d365] hover:bg-[#ffd93d]/15 transition-colors cursor-pointer"
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-border-subtle mx-0.5" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setLinkMode(true)}
            title="插入链接 (Ctrl+K)"
            aria-label="插入链接"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-[#7cc4ff] hover:bg-[#3b95eb]/15 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('clear')}
            title="清除格式"
            aria-label="清除格式"
            className="w-7 h-7 rounded-[6px] flex items-center justify-center text-fg-muted hover:text-[#f29999] hover:bg-[#e95454]/[0.14] transition-colors cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>,
    document.body
  );
};
