import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Edit2,
  Play,
  FolderPlus,
  Folder,
  FolderOpen,
  Terminal,
  X,
  Check,
  MoreVertical,
  MoreHorizontal,
  CheckCircle2,
  AlertCircle,
  Zap,
  CheckSquare,
  Layers,
  Monitor,
  LayoutGrid,
  Columns,
  Rows,
  Square,
  Loader2,
  Activity,
  ChevronDown,
  FolderInput,
} from 'lucide-react';
import {
  XuanshuLauncherIcon,
  XuanshuBundleIcon,
  XuanshuAppIcon,
  XuanshuScriptIcon,
  XuanshuUrlIcon,
  XuanshuFolderIcon,
} from './ui/XuanshuIcons.tsx';
import {
  LauncherItem,
  LauncherCategory,
  LauncherStorageData,
  LauncherItemType,
  DEFAULT_LAUNCHER_CATEGORY_ID,
  TelemetryLogEntry,
  TelemetryLogLevel,
  WindowTilingLayout,
  WindowSlotConfig,
  WindowLayoutConfig,
  SystemMonitorInfo,
} from '../types/launcher.ts';
import { TelemetryPanel } from './launcher/TelemetryPanel.tsx';
import { ProcessManifestModal } from './launcher/ProcessManifestModal.tsx';
import { CollapsibleSectionHeader } from './launcher/CollapsibleSectionHeader.tsx';
import { Dialog, DialogContent } from './ui/Dialog.tsx';
import { Select } from './ui/Select.tsx';
import {
  getCategorySubGroups,
  partitionStandardItems,
  createSubGroupInStorage,
  renameSubGroupInStorage,
  removeSubGroupSafely,
  moveItemsToSubGroup,
  deleteCategoryAndCleanGroups,
  resolveEffectiveCollapsed,
  makeSectionCollapseKey,
  makeComboCollapseKey,
} from './launcher/launcherGrouping.ts';
import { PanelResizeHandle } from './ui/PanelResizeHandle.tsx';
import { useResizablePanel, useElementWidth } from '../hooks/useResizablePanel.ts';
import { useCollapsibleSet } from '../hooks/useCollapsibleSet.ts';
import {
  resolveToolbarDensity,
  computeElasticSlotWidth,
  type ToolbarDensityTier,
} from '../utils/toolbarDensity.ts';
import {
  loadLauncherStorage,
  saveLauncherStorage,
  createDefaultLauncherStorage,
  LAUNCHER_STORAGE_KEY_V2,
} from '../services/db.ts';

// 格式化当前时间为 HH:mm:ss.SSS
function formatTimestamp(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

// 区块标题专用的柔和版组合图标（避免 render 内匿名组件重挂载）
const SubtleBundleSectionIcon: React.FC<{ className?: string }> = ({ className }) => (
  <XuanshuBundleIcon tone="subtle" className={className} />
);

// 渲染启动项类型语义小徽章与暗玻璃微雕底托（采用玄枢定制双色精工符号，去粗暴彩框边）
function renderTypeBadge(type: LauncherItemType) {
  switch (type) {
    case 'bundle':
      return {
        label: '组合',
        className: 'bg-intent-violet-bg text-intent-violet-fg border-intent-violet-border',
        medallion:
          'bg-intent-violet-bg border-intent-violet-border shadow-vk-1',
        Icon: XuanshuBundleIcon,
      };
    case 'app':
      return {
        label: '应用',
        className: 'bg-brand-subtle text-intent-info-fg border-brand-border/60',
        medallion:
          'bg-brand-subtle border-brand-border/50 shadow-vk-1',
        Icon: XuanshuAppIcon,
      };
    case 'script':
      return {
        label: '脚本',
        className: 'bg-intent-violet-bg text-intent-violet-fg border-intent-violet-border',
        medallion:
          'bg-intent-violet-bg border-intent-violet-border shadow-vk-1',
        Icon: XuanshuScriptIcon,
      };
    case 'url':
      return {
        label: '网页',
        className: 'bg-intent-success-bg text-intent-success-fg border-intent-success-border',
        medallion:
          'bg-intent-success-bg border-intent-success-border shadow-vk-1',
        Icon: XuanshuUrlIcon,
      };
    case 'folder':
    default:
      return {
        label: '目录',
        className: 'bg-intent-warning-bg text-intent-warning-fg border-intent-warning-border',
        medallion:
          'bg-intent-warning-bg border-intent-warning-border shadow-vk-1',
        Icon: XuanshuFolderIcon,
      };
  }
}

// ==================== 屏幕分屏布局预设契约 (Window Snap Tiling Presets) ====================

interface LayoutPresetDef {
  id: WindowTilingLayout;
  name: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  slots: { slotId: string; name: string; xRatio: number; yRatio: number; wRatio: number; hRatio: number }[];
}

const LAYOUT_PRESETS: LayoutPresetDef[] = [
  {
    id: 'grid-4',
    name: '田字四分屏',
    desc: '2×2 铺满 (适合4个窗口)',
    icon: LayoutGrid,
    slots: [
      { slotId: 'slot-tl', name: '左上象限 (Top-Left)', xRatio: 0, yRatio: 0, wRatio: 0.5, hRatio: 0.5 },
      { slotId: 'slot-tr', name: '右上象限 (Top-Right)', xRatio: 0.5, yRatio: 0, wRatio: 0.5, hRatio: 0.5 },
      { slotId: 'slot-bl', name: '左下象限 (Bottom-Left)', xRatio: 0, yRatio: 0.5, wRatio: 0.5, hRatio: 0.5 },
      { slotId: 'slot-br', name: '右下象限 (Bottom-Right)', xRatio: 0.5, yRatio: 0.5, wRatio: 0.5, hRatio: 0.5 },
    ],
  },
  {
    id: 'split-h',
    name: '左右双分屏',
    desc: '左右 1:1 对等排布',
    icon: Columns,
    slots: [
      { slotId: 'slot-l', name: '左半屏 (Left)', xRatio: 0, yRatio: 0, wRatio: 0.5, hRatio: 1.0 },
      { slotId: 'slot-r', name: '右半屏 (Right)', xRatio: 0.5, yRatio: 0, wRatio: 0.5, hRatio: 1.0 },
    ],
  },
  {
    id: 'split-v',
    name: '上下双分屏',
    desc: '上下 1:1 对等排布',
    icon: Rows,
    slots: [
      { slotId: 'slot-t', name: '上半屏 (Top)', xRatio: 0, yRatio: 0, wRatio: 1.0, hRatio: 0.5 },
      { slotId: 'slot-b', name: '下半屏 (Bottom)', xRatio: 0, yRatio: 0.5, wRatio: 1.0, hRatio: 0.5 },
    ],
  },
  {
    id: 'main-aside-3',
    name: '主辅三分屏',
    desc: '左主 60% / 右辅上下 40%',
    icon: Monitor,
    slots: [
      { slotId: 'slot-m', name: '左侧主屏 (60%)', xRatio: 0, yRatio: 0, wRatio: 0.6, hRatio: 1.0 },
      { slotId: 'slot-at', name: '右上辅屏', xRatio: 0.6, yRatio: 0, wRatio: 0.4, hRatio: 0.5 },
      { slotId: 'slot-ab', name: '右下辅屏', xRatio: 0.6, yRatio: 0.5, wRatio: 0.4, hRatio: 0.5 },
    ],
  },
];

type LauncherToolbarDensity = 'comfortable' | 'compact' | 'tight';

// L1 声明式顶栏密度与弹性槽位策略表（依据中心舞台实测容器宽度逐级退让，严格守恒右侧呼吸空间）
const LAUNCHER_TOOLBAR_DENSITY_POLICY: readonly ToolbarDensityTier<LauncherToolbarDensity>[] = [
  { mode: 'comfortable', minWidth: 920 },
  { mode: 'compact', minWidth: 640 },
];

const LAUNCHER_HEADER_COUNT_POLICY: readonly ToolbarDensityTier<'visible' | 'hidden'>[] = [
  { mode: 'visible', minWidth: 700 },
];

const LAUNCHER_SEARCH_SLOT_POLICY: Record<
  LauncherToolbarDensity,
  { readonly reserved: number; readonly min: number; readonly max: number }
> = {
  comfortable: { reserved: 760, min: 128, max: 176 },
  compact: { reserved: 580, min: 108, max: 152 },
  tight: { reserved: 372, min: 84, max: 132 },
};

const LAUNCHER_SELECT_TOOLBAR_POLICY: readonly ToolbarDensityTier<'comfortable' | 'compact'>[] = [
  { mode: 'comfortable', minWidth: 820 },
];

export const LauncherDashboard: React.FC = () => {
  // 1. 本地快速缓存优先秒开
  const [storage, setStorage] = useState<LauncherStorageData>(() => {
    try {
      const cached = localStorage.getItem(LAUNCHER_STORAGE_KEY_V2);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed.categories) && Array.isArray(parsed.items)) {
          return parsed as LauncherStorageData;
        }
      }
    } catch {
      // ignore
    }
    return createDefaultLauncherStorage();
  });

  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    storage.activeCategoryId || DEFAULT_LAUNCHER_CATEGORY_ID
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isHydrated, setIsHydrated] = useState(false);

  // 即时自由多选批量启动状态
  const [isSelectMode, setIsSelectMode] = useState<boolean>(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);

  // 分区创建与重命名状态
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [renamingCategoryId, setRenamingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  // 分类内通用二级子分组管理与折叠持久化状态
  const collapsible = useCollapsibleSet('sw_launcher_collapse_state_v1');
  const [isCreatingSubGroup, setIsCreatingSubGroup] = useState(false);
  const [newSubGroupName, setNewSubGroupName] = useState('');
  const [renamingSubGroupId, setRenamingSubGroupId] = useState<string | null>(null);
  const [editingSubGroupName, setEditingSubGroupName] = useState('');
  const [isBatchGroupMenuOpen, setIsBatchGroupMenuOpen] = useState(false);
  const [batchNewGroupName, setBatchNewGroupName] = useState('');
  const [isOverflowToolsOpen, setIsOverflowToolsOpen] = useState(false);

  // 启动项创建与编辑弹窗状态
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LauncherItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<LauncherItemType>('app');
  const [formTarget, setFormTarget] = useState('');
  const [formArgs, setFormArgs] = useState('');
  const [formWorkingDir, setFormWorkingDir] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategoryId, setFormCategoryId] = useState(activeCategoryId);
  const [formGroupId, setFormGroupId] = useState('');
  const [formBundleItemIds, setFormBundleItemIds] = useState<string[]>([]);

  // 组合专属创建与编辑模态框状态
  const [isComboModalOpen, setIsComboModalOpen] = useState(false);
  const [editingComboItem, setEditingComboItem] = useState<LauncherItem | null>(null);
  const [comboFormName, setComboFormName] = useState('');
  const [comboFormCategoryId, setComboFormCategoryId] = useState(activeCategoryId);
  const [comboFormItemIds, setComboFormItemIds] = useState<string[]>([]);
  const [comboItemSearch, setComboItemSearch] = useState('');

  // 屏幕分屏布局编排状态 (Window Snap Tiling)
  const [comboLayoutEnabled, setComboLayoutEnabled] = useState(false);
  const [comboLayoutType, setComboLayoutType] = useState<WindowTilingLayout>('grid-4');
  const [comboSlotAssignments, setComboSlotAssignments] = useState<Record<string, string>>({});
  const [comboTargetMonitorIndex, setComboTargetMonitorIndex] = useState<number>(0);

  // 系统多屏幕感知与多选定向投放状态 (Multi-Monitor Detection)
  const [systemMonitors, setSystemMonitors] = useState<SystemMonitorInfo[]>([]);
  const [multiSelectMonitorIndex, setMultiSelectMonitorIndex] = useState<number>(0);

  // 辅助函数：根据选定布局自动依序分配槽位
  const autoAssignSlots = useCallback((layoutType: WindowTilingLayout, itemIds: string[]) => {
    const preset = LAYOUT_PRESETS.find((p) => p.id === layoutType) || LAYOUT_PRESETS[0];
    const assignments: Record<string, string> = {};
    preset.slots.forEach((slot, idx) => {
      assignments[slot.slotId] = itemIds[idx] || '';
    });
    return assignments;
  }, []);

  // 卡片操作菜单与执行状态反馈
  // 进程运行状态数据契约 (REQ-1 ~ REQ-5)
interface LauncherProcessStatus {
  id: string;
  is_running: boolean;
  pids: number[];
  window_handles?: number[];
  instance_count: number;
}

  // 卡片操作菜单与执行状态反馈
  const [activeMenuDocId, setActiveMenuDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [runningItemIds, setRunningItemIds] = useState<Record<string, boolean>>({});
  const [processStatusMap, setProcessStatusMap] = useState<Record<string, LauncherProcessStatus>>({});
  const [terminatingItemIds, setTerminatingItemIds] = useState<Record<string, boolean>>({});
  const [isManifestOpen, setIsManifestOpen] = useState<boolean>(false);
  const [isTerminatingAll, setIsTerminatingAll] = useState<boolean>(false);

  // 执行报文终端控制台状态 (REQ-01 & REQ-02)
  const [isTelemetryOpen, setIsTelemetryOpen] = useState<boolean>(false);

  // 总宽严格守恒的左右双伸缩分栏（分类子导航栏 + 右侧报文抽屉）与中间大盘宽度感知
  const launcherContainerRef = useRef<HTMLDivElement>(null);
  const centerStageRef = useRef<HTMLDivElement>(null);
  const categoryPanelResize = useResizablePanel({
    id: 'launcher-categories',
    defaultWidth: 196,
    minWidth: 148,
    maxWidth: 320,
    containerRef: launcherContainerRef,
    minRemainingWidth: (isTelemetryOpen ? 236 : 0) + 460,
    direction: 'right',
  });
  const telemetryPanelResize = useResizablePanel({
    id: 'launcher-telemetry',
    defaultWidth: 280,
    minWidth: 236,
    maxWidth: 440,
    containerRef: launcherContainerRef,
    minRemainingWidth: categoryPanelResize.width + 460,
    direction: 'left',
    disabled: !isTelemetryOpen,
  });
  const centerStageWidth = useElementWidth(centerStageRef);
  const toolbarDensity = resolveToolbarDensity(
    centerStageWidth,
    LAUNCHER_TOOLBAR_DENSITY_POLICY,
    'tight'
  );
  const isCompactToolbar = toolbarDensity !== 'comfortable';
  const isTightToolbar = toolbarDensity === 'tight';
  const showHeaderItemCount =
    resolveToolbarDensity(centerStageWidth, LAUNCHER_HEADER_COUNT_POLICY, 'hidden') === 'visible';
  const selectToolbarDensity = resolveToolbarDensity(
    centerStageWidth,
    LAUNCHER_SELECT_TOOLBAR_POLICY,
    'compact'
  );
  const isCompactSelectToolbar = selectToolbarDensity === 'compact';
  const searchSlotSpec = LAUNCHER_SEARCH_SLOT_POLICY[toolbarDensity];
  const searchSlotWidth = computeElasticSlotWidth(
    centerStageWidth,
    searchSlotSpec.reserved,
    searchSlotSpec.min,
    searchSlotSpec.max
  );

  // 当退出极窄档或进入多选态时自动收起溢出工具菜单
  useEffect(() => {
    if (!isTightToolbar || isSelectMode) {
      setIsOverflowToolsOpen(false);
    }
  }, [isTightToolbar, isSelectMode]);
  const [logs, setLogs] = useState<TelemetryLogEntry[]>([
    {
      id: 'init-1',
      timestamp: formatTimestamp(),
      target: '系统',
      level: 'info',
      message: '快速启动执行报文终端已就绪，实时指令响应与脚本输出将在此呈现...',
    },
  ]);
  const logCounterRef = useRef<number>(2);

  // 追加结构化报文
  const appendLog = useCallback((target: string, level: TelemetryLogLevel, message: string) => {
    const entry: TelemetryLogEntry = {
      id: `log-${Date.now()}-${logCounterRef.current++}`,
      timestamp: formatTimestamp(),
      target,
      level,
      message,
    };
    setLogs((prev) => [...prev, entry]);
  }, []);

  // 清空报文
  const handleClearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  // 从 SQLite 异步水合加载
  useEffect(() => {
    let isMounted = true;
    loadLauncherStorage().then((loaded) => {
      if (isMounted) {
        setStorage(loaded);
        setActiveCategoryId(loaded.activeCategoryId || DEFAULT_LAUNCHER_CATEGORY_ID);
        setIsHydrated(true);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // 实时探测系统物理多显示器拓扑 (REQ-MULTIMONITOR-01)
  useEffect(() => {
    let isMounted = true;
    const fetchMonitors = async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const list = await invoke<SystemMonitorInfo[]>('get_system_monitors');
        if (isMounted && list && list.length > 0) {
          setSystemMonitors(list);
          const primaryIdx = list.findIndex((m) => m.isPrimary);
          if (primaryIdx >= 0) {
            setMultiSelectMonitorIndex(primaryIdx);
            setComboTargetMonitorIndex(primaryIdx);
          }
        }
      } catch {
        // Tauri 环境未就绪
      }
    };
    fetchMonitors();
    return () => {
      isMounted = false;
    };
  }, []);

  // 自动防抖持久化 (300ms)
  useEffect(() => {
    if (!isHydrated) return;
    const timer = setTimeout(() => {
      saveLauncherStorage({
        ...storage,
        activeCategoryId,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [storage, activeCategoryId, isHydrated]);

  // 自动为未缓存图标的本地 app 项异步提取原生高清图标并就地持久化
  useEffect(() => {
    let isMounted = true;
    const itemsNeedingIcon = storage.items.filter(
      (item) => item.type === 'app' && !item.icon && item.target.trim()
    );
    if (itemsNeedingIcon.length === 0) return;

    const fetchIcons = async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const iconUpdates: Record<string, string> = {};

        for (const item of itemsNeedingIcon) {
          try {
            const iconDataUrl = await invoke<string>('get_app_icon', {
              target: item.target,
            });
            if (iconDataUrl && iconDataUrl.startsWith('data:image/')) {
              iconUpdates[item.id] = iconDataUrl;
            }
          } catch {
            // 文件不存在或暂不可提取
          }
        }

        if (isMounted && Object.keys(iconUpdates).length > 0) {
          setStorage((prev) => ({
            ...prev,
            items: prev.items.map((it) =>
              iconUpdates[it.id] ? { ...it, icon: iconUpdates[it.id] } : it
            ),
          }));
        }
      } catch {
        // Tauri 环境未就绪
      }
    };

    fetchIcons();
    return () => {
      isMounted = false;
    };
  }, [storage.items]);

  // 自动淡出提示消息 (3.5秒)
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);

  // 计算每个分类包含的项目总数
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of storage.categories) {
      counts[c.id] = 0;
    }
    for (const item of storage.items) {
      if (counts[item.categoryId] !== undefined) {
        counts[item.categoryId] += 1;
      }
    }
    return counts;
  }, [storage.categories, storage.items]);

  // 当前激活的分类对象
  const activeCategory = useMemo(() => {
    return (
      storage.categories.find((c) => c.id === activeCategoryId) ||
      storage.categories[0]
    );
  }, [storage.categories, activeCategoryId]);

  // 过滤当前展示的启动项列表
  const currentItems = useMemo(() => {
    return storage.items
      .filter((item) => item.categoryId === activeCategoryId)
      .filter((item) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.target.toLowerCase().includes(q) ||
          (item.description && item.description.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [storage.items, activeCategoryId, searchQuery]);

  // 派生分屏组合套件列表与常规单品列表 (单拎显示重构)
  const hasSearchQuery = searchQuery.trim().length > 0;

  const comboSuites = useMemo(() => {
    return currentItems.filter((item) => item.type === 'bundle');
  }, [currentItems]);

  const standardItems = useMemo(() => {
    return currentItems.filter((item) => item.type !== 'bundle');
  }, [currentItems]);

  // 当前分类的通用二级子分组与分区结果
  const categorySubGroups = useMemo(
    () => getCategorySubGroups(storage.groups, activeCategoryId),
    [storage.groups, activeCategoryId]
  );

  const partitionedStandard = useMemo(
    () => partitionStandardItems(standardItems, categorySubGroups, hasSearchQuery),
    [standardItems, categorySubGroups, hasSearchQuery]
  );

  const formCategorySubGroups = useMemo(
    () => getCategorySubGroups(storage.groups, formCategoryId),
    [storage.groups, formCategoryId]
  );

  const selectedStandardItemIds = useMemo(() => {
    const standardIdSet = new Set(standardItems.map((it) => it.id));
    return selectedItemIds.filter((id) => standardIdSet.has(id));
  }, [selectedItemIds, standardItems]);

  // 统计任意组合列表中当前运行中的组合数（用于折叠态微感知）
  const runningCombosCount = useMemo(() => {
    return comboSuites.filter((combo) =>
      (combo.bundleItemIds || []).some((subId) => processStatusMap[subId]?.is_running)
    ).length;
  }, [comboSuites, processStatusMap]);

  // 可用于组成 Bundle 套件的全部候选子项 (排除 bundle 自身以防死循环)
  const candidateBundleItems = useMemo(() => {
    return storage.items.filter(
      (item) => item.type !== 'bundle' && item.id !== editingItem?.id
    );
  }, [storage.items, editingItem]);

  // 可用于组成 Combo 组合的全部基础项 (排除 bundle 自身以防死循环)
  const candidateComboItems = useMemo(() => {
    return storage.items.filter(
      (item) => item.type !== 'bundle' && item.id !== editingComboItem?.id
    );
  }, [storage.items, editingComboItem]);

  // 候选项目带搜索过滤
  const filteredCandidateComboItems = useMemo(() => {
    if (!comboItemSearch.trim()) return candidateComboItems;
    const q = comboItemSearch.toLowerCase();
    return candidateComboItems.filter(
      (item) => item.name.toLowerCase().includes(q) || item.target.toLowerCase().includes(q)
    );
  }, [candidateComboItems, comboItemSearch]);

  // ==================== 启动调度核心逻辑 ====================

  const handleLaunchItem = useCallback(
    async (item: LauncherItem): Promise<boolean> => {
      setRunningItemIds((prev) => ({ ...prev, [item.id]: true }));
      const t0 = performance.now();
      try {
        const { invoke } = await import('@tauri-apps/api/core');

        // 1. 如果是 Bundle 复合套件：依次唤起绑定的全部子项
        if (item.type === 'bundle') {
          const subItemIds = item.bundleItemIds || [];
          const subItems = storage.items.filter((it) => subItemIds.includes(it.id));
          if (subItems.length === 0) {
            appendLog(item.name, 'error', `组合【${item.name}】尚未配置或未找到关联子项`);
            setFeedback({
              type: 'error',
              message: `【${item.name}】组合尚未配置或未找到关联子项`,
            });
            return false;
          }

          appendLog(
            item.name,
            'info',
            `正在启动组合【${item.name}】共 ${subItems.length} 个项目: ${subItems.map((s) => s.name).join(', ')}...`
          );
          setFeedback({
            type: 'success',
            message: `正在启动【${item.name}】组合共 ${subItems.length} 个项目: ${subItems.map((s) => s.name).join(', ')}...`,
          });

          for (let i = 0; i < subItems.length; i++) {
            const sub = subItems[i];
            await handleLaunchItem(sub);
            if (i < subItems.length - 1) {
              await new Promise((r) => setTimeout(r, 150));
            }
          }

          // 如果该组合启用了屏幕窗口分屏编排，执行精确象限停靠
          if (item.windowLayout?.enabled && item.windowLayout.slots && item.windowLayout.slots.length > 0) {
            appendLog(
              item.name,
              'info',
              `正在对【${item.name}】进行屏幕分屏编排 (${item.windowLayout.layout})...`
            );
            // 短暂延时 350ms 确保各子窗口进程和 Explorer 句柄已被系统就绪创建
            await new Promise((r) => setTimeout(r, 350));
            const specs = item.windowLayout.slots
              .map((slot) => {
                const targetItem = subItems.find((s) => s.id === slot.targetItemId);
                if (!targetItem) return null;
                return {
                  item_id: targetItem.id,
                  item_name: targetItem.name,
                  target: targetItem.target,
                  x_ratio: slot.xRatio,
                  y_ratio: slot.yRatio,
                  w_ratio: slot.wRatio,
                  h_ratio: slot.hRatio,
                };
              })
              .filter(Boolean);

            if (specs.length > 0) {
              try {
                const targetMon = systemMonitors.find(
                  (m) => m.index === item.windowLayout?.targetMonitorIndex
                );
                const monDesc = targetMon ? targetMon.name : '主显示器';
                const placedCount = await invoke<number>('arrange_combo_windows', {
                  specs,
                  targetMonitorIndex: item.windowLayout?.targetMonitorIndex,
                });
                appendLog(
                  item.name,
                  'success',
                  `屏幕窗口编排完成: 成功停靠 ${placedCount}/${specs.length} 个窗口至 ${monDesc}`
                );
              } catch (layoutErr: any) {
                appendLog(item.name, 'warn', `窗口编排提示: ${layoutErr?.message || layoutErr}`);
              }
            }
          }

          const duration = Math.round(performance.now() - t0);
          appendLog(
            item.name,
            'success',
            `【${item.name}】组合已全部唤起成功 (共 ${subItems.length} 项，总耗时 ${duration}ms)`
          );
          setFeedback({
            type: 'success',
            message: `【${item.name}】组合已全部唤起成功 (共 ${subItems.length} 项)`,
          });
          return true;
        }

        // 2. 如果是脚本
        if (item.type === 'script') {
          const unquotedTarget = item.target.trim().replace(/^"(.*)"$/, '$1').trim();
          const lowerTarget = unquotedTarget.toLowerCase();
          const isBatOrCmd = lowerTarget.endsWith('.bat') || lowerTarget.endsWith('.cmd');
          const isPs1File = lowerTarget.endsWith('.ps1');
          const scriptType = isBatOrCmd ? 'bat' : 'powershell';
          const effectiveWorkingDir =
            item.workingDir?.trim() ||
            (isBatOrCmd || isPs1File
              ? unquotedTarget.replace(/[\\/][^\\/]+$/, '')
              : undefined);

          appendLog(
            item.name,
            'info',
            `下发 ${isBatOrCmd ? 'CMD 批处理' : 'PowerShell'} 脚本指令:\n${unquotedTarget}${effectiveWorkingDir ? `\n[工作目录]: ${effectiveWorkingDir}` : ''}`
          );

          const output = await invoke<string>('execute_custom_script', {
            scriptType,
            scriptContent: unquotedTarget,
            workingDir: effectiveWorkingDir || undefined,
          });

          const duration = Math.round(performance.now() - t0);
          appendLog(
            item.name,
            'success',
            `脚本执行成功 (耗时 ${duration}ms):\n${output}`
          );
          setFeedback({
            type: 'success',
            message: `脚本执行成功: ${item.name}`,
          });
          return true;
        }

        // 3. 应用程序、快捷方式、网页或目录
        appendLog(
          item.name,
          'info',
          `下发启动目标: ${item.target}${item.args ? ` [参数]: ${item.args}` : ''}`
        );
        await invoke<string>('launch_custom_target', {
          target: item.target,
          args: item.args || undefined,
          workingDir: item.workingDir || undefined,
        });

        const duration = Math.round(performance.now() - t0);
        const actionVerb = item.type === 'folder' ? '打开文件夹' : '拉起';
        appendLog(
          item.name,
          'success',
          `已成功${actionVerb}: ${item.name} (耗时 ${duration}ms)`
        );
        setFeedback({
          type: 'success',
          message: `已成功${actionVerb}: ${item.name}`,
        });
        return true;
      } catch (err: unknown) {
        const duration = Math.round(performance.now() - t0);
        const errMsg = err instanceof Error ? err.message : String(err);
        appendLog(
          item.name,
          'error',
          `启动失败 (耗时 ${duration}ms):\n${errMsg}`
        );
        setFeedback({
          type: 'error',
          message: `启动失败: ${errMsg}`,
        });
        return false;
      } finally {
        setRunningItemIds((prev) => ({ ...prev, [item.id]: false }));
        setTimeout(() => {
          refreshProcessStatus();
        }, 800);
      }
    },
    [storage.items, appendLog]
  );

  // 快速启动项实时后台进程快照巡检
  const refreshProcessStatus = useCallback(async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const targets = storage.items
        .filter((it) => (it.type === 'app' || it.type === 'folder') && it.target.trim())
        .map((it) => ({
          id: it.id,
          target: it.target,
          item_type: it.type,
        }));

      if (targets.length === 0) {
        setProcessStatusMap({});
        return;
      }

      const statusMap = await invoke<Record<string, LauncherProcessStatus>>(
        'detect_launcher_processes',
        { items: targets }
      );
      setProcessStatusMap(statusMap || {});
    } catch (err) {
      console.warn('Process detection cycle failed:', err);
    }
  }, [storage.items]);

  // 前台聚焦低功耗轻量节流轮询 (2.5s)
  useEffect(() => {
    refreshProcessStatus();
    const interval = setInterval(() => {
      if (!document.hidden) {
        refreshProcessStatus();
      }
    }, 2500);

    const handleFocus = () => {
      refreshProcessStatus();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refreshProcessStatus]);

  // 关闭单项（应用进程或文件夹窗口）
  const handleTerminateProcess = useCallback(
    async (item: LauncherItem, e?: React.MouseEvent) => {
      if (e) {
        e.stopPropagation();
      }
      const status = processStatusMap[item.id];
      const pids = status?.pids || [];
      const hwnds = status?.window_handles || [];
      if (!status || !status.is_running || (pids.length === 0 && hwnds.length === 0)) {
        return;
      }

      setTerminatingItemIds((prev) => ({ ...prev, [item.id]: true }));
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        let count = 0;
        if (pids.length > 0) {
          count += await invoke<number>('terminate_launcher_processes', { pids });
        }
        if (hwnds.length > 0) {
          count += await invoke<number>('close_launcher_windows', { hwnds });
        }
        appendLog(item.name, 'warn', `已关闭【${item.name}】(${count})`);
        setFeedback({
          type: 'success',
          message: `已关闭【${item.name}】`,
        });
        setTimeout(refreshProcessStatus, 300);
      } catch (err: any) {
        appendLog(item.name, 'error', `关闭失败: ${err?.message || err}`);
        setFeedback({
          type: 'error',
          message: `关闭失败: ${err?.message || err}`,
        });
      } finally {
        setTerminatingItemIds((prev) => ({ ...prev, [item.id]: false }));
      }
    },
    [processStatusMap, appendLog, refreshProcessStatus]
  );

  // 关闭组合关联的所有运行项（应用 + 文件夹）
  const handleTerminateComboSuite = useCallback(
    async (combo: LauncherItem, e?: React.MouseEvent) => {
      if (e) {
        e.stopPropagation();
      }
      const subItemIds = combo.bundleItemIds || [];
      const pidsToKill: number[] = [];
      const hwndsToClose: number[] = [];
      for (const subId of subItemIds) {
        const st = processStatusMap[subId];
        if (st && st.is_running) {
          pidsToKill.push(...(st.pids || []));
          hwndsToClose.push(...(st.window_handles || []));
        }
      }

      if (pidsToKill.length === 0 && hwndsToClose.length === 0) {
        return;
      }

      setTerminatingItemIds((prev) => ({ ...prev, [combo.id]: true }));
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        let count = 0;
        if (pidsToKill.length > 0) {
          count += await invoke<number>('terminate_launcher_processes', { pids: pidsToKill });
        }
        if (hwndsToClose.length > 0) {
          count += await invoke<number>('close_launcher_windows', { hwnds: hwndsToClose });
        }
        appendLog(combo.name, 'warn', `已关闭组合【${combo.name}】(${count})`);
        setFeedback({
          type: 'success',
          message: `已关闭组合【${combo.name}】`,
        });
        setTimeout(refreshProcessStatus, 300);
      } catch (err: any) {
        appendLog(combo.name, 'error', `关闭组合失败: ${err?.message || err}`);
        setFeedback({
          type: 'error',
          message: `关闭组合失败: ${err?.message || err}`,
        });
      } finally {
        setTerminatingItemIds((prev) => ({ ...prev, [combo.id]: false }));
      }
    },
    [processStatusMap, appendLog, refreshProcessStatus]
  );

  // 全部关闭所有运行中的应用与文件夹
  const handleTerminateAllProcesses = useCallback(async () => {
    const pidSet = new Set<number>();
    const hwndSet = new Set<number>();
    for (const st of Object.values(processStatusMap)) {
      if (st?.is_running) {
        for (const pid of st.pids || []) {
          pidSet.add(pid);
        }
        for (const hwnd of st.window_handles || []) {
          hwndSet.add(hwnd);
        }
      }
    }
    const allPids = Array.from(pidSet);
    const allHwnds = Array.from(hwndSet);
    if (allPids.length === 0 && allHwnds.length === 0) return;

    setIsTerminatingAll(true);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      let count = 0;
      if (allPids.length > 0) {
        count += await invoke<number>('terminate_launcher_processes', { pids: allPids });
      }
      if (allHwnds.length > 0) {
        count += await invoke<number>('close_launcher_windows', { hwnds: allHwnds });
      }
      appendLog('运行清单', 'warn', `已全部关闭 (${count})`);
      setFeedback({
        type: 'success',
        message: '已全部关闭',
      });
      setTimeout(refreshProcessStatus, 300);
    } catch (err: any) {
      appendLog('运行清单', 'error', `全部关闭失败: ${err?.message || err}`);
      setFeedback({
        type: 'error',
        message: `关闭失败: ${err?.message || err}`,
      });
    } finally {
      setIsTerminatingAll(false);
    }
  }, [processStatusMap, appendLog, refreshProcessStatus]);

  // 计算全局运行中的纳入项总数（应用 + 文件夹）
  const totalRunningAppsCount = useMemo(() => {
    return storage.items.filter(
      (it) => (it.type === 'app' || it.type === 'folder') && processStatusMap[it.id]?.is_running
    ).length;
  }, [storage.items, processStatusMap]);

  // 一键全启动 (当前分类全部项目)
  const handleBatchLaunchAll = useCallback(async () => {
    if (currentItems.length === 0) return;
    appendLog(
      activeCategory.name,
      'info',
      `正在一键唤起【${activeCategory.name}】分类下全部 ${currentItems.length} 个项目...`
    );
    setFeedback({
      type: 'success',
      message: `正在一键唤起【${activeCategory.name}】分类下全部 ${currentItems.length} 个项目...`,
    });
    for (const item of currentItems) {
      await handleLaunchItem(item);
      await new Promise((r) => setTimeout(r, 150));
    }
    appendLog(
      activeCategory.name,
      'success',
      `【${activeCategory.name}】分类下 ${currentItems.length} 个项目批次调度完成`
    );
  }, [currentItems, activeCategory, handleLaunchItem, appendLog]);

  // 启动多选模式下勾选的所选项
  const handleLaunchSelected = useCallback(async () => {
    const selectedItems = currentItems.filter((i) => selectedItemIds.includes(i.id));
    if (selectedItems.length === 0) return;
    appendLog(
      '多选启动',
      'info',
      `正在启动勾选的 ${selectedItems.length} 个项目: ${selectedItems.map((s) => s.name).join(', ')}...`
    );
    setFeedback({
      type: 'success',
      message: `正在启动勾选的 ${selectedItems.length} 个项目...`,
    });
    for (const item of selectedItems) {
      await handleLaunchItem(item);
      await new Promise((r) => setTimeout(r, 150));
    }
    appendLog(
      '多选启动',
      'success',
      `勾选的 ${selectedItems.length} 个项目批次调度完成`
    );
  }, [currentItems, selectedItemIds, handleLaunchItem, appendLog]);

  // 多选即时分屏平铺启动 (免预先保存直接四分屏/双分屏/三分屏)
  const handleLaunchSelectedWithTiling = useCallback(async () => {
    const selectedItems = currentItems.filter((i) => selectedItemIds.includes(i.id));
    if (selectedItems.length < 2) return;

    const layoutType: WindowTilingLayout =
      selectedItems.length === 4 ? 'grid-4' : selectedItems.length === 2 ? 'split-h' : 'main-aside-3';
    const preset = LAYOUT_PRESETS.find((p) => p.id === layoutType) || LAYOUT_PRESETS[0];

    appendLog(
      '分屏调度',
      'info',
      `正在以【${preset.name}】模式启动所选 ${selectedItems.length} 个项目并自动吸附平铺: ${selectedItems.map((s) => s.name).join(', ')}...`
    );
    setFeedback({
      type: 'success',
      message: `正在以【${preset.name}】启动所选 ${selectedItems.length} 项并自动吸附平铺...`,
    });

    for (let i = 0; i < selectedItems.length; i++) {
      await handleLaunchItem(selectedItems[i]);
      if (i < selectedItems.length - 1) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    // 等待 350ms 后调用原生 arrange_combo_windows
    await new Promise((r) => setTimeout(r, 350));
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const targetMon = systemMonitors.find((m) => m.index === multiSelectMonitorIndex);
      const monDesc = targetMon ? targetMon.name : '当前屏幕';

      const specs = preset.slots
        .slice(0, selectedItems.length)
        .map((slot, idx) => ({
          item_id: selectedItems[idx].id,
          item_name: selectedItems[idx].name,
          target: selectedItems[idx].target,
          x_ratio: slot.xRatio,
          y_ratio: slot.yRatio,
          w_ratio: slot.wRatio,
          h_ratio: slot.hRatio,
        }));

      const placedCount = await invoke<number>('arrange_combo_windows', {
        specs,
        targetMonitorIndex: multiSelectMonitorIndex,
      });
      appendLog(
        '分屏调度',
        'success',
        `分屏编排完成: 成功停靠 ${placedCount}/${specs.length} 个窗口至 ${monDesc}`
      );
      setFeedback({
        type: 'success',
        message: `【${preset.name}】无缝平铺完成 (成功停靠至 ${monDesc})`,
      });
    } catch (err: any) {
      appendLog('分屏调度', 'warn', `分屏编排提示: ${err?.message || err}`);
    }

    setIsSelectMode(false);
    setSelectedItemIds([]);
  }, [currentItems, selectedItemIds, handleLaunchItem, appendLog]);

  // 多选切换勾选
  const handleToggleSelectItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // 全选 / 取消全选
  const handleSelectAll = () => {
    if (selectedItemIds.length === currentItems.length) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(currentItems.map((i) => i.id));
    }
  };

  // ==================== 分类增删改 ====================

  const handleConfirmCreateCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    const newCatId = `cat-${Date.now()}`;
    const newCat: LauncherCategory = {
      id: newCatId,
      name: trimmed,
      createdAt: Date.now(),
    };
    setStorage((prev) => ({
      ...prev,
      categories: [...prev.categories, newCat],
      activeCategoryId: newCatId,
    }));
    setActiveCategoryId(newCatId);
    setNewCategoryName('');
    setIsCreatingCategory(false);
  };

  const handleConfirmRenameCategory = (id: string) => {
    const trimmed = editingCategoryName.trim();
    if (!trimmed) {
      setRenamingCategoryId(null);
      return;
    }
    setStorage((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        c.id === id ? { ...c, name: trimmed } : c
      ),
    }));
    setRenamingCategoryId(null);
    setEditingCategoryName('');
  };

  const handleDeleteCategory = (id: string) => {
    const cat = storage.categories.find((c) => c.id === id);
    if (!cat) return;
    if (cat.isDefault) {
      alert('系统默认分类不可删除！');
      return;
    }
    const defaultCat =
      storage.categories.find((c) => c.isDefault)?.id ||
      DEFAULT_LAUNCHER_CATEGORY_ID;

    setStorage((prev) => deleteCategoryAndCleanGroups(prev, id, defaultCat));

    if (activeCategoryId === id) {
      setActiveCategoryId(defaultCat);
    }
  };

  // ==================== 分类内通用二级子分组增删改与归组 ====================

  const handleConfirmCreateSubGroup = () => {
    const trimmed = newSubGroupName.trim();
    if (!trimmed) return;
    const now = Date.now();
    const idSuffix = Math.random().toString(36).slice(2, 6);
    const createdId = `grp-${now}-${idSuffix}`;
    setStorage((prev) =>
      createSubGroupInStorage(prev, activeCategoryId, trimmed, now, idSuffix).nextStorage
    );
    collapsible.expand(makeSectionCollapseKey(activeCategoryId, 'group', createdId));
    setNewSubGroupName('');
    setIsCreatingSubGroup(false);
    setFeedback({ type: 'success', message: `已新建子分组「${trimmed}」` });
  };

  const handleConfirmRenameSubGroup = (groupId: string) => {
    const trimmed = editingSubGroupName.trim();
    if (!trimmed) {
      setRenamingSubGroupId(null);
      return;
    }
    setStorage((prev) => renameSubGroupInStorage(prev, groupId, trimmed));
    setRenamingSubGroupId(null);
    setEditingSubGroupName('');
  };

  const handleDeleteSubGroup = (groupId: string, groupName: string) => {
    setStorage((prev) => removeSubGroupSafely(prev, groupId));
    collapsible.removeKey(makeSectionCollapseKey(activeCategoryId, 'group', groupId));
    collapsible.expand(makeSectionCollapseKey(activeCategoryId, 'ungrouped'));
    setFeedback({
      type: 'success',
      message: `已解散分组「${groupName}」，组内启动项已移回未分组`,
    });
  };

  const handleMoveItemsToSubGroup = (
    itemIds: string[],
    targetGroupId: string | undefined,
    targetGroupName?: string
  ) => {
    if (itemIds.length === 0) return;
    setStorage((prev) =>
      moveItemsToSubGroup(prev, itemIds, activeCategoryId, targetGroupId, Date.now())
    );
    collapsible.expand(
      targetGroupId
        ? makeSectionCollapseKey(activeCategoryId, 'group', targetGroupId)
        : makeSectionCollapseKey(activeCategoryId, 'ungrouped')
    );
    setIsBatchGroupMenuOpen(false);
    setActiveMenuDocId(null);
    setFeedback({
      type: 'success',
      message: targetGroupId
        ? `已移入「${targetGroupName || '目标分组'}」(${itemIds.length} 项)`
        : `已移回未分组 (${itemIds.length} 项)`,
    });
  };

  const handleBatchCreateAndMoveSubGroup = () => {
    const trimmed = batchNewGroupName.trim();
    if (!trimmed || selectedStandardItemIds.length === 0) return;
    const now = Date.now();
    const idSuffix = Math.random().toString(36).slice(2, 6);
    const createdId = `grp-${now}-${idSuffix}`;
    setStorage((prev) => {
      const { nextStorage, createdGroup } = createSubGroupInStorage(
        prev,
        activeCategoryId,
        trimmed,
        now,
        idSuffix
      );
      if (!createdGroup) return prev;
      return moveItemsToSubGroup(
        nextStorage,
        selectedStandardItemIds,
        activeCategoryId,
        createdGroup.id,
        now
      );
    });
    collapsible.expand(makeSectionCollapseKey(activeCategoryId, 'group', createdId));
    setBatchNewGroupName('');
    setIsBatchGroupMenuOpen(false);
    setIsSelectMode(false);
    setSelectedItemIds([]);
    setFeedback({
      type: 'success',
      message: `已创建分组「${trimmed}」并移入 ${selectedStandardItemIds.length} 项`,
    });
  };

  // ==================== 启动项增删改查 ====================

  const handleOpenAddModal = (presetGroupId = '') => {
    setEditingItem(null);
    setFormName('');
    setFormType('app');
    setFormTarget('');
    setFormArgs('');
    setFormWorkingDir('');
    setFormDescription('');
    setFormCategoryId(activeCategoryId);
    setFormGroupId(presetGroupId);
    setFormBundleItemIds([]);
    setIsItemModalOpen(true);
  };

  const handleOpenEditModal = (item: LauncherItem) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormType(item.type);
    setFormTarget(item.target);
    setFormArgs(item.args || '');
    setFormWorkingDir(item.workingDir || '');
    setFormDescription(item.description || '');
    setFormCategoryId(item.categoryId);
    setFormGroupId(item.groupId || '');
    setFormBundleItemIds(item.bundleItemIds || []);
    setIsItemModalOpen(true);
  };

  // 打开组合创建模态框 (支持传入预设选中的子项 ID 列表)
  const handleOpenCreateComboModal = (initialItemIds: string[] = []) => {
    setEditingComboItem(null);
    setComboFormName('');
    setComboFormCategoryId(activeCategoryId);
    setComboFormItemIds(initialItemIds);
    setComboItemSearch('');
    const defaultLayout: WindowTilingLayout =
      initialItemIds.length >= 4 ? 'grid-4' : initialItemIds.length === 2 ? 'split-h' : 'grid-4';
    setComboLayoutEnabled(initialItemIds.length >= 2);
    setComboLayoutType(defaultLayout);
    setComboSlotAssignments(autoAssignSlots(defaultLayout, initialItemIds));
    const primIdx = systemMonitors.findIndex((m) => m.isPrimary);
    setComboTargetMonitorIndex(primIdx >= 0 ? primIdx : 0);
    setIsComboModalOpen(true);
  };

  // 打开现有组合编辑模态框
  const handleOpenEditComboModal = (item: LauncherItem) => {
    setEditingComboItem(item);
    setComboFormName(item.name);
    setComboFormCategoryId(item.categoryId);
    const itemIds = item.bundleItemIds || [];
    setComboFormItemIds(itemIds);
    setComboItemSearch('');
    if (item.windowLayout?.enabled) {
      setComboLayoutEnabled(true);
      setComboLayoutType(item.windowLayout.layout);
      setComboTargetMonitorIndex(item.windowLayout.targetMonitorIndex ?? 0);
      const assignments: Record<string, string> = {};
      item.windowLayout.slots.forEach((s) => {
        assignments[s.slotId] = s.targetItemId;
      });
      setComboSlotAssignments(assignments);
    } else {
      setComboLayoutEnabled(false);
      setComboLayoutType('grid-4');
      setComboTargetMonitorIndex(0);
      setComboSlotAssignments(autoAssignSlots('grid-4', itemIds));
    }
    setIsComboModalOpen(true);
  };

  // 组合保存逻辑
  const handleSaveCombo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = comboFormName.trim();
    if (!trimmedName) {
      alert('请输入组合名称！');
      return;
    }
    if (comboFormItemIds.length === 0) {
      alert('请至少勾选一个包含在组合中的应用或脚本！');
      return;
    }

    const now = Date.now();
    const curPreset = LAYOUT_PRESETS.find((p) => p.id === comboLayoutType) || LAYOUT_PRESETS[0];
    const slotsConfig: WindowSlotConfig[] = curPreset.slots
      .map((slot) => ({
        slotId: slot.slotId,
        name: slot.name,
        targetItemId: comboSlotAssignments[slot.slotId] || '',
        xRatio: slot.xRatio,
        yRatio: slot.yRatio,
        wRatio: slot.wRatio,
        hRatio: slot.hRatio,
      }))
      .filter((slot) => slot.targetItemId && comboFormItemIds.includes(slot.targetItemId));

    const windowLayoutConfig: WindowLayoutConfig | undefined = comboLayoutEnabled
      ? {
          enabled: slotsConfig.length > 0,
          layout: comboLayoutType,
          slots: slotsConfig,
          targetMonitorIndex: comboTargetMonitorIndex,
        }
      : undefined;

    if (editingComboItem) {
      // 更新现有组合
      setStorage((prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          i.id === editingComboItem.id
            ? {
                ...i,
                name: trimmedName,
                type: 'bundle',
                target: '启动组合套件',
                categoryId: comboFormCategoryId,
                bundleItemIds: comboFormItemIds,
                windowLayout: windowLayoutConfig,
                updatedAt: now,
              }
            : i
        ),
      }));
      setFeedback({
        type: 'success',
        message: `组合【${trimmedName}】更新成功 (包含 ${comboFormItemIds.length} 项)`,
      });
    } else {
      // 新建组合
      const newComboItem: LauncherItem = {
        id: `combo-${now}-${Math.random().toString(36).slice(2, 6)}`,
        categoryId: comboFormCategoryId || activeCategoryId,
        name: trimmedName,
        type: 'bundle',
        target: '启动组合套件',
        bundleItemIds: comboFormItemIds,
        windowLayout: windowLayoutConfig,
        createdAt: now,
        updatedAt: now,
      };
      setStorage((prev) => ({
        ...prev,
        items: [newComboItem, ...prev.items],
      }));
      collapsible.expand(
        makeSectionCollapseKey(comboFormCategoryId || activeCategoryId, 'bundles')
      );
      setFeedback({
        type: 'success',
        message: `组合【${trimmedName}】创建成功 (包含 ${comboFormItemIds.length} 项)`,
      });
    }

    setIsComboModalOpen(false);
    setEditingComboItem(null);
    if (isSelectMode) {
      setIsSelectMode(false);
      setSelectedItemIds([]);
    }
  };

  // 智能拉起 Windows 系统资源管理器选择文件或目录 (REQ-LAUNCHER-NATIVE-PICKER-01)
  const handlePickFile = async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const isFolder = formType === 'folder';
      const pickedPath = await invoke<string | null>('pick_launcher_file', {
        isFolder,
      });

      if (!pickedPath) return;

      // 规范化路径：统一使用标准反斜杠，并去除首尾空白与包裹的双引号
      const cleanPath = pickedPath.trim().replace(/^"(.*)"$/, '$1').replace(/\//g, '\\');
      setFormTarget(cleanPath);

      // 智能提取文件名或目录名作为推荐默认名称
      const pathSegments = cleanPath.split('\\').filter(Boolean);
      const baseName = pathSegments.pop() || '';
      const dotIndex = baseName.lastIndexOf('.');
      const pureName = isFolder
        ? baseName
        : dotIndex > 0
        ? baseName.slice(0, dotIndex)
        : baseName;

      if (!formName.trim()) {
        setFormName(pureName);
      }

      // 依据类型与扩展名智能自动纠偏类型
      if (isFolder) {
        setFormType('folder');
      } else {
        const ext = dotIndex > 0 ? baseName.slice(dotIndex + 1).toLowerCase() : '';
        if (['exe', 'lnk'].includes(ext)) {
          setFormType('app');
        } else if (['bat', 'cmd', 'ps1'].includes(ext)) {
          setFormType('script');
        }
      }
    } catch (err) {
      console.error('Failed to pick launcher file:', err);
    }
  };

  const handleSaveItem = async () => {
    const trimmedName = formName.trim();
    let trimmedTarget = formTarget.trim();

    if (!trimmedName) {
      alert('请填写启动项名称！');
      return;
    }

    if (formType !== 'bundle' && !trimmedTarget) {
      alert('请填写目标路径、网址或脚本指令！');
      return;
    }

    // 针对本地文件、可执行程序与文件夹，统一规范化路径：剥离首尾多余双引号并将正斜杠转换为 Windows 标准反斜杠
    const strippedScriptCandidate = trimmedTarget.replace(/^"(.*)"$/, '$1').trim();
    const isScriptFileTarget =
      formType === 'script' &&
      /\.(bat|cmd|ps1)$/i.test(strippedScriptCandidate);

    if (formType === 'app' || formType === 'folder' || isScriptFileTarget) {
      trimmedTarget = strippedScriptCandidate.replace(/\//g, '\\');
    }

    let effectiveWorkingDir = formWorkingDir.trim();
    if (!effectiveWorkingDir && isScriptFileTarget) {
      const parentDir = trimmedTarget.replace(/[\\/][^\\/]+$/, '');
      if (parentDir && parentDir !== trimmedTarget) {
        effectiveWorkingDir = parentDir;
      }
    }

    if (formType === 'bundle' && formBundleItemIds.length === 0) {
      alert('请至少勾选一个包含在捆绑套件中的应用或脚本！');
      return;
    }

    const now = Date.now();
    let targetIcon = editingItem?.icon;

    // 若修改了目标且为应用，尝试提取新图标
    if (formType === 'app' && (!targetIcon || editingItem?.target !== trimmedTarget)) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const iconDataUrl = await invoke<string>('get_app_icon', {
          target: trimmedTarget,
        });
        if (iconDataUrl && iconDataUrl.startsWith('data:image/')) {
          targetIcon = iconDataUrl;
        }
      } catch (_e) {
        // ignore
      }
    }

    const resolvedTargetCategoryId = formCategoryId || activeCategoryId;
    const resolvedGroupId =
      formType === 'bundle'
        ? undefined
        : formGroupId &&
          (storage.groups || []).some(
            (g) => g.id === formGroupId && g.categoryId === resolvedTargetCategoryId
          )
        ? formGroupId
        : undefined;

    if (editingItem) {
      // 更新现有项
      setStorage((prev) => ({
        ...prev,
        items: prev.items.map((i) =>
          i.id === editingItem.id
            ? {
                ...i,
                name: trimmedName,
                type: formType,
                target: formType === 'bundle' ? '捆绑启动组合' : trimmedTarget,
                args: formArgs.trim() || undefined,
                workingDir: effectiveWorkingDir || undefined,
                description: formDescription.trim() || undefined,
                categoryId: resolvedTargetCategoryId,
                groupId: resolvedGroupId,
                icon: targetIcon,
                bundleItemIds: formType === 'bundle' ? formBundleItemIds : undefined,
                updatedAt: now,
              }
            : i
        ),
      }));
    } else {
      // 新建项
      const newItem: LauncherItem = {
        id: `item-${now}-${Math.random().toString(36).slice(2, 6)}`,
        categoryId: resolvedTargetCategoryId,
        groupId: resolvedGroupId,
        name: trimmedName,
        type: formType,
        target: formType === 'bundle' ? '捆绑启动组合' : trimmedTarget,
        args: formArgs.trim() || undefined,
        workingDir: effectiveWorkingDir || undefined,
        description: formDescription.trim() || undefined,
        icon: targetIcon,
        bundleItemIds: formType === 'bundle' ? formBundleItemIds : undefined,
        createdAt: now,
        updatedAt: now,
      };

      setStorage((prev) => ({
        ...prev,
        items: [newItem, ...prev.items],
      }));
    }

    // 新建或归组到折叠区块时自动展开目标区块，避免操作后看不见
    collapsible.expand(
      formType === 'bundle'
        ? makeSectionCollapseKey(resolvedTargetCategoryId, 'bundles')
        : resolvedGroupId
        ? makeSectionCollapseKey(resolvedTargetCategoryId, 'group', resolvedGroupId)
        : makeSectionCollapseKey(resolvedTargetCategoryId, 'ungrouped')
    );

    setIsItemModalOpen(false);
  };

  const handleDeleteItem = (id: string) => {
    setStorage((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== id),
    }));
    collapsible.removeKey(makeComboCollapseKey(id));
  };

  // 单项启动卡片统一渲染（供自定义子分组与未分组区复用，零克隆）
  const renderStandardItemTile = (item: LauncherItem) => {
    const badge = renderTypeBadge(item.type);
    const isRunning = runningItemIds[item.id];
    const procStatus = processStatusMap[item.id];
    const isTerminating = terminatingItemIds[item.id];
    const isMenuOpen = activeMenuDocId === item.id;
    const isSelected = selectedItemIds.includes(item.id);

    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        onClick={() => {
          if (isSelectMode) {
            handleToggleSelectItem(item.id);
          } else {
            handleLaunchItem(item);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isSelectMode) {
              handleToggleSelectItem(item.id);
            } else {
              handleLaunchItem(item);
            }
          }
        }}
        title={item.target ? `${item.name}\n${item.target}` : item.name}
        className={`group relative flex flex-col justify-between h-backdrop-sm rounded-modal cursor-pointer transition-all p-3 select-none ${
          isMenuOpen ? 'z-30' : ''
        } ${
          isSelectMode && isSelected
            ? 'border border-brand-primary bg-brand-subtle'
            : `vk-tile ${procStatus?.is_running ? '!border-t-intent-success/35' : ''}`
        }`}
      >
        {/* 顶栏：类型文字 / 右上角柔和运行态微环灯（悬停变×）+ 菜单 */}
        <div className="flex items-center justify-between gap-1.5 h-5">
          {isSelectMode ? (
            <div
              className={`w-4 h-4 rounded-micro border flex items-center justify-center transition-colors ${
                isSelected
                  ? 'bg-brand-primary border-brand-primary text-fg-on-brand'
                  : 'border-border-strong bg-canvas-inset'
              }`}
            >
              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
            </div>
          ) : (
            <span className="text-ui-2xs text-fg-subtle opacity-0 group-hover:opacity-100 transition-opacity">
              {badge.label}
            </span>
          )}

          {!isSelectMode && (
            <div
              role="presentation"
              className="flex items-center gap-1 flex-shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              {procStatus?.is_running && (
                <button
                  type="button"
                  onClick={(e) => handleTerminateProcess(item, e)}
                  title="运行中 · 点击关闭"
                  className="group/proc w-5 h-5 rounded-full flex items-center justify-center transition-colors cursor-pointer hover:bg-intent-danger/20"
                >
                  {isTerminating ? (
                    <Loader2 className="w-3 h-3 animate-spin text-intent-danger-fg" />
                  ) : (
                    <>
                      <span className="flex group-hover/proc:hidden w-1.5 h-1.5 rounded-full bg-intent-success ring-2 ring-intent-success/20" />
                      <X className="hidden group-hover/proc:inline w-3 h-3 text-intent-danger-fg stroke-[2.5]" />
                    </>
                  )}
                </button>
              )}

              <div className="relative flex-shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenuDocId(isMenuOpen ? null : item.id);
                  }}
                  title="更多操作"
                  className={`w-6 h-6 rounded-item flex items-center justify-center cursor-pointer transition-opacity ${
                    isMenuOpen
                      ? 'opacity-100 bg-mist-hover text-fg-primary'
                      : 'text-fg-muted hover:text-fg-primary hover:bg-mist-hover opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                  }`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>

                {isMenuOpen && (
                  <div className="absolute right-0 top-full mt-1 w-36 rounded-panel vk-surface-popover py-1 z-30">
                    {procStatus?.is_running && (
                      <>
                        <button
                          onClick={() => {
                            handleTerminateProcess(item);
                            setActiveMenuDocId(null);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-intent-danger-fg hover:bg-intent-danger/[0.12]"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>结束 ({procStatus.instance_count})</span>
                        </button>
                        <div className="h-px bg-border-subtle my-1" />
                      </>
                    )}
                    <button
                      onClick={() => {
                        handleOpenEditModal(item);
                        setActiveMenuDocId(null);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>编辑</span>
                    </button>
                    {categorySubGroups.length > 0 && (
                      <>
                        <div className="h-px bg-border-subtle my-1" />
                        <div className="px-3 py-0.5 text-ui-2xs text-fg-muted">移至分组</div>
                        {categorySubGroups.map((grp) => {
                          const isCurrent = item.groupId === grp.id;
                          return (
                            <button
                              key={grp.id}
                              type="button"
                              disabled={isCurrent}
                              onClick={() =>
                                handleMoveItemsToSubGroup([item.id], grp.id, grp.name)
                              }
                              className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors ${
                                isCurrent
                                  ? 'text-brand-primary cursor-default'
                                  : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                              }`}
                            >
                              <span className="truncate">{grp.name}</span>
                              {isCurrent && <Check className="w-3 h-3 shrink-0" />}
                            </button>
                          );
                        })}
                        {item.groupId && (
                          <button
                            type="button"
                            onClick={() => handleMoveItemsToSubGroup([item.id], undefined)}
                            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
                          >
                            <span>移出分组</span>
                          </button>
                        )}
                      </>
                    )}
                    <div className="h-px bg-border-subtle my-1" />
                    <button
                      onClick={() => {
                        handleDeleteItem(item.id);
                        setActiveMenuDocId(null);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-intent-danger-fg hover:bg-intent-danger/[0.12]"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>删除</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 核心视觉焦点：纯净居中 40x40 宝石色图标 + 名称 */}
        <div className="my-auto flex flex-col items-center justify-center min-w-0">
          <div className="w-10 h-10 flex items-center justify-center shrink-0 relative">
            {item.icon && item.icon.startsWith('data:image/') ? (
              <div className="w-10 h-10 rounded-surface bg-gradient-to-b from-white/[0.06] to-black/20 border border-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_2px_6px_rgba(0,0,0,0.28)] flex items-center justify-center">
                <img
                  src={item.icon}
                  alt={item.name}
                  className="w-8 h-8 object-contain rounded-control"
                />
              </div>
            ) : (
              <div
                className={`w-10 h-10 rounded-surface border flex items-center justify-center transition-all ${badge.medallion}`}
              >
                <badge.Icon className="w-5 h-5" />
              </div>
            )}
          </div>

          <h3 className="mt-2.5 text-ui-md font-medium truncate max-w-full text-center px-1 text-fg-primary">
            {item.name}
          </h3>
        </div>

        {/* 底部极简状态位 */}
        <div className="h-3.5 flex items-center justify-center text-ui-2xs">
          {isRunning && (
            <span className="flex items-center gap-1 text-brand-primary font-medium">
              <Loader2 className="w-2.5 h-2.5 animate-spin" />
              <span>启动中</span>
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={launcherContainerRef}
      className="flex-1 flex w-full overflow-hidden vk-stage-ambient select-none relative min-w-0"
    >
      {/* ================= 左侧分类管理侧栏（可拖拽自由伸缩，总宽守恒） ================= */}
      <div
        style={{ width: categoryPanelResize.width }}
        className="vk-seam-r vk-sidebar-surface flex flex-col shrink-0 min-w-0 overflow-hidden"
      >
        {/* 侧栏顶标：严格对齐 h-header 水平基线 */}
        <div className="h-header px-3.5 vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <XuanshuLauncherIcon tone="subtle" className="w-icon-sm h-icon-sm shrink-0" />
            <h2 className="text-ui font-semibold text-fg-primary tracking-tight shrink-0 whitespace-nowrap">
              快速启动
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsCreatingCategory(true);
              setNewCategoryName('');
            }}
            title="新建启动分类"
            className="flex items-center gap-1 h-7 px-2 rounded-control text-xs font-medium vk-btn-ghost shrink-0 whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5 shrink-0 text-fg-secondary" />
            <span>分类</span>
          </button>
        </div>

        {/* 分类创建输入框 */}
        {isCreatingCategory && (
          <div className="px-2.5 pt-2.5">
            <div className="flex items-center gap-1 p-1 rounded-control bg-canvas-inset border border-brand-primary">
              <input
                type="text"
                autoFocus
                placeholder="分类名称..."
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmCreateCategory();
                  if (e.key === 'Escape') setIsCreatingCategory(false);
                }}
                className="w-full bg-transparent px-1.5 py-0.5 text-xs text-fg-primary placeholder-fg-muted outline-none"
              />
              <button
                onClick={handleConfirmCreateCategory}
                className="p-1 text-brand-primary hover:bg-mist-hover rounded-micro"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIsCreatingCategory(false)}
                className="p-1 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-micro"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* 分类列表 */}
        <div className="flex-1 overflow-y-auto px-2 py-2.5 space-y-0.5">
          {storage.categories.map((cat) => {
            const isActive = cat.id === activeCategoryId;
            const count = categoryCounts[cat.id] || 0;
            const isRenaming = renamingCategoryId === cat.id;

            return (
              <div
                key={cat.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setActiveCategoryId(cat.id);
                  setIsCreatingSubGroup(false);
                  setRenamingSubGroupId(null);
                  setIsBatchGroupMenuOpen(false);
                  setIsOverflowToolsOpen(false);
                  setActiveMenuDocId(null);
                  if (isSelectMode) setSelectedItemIds([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveCategoryId(cat.id);
                    setIsCreatingSubGroup(false);
                    setRenamingSubGroupId(null);
                    setIsBatchGroupMenuOpen(false);
                    setIsOverflowToolsOpen(false);
                    setActiveMenuDocId(null);
                    if (isSelectMode) setSelectedItemIds([]);
                  }
                }}
                className={`group relative flex items-center justify-between px-2.5 py-1.5 rounded-track cursor-pointer text-ui-md transition-all ${
                  isActive
                    ? 'vk-seg-active text-fg-primary font-medium'
                    : 'border border-transparent text-fg-secondary hover:text-fg-primary hover:bg-mist-hover'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Folder
                    className={`w-3.5 h-3.5 flex-shrink-0 ${
                      isActive ? 'text-brand-primary' : 'text-fg-muted group-hover:text-fg-secondary'
                    }`}
                  />
                  {isRenaming ? (
                    <input
                      type="text"
                      value={editingCategoryName}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmRenameCategory(cat.id);
                        if (e.key === 'Escape') setRenamingCategoryId(null);
                      }}
                      onBlur={() => handleConfirmRenameCategory(cat.id)}
                      className="vk-input rounded-micro px-1.5 py-0.5 text-xs w-28"
                    />
                  ) : (
                    <span className="truncate">{cat.name}</span>
                  )}
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <span className="text-ui-xs tabular-nums px-1 text-fg-muted/75">
                    {count}
                  </span>
                  {!cat.isDefault && (
                    <div
                      role="presentation"
                      className="hidden group-hover:flex items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => {
                          setRenamingCategoryId(cat.id);
                          setEditingCategoryName(cat.name);
                        }}
                        title="重命名分类"
                        className="p-1 text-fg-muted hover:text-fg-primary hover:bg-mist-hover rounded-micro"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => handleDeleteCategory(cat.id)}
                        title="删除分类"
                        className="p-1 text-fg-muted hover:text-intent-danger-fg hover:bg-intent-danger/[0.12] rounded-micro"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <PanelResizeHandle
        isDragging={categoryPanelResize.isDragging}
        onPointerDown={categoryPanelResize.handlePointerDown}
        onDoubleClick={categoryPanelResize.resetWidth}
        onKeyDown={categoryPanelResize.handleKeyDown}
        ariaLabel="调整快速启动分类栏宽度"
      />

      {/* ================= 右侧启动项卡片大盘 ================= */}
      <div
        ref={centerStageRef}
        className="flex-1 flex flex-col min-w-0 vk-stage-ambient overflow-hidden"
      >
        {/* 顶部工具栏：严格对齐 h-header，采用 L1 统一呼吸留白与容器宽三级退让，绝不侵占右侧边距 */}
        <div className="h-header vk-stage-gutter-x vk-header-bar flex items-center justify-between border-b border-border-subtle shrink-0 min-w-0 gap-3">
          {isSelectMode ? (
            <div className="flex items-center gap-1.5 min-w-0 shrink">
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-control text-xs font-medium bg-brand-subtle text-intent-info-fg border border-brand-border tabular-nums shrink-0 whitespace-nowrap">
                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                <span>已选 {selectedItemIds.length} 项</span>
              </span>
              <button
                type="button"
                onClick={handleSelectAll}
                className="px-2 py-1 rounded-control text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors whitespace-nowrap shrink-0"
              >
                {selectedItemIds.length === currentItems.length
                  ? isTightToolbar
                    ? '反选'
                    : '取消全选'
                  : isTightToolbar
                  ? '全选'
                  : '全选本类'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-col-min flex-1 overflow-hidden">
              <h2
                title={activeCategory?.name || '默认工具'}
                className="text-ui font-semibold text-fg-primary tracking-tight truncate whitespace-nowrap"
              >
                {activeCategory?.name || '默认工具'}
              </h2>
              {showHeaderItemCount && (
                <span className="text-ui-115 tabular-nums text-fg-muted shrink-0 whitespace-nowrap">
                  {currentItems.length} 项
                </span>
              )}
            </div>
          )}

          {/* 右侧动作区 */}
          <div className="flex items-center gap-1.5 min-w-0 shrink-0 py-0.5">
            {isSelectMode ? (
              <>
                <div className="relative shrink-0">
                  <button
                    type="button"
                    disabled={selectedStandardItemIds.length === 0}
                    onClick={() => setIsBatchGroupMenuOpen((prev) => !prev)}
                    title="将所选单项批量移入子分组"
                    className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
                      isTightToolbar ? 'w-7 px-0' : 'px-2.5'
                    } ${
                      selectedStandardItemIds.length > 0
                        ? 'vk-btn text-fg-primary'
                        : 'bg-canvas-elevated/40 text-fg-subtle border border-border-subtle cursor-not-allowed'
                    }`}
                  >
                    <FolderInput className="w-3.5 h-3.5 shrink-0" />
                    {!isTightToolbar && <span>归组</span>}
                  </button>

                  {isBatchGroupMenuOpen && selectedStandardItemIds.length > 0 && (
                    <div className="absolute right-0 top-full mt-1.5 w-52 rounded-panel vk-surface-popover p-1.5 z-40 space-y-1">
                      {categorySubGroups.length > 0 ? (
                        <div className="max-h-40 overflow-y-auto space-y-0.5">
                          {categorySubGroups.map((grp) => (
                            <button
                              key={grp.id}
                              type="button"
                              onClick={() => {
                                handleMoveItemsToSubGroup(
                                  selectedStandardItemIds,
                                  grp.id,
                                  grp.name
                                );
                                setIsSelectMode(false);
                                setSelectedItemIds([]);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors text-left"
                            >
                              <Folder className="w-3.5 h-3.5 text-fg-muted shrink-0" />
                              <span className="truncate">{grp.name}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="px-2.5 py-1 text-ui-xs text-fg-muted">
                          暂无子分组，可在下方新建
                        </div>
                      )}

                      {categorySubGroups.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            handleMoveItemsToSubGroup(selectedStandardItemIds, undefined);
                            setIsSelectMode(false);
                            setSelectedItemIds([]);
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors text-left"
                        >
                          <X className="w-3.5 h-3.5 shrink-0" />
                          <span>移回未分组</span>
                        </button>
                      )}

                      <div className="h-px bg-border-subtle my-1" />
                      <div className="flex items-center gap-1 px-1 pb-0.5">
                        <input
                          type="text"
                          value={batchNewGroupName}
                          onChange={(e) => setBatchNewGroupName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleBatchCreateAndMoveSubGroup();
                            if (e.key === 'Escape') setIsBatchGroupMenuOpen(false);
                          }}
                          placeholder="新建分组并移入..."
                          className="flex-1 h-7 px-2 rounded-item vk-input text-ui-115 min-w-0"
                        />
                        <button
                          type="button"
                          onClick={handleBatchCreateAndMoveSubGroup}
                          disabled={!batchNewGroupName.trim()}
                          title="创建并归组"
                          className="h-7 px-2 rounded-item vk-btn-primary text-ui-xs font-medium shrink-0 disabled:opacity-40"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={selectedItemIds.length === 0}
                  onClick={() => handleOpenCreateComboModal(selectedItemIds)}
                  title="将已勾选项目保存为新组合"
                  className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
                    isCompactSelectToolbar ? 'w-7 px-0' : 'px-2.5'
                  } ${
                    selectedItemIds.length > 0
                      ? 'vk-btn text-fg-primary'
                      : 'bg-canvas-elevated/40 text-fg-subtle border border-border-subtle cursor-not-allowed'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  {!isCompactSelectToolbar && <span>保存为组合</span>}
                </button>

                {selectedItemIds.length >= 2 && selectedItemIds.length <= 4 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleLaunchSelectedWithTiling}
                      title="以分屏平铺方式启动所选项"
                      className={`flex items-center gap-1.5 h-7 rounded-control text-xs font-medium vk-btn-primary shrink-0 whitespace-nowrap ${
                        isCompactSelectToolbar ? 'px-2' : 'px-3'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isCompactSelectToolbar
                          ? `分屏 (${selectedItemIds.length})`
                          : selectedItemIds.length === 4
                          ? '四分屏启动 (4)'
                          : selectedItemIds.length === 2
                          ? '双分屏启动 (2)'
                          : '三分屏启动 (3)'}
                      </span>
                    </button>

                    {systemMonitors.length > 1 && !isTightToolbar && (
                      <div className="flex items-center gap-1 bg-canvas-inset px-1.5 h-7 rounded-control border border-border-subtle shrink-0">
                        {!isCompactSelectToolbar && (
                          <span className="text-ui-105 text-fg-muted px-1">屏幕</span>
                        )}
                        {systemMonitors.map((mon) => (
                          <button
                            key={mon.index}
                            type="button"
                            onClick={() => setMultiSelectMonitorIndex(mon.index)}
                            className={`px-1.5 py-0.5 rounded-micro text-ui-105 transition-colors whitespace-nowrap ${
                              multiSelectMonitorIndex === mon.index
                                ? 'bg-canvas-card text-fg-primary font-medium border border-border-default'
                                : 'text-fg-muted hover:text-fg-primary'
                            }`}
                          >
                            {isCompactSelectToolbar
                              ? `${mon.index + 1}`
                              : mon.isPrimary
                              ? `${mon.index + 1}(主)`
                              : `${mon.index + 1}(副)`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={selectedItemIds.length === 0}
                  onClick={handleLaunchSelected}
                  title="同时启动所选项目"
                  className={`flex items-center gap-1.5 h-7 rounded-control text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
                    isCompactSelectToolbar ? 'px-2' : 'px-2.5'
                  } ${
                    selectedItemIds.length > 0
                      ? 'bg-intent-success/[0.18] hover:bg-intent-success/[0.28] text-intent-success-fg border border-intent-success-border/35'
                      : 'bg-canvas-elevated/40 text-fg-subtle border border-border-subtle cursor-not-allowed'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">启动 ({selectedItemIds.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsSelectMode(false);
                    setIsBatchGroupMenuOpen(false);
                    setSelectedItemIds([]);
                  }}
                  title="退出多选模式"
                  className={`flex items-center justify-center gap-1 h-7 rounded-control text-xs vk-btn shrink-0 whitespace-nowrap ${
                    isCompactSelectToolbar ? 'w-7 px-0' : 'px-2.5'
                  }`}
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {!isCompactSelectToolbar && <span>退出</span>}
                </button>
              </>
            ) : (
              <>
                {/* 容器弹性搜索框（由 centerStageWidth 精确求解，摆脱视口断点锁死） */}
                <div
                  style={{ width: searchSlotWidth }}
                  className="relative shrink-0"
                >
                  <Search className="w-3.5 h-3.5 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={isCompactToolbar ? '搜索...' : '搜索启动项...'}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-7 vk-input rounded-control pl-8 pr-6 text-xs"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-fg-muted hover:text-fg-primary rounded"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {isTightToolbar ? (
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      aria-expanded={isOverflowToolsOpen}
                      aria-haspopup="menu"
                      onClick={() => setIsOverflowToolsOpen((prev) => !prev)}
                      title="更多工具"
                      className={`flex items-center justify-center w-7 h-7 rounded-control text-xs font-medium transition-colors shrink-0 ${
                        isOverflowToolsOpen
                          ? 'bg-mist-active text-fg-primary'
                          : 'vk-btn-ghost'
                      }`}
                    >
                      <MoreHorizontal className="w-3.5 h-3.5 shrink-0" />
                    </button>

                    {isOverflowToolsOpen && (
                      <div className="absolute right-0 top-full mt-1.5 w-36 rounded-panel vk-surface-popover p-1 z-40 space-y-0.5">
                        {currentItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsOverflowToolsOpen(false);
                              setIsSelectMode(true);
                              setSelectedItemIds([]);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors text-left"
                          >
                            <CheckSquare className="w-3.5 h-3.5 text-fg-muted shrink-0" />
                            <span>多选启动</span>
                          </button>
                        )}
                        {currentItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsOverflowToolsOpen(false);
                              handleBatchLaunchAll();
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors text-left"
                          >
                            <Zap className="w-3.5 h-3.5 text-intent-success shrink-0" />
                            <span>一键全启动</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsOverflowToolsOpen(false);
                            handleOpenCreateComboModal();
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors text-left"
                        >
                          <Monitor className="w-3.5 h-3.5 text-fg-muted shrink-0" />
                          <span>分屏组合</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsOverflowToolsOpen(false);
                            setIsCreatingSubGroup((prev) => !prev);
                            setNewSubGroupName('');
                          }}
                          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-control text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors text-left"
                        >
                          <FolderPlus className="w-3.5 h-3.5 text-fg-muted shrink-0" />
                          <span>新建分组</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {currentItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsSelectMode(true);
                          setSelectedItemIds([]);
                        }}
                        title="多选启动或分屏"
                        className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium vk-btn-ghost shrink-0 whitespace-nowrap ${
                          isCompactToolbar ? 'w-7 px-0' : 'px-2'
                        }`}
                      >
                        <CheckSquare className="w-3.5 h-3.5 shrink-0 text-fg-muted" />
                        {!isCompactToolbar && <span>多选</span>}
                      </button>
                    )}

                    {currentItems.length > 0 && (
                      <button
                        type="button"
                        onClick={handleBatchLaunchAll}
                        title="启动当前分类全部项目"
                        className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium vk-btn-ghost shrink-0 whitespace-nowrap ${
                          isCompactToolbar ? 'w-7 px-0' : 'px-2'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5 text-intent-success shrink-0" />
                        {!isCompactToolbar && <span>全启动</span>}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenCreateComboModal()}
                      title="创建组合并编排分屏"
                      className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium vk-btn-ghost shrink-0 whitespace-nowrap ${
                        isCompactToolbar ? 'w-7 px-0' : 'px-2'
                      }`}
                    >
                      <Monitor className="w-3.5 h-3.5 shrink-0 text-fg-muted" />
                      {!isCompactToolbar && <span>分屏组合</span>}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingSubGroup((prev) => !prev);
                        setNewSubGroupName('');
                      }}
                      title="在当前分类新建子分组"
                      className={`flex items-center justify-center gap-1.5 h-7 rounded-control text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
                        isCompactToolbar ? 'w-7 px-0' : 'px-2'
                      } ${
                        isCreatingSubGroup
                          ? 'bg-mist-active text-fg-primary'
                          : 'vk-btn-ghost'
                      }`}
                    >
                      <FolderPlus className="w-3.5 h-3.5 shrink-0 text-fg-muted" />
                      {!isCompactToolbar && <span>分组</span>}
                    </button>
                  </>
                )}

                <div className="w-px h-3.5 bg-white/[0.08] mx-0.5 shrink-0" />

                <button
                  type="button"
                  onClick={() => {
                    refreshProcessStatus();
                    setIsManifestOpen(true);
                  }}
                  title="查看运行中的进程"
                  className={`flex items-center gap-1.5 h-7 rounded-control text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
                    isCompactToolbar ? 'px-2' : 'px-2.5'
                  } ${
                    totalRunningAppsCount > 0
                      ? 'bg-intent-success/[0.14] hover:bg-intent-success/[0.22] text-intent-success-fg'
                      : 'vk-btn-ghost'
                  }`}
                >
                  <Activity
                    className={`w-3.5 h-3.5 shrink-0 ${
                      totalRunningAppsCount > 0 ? 'text-intent-success-fg' : 'text-fg-muted'
                    }`}
                  />
                  {!isCompactToolbar && <span>运行</span>}
                  <span className="text-ui-xs tabular-nums opacity-85">
                    {totalRunningAppsCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsTelemetryOpen((prev) => !prev)}
                  title={isTelemetryOpen ? '收起报文面板' : '展开报文面板'}
                  className={`flex items-center gap-1.5 h-7 rounded-control text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
                    isCompactToolbar ? 'px-2' : 'px-2.5'
                  } ${
                    isTelemetryOpen
                      ? 'bg-mist-active text-fg-primary'
                      : 'vk-btn-ghost'
                  }`}
                >
                  <Terminal className="w-3.5 h-3.5 shrink-0 text-fg-muted" />
                  {!isCompactToolbar && <span>报文</span>}
                  <span className="text-ui-xs tabular-nums opacity-75">
                    {logs.length}
                  </span>
                </button>

                {/* 唯一主视觉 CTA */}
                <button
                  type="button"
                  onClick={() => handleOpenAddModal()}
                  className="flex items-center gap-1 h-7 px-2.5 rounded-control text-xs font-medium vk-btn-primary shrink-0 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>新建项</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 执行提示 Toast */}
        {feedback && (
          <div
            className={`px-4 py-2 text-xs flex items-center gap-2 shrink-0 border-b transition-colors ${
              feedback.type === 'success'
                ? 'bg-intent-success/[0.12] border-intent-success-border/25 text-intent-success-fg'
                : 'bg-intent-danger/[0.12] border-intent-danger-border/25 text-intent-danger-fg'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-intent-success" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-intent-danger" />
            )}
            <span className="truncate">{feedback.message}</span>
          </div>
        )}

        {/* 启动项主容器 */}
        <div
          role="presentation"
          className="flex-1 overflow-y-auto vk-stage-gutter-x py-5 min-w-0 space-y-5"
          onClick={() => {
            if (activeMenuDocId) setActiveMenuDocId(null);
            if (isBatchGroupMenuOpen) setIsBatchGroupMenuOpen(false);
            if (isOverflowToolsOpen) setIsOverflowToolsOpen(false);
          }}
        >
          {/* 行内新建二级子分组输入条 */}
          {isCreatingSubGroup && !isSelectMode && (
            <div className="flex items-center gap-2 max-w-sm">
              <div className="flex-1 flex items-center gap-1.5 px-2.5 h-8 rounded-track vk-input">
                <FolderPlus className="w-3.5 h-3.5 text-fg-muted shrink-0" />
                <input
                  type="text"
                  autoFocus
                  placeholder="输入子分组名称..."
                  value={newSubGroupName}
                  onChange={(e) => setNewSubGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmCreateSubGroup();
                    if (e.key === 'Escape') {
                      setIsCreatingSubGroup(false);
                      setNewSubGroupName('');
                    }
                  }}
                  className="w-full bg-transparent text-xs text-fg-primary placeholder-fg-muted outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleConfirmCreateSubGroup}
                disabled={!newSubGroupName.trim()}
                className="h-8 px-3 rounded-track text-xs font-medium vk-btn-primary disabled:opacity-40 shrink-0"
              >
                创建
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsCreatingSubGroup(false);
                  setNewSubGroupName('');
                }}
                title="取消"
                className="h-8 w-8 rounded-track vk-btn-ghost flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* ================= 置顶专区：屏幕分屏与工作流套件 ================= */}
          {comboSuites.length > 0 && (() => {
            const bundlesSectionKey = makeSectionCollapseKey(activeCategoryId, 'bundles');
            const isBundlesCollapsed = resolveEffectiveCollapsed(
              collapsible.isCollapsed(bundlesSectionKey),
              hasSearchQuery,
              comboSuites.length
            );
            return (
              <div className="space-y-3">
                <CollapsibleSectionHeader
                  title="工作流组合"
                  count={comboSuites.length}
                  icon={SubtleBundleSectionIcon}
                  runningCount={runningCombosCount}
                  isCollapsed={isBundlesCollapsed}
                  onToggle={() => collapsible.toggle(bundlesSectionKey)}
                />

                {!isBundlesCollapsed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
                    {comboSuites.map((combo) => {
                      const isRunning = runningItemIds[combo.id];
                      const isMenuOpen = activeMenuDocId === combo.id;
                      const isSelected = selectedItemIds.includes(combo.id);
                      const comboCollapseKey = makeComboCollapseKey(combo.id);
                      const isComboCollapsed = collapsible.isCollapsed(comboCollapseKey);
                      const subItems = (combo.bundleItemIds || [])
                        .map((subId) => storage.items.find((it) => it.id === subId))
                        .filter(Boolean) as LauncherItem[];
                      const runningSubCount = subItems.filter(
                        (sIt) => processStatusMap[sIt.id]?.is_running
                      ).length;
                      const isComboAllRunning =
                        subItems.length > 0 && runningSubCount === subItems.length;
                      const isComboAnyRunning = runningSubCount > 0;
                      const isComboTerminating = terminatingItemIds[combo.id];
                      const layoutSummaryText = combo.windowLayout?.enabled
                        ? `${
                            typeof combo.windowLayout.targetMonitorIndex === 'number'
                              ? `屏幕 ${combo.windowLayout.targetMonitorIndex + 1} · `
                              : ''
                          }${
                            combo.windowLayout.layout === 'grid-4'
                              ? '四分屏'
                              : combo.windowLayout.layout === 'split-h'
                              ? '左右双分屏'
                              : combo.windowLayout.layout === 'split-v'
                              ? '上下双分屏'
                              : '三分屏'
                          }`
                        : `顺序唤起 · ${subItems.length} 项`;
                      const launchTooltip = isRunning
                        ? '正在启动...'
                        : isComboAllRunning
                        ? `重新对齐 (${subItems.length} 项)`
                        : `启动套件 (${subItems.length} 项)`;

                      return (
                        <div
                          key={combo.id}
                          role={isSelectMode ? 'button' : 'region'}
                          tabIndex={isSelectMode ? 0 : undefined}
                          onClick={() => {
                            if (isSelectMode) {
                              handleToggleSelectItem(combo.id);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (isSelectMode && (e.key === 'Enter' || e.key === ' ')) {
                              e.preventDefault();
                              handleToggleSelectItem(combo.id);
                            }
                          }}
                          className={`group relative rounded-modal transition-all select-none flex flex-col ${
                            isMenuOpen ? 'z-30' : ''
                          } ${
                            isComboCollapsed ? 'px-3.5 py-3' : 'px-3.5 pt-3 pb-3.5 justify-between'
                          } ${
                            isSelectMode && isSelected
                              ? 'border border-brand-primary bg-brand-subtle'
                              : `vk-tile ${isComboAllRunning ? '!border-t-intent-success/35' : ''}`
                          }`}
                        >
                          {/* 顶栏：左锚点固定折叠开关(0px位移) + 宝石徽章 + 摘要 + 右侧隔离状态/菜单/纯图标启动控件 */}
                          <div
                            className={`flex items-center justify-between gap-2 ${
                              isComboCollapsed ? '' : 'mb-3'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              {!isSelectMode && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    collapsible.toggle(comboCollapseKey);
                                  }}
                                  aria-expanded={!isComboCollapsed}
                                  title={isComboCollapsed ? '展开子项' : '折叠子项'}
                                  className="w-6 h-6 -ml-1 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors shrink-0 cursor-pointer"
                                >
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                      isComboCollapsed ? '-rotate-90' : 'rotate-0'
                                    }`}
                                  />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  if (!isSelectMode) {
                                    e.stopPropagation();
                                    collapsible.toggle(comboCollapseKey);
                                  }
                                }}
                                title={
                                  isSelectMode
                                    ? undefined
                                    : isComboCollapsed
                                    ? '点击展开子项'
                                    : '点击折叠子项'
                                }
                                className={`flex items-center gap-2.5 min-w-0 flex-1 text-left ${
                                  isSelectMode ? '' : 'cursor-pointer'
                                }`}
                              >
                                <div className="w-8 h-8 rounded-soft bg-intent-violet-bg border border-intent-violet-border shadow-vk-1 flex items-center justify-center shrink-0">
                                  <XuanshuBundleIcon tone="accent" className="w-icon-sm h-icon-sm" />
                                </div>
                                <div className="min-w-0">
                                  <h3 className="text-ui font-semibold text-fg-primary truncate leading-snug">
                                    {combo.name}
                                  </h3>
                                  <div className="flex items-center gap-1 mt-0.5 text-ui-xs text-fg-muted">
                                    {combo.windowLayout?.enabled && (
                                      <Monitor className="w-3 h-3 text-brand-sky/80 shrink-0" />
                                    )}
                                    <span className="truncate tabular-nums">
                                      {isComboCollapsed && combo.windowLayout?.enabled
                                        ? `${layoutSummaryText} · ${subItems.length} 项`
                                        : layoutSummaryText}
                                    </span>
                                  </div>
                                </div>
                              </button>
                            </div>

                            {isSelectMode ? (
                              <div
                                className={`w-4 h-4 rounded-micro border flex items-center justify-center transition-colors shrink-0 ${
                                  isSelected
                                    ? 'bg-brand-primary border-brand-primary text-fg-on-brand'
                                    : 'border-border-strong bg-canvas-inset'
                                }`}
                              >
                                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                              </div>
                            ) : (
                              <div
                                role="presentation"
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {isComboAnyRunning &&
                                  (isComboCollapsed ? (
                                    <span
                                      title={`运行中 (${runningSubCount}/${subItems.length}) · 展开或在菜单中关闭`}
                                      aria-label={`运行中 ${runningSubCount}/${subItems.length}`}
                                      className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                    >
                                      {isComboTerminating ? (
                                        <Loader2 className="w-3 h-3 animate-spin text-intent-danger-fg" />
                                      ) : (
                                        <span
                                          className={`w-dot-md h-dot-md rounded-full ${
                                            isComboAllRunning
                                              ? 'bg-intent-success ring-[3px] ring-[#4cc38a]/20'
                                              : 'bg-intent-warning ring-[3px] ring-[#f4913a]/20'
                                          }`}
                                        />
                                      )}
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => handleTerminateComboSuite(combo, e)}
                                      title={`点击关闭组合进程 (${runningSubCount})`}
                                      className={`group/stop h-6 px-2.5 rounded-full text-ui-xs font-medium tabular-nums flex items-center gap-1.5 transition-colors cursor-pointer ${
                                        isComboAllRunning
                                          ? 'bg-intent-success/[0.14] hover:bg-intent-danger/[0.18] text-intent-success-fg hover:text-intent-danger-fg'
                                          : 'bg-intent-warning/[0.14] hover:bg-intent-danger/[0.18] text-intent-warning-fg hover:text-intent-danger-fg'
                                      }`}
                                    >
                                      {isComboTerminating ? (
                                        <Loader2 className="w-3 h-3 animate-spin text-intent-danger-fg" />
                                      ) : (
                                        <>
                                          <span className="inline-flex group-hover/stop:hidden items-center gap-1.5">
                                            <span
                                              className={`w-1.5 h-1.5 rounded-full ${
                                                isComboAllRunning ? 'bg-intent-success' : 'bg-intent-warning'
                                              }`}
                                            />
                                            <span>
                                              {isComboAllRunning
                                                ? '运行中'
                                                : `${runningSubCount}/${subItems.length}`}
                                            </span>
                                          </span>
                                          <span className="hidden group-hover/stop:inline-flex items-center gap-1">
                                            <Square className="w-2.5 h-2.5 fill-current" />
                                            <span>关闭</span>
                                          </span>
                                        </>
                                      )}
                                    </button>
                                  ))}

                                <div className="relative shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveMenuDocId(isMenuOpen ? null : combo.id)
                                    }
                                    title="更多操作"
                                    className="w-6 h-6 rounded-control flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-mist-hover transition-colors"
                                  >
                                    <MoreVertical className="w-3.5 h-3.5" />
                                  </button>
                                  {isMenuOpen && (
                                    <div className="absolute right-0 top-full mt-1 w-32 rounded-panel vk-surface-popover py-1 z-30">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          collapsible.toggle(comboCollapseKey);
                                          setActiveMenuDocId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover"
                                      >
                                        <ChevronDown
                                          className={`w-3 h-3 ${
                                            isComboCollapsed ? '-rotate-90' : ''
                                          }`}
                                        />
                                        <span>{isComboCollapsed ? '展开子项' : '折叠子项'}</span>
                                      </button>
                                      <div className="h-px bg-border-subtle my-1" />
                                      {isComboAnyRunning && (
                                        <>
                                          <button
                                            onClick={() => {
                                              handleTerminateComboSuite(combo);
                                              setActiveMenuDocId(null);
                                            }}
                                            className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-intent-danger-fg hover:bg-intent-danger/[0.12]"
                                          >
                                            <Square className="w-3 h-3 fill-current" />
                                            <span>关闭进程 ({runningSubCount})</span>
                                          </button>
                                          <div className="h-px bg-border-subtle my-1" />
                                        </>
                                      )}
                                      <button
                                        onClick={() => {
                                          handleOpenEditComboModal(combo);
                                          setActiveMenuDocId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-fg-secondary hover:text-fg-primary hover:bg-mist-hover"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                        <span>编辑组合</span>
                                      </button>
                                      <div className="h-px bg-border-subtle my-1" />
                                      <button
                                        onClick={() => {
                                          handleDeleteItem(combo.id);
                                          setActiveMenuDocId(null);
                                        }}
                                        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-intent-danger-fg hover:bg-intent-danger/[0.12]"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>删除</span>
                                      </button>
                                    </div>
                                  )}
                                </div>

                                {/* 折叠态最右侧纯图标启动按钮控件（无文字） */}
                                {isComboCollapsed && (
                                  <button
                                    type="button"
                                    disabled={isRunning}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleLaunchItem(combo);
                                    }}
                                    title={launchTooltip}
                                    aria-label={launchTooltip}
                                    className={`w-7 h-7 rounded-track flex items-center justify-center shrink-0 transition-colors ml-0.5 ${
                                      isRunning
                                        ? 'bg-brand-subtle text-intent-info-fg cursor-wait'
                                        : 'bg-brand-primary/[0.16] hover:bg-brand-primary/[0.28] text-brand-sky hover:text-white border border-brand-border/25'
                                    }`}
                                  >
                                    {isRunning ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* 展开态：子应用 2×2 无框柔底空间矩阵 + 底部一体式动作条 */}
                          {!isComboCollapsed && (
                            <>
                              <div className="mb-3 min-h-ctrl-row">
                                {subItems.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {subItems.map((sItem) => {
                                      const sStatus = processStatusMap[sItem.id];
                                      const isSubTerminating = terminatingItemIds[sItem.id];
                                      const sBadge = renderTypeBadge(sItem.type);
                                      return (
                                        <div
                                          key={sItem.id}
                                          title={sItem.target || sItem.name}
                                          className="group/sub flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-track bg-white/[0.035] hover:bg-white/[0.07] transition-colors min-w-0"
                                        >
                                          <div className="flex items-center gap-1.5 min-w-0">
                                            {sItem.icon &&
                                            sItem.icon.startsWith('data:image/') ? (
                                              <img
                                                src={sItem.icon}
                                                alt=""
                                                className="w-3.5 h-3.5 object-contain rounded-xs shrink-0"
                                              />
                                            ) : (
                                              <sBadge.Icon className="w-3 h-3 text-fg-muted shrink-0" />
                                            )}
                                            <span className="text-ui-115 text-fg-secondary group-hover/sub:text-fg-primary truncate">
                                              {sItem.name}
                                            </span>
                                          </div>
                                          {sStatus?.is_running ? (
                                            <button
                                              type="button"
                                              title={`关闭【${sItem.name}】`}
                                              onClick={(e) => handleTerminateProcess(sItem, e)}
                                              className="w-4 h-4 rounded-full hover:bg-intent-danger/[0.22] text-intent-success hover:text-intent-danger-fg flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                            >
                                              {isSubTerminating ? (
                                                <Loader2 className="w-2.5 h-2.5 animate-spin text-intent-danger-fg" />
                                              ) : (
                                                <>
                                                  <span className="group-hover/sub:hidden w-1.5 h-1.5 rounded-full bg-intent-success" />
                                                  <X className="hidden group-hover/sub:inline w-2.5 h-2.5 stroke-[2.5]" />
                                                </>
                                              )}
                                            </button>
                                          ) : (
                                            <span className="w-1.5 h-1.5 rounded-full bg-white/[0.10] shrink-0 mr-1" />
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="py-2 text-center text-ui-xs text-fg-muted">
                                    暂无关联子应用
                                  </div>
                                )}
                              </div>

                              {!isSelectMode ? (
                                <button
                                  type="button"
                                  disabled={isRunning}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleLaunchItem(combo);
                                  }}
                                  className={`w-full h-8 rounded-panel flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
                                    isRunning
                                      ? 'bg-brand-subtle text-intent-info-fg cursor-wait'
                                      : 'bg-white/[0.055] hover:bg-brand-primary/[0.22] text-fg-secondary hover:text-fg-primary'
                                  }`}
                                >
                                  <Play className="w-3 h-3 fill-current text-brand-primary" />
                                  <span>{launchTooltip}</span>
                                </button>
                              ) : (
                                <div className="h-7 flex items-center justify-center text-xs text-fg-muted">
                                  {isSelected ? '已选中' : '点击勾选'}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ================= 自定义二级子分组区块（任意分类按需通用） ================= */}
          {partitionedStandard.groupedSections.map(({ group, items: groupItems }) => {
            const groupSectionKey = makeSectionCollapseKey(activeCategoryId, 'group', group.id);
            const isGroupCollapsed = resolveEffectiveCollapsed(
              collapsible.isCollapsed(groupSectionKey),
              hasSearchQuery,
              groupItems.length
            );
            const groupRunningCount = groupItems.filter(
              (it) => processStatusMap[it.id]?.is_running
            ).length;

            return (
              <div key={group.id} className="space-y-2.5">
                <CollapsibleSectionHeader
                  title={group.name}
                  count={groupItems.length}
                  icon={Folder}
                  runningCount={groupRunningCount}
                  isCollapsed={isGroupCollapsed}
                  onToggle={() => collapsible.toggle(groupSectionKey)}
                  isCustomGroup
                  isSelectMode={isSelectMode}
                  isRenaming={renamingSubGroupId === group.id}
                  renameValue={editingSubGroupName}
                  onRenameValueChange={setEditingSubGroupName}
                  onStartRename={() => {
                    setRenamingSubGroupId(group.id);
                    setEditingSubGroupName(group.name);
                  }}
                  onConfirmRename={() => handleConfirmRenameSubGroup(group.id)}
                  onCancelRename={() => {
                    setRenamingSubGroupId(null);
                    setEditingSubGroupName('');
                  }}
                  onAddItemToGroup={() => handleOpenAddModal(group.id)}
                  onDeleteGroup={() => handleDeleteSubGroup(group.id, group.name)}
                />

                {!isGroupCollapsed && (
                  <div
                    className="grid gap-3"
                    style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(134px, 1fr))' }}
                  >
                    {groupItems.map((item) => renderStandardItemTile(item))}
                    {groupItems.length === 0 && !isSelectMode && !hasSearchQuery && (
                      <button
                        type="button"
                        onClick={() => handleOpenAddModal(group.id)}
                        className="group relative flex flex-col items-center justify-center h-backdrop-sm rounded-modal vk-tile-add cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-soft bg-white/[0.045] group-hover:bg-brand-subtle text-fg-muted group-hover:text-intent-info-fg flex items-center justify-center transition-colors">
                          <Plus className="w-4 h-4" />
                        </div>
                        <span className="mt-2.5 text-xs font-medium text-fg-muted group-hover:text-fg-primary transition-colors">
                          添加启动项
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* ================= 常规单品 / 未分组快速启动项网格 ================= */}
          {(categorySubGroups.length === 0 ||
            partitionedStandard.ungroupedItems.length > 0 ||
            (!hasSearchQuery && partitionedStandard.groupedSections.length === 0)) && (() => {
            const ungroupedSectionKey = makeSectionCollapseKey(activeCategoryId, 'ungrouped');
            const isUngroupedCollapsed = resolveEffectiveCollapsed(
              collapsible.isCollapsed(ungroupedSectionKey),
              hasSearchQuery,
              partitionedStandard.ungroupedItems.length
            );
            const ungroupedRunningCount = partitionedStandard.ungroupedItems.filter(
              (it) => processStatusMap[it.id]?.is_running
            ).length;
            const showUngroupedHeader =
              categorySubGroups.length > 0 ||
              comboSuites.length > 0 ||
              partitionedStandard.ungroupedItems.length > 0;

            return (
              <div className="space-y-2.5">
                {showUngroupedHeader && (
                  <CollapsibleSectionHeader
                    title={categorySubGroups.length > 0 ? '未分组' : '单项应用'}
                    count={partitionedStandard.ungroupedItems.length}
                    runningCount={ungroupedRunningCount}
                    isCollapsed={isUngroupedCollapsed}
                    onToggle={() => collapsible.toggle(ungroupedSectionKey)}
                  />
                )}

                {!isUngroupedCollapsed && (
                  <div
                    className="grid gap-3"
                    style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(134px, 1fr))' }}
                  >
                    {/* 首卡：+ 添加启动项（无框柔和微凹槽） */}
                    {!isSelectMode && !hasSearchQuery && (
                      <button
                        type="button"
                        onClick={() => handleOpenAddModal()}
                        className="group relative flex flex-col items-center justify-center h-backdrop-sm rounded-modal vk-tile-add cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-soft bg-white/[0.045] group-hover:bg-brand-subtle text-fg-muted group-hover:text-intent-info-fg flex items-center justify-center transition-colors">
                          <Plus className="w-4 h-4" />
                        </div>
                        <span className="mt-2.5 text-xs font-medium text-fg-muted group-hover:text-fg-primary transition-colors">
                          添加启动项
                        </span>
                      </button>
                    )}

                    {/* 常规单品启动项卡片 */}
                    {partitionedStandard.ungroupedItems.map((item) =>
                      renderStandardItemTile(item)
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* ==================== 全进程状态清单面板 ==================== */}
      <ProcessManifestModal
        isOpen={isManifestOpen}
        onClose={() => setIsManifestOpen(false)}
        items={storage.items}
        categories={storage.categories}
        processStatusMap={processStatusMap}
        terminatingItemIds={terminatingItemIds}
        isTerminatingAll={isTerminatingAll}
        onRefresh={refreshProcessStatus}
        onTerminateAll={handleTerminateAllProcesses}
        onTerminateItem={(item) => handleTerminateProcess(item)}
        onTerminateCombo={(combo) => handleTerminateComboSuite(combo)}
      />

      {isTelemetryOpen && (
        <>
          <PanelResizeHandle
            isDragging={telemetryPanelResize.isDragging}
            onPointerDown={telemetryPanelResize.handlePointerDown}
            onDoubleClick={telemetryPanelResize.resetWidth}
            onKeyDown={telemetryPanelResize.handleKeyDown}
            ariaLabel="调整执行报文面板宽度"
          />
          <div
            style={{ width: telemetryPanelResize.width }}
            className="shrink-0 h-full flex flex-col overflow-hidden min-w-0"
          >
            <TelemetryPanel
              logs={logs}
              onClearLogs={handleClearLogs}
              onClose={() => setIsTelemetryOpen(false)}
            />
          </div>
        </>
      )}

      {/* ================= 启动组合创建与编辑模态框 ================= */}
      <Dialog
        open={isComboModalOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsComboModalOpen(false);
            setEditingComboItem(null);
          }
        }}
      >
        <DialogContent
          ariaTitle={editingComboItem ? '编辑启动组合' : '创建启动组合'}
          hideCloseButton
          className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-modal vk-surface-modal p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-border-default pb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-track bg-canvas-elevated border border-border-default flex items-center justify-center text-brand-primary">
                <Layers className="w-4 h-4" />
              </div>
              <h3 className="text-ui-135 font-semibold text-fg-primary">
                {editingComboItem ? '编辑启动组合' : '创建启动组合'}
              </h3>
            </div>
            <button
              type="button"
              aria-label="关闭弹窗"
              onClick={() => {
                setIsComboModalOpen(false);
                setEditingComboItem(null);
              }}
              className="text-fg-muted hover:text-fg-primary p-1 rounded-control hover:bg-mist-hover cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveCombo} className="space-y-4 text-xs">
            <div>
              <label className="block text-fg-secondary mb-1.5 font-medium">组合名称 *</label>
              <input
                type="text"
                required
                placeholder="例如：每日办公全套、开发调试环境..."
                value={comboFormName}
                onChange={(e) => setComboFormName(e.target.value)}
                className="w-full h-8 vk-input rounded-control px-2.5"
              />
            </div>

            <div>
              <label className="block text-fg-secondary mb-1.5 font-medium">归属分类</label>
              <Select
                value={comboFormCategoryId}
                onValueChange={setComboFormCategoryId}
                ariaLabel="归属分类"
                options={storage.categories.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>

              <div>
                <div className="flex items-center justify-between text-fg-secondary mb-1.5 font-medium">
                  <span className="tabular-nums">
                    包含应用与脚本 ({comboFormItemIds.length} / {candidateComboItems.length}) *
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (comboFormItemIds.length === candidateComboItems.length) {
                        setComboFormItemIds([]);
                      } else {
                        setComboFormItemIds(candidateComboItems.map((i) => i.id));
                      }
                    }}
                    className="text-ui-xs text-brand-primary hover:underline"
                  >
                    {comboFormItemIds.length === candidateComboItems.length ? '清空' : '全选'}
                  </button>
                </div>

                {candidateComboItems.length > 5 && (
                  <div className="relative mb-2">
                    <Search className="w-3 h-3 text-fg-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="过滤候选项目..."
                      value={comboItemSearch}
                      onChange={(e) => setComboItemSearch(e.target.value)}
                      className="w-full h-7 vk-input rounded-control pl-7 pr-2 text-ui-115"
                    />
                  </div>
                )}

                <div className="max-h-56 overflow-y-auto rounded-panel border border-border-default bg-canvas-inset p-1.5 space-y-1">
                  {candidateComboItems.length === 0 ? (
                    <div className="py-6 text-center text-fg-muted text-xs">
                      暂无基础启动项，请先添加应用或脚本
                    </div>
                  ) : filteredCandidateComboItems.length === 0 ? (
                    <div className="py-4 text-center text-fg-muted text-xs">
                      未匹配到 “{comboItemSearch}”
                    </div>
                  ) : (
                    filteredCandidateComboItems.map((cItem) => {
                      const isChecked = comboFormItemIds.includes(cItem.id);
                      const cBadge = renderTypeBadge(cItem.type);
                      return (
                        <button
                          key={cItem.id}
                          type="button"
                          onClick={() => {
                            setComboFormItemIds((prev) =>
                              prev.includes(cItem.id)
                                ? prev.filter((id) => id !== cItem.id)
                                : [...prev, cItem.id]
                            );
                          }}
                          className={`w-full text-left flex items-center justify-between p-2 rounded-control cursor-pointer transition-colors ${
                            isChecked
                              ? 'bg-brand-subtle border border-brand-border/60 text-fg-primary'
                              : 'hover:bg-mist-hover border border-transparent text-fg-secondary'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-4 h-4 rounded-micro border flex items-center justify-center transition-colors ${
                                isChecked
                                  ? 'bg-brand-primary border-brand-primary text-fg-on-brand'
                                  : 'border-border-strong bg-canvas-default'
                              }`}
                            >
                              {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                            <div className="w-5 h-5 flex items-center justify-center shrink-0">
                              {cItem.icon && cItem.icon.startsWith('data:image/') ? (
                                <img
                                  src={cItem.icon}
                                  alt={cItem.name}
                                  className="w-5 h-5 object-contain rounded-micro"
                                />
                              ) : (
                                <cBadge.Icon className="w-3.5 h-3.5 text-fg-muted" />
                              )}
                            </div>
                            <span className="text-xs font-medium truncate">{cItem.name}</span>
                          </div>
                          <span
                            className={`text-ui-2xs px-1.5 py-0.2 rounded-micro border ${cBadge.className}`}
                          >
                            {cBadge.label}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* 屏幕窗口分屏编排配置 */}
              <div className="rounded-panel border border-border-default bg-canvas-sidebar p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-fg-secondary" />
                    <span className="text-xs font-semibold text-fg-primary">
                      屏幕窗口分屏编排
                    </span>
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={comboLayoutEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setComboLayoutEnabled(checked);
                        if (checked && Object.keys(comboSlotAssignments).length === 0) {
                          setComboSlotAssignments(autoAssignSlots(comboLayoutType, comboFormItemIds));
                        }
                      }}
                      className="sr-only"
                    />
                    <div
                      className={`w-8 h-4 rounded-full transition-colors relative ${
                        comboLayoutEnabled ? 'bg-brand-primary' : 'bg-canvas-active'
                      }`}
                    >
                      <div
                        className={`w-3.5 h-3.5 rounded-full bg-white absolute top-[1px] transition-transform ${
                          comboLayoutEnabled ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </div>
                    <span className="text-ui-xs text-fg-secondary">
                      {comboLayoutEnabled ? '已启用' : '未启用'}
                    </span>
                  </label>
                </div>

                {comboLayoutEnabled && (
                  <div className="space-y-3 pt-2 border-t border-border-subtle">
                    {systemMonitors.length > 1 && (
                      <div className="flex items-center justify-between gap-2 p-2 rounded-control bg-canvas-inset border border-border-subtle">
                        <div className="flex items-center gap-1.5 text-fg-secondary">
                          <Monitor className="w-3.5 h-3.5 text-fg-muted" />
                          <span className="text-ui-xs font-medium">目标屏幕</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {systemMonitors.map((mon) => {
                            const isChosen = comboTargetMonitorIndex === mon.index;
                            return (
                              <button
                                key={mon.index}
                                type="button"
                                onClick={() => setComboTargetMonitorIndex(mon.index)}
                                className={`px-2 py-1 rounded-item text-ui-xs border transition-colors ${
                                  isChosen
                                    ? 'bg-brand-subtle text-intent-info-fg border-brand-border font-medium'
                                    : 'bg-canvas-elevated text-fg-muted border-border-subtle hover:text-fg-primary'
                                }`}
                              >
                                {mon.isPrimary ? `屏幕 ${mon.index + 1} (主)` : `屏幕 ${mon.index + 1} (副)`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {LAYOUT_PRESETS.map((preset) => {
                        const isPresetActive = comboLayoutType === preset.id;
                        const PresetIcon = preset.icon;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setComboLayoutType(preset.id);
                              setComboSlotAssignments(autoAssignSlots(preset.id, comboFormItemIds));
                            }}
                            className={`p-2 rounded-track border text-left transition-colors flex flex-col justify-between ${
                              isPresetActive
                                ? 'border-brand-primary bg-brand-subtle'
                                : 'border-border-default bg-canvas-elevated hover:border-border-emphasis'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <PresetIcon
                                className={`w-4 h-4 ${
                                  isPresetActive ? 'text-brand-primary' : 'text-fg-muted'
                                }`}
                              />
                              {isPresetActive && (
                                <Check className="w-3 h-3 text-brand-primary stroke-[3]" />
                              )}
                            </div>
                            <div>
                              <div
                                className={`text-ui-xs font-medium ${
                                  isPresetActive ? 'text-fg-primary' : 'text-fg-secondary'
                                }`}
                              >
                                {preset.name}
                              </div>
                              <div className="text-ui-95 text-fg-muted truncate">
                                {preset.desc}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5 bg-canvas-inset rounded-track p-2.5 border border-border-subtle">
                      <div className="text-ui-xs font-medium text-fg-secondary mb-1 flex items-center justify-between">
                        <span>象限绑定</span>
                        <button
                          type="button"
                          onClick={() => {
                            setComboSlotAssignments(autoAssignSlots(comboLayoutType, comboFormItemIds));
                          }}
                          className="text-ui-105 text-brand-primary hover:underline"
                        >
                          自动依序填入
                        </button>
                      </div>

                      {(() => {
                        const curPreset =
                          LAYOUT_PRESETS.find((p) => p.id === comboLayoutType) || LAYOUT_PRESETS[0];
                        const selectedSubItems = storage.items.filter((it) =>
                          comboFormItemIds.includes(it.id)
                        );

                        return curPreset.slots.map((slot) => {
                          const currentBoundId = comboSlotAssignments[slot.slotId] || '';
                          return (
                            <div
                              key={slot.slotId}
                              className="flex items-center justify-between gap-2 py-1 text-xs"
                            >
                              <div className="flex items-center gap-1.5 w-40 shrink-0 text-fg-secondary">
                                <span className="w-1.5 h-1.5 rounded-full bg-brand-primary shrink-0" />
                                <span className="text-ui-xs truncate">{slot.name}</span>
                              </div>
                              <Select
                                value={currentBoundId}
                                onValueChange={(val) => {
                                  setComboSlotAssignments((prev) => ({
                                    ...prev,
                                    [slot.slotId]: val,
                                  }));
                                }}
                                ariaLabel={`${slot.name} 绑定启动项`}
                                triggerClassName="flex-1 h-7 rounded-item px-2 text-ui-xs"
                                options={[
                                  { value: '', label: '-- 未分配 --' },
                                  ...selectedSubItems.map((s) => ({
                                    value: s.id,
                                    label: `${s.name} (${s.type})`,
                                  })),
                                ]}
                              />
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-default">
                <button
                  type="button"
                  onClick={() => {
                    setIsComboModalOpen(false);
                    setEditingComboItem(null);
                  }}
                  className="px-3 h-8 rounded-control vk-btn text-xs font-medium"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 h-8 rounded-control vk-btn-primary text-xs font-medium"
                >
                  {editingComboItem ? '保存修改' : '确认创建'}
                </button>
              </div>
            </form>
        </DialogContent>
      </Dialog>

      {/* ================= 常规单项启动项新增/编辑模态框 ================= */}
      <Dialog open={isItemModalOpen} onOpenChange={(open) => { if (!open) setIsItemModalOpen(false); }}>
        <DialogContent
          ariaTitle={editingItem ? '编辑启动项' : '添加启动项'}
          hideCloseButton
          className="w-full max-w-lg rounded-modal vk-surface-modal p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-border-default pb-3">
            <h3 className="text-ui-135 font-semibold text-fg-primary">
              {editingItem ? '编辑启动项' : '添加启动项'}
            </h3>
            <button
              type="button"
              aria-label="关闭弹窗"
              onClick={() => setIsItemModalOpen(false)}
              className="text-fg-muted hover:text-fg-primary p-1 rounded-control hover:bg-mist-hover cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block text-fg-secondary mb-1.5 font-medium">类型 *</label>
                <div className="grid grid-cols-5 gap-1 bg-canvas-inset p-1 rounded-track border border-border-subtle">
                  {(['app', 'url', 'folder', 'script', 'bundle'] as LauncherItemType[]).map((t) => {
                    const b = renderTypeBadge(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          if (t === 'bundle') {
                            setIsItemModalOpen(false);
                            handleOpenCreateComboModal();
                          } else {
                            setFormType(t);
                          }
                        }}
                        className={`py-1 rounded-item text-xs flex items-center justify-center gap-1 transition-colors ${
                          formType === t
                            ? 'bg-canvas-card text-fg-primary font-medium border border-border-default shadow-vk-1'
                            : 'text-fg-muted hover:text-fg-primary border border-transparent'
                        }`}
                      >
                        <b.Icon className="w-3 h-3" />
                        <span>{b.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {formType === 'url' ? (
                <>
                  <div>
                    <label className="block text-fg-secondary mb-1 font-medium">目标网址 (URL) *</label>
                    <input
                      type="text"
                      placeholder="例如: https://github.com"
                      value={formTarget}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormTarget(val);
                        if (!formName.trim() && val.includes('://')) {
                          try {
                            const urlObj = new URL(val);
                            const host = urlObj.hostname.replace(/^www\./, '');
                            const domainMain = host.split('.')[0];
                            if (domainMain) {
                              setFormName(domainMain.charAt(0).toUpperCase() + domainMain.slice(1));
                            }
                          } catch {
                            // ignore
                          }
                        }
                      }}
                      className="w-full h-8 px-3 rounded-control vk-input font-mono text-ui-115"
                    />
                  </div>

                  <div>
                    <label className="block text-fg-secondary mb-1 font-medium">网页名称 *</label>
                    <input
                      type="text"
                      placeholder="例如: GitHub / 飞书文档"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full h-8 px-3 rounded-control vk-input"
                    />
                  </div>
                </>
              ) : formType === 'bundle' ? (
                <div>
                  <label className="block text-fg-secondary mb-1 font-medium flex items-center justify-between">
                    <span className="tabular-nums">包含应用与脚本 ({formBundleItemIds.length}) *</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (formBundleItemIds.length === candidateBundleItems.length) {
                          setFormBundleItemIds([]);
                        } else {
                          setFormBundleItemIds(candidateBundleItems.map((i) => i.id));
                        }
                      }}
                      className="text-ui-105 text-brand-primary hover:underline"
                    >
                      {formBundleItemIds.length === candidateBundleItems.length ? '清空' : '全选'}
                    </button>
                  </label>
                  <div className="max-h-48 overflow-y-auto rounded-track border border-border-default bg-canvas-inset p-1.5 space-y-1">
                    {candidateBundleItems.length === 0 ? (
                      <div className="py-4 text-center text-fg-muted text-ui-xs">
                        暂无可用应用或脚本
                      </div>
                    ) : (
                      candidateBundleItems.map((cItem) => {
                        const isChecked = formBundleItemIds.includes(cItem.id);
                        const cBadge = renderTypeBadge(cItem.type);
                        return (
                          <button
                            key={cItem.id}
                            type="button"
                            onClick={() => {
                              setFormBundleItemIds((prev) =>
                                prev.includes(cItem.id)
                                  ? prev.filter((id) => id !== cItem.id)
                                  : [...prev, cItem.id]
                              );
                            }}
                            className={`w-full text-left flex items-center justify-between p-2 rounded-control cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-brand-subtle border border-brand-border/60 text-fg-primary'
                                : 'hover:bg-mist-hover border border-transparent text-fg-secondary'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className={`w-3.5 h-3.5 rounded-xs border flex items-center justify-center shrink-0 ${
                                  isChecked
                                    ? 'bg-brand-primary border-brand-primary text-fg-on-brand'
                                    : 'border-border-strong bg-canvas-default'
                                }`}
                              >
                                {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                              {cItem.icon ? (
                                <img
                                  src={cItem.icon}
                                  alt={cItem.name}
                                  className="w-4 h-4 object-contain rounded-xs shrink-0"
                                />
                              ) : (
                                <cBadge.Icon className="w-3.5 h-3.5 shrink-0 text-fg-muted" />
                              )}
                              <span className="truncate text-xs font-medium">{cItem.name}</span>
                            </div>
                            <span
                              className={`text-ui-95 px-1.5 py-0.2 rounded-micro border shrink-0 ${cBadge.className}`}
                            >
                              {cBadge.label}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-fg-secondary font-medium">
                        {formType === 'script'
                          ? '脚本文件或指令 *'
                          : formType === 'folder'
                          ? '文件夹路径 *'
                          : '应用程序路径 / 快捷方式 *'}
                      </label>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder={
                          formType === 'folder'
                            ? '选择文件夹或输入绝对路径...'
                            : formType === 'script'
                            ? '选择脚本文件或输入指令...'
                            : '选择程序或快捷方式 (.exe / .lnk)...'
                        }
                        value={formTarget}
                        onChange={(e) => setFormTarget(e.target.value)}
                        className="flex-1 h-8 px-3 rounded-control vk-input min-w-0 font-mono text-ui-115"
                      />
                      <button
                        type="button"
                        onClick={handlePickFile}
                        className="px-3 h-8 rounded-control vk-btn flex items-center gap-1.5 text-xs font-medium shrink-0 whitespace-nowrap"
                        title={formType === 'folder' ? '选择文件夹' : '选择文件'}
                      >
                        <FolderOpen className="w-3.5 h-3.5 shrink-0 text-fg-secondary" />
                        <span>浏览</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-fg-secondary mb-1 font-medium">名称 *</label>
                    <input
                      type="text"
                      placeholder="例如: 微信 / 飞书 / 命令行工具"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full h-8 px-3 rounded-control vk-input"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-fg-secondary mb-1 font-medium">所属分类</label>
                <Select
                  value={formCategoryId}
                  onValueChange={(val) => {
                    setFormCategoryId(val);
                    setFormGroupId('');
                  }}
                  ariaLabel="所属分类"
                  options={storage.categories.map((c) => ({ value: c.id, label: c.name }))}
                />
              </div>

              {formType !== 'bundle' && formCategorySubGroups.length > 0 && (
                <div>
                  <label className="block text-fg-secondary mb-1 font-medium">所属子分组</label>
                  <Select
                    value={formGroupId}
                    onValueChange={setFormGroupId}
                    ariaLabel="所属子分组"
                    options={[
                      { value: '', label: '未分组（默认）' },
                      ...formCategorySubGroups.map((g) => ({ value: g.id, label: g.name })),
                    ]}
                  />
                </div>
              )}

              {(formType === 'app' || formType === 'script') && (
                <details className="group pt-1 border-t border-border-subtle">
                  <summary className="cursor-pointer text-ui-115 text-fg-secondary hover:text-fg-primary select-none flex items-center justify-between py-1 transition-colors">
                    <span className="flex items-center gap-1.5">
                      <span>高级选项 (启动参数 / 工作目录)</span>
                      {(formArgs || formWorkingDir || formDescription) && (
                        <span className="w-1.5 h-1.5 rounded-full bg-brand-primary" />
                      )}
                    </span>
                    <span className="text-ui-2xs text-fg-muted group-open:rotate-180 transition-transform">▼</span>
                  </summary>

                  <div className="space-y-3 pt-2 text-xs">
                    <div>
                      <label className="block text-fg-secondary mb-1 font-medium">启动参数 (可选)</label>
                      <input
                        type="text"
                        placeholder="例如: --profile default 或 -v"
                        value={formArgs}
                        onChange={(e) => setFormArgs(e.target.value)}
                        className="w-full h-8 px-3 rounded-control vk-input font-mono text-ui-115"
                      />
                    </div>

                    <div>
                      <label className="block text-fg-secondary mb-1 font-medium">
                        工作目录 (可选)
                      </label>
                      <input
                        type="text"
                        placeholder="例如: D:\\APP\\weixin"
                        value={formWorkingDir}
                        onChange={(e) => setFormWorkingDir(e.target.value)}
                        className="w-full h-8 px-3 rounded-control vk-input font-mono text-ui-115"
                      />
                    </div>

                    <div>
                      <label className="block text-fg-secondary mb-1 font-medium">辅助描述 (可选)</label>
                      <input
                        type="text"
                        placeholder="简短说明用途"
                        value={formDescription}
                        onChange={(e) => setFormDescription(e.target.value)}
                        className="w-full h-8 px-3 rounded-control vk-input"
                      />
                    </div>
                  </div>
                </details>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-default">
              <button
                type="button"
                onClick={() => setIsItemModalOpen(false)}
                className="px-3 h-8 rounded-control text-xs font-medium vk-btn"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveItem}
                className="px-4 h-8 rounded-control text-xs font-medium vk-btn-primary"
              >
                {editingItem ? '保存设置' : '确认添加'}
              </button>
            </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
