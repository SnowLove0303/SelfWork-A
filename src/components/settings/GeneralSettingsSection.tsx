import React, { useEffect, useState } from 'react';
import { Cpu, Database, FolderOpen, HardDrive, Info } from 'lucide-react';
import type { WorkbenchKernelStatus } from '../../types/workbench.ts';
import { getLocalApiStatus, type LocalApiStatusInfo } from '../../services/db.ts';

interface GeneralSettingsSectionProps {
  kernelStatus: WorkbenchKernelStatus;
}

export const GeneralSettingsSection: React.FC<GeneralSettingsSectionProps> = ({
  kernelStatus,
}) => {
  const [apiInfo, setApiInfo] = useState<LocalApiStatusInfo | null>(null);
  const [revealNotice, setRevealNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getLocalApiStatus()
      .then((info) => {
        if (active) setApiInfo(info);
      })
      .catch(() => {
        if (active) setApiInfo(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRevealDataDir = async () => {
    setRevealNotice(null);
    const isDesktop =
      typeof window !== 'undefined' &&
      ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
    if (!isDesktop) {
      setRevealNotice('当前为浏览器预览模式，请在玄枢桌面客户端中使用系统文件定位。');
      return;
    }
    const targetPath = apiInfo?.dbPath?.trim();
    if (!targetPath || targetPath.includes('%APPDATA%')) {
      setRevealNotice('正在读取本地数据目录路径，请稍候重试。');
      return;
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('reveal_in_explorer', { path: targetPath });
    } catch (err) {
      setRevealNotice(err instanceof Error ? err.message : '打开数据目录失败');
    }
  };

  return (
    <div data-testid="settings-section-general" className="space-y-4">
      <div className="p-4 rounded-[10px] bg-canvas-inset/70 border border-border-subtle flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-[9px] bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
            <Info className="w-4 h-4 text-sky-300" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-fg-primary">玄枢 (SelfWork) 工作台</div>
            <div className="text-[11.5px] text-fg-muted font-mono">
              Version {kernelStatus.version || '0.1.0'} · {kernelStatus.osFamily} ({kernelStatus.arch})
            </div>
          </div>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono shrink-0 ${
            kernelStatus.status === 'ready'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              : 'bg-slate-800 text-slate-300 border border-white/10'
          }`}
        >
          {kernelStatus.status === 'ready'
            ? `桌面内核就绪 (${kernelStatus.latencyMs}ms)`
            : 'Web 预览模式'}
        </span>
      </div>

      <div className="p-4 rounded-[10px] bg-canvas-inset/70 border border-border-subtle space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-medium text-fg-primary flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-sky-400" />
            <span>本地存储与运行时目录</span>
          </div>
          <button
            type="button"
            data-testid="settings-open-data-dir-btn"
            onClick={() => void handleRevealDataDir()}
            className="h-7 px-2.5 rounded-[6px] text-xs vk-btn flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-300" />
            <span>打开数据目录</span>
          </button>
        </div>

        <div className="space-y-2 text-[11px] font-mono">
          <div className="p-2.5 rounded-[7px] bg-black/35 border border-white/5 space-y-0.5">
            <div className="text-fg-muted flex items-center gap-1.5">
              <HardDrive className="w-3 h-3" />
              <span>SQLite 主库 (WAL)</span>
            </div>
            <div className="text-fg-secondary break-all select-text">
              {apiInfo?.dbPath ?? '%APPDATA%\\SelfWork\\selfwork.db'}
            </div>
          </div>
          <div className="p-2.5 rounded-[7px] bg-black/35 border border-white/5 space-y-0.5">
            <div className="text-fg-muted flex items-center gap-1.5">
              <Cpu className="w-3 h-3" />
              <span>Local HTTP API 运行时元数据</span>
            </div>
            <div className="text-fg-secondary break-all select-text">
              {apiInfo?.runtimeFile ?? '%APPDATA%\\SelfWork\\api-runtime.json'}
            </div>
          </div>
        </div>

        {revealNotice && (
          <div className="text-[11px] text-amber-300 px-1">{revealNotice}</div>
        )}
      </div>

      <div className="p-3.5 rounded-[10px] bg-canvas-inset/50 border border-border-subtle text-[11.5px] text-fg-muted flex items-center justify-between">
        <span>全局快捷键唤起设置</span>
        <kbd className="px-2 py-0.5 rounded bg-black/40 border border-white/10 font-mono text-[11px] text-fg-secondary">
          Ctrl + ,
        </kbd>
      </div>
    </div>
  );
};
