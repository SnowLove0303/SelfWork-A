import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Activity,
  RefreshCw,
  Power,
  Layers,
  Cpu,
  FolderOpen,
  Search,
  Loader2,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { LauncherItem, LauncherCategory } from '../../types/launcher.ts';
import { Dialog, DialogContent } from '../ui/Dialog.tsx';

export interface ProcessStatusEntry {
  id: string;
  is_running: boolean;
  pids: number[];
  window_handles?: number[];
  instance_count: number;
}

interface ProcessManifestModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: LauncherItem[];
  categories: LauncherCategory[];
  processStatusMap: Record<string, ProcessStatusEntry>;
  terminatingItemIds: Record<string, boolean>;
  isTerminatingAll: boolean;
  onRefresh: () => void;
  onTerminateAll: () => Promise<void>;
  onTerminateItem: (item: LauncherItem) => Promise<void>;
  onTerminateCombo: (combo: LauncherItem) => Promise<void>;
}

export const ProcessManifestModal: React.FC<ProcessManifestModalProps> = ({
  isOpen,
  onClose,
  items,
  categories,
  processStatusMap,
  terminatingItemIds,
  isTerminatingAll,
  onRefresh,
  onTerminateAll,
  onTerminateItem,
  onTerminateCombo,
}) => {
  const [activeCategoryId, setActiveCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmKillAll, setConfirmKillAll] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // ESC 关闭弹窗
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // 二次确认超时自动复位 (3.5s)
  useEffect(() => {
    if (!confirmKillAll) return;
    const timer = setTimeout(() => setConfirmKillAll(false), 3500);
    return () => clearTimeout(timer);
  }, [confirmKillAll]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmKillAll(false);
    }
  }, [isOpen]);

  const categoryMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) {
      map[c.id] = c.name;
    }
    return map;
  }, [categories]);

  const categoryOrderMap = useMemo(() => {
    const map: Record<string, number> = {};
    categories.forEach((c, idx) => {
      map[c.id] = idx;
    });
    return map;
  }, [categories]);

  const itemMap = useMemo(() => {
    const map: Record<string, LauncherItem> = {};
    for (const it of items) {
      map[it.id] = it;
    }
    return map;
  }, [items]);

  // 全部运行中的单项（应用 + 文件夹）
  const runningItems = useMemo(() => {
    return items
      .filter(
        (it) =>
          (it.type === 'app' || it.type === 'folder') &&
          processStatusMap[it.id]?.is_running
      )
      .sort((a, b) => {
        const orderA = categoryOrderMap[a.categoryId] ?? 999;
        const orderB = categoryOrderMap[b.categoryId] ?? 999;
        return orderA - orderB || a.name.localeCompare(b.name, 'zh-CN');
      });
  }, [items, processStatusMap, categoryOrderMap]);

  // 全部运行中的组合
  const runningCombos = useMemo(() => {
    return items
      .filter((it) => it.type === 'bundle')
      .map((combo) => {
        const subIds = combo.bundleItemIds || [];
        const subItems = subIds.map((id) => itemMap[id]).filter(Boolean);
        const detectableSubs = subItems.filter(
          (sub) => sub.type === 'app' || sub.type === 'folder'
        );
        const runningSubs = detectableSubs.filter(
          (sub) => processStatusMap[sub.id]?.is_running
        );
        return {
          combo,
          subItems,
          detectableCount: detectableSubs.length,
          runningCount: runningSubs.length,
          isAllRunning:
            detectableSubs.length > 0 && runningSubs.length === detectableSubs.length,
        };
      })
      .filter((entry) => entry.runningCount > 0);
  }, [items, itemMap, processStatusMap]);

  // 动态计算各已有快速启动分类文件夹的运行数（仅保留有运行项的分类）
  const activeCategoryTabs = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const entry of runningCombos) {
      const cid = entry.combo.categoryId;
      counts[cid] = (counts[cid] || 0) + 1;
    }
    for (const item of runningItems) {
      const cid = item.categoryId;
      counts[cid] = (counts[cid] || 0) + 1;
    }
    return categories
      .map((c) => ({
        id: c.id,
        name: c.name,
        count: counts[c.id] || 0,
      }))
      .filter((tab) => tab.count > 0);
  }, [categories, runningCombos, runningItems]);

  // 若当前选中的分类下所有项目已关闭，自动切回 'all'
  useEffect(() => {
    if (
      activeCategoryId !== 'all' &&
      !activeCategoryTabs.some((t) => t.id === activeCategoryId)
    ) {
      setActiveCategoryId('all');
    }
  }, [activeCategoryId, activeCategoryTabs]);

  const totalRunningCount = runningCombos.length + runningItems.length;

  // 按分类 Tab 与搜索关键字联合过滤
  const filteredCombos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return runningCombos.filter((entry) => {
      if (activeCategoryId !== 'all' && entry.combo.categoryId !== activeCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        entry.combo.name.toLowerCase().includes(q) ||
        entry.subItems.some((sub) => sub.name.toLowerCase().includes(q))
      );
    });
  }, [runningCombos, activeCategoryId, searchQuery]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return runningItems.filter((item) => {
      if (activeCategoryId !== 'all' && item.categoryId !== activeCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.target.toLowerCase().includes(q) ||
        (categoryMap[item.categoryId] || '').toLowerCase().includes(q)
      );
    });
  }, [runningItems, activeCategoryId, searchQuery, categoryMap]);

  if (!isOpen) return null;

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    onRefresh();
    setTimeout(() => setIsRefreshing(false), 450);
  };

  const handleKillAllClick = async () => {
    if (runningItems.length === 0 || isTerminatingAll) return;
    if (!confirmKillAll) {
      setConfirmKillAll(true);
      return;
    }
    setConfirmKillAll(false);
    await onTerminateAll();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        ariaTitle="运行清单"
        hideCloseButton
        className="w-full max-w-3xl max-h-[82vh] flex flex-col vk-surface-modal rounded-modal overflow-hidden text-fg-primary p-0"
      >
        {/* 顶部标题与操作栏 */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-border-default bg-canvas-sidebar">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-track bg-canvas-elevated border border-border-default flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4 text-intent-success" />
            </div>
            <h2 className="text-ui-135 font-semibold text-fg-primary tracking-tight">
              运行清单
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              className="flex items-center gap-1.5 h-7 px-2.5 rounded-control text-xs font-medium vk-btn"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-fg-secondary ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>刷新</span>
            </button>

            <button
              type="button"
              disabled={runningItems.length === 0 || isTerminatingAll}
              onClick={handleKillAllClick}
              className={`flex items-center gap-1.5 h-7 px-3 rounded-control text-xs font-medium border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                confirmKillAll
                  ? 'bg-intent-danger hover:bg-intent-danger-solid-hover text-fg-on-brand border-intent-danger'
                  : 'bg-intent-danger-bg hover:bg-intent-danger/20 text-intent-danger-fg hover:text-fg-primary border-intent-danger-border'
              }`}
            >
              {isTerminatingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : confirmKillAll ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <Power className="w-3.5 h-3.5" />
              )}
              <span>
                {isTerminatingAll
                  ? '关闭中...'
                  : confirmKillAll
                  ? `确认关闭 (${runningItems.length})`
                  : '全部关闭'}
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="w-7 h-7 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 分类 Tab 栏与搜索框 */}
        <div className="flex items-center justify-between gap-3 px-5 py-2.5 border-b border-border-subtle bg-canvas-default">
          <div className="flex items-center gap-0.5 bg-canvas-inset p-0.5 rounded-track border border-border-subtle overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setActiveCategoryId('all')}
              className={`px-2.5 py-1 rounded-item text-xs font-medium transition-colors shrink-0 whitespace-nowrap tabular-nums ${
                activeCategoryId === 'all'
                  ? 'bg-canvas-card text-fg-primary border border-border-default shadow-vk-1'
                  : 'text-fg-muted hover:text-fg-primary border border-transparent'
              }`}
            >
              全部 ({totalRunningCount})
            </button>
            {activeCategoryTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategoryId(tab.id)}
                className={`px-2.5 py-1 rounded-item text-xs font-medium transition-colors shrink-0 whitespace-nowrap tabular-nums ${
                  activeCategoryId === tab.id
                    ? 'bg-canvas-card text-fg-primary border border-border-default shadow-vk-1'
                    : 'text-fg-muted hover:text-fg-primary border border-transparent'
                }`}
              >
                {tab.name} ({tab.count})
              </button>
            ))}
          </div>

          <div className="relative w-44 shrink-0">
            <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="搜索..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-7 vk-input rounded-control pl-8 pr-7 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-muted hover:text-fg-primary"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* 主列表内容区 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-canvas-default">
          {runningItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="w-11 h-11 rounded-surface bg-canvas-elevated border border-border-default flex items-center justify-center mb-3">
                <CheckCircle2 className="w-5 h-5 text-fg-muted" />
              </div>
              <p className="text-ui font-medium text-fg-secondary">
                暂无运行中项目
              </p>
            </div>
          ) : (
            <>
              {/* 1. 运行中的组合 */}
              {filteredCombos.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-fg-muted">
                    <Layers className="w-3.5 h-3.5 text-fg-secondary" />
                    <span className="tabular-nums">组合 ({filteredCombos.length})</span>
                  </div>
                  <div className="space-y-2">
                    {filteredCombos.map(
                      ({
                        combo,
                        subItems,
                        detectableCount,
                        runningCount,
                        isAllRunning,
                      }) => {
                        const isKilling = !!terminatingItemIds[combo.id];
                        return (
                          <div
                            key={combo.id}
                            className="p-3 rounded-panel vk-tile flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    isAllRunning ? 'bg-intent-success' : 'bg-intent-warning'
                                  }`}
                                />
                                <span className="text-ui-md font-semibold text-fg-primary truncate">
                                  {combo.name}
                                </span>
                                {activeCategoryId === 'all' && categoryMap[combo.categoryId] && (
                                  <span className="text-ui-105 px-1.5 py-0.5 rounded-micro bg-canvas-inset text-fg-muted border border-border-subtle shrink-0">
                                    {categoryMap[combo.categoryId]}
                                  </span>
                                )}
                                <span
                                  className={`text-ui-105 tabular-nums px-1.5 py-0.5 rounded-micro border ${
                                    isAllRunning
                                      ? 'bg-intent-success-bg text-intent-success-fg border-intent-success-border'
                                      : 'bg-intent-warning-bg text-intent-warning-fg border-intent-warning-border'
                                  }`}
                                >
                                  {runningCount}/{detectableCount}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5 mt-2">
                                {subItems.map((sub) => {
                                  const subSt = processStatusMap[sub.id];
                                  const subRun = !!subSt?.is_running;
                                  return (
                                    <span
                                      key={sub.id}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-item text-ui-xs border ${
                                        subRun
                                          ? 'bg-intent-success-bg text-intent-success-fg border-intent-success-border'
                                          : 'bg-canvas-inset text-fg-muted border-border-subtle'
                                      }`}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${
                                          subRun ? 'bg-intent-success' : 'bg-fg-subtle'
                                        }`}
                                      />
                                      <span>{sub.name}</span>
                                    </span>
                                  );
                                })}
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={isKilling}
                              onClick={() => onTerminateCombo(combo)}
                              className="flex items-center gap-1.5 h-7 px-2.5 rounded-control text-xs font-medium bg-intent-danger-bg hover:bg-intent-danger/20 text-intent-danger-fg hover:text-fg-primary border border-intent-danger-border transition-colors shrink-0 disabled:opacity-50"
                            >
                              {isKilling ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Power className="w-3.5 h-3.5" />
                              )}
                              <span>关闭组合</span>
                            </button>
                          </div>
                        );
                      }
                    )}
                  </div>
                </div>
              )}

              {/* 2. 运行中的单项（应用 + 文件夹） */}
              {filteredItems.length > 0 && (
                <div className="space-y-2">
                  {filteredCombos.length > 0 && (
                    <div className="flex items-center gap-2 text-xs font-medium text-fg-muted">
                      <Cpu className="w-3.5 h-3.5 text-fg-secondary" />
                      <span className="tabular-nums">单项 ({filteredItems.length})</span>
                    </div>
                  )}
                  <div className="space-y-2">
                    {filteredItems.map((item) => {
                      const isKilling = !!terminatingItemIds[item.id];
                      const catName = categoryMap[item.categoryId] || '默认';

                      return (
                        <div
                          key={item.id}
                          className="p-2.5 px-3 rounded-panel vk-tile flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1" title={`${catName} · ${item.target}`}>
                            <div className="w-8 h-8 rounded-track bg-canvas-inset border border-border-subtle flex items-center justify-center shrink-0 overflow-hidden">
                              {item.icon ? (
                                <img
                                  src={item.icon}
                                  alt={item.name}
                                  className="w-5 h-5 object-contain"
                                />
                              ) : item.type === 'folder' ? (
                                <FolderOpen className="w-4 h-4 text-intent-warning" />
                              ) : (
                                <Cpu className="w-4 h-4 text-brand-primary" />
                              )}
                            </div>

                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="w-2 h-2 rounded-full bg-intent-success shrink-0" />
                              <span className="text-ui-md font-medium text-fg-primary truncate">
                                {item.name}
                              </span>
                              {activeCategoryId === 'all' && (
                                <span className="text-ui-105 px-1.5 py-0.5 rounded-micro bg-canvas-inset text-fg-muted border border-border-subtle shrink-0">
                                  {catName}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isKilling}
                            onClick={() => onTerminateItem(item)}
                            className="flex items-center gap-1.5 h-7 px-2.5 rounded-control text-xs font-medium bg-intent-danger-bg hover:bg-intent-danger/20 text-intent-danger-fg hover:text-fg-primary border border-intent-danger-border transition-colors shrink-0 disabled:opacity-50"
                          >
                            {isKilling ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Power className="w-3.5 h-3.5" />
                            )}
                            <span>关闭</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredCombos.length === 0 && filteredItems.length === 0 && (
                <div className="py-10 text-center text-xs text-fg-muted">
                  无匹配项
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
