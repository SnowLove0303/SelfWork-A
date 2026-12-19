/**
 * L4 Presentation: Anchored inline AI prompt & Accept/Discard/Retry bar
 * paired with MilkdownDocSurface's ProseMirror Decoration.widget preview.
 */
import React, { useEffect, useRef } from 'react';
import {
  Check,
  Loader2,
  PanelRightOpen,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';

export type MilkdownInlineAiStatus = 'prompt' | 'streaming' | 'preview' | 'error';

export interface MilkdownInlineAiBarProps {
  position: { top: number; left: number };
  status: MilkdownInlineAiStatus;
  prompt: string;
  errorMessage?: string | null;
  onPromptChange: (value: string) => void;
  onSubmit: () => void;
  onAccept: () => void;
  onDiscard: () => void;
  onRetry: () => void;
  onContinueInPanel: () => void;
}

const QUICK_PROMPTS = ['继续往下写', '总结当前段落要点', '改写为待办清单'];

export const MilkdownInlineAiBar: React.FC<MilkdownInlineAiBarProps> = ({
  position,
  status,
  prompt,
  errorMessage,
  onPromptChange,
  onSubmit,
  onAccept,
  onDiscard,
  onRetry,
  onContinueInPanel,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (status === 'prompt') {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [status]);

  return (
    <div
      data-testid="milkdown-inline-ai-prompt"
      style={{ top: `${position.top}px`, left: `${position.left}px` }}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onDiscard();
        }
      }}
      className="fixed z-50 w-[min(460px,calc(100vw-2rem))] vk-surface-popover border border-sky-500/35 rounded-xl px-3 py-2.5 shadow-2xl select-none"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-300">
          <Sparkles size={13} className="text-sky-400 shrink-0" />
          <span>
            {status === 'prompt'
              ? '行内 AI 生成'
              : status === 'streaming'
                ? 'AI 正在生成预览…'
                : status === 'preview'
                  ? '生成完成 · 确认是否插入文档'
                  : '生成遇到问题'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="milkdown-inline-ai-panel"
            onClick={onContinueInPanel}
            title="在右侧 AI 面板继续"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-fg-muted hover:text-fg-primary hover:bg-white/10 cursor-pointer"
          >
            <PanelRightOpen size={11} />
            <span>面板继续</span>
          </button>
          <button
            type="button"
            data-testid="milkdown-inline-ai-close"
            onClick={onDiscard}
            aria-label="放弃行内 AI"
            className="p-0.5 rounded text-fg-muted hover:text-fg-primary hover:bg-white/10 cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {status === 'prompt' && (
        <>
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              data-testid="milkdown-inline-ai-input"
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (prompt.trim()) onSubmit();
                }
              }}
              placeholder="告诉 AI 要写什么… (Enter 生成 / Esc 取消)"
              className="flex-1 min-w-0 bg-canvas-base/70 border border-border-default rounded-lg px-2.5 py-1.5 text-[12px] text-fg-primary placeholder:text-fg-muted focus:outline-none focus:border-sky-500/60"
            />
            <button
              type="button"
              data-testid="milkdown-inline-ai-submit"
              disabled={!prompt.trim()}
              onClick={onSubmit}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/30 disabled:opacity-45 cursor-pointer"
            >
              <Send size={12} />
              <span>生成</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => onPromptChange(qp)}
                className="px-2 py-0.5 rounded-md text-[11px] bg-white/5 hover:bg-white/10 text-fg-secondary border border-border-subtle cursor-pointer"
              >
                {qp}
              </button>
            ))}
          </div>
        </>
      )}

      {status === 'streaming' && (
        <div className="flex items-center justify-between gap-2 text-[12px] text-fg-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Loader2 size={13} className="animate-spin text-sky-400" />
            <span>正在流式预览，尚未写入正文或撤销栈</span>
          </span>
          <button
            type="button"
            data-testid="milkdown-inline-ai-discard"
            onClick={onDiscard}
            className="px-2.5 py-1 rounded-md text-[11px] bg-surface-hover hover:bg-surface-active text-fg-primary cursor-pointer"
          >
            停止并放弃
          </button>
        </div>
      )}

      {status === 'preview' && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-fg-muted">
            Enter 插入 · Esc 放弃（零撤销栈污染）
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="milkdown-inline-ai-retry"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-white/5 hover:bg-white/10 text-fg-secondary border border-border-subtle cursor-pointer"
            >
              <RotateCcw size={11} />
              <span>重试</span>
            </button>
            <button
              type="button"
              data-testid="milkdown-inline-ai-discard"
              onClick={onDiscard}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-white/5 hover:bg-white/10 text-fg-secondary border border-border-subtle cursor-pointer"
            >
              <X size={11} />
              <span>放弃</span>
            </button>
            <button
              type="button"
              data-testid="milkdown-inline-ai-accept"
              onClick={onAccept}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/35 cursor-pointer"
            >
              <Check size={11} />
              <span>插入文档</span>
            </button>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-rose-300 truncate">
            {errorMessage || '生成失败，请检查 AI 配置'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="milkdown-inline-ai-retry"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-white/5 hover:bg-white/10 text-fg-secondary border border-border-subtle cursor-pointer"
            >
              <RotateCcw size={11} />
              <span>重试</span>
            </button>
            <button
              type="button"
              data-testid="milkdown-inline-ai-discard"
              onClick={onDiscard}
              className="px-2 py-1 rounded-md text-[11px] bg-white/5 hover:bg-white/10 text-fg-secondary cursor-pointer"
            >
              关闭
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
