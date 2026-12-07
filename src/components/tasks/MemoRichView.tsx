import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  parseMemoBlocks,
  parseMemoInline,
  type MemoInlineToken,
} from '../../utils/memoMarkdown.ts';
import { highlightCode } from '../docs/editor/codeHighlight.ts';

interface MemoRichViewProps {
  content: string;
  onToggleCheckbox: (lineIndex: number) => void;
  onEnterEdit: () => void;
}

async function openExternalHref(e: React.MouseEvent, href: string): Promise<void> {
  e.stopPropagation();
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    e.preventDefault();
    try {
      const { open } = await import('@tauri-apps/plugin-shell');
      await open(href);
      return;
    } catch {
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  }
}

function renderInlineTokens(text: string): React.ReactNode {
  const tokens: MemoInlineToken[] = parseMemoInline(text);
  if (tokens.length === 0) return null;

  return tokens.map((tok, idx) => {
    switch (tok.type) {
      case 'bold':
        return (
          <strong key={idx} className="font-semibold text-fg-primary">
            {tok.text}
          </strong>
        );
      case 'italic':
        return (
          <em key={idx} className="italic text-fg-primary/90">
            {tok.text}
          </em>
        );
      case 'strike':
        return (
          <del key={idx} className="line-through text-fg-muted">
            {tok.text}
          </del>
        );
      case 'highlight':
        return (
          <mark
            key={idx}
            className="rounded-[4px] px-1 py-[0.5px] bg-[#f6c453]/[0.20] text-[#fde68a] ring-1 ring-inset ring-[#f6c453]/[0.22]"
          >
            {tok.text}
          </mark>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="px-1.5 py-[0.5px] mx-0.5 rounded-[4px] bg-black/30 border border-white/[0.08] font-mono text-[11.5px] text-[#f6c982]"
          >
            {tok.text}
          </code>
        );
      case 'link':
        return (
          <a
            key={idx}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              void openExternalHref(e, tok.href);
            }}
            className="text-[#7cc4ff] underline underline-offset-2 decoration-[#7cc4ff]/45 hover:text-[#a8d8ff] hover:decoration-[#a8d8ff] transition-colors break-all cursor-pointer"
          >
            {tok.label}
          </a>
        );
      case 'text':
      default:
        return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
    }
  });
}

export const MemoRichView: React.FC<MemoRichViewProps> = ({
  content,
  onToggleCheckbox,
  onEnterEdit,
}) => {
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);
  const blocks = useMemo(() => parseMemoBlocks(content), [content]);

  const handleCopyCode = async (e: React.MouseEvent, code: string, blockIdx: number) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCodeIdx(blockIdx);
    window.setTimeout(() => {
      setCopiedCodeIdx((prev) => (prev === blockIdx ? null : prev));
    }, 1400);
  };

  if (blocks.length === 0) {
    return (
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onClick={onEnterEdit}
        className="py-1 text-[12.5px] text-fg-subtle cursor-text min-h-[48px]"
      >
        随时记录灵感、命令或备忘...
      </div>
    );
  }

  return (
    <div
      data-memo-rich-view="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={() => {
        const selected = window.getSelection()?.toString();
        if (selected && selected.length > 0) return;
        onEnterEdit();
      }}
      className="space-y-1.5 py-0.5 text-[12.5px] leading-relaxed text-fg-secondary cursor-text select-text min-w-0 break-words"
    >
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-[14px] font-semibold text-fg-primary tracking-tight leading-snug pt-0.5'
                : block.level === 2
                ? 'text-[13px] font-semibold text-fg-primary tracking-tight leading-snug pt-0.5'
                : 'text-[12.5px] font-semibold text-fg-primary/90 leading-snug';
            return (
              <div key={idx} className={cls}>
                {renderInlineTokens(block.text)}
              </div>
            );
          }

          case 'checkbox':
            return (
              <div
                key={idx}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCheckbox(block.lineIndex);
                }}
                role="checkbox"
                aria-checked={block.checked}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggleCheckbox(block.lineIndex);
                  }
                }}
                className="flex items-start gap-2 text-left leading-snug group/chk cursor-pointer"
              >
                <span
                  className={`mt-[2px] w-3.5 h-3.5 rounded-[3px] shrink-0 flex items-center justify-center border transition-colors ${
                    block.checked
                      ? 'bg-[#3fb97d] border-[#3fb97d] text-white'
                      : 'border-white/25 group-hover/chk:border-[#6cbaff] bg-black/20'
                  }`}
                >
                  {block.checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
                <span
                  className={`flex-1 min-w-0 break-words ${
                    block.checked
                      ? 'line-through text-fg-muted'
                      : 'text-fg-secondary group-hover/chk:text-fg-primary'
                  }`}
                >
                  {block.text ? renderInlineTokens(block.text) : '空条目'}
                </span>
              </div>
            );

          case 'bullet':
            return (
              <div key={idx} className="flex items-start gap-2 leading-snug">
                <span className="mt-[7px] w-1 h-1 rounded-full bg-fg-muted/80 shrink-0" />
                <span className="flex-1 min-w-0 break-words">
                  {renderInlineTokens(block.text)}
                </span>
              </div>
            );

          case 'numbered':
            return (
              <div key={idx} className="flex items-start gap-1.5 leading-snug">
                <span className="text-[11.5px] tabular-nums text-fg-muted shrink-0 min-w-[16px]">
                  {block.order}.
                </span>
                <span className="flex-1 min-w-0 break-words">
                  {renderInlineTokens(block.text)}
                </span>
              </div>
            );

          case 'quote':
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-[#6cbaff]/45 pl-2.5 py-0.5 text-fg-muted/95 italic space-y-0.5"
              >
                {block.lines.map((line, lIdx) => (
                  <div key={lIdx} className="break-words">
                    {renderInlineTokens(line)}
                  </div>
                ))}
              </blockquote>
            );

          case 'divider':
            return <hr key={idx} className="border-none h-px bg-white/[0.09] my-1.5" />;

          case 'code': {
            const isCopied = copiedCodeIdx === idx;
            const highlighted = highlightCode(block.code, block.language);
            return (
              <div
                key={idx}
                data-memo-code-block="true"
                className="group/code rounded-[7px] bg-black/35 border border-white/[0.07] overflow-hidden my-1"
              >
                <div className="flex items-center justify-between px-2.5 py-1 border-b border-white/[0.05] bg-white/[0.02] text-[10px] text-fg-muted">
                  <span className="font-mono uppercase tracking-wider">
                    {block.language === 'plaintext' ? 'code' : block.language}
                  </span>
                  <button
                    type="button"
                    data-memo-code-copy="true"
                    onClick={(e) => {
                      void handleCopyCode(e, block.code, idx);
                    }}
                    title={isCopied ? '已复制代码' : '复制代码'}
                    aria-label="复制代码"
                    className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] transition-colors cursor-pointer ${
                      isCopied
                        ? 'text-[#52cc92] bg-[#3fb97d]/15'
                        : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
                    }`}
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-2.5 h-2.5 shrink-0" />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-2.5 h-2.5 shrink-0" />
                        <span>复制</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto px-2.5 py-2 text-[11.5px] leading-relaxed font-mono text-slate-200 select-text m-0">
                  <code dangerouslySetInnerHTML={{ __html: highlighted }} />
                </pre>
              </div>
            );
          }

          case 'paragraph':
          default:
            return (
              <div key={idx} className="space-y-0.5">
                {block.lines.map((line, lIdx) => (
                  <div key={lIdx} className="break-words">
                    {renderInlineTokens(line)}
                  </div>
                ))}
              </div>
            );
        }
      })}
    </div>
  );
};
