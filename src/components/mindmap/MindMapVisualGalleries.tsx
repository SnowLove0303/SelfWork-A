import React, { useId } from 'react';
import type {
  MindMapBoundaryShape,
  MindMapBranchStyle,
  MindMapCalloutShape,
  MindMapColorThemePreset,
  MindMapFillPattern,
  MindMapNodeShape,
  MindMapSkeletonPreset,
  MindMapStructureType,
  MindMapSummaryShape,
} from '../../types/mindmap.ts';
import {
  buildBoundaryOutlinePath,
  buildBranchPath,
  buildCalloutOutlinePath,
  buildCloudBoundaryPath,
} from './layout.ts';
import { resolveEffectiveThemeProfile } from './styleEngine.ts';
import { resolveRainbowPalette, SURFACE_DEFAULT_CANVAS_BG } from './themeCatalog.ts';

function renderMiniNodeChip(opts: {
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: MindMapNodeShape;
  fill: string;
  stroke: string;
  ink: string;
  strokeWidth?: number;
  dashed?: boolean;
}) {
  const { x, y, w, h, shape = 'rounded', fill, stroke, ink, strokeWidth = 1.1, dashed = false } = opts;
  const dash = dashed ? '2 1.5' : undefined;
  const lineY = y + h / 2;
  const textBar = (
    <line
      x1={x + 4}
      y1={lineY}
      x2={x + w - 4}
      y2={lineY}
      stroke={ink}
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeOpacity={0.85}
    />
  );

  if (shape === 'underline') {
    return (
      <g>
        <line x1={x + 2} y1={y + h - 3} x2={x + w - 2} y2={y + h - 3} stroke={ink} strokeWidth={1.2} strokeLinecap="round" strokeOpacity={0.8} />
        <line x1={x} y1={y + h} x2={x + w} y2={y + h} stroke={stroke} strokeWidth={Math.max(1.2, strokeWidth)} />
      </g>
    );
  }
  if (shape === 'none') {
    return (
      <line
        x1={x + 1}
        y1={lineY}
        x2={x + w - 1}
        y2={lineY}
        stroke={ink}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeOpacity={0.85}
      />
    );
  }
  if (shape === 'bracket') {
    return (
      <g>
        <path
          d={`M ${x + 3.5} ${y} H ${x} V ${y + h} H ${x + 3.5} M ${x + w - 3.5} ${y} H ${x + w} V ${y + h} H ${x + w - 3.5}`}
          fill="none"
          stroke={stroke}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
        {textBar}
      </g>
    );
  }
  if (shape === 'octagon') {
    const c = Math.min(3.5, h * 0.3);
    return (
      <g>
        <polygon
          points={`${x + c},${y} ${x + w - c},${y} ${x + w},${y + c} ${x + w},${y + h - c} ${x + w - c},${y + h} ${x + c},${y + h} ${x},${y + h - c} ${x},${y + c}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {textBar}
      </g>
    );
  }
  if (shape === 'cloud') {
    return (
      <g>
        <g transform={`translate(${x}, ${y})`}>
          <path d={buildCloudBoundaryPath(w, h)} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        </g>
        {textBar}
      </g>
    );
  }
  if (shape === 'double-rect') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} rx={2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        <rect x={x + 2} y={y + 2} width={Math.max(2, w - 4)} height={Math.max(2, h - 4)} rx={1} fill="none" stroke={stroke} strokeWidth={0.7} />
        {textBar}
      </g>
    );
  }
  if (shape === 'accent-left') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} rx={2} fill={fill} stroke={stroke} strokeWidth={0.8} />
        <rect x={x} y={y} width={2.6} height={h} rx={1} fill={stroke} />
        {textBar}
      </g>
    );
  }
  if (shape === 'card') {
    return (
      <g>
        <rect x={x} y={y} width={w} height={h} rx={2.5} fill={fill} stroke={stroke} strokeWidth={0.9} />
        <rect x={x} y={y} width={w} height={2.4} rx={1} fill={stroke} />
        {textBar}
      </g>
    );
  }
  if (shape === 'speech') {
    const bodyH = Math.max(5, h - 2);
    return (
      <g>
        <path
          d={`M ${x + 2} ${y} H ${x + w - 2} Q ${x + w} ${y} ${x + w} ${y + 2} V ${y + bodyH - 2} Q ${x + w} ${y + bodyH} ${x + w - 2} ${y + bodyH} H ${x + 8} L ${x + 4} ${y + h + 1.5} L ${x + 5.5} ${y + bodyH} H ${x + 2} Q ${x} ${y + bodyH} ${x} ${y + bodyH - 2} V ${y + 2} Q ${x} ${y} ${x + 2} ${y} Z`}
          fill={fill}
          stroke={strokeWidth <= 0 ? 'none' : stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {textBar}
      </g>
    );
  }
  if (shape === 'folded-note') {
    const f = Math.min(3.5, w * 0.22, h * 0.36);
    return (
      <g>
        <polygon
          points={`${x},${y} ${x + w - f},${y} ${x + w},${y + f} ${x + w},${y + h} ${x},${y + h}`}
          fill={fill}
          stroke={strokeWidth <= 0 ? 'none' : stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        <polyline
          points={`${x + w - f},${y} ${x + w - f},${y + f} ${x + w},${y + f}`}
          fill="none"
          stroke={strokeWidth <= 0 ? 'none' : stroke}
          strokeWidth={Math.max(0.7, strokeWidth * 0.8)}
        />
        {textBar}
      </g>
    );
  }
  if (shape === 'bookmark') {
    return (
      <g>
        <polygon
          points={`${x},${y} ${x + w},${y} ${x + w},${y + h} ${x + w / 2},${y + Math.max(3, h - 3)} ${x},${y + h}`}
          fill={fill}
          stroke={strokeWidth <= 0 ? 'none' : stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
        {textBar}
      </g>
    );
  }
  if (shape === 'circle-badge') {
    return (
      <g>
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={h / 2}
          fill={fill}
          stroke={strokeWidth <= 0 ? 'none' : stroke}
          strokeWidth={strokeWidth}
        />
        <circle cx={x + 3.5} cy={y + h / 2} r={1.3} fill={stroke} />
        <line
          x1={x + 6.5}
          y1={lineY}
          x2={x + w - 3.5}
          y2={lineY}
          stroke={ink}
          strokeWidth={1.2}
          strokeLinecap="round"
          strokeOpacity={0.85}
        />
      </g>
    );
  }
  if (shape === 'top-bracket') {
    return (
      <g>
        <path
          d={`M ${x} ${y + 3} V ${y} H ${x + w} V ${y + 3} M ${x} ${y + h - 3} V ${y + h} H ${x + w} V ${y + h - 3}`}
          fill="none"
          stroke={stroke}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
        {textBar}
      </g>
    );
  }
  const rx = shape === 'pill' ? h / 2 : shape === 'rect' ? 0.5 : 3;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={rx}
        fill={fill}
        stroke={strokeWidth <= 0 ? 'none' : stroke}
        strokeWidth={strokeWidth}
        strokeDasharray={dash}
      />
      {textBar}
    </g>
  );
}

/**
 * Data-driven miniature SVG skeleton preview card.
 * Dynamically derives node silhouettes and branch geometry from any MindMapSkeletonPreset.
 */
export const SkeletonThumbnailSvg: React.FC<{
  skeleton: MindMapSkeletonPreset;
  className?: string;
}> = ({ skeleton, className = 'w-full h-11' }) => {
  const bStyle: MindMapBranchStyle = skeleton.branchStyle ?? 'curve';
  const cRole = skeleton.roles.central;
  const mRole = skeleton.roles.main;
  const sRole = skeleton.roles.sub;
  const bw = skeleton.taperedBranch
    ? 2.2
    : Math.max(1.2, Math.min(2.6, (skeleton.globalBranchLineWidth ?? 2) * 0.65));
  const subBw = skeleton.taperedBranch ? 1.1 : Math.max(1, bw * 0.72);
  const cHand = Boolean(cRole?.handDrawn);

  const pMain1 = buildBranchPath(31, 23, 52, 12, bStyle, true);
  const pMain2 = buildBranchPath(31, 23, 52, 34, bStyle, true);
  const pSub1 = buildBranchPath(73, 12, 87, 8, bStyle, false);
  const pSub2 = buildBranchPath(73, 12, 87, 17, bStyle, false);
  const pSub3 = buildBranchPath(73, 34, 87, 34, bStyle, false);

  return (
    <svg
      viewBox="0 0 112 46"
      data-skeleton-thumb={skeleton.id}
      className={`${className} rounded-[5px] bg-slate-950/60 border border-white/[0.06]`}
      aria-hidden="true"
    >
      <path d={pMain1} fill="none" stroke="#38BDF8" strokeWidth={bw} strokeLinecap="round" strokeOpacity={0.85} />
      <path d={pMain2} fill="none" stroke="#38BDF8" strokeWidth={bw} strokeLinecap="round" strokeOpacity={0.85} />
      <path d={pSub1} fill="none" stroke="#94A3B8" strokeWidth={subBw} strokeLinecap="round" strokeOpacity={0.75} />
      <path d={pSub2} fill="none" stroke="#94A3B8" strokeWidth={subBw} strokeLinecap="round" strokeOpacity={0.75} />
      <path d={pSub3} fill="none" stroke="#94A3B8" strokeWidth={subBw} strokeLinecap="round" strokeOpacity={0.75} />

      {renderMiniNodeChip({
        x: 5,
        y: 15,
        w: 26,
        h: 16,
        shape: cRole?.shape ?? 'rounded',
        fill: 'rgba(56,189,248,0.22)',
        stroke: '#38BDF8',
        ink: '#E0F2FE',
        strokeWidth: cRole?.borderWidth === 0 ? 0 : Math.max(1.2, Math.min(2, (cRole?.borderWidth ?? 2) * 0.7)),
        dashed: cHand,
      })}
      {renderMiniNodeChip({
        x: 52,
        y: 6,
        w: 21,
        h: 11,
        shape: mRole?.shape ?? 'rounded',
        fill: 'rgba(255,255,255,0.08)',
        stroke: '#7DD3FC',
        ink: '#E2E8F0',
        strokeWidth: mRole?.borderWidth === 0 ? 0 : 1,
        dashed: cHand,
      })}
      {renderMiniNodeChip({
        x: 52,
        y: 29,
        w: 21,
        h: 11,
        shape: mRole?.shape ?? 'rounded',
        fill: 'rgba(255,255,255,0.08)',
        stroke: '#7DD3FC',
        ink: '#E2E8F0',
        strokeWidth: mRole?.borderWidth === 0 ? 0 : 1,
        dashed: cHand,
      })}
      {renderMiniNodeChip({
        x: 87,
        y: 4,
        w: 19,
        h: 8,
        shape: sRole?.shape ?? 'rounded',
        fill: 'rgba(255,255,255,0.05)',
        stroke: '#64748B',
        ink: '#CBD5E1',
        strokeWidth: sRole?.borderWidth === 0 ? 0 : 0.85,
      })}
      {renderMiniNodeChip({
        x: 87,
        y: 13.5,
        w: 19,
        h: 8,
        shape: sRole?.shape ?? 'rounded',
        fill: 'rgba(255,255,255,0.05)',
        stroke: '#64748B',
        ink: '#CBD5E1',
        strokeWidth: sRole?.borderWidth === 0 ? 0 : 0.85,
      })}
      {renderMiniNodeChip({
        x: 87,
        y: 30,
        w: 19,
        h: 8,
        shape: sRole?.shape ?? 'rounded',
        fill: 'rgba(255,255,255,0.05)',
        stroke: '#64748B',
        ink: '#CBD5E1',
        strokeWidth: sRole?.borderWidth === 0 ? 0 : 0.85,
      })}
    </svg>
  );
};

/**
 * Data-driven miniature SVG mindmap theme card preview.
 * Works seamlessly for all 20 built-in themes AND user-created custom themes via SSOT resolveEffectiveThemeProfile.
 */
export const ThemeThumbnailSvg: React.FC<{
  theme: MindMapColorThemePreset;
  skeletonId?: string;
  className?: string;
}> = ({ theme, skeletonId, className = 'w-full h-12' }) => {
  const profile = resolveEffectiveThemeProfile({
    themePreset: theme,
    skeletonId: theme.skeletonId ?? skeletonId,
    branchColor: theme.branchColor,
    canvasBgColor: theme.canvasBgColor,
  });
  const isLight = profile.surfaceMode === 'light';
  const canvasBg = theme.canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[profile.surfaceMode];
  const palette = theme.rainbowBranch
    ? resolveRainbowPalette(theme.rainbowPaletteId)
    : [theme.branchColor, theme.branchColor, theme.branchColor];
  const bStyle: MindMapBranchStyle = theme.branchStyle ?? profile.defaults.branchStyle ?? 'curve';

  const c1 = palette[0] ?? theme.branchColor;
  const c2 = palette[1 % palette.length] ?? theme.branchColor;
  const c3 = palette[2 % palette.length] ?? theme.branchColor;

  const p1 = buildBranchPath(36, 26, 58, 12, bStyle, true);
  const p2 = buildBranchPath(36, 26, 58, 26, bStyle, true);
  const p3 = buildBranchPath(36, 26, 58, 40, bStyle, true);
  const pSub1 = buildBranchPath(80, 12, 91, 9, bStyle, false);
  const pSub2 = buildBranchPath(80, 40, 91, 43, bStyle, false);

  const texColor = isLight ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.12)';
  const instanceUid = useId().replace(/:/g, '');
  const safeId = theme.id.replace(/[^a-zA-Z0-9_-]/g, '') || 't';
  const texId = `mm-th-tex-${safeId}-${instanceUid}`;

  const centralSw = profile.roles.central.borderWidth === 0 ? 0 : 1.4;
  const mainSw = profile.roles.main.borderWidth === 0 ? 0 : 1;
  const subSw = profile.roles.sub.borderWidth === 0 ? 0 : 0.8;

  return (
    <svg
      viewBox="0 0 112 52"
      data-theme-thumb={theme.id}
      className={`${className} rounded-[6px] border ${
        isLight ? 'border-slate-400/35' : 'border-white/10'
      }`}
      aria-hidden="true"
    >
      <defs>
        {theme.canvasBg === 'dots' && (
          <pattern id={texId} width="8" height="8" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="0.65" fill={texColor} />
          </pattern>
        )}
        {theme.canvasBg === 'grid' && (
          <pattern id={texId} width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke={texColor} strokeWidth="0.6" />
          </pattern>
        )}
      </defs>
      <rect x="0" y="0" width="112" height="52" fill={canvasBg} />
      {theme.canvasBg !== 'plain' && (
        <rect x="0" y="0" width="112" height="52" fill={`url(#${texId})`} />
      )}

      <path d={p1} fill="none" stroke={c1} strokeWidth={1.8} strokeLinecap="round" />
      <path d={p2} fill="none" stroke={c2} strokeWidth={1.8} strokeLinecap="round" />
      <path d={p3} fill="none" stroke={c3} strokeWidth={1.8} strokeLinecap="round" />
      <path d={pSub1} fill="none" stroke={c1} strokeWidth={1.1} strokeLinecap="round" strokeOpacity={0.85} />
      <path d={pSub2} fill="none" stroke={c3} strokeWidth={1.1} strokeLinecap="round" strokeOpacity={0.85} />

      {renderMiniNodeChip({
        x: 7,
        y: 18,
        w: 29,
        h: 16,
        shape: profile.roles.central.shape,
        fill: profile.roles.central.background,
        stroke: profile.roles.central.borderColor,
        ink: profile.roles.central.color,
        strokeWidth: centralSw,
      })}
      {renderMiniNodeChip({
        x: 58,
        y: 7,
        w: 22,
        h: 10,
        shape: profile.roles.main.shape,
        fill: profile.roles.main.background,
        stroke: theme.rainbowBranch ? c1 : profile.roles.main.borderColor,
        ink: profile.roles.main.color,
        strokeWidth: mainSw,
      })}
      {renderMiniNodeChip({
        x: 58,
        y: 21,
        w: 22,
        h: 10,
        shape: profile.roles.main.shape,
        fill: profile.roles.main.background,
        stroke: theme.rainbowBranch ? c2 : profile.roles.main.borderColor,
        ink: profile.roles.main.color,
        strokeWidth: mainSw,
      })}
      {renderMiniNodeChip({
        x: 58,
        y: 35,
        w: 22,
        h: 10,
        shape: profile.roles.main.shape,
        fill: profile.roles.main.background,
        stroke: theme.rainbowBranch ? c3 : profile.roles.main.borderColor,
        ink: profile.roles.main.color,
        strokeWidth: mainSw,
      })}
      {renderMiniNodeChip({
        x: 91,
        y: 5.5,
        w: 15,
        h: 7,
        shape: profile.roles.sub.shape,
        fill: profile.roles.sub.background,
        stroke: profile.roles.sub.borderColor,
        ink: profile.roles.sub.color,
        strokeWidth: subSw,
      })}
      {renderMiniNodeChip({
        x: 91,
        y: 39.5,
        w: 15,
        h: 7,
        shape: profile.roles.sub.shape,
        fill: profile.roles.sub.background,
        stroke: profile.roles.sub.borderColor,
        ink: profile.roles.sub.color,
        strokeWidth: subSw,
      })}
    </svg>
  );
};

/**
 * Miniature topology icon covering all 15 MindMapStructureType values.
 */
export const StructureThumbGlyph: React.FC<{
  structure: MindMapStructureType;
  className?: string;
}> = ({ structure, className = 'w-6 h-4 shrink-0' }) => {
  const s = {
    stroke: 'currentColor',
    strokeWidth: 1.25,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  const renderBody = () => {
    switch (structure) {
      case 'both':
        return (
          <>
            <rect x="10.5" y="6.5" width="7" height="5" rx="1.5" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 10.5 9 C 7 9 6 4 3 4 M 10.5 9 C 7 9 6 14 3 14 M 17.5 9 C 21 9 22 4 25 4 M 17.5 9 C 21 9 22 14 25 14" {...s} />
          </>
        );
      case 'right':
        return (
          <>
            <rect x="2" y="6.5" width="7" height="5" rx="1.5" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 9 9 C 14 9 14 3.5 20 3.5 H 25 M 9 9 H 25 M 9 9 C 14 9 14 14.5 20 14.5 H 25" {...s} />
          </>
        );
      case 'left':
        return (
          <>
            <rect x="19" y="6.5" width="7" height="5" rx="1.5" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 19 9 C 14 9 14 3.5 8 3.5 H 3 M 19 9 H 3 M 19 9 C 14 9 14 14.5 8 14.5 H 3" {...s} />
          </>
        );
      case 'brace-right':
        return (
          <>
            <rect x="2" y="6.5" width="6.5" height="5" rx="1.2" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 15 3 C 12 3 12 9 9 9 C 12 9 12 15 15 15 M 17 4 H 25 M 17 9 H 25 M 17 14 H 25" {...s} />
          </>
        );
      case 'brace-left':
        return (
          <>
            <rect x="19.5" y="6.5" width="6.5" height="5" rx="1.2" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 13 3 C 16 3 16 9 19 9 C 16 9 16 15 13 15 M 3 4 H 11 M 3 9 H 11 M 3 14 H 11" {...s} />
          </>
        );
      case 'org-down':
        return (
          <>
            <rect x="10" y="2" width="8" height="4.5" rx="1" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 14 6.5 V 10 M 5 10 H 23 M 5 10 V 13 M 14 10 V 13 M 23 10 V 13" {...s} />
            <rect x="2.5" y="13" width="5" height="3" rx="0.8" fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={1} />
            <rect x="11.5" y="13" width="5" height="3" rx="0.8" fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={1} />
            <rect x="20.5" y="13" width="5" height="3" rx="0.8" fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={1} />
          </>
        );
      case 'org-up':
        return (
          <>
            <rect x="10" y="11.5" width="8" height="4.5" rx="1" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 14 11.5 V 8 M 5 8 H 23 M 5 8 V 5 M 14 8 V 5 M 23 8 V 5" {...s} />
            <rect x="2.5" y="2" width="5" height="3" rx="0.8" fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={1} />
            <rect x="11.5" y="2" width="5" height="3" rx="0.8" fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={1} />
            <rect x="20.5" y="2" width="5" height="3" rx="0.8" fill="currentColor" fillOpacity={0.2} stroke="currentColor" strokeWidth={1} />
          </>
        );
      case 'tree-right':
        return (
          <>
            <rect x="3" y="2" width="8" height="4" rx="1" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 7 6 V 15 H 24 M 7 10.5 H 24" {...s} />
          </>
        );
      case 'tree-left':
        return (
          <>
            <rect x="17" y="2" width="8" height="4" rx="1" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.2} />
            <path d="M 21 6 V 15 H 4 M 21 10.5 H 4" {...s} />
          </>
        );
      case 'timeline-h':
        return (
          <>
            <path d="M 2 9 H 26 M 8 9 V 4 M 15 9 V 14 M 22 9 V 4" {...s} />
            <circle cx="8" cy="9" r="1.6" fill="currentColor" />
            <circle cx="15" cy="9" r="1.6" fill="currentColor" />
            <circle cx="22" cy="9" r="1.6" fill="currentColor" />
          </>
        );
      case 'timeline-v':
        return (
          <>
            <path d="M 14 2 V 16 M 14 5 H 22 M 14 9 H 6 M 14 13 H 22" {...s} />
            <circle cx="14" cy="5" r="1.5" fill="currentColor" />
            <circle cx="14" cy="9" r="1.5" fill="currentColor" />
            <circle cx="14" cy="13" r="1.5" fill="currentColor" />
          </>
        );
      case 'fishbone-l':
        return (
          <>
            <polygon points="2.5,9 7,5.5 7,12.5" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.1} />
            <path d="M 7 9 H 25 M 11 9 L 15 4 M 17 9 L 21 4 M 11 9 L 15 14 M 17 9 L 21 14" {...s} />
          </>
        );
      case 'fishbone-r':
        return (
          <>
            <polygon points="25.5,9 21,5.5 21,12.5" fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.1} />
            <path d="M 3 9 H 21 M 17 9 L 13 4 M 11 9 L 7 4 M 17 9 L 13 14 M 11 9 L 7 14" {...s} />
          </>
        );
      case 'matrix':
        return (
          <>
            <rect x="3" y="2.5" width="22" height="13" rx="1.5" {...s} />
            <path d="M 3 7 H 25 M 3 11.5 H 25 M 10 2.5 V 15.5 M 17.5 2.5 V 15.5" {...s} />
          </>
        );
      case 'treetable':
      default:
        return (
          <>
            <rect x="3" y="2.5" width="22" height="13" rx="1.5" {...s} />
            <path d="M 10 2.5 V 15.5 M 10 7 H 25 M 10 11.5 H 25" {...s} />
            <rect x="3" y="2.5" width="7" height="13" fill="currentColor" fillOpacity={0.18} />
          </>
        );
    }
  };

  return (
    <svg viewBox="0 0 28 18" data-structure-glyph={structure} className={className} aria-hidden="true">
      {renderBody()}
    </svg>
  );
};

/**
 * SSOT miniature SVG branch path preview for all 7 MindMapBranchStyle values.
 */
export const BranchStyleGlyph: React.FC<{
  style: MindMapBranchStyle;
  className?: string;
}> = ({ style, className = 'w-6 h-3.5 shrink-0' }) => (
  <svg viewBox="0 0 28 14" data-branch-glyph={style} className={className} aria-hidden="true">
    <path
      d={buildBranchPath(2, 11.5, 26, 2.5, style, false)}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * Miniature swatch preview for all 7 MindMapFillPattern values.
 */
export const FillPatternGlyph: React.FC<{
  pattern: MindMapFillPattern;
  className?: string;
}> = ({ pattern, className = 'w-5 h-3.5 shrink-0' }) => {
  const instanceUid = useId().replace(/:/g, '');
  const pid = `mm-fp-glyph-${pattern}-${instanceUid}`;
  return (
    <svg viewBox="0 0 20 14" data-fill-pattern-glyph={pattern} className={className} aria-hidden="true">
      <defs>
        {pattern === 'gradient' && (
          <linearGradient id={pid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.65" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.08" />
          </linearGradient>
        )}
        {pattern === 'diagonal' && (
          <pattern id={pid} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="5" stroke="currentColor" strokeWidth="1.4" strokeOpacity="0.7" />
          </pattern>
        )}
        {pattern === 'hand-drawn' && (
          <pattern id={pid} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.65" />
            <line x1="0" y1="6" x2="6" y2="0" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.45" />
          </pattern>
        )}
        {pattern === 'cross-grid' && (
          <pattern id={pid} width="5" height="5" patternUnits="userSpaceOnUse">
            <path d="M 5 0 L 0 0 0 5" fill="none" stroke="currentColor" strokeWidth="1" strokeOpacity="0.65" />
          </pattern>
        )}
        {pattern === 'dots' && (
          <pattern id={pid} width="5" height="5" patternUnits="userSpaceOnUse">
            <circle cx="2.5" cy="2.5" r="1.05" fill="currentColor" fillOpacity="0.75" />
          </pattern>
        )}
        {pattern === 'horizontal' && (
          <pattern id={pid} width="6" height="4" patternUnits="userSpaceOnUse">
            <line x1="0" y1="2" x2="6" y2="2" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.65" />
          </pattern>
        )}
      </defs>
      <rect
        x="1"
        y="1"
        width="18"
        height="12"
        rx="2.5"
        fill={pattern === 'solid' ? 'currentColor' : `url(#${pid})`}
        fillOpacity={pattern === 'solid' ? 0.32 : 1}
        stroke="currentColor"
        strokeWidth="1.15"
      />
    </svg>
  );
};

/**
 * Miniature SVG glyph for all 8 MindMapBoundaryShape values (reusing SSOT buildBoundaryOutlinePath).
 */
export const BoundaryShapeGlyph: React.FC<{
  shape: MindMapBoundaryShape;
  className?: string;
}> = ({ shape, className = 'w-6 h-3.5 shrink-0' }) => {
  const geom = buildBoundaryOutlinePath(shape, 22, 11);
  return (
    <svg viewBox="0 0 28 16" data-boundary-glyph={shape} className={className} aria-hidden="true">
      <g transform="translate(3, 2.5)">
        <path
          d={geom.outer}
          fill={geom.closed ? 'currentColor' : 'none'}
          fillOpacity={0.14}
          stroke="currentColor"
          strokeWidth={1.35}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {geom.inner && (
          <path
            d={geom.inner}
            fill="none"
            stroke="currentColor"
            strokeWidth={0.85}
            strokeOpacity={0.85}
          />
        )}
      </g>
    </svg>
  );
};

/**
 * Miniature SVG glyph for all 6 MindMapCalloutShape values (reusing SSOT buildCalloutOutlinePath).
 */
export const CalloutShapeGlyph: React.FC<{
  shape: MindMapCalloutShape;
  className?: string;
}> = ({ shape, className = 'w-6 h-3.5 shrink-0' }) => (
  <svg viewBox="0 0 28 16" data-callout-glyph={shape} className={className} aria-hidden="true">
    <g transform="translate(3, 2.5)">
      <path
        d={buildCalloutOutlinePath(shape, 22, 11)}
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.35}
        strokeLinejoin="round"
      />
    </g>
  </svg>
);

export const SummaryBracketGlyph: React.FC<{
  shape: MindMapSummaryShape;
  className?: string;
}> = ({ shape, className = 'w-5 h-3.5 shrink-0' }) => (
  <svg viewBox="0 0 20 14" data-summary-glyph={shape} className={className} aria-hidden="true">
    {shape === 'brace' ? (
      <path d="M 6 1.5 C 10 1.5 9 7 14 7 C 9 7 10 12.5 6 12.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
    ) : shape === 'square' ? (
      <path d="M 6 1.5 H 11.5 V 12.5 H 6 M 11.5 7 H 15.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <path d="M 6 1.5 L 14 7 L 6 12.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

export const RelationshipStyleGlyph: React.FC<{
  style: 'curve' | 'straight' | 'angled';
  className?: string;
}> = ({ style, className = 'w-6 h-3.5 shrink-0' }) => (
  <svg viewBox="0 0 28 14" data-rel-glyph={style} className={className} aria-hidden="true">
    {style === 'straight' ? (
      <path d="M 2 11 L 26 3" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
    ) : style === 'angled' ? (
      <path d="M 2 11 H 14 V 3 H 26" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <path d="M 2 11 C 9 1 19 13 26 3" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
    )}
  </svg>
);
