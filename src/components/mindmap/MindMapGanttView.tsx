import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
} from 'lucide-react';
import type { MindMapNode, MindMapTask } from '../../types/mindmap.ts';
import {
  collectGanttEntries,
  computeGanttSummary,
  computeGanttTimelineAxis,
  exportGanttEntriesToIcs,
  parseIsoDateMs,
  shiftIsoDate,
} from './ganttEngine.ts';
import { revealSavedFile, saveTextFile } from '../../services/fileExport.ts';

interface MindMapGanttViewProps {
  docTitle: string;
  root: MindMapNode;
  onUpdateNodeTask: (nodeId: string, task: MindMapTask) => void;
  onAddTaskNode: () => void;
  onPushToWorkbenchTasks: () => Promise<{ createdCount: number; updatedCount: number }>;
  onPullFromWorkbenchTasks: () => Promise<{ updatedCount: number }>;
  onJumpToNode: (nodeId: string) => void;
}

const DAY_WIDTH = 34;
const DAY_MS = 86_400_000;

export const MindMapGanttView: React.FC<MindMapGanttViewProps> = ({
  docTitle,
  root,
  onUpdateNodeTask,
  onAddTaskNode,
  onPushToWorkbenchTasks,
  onPullFromWorkbenchTasks,
  onJumpToNode,
}) => {
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [savedIcsPath, setSavedIcsPath] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const entries = useMemo(() => collectGanttEntries(root, todayIso), [root, todayIso]);
  const summary = useMemo(() => computeGanttSummary(entries), [entries]);
  const axis = useMemo(() => computeGanttTimelineAxis(entries, todayIso), [entries, todayIso]);

  const handlePush = async () => {
    setIsSyncing(true);
    try {
      const res = await onPushToWorkbenchTasks();
      setSyncNotice(`已同步待办：新建 ${res.createdCount} · 更新 ${res.updatedCount}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePull = async () => {
    setIsSyncing(true);
    try {
      const res = await onPullFromWorkbenchTasks();
      setSyncNotice(`已从待办回拉 ${res.updatedCount} 项状态变更`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportIcs = async () => {
    setSavedIcsPath(null);
    const ics = exportGanttEntriesToIcs(docTitle, entries);
    const safeName = (docTitle || 'mindmap').replace(/[\\/:*?"<>|]/g, '_');
    try {
      const res = await saveTextFile({
        defaultName: `${safeName}.ics`,
        content: ics,
        mime: 'text/calendar;charset=utf-8',
        filters: [{ name: 'iCalendar 日历文件', extensions: ['ics'] }],
        title: '导出甘特图日历 (.ics)',
      });
      if (res.status === 'cancelled') {
        setSyncNotice('已取消导出 .ics');
      } else {
        setSavedIcsPath(res.isNativePath ? res.path : null);
        setSyncNotice(res.isNativePath ? `已保存：${res.path}` : `已导出 ${res.path}`);
      }
    } catch (err) {
      setSyncNotice(err instanceof Error ? `导出失败：${err.message}` : '导出 .ics 失败');
    }
  };

  const cycleStatus = (cur: 'todo' | 'doing' | 'done'): 'todo' | 'doing' | 'done' =>
    cur === 'todo' ? 'doing' : cur === 'doing' ? 'done' : 'todo';

  return (
    <div
      data-testid="mindmap-gantt-view"
      className="flex-1 flex flex-col h-full w-full overflow-hidden bg-canvas-default pt-14 px-5 pb-14"
    >
      <div className="flex-1 flex flex-col min-h-0 rounded-[12px] border border-border-default bg-canvas-sidebar/70 overflow-hidden">
        {/* KPI & Sync Action Strip */}
        <div className="h-12 px-4 border-b border-border-subtle flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-4 text-xs tabular-nums">
            <span className="text-fg-primary font-semibold">任务 {summary.total}</span>
            <span className="text-sky-300">进行 {summary.doing}</span>
            <span className="text-emerald-300">完成 {summary.done}</span>
            {summary.overdue > 0 && (
              <span className="text-rose-300">逾期 {summary.overdue}</span>
            )}
            <span className="text-fg-muted">均进度 {summary.avgProgress}%</span>
            {syncNotice && (
              <span
                data-testid="gantt-sync-notice"
                className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] inline-flex items-center gap-1.5"
              >
                <span className="truncate max-w-[260px]">{syncNotice}</span>
                {savedIcsPath && (
                  <button
                    type="button"
                    onClick={() => void revealSavedFile(savedIcsPath)}
                    className="underline text-emerald-100 hover:text-white cursor-pointer shrink-0"
                  >
                    打开目录
                  </button>
                )}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="gantt-add-task-btn"
              onClick={onAddTaskNode}
              className="h-7 px-2.5 rounded-[6px] text-xs vk-btn-ghost border border-border-default flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新增任务</span>
            </button>
            <button
              type="button"
              data-testid="gantt-push-tasks-btn"
              disabled={isSyncing || entries.length === 0}
              onClick={() => void handlePush()}
              title="将导图任务同步写入玄枢「待办清单」"
              className="h-7 px-2.5 rounded-[6px] text-xs font-medium vk-btn-primary flex items-center gap-1 disabled:opacity-40"
            >
              <ArrowUpFromLine className="w-3.5 h-3.5" />
              <span>同步至待办</span>
            </button>
            <button
              type="button"
              data-testid="gantt-pull-tasks-btn"
              disabled={isSyncing || entries.length === 0}
              onClick={() => void handlePull()}
              title="从玄枢「待办清单」回拉最新完成状态"
              className="h-7 px-2.5 rounded-[6px] text-xs vk-btn-ghost border border-border-default flex items-center gap-1 disabled:opacity-40"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              <span>回拉状态</span>
            </button>
            <button
              type="button"
              data-testid="gantt-export-ics-btn"
              disabled={entries.length === 0}
              onClick={() => void handleExportIcs()}
              className="h-7 px-2 rounded-[6px] text-xs vk-btn-ghost border border-border-default flex items-center gap-1 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ICS</span>
            </button>
          </div>
        </div>

        {/* Empty State vs Split Gantt Table */}
        {entries.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
            <Calendar className="w-8 h-8 text-fg-muted" />
            <div className="text-xs text-fg-muted">暂无带任务或待办属性的主题</div>
            <button
              type="button"
              onClick={onAddTaskNode}
              className="h-8 px-3.5 rounded-[7px] text-xs font-medium vk-btn-primary flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>创建任务节点</span>
            </button>
          </div>
        ) : (
          <div className="flex-1 flex overflow-hidden min-h-0">
            {/* Left Task Sheet */}
            <div className="w-[390px] shrink-0 border-r border-border-default flex flex-col overflow-hidden">
              <div className="h-9 px-3 border-b border-border-subtle flex items-center text-[11px] font-medium text-fg-muted bg-canvas-default/40 shrink-0">
                <span className="flex-1">任务主题</span>
                <span className="w-14 text-center">状态</span>
                <span className="w-24 text-center">截止日</span>
                <span className="w-12 text-right">进度</span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-border-subtle/50">
                {entries.map((e) => (
                  <div
                    key={e.nodeId}
                    data-gantt-row={e.nodeId}
                    className="h-11 px-3 flex items-center gap-2 text-xs hover:bg-mist-hover/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToNode(e.nodeId)}
                      title={e.breadcrumb}
                      className="flex-1 min-w-0 text-left truncate text-fg-primary hover:text-[#69aeee]"
                    >
                      {e.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextStatus = cycleStatus(e.status);
                        onUpdateNodeTask(e.nodeId, {
                          status: nextStatus,
                          priority: e.priority,
                          progress:
                            nextStatus === 'done'
                              ? 100
                              : nextStatus === 'doing'
                              ? Math.max(25, e.progress === 100 ? 50 : e.progress)
                              : 0,
                          startDate: e.startDate,
                          endDate: e.endDate,
                          assignee: e.assignee,
                          syncedTaskId: e.syncedTaskId,
                        });
                      }}
                      className={`w-14 h-6 rounded text-[10.5px] font-medium border shrink-0 ${
                        e.status === 'done'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : e.status === 'doing'
                          ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                          : 'bg-white/5 border-border-default text-fg-secondary'
                      }`}
                    >
                      {e.status === 'done' ? '完成' : e.status === 'doing' ? '进行' : '待办'}
                    </button>
                    <input
                      type="date"
                      value={e.endDate}
                      onChange={(ev) =>
                        onUpdateNodeTask(e.nodeId, {
                          status: e.status,
                          priority: e.priority,
                          progress: e.progress,
                          startDate: e.startDate,
                          endDate: ev.target.value || e.endDate,
                          assignee: e.assignee,
                          syncedTaskId: e.syncedTaskId,
                        })
                      }
                      className="w-24 h-6 px-1 rounded bg-black/30 border border-border-subtle text-[10.5px] font-mono tabular-nums text-fg-secondary outline-none focus:border-brand-primary shrink-0"
                    />
                    <span className="w-12 text-right font-mono tabular-nums text-[11px] text-fg-secondary shrink-0">
                      {e.progress}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right Horizontal Timeline Bars */}
            <div className="flex-1 overflow-auto min-w-0">
              <div style={{ width: `${axis.totalDays * DAY_WIDTH}px` }} className="min-w-full">
                {/* Day Header */}
                <div className="h-9 border-b border-border-subtle flex bg-canvas-default/40 sticky top-0 z-10">
                  {axis.days.map((d) => (
                    <div
                      key={d.iso}
                      style={{ width: DAY_WIDTH }}
                      className={`shrink-0 flex items-center justify-center text-[10px] font-mono tabular-nums border-r border-border-subtle/40 ${
                        d.iso === todayIso
                          ? 'bg-brand-subtle text-[#99c7f2] font-semibold'
                          : d.isWeekend
                          ? 'bg-white/[0.02] text-fg-subtle'
                          : 'text-fg-muted'
                      }`}
                    >
                      {d.label}
                    </div>
                  ))}
                </div>

                {/* Task Bars */}
                <div className="divide-y divide-border-subtle/50">
                  {entries.map((e) => {
                    const startMs = parseIsoDateMs(e.startDate) ?? axis.axisStartMs;
                    const offsetDays = Math.max(0, Math.round((startMs - axis.axisStartMs) / DAY_MS));
                    const leftPx = offsetDays * DAY_WIDTH + 3;
                    const barW = Math.max(DAY_WIDTH - 6, e.durationDays * DAY_WIDTH - 6);
                    const barColor = e.isOverdue
                      ? 'bg-rose-500/30 border-rose-400/70'
                      : e.status === 'done'
                      ? 'bg-emerald-500/30 border-emerald-400/70'
                      : e.status === 'doing'
                      ? 'bg-sky-500/30 border-sky-400/70'
                      : 'bg-indigo-500/25 border-indigo-400/60';
                    const fillColor = e.isOverdue
                      ? 'bg-rose-400/45'
                      : e.status === 'done'
                      ? 'bg-emerald-400/45'
                      : 'bg-sky-400/45';

                    const shiftBar = (delta: number) => {
                      const nextStart = shiftIsoDate(e.startDate, delta);
                      const nextEnd = shiftIsoDate(e.endDate, delta);
                      if (!nextStart || !nextEnd) return;
                      onUpdateNodeTask(e.nodeId, {
                        status: e.status,
                        priority: e.priority,
                        progress: e.progress,
                        startDate: nextStart,
                        endDate: nextEnd,
                        assignee: e.assignee,
                        syncedTaskId: e.syncedTaskId,
                      });
                    };

                    return (
                      <div key={e.nodeId} className="h-11 relative flex items-center">
                        <div
                          data-gantt-bar={e.nodeId}
                          style={{ left: `${leftPx}px`, width: `${barW}px` }}
                          className={`group/bar absolute h-6 rounded-[5px] border overflow-hidden flex items-center justify-between px-1.5 ${barColor}`}
                        >
                          <div
                            style={{ width: `${e.progress}%` }}
                            className={`absolute inset-y-0 left-0 pointer-events-none ${fillColor}`}
                          />
                          <button
                            type="button"
                            title="提前 1 天"
                            onClick={() => shiftBar(-1)}
                            className="relative z-10 opacity-0 group-hover/bar:opacity-100 p-0.5 rounded hover:bg-black/30 text-fg-primary"
                          >
                            <ChevronLeft className="w-3 h-3" />
                          </button>
                          <span className="relative z-10 text-[10.5px] font-medium text-fg-primary truncate px-1">
                            {e.title}
                          </span>
                          <button
                            type="button"
                            title="顺延 1 天"
                            onClick={() => shiftBar(1)}
                            className="relative z-10 opacity-0 group-hover/bar:opacity-100 p-0.5 rounded hover:bg-black/30 text-fg-primary"
                          >
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
