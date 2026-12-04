import React, { useState, useEffect, useCallback, useRef } from 'react';

const LAYOUT_STORAGE_KEY = 'sw_workbench_panel_layout_v1';

type LayoutMap = Record<string, number>;

function readStoredLayout(): LayoutMap {
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as LayoutMap) : {};
  } catch {
    return {};
  }
}

function persistPanelMetric(id: string, value: number): void {
  try {
    const current = readStoredLayout();
    current[id] = Math.round(value * 100) / 100;
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // 忽略隐私模式或配额异常
  }
}

function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, val));
}

/**
 * 监听容器宽度的轻量复用 Hook，保证所有分栏伸缩均在“总宽度严格守恒”前提下执行。
 */
export function useElementWidth(
  ref: React.RefObject<HTMLElement | null>,
  enabled = true
): number {
  const [width, setWidth] = useState<number>(0);

  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;

    const update = () => {
      setWidth(el.getBoundingClientRect().width);
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          setWidth(entry.contentRect.width);
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [ref, enabled]);

  return width;
}

export interface UseResizablePanelOptions {
  /** 面板唯一持久化标识 */
  id: string;
  /** 默认宽度 (px) */
  defaultWidth: number;
  /** 允许收缩的最小宽度 (px) */
  minWidth: number;
  /** 允许拉伸的静态最大宽度 (px) */
  maxWidth: number;
  /** 父容器引用，用于动态计算总宽守恒上限 */
  containerRef: React.RefObject<HTMLElement | null>;
  /** 为同级主舞台及其他兄弟栏位保留的最小安全宽度 (px) */
  minRemainingWidth: number;
  /** 拖拽句柄所在方向：'right' 表示左侧栏向右拉宽，'left' 表示右侧抽屉向左拉宽 */
  direction?: 'right' | 'left';
  /** 折叠或隐藏时禁用拖拽 */
  disabled?: boolean;
}

export interface UseResizablePanelResult {
  /** 经总宽守恒动态夹紧后的实际渲染宽度 (px) */
  width: number;
  /** 是否正处于拖拽态（可用于关闭 CSS width 过渡避免延迟） */
  isDragging: boolean;
  /** 绑定至 PanelResizeHandle 的指针按下事件 */
  handlePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  /** 键盘左右方向键微调 / Home 重置 */
  handleKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  /** 双击恢复默认舒适宽度 */
  resetWidth: () => void;
}

export function useResizablePanel({
  id,
  defaultWidth,
  minWidth,
  maxWidth,
  containerRef,
  minRemainingWidth,
  direction = 'right',
  disabled = false,
}: UseResizablePanelOptions): UseResizablePanelResult {
  const [storedWidth, setStoredWidth] = useState<number>(() => {
    const saved = readStoredLayout()[id];
    if (typeof saved === 'number' && Number.isFinite(saved)) {
      return clamp(saved, minWidth, maxWidth);
    }
    return defaultWidth;
  });
  const [isDragging, setIsDragging] = useState(false);

  const containerWidth = useElementWidth(containerRef, !disabled);
  const dynamicMax =
    containerWidth > 0
      ? Math.max(minWidth, Math.min(maxWidth, Math.floor(containerWidth - minRemainingWidth)))
      : maxWidth;

  const effectiveWidth = clamp(storedWidth, minWidth, dynamicMax);

  const latestWidthRef = useRef(effectiveWidth);
  latestWidthRef.current = effectiveWidth;

  const dynamicMaxRef = useRef(dynamicMax);
  dynamicMaxRef.current = dynamicMax;

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const liveContainerWidth = containerRef.current?.getBoundingClientRect().width ?? 0;
      const liveMax =
        liveContainerWidth > 0
          ? Math.max(minWidth, Math.min(maxWidth, Math.floor(liveContainerWidth - minRemainingWidth)))
          : dynamicMaxRef.current;

      const startX = e.clientX;
      const startWidth = latestWidthRef.current;
      let currentVal = startWidth;

      setIsDragging(true);
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onPointerMove = (moveEvent: PointerEvent) => {
        const delta =
          direction === 'right' ? moveEvent.clientX - startX : startX - moveEvent.clientX;
        currentVal = Math.round(clamp(startWidth + delta, minWidth, liveMax));
        setStoredWidth(currentVal);
      };

      const finish = () => {
        setIsDragging(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        persistPanelMetric(id, currentVal);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [containerRef, disabled, direction, id, maxWidth, minRemainingWidth, minWidth]
  );

  const resetWidth = useCallback(() => {
    if (disabled) return;
    const target = clamp(defaultWidth, minWidth, dynamicMaxRef.current);
    setStoredWidth(target);
    persistPanelMetric(id, target);
  }, [defaultWidth, disabled, id, minWidth]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (disabled) return;
      const step = e.shiftKey ? 32 : 16;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const sign =
          (e.key === 'ArrowRight' ? 1 : -1) * (direction === 'right' ? 1 : -1);
        const next = Math.round(
          clamp(latestWidthRef.current + sign * step, minWidth, dynamicMaxRef.current)
        );
        setStoredWidth(next);
        persistPanelMetric(id, next);
      } else if (e.key === 'Home' || e.key === 'Enter') {
        e.preventDefault();
        resetWidth();
      }
    },
    [direction, disabled, id, minWidth, resetWidth]
  );

  return {
    width: effectiveWidth,
    isDragging,
    handlePointerDown,
    handleKeyDown,
    resetWidth,
  };
}

export interface UseResizableSplitRatioOptions {
  /** 分栏比例持久化标识 */
  id: string;
  /** 左侧默认百分比 (0..100) */
  defaultRatio: number;
  /** 静态最小百分比 */
  minRatio: number;
  /** 静态最大百分比 */
  maxRatio: number;
  /** 左侧绝对最小像素宽度 */
  minLeftPx: number;
  /** 右侧绝对最小像素宽度 */
  minRightPx: number;
  /** 双栏父容器引用 */
  containerRef: React.RefObject<HTMLElement | null>;
}

export interface UseResizableSplitRatioResult {
  /** 经容器像素下限夹紧后的左侧百分比 (左侧占 ratio%，右侧 flex-1 占 100-ratio%，恒等于 100%) */
  ratio: number;
  isDragging: boolean;
  handlePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  handleKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  resetRatio: () => void;
}

export function useResizableSplitRatio({
  id,
  defaultRatio,
  minRatio,
  maxRatio,
  minLeftPx,
  minRightPx,
  containerRef,
}: UseResizableSplitRatioOptions): UseResizableSplitRatioResult {
  const [storedRatio, setStoredRatio] = useState<number>(() => {
    const saved = readStoredLayout()[id];
    if (typeof saved === 'number' && Number.isFinite(saved)) {
      return clamp(saved, minRatio, maxRatio);
    }
    return defaultRatio;
  });
  const [isDragging, setIsDragging] = useState(false);

  const containerWidth = useElementWidth(containerRef);
  const dynamicMin =
    containerWidth > 0 ? Math.max(minRatio, (minLeftPx / containerWidth) * 100) : minRatio;
  const dynamicMax =
    containerWidth > 0
      ? Math.min(maxRatio, 100 - (minRightPx / containerWidth) * 100)
      : maxRatio;

  const effectiveRatio =
    dynamicMax >= dynamicMin
      ? clamp(storedRatio, dynamicMin, dynamicMax)
      : defaultRatio;

  const latestRatioRef = useRef(effectiveRatio);
  latestRatioRef.current = effectiveRatio;

  const boundsRef = useRef({ min: dynamicMin, max: dynamicMax, width: containerWidth });
  boundsRef.current = { min: dynamicMin, max: dynamicMax, width: containerWidth };

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const widthNow = containerRef.current?.getBoundingClientRect().width || boundsRef.current.width;
      if (!widthNow || widthNow <= 0) return;

      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startRatio = latestRatioRef.current;
      let currentVal = startRatio;

      setIsDragging(true);
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onPointerMove = (moveEvent: PointerEvent) => {
        const deltaPct = ((moveEvent.clientX - startX) / widthNow) * 100;
        const { min, max } = boundsRef.current;
        currentVal = Math.round(clamp(startRatio + deltaPct, min, max) * 10) / 10;
        setStoredRatio(currentVal);
      };

      const finish = () => {
        setIsDragging(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        persistPanelMetric(id, currentVal);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [containerRef, id]
  );

  const resetRatio = useCallback(() => {
    const { min, max } = boundsRef.current;
    const target = max >= min ? clamp(defaultRatio, min, max) : defaultRatio;
    setStoredRatio(target);
    persistPanelMetric(id, target);
  }, [defaultRatio, id]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 5 : 2;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const { min, max } = boundsRef.current;
        const delta = e.key === 'ArrowRight' ? step : -step;
        const next = Math.round(clamp(latestRatioRef.current + delta, min, max) * 10) / 10;
        setStoredRatio(next);
        persistPanelMetric(id, next);
      } else if (e.key === 'Home' || e.key === 'Enter') {
        e.preventDefault();
        resetRatio();
      }
    },
    [id, resetRatio]
  );

  return {
    ratio: effectiveRatio,
    isDragging,
    handlePointerDown,
    handleKeyDown,
    resetRatio,
  };
}
