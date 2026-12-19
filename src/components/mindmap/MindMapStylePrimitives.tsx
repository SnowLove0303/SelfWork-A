import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Pipette, RefreshCw, RotateCcw } from 'lucide-react';
import { MindMapNodeStyle, MindMapQuickStyleId } from '../../types/mindmap.ts';
import { buildQuickStylePatch, QUICK_STYLE_PRESETS } from './styleEngine.ts';
import { XMIND_COLOR_WALL_SWATCHES, XMIND_FONT_SIZE_PRESETS } from './themeCatalog.ts';

function cssColorToHex(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  const rgba = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(trimmed);
  if (rgba) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `#${toHex(rgba[1])}${toHex(rgba[2])}${toHex(rgba[3])}`.toUpperCase();
  }
  return '';
}

/** Xmind 风格 9 列 63 色全谱色板墙（SSOT 来自 themeCatalog.ts） */
export const XMIND_DEFAULT_COLOR_WALL: string[] = [...XMIND_COLOR_WALL_SWATCHES];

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

const ActivePopoverRectContext = createContext<ActivePopoverState | null>(null);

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
      className="fixed z-[120] rounded-[10px] vk-surface-popover text-fg-primary select-none overflow-y-auto"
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

/** 对应 Xmind vana.css: hr.vk-divider-on-surface (margin: 8px 20px) */
export const DividerLine: React.FC = () => (
  <div className="mx-5 my-2 h-px bg-border-subtle shrink-0" />
);

/** 对应 Xmind section-collapse: padding 12px 20px，折叠箭头 + 标题 + 可选精简计数 + 右侧同行插槽 */
export const SectionCollapse: React.FC<{
  title: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, badge, defaultOpen = true, rightSlot, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="px-5 py-3">
      <div className="flex items-center justify-between gap-2 min-h-[24px]">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 min-w-0 text-left text-[12px] font-semibold text-slate-100 hover:text-white transition-colors cursor-pointer"
        >
          <ChevronDown
            className={`w-3 h-3 text-slate-400 transition-transform duration-150 -ml-1 shrink-0 ${
              open ? 'rotate-0' : '-rotate-90'
            }`}
          />
          <span className="truncate">{title}</span>
          {badge && <span className="shrink-0">{badge}</span>}
        </button>
        {rightSlot && (
          <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
            {rightSlot}
          </div>
        )}
      </div>
      {open && <div className="mt-3 space-y-3">{children}</div>}
    </div>
  );
};

/** 通用三态开关（支持确定态 true/false 及多选混合态 mixed） */
export const PanelToggle: React.FC<{
  checked: boolean;
  mixed?: boolean;
  disabled?: boolean;
  title?: string;
  testId?: string;
  onChange: (v: boolean) => void;
}> = ({ checked, mixed = false, disabled = false, title, testId, onChange }) => (
  <button
    type="button"
    role="switch"
    data-testid={testId}
    aria-checked={mixed ? 'mixed' : checked}
    disabled={disabled}
    title={mixed ? `${title || ''}（多选混合，点击统一开启）` : title}
    onClick={() => onChange(mixed ? true : !checked)}
    className={`relative shrink-0 rounded-full transition-all duration-100 ${
      disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer active:scale-95'
    }`}
    style={{ width: 30, height: 17 }}
  >
    <div
      className={`absolute inset-0 rounded-full transition-colors duration-150 ${
        mixed ? 'bg-sky-500/45' : checked ? 'bg-sky-500' : 'bg-white/15'
      }`}
    />
    <div
      className="absolute top-[2px] rounded-full bg-white shadow transition-transform duration-150"
      style={{
        width: 13,
        height: 13,
        transform: mixed
          ? 'translateX(8.5px)'
          : checked
            ? 'translateX(15px)'
            : 'translateX(2px)',
      }}
    />
  </button>
);

/** 对应 Xmind uk-format-panel-sub-section：左标签 + 右控件行 */
export const XmindFieldRow: React.FC<{
  label: string;
  children: React.ReactNode;
}> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-2 min-h-[24px]">
    <span className="text-[11px] text-slate-400 truncate shrink-0">{label}</span>
    <div className="flex items-center gap-2 shrink-0">{children}</div>
  </div>
);

/** 对应 Xmind panel-field（上标小标签 + 控件） */
export const PanelField: React.FC<{
  label: string;
  rightLabel?: React.ReactNode;
  inline?: boolean;
  children: React.ReactNode;
}> = ({ label, rightLabel, inline = false, children }) => {
  if (inline) {
    return (
      <div className="flex items-center justify-between gap-2 min-h-[24px]">
        <span className="text-[11px] text-slate-400 shrink-0">{label}</span>
        <div className="flex items-center gap-2 min-w-0">{children}</div>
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
 * 对应 Xmind .vk-select-base / drop-down (`24px` 高，支持 `72px` / `148px` / `flex-1` / `w-full`)
 * 彻底替代面板内的横向分段小按钮排墙
 */
export interface SelectDropdownOption<T> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  subtitle?: string;
  optionStyle?: React.CSSProperties;
}

export function SelectDropdown<T extends string | number | undefined>({
  id,
  value,
  options,
  mixed = false,
  disabled = false,
  title,
  placeholder = '默认',
  widthClass = 'w-[72px]',
  popoverWidth = 176,
  popoverMaxHeight = 320,
  columns = 1,
  onChange,
}: {
  id: string;
  value: T;
  options: Array<SelectDropdownOption<T>>;
  mixed?: boolean;
  disabled?: boolean;
  title?: string;
  placeholder?: string;
  widthClass?: string;
  popoverWidth?: number;
  popoverMaxHeight?: number;
  columns?: 1 | 2;
  onChange: (value: T) => void;
}) {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const current = !mixed ? options.find((o) => o.value === value) : undefined;

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={mixed ? `${title || ''}（多选混合）` : title || current?.label}
        onClick={() =>
          triggerRef.current && togglePopover(id, triggerRef.current, popoverWidth, popoverMaxHeight)
        }
        className={`h-6 px-2 rounded-[6px] border flex items-center justify-between gap-1 text-[11px] transition-colors shrink-0 ${widthClass} ${
          disabled
            ? 'opacity-40 cursor-not-allowed border-border-subtle bg-canvas-inset text-fg-subtle'
            : isOpen
              ? 'border-brand-primary bg-brand-subtle text-[#99c7f2] cursor-pointer'
              : 'border-border-default bg-canvas-elevated hover:bg-canvas-card hover:border-border-emphasis text-fg-primary cursor-pointer'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {mixed ? (
            <span className="text-slate-400">多值</span>
          ) : current?.icon ? (
            <span className="shrink-0 flex items-center">{current.icon}</span>
          ) : null}
          {!mixed && (
            <span className="truncate" style={current?.optionStyle}>
              {current ? current.label : placeholder}
            </span>
          )}
        </span>
        <ChevronDown className="w-2.5 h-2.5 text-slate-400 shrink-0" />
      </button>

      <StylePopoverPortal id={id}>
        {(close) => (
          <div className={columns === 2 ? 'p-1.5 grid grid-cols-2 gap-1' : 'p-1.5 space-y-0.5'}>
            {options.map((opt, idx) => {
              const selected = !mixed && opt.value === value;
              return (
                <button
                  key={`${idx}-${String(opt.value)}`}
                  type="button"
                  data-select-option={String(opt.value)}
                  onClick={() => {
                    onChange(opt.value);
                    close();
                  }}
                  className={`w-full ${
                    columns === 2 ? 'px-2 py-1.5' : 'px-2.5 py-1.5'
                  } rounded-md text-left text-[11px] flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                    selected
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    {opt.icon && <span className="shrink-0 flex items-center">{opt.icon}</span>}
                    <span className="truncate" style={opt.optionStyle}>
                      {opt.label}
                    </span>
                  </span>
                  {selected && <Check className="w-3 h-3 text-sky-300 shrink-0" />}
                </button>
              );
            })}
          </div>
        )}
      </StylePopoverPortal>
    </>
  );
}

/** 对应 Xmind font-size combo-box (`w-[72px] h-6`，18 档 3 列网格预设 + 可编辑输入) */
export const FontSizeCombo: React.FC<{
  id: string;
  value: number;
  mixed?: boolean;
  onChange: (size: number) => void;
}> = ({ id, value, mixed = false, onChange }) => {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(mixed ? '' : String(value));

  useEffect(() => {
    setDraft(mixed ? '' : String(value));
  }, [value, mixed]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      setDraft(mixed ? '' : String(value));
      return;
    }
    const clamped = Math.max(8, Math.min(72, parsed));
    setDraft(String(clamped));
    onChange(clamped);
  };

  return (
    <div
      ref={wrapRef}
      className={`w-[72px] h-6 rounded-md border flex items-center overflow-hidden shrink-0 transition-colors ${
        isOpen
          ? 'border-sky-400/70 bg-sky-500/15'
          : 'border-white/15 bg-white/[0.05] hover:border-white/30'
      }`}
    >
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        placeholder={mixed ? '多值' : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit(draft);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className="w-full min-w-0 h-full pl-2 pr-1 bg-transparent text-[11px] font-mono tabular-nums text-slate-200 outline-none select-text"
      />
      <button
        type="button"
        title="字号预设"
        onClick={() => wrapRef.current && togglePopover(id, wrapRef.current, 168, 280)}
        className="h-full px-1.5 text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
      >
        <ChevronDown className="w-2.5 h-2.5" />
      </button>

      <StylePopoverPortal id={id}>
        {(close) => (
          <div className="p-1.5 grid grid-cols-3 gap-1">
            {XMIND_FONT_SIZE_PRESETS.map((sz) => {
              const selected = !mixed && value === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  data-font-size-option={sz}
                  onClick={() => {
                    onChange(sz);
                    close();
                  }}
                  className={`px-2 py-1 rounded-md text-center text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                    selected
                      ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {sz}
                </button>
              );
            })}
          </div>
        )}
      </StylePopoverPortal>
    </div>
  );
};

/**
 * 对应 Xmind .vk-segment-button-group.is-expand（全宽 228px，高度 24px，仅用于 B/I/S/U 与对齐条）
 */
export interface SegmentBarItem {
  key: string;
  label: React.ReactNode;
  title?: string;
  active: boolean;
  onClick: () => void;
}

export const SegmentBar: React.FC<{
  items: SegmentBarItem[];
}> = ({ items }) => (
  <div className="w-full h-6 rounded-md border border-white/15 bg-white/[0.04] flex items-stretch overflow-hidden divide-x divide-white/10">
    {items.map((item) => (
      <button
        key={item.key}
        type="button"
        title={item.title}
        aria-pressed={Boolean(item.active)}
        onClick={item.onClick}
        className={`flex-1 flex items-center justify-center text-[11px] transition-all duration-100 cursor-pointer active:scale-[0.97] ${
          item.active
            ? 'bg-sky-500/[0.22] text-sky-200 font-medium ring-1 ring-inset ring-sky-400/50'
            : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.06]'
        }`}
      >
        {item.label}
      </button>
    ))}
  </div>
);

/**
 * 对应 Xmind color-well + color-wall：高度 24px，标准宽 72px
 */
export const ColorWell: React.FC<{
  id: string;
  value?: string;
  fallbackColor?: string;
  mixed?: boolean;
  disabled?: boolean;
  title?: string;
  emptyLabel?: string;
  swatches?: readonly string[];
  recommendedColors?: readonly string[];
  allowClear?: boolean;
  widthClass?: string;
  onChange: (color: string | undefined) => void;
}> = ({
  id,
  value,
  fallbackColor = '#38BDF8',
  mixed = false,
  disabled = false,
  title = '选择颜色',
  emptyLabel = '无填充',
  swatches = XMIND_DEFAULT_COLOR_WALL,
  recommendedColors,
  allowClear = true,
  widthClass = 'w-[72px]',
  onChange,
}) => {
  const { openId, togglePopover } = useStylePopover();
  const isOpen = openId === id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const isTransparent = !mixed && (!value || value === 'transparent');
  const displayHex = !mixed ? cssColorToHex(value) : '';
  const [hexDraft, setHexDraft] = useState(displayHex);

  const uniqueRecommended = recommendedColors
    ? Array.from(
        new Set(
          recommendedColors
            .map((c) => c.trim().toUpperCase())
            .filter((c) => /^#[0-9A-F]{6}$/i.test(c))
        )
      ).slice(0, 9)
    : [];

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
        data-control-id={id}
        type="button"
        disabled={disabled}
        title={mixed ? `${title}（多选混合态）` : title}
        onClick={() => triggerRef.current && togglePopover(id, triggerRef.current, 236, 360)}
        className={`h-6 p-1 rounded-md border flex items-center gap-1 transition-colors shrink-0 ${widthClass} ${
          disabled
            ? 'opacity-40 cursor-not-allowed border-white/10 bg-white/[0.02]'
            : isOpen
              ? 'border-sky-400/70 bg-sky-500/15 cursor-pointer'
              : 'border-white/15 bg-white/[0.05] hover:border-white/35 cursor-pointer'
        }`}
      >
        <span
          className="flex-1 h-full rounded-[3px] border border-white/20 min-w-0"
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

            {uniqueRecommended.length > 0 && (
              <div className="pb-2 border-b border-white/10 space-y-1.5">
                <div className="text-[10px] text-slate-400">主题色</div>
                <div className="grid grid-cols-9 gap-1">
                  {uniqueRecommended.map((swatch) => {
                    const selected =
                      !mixed && value && value.toLowerCase() === swatch.toLowerCase();
                    return (
                      <button
                        key={`rec-${swatch}`}
                        type="button"
                        data-recommended-swatch={swatch}
                        title={swatch}
                        onClick={() => {
                          onChange(swatch);
                          close();
                        }}
                        className={`w-[18px] h-[18px] rounded-[4px] border transition-transform hover:scale-110 cursor-pointer ${
                          selected
                            ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-slate-900 border-white'
                            : 'border-white/25'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-9 gap-1">
              {swatches.map((swatch) => {
                const selected =
                  !mixed && value && value.toLowerCase() === swatch.toLowerCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    data-color-swatch={swatch}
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

/** 对应 Xmind shape-group-popover：支持紧凑图标触发或独立表单行（矢量图标 + 中文名 / 混合态图标） */
export interface ShapeOptionItem<T extends string> {
  value: T;
  label: string;
  symbol: React.ReactNode;
}

export function ShapeGroupPopover<T extends string>({
  id,
  value,
  mixed = false,
  mixedLabel = '多种形状',
  mixedIcon,
  showLabel = false,
  disabled = false,
  title = '选择造型',
  options,
  columns = 4,
  popoverWidth = 228,
  popoverMaxHeight = 360,
  widthClass = 'w-[72px]',
  onChange,
}: {
  id: string;
  value: T;
  mixed?: boolean;
  mixedLabel?: string;
  mixedIcon?: React.ReactNode;
  showLabel?: boolean;
  disabled?: boolean;
  title?: string;
  options: Array<ShapeOptionItem<T>>;
  columns?: number;
  popoverWidth?: number;
  popoverMaxHeight?: number;
  widthClass?: string;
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
        data-control-id={id}
        data-mixed={mixed ? 'true' : undefined}
        type="button"
        disabled={disabled}
        title={mixed ? `${title}（${mixedLabel}）` : `${title}: ${current?.label ?? ''}`}
        onClick={() =>
          triggerRef.current && togglePopover(id, triggerRef.current, popoverWidth, popoverMaxHeight)
        }
        className={`h-7 px-2 rounded-md border flex items-center justify-between gap-1.5 text-[11px] transition-colors shrink-0 ${widthClass} ${
          disabled
            ? 'opacity-40 cursor-not-allowed border-white/10 bg-white/[0.02]'
            : isOpen
              ? 'border-sky-400/70 bg-sky-500/15 text-sky-200 cursor-pointer'
              : mixed
                ? 'border-sky-400/40 bg-sky-500/10 hover:bg-sky-500/15 text-sky-200 cursor-pointer'
                : 'border-white/15 bg-white/[0.05] hover:bg-white/[0.08] hover:border-white/30 text-slate-200 cursor-pointer'
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {mixed ? (
            <>
              {mixedIcon && <span className="shrink-0 flex items-center">{mixedIcon}</span>}
              <span className="truncate">{mixedLabel}</span>
            </>
          ) : (
            <>
              <span className="shrink-0 flex items-center font-mono text-[11px] leading-none">
                {current?.symbol}
              </span>
              {showLabel && <span className="truncate">{current?.label}</span>}
            </>
          )}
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
                    data-shape-option={opt.value}
                    onClick={() => {
                      onChange(opt.value);
                      close();
                    }}
                    className={`py-1.5 px-1 rounded-md border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                        : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center justify-center font-mono text-xs leading-none">
                      {opt.symbol}
                    </span>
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

/** 对应 Xmind topic-quick-style：全宽大预览触发条 + 弹出候选样式 */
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

  const toQuickCapsuleStyle = (
    qp: (typeof QUICK_STYLE_PRESETS)[number]
  ): React.CSSProperties => ({
    backgroundColor: qp.swatchBg,
    borderColor: qp.swatchBorder,
    color: qp.swatchText,
    borderStyle:
      qp.style.lineStyle === 'dashed'
        ? 'dashed'
        : qp.style.lineStyle === 'dotted'
          ? 'dotted'
          : qp.style.lineStyle === 'double'
            ? 'double'
            : 'solid',
    borderWidth: qp.style.lineStyle === 'double' ? 3 : 1,
    fontWeight: qp.style.bold ? 700 : 500,
    fontStyle: qp.style.italic ? 'italic' : 'normal',
    textDecoration: qp.style.strikethrough ? 'line-through' : undefined,
  });

  return (
    <div className="px-5 pt-3 pb-1">
      <button
        ref={triggerRef}
        data-control-id={id}
        type="button"
        onClick={() => triggerRef.current && togglePopover(id, triggerRef.current, 260, 360)}
        className={`w-full h-11 px-3 rounded-lg border flex items-center justify-between transition-colors cursor-pointer ${
          isOpen ? 'border-sky-400/70 ring-1 ring-sky-400/40' : 'border-white/15 hover:border-white/30'
        }`}
        style={
          current
            ? toQuickCapsuleStyle(current)
            : { backgroundColor: 'rgba(255,255,255,0.04)', color: '#CBD5E1' }
        }
      >
        <span className="text-[11px] truncate">
          {mixed ? '多选混合样式' : current ? current.label : '主题快速样式'}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      <StylePopoverPortal id={id}>
        {(close) => (
          <div className="p-2 space-y-1.5">
            <button
              type="button"
              data-quick-style-option="default"
              onClick={() => {
                onSelect(buildQuickStylePatch(undefined));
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

            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_STYLE_PRESETS.map((qp) => {
                const active = !mixed && activeQuickStyleId === qp.id;
                return (
                  <button
                    key={qp.id}
                    type="button"
                    data-quick-style-option={qp.id}
                    onClick={() => {
                      onSelect(buildQuickStylePatch(qp.id));
                      close();
                    }}
                    className={`w-full px-2 py-1.5 rounded-lg border text-left text-[11px] flex items-center justify-between gap-1 transition-all cursor-pointer ${
                      active ? 'ring-1 ring-white/70' : 'opacity-90 hover:opacity-100'
                    }`}
                    style={toQuickCapsuleStyle(qp)}
                  >
                    <span className="truncate">{qp.label}</span>
                    {active && <Check className="w-3 h-3 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </StylePopoverPortal>
    </div>
  );
};

/** 通用自定义触发器弹层（配色主题大预览卡片等） */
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
        data-control-id={id}
        aria-expanded={isOpen}
        disabled={disabled}
        title={title}
        onClick={() =>
          triggerRef.current && togglePopover(id, triggerRef.current, popoverWidth, maxHeight)
        }
        className={`h-6 px-2 rounded-md border flex items-center justify-between gap-1 text-[11px] transition-all duration-100 ${
          disabled
            ? 'opacity-40 cursor-not-allowed border-white/10 bg-white/[0.02] text-slate-500'
            : isOpen
              ? 'border-sky-400/80 bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/35 cursor-pointer active:scale-[0.98]'
              : 'border-white/15 bg-white/[0.05] hover:bg-white/[0.09] hover:border-white/30 text-slate-200 cursor-pointer active:scale-[0.98]'
        } ${className}`}
      >
        <span className="truncate flex-1 text-left">{label}</span>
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
      <div className="px-5 pt-1 flex items-center gap-2">
        {canUpdate && (
          <>
            <button
              ref={triggerRef}
              type="button"
              onClick={() => triggerRef.current && togglePopover(id, triggerRef.current, 188, 160)}
              className={`flex-1 h-7 px-2.5 rounded-md border text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                isOpen
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                  : 'bg-white/[0.06] border-white/[0.12] hover:bg-white/10 text-slate-200'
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
