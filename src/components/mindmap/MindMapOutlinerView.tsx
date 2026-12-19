import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type { MindMapFloatingNode, MindMapNode, MindMapZone } from '../../types/mindmap.ts';
import { resolveVerticalDropZone } from './canvasTools.ts';
import type { NodeDropPosition } from './treeOps.ts';
import { MARKER_BY_ID } from './catalogs.ts';
import type { NodeNumberingEntry } from './focusAndFilter.ts';
import { buildDocumentOutlineGroups } from './outlinerOps.ts';
import { DEFAULT_NUMBERING_GAP } from './themeCatalog.ts';

interface MindMapOutlinerViewProps {
  root: MindMapNode;
  floatingTopics?: MindMapFloatingNode[];
  zones?: MindMapZone[];
  selectedId: string | null;
  numberingMap?: ReadonlyMap<string, string>;
  numberingEntryMap?: ReadonlyMap<string, NodeNumberingEntry>;
  dataMasking?: boolean;
  onSelectNode: (id: string) => void;
  onUpdateTitle: (id: string, title: string) => void;
  onToggleCollapse: (id: string) => void;
  onToggleTodo: (id: string) => void;
  onToggleTodoPresence: (id: string) => void;
  onIndent: (id: string) => void;
  onOutdent: (id: string) => void;
  onAddNext: (id: string) => string | null;
  onAddChild: (id: string) => string | null;
  onAddFloatingTopic?: () => string | null;
  onDeleteNode: (id: string) => void;
  onMoveNode?: (draggedId: string, targetId: string, position: NodeDropPosition) => void;
  onOpenPopover: (kind: 'note' | 'task' | 'label', nodeId: string) => void;
}

export const MindMapOutlinerView: React.FC<MindMapOutlinerViewProps> = ({
  root,
  floatingTopics = [],
  zones = [],
  selectedId,
  numberingMap,
  numberingEntryMap,
  dataMasking = false,
  onSelectNode,
  onUpdateTitle,
  onToggleCollapse,
  onToggleTodo,
  onToggleTodoPresence,
  onIndent,
  onOutdent,
  onAddNext,
  onAddChild,
  onAddFloatingTopic,
  onDeleteNode,
  onMoveNode,
  onOpenPopover,
}) => {
  const [query, setQuery] = useState('');
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<{
    draggedId: string;
    targetId: string | null;
    zone: NodeDropPosition | null;
  } | null>(null);
  const inputRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const composingRef = useRef(false);

  const groups = useMemo(
    () => buildDocumentOutlineGroups({ root, floatingTopics, zones, searchQuery: query }),
    [root, floatingTopics, zones, query]
  );
  const rows = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const selectedRow = useMemo(
    () => rows.find((r) => r.node.id === selectedId) ?? null,
    [rows, selectedId]
  );

  useEffect(() => {
    if (!pendingFocusId) return;
    const el = inputRefs.current.get(pendingFocusId);
    if (el) {
      el.focus();
      el.select();
      setPendingFocusId(null);
    }
  }, [pendingFocusId, rows]);

  // Auto-grow is also needed on mount / view re-entry: an untouched row
  // otherwise stays at rows=1 and hides wrapped lines (OL-01/03).
  // Width changes (format panel toggle) re-run the same settle so heights
  // measured in a narrow column shrink back instead of staying inflated.
  const growRows = useCallback(() => {
    inputRefs.current.forEach((el) => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    });
  }, []);
  useEffect(growRows, [rows, growRows]);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => growRows());
    inputRefs.current.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [rows, growRows]);

  return (
    <div
      data-testid="mindmap-outliner-view"
      className="flex-1 flex flex-col h-full w-full overflow-hidden bg-canvas-default pt-14 px-6 pb-14"
    >
      <div className="max-w-4xl w-full mx-auto flex flex-col flex-1 min-h-0 rounded-[12px] border border-border-default bg-canvas-sidebar/70 overflow-hidden">
        {/* Outliner Action Strip */}
        <div className="h-11 px-4 border-b border-border-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选大纲..."
              className="w-full h-7 vk-input rounded-[6px] pl-8 pr-2.5 text-xs select-text"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="outliner-indent-btn"
              disabled={!selectedRow || selectedRow.depth === 0}
              onClick={() => selectedId && onIndent(selectedId)}
              title="缩进 (Tab)"
              className="h-7 px-2 rounded-[6px] text-xs vk-btn-ghost border border-border-default flex items-center gap-1 disabled:opacity-35"
            >
              <IndentIncrease className="w-3.5 h-3.5" />
              <span>缩进</span>
            </button>
            <button
              type="button"
              data-testid="outliner-outdent-btn"
              disabled={!selectedRow || selectedRow.depth <= 1}
              onClick={() => selectedId && onOutdent(selectedId)}
              title="升级 (Shift+Tab)"
              className="h-7 px-2 rounded-[6px] text-xs vk-btn-ghost border border-border-default flex items-center gap-1 disabled:opacity-35"
            >
              <IndentDecrease className="w-3.5 h-3.5" />
              <span>升级</span>
            </button>
            {onAddFloatingTopic && (
              <button
                type="button"
                data-testid="outliner-add-floating-btn"
                onClick={() => {
                  const created = onAddFloatingTopic();
                  if (created) setPendingFocusId(created);
                }}
                className="h-7 px-2 rounded-[6px] text-xs vk-btn-ghost border border-border-default flex items-center gap-1 text-violet-300 hover:text-violet-200"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>自由主题</span>
              </button>
            )}
            <button
              type="button"
              data-testid="outliner-add-btn"
              onClick={() => {
                const target = selectedId || root.id;
                const created = onAddNext(target);
                if (created) setPendingFocusId(created);
              }}
              className="h-7 px-2.5 rounded-[6px] text-xs font-medium vk-btn-primary flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新增</span>
            </button>
          </div>
        </div>

        {/* Editable Outline Tree Rows (Central Tree + Peer-Level Zone / Floating Topic Trees) */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1">
          {groups.map((group) => (
            <React.Fragment key={group.id}>
              {group.kind !== 'main' && (
                <div
                  data-outliner-group={group.kind}
                  data-outliner-zone-id={group.zoneId}
                  className="pt-3 pb-1 mt-2 border-t border-border-subtle flex items-center gap-2 px-2"
                >
                  <span
                    className={`w-2 h-2 shrink-0 ${
                      group.kind === 'zone' ? 'rounded-[2px]' : 'rotate-45 rounded-[1px]'
                    }`}
                    style={{
                      backgroundColor:
                        group.kind === 'zone' ? group.zoneColor || '#38BDF8' : '#A78BFA',
                    }}
                  />
                  <span className="text-[11px] font-medium text-fg-muted tracking-wide">
                    {group.kind === 'zone' ? `分区 · ${group.label}` : group.label}
                  </span>
                </div>
              )}
              {group.rows.map((row) => {
                const { node, depth, hasChildren, collapsed, treeKind } = row;
                const isFloatingRoot = treeKind === 'floating' && depth === 0;
                const isMainRootRow = (treeKind ?? 'main') === 'main' && depth === 0;
                const isMovableRow = Boolean(onMoveNode) && !isMainRootRow;
                const dropZone =
                  dragState?.targetId === node.id ? dragState.zone : null;
                const isSelected = selectedId === node.id;
                const numEntry = numberingEntryMap?.get(node.id);
                const numLabel = numEntry?.label ?? numberingMap?.get(node.id);
                const numGap = numEntry?.gap ?? DEFAULT_NUMBERING_GAP;
                const markers = (node.markers ?? [])
                  .map((id) => MARKER_BY_ID.get(id))
                  .filter((m): m is NonNullable<typeof m> => Boolean(m));

                return (
                  <div
                    key={node.id}
                    data-outliner-node={node.id}
                    data-outliner-depth={depth}
                    data-outliner-tree-kind={treeKind ?? 'main'}
                    data-outliner-drop-zone={dropZone ?? undefined}
                    style={{ paddingLeft: `${depth * 22 + 8}px` }}
                    onClick={() => onSelectNode(node.id)}
                    onDragOver={(e) => {
                      if (!onMoveNode || !dragState || dragState.draggedId === node.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nextZone = resolveVerticalDropZone({
                        relY: (e.clientY - rect.top) / Math.max(1, rect.height),
                        isRootLevel: depth === 0,
                      });
                      if (dragState.targetId !== node.id || dragState.zone !== nextZone) {
                        setDragState((prev) =>
                          prev ? { ...prev, targetId: node.id, zone: nextZone } : null
                        );
                      }
                    }}
                    onDrop={(e) => {
                      if (!onMoveNode) return;
                      e.preventDefault();
                      const srcId = dragState?.draggedId || e.dataTransfer.getData('text/plain');
                      const zone = dragState?.targetId === node.id ? dragState.zone : 'inside';
                      if (srcId && srcId !== node.id && zone) {
                        onMoveNode(srcId, node.id, zone);
                      }
                      setDragState(null);
                    }}
                    className={`group flex items-start gap-2 pr-2 py-1.5 rounded-[7px] transition-colors ${
                      dropZone === 'inside'
                        ? 'bg-emerald-500/20 border border-emerald-400/80'
                        : isSelected
                        ? 'bg-brand-subtle/80 border border-brand-border/60'
                        : 'hover:bg-mist-hover border border-transparent'
                    } ${
                      dropZone === 'before'
                        ? 'border-t-2 border-t-emerald-400'
                        : dropZone === 'after'
                        ? 'border-b-2 border-b-emerald-400'
                        : ''
                    }`}
                  >
                    {isMovableRow && (
                      <span
                        draggable
                        data-outliner-drag-handle={node.id}
                        title="拖拽调整层级或更换父级"
                        onDragStart={(e) => {
                          e.stopPropagation();
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', node.id);
                          setDragState({ draggedId: node.id, targetId: null, zone: null });
                        }}
                        onDragEnd={() => setDragState(null)}
                        onClick={(e) => e.stopPropagation()}
                        className="w-3.5 h-4 flex items-center justify-center text-fg-muted/50 hover:text-fg-primary cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <GripVertical className="w-3 h-3" />
                      </span>
                    )}
                    {/* Collapse Toggle */}
                    <button
                      type="button"
                      disabled={!hasChildren}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCollapse(node.id);
                      }}
                      className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                        hasChildren
                          ? 'text-fg-muted hover:text-fg-primary hover:bg-white/10'
                          : 'opacity-0 pointer-events-none'
                      }`}
                    >
                      {collapsed ? (
                        <ChevronRight className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {/* Bullet or Todo Checkbox */}
                    {node.todo ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTodo(node.id);
                        }}
                        className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 ${
                          node.todo.checked
                            ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                            : 'border-white/40 hover:border-sky-400'
                        }`}
                      >
                        {node.todo.checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </button>
                    ) : isFloatingRoot ? (
                      <span className="w-1.5 h-1.5 rotate-45 rounded-[1px] bg-violet-400 shrink-0" />
                    ) : (
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          depth === 0
                            ? 'bg-brand-primary'
                            : depth === 1
                            ? 'bg-sky-400'
                            : 'bg-fg-subtle'
                        }`}
                      />
                    )}

                    <div
                      className="flex-1 min-w-0 flex items-center"
                      style={numLabel ? { columnGap: `${numGap}px` } : undefined}
                    >
                      {numLabel && (
                        <span
                          data-outliner-numbering={numLabel}
                          data-numbering-gap={numGap}
                          className="text-[11px] font-mono tabular-nums text-sky-300/90 shrink-0"
                        >
                          {numLabel}
                        </span>
                      )}

                      {/* Inline Editable Title (multiline; Shift+Enter inserts a line break) */}
                      <textarea
                        ref={(el) => {
                          if (el) inputRefs.current.set(node.id, el);
                          else inputRefs.current.delete(node.id);
                        }}
                        data-outliner-input={node.id}
                        rows={1}
                        value={node.title}
                        title="Shift+Enter 换行，Enter 新增同级"
                        onFocus={() => onSelectNode(node.id)}
                        onChange={(e) => {
                          onUpdateTitle(node.id, e.target.value);
                          const ta = e.currentTarget;
                          ta.style.height = 'auto';
                          ta.style.height = `${ta.scrollHeight}px`;
                        }}
                        onCompositionStart={() => { composingRef.current = true; }}
                        onCompositionEnd={() => { composingRef.current = false; }}
                        onKeyDown={(e) => {
                          if (composingRef.current || e.nativeEvent.isComposing) return;
                          if (e.key === 'Tab') {
                            e.preventDefault();
                            e.stopPropagation();
                            if (e.shiftKey) onOutdent(node.id);
                            else onIndent(node.id);
                          } else if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            e.stopPropagation();
                            const created = onAddNext(node.id);
                            if (created) setPendingFocusId(created);
                          }
                          // Shift+Enter: native newline (canvas parity);
                          // this outliner no longer binds it to add-child.
                        }}
                        className={`vk-inline-editor flex-1 min-w-0 resize-none overflow-hidden whitespace-pre-wrap break-words select-text cursor-text leading-snug ${
                          depth === 0
                            ? 'text-[15px] font-semibold text-fg-primary'
                            : depth === 1
                            ? 'text-[13.5px] font-medium text-fg-primary'
                            : 'text-[12.5px] text-fg-secondary'
                        } ${node.todo?.checked ? 'line-through opacity-60' : ''} ${
                          dataMasking || node.masked ? 'blur-[4px]' : ''
                        }`}
                      />
                    </div>

                    {isFloatingRoot && (
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-[9.5px] text-violet-200 shrink-0">
                        自由
                      </span>
                    )}

                    {/* Inline Badges */}
                    {markers.slice(0, 3).map((m) => (
                      <span
                        key={m.id}
                        className="px-1 py-0.5 rounded text-[9.5px] font-semibold border shrink-0"
                        style={{
                          color: m.color,
                          borderColor: `${m.color}55`,
                          backgroundColor: `${m.color}20`,
                        }}
                      >
                        {m.symbol || m.label}
                      </span>
                    ))}
                    {node.task && (
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-200 text-[10px] font-mono tabular-nums shrink-0">
                        {node.task.progress ?? 0}%
                      </span>
                    )}
                    {node.note && (
                      <button
                        type="button"
                        title={node.note}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPopover('note', node.id);
                        }}
                        className="p-1 rounded text-amber-300/80 hover:bg-white/10 shrink-0"
                      >
                        <StickyNote className="w-3 h-3" />
                      </button>
                    )}

                    {/* Hover Quick Row Actions */}
                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-0.5 transition-opacity shrink-0">
                      <button
                        type="button"
                        title="添加子主题"
                        onClick={(e) => {
                          e.stopPropagation();
                          const created = onAddChild(node.id);
                          if (created) setPendingFocusId(created);
                        }}
                        className="p-1 rounded text-fg-muted hover:text-fg-primary hover:bg-white/10"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="切换待办"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTodoPresence(node.id);
                        }}
                        className="p-1 rounded text-fg-muted hover:text-emerald-300 hover:bg-white/10"
                      >
                        <CheckSquare className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="任务排期"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPopover('task', node.id);
                        }}
                        className="p-1 rounded text-fg-muted hover:text-violet-300 hover:bg-white/10"
                      >
                        <CalendarClock className="w-3 h-3" />
                      </button>
                      {(depth > 0 || treeKind === 'floating') && (
                        <button
                          type="button"
                          title="删除"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteNode(node.id);
                          }}
                          className="p-1 rounded text-fg-muted hover:text-rose-300 hover:bg-rose-500/15"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};
