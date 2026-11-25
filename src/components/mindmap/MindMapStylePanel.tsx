import React, { useEffect, useRef } from 'react';
import { X, Trash2, ImagePlus, Sigma } from 'lucide-react';
import {
  MindMapBoundary,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapCanvasBg,
  MindMapColorThemePreset,
  MindMapNode,
  MindMapNodeImage,
  MindMapNodeStyle,
  MindMapRelationship,
  MindMapTask,
  MindMapZone,
  MINDMAP_COLOR_THEMES,
  MINDMAP_MARKER_PRESETS,
} from '../../types/mindmap.ts';

const FILL_COLORS: string[] = [
  '#4F87FF',
  '#FF6B6B',
  '#FFD93D',
  '#6BCB77',
  '#C77DFF',
  '#FF9A3C',
  '#FFFFFF',
  'transparent',
];

const TEXT_COLORS: string[] = [
  'transparent',
  '#F8FAFC',
  '#38BDF8',
  '#6BCB77',
  '#FFD93D',
  '#FF9A3C',
  '#FF6B6B',
  '#C77DFF',
];

interface MindMapStylePanelProps {
  selectedNode: MindMapNode | null;
  selectedRelationship?: MindMapRelationship | null;
  selectedBoundary?: { hostNodeId: string; boundary: MindMapBoundary } | null;
  selectedZone?: MindMapZone | null;
  selectedCallout?: { hostNodeId: string; callout: MindMapCallout } | null;
  layoutDirection: 'right' | 'both';
  branchStyle: MindMapBranchStyle;
  canvasBg: MindMapCanvasBg;
  rainbowBranch: boolean;
  branchColor: string;
  onUpdateNodeStyle: (nodeId: string, style: Partial<MindMapNodeStyle>) => void;
  onToggleMarker: (nodeId: string, markerId: string) => void;
  onUpdateLabels?: (nodeId: string, labels: string[]) => void;
  onUpdateNodeLink: (nodeId: string, link: string) => void;
  onToggleTodo?: (nodeId: string) => void;
  onUpdateTask?: (nodeId: string, task?: MindMapTask) => void;
  onUpdateImage?: (nodeId: string, image?: MindMapNodeImage) => void;
  onOpenPopover?: (
    kind: 'note' | 'label' | 'topicLink' | 'equation' | 'task' | 'attachment',
    nodeId: string
  ) => void;
  onUpdateRelationship?: (id: string, patch: Partial<MindMapRelationship>) => void;
  onDeleteRelationship?: (id: string) => void;
  onUpdateBoundary?: (
    hostNodeId: string,
    boundaryId: string,
    patch: Partial<MindMapBoundary>
  ) => void;
  onDeleteBoundary?: (hostNodeId: string, boundaryId: string) => void;
  onUpdateZone?: (id: string, patch: Partial<MindMapZone>) => void;
  onDeleteZone?: (id: string) => void;
  onUpdateCallout?: (
    hostNodeId: string,
    calloutId: string,
    patch: Partial<MindMapCallout>
  ) => void;
  onDeleteCallout?: (hostNodeId: string, calloutId: string) => void;
  onLayoutDirectionChange: (dir: 'right' | 'both') => void;
  onBranchStyleChange: (style: MindMapBranchStyle) => void;
  onCanvasBgChange: (bg: MindMapCanvasBg) => void;
  onRainbowBranchChange: (val: boolean) => void;
  onBranchColorChange: (color: string) => void;
  onApplyColorTheme?: (theme: MindMapColorThemePreset) => void;
  focusLinkSignal?: number;
  onResetNodeStyle: (nodeId: string) => void;
}

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <div
    role="switch"
    aria-checked={checked}
    tabIndex={0}
    onClick={() => onChange(!checked)}
    onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && onChange(!checked)}
    className="relative cursor-pointer rounded-full transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    style={{ width: 32, height: 18 }}
  >
    <div
      className={`absolute inset-0 rounded-full transition-colors duration-150 ${
        checked ? 'bg-sky-500' : 'bg-white/15'
      }`}
    />
    <div
      className="absolute top-0.5 rounded-full bg-white shadow transition-transform duration-150"
      style={{
        width: 14,
        height: 14,
        transform: checked ? 'translateX(16px)' : 'translateX(2px)',
      }}
    />
  </div>
);

const Section: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div className="px-3 py-2.5 border-t border-white/5">
    <p className="text-[10px] text-slate-500 tracking-wider mb-2">{label}</p>
    {children}
  </div>
);

const ColorSwatch: React.FC<{
  color: string;
  isActive: boolean;
  emptyTitle?: string;
  onClick: () => void;
}> = ({ color, isActive, emptyTitle = '默认', onClick }) => {
  const isTransparent = color === 'transparent';
  return (
    <button
      type="button"
      onClick={onClick}
      title={isTransparent ? emptyTitle : color}
      className={`w-5 h-5 rounded border transition-all shrink-0 ${
        isActive
          ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-slate-900'
          : 'border-white/15 hover:border-white/40'
      }`}
      style={{
        background: isTransparent
          ? 'repeating-linear-gradient(45deg,#555 0,#555 2px,transparent 0,transparent 50%) 0/8px 8px'
          : color,
      }}
    />
  );
};

type PanelTab = 'style' | 'task' | 'canvas';

export const MindMapStylePanel: React.FC<MindMapStylePanelProps> = ({
  selectedNode,
  selectedRelationship,
  selectedBoundary,
  selectedZone,
  selectedCallout,
  layoutDirection,
  branchStyle,
  canvasBg,
  rainbowBranch,
  branchColor,
  onUpdateNodeStyle,
  onToggleMarker,
  onUpdateLabels,
  onUpdateNodeLink,
  onToggleTodo,
  onUpdateTask,
  onUpdateImage,
  onOpenPopover,
  onUpdateRelationship,
  onDeleteRelationship,
  onUpdateBoundary,
  onDeleteBoundary,
  onUpdateZone,
  onDeleteZone,
  onUpdateCallout,
  onDeleteCallout,
  onLayoutDirectionChange,
  onBranchStyleChange,
  onCanvasBgChange,
  onRainbowBranchChange,
  onBranchColorChange,
  onApplyColorTheme,
  focusLinkSignal = 0,
  onResetNodeStyle,
}) => {
  const [activeTab, setActiveTab] = React.useState<PanelTab>('style');
  const imgInputRef = useRef<HTMLInputElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusLinkSignal > 0 && selectedNode) {
      setActiveTab('style');
      requestAnimationFrame(() => {
        linkInputRef.current?.focus();
        linkInputRef.current?.select();
      });
    }
  }, [focusLinkSignal, selectedNode]);

  // 1. 关联线检查器
  if (selectedRelationship && !selectedNode) {
    return (
      <div
        className="flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto"
        style={{ width: 224, minWidth: 224 }}
      >
        <div className="px-3 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-200">
          关联线
        </div>
        <Section label="线型与虚实">
          <div className="flex gap-1.5 mb-2">
            {(
              [
                { v: 'curve', label: '曲线' },
                { v: 'straight', label: '直线' },
              ] as const
            ).map(({ v, label }) => (
              <button
                key={v}
                type="button"
                onClick={() =>
                  onUpdateRelationship?.(selectedRelationship.id, { style: v })
                }
                className={`flex-1 py-1 rounded text-[11px] border ${
                  (selectedRelationship.style ?? 'curve') === v
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {(
              [
                { dashed: true, label: '虚线' },
                { dashed: false, label: '实线' },
              ] as const
            ).map(({ dashed, label }) => (
              <button
                key={label}
                type="button"
                onClick={() =>
                  onUpdateRelationship?.(selectedRelationship.id, { dashed })
                }
                className={`flex-1 py-1 rounded text-[11px] border ${
                  (selectedRelationship.dashed ?? true) === dashed
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Section>
        <Section label="箭头">
          <div className="flex gap-1">
            {(
              [
                {
                  id: 'end',
                  label: '单向 →',
                  arrowStart: 'none' as const,
                  arrowEnd: 'arrow' as const,
                },
                {
                  id: 'both',
                  label: '双向 ↔',
                  arrowStart: 'arrow' as const,
                  arrowEnd: 'arrow' as const,
                },
                {
                  id: 'none',
                  label: '无 —',
                  arrowStart: 'none' as const,
                  arrowEnd: 'none' as const,
                },
              ] as const
            ).map((opt) => {
              const curStart = selectedRelationship.arrowStart ?? 'none';
              const curEnd = selectedRelationship.arrowEnd ?? 'arrow';
              const active = curStart === opt.arrowStart && curEnd === opt.arrowEnd;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateRelationship?.(selectedRelationship.id, {
                      arrowStart: opt.arrowStart,
                      arrowEnd: opt.arrowEnd,
                    })
                  }
                  className={`flex-1 py-1 rounded text-[10px] border ${
                    active
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </Section>
        <Section label="说明文字">
          <input
            type="text"
            value={selectedRelationship.label ?? ''}
            onChange={(e) =>
              onUpdateRelationship?.(selectedRelationship.id, {
                label: e.target.value || undefined,
              })
            }
            placeholder="关联说明"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text"
          />
        </Section>
        <Section label="颜色">
          <div className="flex flex-wrap gap-1.5">
            {['#F59E0B', '#38BDF8', '#F43F5E', '#10B981', '#C77DFF', '#F8FAFC'].map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={(selectedRelationship.color || '#F59E0B') === c}
                onClick={() => onUpdateRelationship?.(selectedRelationship.id, { color: c })}
              />
            ))}
          </div>
        </Section>
        <div className="mt-auto px-3 py-3 border-t border-white/5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateRelationship?.(selectedRelationship.id, {
                controlOffset: undefined,
                control2Offset: undefined,
                sourceAnchor: 'auto',
                targetAnchor: 'auto',
              })
            }
            className="w-full py-1.5 rounded text-[11px] text-slate-300 border border-white/10 hover:bg-white/5"
          >
            重置弧度与锚点
          </button>
          <button
            type="button"
            onClick={() => onDeleteRelationship?.(selectedRelationship.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除关联线</span>
          </button>
        </div>
      </div>
    );
  }

  // 2. 外框检查器
  if (selectedBoundary && !selectedNode) {
    const { hostNodeId, boundary } = selectedBoundary;
    return (
      <div
        className="flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto"
        style={{ width: 224, minWidth: 224 }}
      >
        <div className="px-3 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-200">
          外框
        </div>
        <Section label="标题">
          <input
            type="text"
            value={boundary.title ?? ''}
            onChange={(e) =>
              onUpdateBoundary?.(hostNodeId, boundary.id, {
                title: e.target.value || undefined,
              })
            }
            placeholder="外框标题"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text"
          />
        </Section>
        <Section label="线型">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onUpdateBoundary?.(hostNodeId, boundary.id, { dashed: true })}
              className={`flex-1 py-1 rounded text-[11px] border ${
                boundary.dashed !== false
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              虚线
            </button>
            <button
              type="button"
              onClick={() => onUpdateBoundary?.(hostNodeId, boundary.id, { dashed: false })}
              className={`flex-1 py-1 rounded text-[11px] border ${
                boundary.dashed === false
                  ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                  : 'bg-white/5 border-white/10 text-slate-400'
              }`}
            >
              实线
            </button>
          </div>
        </Section>
        <Section label="颜色">
          <div className="flex flex-wrap gap-1.5">
            {['#38BDF8', '#F59E0B', '#F43F5E', '#10B981', '#C77DFF', '#F8FAFC'].map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={(boundary.borderColor || '#38BDF8') === c}
                onClick={() =>
                  onUpdateBoundary?.(hostNodeId, boundary.id, {
                    borderColor: c,
                    background: `${c}14`,
                  })
                }
              />
            ))}
          </div>
        </Section>
        <div className="mt-auto px-3 py-3 border-t border-white/5">
          <button
            type="button"
            onClick={() => onDeleteBoundary?.(hostNodeId, boundary.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除外框</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. 分区框检查器
  if (selectedZone && !selectedNode) {
    return (
      <div
        className="flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto"
        style={{ width: 224, minWidth: 224 }}
      >
        <div className="px-3 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-200">
          分区框
        </div>
        <Section label="标题">
          <input
            type="text"
            value={selectedZone.title ?? ''}
            onChange={(e) =>
              onUpdateZone?.(selectedZone.id, { title: e.target.value })
            }
            placeholder="分区名称"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text"
          />
        </Section>
        <Section label="颜色">
          <div className="flex flex-wrap gap-1.5">
            {['#38BDF8', '#A855F7', '#10B981', '#F59E0B', '#F43F5E', '#94A3B8'].map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={(selectedZone.color || '#38BDF8') === c}
                onClick={() => onUpdateZone?.(selectedZone.id, { color: c })}
              />
            ))}
          </div>
        </Section>
        <Section label="位置与尺寸">
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-1.5 py-1">
              <span className="text-slate-500">W</span>
              <input
                type="number"
                min={120}
                max={2400}
                value={Math.round(selectedZone.width)}
                onChange={(e) => {
                  const val = Math.max(120, Number(e.target.value) || 120);
                  onUpdateZone?.(selectedZone.id, { width: val });
                }}
                className="w-full bg-transparent text-slate-200 font-mono outline-none select-text"
              />
            </label>
            <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-1.5 py-1">
              <span className="text-slate-500">H</span>
              <input
                type="number"
                min={80}
                max={2400}
                value={Math.round(selectedZone.height)}
                onChange={(e) => {
                  const val = Math.max(80, Number(e.target.value) || 80);
                  onUpdateZone?.(selectedZone.id, { height: val });
                }}
                className="w-full bg-transparent text-slate-200 font-mono outline-none select-text"
              />
            </label>
          </div>
        </Section>
        <div className="mt-auto px-3 py-3 border-t border-white/5">
          <button
            type="button"
            onClick={() => onDeleteZone?.(selectedZone.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除分区框</span>
          </button>
        </div>
      </div>
    );
  }

  // 4. 标注气泡检查器
  if (selectedCallout && !selectedNode) {
    const { hostNodeId, callout } = selectedCallout;
    return (
      <div
        className="flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto"
        style={{ width: 224, minWidth: 224 }}
      >
        <div className="px-3 py-2.5 border-b border-white/10 text-xs font-semibold text-slate-200">
          标注气泡
        </div>
        <Section label="文字">
          <input
            type="text"
            value={callout.title}
            onChange={(e) =>
              onUpdateCallout?.(hostNodeId, callout.id, { title: e.target.value })
            }
            placeholder="标注内容"
            className="w-full px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 select-text"
          />
        </Section>
        <Section label="配色">
          <div className="flex flex-wrap gap-1.5">
            {['#F59E0B', '#38BDF8', '#10B981', '#F43F5E', '#A855F7', '#F8FAFC'].map((c) => (
              <ColorSwatch
                key={c}
                color={c}
                isActive={(callout.borderColor || '#F59E0B') === c}
                onClick={() =>
                  onUpdateCallout?.(hostNodeId, callout.id, {
                    borderColor: c,
                    background: `${c}33`,
                    color: c === '#F8FAFC' ? '#F8FAFC' : undefined,
                  })
                }
              />
            ))}
          </div>
        </Section>
        <div className="mt-auto px-3 py-3 border-t border-white/5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateCallout?.(hostNodeId, callout.id, { offsetX: 0, offsetY: 0 })
            }
            className="w-full py-1.5 rounded text-[11px] text-slate-300 border border-white/10 hover:bg-white/5"
          >
            复位默认位置
          </button>
          <button
            type="button"
            onClick={() => onDeleteCallout?.(hostNodeId, callout.id)}
            className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center justify-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>删除标注气泡</span>
          </button>
        </div>
      </div>
    );
  }

  const effectiveTab: PanelTab = selectedNode ? activeTab : 'canvas';
  const style = selectedNode?.style ?? {};
  const nodeId = selectedNode?.id ?? '';
  const patch = (s: Partial<MindMapNodeStyle>) => {
    if (!nodeId) return;
    onUpdateNodeStyle(nodeId, s);
  };
  const activeMarkers = selectedNode?.markers ?? [];
  const task: MindMapTask = selectedNode?.task ?? { status: 'todo', progress: 0 };

  const handlePickImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateImage || !nodeId) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(180 / Math.max(1, img.width), 116 / Math.max(1, img.height), 1);
        onUpdateImage(nodeId, {
          dataUrl,
          width: Math.max(48, Math.round(img.width * ratio)),
          height: Math.max(36, Math.round(img.height * ratio)),
          name: file.name,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const tabs: { id: PanelTab; label: string; disabled?: boolean }[] = [
    { id: 'style', label: '样式', disabled: !selectedNode },
    { id: 'task', label: '任务', disabled: !selectedNode },
    { id: 'canvas', label: '画布' },
  ];

  return (
    <div
      className="flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto"
      style={{ width: 224, minWidth: 224 }}
    >
      <div className="flex shrink-0 border-b border-white/5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={t.disabled}
            onClick={() => setActiveTab(t.id)}
            className={`flex-1 py-2 text-[11px] font-medium transition-colors ${
              t.disabled
                ? 'text-slate-600 cursor-not-allowed'
                : effectiveTab === t.id
                  ? 'text-sky-400 border-b-2 border-sky-400 cursor-pointer'
                  : 'text-slate-400 hover:text-slate-200 cursor-pointer'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {effectiveTab === 'style' && selectedNode && (
        <>
          <Section label="形状">
            <div className="flex gap-2">
              {(
                [
                  { v: 'rounded', label: '⌐', title: '圆角矩形' },
                  { v: 'rect', label: '□', title: '矩形' },
                  { v: 'pill', label: '( )', title: '胶囊' },
                ] as const
              ).map(({ v, label, title }) => (
                <button
                  key={v}
                  type="button"
                  title={title}
                  onClick={() => patch({ shape: v })}
                  className={`flex-1 py-1.5 rounded text-[11px] font-mono border transition-colors ${
                    (style.shape ?? 'rounded') === v
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </Section>

          <Section label="填充">
            <div className="flex flex-wrap gap-1.5 items-center">
              {FILL_COLORS.map((c) => (
                <ColorSwatch
                  key={c}
                  color={c}
                  emptyTitle="无填充"
                  isActive={(style.background ?? 'transparent') === c}
                  onClick={() => patch({ background: c })}
                />
              ))}
              <label
                title="自定义填充色"
                className="w-5 h-5 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden"
              >
                <input
                  type="color"
                  className="w-6 h-6 opacity-0 cursor-pointer -ml-0.5 -mt-0.5"
                  value={
                    style.background && style.background !== 'transparent'
                      ? style.background
                      : '#4F87FF'
                  }
                  onChange={(e) => patch({ background: e.target.value })}
                />
              </label>
            </div>
          </Section>

          <Section label="边框">
            <div className="flex flex-wrap gap-1.5 items-center">
              {FILL_COLORS.map((c) => (
                <ColorSwatch
                  key={c}
                  color={c}
                  emptyTitle="默认边框"
                  isActive={(style.borderColor ?? 'transparent') === c}
                  onClick={() => patch({ borderColor: c })}
                />
              ))}
              <label
                title="自定义边框色"
                className="w-5 h-5 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden"
              >
                <input
                  type="color"
                  className="w-6 h-6 opacity-0 cursor-pointer -ml-0.5 -mt-0.5"
                  value={
                    style.borderColor && style.borderColor !== 'transparent'
                      ? style.borderColor
                      : '#4F87FF'
                  }
                  onChange={(e) => patch({ borderColor: e.target.value })}
                />
              </label>
            </div>
          </Section>

          <Section label="文本">
            <div className="flex flex-wrap gap-1.5 items-center mb-2.5">
              {TEXT_COLORS.map((c) => (
                <ColorSwatch
                  key={c}
                  color={c}
                  emptyTitle="默认文字色"
                  isActive={(style.color || 'transparent') === c}
                  onClick={() => patch({ color: c === 'transparent' ? undefined : c })}
                />
              ))}
              <label
                title="自定义文字色"
                className="w-5 h-5 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden"
              >
                <input
                  type="color"
                  className="w-6 h-6 opacity-0 cursor-pointer -ml-0.5 -mt-0.5"
                  value={style.color || '#F8FAFC'}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </label>
            </div>

            <div className="flex items-center gap-2 mb-2">
              <span className="text-[10px] text-slate-500 w-7 shrink-0">字号</span>
              <input
                type="range"
                min={12}
                max={32}
                step={1}
                value={style.fontSize ?? 14}
                onChange={(e) => patch({ fontSize: Number(e.target.value) })}
                className="flex-1 accent-sky-500"
              />
              <span className="text-[10px] text-slate-300 w-5 text-right shrink-0 font-mono">
                {style.fontSize ?? 14}
              </span>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                title="加粗"
                onClick={() => patch({ bold: !style.bold })}
                className={`flex-1 py-1.5 rounded text-xs font-bold border transition-colors ${
                  style.bold
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                B
              </button>
              <button
                type="button"
                title="斜体"
                onClick={() => patch({ italic: !style.italic })}
                className={`flex-1 py-1.5 rounded text-xs italic border transition-colors ${
                  style.italic
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                I
              </button>
            </div>
          </Section>

          <Section label="标记">
            <div className="flex flex-wrap gap-1.5">
              {MINDMAP_MARKER_PRESETS.map((m) => {
                const active = activeMarkers.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onToggleMarker(nodeId, m.id)}
                    className={`px-2 py-1 rounded text-[10px] font-medium border transition-colors ${
                      active
                        ? 'ring-1 ring-white/40'
                        : 'bg-white/[0.03] border-white/10 opacity-70 hover:opacity-100'
                    }`}
                    style={
                      active
                        ? {
                            color: m.color,
                            borderColor: `${m.color}88`,
                            backgroundColor: `${m.color}24`,
                          }
                        : { color: m.color }
                    }
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </Section>

          <Section label="标签">
            <div className="flex flex-wrap gap-1.5 items-center">
              {(selectedNode.labels ?? []).map((lbl) => (
                <span
                  key={lbl}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-sky-500/15 text-sky-200 border border-sky-500/35"
                >
                  <span>{lbl}</span>
                  <button
                    type="button"
                    title="移除标签"
                    onClick={() =>
                      onUpdateLabels?.(
                        nodeId,
                        (selectedNode.labels ?? []).filter((x) => x !== lbl)
                      )
                    }
                    className="hover:text-rose-300 cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => onOpenPopover?.('label', nodeId)}
                className="px-2 py-0.5 rounded-full text-[10px] bg-white/5 border border-white/15 text-slate-300 hover:border-white/35"
              >
                + 标签
              </button>
            </div>
          </Section>

          <Section label="链接 / 媒体">
            <div className="flex items-center gap-1 mb-2">
              <input
                ref={linkInputRef}
                type="text"
                value={selectedNode.link ?? ''}
                onChange={(e) => onUpdateNodeLink(nodeId, e.target.value)}
                placeholder="https:// 或本地路径"
                className="flex-1 min-w-0 px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60 select-text"
              />
              {selectedNode.link && (
                <button
                  type="button"
                  title="清除链接"
                  onClick={() => onUpdateNodeLink(nodeId, '')}
                  className="p-1 rounded text-slate-500 hover:text-rose-300 hover:bg-white/10 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex gap-1.5">
              <input
                ref={imgInputRef}
                type="file"
                accept="image/*"
                onChange={handlePickImageFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => imgInputRef.current?.click()}
                className="flex-1 py-1 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 flex items-center justify-center gap-1"
              >
                <ImagePlus className="w-3 h-3" />
                <span>{selectedNode.image ? '换图' : '图片'}</span>
              </button>
              {selectedNode.image && (
                <button
                  type="button"
                  onClick={() => onUpdateImage?.(nodeId, undefined)}
                  className="px-2 py-1 rounded text-[10px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15"
                >
                  删图
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenPopover?.('equation', nodeId)}
                className="flex-1 py-1 rounded text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 flex items-center justify-center gap-1"
              >
                <Sigma className="w-3 h-3" />
                <span>公式</span>
              </button>
            </div>
          </Section>

          <div className="mt-auto px-3 py-3 border-t border-white/5 shrink-0">
            <button
              type="button"
              onClick={() => onResetNodeStyle(nodeId)}
              className="w-full py-1.5 rounded text-[11px] text-slate-400 border border-white/10 hover:border-white/25 hover:text-slate-200 transition-colors"
            >
              重设样式
            </button>
          </div>
        </>
      )}

      {effectiveTab === 'task' && selectedNode && (
        <>
          <Section label="待办复选">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-300">启用待办框</span>
              <Toggle checked={Boolean(selectedNode.todo)} onChange={() => onToggleTodo?.(nodeId)} />
            </div>
          </Section>

          <Section label="状态与优先级">
            <div className="grid grid-cols-3 gap-1.5 mb-2.5">
              {(
                [
                  { id: 'todo', label: '待办' },
                  { id: 'doing', label: '进行' },
                  { id: 'done', label: '完成' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    onUpdateTask?.(nodeId, {
                      ...task,
                      status: st.id,
                      progress: st.id === 'done' ? 100 : task.progress ?? 0,
                    })
                  }
                  className={`py-1 rounded text-[10px] border ${
                    selectedNode.task?.status === st.id
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 mb-2.5">
              {([1, 2, 3, 4, 5, 6, 7] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() =>
                    onUpdateTask?.(nodeId, {
                      ...task,
                      priority: selectedNode.task?.priority === p ? undefined : p,
                    })
                  }
                  className={`py-1 rounded text-[10px] font-mono border ${
                    selectedNode.task?.priority === p
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-500 w-7 shrink-0">进度</span>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={selectedNode.task?.progress ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateTask?.(nodeId, {
                    ...task,
                    progress: val,
                    status: val === 100 ? 'done' : val > 0 ? 'doing' : 'todo',
                  });
                }}
                className="flex-1 accent-sky-500"
              />
              <span className="text-[10px] font-mono text-slate-300 w-7 text-right">
                {selectedNode.task?.progress ?? 0}%
              </span>
            </div>
          </Section>

          <Section label="排期与负责人">
            <div className="flex flex-col gap-2">
              <input
                type="date"
                value={selectedNode.task?.startDate ?? ''}
                onChange={(e) =>
                  onUpdateTask?.(nodeId, {
                    ...task,
                    startDate: e.target.value || undefined,
                  })
                }
                className="px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200"
              />
              <input
                type="date"
                value={selectedNode.task?.endDate ?? ''}
                onChange={(e) =>
                  onUpdateTask?.(nodeId, {
                    ...task,
                    endDate: e.target.value || undefined,
                  })
                }
                className="px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200"
              />
              <input
                type="text"
                value={selectedNode.task?.assignee ?? ''}
                onChange={(e) =>
                  onUpdateTask?.(nodeId, {
                    ...task,
                    assignee: e.target.value || undefined,
                  })
                }
                placeholder="负责人"
                className="px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] text-slate-200 placeholder:text-slate-600 select-text"
              />
            </div>
          </Section>

          {selectedNode.task && (
            <div className="mt-auto px-3 py-3 border-t border-white/5 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateTask?.(nodeId, undefined)}
                className="w-full py-1.5 rounded text-[11px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15"
              >
                清除任务属性
              </button>
            </div>
          )}
        </>
      )}

      {effectiveTab === 'canvas' && (
        <>
          <Section label="结构">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onLayoutDirectionChange('right')}
                className={`flex-1 py-1.5 rounded text-[11px] border transition-colors flex items-center justify-center gap-1 ${
                  layoutDirection === 'right'
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                <span>→</span>
                <span>向右</span>
              </button>
              <button
                type="button"
                onClick={() => onLayoutDirectionChange('both')}
                className={`flex-1 py-1.5 rounded text-[11px] border transition-colors flex items-center justify-center gap-1 ${
                  layoutDirection === 'both'
                    ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                <span>↔</span>
                <span>双向</span>
              </button>
            </div>
          </Section>

          <Section label="分支">
            <div className="flex gap-1.5 mb-3">
              {(
                [
                  { v: 'curve', label: '曲线' },
                  { v: 'elbow', label: '折线' },
                  { v: 'straight', label: '直线' },
                ] as const
              ).map(({ v, label }) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onBranchStyleChange(v)}
                  className={`flex-1 py-1 rounded text-[10px] border transition-colors ${
                    branchStyle === v
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] text-slate-300">彩虹分支</span>
              <Toggle checked={rainbowBranch} onChange={onRainbowBranchChange} />
            </div>

            {!rainbowBranch && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">主色</span>
                <label className="flex-1 h-6 rounded border border-white/15 hover:border-white/40 cursor-pointer overflow-hidden">
                  <div
                    className="w-full h-full"
                    style={{ background: branchColor || '#4F87FF' }}
                  />
                  <input
                    type="color"
                    className="sr-only"
                    value={branchColor || '#4F87FF'}
                    onChange={(e) => onBranchColorChange(e.target.value)}
                  />
                </label>
              </div>
            )}
          </Section>

          <Section label="背景">
            <div className="flex gap-1.5">
              {(
                [
                  { v: 'dots', label: '点阵' },
                  { v: 'grid', label: '网格' },
                  { v: 'plain', label: '纯净' },
                ] as const
              ).map(({ v, label }) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => onCanvasBgChange(v)}
                  className={`flex-1 py-1 rounded text-[10px] border transition-colors ${
                    canvasBg === v
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </Section>

          <Section label="配色方案">
            <div className="grid grid-cols-2 gap-1.5">
              {MINDMAP_COLOR_THEMES.map((theme) => {
                const isActive =
                  rainbowBranch === theme.rainbowBranch &&
                  canvasBg === theme.canvasBg &&
                  (theme.rainbowBranch ||
                    branchColor.toLowerCase() === theme.branchColor.toLowerCase());
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      if (onApplyColorTheme) {
                        onApplyColorTheme(theme);
                      } else {
                        onRainbowBranchChange(theme.rainbowBranch);
                        if (!theme.rainbowBranch) onBranchColorChange(theme.branchColor);
                        onCanvasBgChange(theme.canvasBg);
                      }
                    }}
                    className={`flex flex-col gap-1.5 p-2 rounded-md border text-left transition-colors ${
                      isActive
                        ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      {theme.swatches.slice(0, 4).map((sw, idx) => (
                        <span
                          key={`${theme.id}-${idx}`}
                          className="w-3 h-3 rounded-sm border border-white/15 shrink-0"
                          style={{ backgroundColor: sw }}
                        />
                      ))}
                    </div>
                    <span className="text-[10px] font-medium truncate">{theme.label}</span>
                  </button>
                );
              })}
            </div>
          </Section>
        </>
      )}
    </div>
  );
};
