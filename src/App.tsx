import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Titlebar } from './components/Titlebar.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { SlotContainer } from './components/SlotContainer.tsx';
import { PanelResizeHandle } from './components/ui/PanelResizeHandle.tsx';
import { useResizablePanel } from './hooks/useResizablePanel.ts';
import { ModuleId, WorkbenchKernelStatus } from './types/workbench.ts';
import {
  AppearanceSettings,
  DEFAULT_APPEARANCE_SETTINGS,
} from './types/settings.ts';
import {
  loadAppearanceSettings,
  SETTINGS_STORAGE_KEY,
} from './services/db.ts';

// 动态兼容 Tauri 与 Web 预览环境
async function pingTauriKernel(): Promise<WorkbenchKernelStatus> {
  const t0 = performance.now();
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const res = await invoke<{
      status: string;
      version: string;
      server_time_ms: number;
      os_family: string;
      arch: string;
    }>('workbench_ping', { client_time_ms: Date.now() });

    const latency = Math.round(performance.now() - t0);
    return {
      status: 'ready',
      version: res.version,
      osFamily: res.os_family,
      arch: res.arch,
      latencyMs: latency,
      serverTime: res.server_time_ms,
    };
  } catch (_err) {
    const latency = Math.round(performance.now() - t0);
    return {
      status: 'fallback_web',
      version: '0.1.0-web',
      osFamily: 'Browser',
      arch: 'wasm/web',
      latencyMs: latency,
      serverTime: Date.now(),
    };
  }
}

export default function App(): React.JSX.Element {
  const [activeModule, setActiveModule] = useState<ModuleId>('launcher');
  // 视口感知初始态：若窗口宽度小于 1080px 则默认收起侧栏，释放主舞台视野
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 1080
  );
  const [_kernelStatus, setKernelStatus] = useState<WorkbenchKernelStatus>({
    status: 'connecting',
    version: '...',
    osFamily: '...',
    arch: '...',
    latencyMs: 0,
    serverTime: 0,
  });

  // 监听窗口尺寸动态变化，跨越 1080px 临界阈值时自动平滑联动侧栏
  useEffect(() => {
    let prevWidth = window.innerWidth;
    const handleResize = () => {
      const curWidth = window.innerWidth;
      if (curWidth < 1080 && prevWidth >= 1080) {
        setSidebarCollapsed(true);
      } else if (curWidth >= 1200 && prevWidth < 1080) {
        setSidebarCollapsed(false);
      }
      prevWidth = curWidth;
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // 外观与背景设置：初始化尝试从本地同步缓存瞬时恢复
  const [appearanceSettings, setAppearanceSettings] =
    useState<AppearanceSettings>(() => {
      try {
        const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (saved) {
          return { ...DEFAULT_APPEARANCE_SETTINGS, ...JSON.parse(saved) };
        }
      } catch (_e) {
        // 本地读取异常则降级为默认值
      }
      return DEFAULT_APPEARANCE_SETTINGS;
    });

  // 挂载时通过 SQLite 数据库权威水合外观配置
  useEffect(() => {
    let isMounted = true;
    loadAppearanceSettings().then((loaded) => {
      if (isMounted) {
        setAppearanceSettings(loaded);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const refreshKernel = useCallback(() => {
    pingTauriKernel().then(setKernelStatus);
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => !prev);
  }, []);

  const workspaceContainerRef = useRef<HTMLDivElement>(null);
  const workspaceSidebarResize = useResizablePanel({
    id: 'workspace-sidebar',
    defaultWidth: 162,
    minWidth: 128,
    maxWidth: 248,
    containerRef: workspaceContainerRef,
    minRemainingWidth: 680,
    direction: 'right',
    disabled: sidebarCollapsed,
  });

  useEffect(() => {
    refreshKernel();
    const timer = setInterval(refreshKernel, 15000);
    return () => clearInterval(timer);
  }, [refreshKernel]);

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-canvas-chrome text-fg-primary antialiased font-sans select-none min-w-0 box-border">
      {/* 贯穿全窗体的静谧石墨顶栏 (Xmind Chrome #121416) */}
      <Titlebar activeModule={activeModule} />

      {/* 主体工作区容器 (导航侧栏 + 隐形伸缩手柄 + 无缝贴边主舞台，总宽度恒等于 100%) */}
      <div
        ref={workspaceContainerRef}
        className="relative flex flex-1 overflow-hidden min-w-0 bg-canvas-default"
      >
        {/* 当 scope === 'window' 且有自定义壁纸时，在视口渲染底层全景壁纸与防眩遮罩 */}
        {appearanceSettings.scope === 'window' &&
          appearanceSettings.type !== 'fluid' &&
          appearanceSettings.imageUrl && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
              <img
                src={appearanceSettings.imageUrl}
                alt="全视口背景"
                className="h-full w-full object-cover"
              />
              <div
                style={{
                  backgroundColor: `rgba(18, 20, 22, ${appearanceSettings.overlayDarkness})`,
                }}
                className="absolute inset-0 transition-colors duration-150"
              />
            </div>
          )}

        {/* 侧边功能导航栏 */}
        <Sidebar
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          width={workspaceSidebarResize.width}
          isResizing={workspaceSidebarResize.isDragging}
        />

        {!sidebarCollapsed && (
          <PanelResizeHandle
            isDragging={workspaceSidebarResize.isDragging}
            onPointerDown={workspaceSidebarResize.handlePointerDown}
            onDoubleClick={workspaceSidebarResize.resetWidth}
            onKeyDown={workspaceSidebarResize.handleKeyDown}
            ariaLabel="调整工作区导航栏宽度"
          />
        )}

        {/* 模块插槽画布 */}
        <div className="relative z-10 flex flex-1 flex-col overflow-hidden min-w-0">
          <SlotContainer
            activeModule={activeModule}
            settings={appearanceSettings}
          />
        </div>
      </div>
    </div>
  );
}
