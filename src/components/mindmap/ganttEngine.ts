/**
 * L2 Gantt & Task Schedule Engine + RFC 5545 `.ics` Calendar Exporter.
 */

import type { MindMapNode } from '../../types/mindmap.ts';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function parseIsoDateMs(iso?: string): number | null {
  if (!iso || !ISO_DATE_RE.test(iso.trim())) return null;
  const [y, m, d] = iso.trim().split('-').map(Number);
  const dt = Date.UTC(y, m - 1, d);
  const verify = new Date(dt);
  if (
    verify.getUTCFullYear() !== y ||
    verify.getUTCMonth() !== m - 1 ||
    verify.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function formatIsoDateUtc(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(iso: string, deltaDays: number): string | null {
  const ms = parseIsoDateMs(iso);
  if (ms === null || !Number.isFinite(deltaDays)) return null;
  return formatIsoDateUtc(ms + Math.round(deltaDays) * DAY_MS);
}

export interface GanttTaskEntry {
  nodeId: string;
  title: string;
  breadcrumb: string;
  depth: number;
  status: 'todo' | 'doing' | 'done';
  priority?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  progress: number;
  startDate: string;
  endDate: string;
  hasExplicitDates: boolean;
  durationDays: number;
  assignee?: string;
  isOverdue: boolean;
  syncedTaskId?: string;
}

export function collectGanttEntries(
  root: MindMapNode,
  todayIso = new Date().toISOString().slice(0, 10)
): GanttTaskEntry[] {
  const todayMs = parseIsoDateMs(todayIso) ?? Date.UTC(2026, 0, 1);
  const defaultEndIso = formatIsoDateUtc(todayMs + 3 * DAY_MS);
  const out: GanttTaskEntry[] = [];

  const walk = (node: MindMapNode, depth: number, path: string[]) => {
    const hasTask = Boolean(node.task);
    const hasTodo = Boolean(node.todo);
    if (hasTask || hasTodo) {
      const status: 'todo' | 'doing' | 'done' = node.task
        ? node.task.status
        : node.todo?.checked
        ? 'done'
        : 'todo';
      const progress =
        node.task?.progress !== undefined
          ? Math.max(0, Math.min(100, Math.round(node.task.progress)))
          : status === 'done'
          ? 100
          : status === 'doing'
          ? 50
          : 0;

      const startMs = parseIsoDateMs(node.task?.startDate);
      const endMs = parseIsoDateMs(node.task?.endDate);
      const hasExplicitDates = startMs !== null || endMs !== null;

      let effStartMs = startMs ?? (endMs !== null ? endMs - 2 * DAY_MS : todayMs);
      let effEndMs = endMs ?? (startMs !== null ? startMs + 3 * DAY_MS : todayMs + 3 * DAY_MS);
      if (effEndMs < effStartMs) {
        const tmp = effStartMs;
        effStartMs = effEndMs;
        effEndMs = tmp;
      }

      const startDate = formatIsoDateUtc(effStartMs);
      const endDate = hasExplicitDates ? formatIsoDateUtc(effEndMs) : defaultEndIso;
      const durationDays = Math.max(1, Math.round((effEndMs - effStartMs) / DAY_MS) + 1);
      const isOverdue = hasExplicitDates && status !== 'done' && endDate < todayIso;

      out.push({
        nodeId: node.id,
        title: node.title || '未命名任务',
        breadcrumb: path.slice(1).join(' / ') || root.title,
        depth,
        status,
        priority: node.task?.priority,
        progress,
        startDate,
        endDate,
        hasExplicitDates,
        durationDays,
        assignee: node.task?.assignee,
        isOverdue,
        syncedTaskId: node.task?.syncedTaskId,
      });
    }
    const nextPath = [...path, node.title || '未命名'];
    for (const c of node.children ?? []) {
      walk(c, depth + 1, nextPath);
    }
  };

  walk(root, 0, []);
  return out;
}

export interface GanttTimelineAxis {
  axisStartMs: number;
  axisEndMs: number;
  totalDays: number;
  days: Array<{ iso: string; label: string; isWeekend: boolean }>;
}

export function computeGanttTimelineAxis(
  entries: GanttTaskEntry[],
  todayIso = new Date().toISOString().slice(0, 10)
): GanttTimelineAxis {
  const todayMs = parseIsoDateMs(todayIso) ?? Date.UTC(2026, 0, 1);
  let minMs = todayMs - 2 * DAY_MS;
  let maxMs = todayMs + 14 * DAY_MS;

  for (const e of entries) {
    const s = parseIsoDateMs(e.startDate);
    const end = parseIsoDateMs(e.endDate);
    if (s !== null) minMs = Math.min(minMs, s - 2 * DAY_MS);
    if (end !== null) maxMs = Math.max(maxMs, end + 3 * DAY_MS);
  }

  const totalDays = Math.max(14, Math.min(180, Math.round((maxMs - minMs) / DAY_MS) + 1));
  const days: GanttTimelineAxis['days'] = [];
  for (let i = 0; i < totalDays; i++) {
    const ms = minMs + i * DAY_MS;
    const dt = new Date(ms);
    const iso = formatIsoDateUtc(ms);
    const dow = dt.getUTCDay();
    days.push({
      iso,
      label: `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`,
      isWeekend: dow === 0 || dow === 6,
    });
  }

  return {
    axisStartMs: minMs,
    axisEndMs: minMs + (totalDays - 1) * DAY_MS,
    totalDays,
    days,
  };
}

export function computeGanttSummary(entries: GanttTaskEntry[]): {
  total: number;
  todo: number;
  doing: number;
  done: number;
  overdue: number;
  avgProgress: number;
} {
  const total = entries.length;
  let todo = 0;
  let doing = 0;
  let done = 0;
  let overdue = 0;
  let progressSum = 0;

  for (const e of entries) {
    if (e.status === 'done') done += 1;
    else if (e.status === 'doing') doing += 1;
    else todo += 1;
    if (e.isOverdue) overdue += 1;
    progressSum += e.progress;
  }

  return {
    total,
    todo,
    doing,
    done,
    overdue,
    avgProgress: total > 0 ? Math.round(progressSum / total) : 0,
  };
}

function escapeIcsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function exportGanttEntriesToIcs(docTitle: string, entries: GanttTaskEntry[]): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SelfWork//MindMap Gantt//CN',
    `X-WR-CALNAME:${escapeIcsText(docTitle || '思维导图任务')}`,
  ];

  for (const e of entries) {
    const startCompact = e.startDate.replace(/-/g, '');
    const endPlusOne = shiftIsoDate(e.endDate, 1) ?? e.endDate;
    const endCompact = endPlusOne.replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:selfwork-mm-${e.nodeId}@local`,
      `DTSTART;VALUE=DATE:${startCompact}`,
      `DTEND;VALUE=DATE:${endCompact}`,
      `SUMMARY:${escapeIcsText(e.title)}`,
      `DESCRIPTION:${escapeIcsText(`来源: ${docTitle} / ${e.breadcrumb} · 进度 ${e.progress}%`)}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
