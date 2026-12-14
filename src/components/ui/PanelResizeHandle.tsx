import React from 'react';

interface PanelResizeHandleProps {
  isDragging: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  orientation?: 'vertical' | 'horizontal';
  positionMode?: 'flow' | 'overlay';
  ariaLabel?: string;
  testId?: string;
  style?: React.CSSProperties;
  className?: string;
}

/**
 * 零占位隐形伸缩分隔手柄：
 * - 静态占据 0px 布局宽/高，不破坏“无框景深”洁净边界与总宽/高 100% 守恒；
 * - 跨骑分界线提供宽容拖拽热区，悬停与拖拽时柔和点亮 2px 蓝色天光导引线；
 * - 支持双击恢复默认比例与键盘方向键无障碍微调。
 */
export const PanelResizeHandle: React.FC<PanelResizeHandleProps> = ({
  isDragging,
  onPointerDown,
  onDoubleClick,
  onKeyDown,
  orientation = 'vertical',
  positionMode = 'flow',
  ariaLabel,
  testId,
  style,
  className = '',
}) => {
  const isHorizontal = orientation === 'horizontal';
  const posClass = positionMode === 'overlay' ? 'absolute' : 'relative';
  return (
    <div
      role="separator"
      data-testid={testId}
      aria-orientation={orientation}
      aria-label={ariaLabel ?? (isHorizontal ? '调整上下栏高度' : '调整面板宽度')}
      tabIndex={0}
      style={style}
      title={isHorizontal ? '拖动调整上下高度 · 双击恢复等高' : '拖动调整宽度 · 双击恢复默认'}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      className={`${posClass} z-30 shrink-0 select-none focus-visible:outline-none group ${
        isHorizontal ? 'h-0 w-full' : 'w-0 h-full'
      } ${className}`}
    >
      <div
        className={`absolute flex items-center justify-center ${
          isHorizontal
            ? 'inset-x-0 -top-gutter-off h-gutter-hit cursor-row-resize'
            : 'inset-y-0 -left-gutter-off w-gutter-hit cursor-col-resize'
        }`}
      >
        <div
          className={`rounded-full transition-colors duration-150 ${
            isHorizontal ? 'w-full h-0.5' : 'h-full w-0.5'
          } ${
            isDragging
              ? 'bg-brand-hover'
              : 'bg-transparent group-hover:bg-brand-hover/55 group-focus-visible:bg-brand-hover/75'
          }`}
        />
      </div>
    </div>
  );
};
