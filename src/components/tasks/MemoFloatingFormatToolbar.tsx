import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Highlighter,
  Link2,
  Eraser,
  Check,
  X,
} from 'lucide-react';
import { normalizeSafeLinkUrl } from '../../utils/memoMarkdown.ts';

export type MemoWysiwygFormat =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'code'
  | 'highlight'
  | 'link'
  | 'clear';

export interface MemoActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  highlight: boolean;
  link: boolean;
}

export const EMPTY_ACTIVE_FORMATS: MemoActiveFormats = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  highlight: false,
  link: false,
};

export interface MemoFloatingFormatToolbarProps {
  position: { top: number; left: number };
  activeFormats: MemoActiveFormats;
  initialLinkMode?: boolean;
  onApplyFormat: (format: MemoWysiwygFormat, linkUrl?: string) => void;
  onClose: () => void;
}

export const MemoFloatingFormatToolbar: React.FC<MemoFloatingFormatToolbarProps> = ({
  position,
  activeFormats,
  initialLinkMode = false,
  onApplyFormat,
  onClose,
}) => {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const pendingEnterSubmitRef = useRef(false);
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
      if (target?.closest('[data-memo-wysiwyg-editor]')) return;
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

  const width = linkMode ? 284 : 276;
  const top = Math.max(10, Math.min(position.top, window.innerHeight - 48));
  const left = Math.max(10, Math.min(position.left, window.innerWidth - width - 10));

  const btnCls = (active: boolean, activeClass = 'bg-brand-primary/[0.20] text-intent-info-fg') =>
    `w-7 h-7 rounded-control flex items-center justify-center transition-colors cursor-pointer ${
      active
        ? activeClass
        : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
    }`;

  return createPortal(
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="便签排版格式条"
      data-memo-format-toolbar="true"
      style={{ left, top }}
      className="fixed z-50 flex items-center gap-0.5 rounded-soft vk-surface-popover p-1 text-fg-secondary select-none"
    >
      {linkMode ? (
        <div className="flex items-center gap-1 px-1">
          <Link2 className="w-3.5 h-3.5 text-intent-info-fg shrink-0" />
          <input
            ref={linkInputRef}
            type="text"
            value={linkDraft}
            onChange={(e) => {
              setLinkDraft(e.target.value);
              if (linkInvalid) setLinkInvalid(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.stopPropagation();
                pendingEnterSubmitRef.current = true;
              } else if (e.key === 'Escape') {
                e.preventDefault();
                pendingEnterSubmitRef.current = false;
                setLinkMode(false);
                setLinkDraft('');
                setLinkInvalid(false);
              }
            }}
            onKeyUp={(e) => {
              if (e.key === 'Enter' && pendingEnterSubmitRef.current) {
                e.preventDefault();
                e.stopPropagation();
                pendingEnterSubmitRef.current = false;
                handleConfirmLink();
              }
            }}
            placeholder="https://..."
            aria-label="链接地址"
            className={`w-sidebar-sm h-6 px-2 rounded-item vk-input text-xs ${
              linkInvalid ? '!border-intent-danger-border' : ''
            }`}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleConfirmLink}
            title="确认插入链接"
            aria-label="确认插入链接"
            className="w-6 h-6 rounded-item flex items-center justify-center text-intent-info-fg hover:bg-brand-primary/[0.18] transition-colors cursor-pointer"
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
            className="w-6 h-6 rounded-item flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            aria-pressed={activeFormats.bold}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('bold')}
            title="加粗 (Ctrl+B)"
            aria-label="加粗"
            className={btnCls(activeFormats.bold)}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={activeFormats.italic}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('italic')}
            title="斜体 (Ctrl+I)"
            aria-label="斜体"
            className={btnCls(activeFormats.italic)}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={activeFormats.underline}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('underline')}
            title="下划线 (Ctrl+U)"
            aria-label="下划线"
            className={btnCls(activeFormats.underline)}
          >
            <Underline className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={activeFormats.strike}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('strike')}
            title="删除线 (Ctrl+Shift+X)"
            aria-label="删除线"
            className={btnCls(activeFormats.strike)}
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={activeFormats.code}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('code')}
            title="行内代码 (Ctrl+E)"
            aria-label="行内代码"
            className={btnCls(activeFormats.code, 'bg-intent-amber/[0.18] text-intent-amber-fg')}
          >
            <Code className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={activeFormats.highlight}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('highlight')}
            title="荧光高亮 (Ctrl+Shift+H)"
            aria-label="荧光高亮"
            className={
              activeFormats.highlight
                ? 'w-7 h-7 rounded-control flex items-center justify-center bg-intent-amber/[0.24] text-intent-gold-fg transition-colors cursor-pointer'
                : 'w-7 h-7 rounded-control flex items-center justify-center text-intent-gold-fg hover:bg-intent-gold/15 transition-colors cursor-pointer'
            }
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-border-subtle mx-0.5" />

          <button
            type="button"
            aria-pressed={activeFormats.link}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setLinkMode(true)}
            title="插入链接 (Ctrl+K)"
            aria-label="插入链接"
            className={btnCls(activeFormats.link)}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onApplyFormat('clear')}
            title="清除格式"
            aria-label="清除格式"
            className="w-7 h-7 rounded-control flex items-center justify-center text-fg-muted hover:text-intent-danger-fg hover:bg-intent-danger/[0.14] transition-colors cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>,
    document.body
  );
};
