import packageJson from '../../../package.json';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Cpu,
  Database,
  Download,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Info,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { WorkbenchKernelStatus } from '../../types/workbench.ts';
import {
  createEmptyDatabase,
  exportPortableDatabase,
  getDatabaseStorageOverview,
  getLocalApiStatus,
  importDatabaseFile,
  pickDatabaseFilePath,
  resetLocalDatabase,
  switchActiveDatabase,
  type LocalApiStatusInfo,
} from '../../services/db.ts';
import {
  classifyDatabaseCompatibility,
  formatStorageBytes,
  type CompatibilityClassification,
  type PortableDatabaseInspectReport,
  type PortableDatabaseOverview,
} from '../../utils/portableDbEngine.ts';

function formatCompatBadge(compat: CompatibilityClassification): string {
  switch (compat.statusKind) {
    case 'invalid':
      return '非有效 SQLite 文件';
    case 'too_new':
      return `版本过高 (v${compat.schemaVersion} > v${compat.supportedSchemaVersion})`;
    case 'upgrade':
      return `v${compat.schemaVersion} (可自动升级至 v${compat.supportedSchemaVersion})`;
    case 'ready':
      return `v${compat.schemaVersion} 兼容`;
  }
}

interface GeneralSettingsSectionProps {
  kernelStatus: WorkbenchKernelStatus;
}

export const GeneralSettingsSection: React.FC<GeneralSettingsSectionProps> = ({
  kernelStatus,
}) => {
  const [apiInfo, setApiInfo] = useState<LocalApiStatusInfo | null>(null);
  const [dbOverview, setDbOverview] = useState<PortableDatabaseOverview | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'info' | 'success' | 'error';
    message: string;
    revealPath?: string;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<PortableDatabaseInspectReport | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const isDesktop =
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

  const refreshAllStatus = useCallback(async () => {
    const [apiRes, overviewRes] = await Promise.allSettled([
      getLocalApiStatus(),
      getDatabaseStorageOverview(),
    ]);
    if (apiRes.status === 'fulfilled') {
      setApiInfo(apiRes.value);
    }
    if (overviewRes.status === 'fulfilled') {
      if (overviewRes.value) setDbOverview(overviewRes.value);
    } else {
      const msg =
        overviewRes.reason instanceof Error
          ? overviewRes.reason.message
          : String(overviewRes.reason);
      if (msg.includes('DB_')) {
        setStatusBanner({
          tone: 'error',
          message: `数据库状态异常：${msg}`,
        });
      }
    }
  }, []);

  useEffect(() => {
    void refreshAllStatus();
  }, [refreshAllStatus]);

  const handleRevealPath = async (target?: string) => {
    if (!isDesktop) {
      setStatusBanner({
        tone: 'info',
        message: '当前为浏览器预览模式，请在玄枢桌面客户端中使用系统文件定位。',
      });
      return;
    }
    const targetPath = (target || dbOverview?.activeDbPath || apiInfo?.dbPath || '').trim();
    if (!targetPath || targetPath.includes('%APPDATA%')) {
      setStatusBanner({ tone: 'info', message: '正在读取本地数据路径，请稍候重试。' });
      return;
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('reveal_in_explorer', { path: targetPath });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : '打开数据目录失败',
      });
    }
  };

  const handleExportPortable = async () => {
    if (!isDesktop) {
      setStatusBanner({ tone: 'info', message: '数据库文件导出需在桌面端运行。' });
      return;
    }
    setStatusBanner(null);
    try {
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const dest = await pickDatabaseFilePath(
        true,
        `selfwork-backup-${stamp}.db`,
        '导出单文件便携数据库 (.db)',
      );
      if (!dest) return;
      setBusyAction('export');
      const report = await exportPortableDatabase(dest);
      setStatusBanner({
        tone: 'success',
        message: `已导出便携数据库 (${formatStorageBytes(report.fileSizeBytes)} · ${report.counts.mindmapDocs} 张导图 · ${report.counts.docPages} 篇文档 · ${report.counts.mindmapDocLinks} 条关联)`,
        revealPath: report.path,
      });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSwitchDatabase = async () => {
    if (!isDesktop) {
      setStatusBanner({ tone: 'info', message: '数据库切换需在桌面端运行。' });
      return;
    }
    setStatusBanner(null);
    try {
      const picked = await pickDatabaseFilePath(false, undefined, '选择要切换的 SQLite 数据库 (.db)');
      if (!picked) return;
      setBusyAction('switch');
      const next = await switchActiveDatabase(picked);
      setDbOverview(next);
      setPendingImport(null);
      await refreshAllStatus();
      setStatusBanner({
        tone: 'success',
        message: `已切换活跃库（Schema v${next.schemaVersion} · ${next.counts.mindmapDocs} 张导图 · ${next.counts.docPages} 篇文档）`,
      });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateNewDatabase = async () => {
    if (!isDesktop) {
      setStatusBanner({ tone: 'info', message: '新建数据库需在桌面端运行。' });
      return;
    }
    setStatusBanner(null);
    try {
      const dest = await pickDatabaseFilePath(
        true,
        'selfwork-workspace.db',
        '新建空白数据库并切换 (.db)',
      );
      if (!dest) return;
      setBusyAction('create');
      const next = await createEmptyDatabase(dest);
      setDbOverview(next);
      setPendingImport(null);
      await refreshAllStatus();
      setStatusBanner({
        tone: 'success',
        message: `已新建并切换至空白库（Schema v${next.schemaVersion}）`,
        revealPath: next.activeDbPath,
      });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickImportDatabase = async () => {
    if (!isDesktop) {
      setStatusBanner({ tone: 'info', message: '导入数据库需在桌面端运行。' });
      return;
    }
    setStatusBanner(null);
    try {
      const picked = await pickDatabaseFilePath(false, undefined, '选择要导入的数据文件 (.db)');
      if (!picked) return;
      setBusyAction('inspect');
      const { inspectDatabaseFile } = await import('../../services/db.ts');
      const report = await inspectDatabaseFile(picked);
      setPendingImport(report);
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    setBusyAction('import');
    setStatusBanner(null);
    try {
      const res = await importDatabaseFile(pendingImport.path, mode);
      setDbOverview(res.overview);
      setPendingImport(null);
      await refreshAllStatus();
      setStatusBanner({
        tone: 'success',
        message:
          mode === 'merge'
            ? `合并导入完成（新增/更新 ${res.importedMindmapDocs} 张导图 · ${res.importedPages} 篇文档 · ${res.importedLinks} 条关联），已自动备份原库`
            : `覆盖替换完成（当前共 ${res.overview.counts.mindmapDocs} 张导图 · ${res.overview.counts.docPages} 篇文档），原库已自动备份`,
        revealPath: res.backupPath ?? undefined,
      });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmReset = async () => {
    if (!isDesktop) return;
    setBusyAction('reset');
    setStatusBanner(null);
    try {
      const { backupPath, overview } = await resetLocalDatabase(true);
      setDbOverview(overview);
      setConfirmResetOpen(false);
      await refreshAllStatus();
      setStatusBanner({
        tone: 'success',
        message: '已清空当前数据库全部用户数据（清库前已自动创建 .bak 安全备份）',
        revealPath: backupPath ?? undefined,
      });
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const activePath = dbOverview?.activeDbPath ?? apiInfo?.dbPath ?? '%APPDATA%\\SelfWork\\selfwork.db';
  const compat = pendingImport ? classifyDatabaseCompatibility(pendingImport) : null;

  return (
    <div data-testid="settings-section-general" className="space-y-4">
      <div className="p-4 rounded-surface bg-canvas-inset/70 border border-border-subtle flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-soft bg-brand-subtle border border-intent-info-border flex items-center justify-center shrink-0">
            <Info className="w-4 h-4 text-intent-info-fg" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-fg-primary">玄枢 (SelfWork) 工作台</div>
            <div className="text-ui-115 text-fg-muted font-mono tabular-nums">
              Version {kernelStatus.version || packageJson.version} · {kernelStatus.osFamily} ({kernelStatus.arch})
            </div>
          </div>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded-full text-ui-xs font-mono tabular-nums shrink-0 ${
            kernelStatus.status === 'ready'
              ? 'bg-intent-success-bg text-intent-success-fg border border-intent-success-border'
              : 'bg-canvas-elevated text-fg-secondary border border-border-default'
          }`}
        >
          {kernelStatus.status === 'ready'
            ? `桌面内核就绪 (${kernelStatus.latencyMs}ms)`
            : 'Web 预览模式'}
        </span>
      </div>

      {/* 数据库与迁移卡片 */}
      <div
        data-testid="settings-portable-db-card"
        className="p-4 rounded-surface bg-canvas-inset/70 border border-border-subtle space-y-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-medium text-fg-primary flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-brand-primary" />
            <span>数据库与跨设备迁移</span>
            {dbOverview && (
              <span className="px-1.5 py-0.5 rounded-micro bg-brand-subtle text-intent-info-fg font-mono tabular-nums text-ui-2xs border border-intent-info-border">
                Schema v{dbOverview.schemaVersion} · {formatStorageBytes(dbOverview.fileSizeBytes)}
              </span>
            )}
          </div>
          <button
            type="button"
            data-testid="settings-open-data-dir-btn"
            onClick={() => void handleRevealPath()}
            className="h-7 px-2.5 rounded-control text-xs vk-btn flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-intent-warning-fg" />
            <span>打开数据目录</span>
          </button>
        </div>

        {/* 当前库路径与实体计数 */}
        <div className="p-2.5 rounded-track bg-canvas-code border border-border-subtle space-y-1.5 text-ui-xs font-mono">
          <div className="flex items-center justify-between gap-2 text-fg-muted">
            <span className="flex items-center gap-1.5">
              <HardDrive className="w-3 h-3" />
              <span>当前活跃库 ({dbOverview?.isCustomPath ? '自定义路径' : '默认位置'})</span>
            </span>
            {dbOverview && (
              <span className="text-ui-2xs text-fg-subtle tabular-nums">ID: {dbOverview.dbId}</span>
            )}
          </div>
          <div className="text-fg-secondary break-all select-text">{activePath}</div>
          {dbOverview && (
            <div className="pt-1 border-t border-border-subtle flex flex-wrap gap-x-3 gap-y-1 text-ui-105 text-fg-muted tabular-nums">
              <span>导图 {dbOverview.counts.mindmapDocs}</span>
              <span>文档 {dbOverview.counts.docPages}</span>
              <span>导图关联 {dbOverview.counts.mindmapDocLinks}</span>
              <span>多维表 {dbOverview.counts.collections}</span>
              <span>待办 {dbOverview.counts.tasks}</span>
              <span>便签 {dbOverview.counts.memos}</span>
            </div>
          )}
        </div>

        {/* 迁移与换库操作组 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="db-export-btn"
              disabled={!isDesktop || busyAction !== null}
              onClick={() => void handleExportPortable()}
              className="h-7 px-2.5 rounded-control text-xs vk-btn flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5 text-intent-success-fg" />
              <span>{busyAction === 'export' ? '正在打包...' : '导出备份 (.db)'}</span>
            </button>
            <button
              type="button"
              data-testid="db-switch-btn"
              disabled={!isDesktop || busyAction !== null}
              onClick={() => void handleSwitchDatabase()}
              className="h-7 px-2.5 rounded-control text-xs vk-btn flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-intent-info-fg" />
              <span>{busyAction === 'switch' ? '切换中...' : '切换库 (.db)'}</span>
            </button>
            <button
              type="button"
              data-testid="db-create-empty-btn"
              disabled={!isDesktop || busyAction !== null}
              onClick={() => void handleCreateNewDatabase()}
              className="h-7 px-2.5 rounded-control text-xs vk-btn flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-intent-violet-fg" />
              <span>新建空白库</span>
            </button>
            <button
              type="button"
              data-testid="db-import-btn"
              disabled={!isDesktop || busyAction !== null}
              onClick={() => void handlePickImportDatabase()}
              className="h-7 px-2.5 rounded-control text-xs vk-btn flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Upload className="w-3.5 h-3.5 text-intent-warning-fg" />
              <span>{busyAction === 'inspect' ? '校验中...' : '导入数据库 (.db)'}</span>
            </button>
          </div>
          <button
            type="button"
            data-testid="db-reset-trigger-btn"
            disabled={!isDesktop || busyAction !== null}
            onClick={() => setConfirmResetOpen((prev) => !prev)}
            className="h-7 px-2.5 rounded-control text-xs border border-intent-danger-border bg-intent-danger-bg hover:bg-intent-danger/20 text-intent-danger-fg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>清空当前库</span>
          </button>
        </div>

        {/* 导入文件预检确认区 */}
        {pendingImport && compat && (
          <div
            data-testid="db-import-preview"
            className="p-3 rounded-panel bg-canvas-code border border-intent-info-border space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-fg-primary">导入库预检</span>
              <span
                className={`px-1.5 py-0.5 rounded-micro font-mono text-ui-105 ${
                  compat.canImport
                    ? 'bg-intent-success-bg text-intent-success-fg'
                    : 'bg-intent-danger-bg text-intent-danger-fg'
                }`}
              >
                {formatCompatBadge(compat)}
              </span>
            </div>
            <div className="text-ui-xs font-mono text-fg-secondary break-all">{pendingImport.path}</div>
            {pendingImport.isValidSqlite ? (
              <div className="flex flex-wrap gap-3 text-ui-xs text-fg-muted font-mono tabular-nums">
                <span>大小 {formatStorageBytes(pendingImport.fileSizeBytes)}</span>
                <span>导图 {pendingImport.counts.mindmapDocs}</span>
                <span>文档 {pendingImport.counts.docPages}</span>
                <span>关联 {pendingImport.counts.mindmapDocLinks}</span>
                <span>待办 {pendingImport.counts.tasks}</span>
                <span>便签 {pendingImport.counts.memos}</span>
              </div>
            ) : null}
            {pendingImport.incompatibleReason && (
              <div className="text-ui-xs text-intent-danger-fg">{pendingImport.incompatibleReason}</div>
            )}
            {pendingImport.isActive && (
              <div className="text-ui-xs text-intent-warning-fg">所选文件即为当前正在使用的数据库，无需导入自身。</div>
            )}
            <div className="flex items-center gap-2 pt-1">
              {compat.canImport && (
                <>
                  <button
                    type="button"
                    data-testid="db-import-merge-btn"
                    disabled={busyAction !== null}
                    onClick={() => void handleConfirmImport('merge')}
                    className="h-7 px-3 rounded-control text-xs vk-btn-primary cursor-pointer"
                  >
                    合并导入（保留双方最新）
                  </button>
                  <button
                    type="button"
                    data-testid="db-import-replace-btn"
                    disabled={busyAction !== null}
                    onClick={() => void handleConfirmImport('replace')}
                    className="h-7 px-3 rounded-control text-xs bg-intent-warning-bg hover:bg-intent-warning/25 text-intent-warning-fg border border-intent-warning-border cursor-pointer"
                  >
                    覆盖替换（自动备份旧库）
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="h-7 px-2.5 rounded-control text-xs text-fg-muted hover:text-fg-primary hover:bg-mist-hover cursor-pointer ml-auto"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 清空数据二次确认区 */}
        {confirmResetOpen && (
          <div className="p-3 rounded-panel bg-intent-danger-bg border border-intent-danger-border flex items-center justify-between gap-3 text-xs">
            <span className="text-intent-danger-fg">确认清空当前库全部数据？（系统会自动保留一份 .bak 备份）</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="db-reset-confirm-btn"
                disabled={busyAction !== null}
                onClick={() => void handleConfirmReset()}
                className="h-7 px-2.5 rounded-control bg-intent-danger/25 hover:bg-intent-danger/35 text-intent-danger-fg border border-intent-danger-border cursor-pointer"
              >
                确认清空
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="h-7 px-2 rounded-control text-fg-muted hover:text-fg-primary cursor-pointer"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {statusBanner && (
          <div
            className={`p-2.5 rounded-track text-ui-xs flex items-center justify-between gap-2 border ${
              statusBanner.tone === 'error'
                ? 'bg-intent-danger-bg border-intent-danger-border text-intent-danger-fg'
                : statusBanner.tone === 'success'
                  ? 'bg-intent-success-bg border-intent-success-border text-intent-success-fg'
                  : 'bg-mist-hover border-border-default text-intent-warning-fg'
            }`}
          >
            <span className="min-w-0 break-all">{statusBanner.message}</span>
            {statusBanner.revealPath && (
              <button
                type="button"
                onClick={() => void handleRevealPath(statusBanner.revealPath)}
                className="px-2 py-0.5 rounded-micro bg-mist-active hover:bg-mist-pressed text-fg-primary shrink-0 cursor-pointer"
              >
                定位文件
              </button>
            )}
          </div>
        )}
      </div>

      {/* 本地 HTTP API 运行时卡片 */}
      <div className="p-3.5 rounded-surface bg-canvas-inset/50 border border-border-subtle space-y-2 text-ui-xs font-mono">
        <div className="text-fg-muted flex items-center gap-1.5">
          <Cpu className="w-3 h-3" />
          <span>Local HTTP API 运行时元数据</span>
        </div>
        <div className="text-fg-secondary break-all select-text">
          {apiInfo?.runtimeFile ?? '%APPDATA%\\SelfWork\\api-runtime.json'}
        </div>
      </div>

      <div className="p-3.5 rounded-surface bg-canvas-inset/50 border border-border-subtle text-ui-115 text-fg-muted flex items-center justify-between">
        <span>全局快捷键唤起设置</span>
        <kbd className="px-2 py-0.5 rounded-micro bg-canvas-code border border-border-default font-mono text-ui-xs text-fg-secondary">
          Ctrl + ,
        </kbd>
      </div>
    </div>
  );
};
