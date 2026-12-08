import React from 'react';
import type { MindMapFillPattern, MindMapNodeShape } from '../../types/mindmap.ts';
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

export function usesSvgNodeShell(shape: MindMapNodeShape, handDrawn?: boolean, fillPattern?: MindMapFillPattern): boolean {
  return (
    SVG_SHAPES.has(shape) ||
    Boolean(handDrawn) ||
    (Boolean(fillPattern) && fillPattern !== 'solid')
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
  dash?: string;
  handDrawn?: boolean;
  fillPattern?: MindMapFillPattern;
}

function buildHandDrawnRectPath(w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 4, h / 4);
  return [
    `M ${rr} 0.8`,
    `Q ${w * 0.5} -0.7 ${w - rr} 1.1`,
    `Q ${w + 0.6} ${h * 0.5} ${w - rr} ${h - 0.9}`,
    `Q ${w * 0.5} ${h + 0.8} ${rr} ${h - 1.0}`,
    `Q -0.7 ${h * 0.5} ${rr} 0.8 Z`,
  ].join(' ');
}

export const NodeShapeSvg: React.FC<NodeShapeSvgProps> = ({
  nodeId,
  shape,
  width,
  height,
  fill,
  stroke,
  strokeWidth,
  dash,
  handDrawn = false,
  fillPattern = 'solid',
}) => {
  const safeFill = fill === 'transparent' ? 'rgba(15,23,42,0.55)' : fill;
  const safeStroke = stroke === 'transparent' ? 'rgba(255,255,255,0.22)' : stroke;
  const patId = `mm-pat-${nodeId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const effectiveFill =
    fillPattern === 'diagonal' || fillPattern === 'hand-drawn' ? `url(#${patId})` : safeFill;

  const renderPrimaryShape = () => {
    switch (shape) {
      case 'underline':
        return (
          <path
            d={handDrawn ? `M 0 ${height - 1} Q ${width / 2} ${height + 1.4} ${width} ${height - 1.2}` : `M 0 ${height - 1} L ${width} ${height - 1}`}
            fill="none"
            stroke={safeStroke}
            strokeWidth={Math.max(2, strokeWidth)}
            strokeDasharray={dash}
            strokeLinecap="round"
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
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      case 'parallelogram':
        return (
          <polygon
            points={`12,0 ${width},0 ${Math.max(12, width - 12)},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      case 'hexagon':
        return (
          <polygon
            points={`12,0 ${Math.max(12, width - 12)},0 ${width},${height / 2} ${Math.max(12, width - 12)},${height} 12,${height} 0,${height / 2}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      case 'trapezoid':
        return (
          <polygon
            points={`10,0 ${Math.max(10, width - 10)},0 ${width},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      case 'arrow-right':
        return (
          <polygon
            points={`0,0 ${Math.max(12, width - 12)},0 ${width},${height / 2} ${Math.max(12, width - 12)},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      case 'flag':
        return (
          <polygon
            points={`0,0 ${width},0 ${Math.max(10, width - 10)},${height / 2} ${width},${height} 0,${height}`}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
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
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
          />
        );
      case 'cloud':
        return (
          <path
            d={buildCloudBoundaryPath(width, height)}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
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
              strokeWidth={strokeWidth}
              strokeDasharray={dash}
            />
            <rect x={0} y={0} width={width} height={4} rx={2} fill={safeStroke} />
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
              strokeWidth={strokeWidth}
              strokeDasharray={dash}
            />
            <ellipse
              cx={width / 2}
              cy={5}
              rx={width / 2}
              ry={4.5}
              fill={effectiveFill}
              stroke={safeStroke}
              strokeWidth={strokeWidth}
            />
          </>
        );
      case 'bracket':
        return (
          <path
            d={`M 10 0 L 0 0 L 0 ${height} L 10 ${height} M ${width - 10} 0 L ${width} 0 L ${width} ${height} L ${width - 10} ${height}`}
            fill="none"
            stroke={safeStroke}
            strokeWidth={Math.max(1.8, strokeWidth)}
            strokeLinecap="round"
          />
        );
      case 'pill':
        return handDrawn ? (
          <path
            d={buildHandDrawnRectPath(width, height, height / 2)}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
          />
        ) : (
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={height / 2}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
          />
        );
      case 'rect':
        return handDrawn ? (
          <path
            d={buildHandDrawnRectPath(width, height, 1)}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
          />
        ) : (
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={0}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
          />
        );
      default:
        return handDrawn ? (
          <path
            d={buildHandDrawnRectPath(width, height, 8)}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
          />
        ) : (
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            rx={8}
            fill={effectiveFill}
            stroke={safeStroke}
            strokeWidth={strokeWidth}
            strokeDasharray={dash}
          />
        );
    }
  };

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      {(fillPattern === 'diagonal' || fillPattern === 'hand-drawn') && (
        <defs>
          <pattern
            id={patId}
            width={fillPattern === 'hand-drawn' ? 8 : 6}
            height={fillPattern === 'hand-drawn' ? 8 : 6}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <rect width="100%" height="100%" fill={safeFill} />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="8"
              stroke={safeStroke}
              strokeOpacity={0.28}
              strokeWidth={fillPattern === 'hand-drawn' ? 1.4 : 1}
            />
          </pattern>
        </defs>
      )}
      {renderPrimaryShape()}
      {handDrawn && shape !== 'none' && shape !== 'underline' && (
        <path
          d={buildHandDrawnRectPath(width, height, shape === 'pill' ? height / 2 : shape === 'rect' ? 1 : 8)}
          fill="none"
          stroke={safeStroke}
          strokeOpacity={0.35}
          strokeWidth={Math.max(1, strokeWidth * 0.7)}
          transform="translate(1.2, 1.1)"
        />
      )}
    </svg>
  );
};
