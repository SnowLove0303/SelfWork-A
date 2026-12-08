import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Plus,
  Search,
  Folder,
  FolderPlus,
  Trash2,
  Edit2,
  MoreVertical,
  Clock,
  FolderInput,
  Network,
  X,
  Check,
  RotateCcw,
  Upload,
  LayoutTemplate,
} from 'lucide-react';
import {
  MindMapPartition,
  MindMapDocument,
  MindMapNode,
  RECYCLE_BIN_PARTITION_ID,
} from '../../types/mindmap.ts';
import { PanelResizeHandle } from '../ui/PanelResizeHandle.tsx';
import { XuanshuPartitionIcon } from '../ui/XuanshuIcons.tsx';
import { useResizablePanel, useElementWidth } from '../../hooks/useResizablePanel.ts';
import {
  resolveToolbarDensity,
  computeElasticSlotWidth,
  type ToolbarDensityTier,
} from '../../utils/toolbarDensity.ts';

const MINDMAP_HEADER_DENSITY_POLICY: readonly ToolbarDensityTier<'comfortable' | 'compact'>[] = [
  { mode: 'comfortable', minWidth: 620 },
];

const MINDMAP_HEADER_COUNT_POLICY: readonly ToolbarDensityTier<'visible' | 'hidden'>[] = [
  { mode: 'visible', minWidth: 520 },
];

const MINDMAP_SEARCH_SLOT_POLICY = { reserved: 480, min: 88, max: 184 } as const;

interface MindMapPartitionViewProps {
  partitions: MindMapPartition[];
  documents: MindMapDocument[];
  activePartitionId: string;
  onSelectPartition: (id: string) => void;
  onCreatePartition: (name: string) => void;
  onRenamePartition: (id: string, newName: string) => void;
  onDeletePartition: (id: string) => void;
  onCreateDocument: (partitionId: string) => void;
  onOpenDocument: (id: string) => void;
  onRenameDocument: (id: string, newTitle: string) => void;
  onDeleteDocument: (id: string) => void;
  onMoveDocumentPartition: (docId: string, targetPartitionId: string) => void;
  onRestoreDocument?: (id: string) => void;
  onPermanentDeleteDocument?: (id: string) => void;
  onEmptyRecycleBin?: () => void;
  onOpenImport?: () => void;
  onOpenTemplates?: () => void;
}

// 计算单份思维导图的总节点数
function countNodes(node: MindMapNode): number {
  let count = 1;
  if (node.children) {
    for (const child of node.children) {
      count += countNodes(child);
    }
  }
  return count;
}

const MINI_BRANCH_COLORS = ['#328fe5', '#52aa6f', '#f4913a', '#9263e3', '#2ab3c4'];

/**
 * 动态 SVG 导图微缩预览（基于真实 root 分支结构绘制，替代静态假占位条）
 */
const MiniMindMapPreview: React.FC<{ root: MindMapNode; muted?: boolean }> = ({
  root,
  muted = false,
}) => {
  const branches = (root.children ?? []).slice(0, 5);
  const count = branches.length;
  const rootX = 54;
  const rootY = 48;
  const titleText = (root.title || '中心主题').slice(0, 8);

  return (
    <svg
      viewBox="0 0 220 96"
      className={`w-full h-full ${muted ? 'opacity-40' : 'opacity-90 group-hover:opacity-100'} transition-opacity`}
      aria-hidden="true"
    >
      {/* 分支贝塞尔曲线与子节点胶囊 */}
      {count > 0 ? (
        branches.map((branch, idx) => {
          const step = count === 1 ? 0 : 64 / (count - 1);
          const by = count === 1 ? rootY : 16 + idx * step;
          const bx = 128;
          const color = muted ? '#7c838b' : MINI_BRANCH_COLORS[idx % MINI_BRANCH_COLORS.length];
          const subCount = Math.min(2, branch.children?.length ?? 0);
          const barW = Math.min(44, Math.max(22, (branch.title?.length ?? 4) * 4.5));

          return (
            <g key={branch.id}>
              <path
                d={`M ${rootX + 28} ${rootY} C ${rootX + 52} ${rootY}, ${bx - 24} ${by}, ${bx} ${by}`}
                fill="none"
                stroke={color}
                strokeWidth="1.5"
                strokeOpacity="0.65"
              />
              <rect
                x={bx}
                y={by - 5}
                width={barW}
                height="10"
                rx="3"
                fill={color}
                fillOpacity="0.22"
                stroke={color}
                strokeOpacity="0.55"
                strokeWidth="0.9"
              />
              {subCount > 0 &&
                Array.from({ length: subCount }).map((_, sIdx) => {
                  const sy = by + (subCount === 1 ? 0 : sIdx === 0 ? -5 : 5);
                  const sx = bx + barW + 12;
                  return (
                    <g key={sIdx}>
                      <path
                        d={`M ${bx + barW} ${by} C ${bx + barW + 6} ${by}, ${sx - 6} ${sy}, ${sx} ${sy}`}
                        fill="none"
                        stroke={color}
                        strokeWidth="1"
                        strokeOpacity="0.45"
                      />
                      <rect
                        x={sx}
                        y={sy - 2.5}
                        width={16 - sIdx * 3}
                        height="5"
                        rx="2"
                        fill="#a8aeb5"
                        fillOpacity="0.28"
                      />
                    </g>
                  );
                })}
            </g>
          );
        })
      ) : (
        <g opacity="0.45">
          <path d="M 82 48 C 102 48, 108 32, 128 32" fill="none" stroke="#7c838b" strokeWidth="1.2" />
          <path d="M 82 48 C 102 48, 108 64, 128 64" fill="none" stroke="#7c838b" strokeWidth="1.2" />
          <rect x="128" y="28" width="32" height="8" rx="3" fill="#383c40" />
          <rect x="128" y="60" width="26" height="8" rx="3" fill="#383c40" />
        </g>
      )}

      {/* 中心主题胶囊 */}
      <rect
        x={rootX - 34}
        y={rootY - 12}
        width="64"
        height="24"
        rx="6"
        fill={muted ? '#2b2f33' : '#263342'}
        stroke={muted ? '#4e5459' : '#328fe5'}
        strokeWidth="1.2"
      />
      <text
        x={rootX - 2}
        y={rootY + 3.5}
        textAnchor="middle"
        fill={muted ? '#a8aeb5' : '#e4e7eb'}
        fontSize="8.5"
        fontWeight="600"
      >
        {titleText}
      </text>
    </svg>
  );
};

// 格式化友好时间提示
function formatTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export const MindMapPartitionView: React.FC<MindMapPartitionViewProps> = ({
  partitions,
  documents,
  activePartitionId,
  onSelectPartition,
  onCreatePartition,
  onRenamePartition,
  onDeletePartition,
  onCreateDocument,
  onOpenDocument,
  onRenameDocument,
  onDeleteDocument,
  onMoveDocumentPartition,
  onRestoreDocument,
  onPermanentDeleteDocument,
  onEmptyRecycleBin,
  onOpenImport,
  onOpenTemplates,
}) => {
  // 搜索关键字
  const [searchQuery, setSearchQuery] = useState('');

  // 分区创建与重命名状态
  const [isCreatingPartition, setIsCreatingPartition] = useState(false);
  const [newPartitionName, setNewPartitionName] = useState('');
  const [renamingPartitionId, setRenamingPartitionId] = useState<string | null>(null);
  const [editingPartitionName, setEditingPartitionName] = useState('');

  // 导图卡片重命名与菜单状态
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [editingDocTitle, setEditingDocTitle] = useState('');
  const [activeMenuDocId, setActiveMenuDocId] = useState<string | null>(null);
  const [movingDocId, setMovingDocId] = useState<string | null>(null);

  const partitionInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const partitionContainerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const stageWidth = useElementWidth(stageRef);
  const isCompactStageHeader =
    resolveToolbarDensity(stageWidth, MINDMAP_HEADER_DENSITY_POLICY, 'compact') === 'compact';
  const showStageCount =
    resolveToolbarDensity(stageWidth, MINDMAP_HEADER_COUNT_POLICY, 'hidden') === 'visible';
  const searchSlotWidth = computeElasticSlotWidth(
    stageWidth,
    MINDMAP_SEARCH_SLOT_POLICY.reserved,
    MINDMAP_SEARCH_SLOT_POLICY.min,
    MINDMAP_SEARCH_SLOT_POLICY.max
  );
  const partitionSidebarResize = useResizablePanel({
    id: 'mindmap-partitions',
    defaultWidth: 224,
    minWidth: 168,
    maxWidth: 340,
    containerRef: partitionContainerRef,
    minRemainingWidth: 460,
    direction: 'right',
  });

  useEffect(() => {
    if (isCreatingPartition && partitionInputRef.current) {
      partitionInputRef.current.focus();
    }
  }, [isCreatingPartition]);

  useEffect(() => {
    if (renamingDocId && docInputRef.current) {
      docInputRef.current.focus();
      docInputRef.current.select();
    }
  }, [renamingDocId]);

  // 文档区分流：活跃文档 vs 已回收文档
  const activeDocs = useMemo(() => documents.filter((d) => !d.isDeleted), [documents]);
  const deletedDocs = useMemo(() => documents.filter((d) => Boolean(d.isDeleted)), [documents]);
  const isViewingRecycleBin = activePartitionId === RECYCLE_BIN_PARTITION_ID;

  // 分区 ID 到名称的映射
  const partitionMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of partitions) {
      map[p.id] = p.name;
    }
    return map;
  }, [partitions]);

  // 计算每个分区所含活跃文档数
  const partitionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of partitions) {
      counts[p.id] = 0;
    }
    for (const doc of activeDocs) {
      if (counts[doc.partitionId] !== undefined) {
        counts[doc.partitionId] += 1;
      }
    }
    return counts;
  }, [partitions, activeDocs]);

  // 过滤当前展示的文档集
  const currentDocs = useMemo(() => {
    if (isViewingRecycleBin) {
      return deletedDocs
        .filter((doc) => {
          if (!searchQuery.trim()) return true;
          return doc.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
        })
        .sort((a, b) => (b.deletedAt || b.updatedAt) - (a.deletedAt || a.updatedAt));
    }
    return activeDocs
      .filter((doc) => doc.partitionId === activePartitionId)
      .filter((doc) => {
        if (!searchQuery.trim()) return true;
        return doc.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [activeDocs, deletedDocs, isViewingRecycleBin, activePartitionId, searchQuery]);

  const activePartition = useMemo(() => {
    return partitions.find((p) => p.id === activePartitionId) || partitions[0];
  }, [partitions, activePartitionId]);

  // 处理分区提交创建
  const handleConfirmCreatePartition = () => {
    const trimmed = newPartitionName.trim();
    if (trimmed) {
      onCreatePartition(trimmed);
      setNewPartitionName('');
      setIsCreatingPartition(false);
    }
  };

  // 处理分区重命名提交
  const handleConfirmRenamePartition = (id: string) => {
    const trimmed = editingPartitionName.trim();
    if (trimmed) {
      onRenamePartition(id, trimmed);
    }
    setRenamingPartitionId(null);
  };

  // 处理导图重命名提交
  const handleConfirmRenameDoc = (id: string) => {
    const trimmed = editingDocTitle.trim();
    if (trimmed) {
      onRenameDocument(id, trimmed);
    }
    setRenamingDocId(null);
  };

  return (
    <div
      ref={partitionContainerRef}
      className="flex h-full w-full vk-stage-ambient text-fg-primary select-none overflow-hidden min-w-0"
    >
      {/* ================= 左侧分区管理侧栏（总宽守恒自由伸缩） ================= */}
      <div
        style={{ width: partitionSidebarResize.width }}
        className="flex-shrink-0 flex flex-col vk-seam-r vk-sidebar-surface min-w-0 overflow-hidden"
      >
        {/* 侧栏顶标：严格对齐 h-[49px] 水平基线 */}
        <div className="h-[49px] px-3.5 flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <XuanshuPartitionIcon tone="subtle" className="w-[17px] h-[17px] shrink-0" />
            <h2 className="text-[13px] font-semibold text-fg-primary tracking-tight shrink-0 whitespace-nowrap">
              分区管理
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsCreatingPartition(true);
              setNewPartitionName('');
            }}
            title="新建分区"
            className="flex items-center gap-1 h-7 px-2 rounded-[6px] text-xs font-medium vk-btn-ghost shrink-0 whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5 shrink-0 text-fg-secondary" />
            <span>分区</span>
          </button>
        </div>

        {/* 分区创建输入框 */}
        {isCreatingPartition && (
          <div className="px-2.5 pt-2.5">
            <div className="flex items-center gap-1 p-1 rounded-[6px] bg-canvas-inset border border-brand-primary">
              <input
                ref={partitionInputRef}
                type="text"
                placeholder="分区名称..."
                value={newPartitionName}
                onChange={(e) => setNewPartitionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmCreatePartition();
                  if (e.key === 'Escape') setIsCreatingPartition(false);
                }}
                className="w-full bg-transparent px-1.5 py-0.5 text-xs text-fg-primary placeholder-fg-muted outline-none"
              />
              <button
                onClick={handleConfirmCreatePartition}
                className="p-1 text-brand-primary hover:bg-mist-hover rounded-[4px]"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsCreatingPartition(false)}
                className="p-1 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-[4px]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 分区列表 */}
        <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-0.5">
          {partitions.map((partition) => {
            const isActive = !isViewingRecycleBin && partition.id === activePartitionId;
            const count = partitionCounts[partition.id] || 0;
            const isRenaming = renamingPartitionId === partition.id;

            return (
              <div
                key={partition.id}
                onClick={() => onSelectPartition(partition.id)}
                className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-[7px] cursor-pointer text-[12.5px] transition-all ${
                  isActive
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'border border-transparent text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Folder
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      isActive ? 'text-brand-primary' : 'text-fg-muted group-hover:text-fg-secondary'
                    }`}
                  />
                  {isRenaming ? (
                    <input
                      type="text"
                      value={editingPartitionName}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingPartitionName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmRenamePartition(partition.id);
                        if (e.key === 'Escape') setRenamingPartitionId(null);
                      }}
                      onBlur={() => handleConfirmRenamePartition(partition.id)}
                      className="vk-input rounded-[4px] px-1.5 py-0.5 text-xs w-28"
                    />
                  ) : (
                    <span className="truncate">{partition.name}</span>
                  )}
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <span className="px-1 text-[11px] tabular-nums text-fg-muted/75">
                    {count}
                  </span>

                  {!partition.isDefault && (
                    <div
                      className="hidden group-hover:flex items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => {
                          setRenamingPartitionId(partition.id);
                          setEditingPartitionName(partition.name);
                        }}
                        title="重命名分区"
                        className="p-1 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-[4px]"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => onDeletePartition(partition.id)}
                        title="删除分区"
                        className="p-1 text-fg-muted hover:text-[#f29999] hover:bg-[#e95454]/[0.12] rounded-[4px]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* 底部独立回收站入口 */}
        <div className="p-2 border-t border-border-subtle shrink-0">
          <div
            onClick={() => onSelectPartition(RECYCLE_BIN_PARTITION_ID)}
            className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-[6px] cursor-pointer text-[12.5px] transition-colors ${
              isViewingRecycleBin
                ? 'bg-[#e95454]/[0.14] text-[#f29999] font-medium'
                : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Trash2
                className={`w-3.5 h-3.5 flex-shrink-0 ${
                  isViewingRecycleBin ? 'text-[#e95454]' : 'text-fg-muted group-hover:text-fg-secondary'
                }`}
              />
              <span className="truncate">回收站</span>
            </div>
            <span
              className={`px-1 text-[11px] tabular-nums ${
                isViewingRecycleBin ? 'text-[#f6bbbb]' : 'text-fg-muted/75'
              }`}
            >
              {deletedDocs.length}
            </span>
          </div>
        </div>
      </div>

      <PanelResizeHandle
        isDragging={partitionSidebarResize.isDragging}
        onPointerDown={partitionSidebarResize.handlePointerDown}
        onDoubleClick={partitionSidebarResize.resetWidth}
        onKeyDown={partitionSidebarResize.handleKeyDown}
        ariaLabel="调整思维导图分区侧栏宽度"
      />

      {/* ================= 右侧导图卡片大盘 ================= */}
      <div
        ref={stageRef}
        className="flex-1 flex flex-col min-w-0 vk-stage-ambient overflow-hidden"
      >
        {/* 顶部工具栏：严格对齐 h-[49px] 与 L1 统一呼吸留白，长分区名安全截断且搜索框弹性收缩 */}
        <div className="h-[49px] vk-stage-gutter-x vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
            <h2
              title={isViewingRecycleBin ? '回收站' : activePartition?.name || '思维导图'}
              className={`text-[13px] font-semibold tracking-tight truncate whitespace-nowrap ${
                isViewingRecycleBin ? 'text-[#f29999]' : 'text-fg-primary'
              }`}
            >
              {isViewingRecycleBin ? '回收站' : activePartition?.name || '思维导图'}
            </h2>
            {showStageCount && (
              <span
                className={`text-[11.5px] tabular-nums shrink-0 whitespace-nowrap ${
                  isViewingRecycleBin ? 'text-[#f29999]' : 'text-fg-muted'
                }`}
              >
                {currentDocs.length} 篇
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div style={{ width: searchSlotWidth }} className="relative shrink-0">
              <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  isCompactStageHeader
                    ? '搜索...'
                    : isViewingRecycleBin
                    ? '搜索回收站导图...'
                    : '搜索导图...'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-7 vk-input rounded-[6px] pl-8 pr-7 text-xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-fg-muted hover:text-fg-primary rounded"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {!isViewingRecycleBin && onOpenTemplates && (
              <button
                type="button"
                data-testid="partition-template-btn"
                onClick={onOpenTemplates}
                title="从模板新建导图"
                className="flex items-center gap-1 h-7 px-2 rounded-[6px] text-xs font-medium vk-btn-ghost border border-border-default shrink-0 whitespace-nowrap"
              >
                <LayoutTemplate className="w-3.5 h-3.5 shrink-0" />
                {!isCompactStageHeader && <span>模板</span>}
              </button>
            )}

            {!isViewingRecycleBin && onOpenImport && (
              <button
                type="button"
                data-testid="partition-import-btn"
                onClick={onOpenImport}
                title="导入 .xmind / OPML / Markdown / JSON"
                className="flex items-center gap-1 h-7 px-2 rounded-[6px] text-xs font-medium vk-btn-ghost border border-border-default shrink-0 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                {!isCompactStageHeader && <span>导入</span>}
              </button>
            )}

            {!isViewingRecycleBin && (
              <button
                type="button"
                onClick={() => onCreateDocument(activePartitionId)}
                className="flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-medium vk-btn-primary shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>新建导图</span>
              </button>
            )}

            {isViewingRecycleBin && deletedDocs.length > 0 && onEmptyRecycleBin && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('确定要清空回收站吗？此操作将永久彻底销毁所有已废弃导图，不可撤销。')) {
                    onEmptyRecycleBin();
                  }
                }}
                className="flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-medium bg-[#e95454]/[0.12] hover:bg-[#e95454]/[0.22] text-[#f29999] hover:text-white border border-[#e95454]/30 transition-colors shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>清空回收站</span>
              </button>
            )}
          </div>
        </div>

        {/* 导图卡片网格容器 */}
        {isViewingRecycleBin && currentDocs.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 min-w-0">
            <div className="p-3.5 rounded-[10px] bg-canvas-elevated border border-border-default mb-3">
              <Trash2 className="w-7 h-7 text-fg-muted" />
            </div>
            <span className="text-xs text-fg-muted">回收站为空</span>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto vk-stage-gutter-x py-5 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-4">
              {/* 常规模式首卡：+ 新建导图（无框微凹槽，告别粗糙虚线框） */}
              {!isViewingRecycleBin && (
                <button
                  type="button"
                  onClick={() => onCreateDocument(activePartitionId)}
                  className="group relative flex flex-col items-center justify-center h-44 rounded-[12px] vk-tile-add cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-[10px] bg-white/[0.045] group-hover:bg-brand-subtle text-fg-muted group-hover:text-[#7cc4ff] flex items-center justify-center transition-colors">
                    <Plus className="w-5 h-5" />
                  </div>
                  <span className="mt-2.5 text-xs font-medium text-fg-muted group-hover:text-fg-primary transition-colors">
                    新建思维导图
                  </span>
                </button>
              )}

              {/* 回收站专属卡片网格 */}
              {isViewingRecycleBin &&
                currentDocs.map((doc) => {
                  const nodeTotal = countNodes(doc.root);
                  const origPartitionName = partitionMap[doc.partitionId] || '默认分区';

                  return (
                    <div
                      key={doc.id}
                      className="group relative flex flex-col h-48 rounded-[10px] vk-tile overflow-hidden"
                    >
                      <div className="flex-1 flex items-center justify-center vk-well-dots border-b border-border-subtle px-2">
                        <MiniMindMapPreview root={doc.root} muted />
                      </div>

                      <div className="p-3 flex flex-col justify-between bg-transparent">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[12.5px] font-medium text-fg-secondary truncate" title={doc.title}>
                            {doc.title}
                          </h3>
                          <span className="text-[10px] px-1.5 py-0.2 rounded-[4px] bg-canvas-inset text-fg-muted border border-border-subtle shrink-0 truncate max-w-[80px]">
                            {origPartitionName}
                          </span>
                        </div>

                        <div className="flex items-center justify-between mt-1 text-[10.5px] text-fg-muted tabular-nums">
                          <span>删除于 {formatTime(doc.deletedAt || doc.updatedAt)}</span>
                          <span>{nodeTotal} 节点</span>
                        </div>

                        <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-border-subtle">
                          <button
                            type="button"
                            onClick={() => onRestoreDocument?.(doc.id)}
                            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-[5px] text-[11px] font-medium vk-btn"
                            title="还原至原分区"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>恢复</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`确定要彻底删除导图“${doc.title}”吗？此操作不可撤销。`)) {
                                onPermanentDeleteDocument?.(doc.id);
                              }
                            }}
                            className="flex-1 flex items-center justify-center gap-1 py-1 rounded-[5px] text-[11px] font-medium bg-[#e95454]/[0.12] hover:bg-[#e95454]/[0.22] text-[#f29999] hover:text-white border border-[#e95454]/25 transition-colors"
                            title="彻底物理删除"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>彻底删除</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

              {/* 常规已有思维导图卡片 */}
              {!isViewingRecycleBin &&
                currentDocs.map((doc) => {
                  const nodeTotal = countNodes(doc.root);
                  const isRenaming = renamingDocId === doc.id;
                  const isMenuOpen = activeMenuDocId === doc.id;
                  const isMoving = movingDocId === doc.id;

                  return (
                    <div
                      key={doc.id}
                      onClick={() => onOpenDocument(doc.id)}
                      className="group relative flex flex-col h-44 rounded-[10px] vk-tile cursor-pointer overflow-hidden"
                    >
                      {/* 真实动态 SVG 导图缩略图预览区（带工程微点阵内凹画布质感） */}
                      <div className="flex-1 flex items-center justify-center vk-well-dots relative border-b border-border-subtle px-2 transition-colors">
                        <MiniMindMapPreview root={doc.root} />
                      </div>

                      {/* 卡片信息底栏 */}
                      <div className="p-3 flex flex-col justify-between bg-transparent">
                        <div className="flex items-center justify-between gap-2">
                          {isRenaming ? (
                            <input
                              ref={docInputRef}
                              type="text"
                              value={editingDocTitle}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setEditingDocTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleConfirmRenameDoc(doc.id);
                                if (e.key === 'Escape') setRenamingDocId(null);
                              }}
                              onBlur={() => handleConfirmRenameDoc(doc.id)}
                              className="vk-input rounded-[4px] px-1.5 py-0.5 text-xs w-full"
                            />
                          ) : (
                            <h3
                              title={doc.title}
                              data-mindmap-card-title={doc.title}
                              className="text-[12.5px] font-medium text-fg-primary truncate"
                            >
                              {doc.title}
                            </h3>
                          )}

                          <div
                            className="relative flex-shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() =>
                                setActiveMenuDocId(isMenuOpen ? null : doc.id)
                              }
                              className="p-1 rounded-[5px] text-fg-muted hover:text-fg-primary hover:bg-mist-hover opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>

                            {isMenuOpen && (
                              <div className="absolute right-0 bottom-full mb-1 w-32 rounded-[8px] vk-surface-popover py-1 z-30">
                                <button
                                  onClick={() => {
                                    setRenamingDocId(doc.id);
                                    setEditingDocTitle(doc.title);
                                    setActiveMenuDocId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover"
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>重命名</span>
                                </button>
                                <button
                                  onClick={() => {
                                    setMovingDocId(doc.id);
                                    setActiveMenuDocId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover"
                                >
                                  <FolderInput className="w-3 h-3" />
                                  <span>移动分区</span>
                                </button>
                                <div className="h-px bg-border-subtle my-1" />
                                <button
                                  onClick={() => {
                                    onDeleteDocument(doc.id);
                                    setActiveMenuDocId(null);
                                  }}
                                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-[#f29999] hover:bg-[#e95454]/[0.12]"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>移入回收站</span>
                                </button>
                              </div>
                            )}

                            {isMoving && (
                              <div className="absolute right-0 bottom-full mb-1 w-40 rounded-[8px] vk-surface-popover py-1 z-30">
                                <div className="px-3 py-1 text-[10.5px] text-fg-muted border-b border-border-subtle">
                                  移动至目标分区
                                </div>
                                {partitions.map((targetP) => (
                                  <button
                                    key={targetP.id}
                                    disabled={targetP.id === doc.partitionId}
                                    onClick={() => {
                                      onMoveDocumentPartition(doc.id, targetP.id);
                                      setMovingDocId(null);
                                    }}
                                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs ${
                                      targetP.id === doc.partitionId
                                        ? 'text-fg-subtle cursor-not-allowed'
                                        : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                                    }`}
                                  >
                                    <span className="truncate">{targetP.name}</span>
                                    {targetP.id === doc.partitionId && (
                                      <span className="text-[10px] text-fg-subtle">当前</span>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between mt-1.5 text-[10.5px] text-fg-muted tabular-nums">
                          <div className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{formatTime(doc.updatedAt)}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <Network className="w-3 h-3" />
                            <span>{nodeTotal} 节点</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
