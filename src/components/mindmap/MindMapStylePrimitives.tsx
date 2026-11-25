import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Pipette, RefreshCw, RotateCcw } from 'lucide-react';
import { MindMapNodeStyle, MindMapQuickStyleId } from '../../types/mindmap.ts';
import { QUICK_STYLE_PRESETS } from './styleEngine.ts';

/** Xmind 风格精简 9 列弹出色板墙 */
export const XMIND_DEFAULT_COLOR_WALL: string[] = [
  '#FFFFFF', '#E2E8F0', '#94A3B8', '#475569', '#1E293B', '#0F172A', '#38BDF8', '#4F87FF', '#6366F1',
  '#8B5CF6', '#C77DFF', '#EC4899', '#F43F5E', '#FF6B6B', '#FF9A3C', '#F59E0B', '#FFD93D', '#6BCB77',
  '#10B981', '#14B8A6', '#06B6D4', '#0284C7', '#1D4ED8', '#7C3AED', '#BE123C', '#B45309', '#047857',
];

interface ActivePopoverState {
  id: string;
  rect: DOMRect;
  width: number;
  maxHeight: number;
  triggerEl: HTMLElement | null;
}

interface PopoverContextValue {
  openId: string | null;
  togglePopover: (id: string, triggerEl: HTMLElement, width?: number, maxHeight?: number) => void;
  closePopover: () => void;
}

const PopoverContext = createContext<PopoverContextValue>({
  openId: null,
  togglePopover: () => {},
  closePopover: () => {},
});

export function useStylePopover(): PopoverContextValue {
  return useContext(PopoverContext);
}

/**
 * 样式面板唯一互斥弹层容器（固定 Portal 锚定，防溢出裁剪）
 */
export const StylePopoverRoot: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const [active, setActive] = useState<ActivePopoverState | null>(null);
  const activeRef = useRef<ActivePopoverState | null>(null);
  activeRef.current = active;

  const closePopover = useCallback(() => setActive(null), []);

  const togglePopover = useCallback(
    (id: string, triggerEl: HTMLElement, width = 224, maxHeight = 320) => {
      setActive((prev) => {
        if (prev?.id === id) return null;
        return {
          id,
          rect: triggerEl.getBoundingClientRect(),
          width,
          maxHeight,
          triggerEl,
        };
      });
    },
    []
  );

  useEffect(() => {
    if (!active) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setActive(null);
      }
    };
    const handleResizeOrScroll = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest?.('[data-style-popover-portal="true"]')) return;
      if (activeRef.current?.triggerEl && document.contains(activeRef.current.triggerEl)) {
        const nextRect = activeRef.current.triggerEl.getBoundingClientRect();
        setActive((prev) => (prev ? { ...prev, rect: nextRect } : null));
      } else {
        setActive(null);
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);
    return () => {
      window.removeEventListener('keydown', handleEsc, true);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
    };
  }, [active]);

  return (
    <PopoverContext.Provider value={{ openId: active?.id ?? null, togglePopover, closePopover }}>
      <ActivePopoverRectContext.Provider value={active}>
        {children}
      </ActivePopoverRectContext.Provider>
    </PopoverContext.Provider>
  );
};

const ActivePopoverRectContext = createContext<ActivePopoverState | null>(null);

export const StylePopoverPortal: React.FC<{
  id: string;
  children: (close: () => void) => React.ReactNode;
}> = ({ id, children }) => {
  const active = useContext(ActivePopoverRectContext);
  const { closePopover } = useStylePopover();
  const portalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (active?.id !== id) return;
    const handleDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (portalRef.current?.contains(target)) return;
      if (active.triggerEl?.contains(target)) return;
      closePopover();
    };
    window.addEventListener('mousedown', handleDown, true);
    return () => window.removeEventListener('mousedown', handleDown, true);
  }, [active, id, closePopover]);

  if (!active || active.id !== id || typeof document === 'undefined') return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const preferredLeft = active.rect.left - active.width - 10;
  const left = Math.max(12, Math.min(preferredLeft, vw - active.width - 12));
  const top = Math.max(12, Math.min(active.rect.top - 4, vh - active.maxHeight - 12));

  return createPortal(
    <div
      ref={portalRef}
      data-style-popover-portal="true"
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed z-[120] rounded-xl bg-slate-900/98 backdrop-blur-xl border border-white/15 shadow-[0_14px_40px_rgba(0,0,0,0.65)] text-slate-200 select-none overflow-y-auto"
      style={{
        left,
        top,
        width: active.width,
        maxHeight: active.maxHeight,
      }}
    >
      {children(closePopover)}
    </div>,
    document.body
  );
};

/** 对应 Xmind 2475.js hr.vk-divider-on-surface (margin: 8px 20px) */
export const DividerLine: React.FC = () => (
  <div className="mx-5 my-2 h-px bg-white/[0.08] shrink-0" />
);

/** 对应 Xmind section-collapse：可折叠标题行 + 同行右侧主控件插槽 */
export const SectionCollapse: React.FC<{
  title: string;
  defaultOpen?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, defaultOpen = true, rightSlot, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="px-4 py-1.5">
      <div className="flex items-center justify-between min-h-[26px]">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 text-left text-[11px] font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <ChevronDown
            className={`w-3 h-3 text-slate-400 transition-transform duration-150 ${
              open ? 'rotate-0' : '-rotate-90'
            }`}
          />
          <span>{title}</span>
        </button>
        {rightSlot && (
          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            {rightSlot}
          </div>
        )}
      </div>
      {open && <div className="pt-2 space-y-2">{children}</div>}
    </div>
  );
};

/** 对应 Xmind panel-field：简洁属性行 */
export const PanelField: React.FC<{
  label: string;
  rightLabel?: React.ReactNode;
  inline?: boolean;
  children: React.ReactNode;
}> = ({ label, rightLabel, inline = false, children }) => {
  if (inline) {
    return (
      <div className="flex items-center justify-between gap-2 min-h-[26px]">
        <span className="text-[11px] text-slate-400 shrink-0">{label}</span>
        <div className="flex items-center gap-1.5 min-w-0">{children}</div>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-slate-400">{label}</span>
        {rightLabel && <span className="text-[10px] text-slate-500">{rightLabel}</span>}
      </div>
      <div>{children}</div>
    </div>
  );
};

/**
 * 对应 Xmind color-well + color-wall：
 * 面板仅占 1 个紧凑色块触发器，点击向左弹出 9 列色板墙 + 无色 + Hex/自定义取色
 */
export const ColorWell: React.FC<{
  id: string;
  value?: string;
  fallbackColor?: string;
  mixed?: boolean;
  disabled?: boolean;
  title?: string;
  emptyLabel?: string;
  swatches?: string[];
  allowClear?: boolean;
  onChange: (color: string | undefined) => void;
}> = ({
  id,
  value,
  fallbackColor = '#38BDF8',
  mixed = false,
  disabled = false,
  title = '选择颜色',
  emptyLabel = '默认/无填充',
  swatches = XMIND_DEFAULT_COLOR_WALL,
  allowClear = true,
  onChange,
}) => {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isTransparent = !mixed && (!value || value === 'transparent');
  const displayHex =
    !mixed && value && /^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7).toUpperCase() : '';
  const [hexDraft, setHexDraft] = useState(displayHex);

  useEffect(() => {
    setHexDraft(displayHex);
  }, [displayHex, isOpen]);

  const previewStyle: React.CSSProperties = mixed
    ? {
        background:
          'repeating-linear-gradient(135deg, rgba(148,163,184,0.45) 0 3px, rgba(30,41,59,0.9) 3px 6px)',
      }
    : isTransparent
      ? {
          background:
            'repeating-linear-gradient(45deg,#52525b 0,#52525b 2px,transparent 0,transparent 50%) 0/7px 7px',
        }
      : { backgroundColor: value };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={mixed ? `${title}（多选混合态）` : title}
        onClick={() => triggerRef.current && togglePopover(id, triggerRef.current, 224, 260)}
        className={`h-6 px-1.5 rounded-md border flex items-center gap-1 transition-colors shrink-0 ${
          disabled
            ? 'opacity-40 cursor-not-allowed border-white/10 bg-white/[0.02]'
            : isOpen
              ? 'border-sky-400/70 bg-sky-500/15 cursor-pointer'
              : 'border-white/15 bg-white/[0.05] hover:border-white/35 cursor-pointer'
        }`}
      >
        <span
          className="w-4 h-3.5 rounded-[3px] border border-white/25 shrink-0"
          style={previewStyle}
        />
        <ChevronDown className="w-2.5 h-2.5 text-slate-400 shrink-0" />
      </button>

      <StylePopoverPortal id={id}>
        {(close) => (
          <div className="p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-300">{title}</span>
              {allowClear && (
                <button
                  type="button"
                  onClick={() => {
                    onChange(undefined);
                    close();
                  }}
                  className="px-1.5 py-0.5 rounded text-[10px] border border-white/10 bg-white/[0.04] hover:bg-white/10 text-slate-300 cursor-pointer"
                >
                  {emptyLabel}
                </button>
              )}
            </div>

            <div className="grid grid-cols-9 gap-1.5">
              {swatches.map((swatch) => {
                const selected =
                  !mixed && value && value.toLowerCase() === swatch.toLowerCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    title={swatch}
                    onClick={() => {
                      onChange(swatch);
                      close();
                    }}
                    className={`w-[18px] h-[18px] rounded-[4px] border transition-transform hover:scale-110 cursor-pointer ${
                      selected
                        ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-slate-900 border-white'
                        : 'border-white/20'
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                );
              })}
            </div>

            <div className="pt-1.5 border-t border-white/10 flex items-center gap-1.5">
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => {
                  const v = e.target.value;
                  setHexDraft(v);
                  if (/^#[0-9a-f]{6}$/i.test(v.trim())) {
                    onChange(v.trim().toUpperCase());
                  }
                }}
                placeholder="#38BDF8"
                className="flex-1 min-w-0 px-2 py-1 rounded bg-black/40 border border-white/10 text-[11px] font-mono text-slate-200 outline-none focus:border-sky-400/60 select-text"
              />
              <label
                title="自定义取色器"
                className="relative h-6 px-2 rounded bg-white/5 hover:bg-white/10 border border-white/15 flex items-center justify-center cursor-pointer shrink-0 text-slate-300"
              >
                <Pipette className="w-3 h-3" />
                <input
                  type="color"
                  className="sr-only"
                  value={displayHex || (fallbackColor.startsWith('#') ? fallbackColor.slice(0, 7) : '#38BDF8')}
                  onChange={(e) => onChange(e.target.value.toUpperCase())}
                />
              </label>
            </div>
          </div>
        )}
      </StylePopoverPortal>
    </>
  );
};

/** 对应 Xmind shape-group-popover：侧栏只放 1 个当前形状触发按钮 */
export interface ShapeOptionItem<T extends string> {
  value: T;
  label: string;
  symbol: React.ReactNode;
}

export function ShapeGroupPopover<T extends string>({
  id,
  value,
  mixed = false,
  disabled = false,
  title = '选择造型',
  options,
  columns = 4,
  popoverWidth = 228,
  onChange,
}: {
  id: string;
  value: T;
  mixed?: boolean;
  disabled?: boolean;
  title?: string;
  options: Array<ShapeOptionItem<T>>;
  columns?: number;
  popoverWidth?: number;
  onChange: (value: T) => void;
}) {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={mixed ? `${title}（混合态）` : `${title}: ${current?.label ?? ''}`}
        onClick={() => triggerRef.current && togglePopover(id, triggerRef.current, popoverWidth, 240)}
        className={`h-6 px-2 rounded-md border flex items-center gap-1.5 text-[11px] transition-colors shrink-0 ${
          disabled
            ? 'opacity-40 cursor-not-allowed border-white/10 bg-white/[0.02]'
            : isOpen
              ? 'border-sky-400/70 bg-sky-500/15 text-sky-200 cursor-pointer'
              : 'border-white/15 bg-white/[0.05] hover:border-white/35 text-slate-200 cursor-pointer'
        }`}
      >
        <span className="font-mono text-[11px] leading-none">
          {mixed ? '—' : current?.symbol}
        </span>
        <span className="text-[10px] text-slate-300 truncate max-w-[60px]">
          {mixed ? '多值' : current?.label}
        </span>
        <ChevronDown className="w-2.5 h-2.5 text-slate-400 shrink-0" />
      </button>

      <StylePopoverPortal id={id}>
        {(close) => (
          <div className="p-2.5">
            <div className="text-[10px] text-slate-400 mb-2 px-0.5">{title}</div>
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
              {options.map((opt) => {
                const active = !mixed && opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      close();
                    }}
                    className={`py-1.5 px-1 rounded-md border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span className="font-mono text-xs leading-none">{opt.symbol}</span>
                    <span className="text-[9px] opacity-85 truncate max-w-full">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </StylePopoverPortal>
    </>
  );
}

/** 对应 Xmind topic-quick-style：侧栏顶部仅渲染 1 个当前快速样式预览触发器 */
export const QuickStylePopover: React.FC<{
  id: string;
  activeQuickStyleId?: MindMapQuickStyleId;
  mixed?: boolean;
  onSelect: (patch: Partial<MindMapNodeStyle>) => void;
}> = ({ id, activeQuickStyleId, mixed = false, onSelect }) => {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = !mixed
    ? QUICK_STYLE_PRESETS.find((p) => p.id === activeQuickStyleId)
    : undefined;

  return (
    <div className="px-4 pt-3 pb-1">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => triggerRef.current && togglePopover(id, triggerRef.current, 212, 310)}
        className={`w-full h-9 px-3 rounded-lg border flex items-center justify-between transition-colors cursor-pointer ${
          isOpen ? 'border-sky-400/70 ring-1 ring-sky-400/40' : 'border-white/15 hover:border-white/30'
        }`}
        style={
          current
            ? {
                backgroundColor: current.swatchBg,
                borderColor: current.swatchBorder,
                color: current.swatchText,
              }
            : { backgroundColor: 'rgba(255,255,255,0.04)', color: '#CBD5E1' }
        }
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] text-slate-400 shrink-0">快速样式</span>
          <span className="text-[11px] font-medium truncate">
            {mixed ? '混合' : current ? current.label : '默认样式'}
          </span>
        </div>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      <StylePopoverPortal id={id}>
        {(close) => (
          <div className="p-2 space-y-1">
            <button
              type="button"
              onClick={() => {
                onSelect({
                  quickStyleId: undefined,
                  strikethrough: undefined,
                  shadow: undefined,
                });
                close();
              }}
              className={`w-full px-2.5 py-1.5 rounded-lg border text-left text-[11px] flex items-center justify-between transition-colors cursor-pointer ${
                !mixed && !activeQuickStyleId
                  ? 'bg-sky-500/15 border-sky-400/60 text-sky-200'
                  : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/10'
              }`}
            >
              <span>默认样式</span>
              {!mixed && !activeQuickStyleId && <Check className="w-3.5 h-3.5 text-sky-300" />}
            </button>

            {QUICK_STYLE_PRESETS.map((qp) => {
              const active = !mixed && activeQuickStyleId === qp.id;
              return (
                <button
                  key={qp.id}
                  type="button"
                  onClick={() => {
                    onSelect(qp.style);
                    close();
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-medium flex items-center justify-between transition-all cursor-pointer ${
                    active ? 'ring-1 ring-white/70' : 'opacity-90 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: qp.swatchBg,
                    borderColor: qp.swatchBorder,
                    color: qp.swatchText,
                  }}
                >
                  <span className={qp.id === 'cross-out' ? 'line-through' : ''}>{qp.label}</span>
                  {active && <Check className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>
        )}
      </StylePopoverPortal>
    </div>
  );
};

/** 通用紧凑弹层按钮（用于字体族、颜色主题等） */
export const CompactTriggerPopover: React.FC<{
  id: string;
  label: React.ReactNode;
  disabled?: boolean;
  title?: string;
  popoverWidth?: number;
  maxHeight?: number;
  className?: string;
  children: (close: () => void) => React.ReactNode;
}> = ({
  id,
  label,
  disabled = false,
  title,
  popoverWidth = 220,
  maxHeight = 280,
  className = '',
  children,
}) => {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        onClick={() =>
          triggerRef.current && togglePopover(id, triggerRef.current, popoverWidth, maxHeight)
        }
        className={`h-6 px-2 rounded-md border flex items-center justify-between gap-1 text-[11px] transition-colors ${
          disabled
            ? 'opacity-40 cursor-not-allowed border-white/10 bg-white/[0.02] text-slate-500'
            : isOpen
              ? 'border-sky-400/70 bg-sky-500/15 text-sky-200 cursor-pointer'
              : 'border-white/15 bg-white/[0.05] hover:border-white/35 text-slate-200 cursor-pointer'
        } ${className}`}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="w-2.5 h-2.5 text-slate-400 shrink-0" />
      </button>

      <StylePopoverPortal id={id}>{children}</StylePopoverPortal>
    </>
  );
};

/** 对应 Xmind update-style：底部合并式「更新样式 ▾」+「重设」 */
export const UpdateStylePopover: React.FC<{
  id: string;
  siblingCount: number;
  sameDepthCount: number;
  onSyncSiblings?: () => void;
  onSyncSameDepth?: () => void;
  onReset: () => void;
  resetLabel?: string;
}> = ({
  id,
  siblingCount,
  sameDepthCount,
  onSyncSiblings,
  onSyncSameDepth,
  onReset,
  resetLabel = '重设样式',
}) => {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const canUpdate =
    (siblingCount >= 2 && Boolean(onSyncSiblings)) ||
    (sameDepthCount >= 2 && Boolean(onSyncSameDepth));

  return (
    <div className="mt-auto shrink-0 pb-3">
      <DividerLine />
      <div className="px-4 pt-1 flex items-center gap-2">
        {canUpdate && (
          <>
            <button
              ref={triggerRef}
              type="button"
              onClick={() => triggerRef.current && togglePopover(id, triggerRef.current, 188, 160)}
              className={`flex-1 h-7 px-2.5 rounded-md border text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                isOpen
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                  : 'bg-white/[0.06] border-white/12 hover:bg-white/10 text-slate-200'
              }`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>更新样式</span>
              <ChevronDown className="w-2.5 h-2.5 text-slate-400" />
            </button>

            <StylePopoverPortal id={id}>
              {(close) => (
                <div className="p-1.5 space-y-1">
                  {siblingCount >= 2 && onSyncSiblings && (
                    <button
                      type="button"
                      onClick={() => {
                        onSyncSiblings();
                        close();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-md text-left text-[11px] text-slate-200 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                    >
                      <span>更新到同级主题</span>
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {siblingCount}
                      </span>
                    </button>
                  )}
                  {sameDepthCount >= 2 && onSyncSameDepth && (
                    <button
                      type="button"
                      onClick={() => {
                        onSyncSameDepth();
                        close();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-md text-left text-[11px] text-slate-200 hover:bg-white/10 flex items-center justify-between cursor-pointer"
                    >
                      <span>更新到同层级主题</span>
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {sameDepthCount}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </StylePopoverPortal>
          </>
        )}

        <button
          type="button"
          onClick={onReset}
          className={`${canUpdate ? 'px-2.5' : 'flex-1'} h-7 rounded-md border border-white/10 hover:border-white/25 hover:bg-white/5 text-[11px] text-slate-400 hover:text-slate-200 flex items-center justify-center gap-1 transition-colors cursor-pointer`}
        >
          <RotateCcw className="w-3 h-3" />
          <span>{resetLabel}</span>
        </button>
      </div>
    </div>
  );
};
