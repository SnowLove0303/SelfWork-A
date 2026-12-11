import React, { useState, useEffect, useCallback } from 'react';
import { ModuleId } from '../types/workbench.ts';
import { MODULES, BrandLogo, MODULE_ACCENTS } from './Sidebar.tsx';

interface TitlebarProps {
  activeModule: ModuleId;
}

export const Titlebar: React.FC<TitlebarProps> = ({ activeModule }) => {
  const currentMod = MODULES.find((m) => m.id === activeModule) || MODULES[0];
  const [isMaximized, setIsMaximized] = useState<boolean>(false);

  // 初始化与窗口尺寸变更时同步最大化物理状态
  useEffect(() => {
    let isMounted = true;
    const syncMaximizedState = async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const max = await invoke<boolean>('window_is_maximized');
        if (isMounted) setIsMaximized(max);
      } catch (_e) {
        // Web 预览环境静默降级
      }
    };

    syncMaximizedState();
    window.addEventListener('resize', syncMaximizedState);
    return () => {
      isMounted = false;
      window.removeEventListener('resize', syncMaximizedState);
    };
  }, []);

  // 窗口操作封装 (优先调用 Rust 微内核指令，降级调用 Tauri API)
  const handleMinimize = useCallback(async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('window_minimize');
    } catch (_e) {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().minimize();
      } catch (_err) {
        console.log('[Web Fallback] Window minimize requested');
      }
    }
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const newMax = await invoke<boolean>('window_toggle_maximize');
      setIsMaximized(newMax);
    } catch (_e) {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().toggleMaximize();
        const max = await getCurrentWindow().isMaximized();
        setIsMaximized(max);
      } catch (_err) {
        console.log('[Web Fallback] Window toggle maximize requested');
      }
    }
  }, []);

  const handleClose = useCallback(async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('window_close');
    } catch (_e) {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        await getCurrentWindow().close();
      } catch (_err) {
        console.log('[Web Fallback] Window close requested');
      }
    }
  }, []);

  return (
    <div
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
      className="flex h-9 w-full items-center justify-between bg-canvas-chrome vk-header-bar vk-seam-b pl-3 pr-0 select-none box-border cursor-default z-50 shrink-0"
    >
      {/* 左侧：品牌标识与当前模块路径（清爽无衬线，带模块语义色指示点） */}
      <div className="flex items-center gap-2 min-w-0 shrink-0 pointer-events-none">
        <BrandLogo size={20} />
        <span className="text-ui-md font-semibold text-fg-primary tracking-wide whitespace-nowrap">
          玄枢
        </span>
        <span className="text-ui-xs text-fg-subtle select-none">/</span>
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${MODULE_ACCENTS[currentMod.id].dot}`} />
        <span className="text-ui-sm font-medium text-fg-secondary whitespace-nowrap">
          {currentMod.name}
        </span>
      </div>

      {/* 中间：全域原生窗口拖拽抓手 */}
      <div data-tauri-drag-region className="flex-1 h-full min-w-count-min cursor-default" />

      {/* 右侧：Xmind Win32 比例原生窗口控制键 (44px 宽，贴边无外框噪点) */}
      <div className="flex items-stretch h-full shrink-0" data-tauri-no-drag="true">
        <button
          type="button"
          data-tauri-no-drag="true"
          onClick={handleMinimize}
          title="最小化"
          aria-label="最小化"
          className="flex h-full w-11 items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover active:bg-mist-active transition-colors"
        >
          <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
            <path d="M2 6h8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>

        <button
          type="button"
          data-tauri-no-drag="true"
          onClick={handleToggleMaximize}
          title={isMaximized ? '向下还原' : '最大化'}
          aria-label={isMaximized ? '向下还原' : '最大化'}
          className="flex h-full w-11 items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover active:bg-mist-active transition-colors"
        >
          {isMaximized ? (
            <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
              <rect x="3.5" y="2" width="6.5" height="6.5" rx="0.8" stroke="currentColor" strokeWidth="1.1" />
              <path d="M2 4.5v5a0.8 0.8 0 0 0 0.8 0.8h5" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
          ) : (
            <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
              <rect x="2" y="2" width="8" height="8" rx="0.8" stroke="currentColor" strokeWidth="1.15" />
            </svg>
          )}
        </button>

        <button
          type="button"
          data-tauri-no-drag="true"
          onClick={handleClose}
          title="关闭"
          aria-label="关闭"
          className="flex h-full w-11 items-center justify-center text-fg-secondary hover:text-fg-on-brand hover:bg-intent-danger-solid active:bg-intent-danger-solid-hover transition-colors"
        >
          <svg className="w-3 h-3" viewBox="0 0 12 12" fill="none">
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
};
