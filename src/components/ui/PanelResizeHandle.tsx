import React from 'react';

interface PanelResizeHandleProps {
  isDragging: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * 零占位隐形伸缩分隔手柄：
 * - 静态占据 0px 布局宽度，不破坏“无框景深”洁净边界与总宽 100% 守恒；
 * - 跨骑分界线提供 7px 宽容拖拽热区，悬停与拖拽时柔和点亮 2px 蓝色天光导引线；
 * - 支持双击恢复默认宽度与键盘左右方向键无障碍微调。
 */
export const PanelResizeHandle: React.FC<PanelResizeHandleProps> = ({
  isDragging,
  onPointerDown,
  onDoubleClick,
  onKeyDown,
  ariaLabel = '调整面板宽度',
  className = '',
}) => {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      tabIndex={0}
      title="拖动调整宽度 · 双击恢复默认"
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      className={`relative z-30 w-0 shrink-0 select-none focus-visible:outline-none group ${className}`}
    >
      <div className="absolute inset-y-0 -left-gutter-off w-gutter-hit cursor-col-resize flex items-center justify-center">
        <div
          className={`h-full w-0.5 rounded-full transition-colors duration-150 ${
            isDragging
              ? 'bg-brand-hover'
              : 'bg-transparent group-hover:bg-brand-hover/55 group-focus-visible:bg-brand-hover/75'
          }`}
        />
      </div>
    </div>
  );
};
