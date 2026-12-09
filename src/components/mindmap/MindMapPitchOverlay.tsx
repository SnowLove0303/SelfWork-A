import React, { useEffect, useMemo, useState } from 'react';
import katex from 'katex';
import {
  ChevronLeft,
  ChevronRight,
  CornerLeftUp,
  Maximize2,
  Minimize2,
  SkipForward,
  StickyNote,
  Timer,
  X,
} from 'lucide-react';
import type { MindMapNode } from '../../types/mindmap.ts';
import { MARKER_BY_ID } from './catalogs.ts';
import {
  buildPitchSlides,
  pitchBackParentTopic,
  pitchNextStep,
  pitchPreviousStep,
  pitchSkipCurrentBranch,
  type PitchThemeId,
} from './pitchEngine.ts';

interface MindMapPitchOverlayProps {
  root: MindMapNode;
  onExit: () => void;
}

const THEME_STYLES: Record<
  PitchThemeId,
  { bg: string; card: string; title: string; sub: string; accent: string; label: string }
> = {
  obsidian: {
    bg: 'bg-[#0b0f17] text-slate-100',
    card: 'bg-white/[0.04] border-white/10',
    title: 'text-white',
    sub: 'text-slate-400',
    accent: 'bg-sky-400',
    label: '深邃',
  },
  cobalt: {
    bg: 'bg-[#0a1628] text-sky-50',
    card: 'bg-sky-400/[0.08] border-sky-300/20',
    title: 'text-sky-50',
    sub: 'text-sky-200/75',
    accent: 'bg-cyan-400',
    label: '钴蓝',
  },
  editorial: {
    bg: 'bg-[#f8fafc] text-slate-900',
    card: 'bg-white border-slate-200 shadow-sm',
    title: 'text-slate-900',
    sub: 'text-slate-500',
    accent: 'bg-sky-600',
    label: '明亮',
  },
};

export const MindMapPitchOverlay: React.FC<MindMapPitchOverlayProps> = ({
  root,
  onExit,
}) => {
  const slides = useMemo(() => buildPitchSlides(root), [root]);
  const [slideIdx, setSlideIdx] = useState(0);
  const [themeId, setThemeId] = useState<PitchThemeId>('obsidian');
  const [showNotes, setShowNotes] = useState(false);
  const [isWindowed, setIsWindowed] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const formattedTimer = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
    elapsedSec % 60
  ).padStart(2, '0')}`;

  const safeIdx = Math.min(slides.length - 1, Math.max(0, slideIdx));
  const slide = slides[safeIdx];
  const nextSlide = safeIdx + 1 < slides.length ? slides[safeIdx + 1] : null;
  const theme = THEME_STYLES[themeId];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onExit();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setSlideIdx((cur) => pitchNextStep(slides, cur));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIdx((cur) => pitchPreviousStep(slides, cur));
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setSlideIdx((cur) => pitchBackParentTopic(slides, cur));
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSlideIdx((cur) => pitchSkipCurrentBranch(slides, cur));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [slides, onExit]);

  const equationHtml = useMemo(() => {
    if (!slide?.equation?.trim()) return '';
    try {
      return katex.renderToString(slide.equation, { throwOnError: false, displayMode: true });
    } catch {
      return '';
    }
  }, [slide?.equation]);

  if (!slide) return null;

  return (
    <div
      data-testid="mindmap-pitch-overlay"
      data-pitch-slide-idx={safeIdx}
      data-pitch-windowed={isWindowed ? 'true' : 'false'}
      className={
        isWindowed
          ? 'fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6 select-none'
          : `fixed inset-0 z-50 flex flex-col select-none transition-colors duration-200 ${theme.bg}`
      }
    >
      <div
        role={isWindowed ? 'dialog' : undefined}
        aria-modal={isWindowed ? true : undefined}
        className={
          isWindowed
            ? `w-full max-w-5xl h-[82vh] rounded-2xl border border-white/15 shadow-2xl overflow-hidden flex flex-col transition-colors duration-200 ${theme.bg}`
            : 'flex-1 min-h-0 flex flex-col'
        }
      >
      {/* Top Progress Bar */}
      <div className="h-1 w-full bg-black/20 shrink-0">
        <div
          style={{ width: `${((safeIdx + 1) / Math.max(1, slides.length)) * 100}%` }}
          className={`h-full transition-all duration-300 ${theme.accent}`}
        />
      </div>

      {/* Main Slide Canvas (+ Optional Presenter Dual-Pane) */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
      <div className="flex-1 flex flex-col items-center justify-center px-12 py-10 overflow-y-auto">
        {slide.kind === 'cover' ? (
          <div className="max-w-3xl text-center flex flex-col items-center gap-6">
            <div className={`w-14 h-1 rounded-full ${theme.accent}`} />
            <h1 className={`text-4xl md:text-5xl font-bold tracking-tight leading-tight ${theme.title}`}>
              {slide.title}
            </h1>
            {slide.image?.dataUrl && (
              <img
                src={slide.image.dataUrl}
                alt=""
                className="max-h-56 rounded-xl object-contain border border-white/10"
              />
            )}
            <div className={`text-sm tabular-nums ${theme.sub}`}>
              共 {slides.length} 页演示 · 空格或方向键翻页
            </div>
          </div>
        ) : (
          <div className="max-w-5xl w-full flex flex-col gap-6">
            {slide.breadcrumb.length > 0 && (
              <div className={`text-xs font-medium tracking-wide ${theme.sub}`}>
                {slide.breadcrumb.join('  /  ')}
              </div>
            )}
            <h2 className={`text-3xl font-bold tracking-tight ${theme.title}`}>
              {slide.title}
            </h2>

            {slide.image?.dataUrl && (
              <img
                src={slide.image.dataUrl}
                alt=""
                className="max-h-52 rounded-xl object-contain self-start border border-white/10"
              />
            )}
            {equationHtml && (
              <div
                className="py-2 px-4 rounded-lg bg-black/20 self-start"
                dangerouslySetInnerHTML={{ __html: equationHtml }}
              />
            )}

            {slide.bullets.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {slide.bullets.map((b, idx) => (
                  <div
                    key={b.id}
                    className={`p-4 rounded-[12px] border flex flex-col gap-2 ${theme.card}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-mono tabular-nums opacity-50">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className={`text-base font-semibold truncate ${theme.title}`}>
                          {b.title}
                        </span>
                      </div>
                      {b.childCount > 0 && (
                        <span className={`text-[11px] font-mono tabular-nums shrink-0 ${theme.sub}`}>
                          +{b.childCount}
                        </span>
                      )}
                    </div>
                    {(b.markers?.length || b.progress !== undefined) && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(b.markers ?? []).map((mid) => {
                          const m = MARKER_BY_ID.get(mid);
                          if (!m) return null;
                          return (
                            <span
                              key={mid}
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                              style={{ backgroundColor: `${m.color}25`, color: m.color }}
                            >
                              {m.symbol || m.label}
                            </span>
                          );
                        })}
                        {b.progress !== undefined && (
                          <span className="text-[11px] font-mono tabular-nums opacity-75">
                            进度 {b.progress}%
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Presenter Dual-Pane Notes & Next-Slide Preview */}
      {showNotes && (
        <aside
          data-testid="pitch-notes-drawer"
          className={`w-80 shrink-0 border-l p-4 flex flex-col gap-4 overflow-y-auto text-xs ${
            themeId === 'editorial'
              ? 'border-slate-200 bg-slate-100 text-slate-800'
              : 'border-white/10 bg-black/40 text-slate-200'
          }`}
        >
          <div
            className={`flex items-center justify-between border-b pb-2 ${
              themeId === 'editorial' ? 'border-slate-200' : 'border-white/10'
            }`}
          >
            <span
              className={`font-semibold flex items-center gap-1.5 ${
                themeId === 'editorial' ? 'text-amber-700' : 'text-amber-300'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span>演讲者控制台</span>
            </span>
            <span
              data-testid="pitch-presenter-timer"
              className={`font-mono tabular-nums text-[11px] flex items-center gap-1 ${
                themeId === 'editorial' ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              <Timer className={`w-3 h-3 ${themeId === 'editorial' ? 'text-sky-600' : 'text-sky-400'}`} />
              {formattedTimer}
            </span>
          </div>

          <div className="space-y-1.5">
            <div
              className={`text-[10px] uppercase tracking-wider ${
                themeId === 'editorial' ? 'text-slate-500' : 'text-slate-400'
              }`}
            >
              当前页演讲备注
            </div>
            <div
              className={`p-2.5 rounded-lg border whitespace-pre-wrap leading-relaxed min-h-[84px] ${
                themeId === 'editorial'
                  ? 'bg-white border-slate-200 text-slate-800'
                  : 'bg-black/35 border-white/10 text-slate-200'
              }`}
            >
              {slide.note?.trim() || '当前节点无演讲备注'}
            </div>
          </div>

          <div className="space-y-1.5">
            <div
              className={`text-[10px] uppercase tracking-wider ${
                themeId === 'editorial' ? 'text-slate-500' : 'text-slate-400'
              }`}
            >
              下一页预览
            </div>
            {nextSlide ? (
              <div
                className={`p-2.5 rounded-lg border space-y-1 ${
                  themeId === 'editorial'
                    ? 'bg-white border-slate-200'
                    : 'bg-white/5 border-white/10'
                }`}
              >
                <div
                  className={`font-semibold truncate ${
                    themeId === 'editorial' ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {nextSlide.title}
                </div>
                {nextSlide.bullets.slice(0, 3).map((b) => (
                  <div
                    key={b.id}
                    className={`text-[11px] truncate ${
                      themeId === 'editorial' ? 'text-slate-600' : 'text-slate-400'
                    }`}
                  >
                    • {b.title}
                  </div>
                ))}
              </div>
            ) : (
              <div
                className={`p-2.5 rounded-lg border ${
                  themeId === 'editorial'
                    ? 'bg-white border-slate-200 text-slate-500'
                    : 'bg-white/5 border-white/10 text-slate-500'
                }`}
              >
                已是最后一页
              </div>
            )}
          </div>
        </aside>
      )}
      </div>

      {/* Bottom Presenter Control Dock */}
      <div className="h-14 px-6 border-t border-white/10 flex items-center justify-between shrink-0 bg-black/25">
        <div className="flex items-center gap-1.5">
          {(['obsidian', 'cobalt', 'editorial'] as PitchThemeId[]).map((tid) => (
            <button
              key={tid}
              type="button"
              onClick={() => setThemeId(tid)}
              className={`h-7 px-2.5 rounded-[6px] text-xs transition-colors ${
                themeId === tid
                  ? 'bg-sky-500/25 text-sky-300 border border-sky-400/50'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              {THEME_STYLES[tid].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="pitch-prev-btn"
            disabled={safeIdx === 0}
            onClick={() => setSlideIdx((c) => pitchPreviousStep(slides, c))}
            title="上一页 (←)"
            className="h-8 w-8 rounded-[7px] flex items-center justify-center bg-white/10 hover:bg-white/20 disabled:opacity-30"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="min-w-[60px] text-center text-xs font-mono tabular-nums">
            {safeIdx + 1} / {slides.length}
          </span>
          <button
            type="button"
            data-testid="pitch-next-btn"
            disabled={safeIdx >= slides.length - 1}
            onClick={() => setSlideIdx((c) => pitchNextStep(slides, c))}
            title="下一页 (→)"
            className="h-8 w-8 rounded-[7px] flex items-center justify-center bg-white/10 hover:bg-white/20 disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((c) => pitchBackParentTopic(slides, c))}
            title="返回父主题 (Backspace)"
            className="h-8 px-2.5 rounded-[7px] text-xs flex items-center gap-1 bg-white/10 hover:bg-white/20"
          >
            <CornerLeftUp className="w-3.5 h-3.5" />
            <span>上级</span>
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((c) => pitchSkipCurrentBranch(slides, c))}
            title="跳过当前分支 (S)"
            className="h-8 px-2.5 rounded-[7px] text-xs flex items-center gap-1 bg-white/10 hover:bg-white/20"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>跳支</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="pitch-windowed-toggle-btn"
            onClick={() => setIsWindowed((v) => !v)}
            title={isWindowed ? '切换全屏演说' : '切换窗口化演说'}
            className={`h-7 px-2.5 rounded-[6px] text-xs flex items-center gap-1 ${
              isWindowed ? 'bg-sky-500/25 text-sky-200' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            {isWindowed ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            <span>{isWindowed ? '全屏' : '窗口'}</span>
          </button>
          <button
            type="button"
            data-testid="pitch-notes-toggle-btn"
            onClick={() => setShowNotes((v) => !v)}
            className={`h-7 px-2.5 rounded-[6px] text-xs flex items-center gap-1 ${
              showNotes ? 'bg-amber-500/25 text-amber-200' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            <StickyNote className="w-3.5 h-3.5" />
            <span>演讲者视图</span>
          </button>
          <button
            type="button"
            data-testid="pitch-exit-btn"
            onClick={onExit}
            className="h-7 px-3 rounded-[6px] text-xs bg-rose-500/20 text-rose-200 border border-rose-400/40 hover:bg-rose-500/30 flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>退出</span>
          </button>
        </div>
      </div>
      </div>
    </div>
  );
};
