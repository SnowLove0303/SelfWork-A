import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  Link2,
  Plus,
  Unlink2,
  X,
} from 'lucide-react';
import type { MindMapHistorySnapshot } from '../../types/mindmap.ts';
import { resolveVerticalDropZone } from './canvasTools.ts';
import type { NodeDropPosition } from './treeOps.ts';
import { computeLinearMultiSelection } from './multiSelectEngine.ts';
import {
  buildDocumentOutlineGroups,
  collectCollapsibleNodeIds,
} from './outlinerOps.ts';
import type { NodeDocBadgeInfo } from './useMindMapDocSynergy.ts';

export interface MindMapOutlineSidebarProps {
  width: number;
  snapshot: Pick<MindMapHistorySnapshot, 'root' | 'floatingTopics' | 'zones'>;
  selectedIds: string[];
  outlineSelectionAnchorRef: React.MutableRefObject<string | null>;
  syncOutlineFoldToCanvas: boolean;
  onToggleSyncFold: () => void;
  outlineCollapsedIds: Set<string>;
  onUpdateOutlineCollapsedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  nodeDocBadges: ReadonlyMap<string, NodeDocBadgeInfo>;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onToggleCollapse: (nodeId: string) => void;
  onCreateFloatingTopic: () => void;
  onDropNode: (draggedId: string, targetId: string, position: NodeDropPosition) => void;
  onFocusNode: (nodeId: string) => void;
  onSelectMultiNodes: (ids: string[]) => void;
  onClose: () => void;
}

export const MindMapOutlineSidebar: React.FC<MindMapOutlineSidebarProps> = ({
  width,
  snapshot,
  selectedIds,
  outlineSelectionAnchorRef,
  syncOutlineFoldToCanvas,
  onToggleSyncFold,
  outlineCollapsedIds,
  onUpdateOutlineCollapsedIds,
  nodeDocBadges,
  onExpandAll,
  onCollapseAll,
  onToggleCollapse,
  onCreateFloatingTopic,
  onDropNode,
  onFocusNode,
  onSelectMultiNodes,
  onClose,
}) => {
  const [dragState, setDragState] = useState<{
    draggedId: string;
    targetId: string | null;
    zone: NodeDropPosition | null;
  } | null>(null);

  const toggleOutlineRowFold = (nodeId: string) => {
    if (syncOutlineFoldToCanvas) {
      onToggleCollapse(nodeId);
    } else {
      onUpdateOutlineCollapsedIds((prev) => {
        const next = new Set(prev);
        if (next.has(nodeId)) next.delete(nodeId);
        else next.add(nodeId);
        return next;
      });
    }
  };

  const outlineGroups = buildDocumentOutlineGroups({
    root: snapshot.root,
    floatingTopics: snapshot.floatingTopics,
    zones: snapshot.zones,
    isNodeCollapsed: syncOutlineFoldToCanvas
      ? (n) => Boolean(n.collapsed)
      : (n) => outlineCollapsedIds.has(n.id),
  });
  const orderedOutlineIds = outlineGroups.flatMap((g) => g.rows.map((r) => r.node.id));

  return (
    <div
      style={{ width }}
      className="shrink-0 h-full vk-seam-r bg-canvas-sidebar flex flex-col overflow-hidden select-none min-w-0"
    >
      <div className="h-header px-3 vk-header-bar border-b border-border-subtle flex items-center justify-between gap-1 shrink-0">
        <span className="text-ui-md font-semibold text-fg-primary truncate">大纲导航</span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-testid="outline-fold-sync-toggle"
            aria-pressed={syncOutlineFoldToCanvas}
            onClick={onToggleSyncFold}
            title={
              syncOutlineFoldToCanvas
                ? '已开启：大纲折叠与画布同步（点击切回独立折叠）'
                : '当前：大纲独立折叠，不影响画布（点击切换为同步画布）'
            }
            className={`p-1 rounded-item transition-colors ${
              syncOutlineFoldToCanvas
                ? 'bg-brand-subtle text-intent-info-fg'
                : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover'
            }`}
          >
            {syncOutlineFoldToCanvas ? (
              <Link2 className="w-3.5 h-3.5" />
            ) : (
              <Unlink2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            data-testid="outline-expand-all-btn"
            onClick={() => {
              if (syncOutlineFoldToCanvas) {
                onExpandAll();
              } else {
                onUpdateOutlineCollapsedIds(new Set());
              }
            }}
            title="全部展开"
            className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="outline-collapse-all-btn"
            onClick={() => {
              if (syncOutlineFoldToCanvas) {
                onCollapseAll();
              } else {
                onUpdateOutlineCollapsedIds(
                  new Set(
                    collectCollapsibleNodeIds(snapshot.root, snapshot.floatingTopics, {
                      includeRoot: false,
                    })
                  )
                );
              }
            }}
            title="全部折叠（保留一级分支）"
            className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="outline-sidebar-add-floating-btn"
            onClick={onCreateFloatingTopic}
            title="新建自由主题"
            className="p-1 rounded-item text-fg-muted hover:text-violet-300 hover:bg-mist-hover"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="收起大纲导航"
            className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div data-testid="mindmap-outline-sidebar" className="flex-1 overflow-auto p-2">
        <div role="tree" aria-label="大纲导航" className="min-w-max space-y-0.5">
          {outlineGroups.map((group) => (
            <React.Fragment key={group.id}>
              {group.kind !== 'main' && (
                <div
                  data-outline-nav-group={group.kind}
                  data-outline-nav-zone-id={group.zoneId}
                  className="mt-2.5 pt-2 pb-1 px-2 border-t border-border-subtle flex items-center gap-1.5"
                >
                  <span
                    className={`w-1.5 h-1.5 shrink-0 ${
                      group.kind === 'zone' ? 'rounded-2xs' : 'rotate-45 rounded-hairline'
                    }`}
                    style={{
                      backgroundColor:
                        group.kind === 'zone' ? group.zoneColor || '#38BDF8' : '#A78BFA',
                    }}
                  />
                  <span className="text-ui-105 font-medium text-fg-muted whitespace-nowrap">
                    {group.kind === 'zone' ? `分区 · ${group.label}` : group.label}
                  </span>
                </div>
              )}
              {group.rows.map((row) => {
                const { node, depth, treeKind, hasChildren, collapsed, descendantCount } = row;
                const isCur = selectedIds.includes(node.id);
                const isFloatingRoot = treeKind === 'floating' && depth === 0;
                const isMainRootRow = (treeKind ?? 'main') === 'main' && depth === 0;
                const isRootLockedInSync =
                  hasChildren && syncOutlineFoldToCanvas && Boolean(node.isRoot);
                const canToggleFold = hasChildren && !isRootLockedInSync;
                const outlineDropZone =
                  dragState?.targetId === node.id ? dragState.zone : null;

                return (
                  <div
                    key={node.id}
                    role="treeitem"
                    tabIndex={0}
                    draggable={!isMainRootRow}
                    data-outline-nav-node={node.id}
                    data-outline-nav-depth={depth}
                    data-outline-nav-kind={treeKind ?? 'main'}
                    data-outline-has-children={hasChildren ? 'true' : 'false'}
                    data-outline-collapsed={collapsed ? 'true' : 'false'}
                    data-outline-selected={isCur ? 'true' : undefined}
                    data-outline-drop-zone={outlineDropZone ?? undefined}
                    aria-selected={isCur}
                    aria-expanded={canToggleFold ? !collapsed : undefined}
                    onDragStart={(e) => {
                      if (isMainRootRow) return;
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', node.id);
                      setDragState({
                        draggedId: node.id,
                        targetId: null,
                        zone: null,
                      });
                    }}
                    onDragOver={(e) => {
                      if (!dragState || dragState.draggedId === node.id) {
                        return;
                      }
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
                      e.preventDefault();
                      const srcId = dragState?.draggedId || e.dataTransfer.getData('text/plain');
                      const zone = dragState?.targetId === node.id ? dragState.zone : 'inside';
                      if (srcId && srcId !== node.id && zone) {
                        onDropNode(srcId, node.id, zone);
                      }
                      setDragState(null);
                    }}
                    onDragEnd={() => setDragState(null)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        outlineSelectionAnchorRef.current = node.id;
                        onFocusNode(node.id);
                      } else if (e.key === 'ArrowLeft' && canToggleFold && !collapsed) {
                        e.preventDefault();
                        toggleOutlineRowFold(node.id);
                      } else if (e.key === 'ArrowRight' && canToggleFold && collapsed) {
                        e.preventDefault();
                        toggleOutlineRowFold(node.id);
                      }
                    }}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey) {
                        e.preventDefault();
                        const res = computeLinearMultiSelection({
                          orderedIds: orderedOutlineIds,
                          selectedIds,
                          anchorId: outlineSelectionAnchorRef.current,
                          clickedId: node.id,
                          ctrlOrMeta: e.ctrlKey || e.metaKey,
                          shift: e.shiftKey,
                        });
                        outlineSelectionAnchorRef.current = res.nextAnchorId;
                        onSelectMultiNodes(res.nextSelectedIds);
                        return;
                      }
                      outlineSelectionAnchorRef.current = node.id;
                      onFocusNode(node.id);
                    }}
                    style={{ paddingLeft: `${6 + depth * 14}px` }}
                    className={`w-full text-left pr-2.5 py-1 rounded-item text-ui-sm transition-all duration-100 active:scale-[0.985] flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                      outlineDropZone === 'inside'
                        ? 'bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400'
                        : isCur
                        ? 'bg-brand-subtle text-intent-info-fg font-medium ring-1 ring-brand-primary/50'
                        : depth === 0
                        ? 'text-fg-primary font-semibold hover:bg-mist-hover'
                        : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                    } ${
                      outlineDropZone === 'before'
                        ? 'border-t-2 border-t-emerald-400'
                        : outlineDropZone === 'after'
                        ? 'border-b-2 border-b-emerald-400'
                        : ''
                    }`}
                    title={node.title}
                  >
                    {canToggleFold ? (
                      <button
                        type="button"
                        data-outline-fold-toggle={node.id}
                        aria-label={collapsed ? '展开下级' : '折叠下级'}
                        aria-expanded={!collapsed}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleOutlineRowFold(node.id);
                        }}
                        className="w-4 h-4 rounded-micro flex items-center justify-center shrink-0 text-fg-muted hover:text-fg-primary hover:bg-white/10 active:scale-90 transition-all duration-100"
                      >
                        {collapsed ? (
                          <ChevronRight className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    ) : isRootLockedInSync ? (
                      <span
                        data-outline-root-sync-locked="true"
                        title="同步画布模式下中心主题始终展开（请折叠一级分支或切回独立折叠）"
                        className="w-4 h-4 flex items-center justify-center shrink-0 text-fg-muted opacity-40"
                      >
                        <ChevronDown className="w-3 h-3" />
                      </span>
                    ) : (
                      <span className="w-4 h-4 flex items-center justify-center shrink-0">
                        {isFloatingRoot ? (
                          <span
                            className={`w-1.5 h-1.5 rotate-45 rounded-hairline ${
                              isCur ? 'bg-brand-primary' : 'bg-violet-400'
                            }`}
                          />
                        ) : (
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isCur
                                ? 'bg-brand-primary'
                                : depth === 0
                                ? 'bg-fg-secondary'
                                : 'bg-fg-subtle'
                            }`}
                          />
                        )}
                      </span>
                    )}
                    <span className="whitespace-nowrap">{node.title || '未命名主题'}</span>
                    {nodeDocBadges.has(node.id) && (
                      <span
                        data-outline-doc-badge={node.id}
                        title={`关联文档（${nodeDocBadges.get(node.id)?.wordCount ?? 0} 字）`}
                        className="ml-1 text-sky-400/90 shrink-0 flex items-center"
                      >
                        <FileText className="w-3 h-3" />
                      </span>
                    )}
                    {hasChildren && collapsed && descendantCount > 0 && (
                      <span
                        data-outline-collapsed-count={descendantCount}
                        className="ml-1 px-1 py-0 rounded text-ui-2xs font-mono bg-white/10 text-fg-muted shrink-0"
                      >
                        +{descendantCount}
                      </span>
                    )}
                    {isFloatingRoot && (
                      <span className="text-ui-3xs text-violet-300/80 shrink-0 ml-1">自由</span>
                    )}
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
