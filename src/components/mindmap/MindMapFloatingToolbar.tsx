import React, { useEffect, useRef, useState } from 'react';
import {
  GitCommitHorizontal,
  Braces,
  SquareDashedBottom,
  LayoutGrid,
  Tag,
  CalendarClock,
  Plus,
  ChevronDown,
  Sparkles,
  MessageSquare,
  StickyNote,
  CheckSquare,
  Link2,
  ExternalLink,
  ImagePlus,
  Sigma,
  Paperclip,
} from 'lucide-react';

interface MindMapFloatingToolbarProps {
  selectedCount: number;
  hasSingleNode: boolean;
  canSummary: boolean;
  canBoundary: boolean;
  canTask: boolean;
  hasLabels?: boolean;
  hasTaskOrTodo?: boolean;
  isRelationshipMode: boolean;
  onRelationship: () => void;
  onSummary: () => void;
  onBoundary: () => void;
  onZone: () => void;
  onLabel: () => void;
  onTask: () => void;
  onFloatingTopic: () => void;
  onCallout: () => void;
  onNote: () => void;
  onTodo: () => void;
  onTopicLink: () => void;
  onFocusWebLink: () => void;
  onImage: () => void;
  onEquation: () => void;
  onAttachment: () => void;
}

interface PillIconBtnProps {
  icon: React.ReactNode;
  title: string;
  disabled?: boolean;
  active?: boolean;
  onClick: () => void;
}

const PillIconBtn: React.FC<PillIconBtnProps> = ({
  icon,
  title,
  disabled = false,
  active = false,
  onClick,
}) => (
  <button
    type="button"
    title={title}
    disabled={disabled}
    onClick={onClick}
    className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors ${
      disabled
        ? 'opacity-25 cursor-not-allowed text-slate-500'
        : active
        ? 'bg-sky-500/25 text-sky-300 border border-sky-400/50'
        : 'text-slate-300 hover:text-white hover:bg-white/10'
    }`}
  >
    {icon}
  </button>
);

interface InsertMenuRowProps {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}

const InsertMenuRow: React.FC<InsertMenuRowProps> = ({
  icon,
  label,
  shortcut,
  disabled = false,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`w-full px-2.5 py-1.5 rounded-md flex items-center justify-between text-[11px] transition-colors ${
      disabled
        ? 'opacity-30 cursor-not-allowed text-slate-500'
        : 'text-slate-200 hover:bg-white/10'
    }`}
  >
    <span className="flex items-center gap-2">
      {icon}
      <span>{label}</span>
    </span>
    {shortcut && <span className="text-[9px] font-mono text-slate-500">{shortcut}</span>}
  </button>
);

export const MindMapFloatingToolbar: React.FC<MindMapFloatingToolbarProps> = ({
  selectedCount,
  hasSingleNode,
  canSummary,
  canBoundary,
  canTask,
  hasLabels = false,
  hasTaskOrTodo = false,
  isRelationshipMode,
  onRelationship,
  onSummary,
  onBoundary,
  onZone,
  onLabel,
  onTask,
  onFloatingTopic,
  onCallout,
  onNote,
  onTodo,
  onTopicLink,
  onFocusWebLink,
  onImage,
  onEquation,
  onAttachment,
}) => {
  const [insertOpen, setInsertOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!insertOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setInsertOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInsertOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [insertOpen]);

  const runInsert = (fn: () => void) => {
    fn();
    setInsertOpen(false);
  };

  return (
    <div
      ref={wrapRef}
      className="absolute top-3.5 left-1/2 -translate-x-1/2 z-40 select-none"
    >
      {/* Xmind 同款悬浮居中玻璃胶囊：联系 / 概要 / 外框 / 分区 / 标签 / 任务 / + ▾ */}
      <div className="h-9 px-1.5 rounded-xl bg-slate-900/80 backdrop-blur-xl border border-white/[0.12] shadow-[0_8px_28px_rgba(0,0,0,0.55)] flex items-center gap-0.5">
        <PillIconBtn
          icon={<GitCommitHorizontal className="w-4 h-4" />}
          title="联系 (Ctrl+L)"
          disabled={selectedCount > 2}
          active={isRelationshipMode}
          onClick={onRelationship}
        />
        <PillIconBtn
          icon={<Braces className="w-4 h-4" />}
          title="概要 (Ctrl+])"
          disabled={!canSummary}
          onClick={onSummary}
        />
        <PillIconBtn
          icon={<SquareDashedBottom className="w-4 h-4" />}
          title="外框 (Ctrl+B)"
          disabled={!canBoundary}
          onClick={onBoundary}
        />
        <PillIconBtn
          icon={<LayoutGrid className="w-4 h-4" />}
          title="分区框"
          onClick={onZone}
        />

        <div className="w-px h-4 bg-white/10 mx-0.5" />

        <PillIconBtn
          icon={<Tag className="w-4 h-4" />}
          title="标签 (F3)"
          disabled={!hasSingleNode}
          active={hasLabels}
          onClick={onLabel}
        />
        <PillIconBtn
          icon={<CalendarClock className="w-4 h-4" />}
          title="任务 (Shift+T)"
          disabled={!canTask}
          active={hasTaskOrTodo}
          onClick={onTask}
        />

        <div className="w-px h-4 bg-white/10 mx-0.5" />

        <button
          type="button"
          title="插入"
          onClick={() => setInsertOpen((v) => !v)}
          className={`h-7 px-1.5 rounded-lg flex items-center gap-0.5 transition-colors ${
            insertOpen
              ? 'bg-white/15 text-white'
              : 'text-slate-300 hover:text-white hover:bg-white/10'
          }`}
        >
          <Plus className="w-4 h-4" />
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>
      </div>

      {/* + 插入下拉菜单 */}
      {insertOpen && (
        <div className="mt-1.5 w-48 p-1.5 rounded-xl border border-white/15 bg-slate-900/95 backdrop-blur-xl shadow-[0_14px_40px_rgba(0,0,0,0.7)] flex flex-col gap-0.5">
          <InsertMenuRow
            icon={<Sparkles className="w-3.5 h-3.5 text-violet-400" />}
            label="自由主题"
            shortcut="Ctrl+Shift+F"
            onClick={() => runInsert(onFloatingTopic)}
          />
          <InsertMenuRow
            icon={<MessageSquare className="w-3.5 h-3.5 text-amber-300" />}
            label="标注气泡"
            shortcut="Alt+C"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onCallout)}
          />
          <div className="my-1 h-px bg-white/10" />
          <InsertMenuRow
            icon={<StickyNote className="w-3.5 h-3.5 text-amber-300" />}
            label="笔记备注"
            shortcut="F4"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onNote)}
          />
          <InsertMenuRow
            icon={<CheckSquare className="w-3.5 h-3.5 text-emerald-400" />}
            label="待办复选"
            shortcut="Ctrl+T"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onTodo)}
          />
          <div className="my-1 h-px bg-white/10" />
          <InsertMenuRow
            icon={<Link2 className="w-3.5 h-3.5 text-cyan-300" />}
            label="主题内链"
            shortcut="Ctrl+Shift+K"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onTopicLink)}
          />
          <InsertMenuRow
            icon={<ExternalLink className="w-3.5 h-3.5 text-sky-300" />}
            label="网页/路径链接"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onFocusWebLink)}
          />
          <div className="my-1 h-px bg-white/10" />
          <InsertMenuRow
            icon={<ImagePlus className="w-3.5 h-3.5 text-indigo-300" />}
            label="本地图片"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onImage)}
          />
          <InsertMenuRow
            icon={<Sigma className="w-3.5 h-3.5 text-pink-300" />}
            label="公式"
            shortcut="F6"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onEquation)}
          />
          <InsertMenuRow
            icon={<Paperclip className="w-3.5 h-3.5 text-emerald-300" />}
            label="附件"
            disabled={!hasSingleNode}
            onClick={() => runInsert(onAttachment)}
          />
        </div>
      )}
    </div>
  );
};
