/**
 * L4 Presentation: Docs AI quick actions + composer (input, send, stop).
 * All quick action data comes from L1 `docsAiCatalog`.
 */
import React from 'react';
import { Send, Square } from 'lucide-react';
import type { DocsAiQuickAction } from './docsAiCatalog.ts';

export interface DocsAiComposerProps {
  input: string;
  onInputChange: (value: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  slashTarget: { pageId: string; blockId: string } | null;
  visibleQuickActions: readonly DocsAiQuickAction[];
  isStreaming: boolean;
  canSend: boolean;
  onSend: () => void;
  onStop: () => void;
  onQuickAction: (actionId: string) => void;
}

export const DocsAiComposer: React.FC<DocsAiComposerProps> = ({
  input,
  onInputChange,
  inputRef,
  slashTarget,
  visibleQuickActions,
  isStreaming,
  canSend,
  onSend,
  onStop,
  onQuickAction,
}) => {
  return (
    <>
      {!slashTarget && visibleQuickActions.length > 0 && (
        <div
          data-testid="ai-quick-actions"
          className="px-3 py-1.5 flex items-center gap-1 overflow-x-auto shrink-0 border-t border-border-subtle mt-2"
        >
          {visibleQuickActions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-testid={`ai-quick-${action.id}`}
              disabled={isStreaming}
              onClick={() => onQuickAction(action.id)}
              title={action.prompt}
              className="px-2 py-0.5 rounded-full border border-border-subtle bg-canvas-inset text-ui-2xs text-fg-secondary hover:text-fg-primary hover:border-border-emphasis whitespace-nowrap transition-colors shrink-0 cursor-pointer disabled:opacity-40"
            >
              {action.label}
            </button>
          ))}
        </div>
      )}

      <div className="p-3 pt-2 space-y-2 shrink-0 border-t border-border-subtle">
        <textarea
          ref={inputRef}
          data-testid="ai-input"
          rows={2}
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSend();
            }
          }}
          placeholder={
            slashTarget
              ? '描述要生成的内容，例如：项目复盘清单和对比表'
              : '输入指令编辑文档，Enter 发送'
          }
          className="w-full resize-none vk-input rounded-panel px-2.5 py-2 text-ui-sm text-fg-primary placeholder-fg-muted outline-none max-h-28"
        />
        <div className="flex items-center justify-end gap-1.5">
          {isStreaming ? (
            <button
              type="button"
              data-testid="ai-stop-btn"
              onClick={onStop}
              className="px-2.5 h-7 rounded-control border border-intent-danger-border bg-intent-danger-bg text-intent-danger-fg text-ui-xs font-medium flex items-center gap-1 cursor-pointer hover:bg-canvas-elevated transition-colors"
            >
              <Square size={10} />
              停止
            </button>
          ) : (
            <button
              type="button"
              data-testid="ai-send-btn"
              disabled={!input.trim() || !canSend}
              onClick={onSend}
              className="px-2.5 h-7 rounded-control vk-btn-primary text-ui-xs font-medium flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              <Send size={11} />
              {slashTarget ? '生成' : '发送'}
            </button>
          )}
        </div>
      </div>
    </>
  );
};
