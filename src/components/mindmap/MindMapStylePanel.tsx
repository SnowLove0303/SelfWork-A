import React from 'react';
import { X } from 'lucide-react';
import {
  MindMapBranchStyle,
  MindMapCanvasBg,
  MindMapNode,
  MindMapNodeStyle,
  MINDMAP_MARKER_PRESETS,
} from '../../types/mindmap.ts';

// ─── Preset colour palettes ──────────────────────────────────────────────────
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
  layoutDirection: 'right' | 'both';
  branchStyle: MindMapBranchStyle;
  canvasBg: MindMapCanvasBg;
  rainbowBranch: boolean;
  branchColor: string;
  onUpdateNodeStyle: (nodeId: string, style: Partial<MindMapNodeStyle>) => void;
  onToggleMarker: (nodeId: string, markerId: string) => void;
  onUpdateNodeLink: (nodeId: string, link: string) => void;
  onLayoutDirectionChange: (dir: 'right' | 'both') => void;
  onBranchStyleChange: (style: MindMapBranchStyle) => void;
  onCanvasBgChange: (bg: MindMapCanvasBg) => void;
  onRainbowBranchChange: (val: boolean) => void;
  onBranchColorChange: (color: string) => void;
  onResetNodeStyle: (nodeId: string) => void;
}

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
}

const Toggle: React.FC<ToggleProps> = ({ checked, onChange }) => (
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

interface SectionProps {
  label: string;
  children: React.ReactNode;
}

const Section: React.FC<SectionProps> = ({ label, children }) => (
  <div className="px-3 py-2.5 border-t border-white/5">
    <p className="text-[10px] text-slate-500 tracking-wider mb-2">{label}</p>
    {children}
  </div>
);

interface ColorSwatchProps {
  color: string;
  isActive: boolean;
  emptyTitle?: string;
  onClick: () => void;
}

const ColorSwatch: React.FC<ColorSwatchProps> = ({
  color,
  isActive,
  emptyTitle = '默认',
  onClick,
}) => {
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

type PanelTab = 'style' | 'canvas';

export const MindMapStylePanel: React.FC<MindMapStylePanelProps> = ({
  selectedNode,
  layoutDirection,
  branchStyle,
  canvasBg,
  rainbowBranch,
  branchColor,
  onUpdateNodeStyle,
  onToggleMarker,
  onUpdateNodeLink,
  onLayoutDirectionChange,
  onBranchStyleChange,
  onCanvasBgChange,
  onRainbowBranchChange,
  onBranchColorChange,
  onResetNodeStyle,
}) => {
  const [activeTab, setActiveTab] = React.useState<PanelTab>('style');

  if (!selectedNode && activeTab === 'style') return null;

  const style = selectedNode?.style ?? {};
  const nodeId = selectedNode?.id ?? '';

  const patch = (s: Partial<MindMapNodeStyle>) => {
    if (!nodeId) return;
    onUpdateNodeStyle(nodeId, s);
  };

  const tabs: { id: PanelTab; label: string }[] = [
    { id: 'style', label: '样式' },
    { id: 'canvas', label: '画布' },
  ];

  const activeMarkers = selectedNode?.markers ?? [];

  return (
    <div
      className="flex flex-col h-full bg-slate-900/95 backdrop-blur-xl border-l border-white/10 select-none overflow-y-auto"
      style={{ width: 224, minWidth: 224 }}
    >
      {/* ── Tab bar（双真实功能标签，无空壳占位） ── */}
      <div className="flex shrink-0 border-b border-white/5">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`flex-1 py-2 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === t.id
                ? 'text-sky-400 border-b-2 border-sky-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'style' && selectedNode && (
        <>
          {/* ── 形状 ── */}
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

          {/* ── 填充颜色 ── */}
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

          {/* ── 边框颜色 ── */}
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

          {/* ── 文本（字色、字号、粗斜体） ── */}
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

          {/* ── 状态标记 ── */}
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

          {/* ── 链接 / 路径 ── */}
          <Section label="链接">
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={selectedNode.link ?? ''}
                onChange={(e) => onUpdateNodeLink(nodeId, e.target.value)}
                placeholder="https:// 或本地路径"
                className="flex-1 min-w-0 px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60"
              />
              {selectedNode.link && (
                <button
                  type="button"
                  title="清除链接"
                  onClick={() => onUpdateNodeLink(nodeId, '')}
                  className="p-1 rounded text-slate-500 hover:text-rose-300 hover:bg-white/10 transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </Section>

          {/* ── Reset button ── */}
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

      {activeTab === 'canvas' && (
        <>
          {/* ── 布局方向 ── */}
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

          {/* ── 连线风格与分支配色 ── */}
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

          {/* ── 画布底纹 ── */}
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
        </>
      )}
    </div>
  );
};
