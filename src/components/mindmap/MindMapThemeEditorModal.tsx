import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  MindMapArrowShape,
  MindMapBoundaryShape,
  MindMapBranchStyle,
  MindMapCalloutShape,
  MindMapCanvasBg,
  MindMapColorThemePreset,
  MindMapNodeLineStyle,
  MindMapNodeShape,
  MindMapSurfaceMode,
  MindMapThemeRoleOverrides,
  MINDMAP_COLOR_THEMES,
} from '../../types/mindmap.ts';
import {
  ARROW_SHAPE_SPECS,
  BORDER_WIDTH_VALUES,
  BRANCH_STYLE_SPECS,
  LINE_PATTERN_SPECS,
  LINE_WIDTH_VALUES,
  MINDMAP_SKELETON_PRESETS,
  RAINBOW_PALETTE_PRESETS,
  resolveRainbowPalette,
  SURFACE_DEFAULT_CANVAS_BG,
  XMIND_FONT_SIZE_PRESETS,
} from './themeCatalog.ts';
import {
  buildBoundaryOutlinePath,
  buildBranchPath,
  buildCalloutOutlinePath,
} from './layout.ts';
import { uid } from './treeOps.ts';
import {
  generateSmartColorTheme,
  parseHexColor,
  rgbToHex,
} from './smartColorEngine.ts';
import {
  resolveArrowMarkerGeometry,
  resolveEffectiveThemeProfile,
  resolveStrokeDashArray,
  XMIND_NODE_SHAPES,
} from './styleEngine.ts';
import {
  ColorWell,
  SelectDropdown,
  ShapeGroupPopover,
  ShapeOptionItem,
  StylePopoverRoot,
  XmindFieldRow,
} from './MindMapStylePrimitives.tsx';
import { TopicShapeGlyph } from './nodeShapeSvg.tsx';
import {
  BoundaryShapeGlyph,
  BranchStyleGlyph,
  CalloutShapeGlyph,
  RelationshipStyleGlyph,
} from './MindMapVisualGalleries.tsx';

type ThemeEditorTab =
  | 'canvas'
  | 'central'
  | 'main'
  | 'sub'
  | 'floating'
  | 'boundary'
  | 'relationship'
  | 'callout';

const ROLE_TABS: Array<{ id: ThemeEditorTab; label: string }> = [
  { id: 'canvas', label: '画布' },
  { id: 'central', label: '中心' },
  { id: 'main', label: '主分支' },
  { id: 'sub', label: '子主题' },
  { id: 'floating', label: '自由' },
  { id: 'boundary', label: '外框' },
  { id: 'relationship', label: '联系线' },
  { id: 'callout', label: '标注' },
];

const TOPIC_SHAPES: Array<ShapeOptionItem<MindMapNodeShape>> = XMIND_NODE_SHAPES.map((s) => ({
  value: s.v,
  label: s.label,
  symbol: <TopicShapeGlyph shape={s.v} className="w-5 h-3 shrink-0" />,
}));

const BOUNDARY_SHAPES: Array<ShapeOptionItem<MindMapBoundaryShape>> = [
  { value: 'rounded', label: '圆角', symbol: <BoundaryShapeGlyph shape="rounded" /> },
  { value: 'rect', label: '直角', symbol: <BoundaryShapeGlyph shape="rect" /> },
  { value: 'pill', label: '胶囊', symbol: <BoundaryShapeGlyph shape="pill" /> },
  { value: 'cloud', label: '云朵', symbol: <BoundaryShapeGlyph shape="cloud" /> },
  { value: 'chamfer', label: '切角', symbol: <BoundaryShapeGlyph shape="chamfer" /> },
  { value: 'double', label: '双框', symbol: <BoundaryShapeGlyph shape="double" /> },
  { value: 'bracket', label: '括号', symbol: <BoundaryShapeGlyph shape="bracket" /> },
  { value: 'wave', label: '波浪', symbol: <BoundaryShapeGlyph shape="wave" /> },
];

const CALLOUT_SHAPES: Array<ShapeOptionItem<MindMapCalloutShape>> = [
  { value: 'pill', label: '胶囊', symbol: <CalloutShapeGlyph shape="pill" /> },
  { value: 'rounded', label: '圆角', symbol: <CalloutShapeGlyph shape="rounded" /> },
  { value: 'rect', label: '直角', symbol: <CalloutShapeGlyph shape="rect" /> },
  { value: 'cloud', label: '云朵', symbol: <CalloutShapeGlyph shape="cloud" /> },
  { value: 'chamfer', label: '切角', symbol: <CalloutShapeGlyph shape="chamfer" /> },
  { value: 'flag', label: '旗帜', symbol: <CalloutShapeGlyph shape="flag" /> },
];

const REL_STYLES: Array<{
  value: 'curve' | 'straight' | 'angled';
  label: string;
  icon: React.ReactNode;
}> = [
  { value: 'curve', label: '曲线', icon: <RelationshipStyleGlyph style="curve" /> },
  { value: 'straight', label: '直线', icon: <RelationshipStyleGlyph style="straight" /> },
  { value: 'angled', label: '折线', icon: <RelationshipStyleGlyph style="angled" /> },
];

const BRANCH_STYLE_OPTS = BRANCH_STYLE_SPECS.map((b) => ({
  value: b.id,
  label: b.label,
  icon: <BranchStyleGlyph style={b.id} />,
}));

const CANVAS_BG_REC: string[] = Array.from(
  new Set(
    MINDMAP_COLOR_THEMES.map((t) => t.canvasBgColor).filter((c): c is string => Boolean(c))
  )
).slice(0, 9);

const LINE_PATTERN_OPTS = LINE_PATTERN_SPECS.map((p) => ({
  value: p.id,
  label: p.label,
}));

const BORDER_WIDTH_OPTS = BORDER_WIDTH_VALUES.map((w) => ({
  value: w,
  label: w === 0 ? '无边框 (0px)' : `${w}px`,
}));

const LINE_WIDTH_OPTS = LINE_WIDTH_VALUES.map((w) => ({
  value: w,
  label: `${w}px`,
}));

const ARROW_SHAPE_OPTS = ARROW_SHAPE_SPECS.map((a) => ({
  value: a.id,
  label: a.label,
}));

export interface ThemeEditorSheetSeed {
  surfaceMode?: MindMapSurfaceMode;
  skeletonId?: string;
  branchStyle: MindMapBranchStyle;
  globalBranchLineWidth?: number;
  taperedBranch: boolean;
  rainbowBranch: boolean;
  rainbowPaletteId?: string;
  branchColor: string;
  canvasBg: MindMapCanvasBg;
  canvasBgColor?: string;
  themeId?: string;
}

interface MindMapThemeEditorModalProps {
  isOpen: boolean;
  initialTheme?: MindMapColorThemePreset | null;
  isCustomTheme?: boolean;
  sheetSeed: ThemeEditorSheetSeed;
  onSave: (
    theme: MindMapColorThemePreset,
    opts: { applyImmediately: boolean; isUpdate: boolean }
  ) => void;
  onClose: () => void;
}

function buildInitialDraft(
  initialTheme: MindMapColorThemePreset | null | undefined,
  seed: ThemeEditorSheetSeed
): MindMapColorThemePreset {
  if (initialTheme) {
    return {
      ...initialTheme,
      swatches: [...initialTheme.swatches],
      roleOverrides: initialTheme.roleOverrides
        ? JSON.parse(JSON.stringify(initialTheme.roleOverrides))
        : {},
    };
  }
  const surfaceMode: MindMapSurfaceMode = seed.surfaceMode ?? 'dark';
  const isLight = surfaceMode === 'light';
  const bg = seed.canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[surfaceMode];
  const bc = seed.branchColor || (isLight ? '#2563EB' : '#4F87FF');
  return {
    id: uid('custom'),
    label: '我的自定义主题',
    surfaceMode,
    skeletonId: seed.skeletonId ?? MINDMAP_SKELETON_PRESETS[0]?.id,
    branchStyle: seed.branchStyle,
    globalBranchLineWidth: seed.globalBranchLineWidth,
    taperedBranch: seed.taperedBranch,
    rainbowBranch: seed.rainbowBranch,
    rainbowPaletteId: seed.rainbowPaletteId ?? RAINBOW_PALETTE_PRESETS[0]?.id,
    branchColor: bc,
    canvasBg: seed.canvasBg,
    canvasBgColor: bg,
    swatches: [bg, bc, isLight ? '#1E293B' : '#38BDF8', isLight ? '#F8F5EE' : '#F8FAFC'],
    roleOverrides: {},
  };
}

function deriveSwatches(theme: MindMapColorThemePreset): string[] {
  const surfaceMode: MindMapSurfaceMode = theme.surfaceMode ?? 'dark';
  const isLight = surfaceMode === 'light';
  const bg = theme.canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[surfaceMode];
  const palette = theme.rainbowBranch ? resolveRainbowPalette(theme.rainbowPaletteId) : null;
  if (palette) {
    return [bg, palette[0], palette[2], palette[4]];
  }
  const primary = theme.branchColor || (isLight ? '#2563EB' : '#4F87FF');
  const centralBorder = theme.roleOverrides?.central?.borderColor || primary;
  const ink = theme.roleOverrides?.central?.color || (isLight ? '#1E293B' : '#F8FAFC');
  return [bg, primary, centralBorder, ink];
}

export const MindMapThemeEditorModal: React.FC<MindMapThemeEditorModalProps> = ({
  isOpen,
  initialTheme,
  isCustomTheme = false,
  sheetSeed,
  onSave,
  onClose,
}) => {
  const isEditingExistingCustom = Boolean(initialTheme && isCustomTheme);
  const [draft, setDraft] = useState<MindMapColorThemePreset>(() =>
    buildInitialDraft(initialTheme, sheetSeed)
  );
  const [activeTab, setActiveTab] = useState<ThemeEditorTab>('canvas');
  const [smartSeedColor, setSmartSeedColor] = useState<string>(() => {
    const parsed = parseHexColor(initialTheme?.branchColor || sheetSeed?.branchColor || '#0D9488');
    return parsed ? rgbToHex(parsed.r, parsed.g, parsed.b) : '#0D9488';
  });
  const prevOpenRef = useRef(false);
  const prevInitIdRef = useRef<string | null>(initialTheme?.id ?? null);

  useEffect(() => {
    const justOpened = isOpen && !prevOpenRef.current;
    const initChangedWhileOpen = isOpen && (initialTheme?.id ?? null) !== prevInitIdRef.current;
    prevOpenRef.current = isOpen;
    prevInitIdRef.current = initialTheme?.id ?? null;
    if (justOpened || initChangedWhileOpen) {
      setDraft(buildInitialDraft(initialTheme, sheetSeed));
      setActiveTab('canvas');
    }
  }, [isOpen, initialTheme, sheetSeed]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const previewProfile = useMemo(
    () =>
      resolveEffectiveThemeProfile({
        themePreset: draft,
        skeletonId: draft.skeletonId,
        branchColor: draft.branchColor,
        canvasBgColor: draft.canvasBgColor,
      }),
    [draft]
  );

  if (!isOpen || typeof document === 'undefined') return null;

  const isLight = previewProfile.surfaceMode === 'light';
  const previewBg = draft.canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[previewProfile.surfaceMode];
  const palette = draft.rainbowBranch
    ? resolveRainbowPalette(draft.rainbowPaletteId)
    : [draft.branchColor, draft.branchColor, draft.branchColor];

  const patchDraft = (patch: Partial<MindMapColorThemePreset>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const patchRole = <K extends keyof MindMapThemeRoleOverrides>(
    roleKey: K,
    patch: Partial<NonNullable<MindMapThemeRoleOverrides[K]>>
  ) => {
    setDraft((prev) => ({
      ...prev,
      roleOverrides: {
        ...(prev.roleOverrides ?? {}),
        [roleKey]: {
          ...((prev.roleOverrides?.[roleKey] ?? {}) as object),
          ...patch,
        },
      },
    }));
  };

  const resetActiveRole = () => {
    if (activeTab === 'canvas') {
      setDraft(buildInitialDraft(null, sheetSeed));
      return;
    }
    setDraft((prev) => {
      const nextOverrides = { ...(prev.roleOverrides ?? {}) };
      delete nextOverrides[activeTab];
      return { ...prev, roleOverrides: nextOverrides };
    });
  };

  const finalizeTheme = (asCopy: boolean): MindMapColorThemePreset => {
    const cleanLabel = draft.label.trim() || '自定义主题';
    const next: MindMapColorThemePreset = {
      ...draft,
      id: asCopy || !isEditingExistingCustom ? uid('custom') : draft.id,
      label: asCopy ? `${cleanLabel} 副本` : cleanLabel,
    };
    next.swatches = deriveSwatches(next);
    return next;
  };

  const renderPreviewMiniNode = (
    roleKey: 'central' | 'main' | 'sub' | 'floating',
    title: string,
    x: number,
    y: number,
    w: number,
    h: number,
    accentOverride?: string
  ) => {
    const r = previewProfile.roles[roleKey];
    const isActive = activeTab === roleKey;
    const strokeCol = accentOverride && roleKey === 'main' && draft.rainbowBranch ? accentOverride : r.borderColor;
    const bw = Math.max(0, r.borderWidth);
    const dash = resolveStrokeDashArray(r.lineStyle, bw);
    const isDouble = r.lineStyle === 'double' && bw > 0 && strokeCol !== 'transparent';
    const rx = r.shape === 'rect' ? 0 : r.shape === 'pill' ? h / 2 : 7;
    const isUnderline = r.shape === 'underline';
    const isNone = r.shape === 'none';

    return (
      <g
        key={`${roleKey}-${title}`}
        onClick={(e) => {
          e.stopPropagation();
          setActiveTab(roleKey);
        }}
        className="cursor-pointer"
      >
        {isActive && (
          <rect
            x={x - 4}
            y={y - 4}
            width={w + 8}
            height={h + 8}
            rx={rx + 3}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={1.5}
            strokeDasharray="4 2"
          />
        )}
        {!isUnderline && !isNone && (
          <>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={rx}
              fill={r.background === 'transparent' ? 'none' : r.background}
              stroke={bw <= 0 || strokeCol === 'transparent' ? 'none' : strokeCol}
              strokeWidth={isDouble ? Math.max(3.2, bw + 1.8) : bw}
              strokeDasharray={dash}
            />
            {isDouble && (
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={rx}
                fill="none"
                stroke={previewBg}
                strokeWidth={Math.max(1.1, bw * 0.45)}
              />
            )}
          </>
        )}
        {isUnderline && bw > 0 && (
          <>
            <line
              x1={x}
              y1={y + h - 1}
              x2={x + w}
              y2={y + h - 1}
              stroke={strokeCol}
              strokeWidth={isDouble ? Math.max(3.2, bw + 1.8) : bw}
              strokeDasharray={dash}
            />
            {isDouble && (
              <line
                x1={x}
                y1={y + h - 1}
                x2={x + w}
                y2={y + h - 1}
                stroke={previewBg}
                strokeWidth={Math.max(1.1, bw * 0.45)}
              />
            )}
          </>
        )}
        <text
          x={x + w / 2}
          y={y + h / 2 + 0.5}
          textAnchor="middle"
          dominantBaseline="central"
          fill={r.color}
          fontSize={Math.max(10, Math.min(14, r.fontSize - 1))}
          fontWeight={r.bold ? 700 : 400}
        >
          {title}
        </text>
      </g>
    );
  };

  const renderBranchPreviewPath = (sx: number, sy: number, tx: number, ty: number) =>
    buildBranchPath(sx, sy, tx, ty, draft.branchStyle ?? 'curve', false);

  const branchW = draft.globalBranchLineWidth ?? (draft.taperedBranch ? 3 : 2);
  const relRole = previewProfile.roles.relationship;
  const relDash = resolveStrokeDashArray(relRole.lineStyle, relRole.lineWidth);
  const relEndGeom = resolveArrowMarkerGeometry(relRole.arrowEnd);
  const relStartGeom = resolveArrowMarkerGeometry(relRole.arrowStart);
  const bndRole = previewProfile.roles.boundary;
  const bndDash = resolveStrokeDashArray(bndRole.lineStyle, bndRole.lineWidth);
  const calRole = previewProfile.roles.callout;
  const calDash = resolveStrokeDashArray(calRole.lineStyle, calRole.lineWidth);

  const renderTopicRoleControls = (roleKey: 'central' | 'main' | 'sub' | 'floating') => {
    const r = previewProfile.roles[roleKey];
    return (
      <div className="space-y-3">
        <XmindFieldRow label="节点形状">
          <ShapeGroupPopover
            id={`te-shape-${roleKey}`}
            title="节点形状"
            value={r.shape}
            options={TOPIC_SHAPES}
            columns={4}
            popoverWidth={248}
            popoverMaxHeight={340}
            onChange={(shape: MindMapNodeShape) => patchRole(roleKey, { shape })}
          />
        </XmindFieldRow>
        <XmindFieldRow label="填充色">
          <ColorWell
            id={`te-fill-${roleKey}`}
            title="填充色"
            emptyLabel="透明"
            value={r.background}
            onChange={(val) => patchRole(roleKey, { background: val ?? 'transparent' })}
          />
        </XmindFieldRow>
        <XmindFieldRow label="边框线型">
          <SelectDropdown
            id={`te-lstyle-${roleKey}`}
            value={r.lineStyle}
            options={LINE_PATTERN_OPTS}
            widthClass="w-[126px]"
            popoverWidth={150}
            onChange={(lineStyle: MindMapNodeLineStyle) => patchRole(roleKey, { lineStyle })}
          />
        </XmindFieldRow>
        <XmindFieldRow label="边框线宽">
          <SelectDropdown
            id={`te-bw-${roleKey}`}
            value={r.borderWidth}
            options={BORDER_WIDTH_OPTS}
            widthClass="w-[126px]"
            popoverWidth={150}
            onChange={(borderWidth: number) => patchRole(roleKey, { borderWidth })}
          />
        </XmindFieldRow>
        <XmindFieldRow label="边框颜色">
          <ColorWell
            id={`te-bc-${roleKey}`}
            title="边框色"
            value={r.borderColor}
            onChange={(val) => patchRole(roleKey, { borderColor: val ?? 'transparent' })}
          />
        </XmindFieldRow>
        <XmindFieldRow label="文字颜色">
          <ColorWell
            id={`te-tc-${roleKey}`}
            title="文字色"
            allowClear={false}
            value={r.color}
            onChange={(val) => val && patchRole(roleKey, { color: val })}
          />
        </XmindFieldRow>
        <XmindFieldRow label="字号 / 加粗">
          <div className="flex items-center gap-1.5">
            <SelectDropdown
              id={`te-fs-${roleKey}`}
              value={r.fontSize}
              options={XMIND_FONT_SIZE_PRESETS.map((v) => ({
                value: v,
                label: `${v}px`,
              }))}
              widthClass="w-[70px]"
              popoverWidth={110}
              onChange={(fontSize: number) => patchRole(roleKey, { fontSize })}
            />
            <button
              type="button"
              onClick={() => patchRole(roleKey, { bold: !r.bold })}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold border cursor-pointer ${
                r.bold
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              B
            </button>
          </div>
        </XmindFieldRow>
        <XmindFieldRow label="投影">
          <button
            type="button"
            onClick={() => patchRole(roleKey, { shadow: !r.shadow })}
            className={`h-7 px-3 rounded-md text-[11px] border cursor-pointer ${
              r.shadow
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            {r.shadow ? '已开启' : '关闭'}
          </button>
        </XmindFieldRow>
      </div>
    );
  };

  const modalContent = (
    <StylePopoverRoot>
      <div
        data-testid="theme-editor-modal"
        className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 select-none"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-[840px] max-w-[95vw] h-[570px] max-h-[88vh] rounded-xl bg-[#161b22] border border-white/15 shadow-2xl flex flex-col overflow-hidden text-slate-100">
          {/* Header */}
          <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Palette className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="text-sm font-semibold shrink-0">思维导图主题编辑器</span>
            </div>
            <div className="flex items-center gap-1.5">
              <label
                title="选择种子主色一键智能生成全角色和谐配色"
                className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/5 border border-white/10 text-[11px] text-slate-300 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <input
                  type="color"
                  data-testid="theme-smart-seed-input"
                  value={smartSeedColor}
                  onChange={(e) => {
                    const seed = e.target.value;
                    setSmartSeedColor(seed);
                    const generated = generateSmartColorTheme({
                      seedColor: seed,
                      surfaceMode: draft.surfaceMode ?? 'dark',
                      id: draft.id,
                      label: draft.label,
                    });
                    setDraft(generated);
                  }}
                  className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                />
                <span>智能配色</span>
              </label>
              <button
                type="button"
                data-testid="theme-smart-generate-light-btn"
                onClick={() => {
                  const generated = generateSmartColorTheme({
                    seedColor: smartSeedColor,
                    surfaceMode: 'light',
                    id: draft.id,
                    label: draft.label,
                  });
                  setDraft(generated);
                }}
                className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] text-amber-200 cursor-pointer"
              >
                浅色和谐
              </button>
              <button
                type="button"
                data-testid="theme-smart-generate-dark-btn"
                onClick={() => {
                  const generated = generateSmartColorTheme({
                    seedColor: smartSeedColor,
                    surfaceMode: 'dark',
                    id: draft.id,
                    label: draft.label,
                  });
                  setDraft(generated);
                }}
                className="px-2 py-1 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] text-sky-200 cursor-pointer"
              >
                深色和谐
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body: Left Live Preview + Right Role Inspector */}
          <div className="flex-1 min-h-0 flex">
            {/* Left Live Preview */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab('canvas')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveTab('canvas');
                }
              }}
              className="flex-1 relative overflow-hidden flex flex-col cursor-pointer"
              style={{
                backgroundColor: previewBg,
                backgroundImage:
                  draft.canvasBg === 'plain'
                    ? undefined
                    : draft.canvasBg === 'grid'
                    ? `linear-gradient(to right, ${isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)'} 1px, transparent 1px), linear-gradient(to bottom, ${isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.12)'} 1px, transparent 1px)`
                    : `radial-gradient(${isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.25)'} 1px, transparent 1px)`,
                backgroundSize: '20px 20px',
              }}
            >
              <div className="px-4 py-2 flex items-center justify-between text-[10px]">
                <span
                  className={`px-2 py-0.5 rounded-full border ${
                    isLight
                      ? 'bg-white/85 border-slate-300 text-slate-700'
                      : 'bg-slate-900/80 border-white/15 text-slate-300'
                  }`}
                >
                  实时预览 · {isLight ? '浅色纸感' : '深色护眼'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border ${
                    isLight
                      ? 'bg-white/85 border-slate-300 text-slate-600'
                      : 'bg-slate-900/80 border-white/10 text-slate-400'
                  }`}
                >
                  当前编辑：{ROLE_TABS.find((t) => t.id === activeTab)?.label}
                </span>
              </div>

              <svg viewBox="0 0 480 390" className="w-full h-full flex-1">
                <defs>
                  {relEndGeom && (
                    <marker
                      id="te-rel-end"
                      viewBox={relEndGeom.viewBox}
                      markerWidth={relEndGeom.markerWidth * 1.15}
                      markerHeight={relEndGeom.markerHeight * 1.15}
                      refX={relEndGeom.refX}
                      refY={relEndGeom.refY}
                      orient="auto"
                      markerUnits="userSpaceOnUse"
                    >
                      {relEndGeom.kind === 'circle' ? (
                        <circle
                          cx={relEndGeom.cx}
                          cy={relEndGeom.cy}
                          r={relEndGeom.r}
                          fill={relEndGeom.hollow ? previewBg : relRole.color}
                          stroke={relEndGeom.hollow ? relRole.color : 'none'}
                          strokeWidth={relEndGeom.hollow ? 1.5 : 0}
                        />
                      ) : relEndGeom.kind === 'rect' ? (
                        <rect
                          x={relEndGeom.x}
                          y={relEndGeom.y}
                          width={relEndGeom.w}
                          height={relEndGeom.h}
                          fill={relEndGeom.hollow ? previewBg : relRole.color}
                          stroke={relEndGeom.hollow ? relRole.color : 'none'}
                          strokeWidth={relEndGeom.hollow ? 1.5 : 0}
                        />
                      ) : (
                        <path
                          d={relEndGeom.d}
                          fill={relEndGeom.hollow ? previewBg : relRole.color}
                          stroke={relEndGeom.hollow ? relRole.color : 'none'}
                          strokeWidth={relEndGeom.hollow ? 1.5 : 0}
                          strokeLinejoin="round"
                        />
                      )}
                    </marker>
                  )}
                  {relStartGeom && (
                    <marker
                      id="te-rel-start"
                      viewBox={relStartGeom.viewBox}
                      markerWidth={relStartGeom.markerWidth * 1.15}
                      markerHeight={relStartGeom.markerHeight * 1.15}
                      refX={relStartGeom.refX}
                      refY={relStartGeom.refY}
                      orient="auto-start-reverse"
                      markerUnits="userSpaceOnUse"
                    >
                      {relStartGeom.kind === 'circle' ? (
                        <circle
                          cx={relStartGeom.cx}
                          cy={relStartGeom.cy}
                          r={relStartGeom.r}
                          fill={relStartGeom.hollow ? previewBg : relRole.color}
                          stroke={relStartGeom.hollow ? relRole.color : 'none'}
                          strokeWidth={relStartGeom.hollow ? 1.5 : 0}
                        />
                      ) : relStartGeom.kind === 'rect' ? (
                        <rect
                          x={relStartGeom.x}
                          y={relStartGeom.y}
                          width={relStartGeom.w}
                          height={relStartGeom.h}
                          fill={relStartGeom.hollow ? previewBg : relRole.color}
                          stroke={relStartGeom.hollow ? relRole.color : 'none'}
                          strokeWidth={relStartGeom.hollow ? 1.5 : 0}
                        />
                      ) : (
                        <path
                          d={relStartGeom.d}
                          fill={relStartGeom.hollow ? previewBg : relRole.color}
                          stroke={relStartGeom.hollow ? relRole.color : 'none'}
                          strokeWidth={relStartGeom.hollow ? 1.5 : 0}
                          strokeLinejoin="round"
                        />
                      )}
                    </marker>
                  )}
                </defs>

                {/* Boundary around subtopics */}
                {(() => {
                  const bndPreviewGeom = buildBoundaryOutlinePath(bndRole.shape, 124, 118);
                  const bndIsDouble =
                    bndRole.lineStyle === 'double' && !bndPreviewGeom.inner && bndRole.lineWidth > 0;
                  return (
                    <g
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveTab('boundary');
                      }}
                      className="cursor-pointer"
                    >
                      <g transform="translate(314, 60)">
                        <path
                          d={bndPreviewGeom.outer}
                          fill={
                            bndPreviewGeom.closed && bndRole.background !== 'transparent'
                              ? bndRole.background
                              : 'none'
                          }
                          stroke={bndRole.lineWidth <= 0 ? 'none' : bndRole.borderColor}
                          strokeWidth={
                            bndIsDouble
                              ? Math.max(3.2, bndRole.lineWidth + 1.8)
                              : Math.max(0, bndRole.lineWidth)
                          }
                          strokeDasharray={bndDash}
                          strokeLinejoin="round"
                        />
                        {bndIsDouble && (
                          <path
                            d={bndPreviewGeom.outer}
                            fill="none"
                            stroke={previewBg}
                            strokeWidth={Math.max(1.1, bndRole.lineWidth * 0.45)}
                            strokeLinejoin="round"
                          />
                        )}
                        {bndPreviewGeom.inner && bndRole.lineWidth > 0 && (
                          <path
                            d={bndPreviewGeom.inner}
                            fill="none"
                            stroke={bndRole.borderColor}
                            strokeWidth={Math.max(1, bndRole.lineWidth * 0.65)}
                            strokeDasharray={bndDash}
                          />
                        )}
                      </g>
                      {activeTab === 'boundary' && (
                        <rect
                          x={310}
                          y={56}
                          width={132}
                          height={126}
                          rx={14}
                          fill="none"
                          stroke="#38BDF8"
                          strokeWidth={1.5}
                          strokeDasharray="4 2"
                        />
                      )}
                    </g>
                  );
                })()}

                {/* Branches */}
                <path
                  d={renderBranchPreviewPath(136, 178, 198, 118)}
                  fill="none"
                  stroke={palette[0]}
                  strokeWidth={draft.taperedBranch ? Math.max(2.5, branchW * 1.35) : branchW}
                  strokeLinecap="round"
                />
                <path
                  d={renderBranchPreviewPath(136, 178, 198, 242)}
                  fill="none"
                  stroke={palette[1 % palette.length]}
                  strokeWidth={draft.taperedBranch ? Math.max(2.5, branchW * 1.35) : branchW}
                  strokeLinecap="round"
                />
                <path
                  d={renderBranchPreviewPath(284, 118, 330, 92)}
                  fill="none"
                  stroke={palette[0]}
                  strokeWidth={Math.max(1, draft.taperedBranch ? branchW * 0.75 : branchW)}
                  strokeLinecap="round"
                />
                <path
                  d={renderBranchPreviewPath(284, 118, 330, 146)}
                  fill="none"
                  stroke={palette[0]}
                  strokeWidth={Math.max(1, draft.taperedBranch ? branchW * 0.75 : branchW)}
                  strokeLinecap="round"
                />

                {/* Relationship */}
                <g
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTab('relationship');
                  }}
                  className="cursor-pointer"
                >
                  <path
                    d={
                      relRole.style === 'straight'
                        ? 'M 376 164 L 244 224'
                        : relRole.style === 'angled'
                        ? 'M 376 164 L 376 196 L 244 196 L 244 224'
                        : 'M 376 164 C 376 208, 300 206, 286 232'
                    }
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                  />
                  <path
                    d={
                      relRole.style === 'straight'
                        ? 'M 376 164 L 244 224'
                        : relRole.style === 'angled'
                        ? 'M 376 164 L 376 196 L 244 196 L 244 224'
                        : 'M 376 164 C 376 208, 300 206, 286 232'
                    }
                    fill="none"
                    stroke={relRole.color}
                    strokeWidth={
                      relRole.lineStyle === 'double'
                        ? Math.max(3.2, relRole.lineWidth + 1.8)
                        : relRole.lineWidth
                    }
                    strokeDasharray={relDash}
                    markerEnd={relEndGeom ? 'url(#te-rel-end)' : undefined}
                    markerStart={relStartGeom ? 'url(#te-rel-start)' : undefined}
                  />
                  {relRole.lineStyle === 'double' && (
                    <path
                      d={
                        relRole.style === 'straight'
                          ? 'M 376 164 L 244 224'
                          : relRole.style === 'angled'
                          ? 'M 376 164 L 376 196 L 244 196 L 244 224'
                          : 'M 376 164 C 376 208, 300 206, 286 232'
                      }
                      fill="none"
                      stroke={previewBg}
                      strokeWidth={Math.max(1.1, relRole.lineWidth * 0.45)}
                    />
                  )}
                </g>

                {/* Callout */}
                {(() => {
                  const calPreviewPath = buildCalloutOutlinePath(calRole.shape, 78, 26);
                  const calIsDouble = calRole.lineStyle === 'double' && calRole.lineWidth > 0;
                  return (
                    <g
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveTab('callout');
                      }}
                      className="cursor-pointer"
                    >
                      <path
                        d="M 232 276 L 240 262 L 248 276 Z"
                        fill={calRole.background}
                        stroke={calRole.lineWidth <= 0 ? 'none' : calRole.borderColor}
                        strokeWidth={1}
                      />
                      <g transform="translate(204, 274)">
                        <path
                          d={calPreviewPath}
                          fill={calRole.background}
                          stroke={calRole.lineWidth <= 0 ? 'none' : calRole.borderColor}
                          strokeWidth={
                            calIsDouble
                              ? Math.max(3.2, calRole.lineWidth + 1.8)
                              : Math.max(0, calRole.lineWidth)
                          }
                          strokeDasharray={calDash}
                          strokeLinejoin="round"
                        />
                        {calIsDouble && (
                          <path
                            d={calPreviewPath}
                            fill="none"
                            stroke={previewBg}
                            strokeWidth={Math.max(1.1, calRole.lineWidth * 0.45)}
                            strokeLinejoin="round"
                          />
                        )}
                      </g>
                      <text
                        x={243}
                        y={287.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={calRole.color}
                        fontSize={10.5}
                        fontWeight={600}
                      >
                        标注说明
                      </text>
                    </g>
                  );
                })()}

                {/* Nodes */}
                {renderPreviewMiniNode('central', '中心主题', 30, 156, 106, 44)}
                {renderPreviewMiniNode('main', '主分支一', 198, 100, 86, 36, palette[0])}
                {renderPreviewMiniNode('main', '主分支二', 198, 224, 86, 36, palette[1 % palette.length])}
                {renderPreviewMiniNode('sub', '子主题 A', 330, 76, 92, 32)}
                {renderPreviewMiniNode('sub', '子主题 B', 330, 130, 92, 32)}
                {renderPreviewMiniNode('floating', '自由主题', 44, 290, 96, 34)}
              </svg>
            </div>

            {/* Right Role Editor */}
            <div className="w-[324px] shrink-0 border-l border-white/10 bg-[#12161d] flex flex-col min-h-0">
              <div className="p-3.5 border-b border-white/10 space-y-2.5 shrink-0">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="theme-editor-name-input"
                    value={draft.label}
                    onChange={(e) => patchDraft({ label: e.target.value })}
                    placeholder="输入主题名称"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-black/40 border border-white/15 focus:border-sky-400/70 text-xs text-slate-100 outline-none select-text"
                  />
                  <div className="flex rounded-md border border-white/10 overflow-hidden shrink-0">
                    {(
                      [
                        { id: 'dark', label: '深色' },
                        { id: 'light', label: '浅色' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        data-testid={`theme-surface-${m.id}`}
                        onClick={() =>
                          patchDraft({
                            surfaceMode: m.id,
                            canvasBgColor: SURFACE_DEFAULT_CANVAS_BG[m.id],
                            branchColor: m.id === 'light' ? '#2563EB' : '#4F87FF',
                          })
                        }
                        className={`px-2 py-1 text-[10px] cursor-pointer ${
                          (draft.surfaceMode ?? 'dark') === m.id
                            ? 'bg-sky-500/25 text-sky-200 font-medium'
                            : 'bg-white/5 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Role Tabs */}
                <div className="grid grid-cols-4 gap-1">
                  {ROLE_TABS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      data-theme-tab={t.id}
                      onClick={() => setActiveTab(t.id)}
                      className={`py-1 rounded text-[10px] border transition-colors cursor-pointer ${
                        activeTab === t.id
                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200 font-medium'
                          : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scrollable Inspector Controls */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeTab === 'canvas' && (
                  <div className="space-y-3">
                    <XmindFieldRow label="骨架基座">
                      <SelectDropdown
                        id="te-skeleton"
                        value={draft.skeletonId ?? 'classic'}
                        options={MINDMAP_SKELETON_PRESETS.map((s) => ({
                          value: s.id,
                          label: s.label,
                        }))}
                        widthClass="w-[136px]"
                        popoverWidth={168}
                        onChange={(skeletonId) => patchDraft({ skeletonId })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="画布纹理">
                      <SelectDropdown
                        id="te-canvas-bg"
                        value={draft.canvasBg}
                        options={[
                          { value: 'dots', label: '点阵' },
                          { value: 'grid', label: '网格' },
                          { value: 'plain', label: '纯色' },
                        ]}
                        widthClass="w-[136px]"
                        popoverWidth={140}
                        onChange={(canvasBg: MindMapCanvasBg) => patchDraft({ canvasBg })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="画布底色">
                      <ColorWell
                        id="te-canvas-color"
                        title="画布底色"
                        value={draft.canvasBgColor || previewBg}
                        recommendedColors={CANVAS_BG_REC}
                        onChange={(val) => patchDraft({ canvasBgColor: val })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="默认分支形态">
                      <SelectDropdown
                        id="te-branch-style"
                        value={draft.branchStyle ?? 'curve'}
                        options={BRANCH_STYLE_OPTS}
                        widthClass="w-[136px]"
                        popoverWidth={172}
                        onChange={(branchStyle: MindMapBranchStyle) => patchDraft({ branchStyle })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="全局分支线宽">
                      <SelectDropdown
                        id="te-branch-width"
                        value={draft.globalBranchLineWidth ?? 0}
                        options={[
                          { value: 0, label: '默认层级' },
                          ...LINE_WIDTH_OPTS,
                        ]}
                        widthClass="w-[136px]"
                        popoverWidth={150}
                        onChange={(w: number) =>
                          patchDraft({ globalBranchLineWidth: w === 0 ? undefined : w })
                        }
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="分支渐细">
                      <button
                        type="button"
                        onClick={() => patchDraft({ taperedBranch: !draft.taperedBranch })}
                        className={`h-7 px-3 rounded-md text-[11px] border cursor-pointer ${
                          draft.taperedBranch
                            ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                            : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        {draft.taperedBranch ? '开启渐细' : '等宽线条'}
                      </button>
                    </XmindFieldRow>
                    <XmindFieldRow label="彩虹分支">
                      <button
                        type="button"
                        onClick={() => patchDraft({ rainbowBranch: !draft.rainbowBranch })}
                        className={`h-7 px-3 rounded-md text-[11px] border cursor-pointer ${
                          draft.rainbowBranch
                            ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                            : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        {draft.rainbowBranch ? '彩虹多色' : '单色主干'}
                      </button>
                    </XmindFieldRow>
                    {draft.rainbowBranch ? (
                      <XmindFieldRow label="彩虹色盘">
                        <SelectDropdown
                          id="te-rainbow-palette"
                          value={draft.rainbowPaletteId ?? 'vivid'}
                          options={RAINBOW_PALETTE_PRESETS.map((p) => ({
                            value: p.id,
                            label: p.label,
                          }))}
                          widthClass="w-[136px]"
                          popoverWidth={150}
                          onChange={(rainbowPaletteId) => patchDraft({ rainbowPaletteId })}
                        />
                      </XmindFieldRow>
                    ) : (
                      <XmindFieldRow label="分支主色">
                        <ColorWell
                          id="te-branch-color"
                          title="分支主色"
                          allowClear={false}
                          value={draft.branchColor}
                          onChange={(val) => val && patchDraft({ branchColor: val })}
                        />
                      </XmindFieldRow>
                    )}
                  </div>
                )}

                {(activeTab === 'central' ||
                  activeTab === 'main' ||
                  activeTab === 'sub' ||
                  activeTab === 'floating') &&
                  renderTopicRoleControls(activeTab)}

                {activeTab === 'boundary' && (
                  <div className="space-y-3">
                    <XmindFieldRow label="外框造型">
                      <ShapeGroupPopover
                        id="te-bnd-shape"
                        title="外框造型"
                        value={bndRole.shape}
                        options={BOUNDARY_SHAPES}
                        columns={4}
                        popoverWidth={248}
                        onChange={(shape) => patchRole('boundary', { shape })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="填充色">
                      <ColorWell
                        id="te-bnd-fill"
                        title="外框填充"
                        emptyLabel="透明"
                        value={bndRole.background}
                        onChange={(val) =>
                          patchRole('boundary', {
                            background: val ? `${val.slice(0, 7)}1F` : 'transparent',
                          })
                        }
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="边框线型">
                      <SelectDropdown
                        id="te-bnd-lstyle"
                        value={bndRole.lineStyle}
                        options={LINE_PATTERN_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={150}
                        onChange={(lineStyle) => patchRole('boundary', { lineStyle })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="边框线宽">
                      <SelectDropdown
                        id="te-bnd-lw"
                        value={bndRole.lineWidth}
                        options={BORDER_WIDTH_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={150}
                        onChange={(lineWidth) => patchRole('boundary', { lineWidth })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="边框色">
                      <ColorWell
                        id="te-bnd-bc"
                        title="外框边框色"
                        allowClear={false}
                        value={bndRole.borderColor}
                        onChange={(val) => val && patchRole('boundary', { borderColor: val })}
                      />
                    </XmindFieldRow>
                  </div>
                )}

                {activeTab === 'relationship' && (
                  <div className="space-y-3">
                    <XmindFieldRow label="路径形态">
                      <SelectDropdown
                        id="te-rel-style"
                        value={relRole.style}
                        options={REL_STYLES}
                        widthClass="w-[126px]"
                        popoverWidth={140}
                        onChange={(style) => patchRole('relationship', { style })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="线条样式">
                      <SelectDropdown
                        id="te-rel-lstyle"
                        value={relRole.lineStyle}
                        options={LINE_PATTERN_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={150}
                        onChange={(lineStyle) => patchRole('relationship', { lineStyle })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="线宽">
                      <SelectDropdown
                        id="te-rel-lw"
                        value={relRole.lineWidth}
                        options={LINE_WIDTH_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={140}
                        onChange={(lineWidth) => patchRole('relationship', { lineWidth })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="起点箭头">
                      <SelectDropdown
                        id="te-rel-astart"
                        value={relRole.arrowStart}
                        options={ARROW_SHAPE_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={150}
                        onChange={(arrowStart: MindMapArrowShape) =>
                          patchRole('relationship', { arrowStart })
                        }
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="终点箭头">
                      <SelectDropdown
                        id="te-rel-aend"
                        value={relRole.arrowEnd}
                        options={ARROW_SHAPE_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={150}
                        onChange={(arrowEnd: MindMapArrowShape) =>
                          patchRole('relationship', { arrowEnd })
                        }
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="线条颜色">
                      <ColorWell
                        id="te-rel-color"
                        title="联系线颜色"
                        allowClear={false}
                        value={relRole.color}
                        onChange={(val) => val && patchRole('relationship', { color: val })}
                      />
                    </XmindFieldRow>
                  </div>
                )}

                {activeTab === 'callout' && (
                  <div className="space-y-3">
                    <XmindFieldRow label="气泡形状">
                      <ShapeGroupPopover
                        id="te-cal-shape"
                        title="标注造型"
                        value={calRole.shape}
                        options={CALLOUT_SHAPES}
                        columns={3}
                        popoverWidth={210}
                        onChange={(shape) => patchRole('callout', { shape })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="填充色">
                      <ColorWell
                        id="te-cal-fill"
                        title="标注背景色"
                        emptyLabel="透明"
                        value={calRole.background}
                        onChange={(val) =>
                          patchRole('callout', {
                            background: val ? `${val.slice(0, 7)}33` : 'transparent',
                          })
                        }
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="边框线型">
                      <SelectDropdown
                        id="te-cal-lstyle"
                        value={calRole.lineStyle}
                        options={LINE_PATTERN_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={150}
                        onChange={(lineStyle) => patchRole('callout', { lineStyle })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="边框线宽">
                      <SelectDropdown
                        id="te-cal-lw"
                        value={calRole.lineWidth}
                        options={BORDER_WIDTH_OPTS}
                        widthClass="w-[126px]"
                        popoverWidth={150}
                        onChange={(lineWidth) => patchRole('callout', { lineWidth })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="边框色">
                      <ColorWell
                        id="te-cal-bc"
                        title="标注边框色"
                        allowClear={false}
                        value={calRole.borderColor}
                        onChange={(val) => val && patchRole('callout', { borderColor: val })}
                      />
                    </XmindFieldRow>
                    <XmindFieldRow label="文字色">
                      <ColorWell
                        id="te-cal-tc"
                        title="标注文字色"
                        allowClear={false}
                        value={calRole.color}
                        onChange={(val) => val && patchRole('callout', { color: val })}
                      />
                    </XmindFieldRow>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-white/10 bg-[#0f131a] flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={resetActiveRole}
              className="h-8 px-3 rounded-md text-xs text-slate-300 border border-white/10 hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>重置当前项</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 rounded-md text-xs text-slate-300 border border-white/10 hover:bg-white/10 cursor-pointer"
              >
                取消
              </button>
              {isEditingExistingCustom && (
                <button
                  type="button"
                  data-testid="theme-editor-save-copy-btn"
                  onClick={() => onSave(finalizeTheme(true), { applyImmediately: true, isUpdate: false })}
                  className="h-8 px-3 rounded-md text-xs text-sky-200 border border-sky-400/40 bg-sky-500/10 hover:bg-sky-500/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>另存为副本</span>
                </button>
              )}
              <button
                type="button"
                data-testid="theme-editor-save-btn"
                onClick={() =>
                  onSave(finalizeTheme(false), {
                    applyImmediately: true,
                    isUpdate: isEditingExistingCustom,
                  })
                }
                className="h-8 px-4 rounded-md text-xs font-medium bg-sky-500 hover:bg-sky-400 text-slate-950 flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isEditingExistingCustom ? '更新并应用' : '保存并应用'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </StylePopoverRoot>
  );

  return createPortal(modalContent, document.body);
};
