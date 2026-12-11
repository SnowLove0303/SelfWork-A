import React, { useState, useEffect, useCallback, useRef } from 'react';
import packageJson from '../package.json';
import { Titlebar } from './components/Titlebar.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { SlotContainer } from './components/SlotContainer.tsx';
import { SettingsModal } from './components/settings/SettingsModal.tsx';
import {
  OPEN_SETTINGS_EVENT,
  SETTINGS_NAV_SECTIONS,
  resolveSettingsSectionId,
  type SettingsSectionId,
} from './components/settings/settingsCatalog.ts';
import { AmbientBackdrop } from './components/ui/AmbientBackdrop.tsx';
import { PanelResizeHandle } from './components/ui/PanelResizeHandle.tsx';
import { useResizablePanel } from './hooks/useResizablePanel.ts';
import { ModuleId, WorkbenchKernelStatus } from './types/workbench.ts';
import {
  AppearanceSettings,
  DEFAULT_APPEARANCE_SETTINGS,
} from './types/settings.ts';
import {
  clearWorkbenchLocalStorageCache,
  getDatabaseStorageOverview,
  getLocalApiStatus,
  loadAppearanceSettings,
  saveAppearanceSettings,
  SETTINGS_STORAGE_KEY,
  WORKBENCH_DB_RELOADED_EVENT,
} from './services/db.ts';
import {
  normalizeAppearanceSettings,
  resolveBackdropSurfaceVars,
  resolveEffectiveTheme,
} from './utils/appearanceEngine.ts';
import {
  SEND_TO_COMPARE_EVENT,
  type SendToCompareDetail,
} from './services/compareSyncBridge.ts';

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
      version: `${packageJson.version}-web`,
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
  const [kernelStatus, setKernelStatus] = useState<WorkbenchKernelStatus>({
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

  // 外观与背景设置：初始化尝试从本地同步缓存瞬时恢复并经 L2 引擎归一化
  const [appearanceSettings, setAppearanceSettings] =
    useState<AppearanceSettings>(() => {
      try {
        const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (saved) {
          return normalizeAppearanceSettings(JSON.parse(saved));
        }
      } catch (_e) {
        // 本地读取异常则降级为默认值
      }
      return { ...DEFAULT_APPEARANCE_SETTINGS };
    });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('appearance');
  const [localApiRunning, setLocalApiRunning] = useState(false);
  const [pendingGraphGenSeq, setPendingGraphGenSeq] = useState(0);
  const [dbEpoch, setDbEpoch] = useState(0);
  const nextGraphGenSeqRef = useRef(0);
  const [pendingComparePayload, setPendingComparePayload] = useState<{
    seq: number;
    detail: SendToCompareDetail;
  } | null>(null);
  const nextCompareSeqRef = useRef(0);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => setSystemPrefersDark(ev.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleOpenSettings = useCallback((section?: SettingsSectionId) => {
    if (section) {
      const resolved = resolveSettingsSectionId(section, SETTINGS_NAV_SECTIONS);
      if (resolved) setSettingsSection(resolved);
    }
    setIsSettingsOpen(true);
  }, []);

  const handleGenerateCapabilityGraphFromSettings = useCallback(() => {
    nextGraphGenSeqRef.current += 1;
    setActiveModule('mindmap');
    setPendingGraphGenSeq(nextGraphGenSeqRef.current);
  }, []);

  const handleConsumePendingCompare = useCallback(() => {
    setPendingComparePayload(null);
  }, []);

  useEffect(() => {
    const onSendToCompare = (ev: Event) => {
      const detail = (ev as CustomEvent<SendToCompareDetail>).detail;
      if (!detail?.fileRef) return;
      nextCompareSeqRef.current += 1;
      setPendingComparePayload({ seq: nextCompareSeqRef.current, detail });
      setActiveModule('compare');
    };
    window.addEventListener(SEND_TO_COMPARE_EVENT, onSendToCompare);
    return () => window.removeEventListener(SEND_TO_COMPARE_EVENT, onSendToCompare);
  }, []);

  const handleConsumePendingGraphGen = useCallback(() => {
    setPendingGraphGenSeq(0);
  }, []);

  const handleLocalApiStatusChange = useCallback((st: { running: boolean }) => {
    setLocalApiRunning(Boolean(st.running));
  }, []);

  // 初始探测本地 HTTP API 在线态（用于侧边栏与设置导航的微光状态指示）
  useEffect(() => {
    let active = true;
    getLocalApiStatus()
      .then((info) => {
        if (active) setLocalApiRunning(Boolean(info.running));
      })
      .catch(() => {
        if (active) setLocalApiRunning(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // 监听子模块派发的打开设置事件（如思维导图画布快捷跳转至 MCP 分区）以及全局 Ctrl+, 快捷键
  useEffect(() => {
    const onOpenEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ section?: string }>).detail;
      const resolved = resolveSettingsSectionId(detail?.section, SETTINGS_NAV_SECTIONS);
      if (resolved) setSettingsSection(resolved);
      setIsSettingsOpen(true);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key === ',') {
        e.preventDefault();
        setIsSettingsOpen((prev) => !prev);
      }
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, onOpenEvent);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener(OPEN_SETTINGS_EVENT, onOpenEvent);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleUpdateAppearance = useCallback((next: AppearanceSettings) => {
    const normalized = normalizeAppearanceSettings(next);
    setAppearanceSettings(normalized);
    saveAppearanceSettings(normalized);
  }, []);

  const effectiveTheme = resolveEffectiveTheme(appearanceSettings.themeMode, systemPrefersDark);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = effectiveTheme;
    root.classList.toggle('dark', effectiveTheme === 'dark');
    root.classList.toggle('light', effectiveTheme === 'light');
    root.style.colorScheme = effectiveTheme;
  }, [effectiveTheme]);

  const surfaceVars = resolveBackdropSurfaceVars(appearanceSettings, effectiveTheme);

  // 挂载时及每次切换/导入/重置数据库后通过 SQLite 权威水合外观与 API 状态并触发全工作台重载
  useEffect(() => {
    let isMounted = true;
    const hydrateFromActiveDb = () => {
      getDatabaseStorageOverview()
        .then((overview) => {
          if (!isMounted || !overview?.dbId) return;
          const cacheKey = 'sw_active_db_id_v1';
          const prevId = window.localStorage.getItem(cacheKey);
          if (prevId && prevId !== overview.dbId) {
            clearWorkbenchLocalStorageCache();
            window.localStorage.setItem(cacheKey, overview.dbId);
            setDbEpoch((prev) => prev + 1);
          } else if (!prevId) {
            window.localStorage.setItem(cacheKey, overview.dbId);
          }
        })
        .catch(() => {
          // Non-desktop browser mode does not expose native SQLite overview
        });
      loadAppearanceSettings().then((loaded) => {
        if (isMounted) setAppearanceSettings(loaded);
      });
      getLocalApiStatus()
        .then((info) => {
          if (isMounted) setLocalApiRunning(Boolean(info.running));
        })
        .catch(() => {
          if (isMounted) setLocalApiRunning(false);
        });
    };
    const onDbReloaded = () => {
      setDbEpoch((prev) => prev + 1);
      hydrateFromActiveDb();
    };
    hydrateFromActiveDb();
    window.addEventListener(WORKBENCH_DB_RELOADED_EVENT, onDbReloaded);
    return () => {
      isMounted = false;
      window.removeEventListener(WORKBENCH_DB_RELOADED_EVENT, onDbReloaded);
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
        style={surfaceVars as React.CSSProperties}
        data-backdrop-scope={appearanceSettings.scope}
        className="relative flex flex-1 overflow-hidden min-w-0 bg-canvas-default"
      >
        {/* 当 scope === 'window' 时，在全工作区底层统一渲染玄枢氛围动效或自定义壁纸 */}
        {appearanceSettings.scope === 'window' && (
          <AmbientBackdrop settings={appearanceSettings} effectiveTheme={effectiveTheme} />
        )}

        {/* 侧边功能导航栏 */}
        <Sidebar
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          width={workspaceSidebarResize.width}
          isResizing={workspaceSidebarResize.isDragging}
          isSettingsOpen={isSettingsOpen}
          localApiRunning={localApiRunning}
          onOpenSettings={() => handleOpenSettings()}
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

        {/* 模块插槽画布（随 dbEpoch 原子重挂，换库/导入/清库后零缓存残留） */}
        <div className="relative z-10 flex flex-1 flex-col overflow-hidden min-w-0">
          <SlotContainer
            key={dbEpoch}
            activeModule={activeModule}
            settings={appearanceSettings}
            effectiveTheme={effectiveTheme}
            isGlobalSettingsOpen={isSettingsOpen}
            pendingGraphGenSeq={pendingGraphGenSeq}
            onConsumePendingGraphGen={handleConsumePendingGraphGen}
            pendingComparePayload={pendingComparePayload}
            onConsumePendingCompare={handleConsumePendingCompare}
          />
        </div>

        {/* 独立全局设置弹窗（内含独立左侧导航栏：外观背景 / MCP 接入 / 常规与数据） */}
        <SettingsModal
          isOpen={isSettingsOpen}
          activeSection={settingsSection}
          onSelectSection={setSettingsSection}
          onClose={() => setIsSettingsOpen(false)}
          appearanceSettings={appearanceSettings}
          effectiveTheme={effectiveTheme}
          onUpdateAppearance={handleUpdateAppearance}
          kernelStatus={kernelStatus}
          localApiRunning={localApiRunning}
          onLocalApiStatusChange={handleLocalApiStatusChange}
          onGenerateCapabilityGraphMap={handleGenerateCapabilityGraphFromSettings}
        />
      </div>
    </div>
  );
}
