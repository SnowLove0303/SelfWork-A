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
    lineStyle === 'dash-dot-dot'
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
  const sketchFilterId = `mm-sketch-${safeId}`;
  const effectiveFill =
    fillPattern === 'diagonal' || fillPattern === 'hand-drawn' ? `url(#${patId})` : safeFill;

  const renderPrimaryShape = () => {
    switch (shape) {
      case 'underline':
        if (safeStroke === 'none') return null;
        return (
          <path
            d={handDrawn ? `M 0 ${height - 1} Q ${width / 2} ${height + 1.4} ${width} ${height - 1.2}` : `M 0 ${height - 1} L ${width} ${height - 1}`}
            fill="none"
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={lineStyle === 'dotted' || !dash ? 'round' : 'butt'}
          />
        );
      case 'none':
        return null;
      case 'diamond':
        return (
          <polygon
            points={`${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
            strokeLinejoin="round"
          />
        );
      case 'parallelogram':
        return (
          <polygon
            points={`12,0 ${width},0 ${Math.max(12, width - 12)},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
            strokeLinejoin="round"
          />
        );
      case 'hexagon':
        return (
          <polygon
            points={`12,0 ${Math.max(12, width - 12)},0 ${width},${height / 2} ${Math.max(12, width - 12)},${height} 12,${height} 0,${height / 2}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
            strokeLinejoin="round"
          />
        );
      case 'trapezoid':
        return (
          <polygon
            points={`10,0 ${Math.max(10, width - 10)},0 ${width},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
            strokeLinejoin="round"
          />
        );
      case 'arrow-right':
        return (
          <polygon
            points={`0,0 ${Math.max(12, width - 12)},0 ${width},${height / 2} ${Math.max(12, width - 12)},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
            strokeLinejoin="round"
          />
        );
      case 'flag':
        return (
          <polygon
            points={`0,0 ${width},0 ${Math.max(10, width - 10)},${height / 2} ${width},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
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
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
          />
        );
      case 'cloud':
        return (
          <path
            d={buildCloudBoundaryPath(width, height)}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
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
              fill={effectiveFill}
              stroke={safeStroke}
              strokeWidth={effectiveStrokeWidth}
              strokeDasharray={dash}
              strokeLinecap={strokeCap}
            />
            {safeStroke !== 'none' && (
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
              fill={effectiveFill}
              stroke={safeStroke}
              strokeWidth={effectiveStrokeWidth}
              strokeDasharray={dash}
              strokeLinecap={strokeCap}
            />
            <ellipse
              cx={width / 2}
              cy={5}
              rx={width / 2}
              ry={4.5}
              fill={effectiveFill}
              stroke={safeStroke}
              strokeWidth={effectiveStrokeWidth}
            />
          </>
        );
      case 'bracket':
        if (safeStroke === 'none') return null;
        return (
          <path
            d={`M 10 0 L 0 0 L 0 ${height} L 10 ${height} M ${width - 10} 0 L ${width} 0 L ${width} ${height} L ${width - 10} ${height}`}
            fill="none"
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={lineStyle === 'dotted' || !dash ? 'round' : 'butt'}
          />
        );
      case 'pill':
        return (
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={height / 2}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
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
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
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
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={effectiveStrokeWidth}
            strokeDasharray={dash}
            strokeLinecap={strokeCap}
          />
        );
    }
  };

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
      {(fillPattern === 'diagonal' || fillPattern === 'hand-drawn' || handDrawn) && (
        <defs>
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
