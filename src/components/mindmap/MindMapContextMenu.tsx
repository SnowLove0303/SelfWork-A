import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CornerDownRight,
  Plus,
  Copy,
  ClipboardPaste,
  Paintbrush,
  Users,
  Edit3,
  ArrowUp,
  ArrowDown,
  ChevronsDownUp,
  RotateCcw,
  Trash2,
  GitCommitHorizontal,
  Braces,
  SquareDashedBottom,
  MessageSquare,
  StickyNote,
  Tag,
  CheckSquare,
  CalendarClock,
  Link2,
  Sigma,
  ImagePlus,
  Paperclip,
  Sparkles,
  LayoutGrid,
  Maximize2,
  ChevronsUpDown,
  FilePlus2,
  FolderTree,
  Crosshair,
  Eraser,
  ArrowDownAZ,
  Scale,
  BookOpen,
  Scissors,
  ArrowRightLeft,
} from 'lucide-react';
import type { MoveTargetOption } from './treeOps.ts';
import type {
  MindMapNode,
  MindMapRelationship,
  MindMapZone,
} from '../../types/mindmap.ts';
import {
  computePopoverPosition,
  type PopoverAnchorRect,
  type PopoverPlacementResult,
} from './canvasTools.ts';

export type ContextMenuTarget =
  | {
      kind: 'node';
      x: number;
      y: number;
      anchorRect?: PopoverAnchorRect;
      node: MindMapNode;
      isTreeRoot: boolean;
      isSummaryTopic: boolean;
      selectedCount: number;
      canMoveUp: boolean;
      canMoveDown: boolean;
    }
  | {
      kind: 'canvas';
      x: number;
      y: number;
      anchorRect?: PopoverAnchorRect;
      canvasX: number;
      canvasY: number;
    }
  | {
      kind: 'relationship';
      x: number;
      y: number;
      anchorRect?: PopoverAnchorRect;
      relationship: MindMapRelationship;
    }
  | {
      kind: 'zone';
      x: number;
      y: number;
      anchorRect?: PopoverAnchorRect;
      zone: MindMapZone;
    }
  | {
      kind: 'boundary';
      x: number;
      y: number;
      anchorRect?: PopoverAnchorRect;
      hostNodeId: string;
      boundaryId: string;
    }
  | {
      kind: 'callout';
      x: number;
      y: number;
      anchorRect?: PopoverAnchorRect;
      hostNodeId: string;
      calloutId: string;
    };

interface MindMapContextMenuProps {
  target: ContextMenuTarget;
  onAddChild: () => void;
  onAddSibling: () => void;
  onAddSiblingBefore?: () => void;
  onInsertParentTopic?: () => void;
  onShowBranchOnly?: () => void;
  onKeepTextOnly?: () => void;
  onFoldToLevel?: (level: number) => void;
  onDuplicate: () => void;
  onCut?: () => void;
  onCopy?: () => void;
  onPasteAsChild?: () => void;
  hasClipboardNodes?: boolean;
  canDetachToFloating?: boolean;
  onDetachToFloating?: () => void;
  moveTargetOptions?: MoveTargetOption[];
  onMoveToTarget?: (targetId: string) => void;
  onRename: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onToggleCollapse: () => void;
  onResetStyle: () => void;
  onDelete: () => void;
  onStartRelationship: () => void;
  onInsertSummary: () => void;
  onInsertBoundary: () => void;
  onInsertCallout: () => void;
  onOpenPopover: (
    kind: 'note' | 'label' | 'topicLink' | 'equation' | 'task' | 'attachment'
  ) => void;
  onToggleTodo: () => void;
  onPickImage: () => void;
  onAddFloatingTopic: (canvasX: number, canvasY: number) => void;
  onAddZone: (canvasX: number, canvasY: number) => void;
  onRecenter: () => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onEditRelLabel?: (id: string) => void;
  onToggleRelStyle?: (rel: MindMapRelationship) => void;
  onResetRelCurve?: (id: string) => void;
  onDeleteRel?: (id: string) => void;
  onRenameZone?: (zone: MindMapZone) => void;
  onToggleZoneFold?: (zone: MindMapZone) => void;
  onFitZoneToContent?: (id: string) => void;
  onDuplicateZone?: (id: string) => void;
  onZoneZOrder?: (id: string, dir: 'front' | 'back') => void;
  onDeleteZone?: (id: string) => void;
  onEditBoundaryTitle?: (hostNodeId: string, boundaryId: string) => void;
  onDeleteBoundary?: (hostNodeId: string, boundaryId: string) => void;
  onEditCalloutTitle?: (hostNodeId: string, calloutId: string) => void;
  onResetCalloutPos?: (hostNodeId: string, calloutId: string) => void;
  onDeleteCallout?: (hostNodeId: string, calloutId: string) => void;
  hasCopiedStyle?: boolean;
  canSyncSiblings?: boolean;
  canBatchCollapse?: boolean;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onSyncStyleToSiblings?: () => void;
  onNewSheetFromTopic?: () => void;
  onSortChildren?: (criterion: 'title-asc' | 'priority' | 'progress' | 'children-count') => void;
  onAutoBalance?: () => void;
  onGenerateTocSheet?: () => void;
  onClose: () => void;
}

interface MenuItemProps {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({
  icon,
  label,
  shortcut,
  disabled = false,
  danger = false,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`w-full px-2 py-1 flex items-center justify-between text-[11px] rounded transition-colors ${
      disabled
        ? 'opacity-30 cursor-not-allowed text-slate-500'
        : danger
        ? 'text-rose-300 hover:bg-rose-500/15'
        : 'text-slate-200 hover:bg-white/10'
    }`}
  >
    <span className="flex items-center gap-1.5">
      {icon}
      <span>{label}</span>
    </span>
    {shortcut && <span className="text-[9px] font-mono text-slate-500">{shortcut}</span>}
  </button>
);

interface QuickTileProps {
  icon: React.ReactNode;
  label: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
}

const QuickTile: React.FC<QuickTileProps> = ({
  icon,
  label,
  title,
  disabled = false,
  onClick,
}) => (
  <button
    type="button"
    title={title}
    disabled={disabled}
    onClick={onClick}
    className={`px-2 py-1 rounded flex items-center gap-1.5 text-[11px] border transition-colors ${
      disabled
        ? 'opacity-30 cursor-not-allowed bg-white/[0.02] border-white/5 text-slate-500'
        : 'bg-white/[0.03] hover:bg-white/[0.09] border-white/[0.07] text-slate-200'
    }`}
  >
    {icon}
    <span className="truncate">{label}</span>
  </button>
);

export const MindMapContextMenu: React.FC<MindMapContextMenuProps> = ({
  target,
  onAddChild,
  onAddSibling,
  onAddSiblingBefore,
  onInsertParentTopic,
  onShowBranchOnly,
  onKeepTextOnly,
  onFoldToLevel,
  onDuplicate,
  onCut,
  onCopy,
  onPasteAsChild,
  hasClipboardNodes = false,
  canDetachToFloating = false,
  onDetachToFloating,
  moveTargetOptions = [],
  onMoveToTarget,
  onRename,
  onMoveUp,
  onMoveDown,
  onToggleCollapse,
  onResetStyle,
  onDelete,
  onStartRelationship,
  onInsertSummary,
  onInsertBoundary,
  onInsertCallout,
  onOpenPopover,
  onToggleTodo,
  onPickImage,
  onAddFloatingTopic,
  onAddZone,
  onRecenter,
  onExpandAll,
  onCollapseAll,
  onEditRelLabel,
  onToggleRelStyle,
  onResetRelCurve,
  onDeleteRel,
  onRenameZone,
  onToggleZoneFold,
  onFitZoneToContent,
  onDuplicateZone,
  onZoneZOrder,
  onDeleteZone,
  onEditBoundaryTitle,
  onDeleteBoundary,
  onEditCalloutTitle,
  onResetCalloutPos,
  onDeleteCallout,
  hasCopiedStyle = false,
  canSyncSiblings = false,
  canBatchCollapse = false,
  onCopyStyle,
  onPasteStyle,
  onSyncStyleToSiblings,
  onNewSheetFromTopic,
  onSortChildren,
  onAutoBalance,
  onGenerateTocSheet,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [showMovePicker, setShowMovePicker] = useState(false);
  const [moveQuery, setMoveQuery] = useState('');

  useEffect(() => {
    setShowMovePicker(false);
    setMoveQuery('');
  }, [target]);

  const computeEstimatedPos = (t: ContextMenuTarget): PopoverPlacementResult =>
    computePopoverPosition({
      pointX: t.x,
      pointY: t.y,
      anchorRect: t.anchorRect,
      menuWidth: t.kind === 'node' ? 224 : 176,
      menuHeight: t.kind === 'node' ? 580 : 220,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
      viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
    });

  const [pos, setPos] = useState<PopoverPlacementResult>(() => computeEstimatedPos(target));

  useLayoutEffect(() => {
    const syncPosition = () => {
      const el = menuRef.current;
      const rect = el?.getBoundingClientRect();
      const measuredW = rect && rect.width > 0 ? rect.width : target.kind === 'node' ? 224 : 176;
      const measuredH = el
        ? Math.max(rect?.height ?? 0, el.scrollHeight)
        : target.kind === 'node'
        ? 580
        : 220;
      const next = computePopoverPosition({
        pointX: target.x,
        pointY: target.y,
        anchorRect: target.anchorRect,
        menuWidth: measuredW,
        menuHeight: measuredH,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      });
      setPos((prev) =>
        prev.left === next.left &&
        prev.top === next.top &&
        prev.maxHeight === next.maxHeight &&
        prev.side === next.side
          ? prev
          : next
      );
    };

    syncPosition();
    window.addEventListener('resize', syncPosition);
    return () => window.removeEventListener('resize', syncPosition);
  }, [target]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  const renderPortal = (content: React.ReactNode, wide = false) => {
    const el = (
      <div
        ref={menuRef}
        data-testid="mindmap-context-menu"
        data-menu-kind={target.kind}
        data-menu-side={pos.side}
        style={{
          left: `${pos.left}px`,
          top: `${pos.top}px`,
          maxHeight: `${pos.maxHeight}px`,
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`fixed z-[120] ${
          wide ? 'w-56 p-1.5 rounded-[10px]' : 'w-44 p-1 rounded-[8px]'
        } overflow-y-auto vk-surface-popover select-none`}
      >
        {content}
      </div>
    );
    return typeof document !== 'undefined' ? createPortal(el, document.body) : el;
  };

  if (target.kind === 'canvas') {
    return renderPortal(
      <>
        <MenuItem
          icon={<Sparkles className="w-3.5 h-3.5 text-violet-400" />}
          label="自由主题"
          shortcut="双击"
          onClick={() => run(() => onAddFloatingTopic(target.canvasX, target.canvasY))}
        />
        <MenuItem
          icon={<LayoutGrid className="w-3.5 h-3.5 text-sky-400" />}
          label="分区框"
          onClick={() => run(() => onAddZone(target.canvasX, target.canvasY))}
        />
        <div className="my-1 h-px bg-white/10" />
        <MenuItem
          icon={<Maximize2 className="w-3.5 h-3.5" />}
          label="居中视图"
          shortcut="Ctrl+0"
          onClick={() => run(onRecenter)}
        />
        <MenuItem
          icon={<ChevronsUpDown className="w-3.5 h-3.5" />}
          label="展开全部"
          shortcut="?"
          onClick={() => run(onExpandAll)}
        />
        <MenuItem
          icon={<ChevronsDownUp className="w-3.5 h-3.5" />}
          label="折叠全部"
          shortcut="/"
          onClick={() => run(onCollapseAll)}
        />
        {onAutoBalance && (
          <MenuItem
            icon={<Scale className="w-3.5 h-3.5 text-amber-300" />}
            label="左右自动平衡布局"
            onClick={() => run(onAutoBalance)}
          />
        )}
        {onGenerateTocSheet && (
          <MenuItem
            icon={<BookOpen className="w-3.5 h-3.5 text-sky-300" />}
            label="生成目录总览画布"
            onClick={() => run(onGenerateTocSheet)}
          />
        )}
        {onFoldToLevel && (
          <div className="pt-1 mt-1 border-t border-white/10 px-1 flex items-center justify-between gap-1">
            <span className="text-[10px] text-slate-400">按级</span>
            <div className="flex items-center gap-0.5">
              {[1, 2, 3, 4].map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => run(() => onFoldToLevel(lv))}
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono text-slate-300 hover:bg-white/10"
                >
                  L{lv}
                </button>
              ))}
            </div>
          </div>
        )}
      </>
    );
  }

  if (target.kind === 'relationship') {
    const rel = target.relationship;
    return renderPortal(
      <>
        <MenuItem
          icon={<Edit3 className="w-3.5 h-3.5 text-sky-400" />}
          label="编辑说明"
          onClick={() => run(() => onEditRelLabel?.(rel.id))}
        />
        <MenuItem
          icon={<GitCommitHorizontal className="w-3.5 h-3.5 text-amber-400" />}
          label={rel.style === 'straight' ? '转为曲线' : '转为直线'}
          onClick={() => run(() => onToggleRelStyle?.(rel))}
        />
        <MenuItem
          icon={<RotateCcw className="w-3.5 h-3.5" />}
          label="重设弧度"
          onClick={() => run(() => onResetRelCurve?.(rel.id))}
        />
        <div className="my-1 h-px bg-white/10" />
        <MenuItem
          icon={<Trash2 className="w-3.5 h-3.5" />}
          label="删除联系线"
          shortcut="Del"
          danger
          onClick={() => run(() => onDeleteRel?.(rel.id))}
        />
      </>
    );
  }

  if (target.kind === 'zone') {
    return renderPortal(
      <>
        <MenuItem
          icon={<Edit3 className="w-3.5 h-3.5 text-sky-400" />}
          label="重命名分区"
          onClick={() => run(() => onRenameZone?.(target.zone))}
        />
        {onToggleZoneFold && (
          <MenuItem
            icon={<ChevronsDownUp className="w-3.5 h-3.5 text-cyan-400" />}
            label={target.zone.folded ? '展开分区' : '折叠分区'}
            onClick={() => run(() => onToggleZoneFold(target.zone))}
          />
        )}
        {onFitZoneToContent && (
          <MenuItem
            icon={<Maximize2 className="w-3.5 h-3.5 text-emerald-400" />}
            label="贴合内容尺寸"
            onClick={() => run(() => onFitZoneToContent(target.zone.id))}
          />
        )}
        {onDuplicateZone && (
          <MenuItem
            icon={<Copy className="w-3.5 h-3.5 text-slate-300" />}
            label="复制分区"
            onClick={() => run(() => onDuplicateZone(target.zone.id))}
          />
        )}
        {onZoneZOrder && (
          <MenuItem
            icon={<ArrowUp className="w-3.5 h-3.5 text-slate-300" />}
            label="置顶图层"
            onClick={() => run(() => onZoneZOrder(target.zone.id, 'front'))}
          />
        )}
        <MenuItem
          icon={<Trash2 className="w-3.5 h-3.5" />}
          label="删除分区框"
          shortcut="Del"
          danger
          onClick={() => run(() => onDeleteZone?.(target.zone.id))}
        />
      </>
    );
  }

  if (target.kind === 'boundary') {
    return renderPortal(
      <>
        <MenuItem
          icon={<Edit3 className="w-3.5 h-3.5 text-sky-400" />}
          label="编辑外框标题"
          onClick={() => run(() => onEditBoundaryTitle?.(target.hostNodeId, target.boundaryId))}
        />
        <MenuItem
          icon={<Trash2 className="w-3.5 h-3.5" />}
          label="删除外框"
          shortcut="Del"
          danger
          onClick={() => run(() => onDeleteBoundary?.(target.hostNodeId, target.boundaryId))}
        />
      </>
    );
  }

  if (target.kind === 'callout') {
    return renderPortal(
      <>
        <MenuItem
          icon={<Edit3 className="w-3.5 h-3.5 text-amber-300" />}
          label="编辑标注"
          onClick={() => run(() => onEditCalloutTitle?.(target.hostNodeId, target.calloutId))}
        />
        <MenuItem
          icon={<RotateCcw className="w-3.5 h-3.5" />}
          label="复位气泡位置"
          onClick={() => run(() => onResetCalloutPos?.(target.hostNodeId, target.calloutId))}
        />
        <MenuItem
          icon={<Trash2 className="w-3.5 h-3.5" />}
          label="删除标注气泡"
          shortcut="Del"
          danger
          onClick={() => run(() => onDeleteCallout?.(target.hostNodeId, target.calloutId))}
        />
      </>
    );
  }

  const { node, isTreeRoot, isSummaryTopic, selectedCount, canMoveUp, canMoveDown } =
    target;
  const isMainRoot = Boolean(node.isRoot);
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const disableSiblingAndOrder = isTreeRoot || isSummaryTopic;

  return renderPortal(
    <>
      <MenuItem
        icon={<CornerDownRight className="w-3.5 h-3.5 text-sky-400" />}
        label="子分支"
        shortcut="Tab"
        onClick={() => run(onAddChild)}
      />
      <MenuItem
        icon={<Plus className="w-3.5 h-3.5" />}
        label="同级"
        shortcut="Enter"
        disabled={disableSiblingAndOrder}
        onClick={() => run(onAddSibling)}
      />
      {onAddSiblingBefore && (
        <MenuItem
          icon={<Plus className="w-3.5 h-3.5 text-emerald-400" />}
          label="上方同级"
          shortcut="Shift+Enter"
          disabled={disableSiblingAndOrder}
          onClick={() => run(onAddSiblingBefore)}
        />
      )}
      {onInsertParentTopic && (
        <MenuItem
          icon={<FolderTree className="w-3.5 h-3.5 text-indigo-300" />}
          label="插入父主题"
          shortcut="Ctrl+Shift+P"
          disabled={disableSiblingAndOrder}
          onClick={() => run(onInsertParentTopic)}
        />
      )}
      <MenuItem
        icon={<Edit3 className="w-3.5 h-3.5" />}
        label="重命名"
        shortcut="F2"
        onClick={() => run(onRename)}
      />
      {onShowBranchOnly && (
        <MenuItem
          icon={<Crosshair className="w-3.5 h-3.5 text-sky-400" />}
          label="仅显示当前分支"
          disabled={isMainRoot}
          onClick={() => run(onShowBranchOnly)}
        />
      )}
      <MenuItem
        icon={<Copy className="w-3.5 h-3.5" />}
        label="复制分支"
        shortcut="Ctrl+D"
        disabled={disableSiblingAndOrder}
        onClick={() => run(onDuplicate)}
      />
      {(onCut || onCopy || onPasteAsChild) && (
        <div className="grid grid-cols-3 gap-1 my-1">
          {onCut && (
            <QuickTile
              icon={<Scissors className="w-3 h-3 text-rose-300 shrink-0" />}
              label="剪切"
              title="Ctrl+X"
              disabled={isMainRoot || isSummaryTopic}
              onClick={() => run(onCut)}
            />
          )}
          {onCopy && (
            <QuickTile
              icon={<Copy className="w-3 h-3 text-sky-300 shrink-0" />}
              label="复制"
              title="Ctrl+C"
              disabled={isSummaryTopic}
              onClick={() => run(onCopy)}
            />
          )}
          {onPasteAsChild && (
            <QuickTile
              icon={<ClipboardPaste className="w-3 h-3 text-emerald-300 shrink-0" />}
              label="粘贴"
              title="Ctrl+V"
              disabled={!hasClipboardNodes || isSummaryTopic}
              onClick={() => run(onPasteAsChild)}
            />
          )}
        </div>
      )}
      {onMoveToTarget && !isMainRoot && !isSummaryTopic && moveTargetOptions.length > 0 && (
        <div className="my-0.5">
          <MenuItem
            icon={<ArrowRightLeft className="w-3.5 h-3.5 text-emerald-400" />}
            label="移动至主题..."
            onClick={() => setShowMovePicker((v) => !v)}
          />
          {showMovePicker && (
            <div className="mt-1 p-1.5 rounded bg-black/35 border border-white/10 space-y-1">
              <input
                type="text"
                autoFocus
                value={moveQuery}
                onChange={(e) => setMoveQuery(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                placeholder="筛选目标主题..."
                className="w-full px-2 py-1 rounded bg-white/5 border border-white/10 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
              <div className="max-h-36 overflow-y-auto space-y-0.5">
                {moveTargetOptions
                  .filter((opt) => {
                    const q = moveQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      opt.title.toLowerCase().includes(q) ||
                      opt.pathLabel.toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 40)
                  .map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => run(() => onMoveToTarget(opt.id))}
                      title={opt.pathLabel}
                      className="w-full text-left px-1.5 py-1 rounded text-[10.5px] text-slate-200 hover:bg-emerald-500/20 hover:text-emerald-100 truncate"
                    >
                      {opt.pathLabel}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}
      {canDetachToFloating && onDetachToFloating && (
        <MenuItem
          icon={<Sparkles className="w-3.5 h-3.5 text-violet-300" />}
          label="脱离为自由主题"
          onClick={() => run(onDetachToFloating)}
        />
      )}
      {onNewSheetFromTopic && (
        <MenuItem
          icon={<FilePlus2 className="w-3.5 h-3.5 text-cyan-400" />}
          label="从分支新建画布"
          disabled={isMainRoot}
          onClick={() => run(onNewSheetFromTopic)}
        />
      )}

      <div className="my-1.5 h-px bg-white/10" />

      <div className="grid grid-cols-2 gap-1 px-0.5">
        <QuickTile
          icon={<GitCommitHorizontal className="w-3 h-3 text-amber-400 shrink-0" />}
          label="关联线"
          title="Ctrl+L"
          disabled={selectedCount > 2}
          onClick={() => run(onStartRelationship)}
        />
        <QuickTile
          icon={<Braces className="w-3 h-3 text-cyan-400 shrink-0" />}
          label="概要"
          title="Ctrl+]"
          disabled={isTreeRoot || isSummaryTopic}
          onClick={() => run(onInsertSummary)}
        />
        <QuickTile
          icon={<SquareDashedBottom className="w-3 h-3 text-sky-400 shrink-0" />}
          label="外框"
          title="Ctrl+B"
          onClick={() => run(onInsertBoundary)}
        />
        <QuickTile
          icon={<MessageSquare className="w-3 h-3 text-amber-300 shrink-0" />}
          label="标注"
          title="Alt+C"
          onClick={() => run(onInsertCallout)}
        />
        <QuickTile
          icon={<StickyNote className="w-3 h-3 text-amber-300 shrink-0" />}
          label="备注"
          title="F4"
          onClick={() => run(() => onOpenPopover('note'))}
        />
        <QuickTile
          icon={<Tag className="w-3 h-3 text-sky-300 shrink-0" />}
          label="标签"
          title="F3"
          onClick={() => run(() => onOpenPopover('label'))}
        />
        <QuickTile
          icon={<CheckSquare className="w-3 h-3 text-emerald-400 shrink-0" />}
          label="待办"
          title="Ctrl+T"
          onClick={() => run(onToggleTodo)}
        />
        <QuickTile
          icon={<CalendarClock className="w-3 h-3 text-violet-300 shrink-0" />}
          label="任务"
          title="Shift+T"
          onClick={() => run(() => onOpenPopover('task'))}
        />
        <QuickTile
          icon={<Link2 className="w-3 h-3 text-cyan-300 shrink-0" />}
          label="内链"
          title="Ctrl+Shift+K"
          onClick={() => run(() => onOpenPopover('topicLink'))}
        />
        <QuickTile
          icon={<Sigma className="w-3 h-3 text-pink-300 shrink-0" />}
          label="公式"
          title="F6"
          onClick={() => run(() => onOpenPopover('equation'))}
        />
        <QuickTile
          icon={<ImagePlus className="w-3 h-3 text-indigo-300 shrink-0" />}
          label="图片"
          onClick={() => run(onPickImage)}
        />
        <QuickTile
          icon={<Paperclip className="w-3 h-3 text-emerald-300 shrink-0" />}
          label="附件"
          onClick={() => run(() => onOpenPopover('attachment'))}
        />
      </div>

      <div className="my-1.5 h-px bg-white/10" />

      <div className="grid grid-cols-2 gap-1">
        <MenuItem
          icon={<ArrowUp className="w-3.5 h-3.5" />}
          label="上移"
          disabled={disableSiblingAndOrder || !canMoveUp}
          onClick={() => run(onMoveUp)}
        />
        <MenuItem
          icon={<ArrowDown className="w-3.5 h-3.5" />}
          label="下移"
          disabled={disableSiblingAndOrder || !canMoveDown}
          onClick={() => run(onMoveDown)}
        />
      </div>
      {hasChildren && onSortChildren && (
        <div className="my-0.5 px-1 py-1 rounded bg-white/[0.02] border border-white/5 flex items-center justify-between gap-1">
          <span className="flex items-center gap-1 text-[10px] text-slate-400">
            <ArrowDownAZ className="w-3 h-3 text-sky-300" />
            <span>排序子主题</span>
          </span>
          <div className="flex items-center gap-0.5">
            {(
              [
                { id: 'title-asc', label: '名称' },
                { id: 'priority', label: '优先级' },
                { id: 'progress', label: '进度' },
                { id: 'children-count', label: '规模' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => run(() => onSortChildren(opt.id))}
                className="px-1.5 py-0.5 rounded text-[10px] text-slate-300 hover:bg-white/10"
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <MenuItem
        icon={<ChevronsDownUp className="w-3.5 h-3.5" />}
        label={
          selectedCount >= 2
            ? `折叠/展开 (${selectedCount})`
            : node.collapsed
              ? '展开子树'
              : '折叠子树'
        }
        disabled={selectedCount >= 2 ? !canBatchCollapse : isMainRoot || !hasChildren}
        onClick={() => run(onToggleCollapse)}
      />
      {(onCopyStyle || onPasteStyle) && (
        <div className="grid grid-cols-2 gap-1 my-0.5">
          {onCopyStyle && (
            <QuickTile
              icon={<Paintbrush className="w-3 h-3 text-sky-300 shrink-0" />}
              label="复制样式"
              title="Ctrl+Alt+C"
              onClick={() => run(onCopyStyle)}
            />
          )}
          {onPasteStyle && (
            <QuickTile
              icon={<ClipboardPaste className="w-3 h-3 text-emerald-300 shrink-0" />}
              label="粘贴样式"
              title="Ctrl+Alt+V"
              disabled={!hasCopiedStyle}
              onClick={() => run(onPasteStyle)}
            />
          )}
        </div>
      )}
      {canSyncSiblings && onSyncStyleToSiblings && (
        <MenuItem
          icon={<Users className="w-3.5 h-3.5 text-sky-300" />}
          label="同步样式至所有同级"
          onClick={() => run(onSyncStyleToSiblings)}
        />
      )}
      <MenuItem
        icon={<RotateCcw className="w-3.5 h-3.5" />}
        label={selectedCount >= 2 ? `重置样式 (${selectedCount})` : '重置样式'}
        onClick={() => run(onResetStyle)}
      />
      {onKeepTextOnly && (
        <MenuItem
          icon={<Eraser className="w-3.5 h-3.5 text-slate-300" />}
          label="仅保留纯文本"
          onClick={() => run(onKeepTextOnly)}
        />
      )}
      <MenuItem
        icon={<Trash2 className="w-3.5 h-3.5" />}
        label={selectedCount >= 2 ? `删除 (${selectedCount})` : '删除'}
        shortcut="Del"
        disabled={selectedCount === 1 && isMainRoot}
        danger
        onClick={() => run(onDelete)}
      />
    </>,
    true
  );
};
