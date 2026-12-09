import React from 'react';
import type {
  MindMapFillPattern,
  MindMapNodeLineStyle,
  MindMapNodeShape,
} from '../../types/mindmap.ts';
import { buildCloudBoundaryPath } from './layout.ts';

const SVG_SHAPES = new Set<MindMapNodeShape>([
  'parallelogram',
  'diamond',
  'hexagon',
  'ellipse',
  'cloud',
  'card',
  'database',
  'bracket',
  'flag',
  'arrow-right',
  'trapezoid',
  'double-rect',
  'octagon',
  'bookmark',
  'speech',
  'folded-note',
  'accent-left',
  'top-bracket',
  'circle-badge',
  'star',
  'heart',
  'shield',
  'document',
  'multi-doc',
  'waterdrop',
  'quote',
  'curly-box',
]);

export function usesSvgNodeShell(
  shape: MindMapNodeShape,
  handDrawn?: boolean,
  fillPattern?: MindMapFillPattern,
  lineStyle?: MindMapNodeLineStyle
): boolean {
  return (
    SVG_SHAPES.has(shape) ||
    Boolean(handDrawn) ||
    (Boolean(fillPattern) && fillPattern !== 'solid') ||
    lineStyle === 'dash-dot' ||
    lineStyle === 'dash-dot-dot' ||
    lineStyle === 'double'
  );
}

interface NodeShapeSvgProps {
  nodeId: string;
  shape: MindMapNodeShape;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  lineStyle?: MindMapNodeLineStyle;
  dash?: string;
  handDrawn?: boolean;
  fillPattern?: MindMapFillPattern;
  shadow?: boolean;
  surfaceCutoutColor?: string;
}

export const NodeShapeSvg: React.FC<NodeShapeSvgProps> = ({
  nodeId,
  shape,
  width,
  height,
  fill,
  stroke,
  strokeWidth,
  lineStyle,
  dash,
  handDrawn = false,
  fillPattern = 'solid',
  shadow = false,
  surfaceCutoutColor = '#0F172A',
}) => {
  const effectiveStrokeWidth = Math.max(0, Number.isFinite(strokeWidth) ? strokeWidth : 0);
  const safeFill = fill === 'transparent' ? 'none' : fill;
  const safeStroke =
    stroke === 'transparent' || effectiveStrokeWidth <= 0 ? 'none' : stroke;
  const hatchStroke =
    safeStroke === 'none' || safeStroke.startsWith('rgba(255,255,255,0.1')
      ? '#94A3B8'
      : safeStroke;
  const strokeCap = lineStyle === 'dotted' ? 'round' : undefined;
  const safeId = nodeId.replace(/[^a-zA-Z0-9_-]/g, '');
  const patId = `mm-pat-${safeId}`;
  const gradId = `mm-grad-${safeId}`;
  const sketchFilterId = `mm-sketch-${safeId}`;
  const isPatternFill =
    fillPattern === 'diagonal' ||
    fillPattern === 'hand-drawn' ||
    fillPattern === 'cross-grid' ||
    fillPattern === 'dots' ||
    fillPattern === 'horizontal';
  const isGradientFill = fillPattern === 'gradient';
  const effectiveFill = isPatternFill
    ? `url(#${patId})`
    : isGradientFill
      ? `url(#${gradId})`
      : safeFill;
  const isDoubleLine = lineStyle === 'double' && safeStroke !== 'none';

  const renderShapePass = (pass: 'main' | 'cutout') => {
    const isCutout = pass === 'cutout';
    const passFill = isCutout ? 'none' : effectiveFill;
    const passStroke = isCutout ? surfaceCutoutColor : safeStroke;
    const passSw = isCutout
      ? Math.max(1.1, effectiveStrokeWidth * 0.45)
      : isDoubleLine
        ? Math.max(3.2, effectiveStrokeWidth + 1.8)
        : effectiveStrokeWidth;
    const passDash = isDoubleLine ? undefined : dash;
    const passCap = isCutout ? undefined : strokeCap;

    switch (shape) {
      case 'underline':
        if (safeStroke === 'none') return null;
        return (
          <path
            d={handDrawn ? `M 0 ${height - 1} Q ${width / 2} ${height + 1.4} ${width} ${height - 1.2}` : `M 0 ${height - 1} L ${width} ${height - 1}`}
            fill="none"
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={lineStyle === 'dotted' || !passDash ? 'round' : 'butt'}
          />
        );
      case 'none':
        return null;
      case 'diamond':
        return (
          <polygon
            points={`${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      case 'parallelogram':
        return (
          <polygon
            points={`12,0 ${width},0 ${Math.max(12, width - 12)},${height} 0,${height}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      case 'hexagon':
        return (
          <polygon
            points={`12,0 ${Math.max(12, width - 12)},0 ${width},${height / 2} ${Math.max(12, width - 12)},${height} 12,${height} 0,${height / 2}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      case 'trapezoid':
        return (
          <polygon
            points={`10,0 ${Math.max(10, width - 10)},0 ${width},${height} 0,${height}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      case 'arrow-right':
        return (
          <polygon
            points={`0,0 ${Math.max(12, width - 12)},0 ${width},${height / 2} ${Math.max(12, width - 12)},${height} 0,${height}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      case 'flag':
        return (
          <polygon
            points={`0,0 ${width},0 ${Math.max(10, width - 10)},${height / 2} ${width},${height} 0,${height}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      case 'ellipse':
        return (
          <ellipse
            cx={width / 2}
            cy={height / 2}
            rx={width / 2}
            ry={height / 2}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
          />
        );
      case 'cloud':
        return (
          <path
            d={buildCloudBoundaryPath(width, height)}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
          />
        );
      case 'card':
        return (
          <>
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              rx={8}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
              strokeLinecap={passCap}
            />
            {!isCutout && safeStroke !== 'none' && (
              <rect x={0} y={0} width={width} height={4} rx={2} fill={safeStroke} />
            )}
          </>
        );
      case 'database':
        return (
          <>
            <rect
              x={0}
              y={4}
              width={width}
              height={Math.max(8, height - 6)}
              rx={6}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
              strokeLinecap={passCap}
            />
            <ellipse
              cx={width / 2}
              cy={5}
              rx={width / 2}
              ry={4.5}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
            />
          </>
        );
      case 'bracket':
        if (safeStroke === 'none') return null;
        return (
          <path
            d={`M 10 0 L 0 0 L 0 ${height} L 10 ${height} M ${width - 10} 0 L ${width} 0 L ${width} ${height} L ${width - 10} ${height}`}
            fill="none"
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={lineStyle === 'dotted' || !passDash ? 'round' : 'butt'}
          />
        );
      case 'top-bracket':
        if (safeStroke === 'none') return null;
        return (
          <path
            d={`M 0 10 L 0 0 L ${width} 0 L ${width} 10 M 0 ${height - 10} L 0 ${height} L ${width} ${height} L ${width} ${height - 10}`}
            fill="none"
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={lineStyle === 'dotted' || !passDash ? 'round' : 'butt'}
          />
        );
      case 'double-rect':
        return (
          <>
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              rx={5}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
              strokeLinecap={passCap}
            />
            {!isCutout && safeStroke !== 'none' && width > 12 && height > 12 && (
              <rect
                x={4}
                y={4}
                width={width - 8}
                height={height - 8}
                rx={2.5}
                fill="none"
                stroke={safeStroke}
                strokeWidth={Math.max(1, effectiveStrokeWidth * 0.6)}
                strokeOpacity={0.85}
              />
            )}
          </>
        );
      case 'octagon': {
        const c = Math.min(10, width * 0.2, height * 0.28);
        return (
          <polygon
            points={`${c},0 ${width - c},0 ${width},${c} ${width},${height - c} ${width - c},${height} ${c},${height} 0,${height - c} 0,${c}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      }
      case 'bookmark':
        return (
          <polygon
            points={`0,0 ${width},0 ${width},${height} ${width / 2},${Math.max(4, height - 7)} 0,${height}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      case 'speech': {
        const r = Math.min(8, height / 3);
        const bodyH = Math.max(10, height - 3);
        return (
          <path
            d={`M ${r} 0 H ${width - r} Q ${width} 0 ${width} ${r} V ${bodyH - r} Q ${width} ${bodyH} ${width - r} ${bodyH} H 22 L 12 ${height + 4} L 14 ${bodyH} H ${r} Q 0 ${bodyH} 0 ${bodyH - r} V ${r} Q 0 0 ${r} 0 Z`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
            strokeLinejoin="round"
          />
        );
      }
      case 'folded-note': {
        const f = Math.min(11, width * 0.2, height * 0.34);
        return (
          <>
            <polygon
              points={`0,0 ${width - f},0 ${width},${f} ${width},${height} 0,${height}`}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
              strokeLinecap={passCap}
              strokeLinejoin="round"
            />
            {!isCutout && safeStroke !== 'none' && (
              <polyline
                points={`${width - f},0 ${width - f},${f} ${width},${f}`}
                fill="none"
                stroke={safeStroke}
                strokeWidth={Math.max(1, effectiveStrokeWidth * 0.8)}
                strokeLinejoin="round"
              />
            )}
          </>
        );
      }
      case 'accent-left':
        return (
          <>
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              rx={6}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
              strokeLinecap={passCap}
            />
            {!isCutout && safeStroke !== 'none' && (
              <rect x={0} y={0} width={4.5} height={height} rx={2} fill={safeStroke} />
            )}
          </>
        );
      case 'circle-badge':
        return (
          <>
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              rx={height / 2}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
              strokeLinecap={passCap}
            />
            {!isCutout && safeStroke !== 'none' && (
              <circle cx={9} cy={height / 2} r={3} fill={safeStroke} />
            )}
          </>
        );
      case 'star': {
        const mx = width / 2;
        const my = height / 2;
        return (
          <polygon
            points={`${mx},0 ${width * 0.68},${height * 0.22} ${width},${height * 0.25} ${width * 0.84},${my} ${width},${height * 0.78} ${width * 0.68},${height * 0.82} ${mx},${height} ${width * 0.32},${height * 0.82} 0,${height * 0.78} ${width * 0.16},${my} 0,${height * 0.25} ${width * 0.32},${height * 0.22}`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinejoin="round"
          />
        );
      }
      case 'heart': {
        const w = width;
        const h = height;
        return (
          <path
            d={`M ${w / 2} ${h * 0.94} C ${w * 0.18} ${h * 0.78} 0 ${h * 0.56} 0 ${h * 0.32} C 0 ${h * 0.1} ${w * 0.18} 0 ${w * 0.34} 0 C ${w * 0.44} 0 ${w * 0.48} ${h * 0.1} ${w / 2} ${h * 0.18} C ${w * 0.52} ${h * 0.1} ${w * 0.56} 0 ${w * 0.66} 0 C ${w * 0.82} 0 ${w} ${h * 0.1} ${w} ${h * 0.32} C ${w} ${h * 0.56} ${w * 0.82} ${h * 0.78} ${w / 2} ${h * 0.94} Z`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinejoin="round"
          />
        );
      }
      case 'shield':
        return (
          <path
            d={`M ${width / 2} 0 L ${width} ${height * 0.18} V ${height * 0.58} C ${width} ${height * 0.82} ${width * 0.74} ${height * 0.94} ${width / 2} ${height} C ${width * 0.26} ${height * 0.94} 0 ${height * 0.82} 0 ${height * 0.58} V ${height * 0.18} Z`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinejoin="round"
          />
        );
      case 'document':
        return (
          <path
            d={`M 0 4 Q 0 0 4 0 H ${width - 4} Q ${width} 0 ${width} 4 V ${height - 6} Q ${width * 0.75} ${height + 3} ${width * 0.5} ${height - 5} T 0 ${height - 4} Z`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinejoin="round"
          />
        );
      case 'multi-doc':
        return (
          <>
            {!isCutout && (
              <rect
                x={4}
                y={-3}
                width={Math.max(8, width - 4)}
                height={Math.max(8, height - 3)}
                rx={4}
                fill={passFill}
                fillOpacity={0.55}
                stroke={passStroke}
                strokeWidth={Math.max(1, passSw * 0.8)}
              />
            )}
            <path
              d={`M 0 4 Q 0 0 4 0 H ${width - 6} Q ${width - 2} 0 ${width - 2} 4 V ${height - 5} Q ${width * 0.72} ${height + 2} ${width * 0.48} ${height - 4} T 0 ${height - 3} Z`}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
              strokeLinejoin="round"
            />
          </>
        );
      case 'waterdrop':
        return (
          <path
            d={`M 0 ${height / 2} C ${width * 0.16} ${height * 0.06} ${width * 0.42} 0 ${width * 0.66} 0 C ${width * 0.88} 0 ${width} ${height * 0.22} ${width} ${height / 2} C ${width} ${height * 0.78} ${width * 0.88} ${height} ${width * 0.66} ${height} C ${width * 0.42} ${height} ${width * 0.16} ${height * 0.94} 0 ${height / 2} Z`}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinejoin="round"
          />
        );
      case 'quote':
        return (
          <>
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              rx={8}
              fill={passFill}
              stroke={passStroke}
              strokeWidth={passSw}
              strokeDasharray={passDash}
            />
            {!isCutout && safeStroke !== 'none' && (
              <path
                d={`M 8 ${height * 0.34} Q 8 ${height * 0.22} 12 ${height * 0.22} M 13 ${height * 0.34} Q 13 ${height * 0.22} 17 ${height * 0.22}`}
                fill="none"
                stroke={safeStroke}
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            )}
          </>
        );
      case 'curly-box': {
        const bw = Math.min(10, width * 0.16);
        const my = height / 2;
        return (
          <path
            d={`M ${bw} 0 Q ${bw * 0.45} 0 ${bw * 0.45} ${my * 0.5} Q ${bw * 0.45} ${my} 0 ${my} Q ${bw * 0.45} ${my} ${bw * 0.45} ${my * 1.5} Q ${bw * 0.45} ${height} ${bw} ${height} M ${width - bw} 0 Q ${width - bw * 0.45} 0 ${width - bw * 0.45} ${my * 0.5} Q ${width - bw * 0.45} ${my} ${width} ${my} Q ${width - bw * 0.45} ${my} ${width - bw * 0.45} ${my * 1.5} Q ${width - bw * 0.45} ${height} ${width - bw} ${height}`}
            fill="none"
            stroke={passStroke}
            strokeWidth={isCutout ? passSw : Math.max(1.8, passSw)}
            strokeDasharray={passDash}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      }
      case 'pill':
        return (
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={height / 2}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
          />
        );
      case 'rect':
        return (
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={0}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
          />
        );
      default:
        return (
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={8}
            fill={passFill}
            stroke={passStroke}
            strokeWidth={passSw}
            strokeDasharray={passDash}
            strokeLinecap={passCap}
          />
        );
    }
  };

  const renderPrimaryShape = () => (
    <>
      {renderShapePass('main')}
      {isDoubleLine && renderShapePass('cutout')}
    </>
  );

  return (
    <svg
      data-node-shape-svg={shape}
      data-hand-drawn={handDrawn ? 'true' : undefined}
      data-fill-pattern={fillPattern}
      data-line-style={lineStyle}
      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
      viewBox={`0 0 ${width} ${height}`}
      style={
        shadow
          ? {
              filter:
                'drop-shadow(0 6px 12px rgba(0,0,0,0.75)) drop-shadow(0 2px 5px rgba(56,189,248,0.22))',
            }
          : undefined
      }
      aria-hidden="true"
    >
      {(isPatternFill || isGradientFill || handDrawn) && (
        <defs>
          {isGradientFill && (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={hatchStroke} stopOpacity="0.34" />
              <stop offset="55%" stopColor={safeFill === 'none' ? hatchStroke : safeFill} stopOpacity={safeFill === 'none' ? '0.12' : '0.92'} />
              <stop offset="100%" stopColor={safeFill === 'none' ? hatchStroke : safeFill} stopOpacity={safeFill === 'none' ? '0.04' : '0.68'} />
            </linearGradient>
          )}
          {(fillPattern === 'diagonal' || fillPattern === 'hand-drawn') && (
            <pattern
              id={patId}
              width={fillPattern === 'hand-drawn' ? 8 : 7}
              height={fillPattern === 'hand-drawn' ? 8 : 7}
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(35)"
            >
              <rect width="100%" height="100%" fill={safeFill} />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                stroke={hatchStroke}
                strokeOpacity={0.55}
                strokeWidth={fillPattern === 'hand-drawn' ? 1.5 : 1.25}
              />
              {fillPattern === 'hand-drawn' && (
                <path
                  d="M 0 8 L 8 0"
                  stroke={hatchStroke}
                  strokeOpacity={0.35}
                  strokeWidth={1.0}
                />
              )}
            </pattern>
          )}
          {fillPattern === 'cross-grid' && (
            <pattern id={patId} width="8" height="8" patternUnits="userSpaceOnUse">
              <rect width="100%" height="100%" fill={safeFill} />
              <path
                d="M 8 0 L 0 0 0 8"
                fill="none"
                stroke={hatchStroke}
                strokeOpacity={0.42}
                strokeWidth={1}
              />
            </pattern>
          )}
          {fillPattern === 'dots' && (
            <pattern id={patId} width="7" height="7" patternUnits="userSpaceOnUse">
              <rect width="100%" height="100%" fill={safeFill} />
              <circle cx="3.5" cy="3.5" r="1.25" fill={hatchStroke} fillOpacity={0.48} />
            </pattern>
          )}
          {fillPattern === 'horizontal' && (
            <pattern id={patId} width="8" height="6" patternUnits="userSpaceOnUse">
              <rect width="100%" height="100%" fill={safeFill} />
              <line
                x1="0"
                y1="3"
                x2="8"
                y2="3"
                stroke={hatchStroke}
                strokeOpacity={0.42}
                strokeWidth={1.15}
              />
            </pattern>
          )}
          {handDrawn && (
            <filter id={sketchFilterId} x="-8%" y="-8%" width="116%" height="116%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.035"
                numOctaves="2"
                seed="3"
                result="noise"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="noise"
                scale="2.2"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          )}
        </defs>
      )}
      <g filter={handDrawn && shape !== 'none' ? `url(#${sketchFilterId})` : undefined}>
        {renderPrimaryShape()}
      </g>
    </svg>
  );
};

/**
 * SSOT miniature vector outline glyph for all 24 MindMapNodeShape values.
 * Shared across inspector trigger rows and 24-shape picker grids so every shape
 * is rendered with crisp geometry rather than fallback Unicode symbols.
 */
export const TopicShapeGlyph: React.FC<{
  shape: MindMapNodeShape;
  className?: string;
}> = ({ shape, className = 'w-6 h-3.5 shrink-0' }) => {
  const strokeProps = {
    stroke: 'currentColor',
    strokeWidth: 1.45,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
    fill: 'currentColor',
    fillOpacity: 0.14,
  };

  const renderGlyphBody = () => {
    switch (shape) {
      case 'rect':
        return <rect x="2" y="2" width="24" height="12" rx="0.5" {...strokeProps} />;
      case 'pill':
        return <rect x="2" y="2" width="24" height="12" rx="6" {...strokeProps} />;
      case 'underline':
        return (
          <>
            <line
              x1="7"
              y1="7.5"
              x2="21"
              y2="7.5"
              stroke="currentColor"
              strokeWidth={1.2}
              strokeOpacity={0.45}
              strokeLinecap="round"
            />
            <line
              x1="2.5"
              y1="12.5"
              x2="25.5"
              y2="12.5"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
            />
          </>
        );
      case 'none':
        return (
          <>
            <rect
              x="2"
              y="2"
              width="24"
              height="12"
              rx="2.5"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.1}
              strokeDasharray="2 2.4"
              strokeOpacity={0.4}
            />
            <line
              x1="8"
              y1="8"
              x2="20"
              y2="8"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
            />
          </>
        );
      case 'parallelogram':
        return <polygon points="6.5,2 26,2 21.5,14 2,14" {...strokeProps} />;
      case 'diamond':
        return <polygon points="14,1.5 26.5,8 14,14.5 1.5,8" {...strokeProps} />;
      case 'hexagon':
        return <polygon points="7,2 21,2 26.5,8 21,14 7,14 1.5,8" {...strokeProps} />;
      case 'ellipse':
        return <ellipse cx="14" cy="8" rx="12" ry="6" {...strokeProps} />;
      case 'cloud':
        return (
          <g transform="translate(2, 2)">
            <path d={buildCloudBoundaryPath(24, 12)} {...strokeProps} />
          </g>
        );
      case 'card':
        return (
          <>
            <rect x="2" y="2" width="24" height="12" rx="2.5" {...strokeProps} />
            <rect
              x="2"
              y="2"
              width="24"
              height="3.2"
              rx="1"
              fill="currentColor"
              fillOpacity={0.75}
            />
          </>
        );
      case 'database':
        return (
          <>
            <path
              d="M 4 4.5 V 11.8 C 4 13.3 8.5 14.3 14 14.3 C 19.5 14.3 24 13.3 24 11.8 V 4.5"
              {...strokeProps}
            />
            <ellipse cx="14" cy="4.5" rx="10" ry="2.4" {...strokeProps} />
          </>
        );
      case 'bracket':
        return (
          <path
            d="M 7.5 2 H 3 V 14 H 7.5 M 20.5 2 H 25 V 14 H 20.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'flag':
        return <polygon points="3,2 25.5,2 21,8 25.5,14 3,14" {...strokeProps} />;
      case 'arrow-right':
        return <polygon points="2.5,2 20.5,2 26,8 20.5,14 2.5,14" {...strokeProps} />;
      case 'trapezoid':
        return <polygon points="6.5,2 21.5,2 26,14 2,14" {...strokeProps} />;
      case 'double-rect':
        return (
          <>
            <rect x="2" y="2" width="24" height="12" rx="2" {...strokeProps} />
            <rect x="4.6" y="4.3" width="18.8" height="7.4" rx="1" fill="none" stroke="currentColor" strokeWidth={0.9} />
          </>
        );
      case 'octagon':
        return <polygon points="6,2 22,2 26,5.5 26,10.5 22,14 6,14 2,10.5 2,5.5" {...strokeProps} />;
      case 'bookmark':
        return <polygon points="4,1.5 24,1.5 24,14.5 14,10.5 4,14.5" {...strokeProps} />;
      case 'speech':
        return (
          <path
            d="M 5 2 H 23 Q 26 2 26 5 V 9.5 Q 26 12 23 12 H 12 L 7.5 15 L 8.5 12 H 5 Q 2 12 2 9.5 V 5 Q 2 2 5 2 Z"
            {...strokeProps}
          />
        );
      case 'folded-note':
        return (
          <>
            <polygon points="3,2 20.5,2 25,6.5 25,14 3,14" {...strokeProps} />
            <polyline points="20.5,2 20.5,6.5 25,6.5" fill="none" stroke="currentColor" strokeWidth={1.15} strokeLinejoin="round" />
          </>
        );
      case 'accent-left':
        return (
          <>
            <rect x="2" y="2" width="24" height="12" rx="2.5" {...strokeProps} />
            <rect x="2" y="2" width="4" height="12" rx="1.2" fill="currentColor" fillOpacity={0.85} />
          </>
        );
      case 'top-bracket':
        return (
          <path
            d="M 3 5.5 V 2 H 25 V 5.5 M 3 10.5 V 14 H 25 V 10.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'circle-badge':
        return (
          <>
            <rect x="2" y="2" width="24" height="12" rx="6" {...strokeProps} />
            <circle cx="7.5" cy="8" r="2.1" fill="currentColor" />
          </>
        );
      case 'star':
        return <polygon points="14,1.5 18.5,4.2 25,4.5 22,8 25,11.5 18.5,11.8 14,14.5 9.5,11.8 3,11.5 6,8 3,4.5 9.5,4.2" {...strokeProps} />;
      case 'heart':
        return <path d="M 14 14.2 C 7 11.8 3 9 3 5.5 C 3 3 5.5 1.8 8.5 1.8 C 11 1.8 12.8 3 14 4.5 C 15.2 3 17 1.8 19.5 1.8 C 22.5 1.8 25 3 25 5.5 C 25 9 21 11.8 14 14.2 Z" {...strokeProps} />;
      case 'shield':
        return <path d="M 14 1.5 L 24 4.2 V 9.2 C 24 12.2 19.5 13.8 14 14.8 C 8.5 13.8 4 12.2 4 9.2 V 4.2 Z" {...strokeProps} />;
      case 'document':
        return <path d="M 3 2 H 25 V 12 Q 19 15 14 12 T 3 12 Z" {...strokeProps} />;
      case 'multi-doc':
        return (
          <>
            <rect x="5" y="1" width="20" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth={1} opacity={0.6} />
            <path d="M 3 3.5 H 23 V 12.5 Q 18 15 13 12.5 T 3 12.5 Z" {...strokeProps} />
          </>
        );
      case 'waterdrop':
        return <path d="M 3 8 C 7 2.5 13 2 18.5 2 C 23 2 25.5 4.6 25.5 8 C 25.5 11.4 23 14 18.5 14 C 13 14 7 13.5 3 8 Z" {...strokeProps} />;
      case 'quote':
        return (
          <>
            <rect x="2" y="2" width="24" height="12" rx="3" {...strokeProps} />
            <path d="M 6.5 6.5 Q 6.5 4.8 8.2 4.8 M 9.5 6.5 Q 9.5 4.8 11.2 4.8" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
          </>
        );
      case 'curly-box':
        return (
          <path
            d="M 8 2 Q 5 2 5 5 Q 5 8 2.5 8 Q 5 8 5 11 Q 5 14 8 14 M 20 2 Q 23 2 23 5 Q 23 8 25.5 8 Q 23 8 23 11 Q 23 14 20 14"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        );
      case 'rounded':
      default:
        return <rect x="2" y="2" width="24" height="12" rx="3.5" {...strokeProps} />;
    }
  };

  return (
    <svg
      viewBox="0 0 28 16"
      data-shape-glyph={shape}
      className={className}
      aria-hidden="true"
    >
      {renderGlyphBody()}
    </svg>
  );
};

/**
 * Vector glyph representing a heterogeneous multi-selection with mixed node shapes.
 */
export const MixedShapeGlyph: React.FC<{ className?: string }> = ({
  className = 'w-6 h-3.5 shrink-0',
}) => (
  <svg
    viewBox="0 0 28 16"
    data-shape-glyph="mixed"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="2"
      y="2"
      width="14"
      height="9.5"
      rx="2.5"
      fill="currentColor"
      fillOpacity={0.14}
      stroke="currentColor"
      strokeWidth={1.35}
    />
    <polygon
      points="19,4 26.5,9.2 19,14.5 11.5,9.2"
      fill="currentColor"
      fillOpacity={0.2}
      stroke="currentColor"
      strokeWidth={1.35}
      strokeLinejoin="round"
    />
  </svg>
);
