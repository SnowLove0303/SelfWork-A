import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Maximize, RotateCw, X } from 'lucide-react';
import type {
  MindMapArrowShape,
  MindMapBranchStyle,
  MindMapNode,
  MindMapNodeImage,
  MindMapNodeLineStyle,
  MindMapNodeStyle,
  MindMapNumberingPattern,
  MindMapStructureType,
} from '../../types/mindmap.ts';
import { MINDMAP_MARKER_CATEGORIES, MINDMAP_STRUCTURE_SPECS } from './catalogs.ts';
import { MINDMAP_STICKERS } from './stickerCatalog.ts';
import { MindMapStickerGlyph } from './MindMapStickerGlyph.tsx';
import { clampNumberingGap } from './focusAndFilter.ts';
import {
  DEFAULT_NUMBERING_GAP,
  MAX_NUMBERING_GAP,
  MIN_NUMBERING_GAP,
  NUMBERING_GAP_PRESETS,
  NUMBERING_PATTERN_SPECS,
} from './themeCatalog.ts';
import {
  BatchNumberingUpdate,
  summarizeBatchLabels,
  summarizeBatchMarkers,
} from './multiSelectEngine.ts';
import {
  ColorWell,
  DividerLine,
  PanelField,
  PanelToggle,
  SectionCollapse,
  SelectDropdown,
  SelectDropdownOption,
  XmindFieldRow,
} from './MindMapStylePrimitives.tsx';
import { StructureThumbGlyph } from './MindMapVisualGalleries.tsx';

export interface BranchSectionMixedState {
  lineStyle?: boolean;
  lineWidth?: boolean;
  color?: boolean;
  linePattern?: boolean;
  arrowEnd?: boolean;
  structure?: boolean;
  multiBranchColors?: boolean;
}

export const TopicBranchSection: React.FC<{
  lineStyle: 'inherited' | MindMapBranchStyle;
  lineWidth: string;
  color?: string;
  fallbackBranchColor: string;
  linePattern: 'inherited' | MindMapNodeLineStyle;
  arrowEnd: MindMapArrowShape;
  structure: 'inherit' | MindMapStructureType;
  multiBranchColors: boolean;
  mixed?: BranchSectionMixedState;
  subsetCountLabel?: string;
  lineClassOptions: Array<SelectDropdownOption<'inherited' | MindMapBranchStyle>>;
  lineWidthOptions: Array<SelectDropdownOption<string>>;
  linePatternOptions: Array<SelectDropdownOption<'inherited' | MindMapNodeLineStyle>>;
  arrowOptions: Array<SelectDropdownOption<MindMapArrowShape>>;
  recommendedColors?: readonly string[];
  onPatchBranchStyle: (patch: Partial<MindMapNodeStyle>) => void;
  onChangeStructure?: (structure?: MindMapStructureType) => void;
}> = ({
  lineStyle,
  lineWidth,
  color,
  fallbackBranchColor,
  linePattern,
  arrowEnd,
  structure,
  multiBranchColors,
  mixed = {},
  subsetCountLabel,
  lineClassOptions,
  lineWidthOptions,
  linePatternOptions,
  arrowOptions,
  recommendedColors,
  onPatchBranchStyle,
  onChangeStructure,
}) => (
  <div data-testid="topic-branch-section">
    <DividerLine />
    <SectionCollapse
      title="分支"
      badge={
        subsetCountLabel ? (
          <span
            data-testid="branch-eligible-badge"
            className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30"
          >
            {subsetCountLabel}
          </span>
        ) : undefined
      }
      rightSlot={
        <SelectDropdown
          id="topic-branch-line-class"
          title="分支连线形态"
          value={lineStyle}
          mixed={mixed.lineStyle}
          options={lineClassOptions}
          widthClass="w-[104px]"
          popoverWidth={172}
          onChange={(val) =>
            onPatchBranchStyle({ branchLineStyle: val === 'inherited' ? undefined : val })
          }
        />
      }
    >
      <div className="flex items-center gap-2">
        <SelectDropdown
          id="topic-branch-line-width"
          title="分支线宽"
          value={lineWidth}
          mixed={mixed.lineWidth}
          options={lineWidthOptions}
          widthClass="flex-1 min-w-0"
          popoverWidth={156}
          onChange={(val) =>
            onPatchBranchStyle({
              branchLineWidth: val === 'inherited' ? undefined : Number(val),
            })
          }
        />
        <ColorWell
          id="topic-branch-color"
          title="分支颜色覆写"
          emptyLabel="继承主题色"
          value={color ?? fallbackBranchColor}
          mixed={mixed.color}
          recommendedColors={recommendedColors}
          onChange={(val) => onPatchBranchStyle({ branchColor: val })}
        />
      </div>

      <div className="flex items-center gap-2">
        <SelectDropdown
          id="topic-branch-line-pattern"
          title="分支线型"
          value={linePattern}
          mixed={mixed.linePattern}
          options={linePatternOptions}
          widthClass="flex-1 min-w-0"
          popoverWidth={164}
          onChange={(val) =>
            onPatchBranchStyle({
              branchLinePattern: val === 'inherited' ? undefined : val,
            })
          }
        />
        <SelectDropdown
          id="topic-branch-arrow-end"
          title="分支末端箭头"
          value={arrowEnd}
          mixed={mixed.arrowEnd}
          options={arrowOptions}
          widthClass="w-[108px]"
          popoverWidth={172}
          popoverMaxHeight={360}
          onChange={(val) =>
            onPatchBranchStyle({
              branchArrowEnd: val === 'none' ? undefined : val,
            })
          }
        />
      </div>

      {onChangeStructure && (
        <XmindFieldRow label="分支结构">
          <SelectDropdown
            id="topic-local-structure"
            title="局部混排结构"
            value={structure}
            mixed={mixed.structure}
            options={[
              { value: 'inherit', label: '跟随上级' },
              ...MINDMAP_STRUCTURE_SPECS.filter((s) => s.allowOnBranch).map((s) => ({
                value: s.id,
                label: s.label,
                icon: <StructureThumbGlyph structure={s.id} />,
              })),
            ]}
            columns={2}
            widthClass="w-[126px]"
            popoverWidth={268}
            popoverMaxHeight={340}
            onChange={(val) => onChangeStructure(val === 'inherit' ? undefined : val)}
          />
        </XmindFieldRow>
      )}

      <PanelField label="局部多彩分支" inline>
        <PanelToggle
          testId="topic-multi-branch-colors-toggle"
          title="局部多彩分支"
          checked={multiBranchColors}
          mixed={mixed.multiBranchColors}
          onChange={(v) => onPatchBranchStyle({ multiBranchColors: v || undefined })}
        />
      </PanelField>
    </SectionCollapse>
  </div>
);

export interface NumberingSectionMixedState {
  pattern?: boolean;
  tiered?: boolean;
  startsHere?: boolean;
  gap?: boolean;
}

export type NumberingTargetScope = 'children' | 'siblings';

const NUMBERING_PATTERN_OPTIONS: Array<SelectDropdownOption<MindMapNumberingPattern>> =
  NUMBERING_PATTERN_SPECS.map((spec) => ({
    value: spec.id,
    label: spec.label,
  }));

export const TopicNumberingSection: React.FC<{
  pattern: MindMapNumberingPattern;
  tiered: boolean;
  startsHere: boolean;
  gap?: number;
  anyActive: boolean;
  showGapControl?: boolean;
  mixed?: NumberingSectionMixedState;
  scopeMode?: NumberingTargetScope;
  canTargetSiblings?: boolean;
  siblingsScopeActive?: boolean;
  childrenScopeActive?: boolean;
  childCount?: number;
  inheritedFromAncestor?: boolean;
  siblingCount?: number;
  onScopeModeChange?: (mode: NumberingTargetScope) => void;
  onUpdateNumbering: (
    update: BatchNumberingUpdate,
    options?: { recordUndo?: boolean }
  ) => void;
  onApplyToSiblings?: () => void;
}> = ({
  pattern,
  tiered,
  startsHere,
  gap = DEFAULT_NUMBERING_GAP,
  anyActive,
  showGapControl = anyActive,
  mixed = {},
  scopeMode = 'children',
  canTargetSiblings = false,
  siblingsScopeActive = false,
  childrenScopeActive = false,
  childCount,
  inheritedFromAncestor = false,
  siblingCount = 0,
  onScopeModeChange,
  onUpdateNumbering,
  onApplyToSiblings,
}) => {
  const safeGap = clampNumberingGap(gap);
  const sliderGestureRecordedRef = useRef(false);
  return (
    <div data-testid="topic-numbering-section">
      <DividerLine />
      <SectionCollapse title="编号">
        {canTargetSiblings && onScopeModeChange && (
          <div
            data-testid="numbering-scope-switch"
            className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md bg-white/5 border border-white/10"
          >
            <button
              type="button"
              data-testid="numbering-target-siblings"
              aria-pressed={scopeMode === 'siblings'}
              onClick={() => onScopeModeChange('siblings')}
              className={`h-6 rounded text-[10.5px] font-medium border transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                scopeMode === 'siblings'
                  ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                  : 'text-slate-400 hover:text-slate-200 border-transparent'
              }`}
            >
              <span>当前同级</span>
              {siblingsScopeActive && scopeMode !== 'siblings' && (
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
              )}
            </button>
            <button
              type="button"
              data-testid="numbering-target-children"
              aria-pressed={scopeMode === 'children'}
              onClick={() => onScopeModeChange('children')}
              className={`h-6 rounded text-[10.5px] font-medium border transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                scopeMode === 'children'
                  ? 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                  : 'text-slate-400 hover:text-slate-200 border-transparent'
              }`}
            >
              <span>下级子主题</span>
              {childrenScopeActive && scopeMode !== 'children' && (
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
              )}
            </button>
          </div>
        )}
        <XmindFieldRow label="格式">
          <SelectDropdown
            id="topic-numbering-pattern"
            title="编号格式"
            value={pattern}
            mixed={mixed.pattern}
            options={NUMBERING_PATTERN_OPTIONS}
            widthClass="w-[122px]"
            popoverWidth={168}
            popoverMaxHeight={320}
            onChange={(nextPattern) =>
              onUpdateNumbering(
                nextPattern === 'none'
                  ? undefined
                  : {
                      pattern: nextPattern,
                      ...(anyActive && !mixed.tiered ? { tiered } : {}),
                      ...(anyActive && !mixed.gap ? { gap: safeGap } : {}),
                    }
              )
            }
          />
        </XmindFieldRow>
        {scopeMode === 'children' && childCount === 0 && (
          <div data-testid="numbering-leaf-hint" className="text-[10px] text-slate-400">
            暂无下级，新增子主题后生效
          </div>
        )}
        {scopeMode === 'siblings' && inheritedFromAncestor && !anyActive && (
          <div data-testid="numbering-inherited-hint" className="text-[10px] text-sky-300/80">
            已继承上级递归编号，可调间距或覆写格式
          </div>
        )}
        {anyActive && (
          <>
            <PanelField label="递归分级 (1.1)" inline>
              <PanelToggle
                testId="numbering-tiered-toggle"
                title="递归分级"
                checked={tiered}
                mixed={mixed.tiered}
                onChange={(nextTiered) => onUpdateNumbering({ tiered: nextTiered })}
              />
            </PanelField>
            <PanelField label="从此处起算" inline>
              <PanelToggle
                testId="numbering-starts-here-toggle"
                title="从此处起算"
                checked={startsHere}
                mixed={mixed.startsHere}
                onChange={(nextStarts) => onUpdateNumbering({ startsHere: nextStarts })}
              />
            </PanelField>
          </>
        )}
        {showGapControl && (
          <div className="space-y-1.5" data-testid="numbering-gap-control">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>编号间距</span>
              <span
                data-testid="numbering-gap-value"
                className="text-[10.5px] font-mono tabular-nums text-sky-300"
              >
                {mixed.gap ? '多值' : `${safeGap}px`}
              </span>
            </div>
            <input
              type="range"
              data-testid="numbering-gap-slider"
              aria-label="编号与文本间距"
              min={MIN_NUMBERING_GAP}
              max={MAX_NUMBERING_GAP}
              step={1}
              value={safeGap}
              onPointerDown={() => {
                sliderGestureRecordedRef.current = false;
              }}
              onPointerUp={() => {
                sliderGestureRecordedRef.current = false;
              }}
              onBlur={() => {
                sliderGestureRecordedRef.current = false;
              }}
              onChange={(e) => {
                const recordUndo = !sliderGestureRecordedRef.current;
                sliderGestureRecordedRef.current = true;
                onUpdateNumbering(
                  { gap: clampNumberingGap(Number(e.target.value)) },
                  { recordUndo }
                );
              }}
              className="w-full h-1.5 accent-sky-400 cursor-pointer"
            />
            <div className="grid grid-cols-5 gap-1">
              {NUMBERING_GAP_PRESETS.map((preset) => {
                const active = !mixed.gap && safeGap === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    data-numbering-gap-preset={preset}
                    onClick={() => onUpdateNumbering({ gap: preset })}
                    className={`h-5 rounded text-[10px] font-mono tabular-nums border transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                        : 'bg-white/5 border-white/10 text-slate-400 hover:text-slate-200 hover:border-white/25'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {anyActive && scopeMode !== 'siblings' && onApplyToSiblings && siblingCount >= 2 && (
          <button
            type="button"
            data-testid="numbering-sync-siblings-btn"
            onClick={onApplyToSiblings}
            className="w-full h-7 rounded-md text-[10px] border border-sky-400/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-200 cursor-pointer tabular-nums"
          >
            应用编号到所有同级 ({siblingCount})
          </button>
        )}
      </SectionCollapse>
    </div>
  );
};

export interface ImageSectionMixedState {
  width?: boolean;
  height?: boolean;
  borderStyle?: boolean;
  borderColor?: boolean;
  borderWidth?: boolean;
  shadow?: boolean;
  opacity?: boolean;
}

export const TopicImageSection: React.FC<{
  width: number;
  height: number;
  borderStyle: MindMapNodeLineStyle;
  borderColor?: string;
  borderWidth: number;
  shadow: boolean;
  opacityPct: number;
  mixed?: ImageSectionMixedState;
  subsetCountLabel?: string;
  linePatternOptions: Array<SelectDropdownOption<MindMapNodeLineStyle>>;
  borderWidthOptions: Array<SelectDropdownOption<number>>;
  recommendedColors?: readonly string[];
  onPatchImage: (
    patch: Partial<
      Pick<
        MindMapNodeImage,
        'width' | 'height' | 'borderStyle' | 'borderWidth' | 'borderColor' | 'shadow' | 'opacity'
      >
    >
  ) => void;
  onRotate90: () => void;
  onRemoveImage: () => void;
  onPreviewImage?: () => void;
  onPickReplacementImage?: () => void;
}> = ({
  width,
  height,
  borderStyle,
  borderColor,
  borderWidth,
  shadow,
  opacityPct,
  mixed = {},
  subsetCountLabel,
  linePatternOptions,
  borderWidthOptions,
  recommendedColors,
  onPatchImage,
  onRotate90,
  onRemoveImage,
  onPreviewImage,
  onPickReplacementImage,
}) => {
  const [wDraft, setWDraft] = useState(mixed.width ? '' : String(Math.round(width)));
  const [hDraft, setHDraft] = useState(mixed.height ? '' : String(Math.round(height)));

  useEffect(() => {
    setWDraft(mixed.width ? '' : String(Math.round(width)));
  }, [width, mixed.width]);

  useEffect(() => {
    setHDraft(mixed.height ? '' : String(Math.round(height)));
  }, [height, mixed.height]);

  const commitDimension = (axis: 'width' | 'height', raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;
    const clamped =
      axis === 'width'
        ? Math.max(48, Math.min(360, Math.round(parsed)))
        : Math.max(36, Math.min(280, Math.round(parsed)));
    onPatchImage(axis === 'width' ? { width: clamped } : { height: clamped });
  };

  return (
    <div data-testid="topic-image-section">
      <DividerLine />
      <SectionCollapse
        title="图片样式与尺寸"
        badge={
          subsetCountLabel ? (
            <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30">
              {subsetCountLabel}
            </span>
          ) : undefined
        }
      >
        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-md px-2 py-1">
            <span className="text-slate-500">W</span>
            <input
              type="number"
              min={48}
              max={360}
              placeholder={mixed.width ? '多值' : undefined}
              value={wDraft}
              onChange={(e) => setWDraft(e.target.value)}
              onBlur={() => commitDimension('width', wDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  commitDimension('width', wDraft);
                  (e.currentTarget as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setWDraft(mixed.width ? '' : String(Math.round(width)));
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              className="w-full bg-transparent text-slate-200 font-mono tabular-nums outline-none select-text"
            />
          </label>
          <label className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-md px-2 py-1">
            <span className="text-slate-500">H</span>
            <input
              type="number"
              min={36}
              max={280}
              placeholder={mixed.height ? '多值' : undefined}
              value={hDraft}
              onChange={(e) => setHDraft(e.target.value)}
              onBlur={() => commitDimension('height', hDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  commitDimension('height', hDraft);
                  (e.currentTarget as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  setHDraft(mixed.height ? '' : String(Math.round(height)));
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              className="w-full bg-transparent text-slate-200 font-mono tabular-nums outline-none select-text"
            />
          </label>
        </div>

        <XmindFieldRow label="图片边框">
          <SelectDropdown
            id="image-border-pattern"
            title="图片边框线型"
            value={borderStyle}
            mixed={mixed.borderStyle}
            options={linePatternOptions}
            widthClass="w-[82px]"
            popoverWidth={150}
            onChange={(nextStyle) =>
              onPatchImage({
                borderStyle: nextStyle,
                ...(!mixed.borderWidth && !borderWidth ? { borderWidth: 2 } : {}),
              })
            }
          />
          <ColorWell
            id="image-border-color"
            title="图片边框色"
            value={borderColor || '#38BDF8'}
            mixed={mixed.borderColor}
            recommendedColors={recommendedColors}
            onChange={(val) =>
              onPatchImage({
                borderColor: val,
                ...(val && !mixed.borderWidth && !borderWidth ? { borderWidth: 2 } : {}),
              })
            }
          />
        </XmindFieldRow>

        <div className="flex items-center gap-2">
          <SelectDropdown
            id="image-border-width"
            title="图片边框粗细"
            value={borderWidth}
            mixed={mixed.borderWidth}
            options={borderWidthOptions}
            widthClass="flex-1 min-w-0"
            popoverWidth={156}
            onChange={(nextWidth) => onPatchImage({ borderWidth: nextWidth })}
          />
          <button
            type="button"
            data-testid="image-shadow-toggle"
            aria-pressed={mixed.shadow ? 'mixed' : shadow}
            onClick={() => onPatchImage({ shadow: mixed.shadow ? true : !shadow })}
            className={`h-7 px-2 rounded-md text-[10px] border cursor-pointer shrink-0 ${
              mixed.shadow
                ? 'bg-sky-500/10 border-sky-400/40 border-dashed text-sky-200'
                : shadow
                  ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                  : 'bg-white/5 border-white/10 text-slate-300'
            }`}
          >
            投影
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-400 shrink-0">不透明度</span>
          <input
            type="range"
            data-testid="image-opacity-slider"
            min={10}
            max={100}
            step={5}
            value={opacityPct}
            onChange={(e) =>
              onPatchImage({
                opacity: Math.max(0.1, Math.min(1, Number(e.target.value) / 100)),
              })
            }
            className="flex-1 accent-sky-400 cursor-pointer"
          />
          <span className="text-[10px] font-mono tabular-nums text-slate-300 w-9 text-right">
            {mixed.opacity ? '多值' : `${opacityPct}%`}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="image-rotate-btn"
            onClick={onRotate90}
            className="h-6 rounded-md text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 flex items-center justify-center gap-1 cursor-pointer"
          >
            <RotateCw className="w-3 h-3" />
            <span>旋转 90°</span>
          </button>
          {onPreviewImage && (
            <button
              type="button"
              data-testid="image-preview-btn"
              onClick={onPreviewImage}
              className="h-6 rounded-md text-[10px] bg-white/5 border border-white/10 text-sky-300 hover:border-sky-400/40 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Maximize className="w-3 h-3" />
              <span>大图预览</span>
            </button>
          )}
          {onPickReplacementImage && (
            <button
              type="button"
              onClick={onPickReplacementImage}
              className="h-6 rounded-md text-[10px] bg-white/5 border border-white/10 text-slate-300 hover:border-white/25 flex items-center justify-center gap-1 cursor-pointer"
            >
              <ImagePlus className="w-3 h-3" />
              <span>换图</span>
            </button>
          )}
          <button
            type="button"
            onClick={onRemoveImage}
            className="h-6 rounded-md text-[10px] text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 cursor-pointer"
          >
            移除
          </button>
        </div>
      </SectionCollapse>
    </div>
  );
};

export const MarkerBatchPanel: React.FC<{
  selectedNodes: readonly MindMapNode[];
  panelWrapCls: string;
  panelSizeStyle: React.CSSProperties;
  onToggleMarker: (markerId: string) => void;
  onToggleLabel: (label: string) => void;
  onRemoveLabel: (label: string) => void;
  onOpenLabelPopover?: () => void;
  onSetSticker?: (stickerId: string | undefined) => void;
}> = ({
  selectedNodes,
  panelWrapCls,
  panelSizeStyle,
  onToggleMarker,
  onToggleLabel,
  onRemoveLabel,
  onOpenLabelPopover,
  onSetSticker,
}) => {
  const isMulti = selectedNodes.length >= 2;
  const markerStates = summarizeBatchMarkers(selectedNodes);
  const labelEntries = summarizeBatchLabels(selectedNodes);
  const headerBadge =
    selectedNodes.length === 1
      ? selectedNodes[0].title || '未命名'
      : selectedNodes.length >= 2
        ? `已选 ${selectedNodes.length} 主题`
        : '';

  return (
    <div className={panelWrapCls} style={panelSizeStyle} data-testid="marker-inspector-panel">
      <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold text-slate-100">标记</span>
        {headerBadge && (
          <span
            data-testid="marker-selection-indicator"
            className={`text-[10px] truncate max-w-[140px] tabular-nums ${
              isMulti
                ? 'px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/30'
                : 'text-slate-400'
            }`}
          >
            {headerBadge}
          </span>
        )}
      </div>

      {selectedNodes.length > 0 ? (
        <>
          {MINDMAP_MARKER_CATEGORIES.map((group) => (
            <React.Fragment key={group.id}>
              <SectionCollapse title={group.label}>
                <div className="flex flex-wrap gap-1.5">
                  {group.markers.map((m) => {
                    const state = markerStates.get(m.id) ?? 'none';
                    const isAll = state === 'all';
                    const isPartial = state === 'partial';
                    return (
                      <button
                        key={m.id}
                        type="button"
                        data-marker-btn={m.id}
                        data-marker-state={state}
                        aria-pressed={isPartial ? 'mixed' : isAll}
                        title={
                          isPartial
                            ? `${m.label}（部分已选，点击统一添加）`
                            : m.label
                        }
                        onClick={() => onToggleMarker(m.id)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer flex items-center gap-1 ${
                          isAll
                            ? 'ring-1 ring-white/50'
                            : isPartial
                              ? 'border-dashed opacity-95 hover:opacity-100'
                              : 'bg-white/[0.03] border-white/10 opacity-80 hover:opacity-100'
                        }`}
                        style={
                          isAll
                            ? {
                                color: m.color,
                                borderColor: `${m.color}88`,
                                backgroundColor: `${m.color}24`,
                              }
                            : isPartial
                              ? {
                                  color: m.color,
                                  borderColor: `${m.color}70`,
                                  backgroundColor: `${m.color}14`,
                                }
                              : { color: m.color }
                        }
                      >
                        {m.progress !== undefined ? (
                          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0">
                            <circle
                              cx="8"
                              cy="8"
                              r="6.5"
                              fill="none"
                              stroke={m.color}
                              strokeWidth="1.6"
                              strokeOpacity="0.4"
                            />
                            {m.progress >= 100 ? (
                              <circle cx="8" cy="8" r="5" fill={m.color} />
                            ) : m.progress > 0 ? (
                              <path
                                d={`M 8 8 L 8 2.5 A 5.5 5.5 0 ${m.progress > 50 ? 1 : 0} 1 ${(
                                  8 +
                                  5.5 * Math.sin((m.progress / 100) * Math.PI * 2)
                                ).toFixed(2)} ${(
                                  8 -
                                  5.5 * Math.cos((m.progress / 100) * Math.PI * 2)
                                ).toFixed(2)} Z`}
                                fill={m.color}
                              />
                            ) : null}
                          </svg>
                        ) : m.symbol ? (
                          <span>{m.symbol}</span>
                        ) : null}
                        <span>{m.label}</span>
                        {isPartial && (
                          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </SectionCollapse>
              <DividerLine />
            </React.Fragment>
          ))}

          <SectionCollapse title="标签">
            <div className="flex flex-wrap gap-1.5 items-center">
              {labelEntries.map((entry) => {
                const isPartial = entry.state === 'partial';
                return (
                  <span
                    key={entry.label}
                    data-batch-label-chip={entry.label}
                    data-label-state={entry.state}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border ${
                      isPartial
                        ? 'bg-sky-500/10 text-sky-200/90 border-sky-400/40 border-dashed'
                        : 'bg-sky-500/15 text-sky-200 border-sky-500/35'
                    }`}
                  >
                    <button
                      type="button"
                      title={isPartial ? '点击同步到全部已选主题' : entry.label}
                      onClick={() => isPartial && onToggleLabel(entry.label)}
                      className={isPartial ? 'cursor-pointer hover:text-white' : 'cursor-default'}
                    >
                      {entry.label}
                      {isMulti && isPartial && (
                        <span className="ml-1 font-mono tabular-nums opacity-75">
                          {entry.count}/{selectedNodes.length}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      title="移除标签"
                      onClick={() => onRemoveLabel(entry.label)}
                      className="hover:text-rose-300 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                );
              })}
              {onOpenLabelPopover && (
                <button
                  type="button"
                  data-testid="marker-add-label-btn"
                  onClick={onOpenLabelPopover}
                  className="px-2 py-0.5 rounded-full text-[10px] bg-white/5 border border-white/15 text-slate-300 hover:border-white/35 cursor-pointer"
                >
                  + 标签
                </button>
              )}
            </div>
          </SectionCollapse>

          {onSetSticker && (
            <>
              <DividerLine />
              <SectionCollapse title="矢量贴纸">
                <div className="grid grid-cols-4 gap-1.5" data-testid="mindmap-sticker-grid">
                  {MINDMAP_STICKERS.map((stk) => {
                    const allActive =
                      selectedNodes.length > 0 && selectedNodes.every((n) => n.sticker === stk.id);
                    const partial = !allActive && selectedNodes.some((n) => n.sticker === stk.id);
                    return (
                      <button
                        key={stk.id}
                        type="button"
                        data-sticker-btn={stk.id}
                        data-sticker-state={allActive ? 'all' : partial ? 'partial' : 'none'}
                        aria-pressed={partial ? 'mixed' : allActive}
                        title={
                          partial
                            ? `${stk.label}（部分已选，点击统一添加）`
                            : `${stk.label} (${stk.category})`
                        }
                        onClick={() => onSetSticker(allActive ? undefined : stk.id)}
                        className={`p-1.5 rounded-lg border flex flex-col items-center gap-0.5 transition-colors cursor-pointer ${
                          allActive
                            ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                            : partial
                              ? 'bg-amber-500/10 border-amber-400/40 border-dashed text-amber-200'
                              : 'bg-white/5 border-white/10 text-slate-400 hover:bg-white/10 hover:text-slate-200'
                        }`}
                      >
                        <MindMapStickerGlyph stickerId={stk.id} size={22} />
                        <span className="text-[9px] truncate w-full text-center">{stk.label}</span>
                      </button>
                    );
                  })}
                </div>
                {selectedNodes.some((n) => Boolean(n.sticker)) && (
                  <button
                    type="button"
                    onClick={() => onSetSticker(undefined)}
                    className="mt-2 w-full py-1 rounded text-[10px] text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 cursor-pointer"
                  >
                    清除已选节点贴纸
                  </button>
                )}
              </SectionCollapse>
            </>
          )}
        </>
      ) : (
        <div className="px-5 py-10 text-center text-[11px] text-slate-500">
          请在画布中选中节点后添加标记
        </div>
      )}
    </div>
  );
};
