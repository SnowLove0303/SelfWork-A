// ==================== 通用跨设备启动器数据契约 ====================

export type LauncherItemType = 'app' | 'script' | 'url' | 'folder' | 'bundle';

// ==================== 屏幕分屏布局编排契约 (Window Snap Tiling) ====================

export type WindowTilingLayout = 'none' | 'grid-4' | 'split-h' | 'split-v' | 'main-aside-3';

export interface WindowSlotConfig {
  slotId: string;
  name: string; // 象限/分屏描述，如 "左上象限" / "右上象限"
  targetItemId: string; // 绑定到该象限的子启动项 ID
  xRatio: number; // 0.0 ~ 1.0 (屏幕横向起始占比)
  yRatio: number; // 0.0 ~ 1.0 (屏幕纵向起始占比)
  wRatio: number; // 0.0 ~ 1.0 (屏幕宽度占比)
  hRatio: number; // 0.0 ~ 1.0 (屏幕高度占比)
}

export interface WindowLayoutConfig {
  enabled: boolean;
  layout: WindowTilingLayout;
  slots: WindowSlotConfig[];
  targetMonitorIndex?: number; // 目标显示器索引 (0, 1...)，若未设置则默认为主屏或当前屏
}

export interface SystemMonitorInfo {
  index: number;
  name: string; // 友好名称，如 "屏幕 1 (主屏 1920×1080)"
  isPrimary: boolean;
  workArea: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface LauncherItem {
  id: string;
  categoryId: string;
  groupId?: string; // 所属分类内二级子分组 ID（可选；为空或失效时自动归属未分组区）
  name: string;
  type: LauncherItemType;
  target: string; // 应用程序路径、文件夹路径、网址或脚本命令 (bundle类型可填说明)
  args?: string; // 启动参数 (可选)
  workingDir?: string; // 工作目录 (可选)
  description?: string; // 辅助说明 (可选)
  iconName?: string; // 语义图标标识 (可选)
  icon?: string; // 提取的原生 Base64 Data URL 或外部图标路径 (可选)
  bundleItemIds?: string[]; // 捆绑套件包含的子启动项 ID 列表 (仅 bundle 类型有效)
  windowLayout?: WindowLayoutConfig; // 屏幕分屏布局编排配置 (仅 bundle 类型有效)
  createdAt: number;
  updatedAt: number;
}

export interface LauncherCategory {
  id: string;
  name: string;
  description?: string;
  iconName?: string;
  createdAt: number;
  isDefault?: boolean;
}

export interface LauncherSubGroup {
  id: string;
  categoryId: string;
  name: string;
  order: number;
  createdAt: number;
}

export interface LauncherStorageData {
  categories: LauncherCategory[];
  groups?: LauncherSubGroup[]; // 可选二级子分组列表（任意分类通用）
  items: LauncherItem[];
  activeCategoryId: string;
}

export const DEFAULT_LAUNCHER_CATEGORY_ID = 'cat-tools';

// 跨设备 100% 安全通用的 Windows 原生默认预设
export const INITIAL_LAUNCHER_STORAGE: LauncherStorageData = {
  categories: [
    {
      id: 'cat-tools',
      name: '系统常用工具',
      description: 'Windows 基础效率组件与终端',
      iconName: 'Boxes',
      createdAt: 1700000000000,
      isDefault: true,
    },
    {
      id: 'cat-web',
      name: '常用网页直达',
      description: '高效开发、搜索与协作站点',
      iconName: 'Globe',
      createdAt: 1700000001000,
    },
    {
      id: 'cat-scripts',
      name: '脚本与运维',
      description: '一键批处理与系统诊断指令',
      iconName: 'Terminal',
      createdAt: 1700000002000,
    },
  ],
  items: [
    {
      id: 'item-calc',
      categoryId: 'cat-tools',
      name: '计算器',
      type: 'app',
      target: 'calc.exe',
      description: 'Windows 原生科学计算工具',
      iconName: 'Calculator',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
    {
      id: 'item-notepad',
      categoryId: 'cat-tools',
      name: '记事本',
      type: 'app',
      target: 'notepad.exe',
      description: '极速纯文本记录工具',
      iconName: 'FileText',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
    {
      id: 'item-cmd',
      categoryId: 'cat-tools',
      name: '命令提示符',
      type: 'app',
      target: 'cmd.exe',
      description: '标准系统命令行终端',
      iconName: 'Terminal',
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
    {
      id: 'item-github',
      categoryId: 'cat-web',
      name: 'GitHub',
      type: 'url',
      target: 'https://github.com',
      description: '全球开源与代码托管平台',
      iconName: 'Github',
      createdAt: 1700000001000,
      updatedAt: 1700000001000,
    },
    {
      id: 'item-ping',
      categoryId: 'cat-scripts',
      name: '测试网络延迟 (Bilibili/Github)',
      type: 'script',
      target: 'ping www.bilibili.com -n 3',
      description: '快速测试当前外网连通性与丢包率',
      iconName: 'Activity',
      createdAt: 1700000002000,
      updatedAt: 1700000002000,
    },
    {
      id: 'item-sysinfo',
      categoryId: 'cat-scripts',
      name: '查看系统型号与内核',
      type: 'script',
      target: 'Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, OSArchitecture',
      description: '获取本机 Windows 详细构建版本',
      iconName: 'Monitor',
      createdAt: 1700000002000,
      updatedAt: 1700000002000,
    },
  ],
  activeCategoryId: 'cat-tools',
};

// ==================== 向前兼容保留模型 ====================
export type ClusterId = string;
export type ServiceStatus = 'running' | 'stopped' | 'starting' | 'stopping' | 'error' | 'unknown';
export type TelemetryLogLevel = 'info' | 'success' | 'warn' | 'error';

export interface ServiceItemConfig {
  id: string;
  name: string;
  cluster: ClusterId;
  description: string;
  commandTarget: string;
  port?: number;
  url?: string;
  processNames?: string[];
  pids?: number[];
  status: ServiceStatus;
  iconName?: string;
}

export interface ClusterConfig {
  id: ClusterId;
  name: string;
  description: string;
  iconName: string;
  batchTarget: string;
  items: ServiceItemConfig[];
}

export interface SystemHealthSnapshot {
  ports: Record<number, boolean>;
  processes: Record<string, number[]>;
  duration_ms: number;
}

export interface TelemetryLogEntry {
  id: string;
  timestamp: string;
  target: string;
  level: TelemetryLogLevel;
  message: string;
}
