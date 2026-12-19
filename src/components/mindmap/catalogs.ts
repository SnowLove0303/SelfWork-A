import type {
  MindMapDocument,
  MindMapMarkerPreset,
  MindMapNode,
  MindMapNodeShape,
  MindMapSheet,
  MindMapStructureType,
} from '../../types/mindmap.ts';
import type { CrispTransformPolicy } from './canvasViewportMath.ts';

/**
 * L1 Pluggable Structure Catalog (15 Xmind-parity structures).
 */
export interface MindMapStructureSpec {
  readonly id: MindMapStructureType;
  readonly label: string;
  readonly group: '导图' | '逻辑' | '组织' | '树形' | '时间' | '分析' | '表格';
  readonly xmindClass: string;
  readonly allowOnBranch: boolean;
  readonly navAxis: 'horizontal' | 'vertical' | 'grid';
  readonly bilateralSplit?: boolean;
}

export const MINDMAP_STRUCTURE_SPECS: readonly MindMapStructureSpec[] = [
  { id: 'both', label: '均衡导图', group: '导图', xmindClass: 'org.xmind.ui.map.clockwise', allowOnBranch: false, navAxis: 'horizontal', bilateralSplit: true },
  { id: 'right', label: '向右逻辑', group: '逻辑', xmindClass: 'org.xmind.ui.logic.right', allowOnBranch: true, navAxis: 'horizontal' },
  { id: 'left', label: '向左逻辑', group: '逻辑', xmindClass: 'org.xmind.ui.logic.left', allowOnBranch: true, navAxis: 'horizontal' },
  { id: 'brace-right', label: '右括号图', group: '逻辑', xmindClass: 'org.xmind.ui.brace.right', allowOnBranch: true, navAxis: 'horizontal' },
  { id: 'brace-left', label: '左括号图', group: '逻辑', xmindClass: 'org.xmind.ui.brace.left', allowOnBranch: true, navAxis: 'horizontal' },
  { id: 'org-down', label: '向下组织', group: '组织', xmindClass: 'org.xmind.ui.org-chart.down', allowOnBranch: true, navAxis: 'vertical' },
  { id: 'org-up', label: '向上组织', group: '组织', xmindClass: 'org.xmind.ui.org-chart.up', allowOnBranch: true, navAxis: 'vertical' },
  { id: 'tree-right', label: '向右树形', group: '树形', xmindClass: 'org.xmind.ui.tree.right', allowOnBranch: true, navAxis: 'vertical' },
  { id: 'tree-left', label: '向左树形', group: '树形', xmindClass: 'org.xmind.ui.tree.left', allowOnBranch: true, navAxis: 'vertical' },
  { id: 'timeline-h', label: '水平时间轴', group: '时间', xmindClass: 'org.xmind.ui.timeline.horizontal', allowOnBranch: true, navAxis: 'horizontal' },
  { id: 'timeline-v', label: '垂直时间轴', group: '时间', xmindClass: 'org.xmind.ui.timeline.vertical', allowOnBranch: true, navAxis: 'vertical' },
  { id: 'fishbone-l', label: '鱼骨图(左)', group: '分析', xmindClass: 'org.xmind.ui.fishbone.leftHeaded', allowOnBranch: true, navAxis: 'horizontal' },
  { id: 'fishbone-r', label: '鱼骨图(右)', group: '分析', xmindClass: 'org.xmind.ui.fishbone.rightHeaded', allowOnBranch: true, navAxis: 'horizontal' },
  { id: 'matrix', label: '矩阵视图', group: '表格', xmindClass: 'org.xmind.ui.spreadsheet', allowOnBranch: true, navAxis: 'grid' },
  { id: 'treetable', label: '树型表格', group: '表格', xmindClass: 'org.xmind.ui.treetable', allowOnBranch: true, navAxis: 'horizontal' },
];

export const VALID_STRUCTURE_SET = new Set<MindMapStructureType>(
  MINDMAP_STRUCTURE_SPECS.map((s) => s.id)
);

/**
 * L1 Expanded 32 Node Shapes Catalog.
 */
export const EXPANDED_NODE_SHAPES: readonly {
  v: MindMapNodeShape;
  label: string;
  symbol: string;
}[] = [
  { v: 'rounded', label: '圆角', symbol: '⌐' },
  { v: 'rect', label: '直角', symbol: '□' },
  { v: 'pill', label: '胶囊', symbol: '⬭' },
  { v: 'underline', label: '下划线', symbol: 'A_' },
  { v: 'none', label: '无边框', symbol: 'Aa' },
  { v: 'double-rect', label: '双线框', symbol: '▣' },
  { v: 'octagon', label: '切角', symbol: '⯃' },
  { v: 'accent-left', label: '色条卡', symbol: '▌' },
  { v: 'card', label: '顶条卡', symbol: '▤' },
  { v: 'folded-note', label: '折角笺', symbol: '❏' },
  { v: 'speech', label: '气泡', symbol: '🗨' },
  { v: 'cloud', label: '云朵', symbol: '☁' },
  { v: 'ellipse', label: '椭圆', symbol: '◯' },
  { v: 'circle-badge', label: '徽章', symbol: '◎' },
  { v: 'diamond', label: '菱形', symbol: '◇' },
  { v: 'hexagon', label: '六边形', symbol: '⬡' },
  { v: 'parallelogram', label: '平行', symbol: '▱' },
  { v: 'trapezoid', label: '梯形', symbol: '⏢' },
  { v: 'arrow-right', label: '箭头', symbol: '⇨' },
  { v: 'flag', label: '旗标', symbol: '⚑' },
  { v: 'bookmark', label: '书签', symbol: '🔖' },
  { v: 'database', label: '数据库', symbol: '⌸' },
  { v: 'bracket', label: '括弧', symbol: '[ ]' },
  { v: 'top-bracket', label: '上括弧', symbol: '⎴' },
  { v: 'star', label: '星徽', symbol: '★' },
  { v: 'heart', label: '心形', symbol: '♥' },
  { v: 'shield', label: '护盾', symbol: '🛡' },
  { v: 'document', label: '波纹文档', symbol: '📄' },
  { v: 'multi-doc', label: '叠页文档', symbol: '📑' },
  { v: 'waterdrop', label: '水滴', symbol: '💧' },
  { v: 'quote', label: '引言框', symbol: '❝' },
  { v: 'curly-box', label: '花括弧', symbol: '{ }' },
];

/**
 * L1 8-Category Marker Catalog (backward-compatible with legacy p0/p1/p2/doing/done/star).
 */
export interface MarkerCategoryGroup {
  readonly id: string;
  readonly label: string;
  readonly markers: readonly MindMapMarkerPreset[];
}

export const MINDMAP_MARKER_CATEGORIES: readonly MarkerCategoryGroup[] = [
  {
    id: 'priority',
    label: '优先级',
    markers: [
      { id: 'p0', label: 'P0', color: '#F43F5E', category: 'priority', xmindId: 'priority-1' },
      { id: 'p1', label: 'P1', color: '#F59E0B', category: 'priority', xmindId: 'priority-2' },
      { id: 'p2', label: 'P2', color: '#38BDF8', category: 'priority', xmindId: 'priority-3' },
      { id: 'p3', label: 'P3', color: '#10B981', category: 'priority', xmindId: 'priority-4' },
      { id: 'p4', label: 'P4', color: '#8B5CF6', category: 'priority', xmindId: 'priority-5' },
      { id: 'p5', label: 'P5', color: '#EC4899', category: 'priority', xmindId: 'priority-6' },
      { id: 'p6', label: 'P6', color: '#64748B', category: 'priority', xmindId: 'priority-7' },
    ],
  },
  {
    id: 'progress',
    label: '任务进度',
    markers: [
      { id: 'prog-0', label: '0%', color: '#94A3B8', category: 'progress', progress: 0, xmindId: 'task-start' },
      { id: 'prog-25', label: '25%', color: '#38BDF8', category: 'progress', progress: 25, xmindId: 'task-quarter' },
      { id: 'doing', label: '50%', color: '#A855F7', category: 'progress', progress: 50, xmindId: 'task-half' },
      { id: 'prog-75', label: '75%', color: '#F59E0B', category: 'progress', progress: 75, xmindId: 'task-3quar' },
      { id: 'done', label: '100%', color: '#10B981', category: 'progress', progress: 100, xmindId: 'task-done' },
      { id: 'prog-pause', label: '暂停', color: '#F43F5E', category: 'progress', symbol: '⏸', xmindId: 'task-pause' },
    ],
  },
  {
    id: 'flag',
    label: '旗帜',
    markers: [
      { id: 'flag-red', label: '红旗', color: '#F43F5E', category: 'flag', symbol: '⚑', xmindId: 'flag-red' },
      { id: 'flag-orange', label: '橙旗', color: '#F97316', category: 'flag', symbol: '⚑', xmindId: 'flag-orange' },
      { id: 'flag-blue', label: '蓝旗', color: '#38BDF8', category: 'flag', symbol: '⚑', xmindId: 'flag-blue' },
      { id: 'flag-green', label: '绿旗', color: '#10B981', category: 'flag', symbol: '⚑', xmindId: 'flag-green' },
      { id: 'flag-purple', label: '紫旗', color: '#A855F7', category: 'flag', symbol: '⚑', xmindId: 'flag-purple' },
    ],
  },
  {
    id: 'star',
    label: '星标',
    markers: [
      { id: 'star', label: '金星', color: '#FACC15', category: 'star', symbol: '★', xmindId: 'star-yellow' },
      { id: 'star-red', label: '红星', color: '#F43F5E', category: 'star', symbol: '★', xmindId: 'star-red' },
      { id: 'star-blue', label: '蓝星', color: '#38BDF8', category: 'star', symbol: '★', xmindId: 'star-blue' },
      { id: 'star-green', label: '绿星', color: '#10B981', category: 'star', symbol: '★', xmindId: 'star-green' },
      { id: 'star-half', label: '半星', color: '#F59E0B', category: 'star', symbol: '⯨', xmindId: 'half-star-yellow' },
    ],
  },
  {
    id: 'arrow',
    label: '箭头',
    markers: [
      { id: 'arrow-up', label: '上升', color: '#10B981', category: 'arrow', symbol: '↑', xmindId: 'arrow-up' },
      { id: 'arrow-down', label: '下降', color: '#F43F5E', category: 'arrow', symbol: '↓', xmindId: 'arrow-down' },
      { id: 'arrow-right', label: '前进', color: '#38BDF8', category: 'arrow', symbol: '→', xmindId: 'arrow-right' },
      { id: 'arrow-left', label: '回退', color: '#F59E0B', category: 'arrow', symbol: '←', xmindId: 'arrow-left' },
      { id: 'arrow-loop', label: '循环', color: '#A855F7', category: 'arrow', symbol: '↻', xmindId: 'arrow-refresh' },
    ],
  },
  {
    id: 'symbol',
    label: '符号',
    markers: [
      { id: 'sym-check', label: '通过', color: '#10B981', category: 'symbol', symbol: '✓', xmindId: 'symbol-right' },
      { id: 'sym-cross', label: '否决', color: '#F43F5E', category: 'symbol', symbol: '✕', xmindId: 'symbol-wrong' },
      { id: 'sym-warn', label: '警示', color: '#F59E0B', category: 'symbol', symbol: '!', xmindId: 'symbol-exclam' },
      { id: 'sym-question', label: '疑问', color: '#38BDF8', category: 'symbol', symbol: '?', xmindId: 'symbol-question' },
      { id: 'sym-idea', label: '灵感', color: '#FACC15', category: 'symbol', symbol: '✦', xmindId: 'other-lightbulb' },
      { id: 'sym-fire', label: '紧急', color: '#FB7185', category: 'symbol', symbol: '▲', xmindId: 'other-fire' },
    ],
  },
  {
    id: 'mood',
    label: '状态',
    markers: [
      { id: 'mood-happy', label: '顺利', color: '#10B981', category: 'mood', symbol: '☺', xmindId: 'smiley-smile' },
      { id: 'mood-neutral', label: '平稳', color: '#94A3B8', category: 'mood', symbol: '◐', xmindId: 'smiley-boring' },
      { id: 'mood-risk', label: '阻塞', color: '#F43F5E', category: 'mood', symbol: '⊘', xmindId: 'smiley-angry' },
      { id: 'mood-pin', label: '锁定', color: '#38BDF8', category: 'mood', symbol: '◆', xmindId: 'symbol-pin' },
    ],
  },
  {
    id: 'time',
    label: '周期',
    markers: [
      { id: 'q1', label: 'Q1', color: '#38BDF8', category: 'time', xmindId: 'month-jan' },
      { id: 'q2', label: 'Q2', color: '#10B981', category: 'time', xmindId: 'month-apr' },
      { id: 'q3', label: 'Q3', color: '#F59E0B', category: 'time', xmindId: 'month-jul' },
      { id: 'q4', label: 'Q4', color: '#A855F7', category: 'time', xmindId: 'month-oct' },
    ],
  },
];

export const ALL_MINDMAP_MARKERS: readonly MindMapMarkerPreset[] = MINDMAP_MARKER_CATEGORIES.flatMap(
  (g) => g.markers
);

export const MARKER_BY_ID: ReadonlyMap<string, MindMapMarkerPreset> = new Map(
  ALL_MINDMAP_MARKERS.map((m) => [m.id, m])
);

export const MARKER_BY_XMIND_ID: ReadonlyMap<string, MindMapMarkerPreset> = new Map(
  ALL_MINDMAP_MARKERS.filter((m) => Boolean(m.xmindId)).map((m) => [m.xmindId!, m])
);

/**
 * L1 Built-in MindMap Templates (zero hardcoded logic in L2).
 */
export interface MindMapTemplateSpec {
  readonly id: string;
  readonly title: string;
  readonly category: '通用' | '项目' | '分析' | '时间' | '组织';
  readonly structure: MindMapStructureType;
  readonly rainbowBranch: boolean;
  readonly root: MindMapNode;
}

export const MINDMAP_TEMPLATES: readonly MindMapTemplateSpec[] = [
  {
    id: 'tpl-blank',
    title: '经典思维导图',
    category: '通用',
    structure: 'both',
    rainbowBranch: true,
    root: {
      id: 'tpl-root',
      title: '中心主题',
      isRoot: true,
      children: [
        { id: 'tpl-b1', title: '主分支 1', children: [{ id: 'tpl-b1-1', title: '要点 1.1' }, { id: 'tpl-b1-2', title: '要点 1.2' }] },
        { id: 'tpl-b2', title: '主分支 2', children: [{ id: 'tpl-b2-1', title: '要点 2.1' }] },
        { id: 'tpl-b3', title: '主分支 3', children: [{ id: 'tpl-b3-1', title: '要点 3.1' }] },
      ],
    },
  },
  {
    id: 'tpl-project',
    title: '项目全周期规划',
    category: '项目',
    structure: 'right',
    rainbowBranch: true,
    root: {
      id: 'tpl-proj-root',
      title: '项目规划',
      isRoot: true,
      numbering: { pattern: 'arabic', tiered: true },
      children: [
        {
          id: 'tpl-proj-1',
          title: '目标与范围',
          markers: ['p0'],
          children: [
            { id: 'tpl-proj-1a', title: '核心交付物', todo: { checked: false } },
            { id: 'tpl-proj-1b', title: '边界与非目标' },
          ],
        },
        {
          id: 'tpl-proj-2',
          title: '关键里程碑',
          structure: 'timeline-h',
          children: [
            { id: 'tpl-proj-2a', title: 'M1 需求冻结', task: { status: 'done', progress: 100, priority: 1, startDate: '2026-12-01', endDate: '2026-12-08' } },
            { id: 'tpl-proj-2b', title: 'M2 核心研发', task: { status: 'doing', progress: 50, priority: 1, startDate: '2026-12-09', endDate: '2026-12-20' } },
            { id: 'tpl-proj-2c', title: 'M3 验收上线', task: { status: 'todo', progress: 0, priority: 2, startDate: '2026-12-21', endDate: '2026-12-28' } },
          ],
        },
        {
          id: 'tpl-proj-3',
          title: '风险与预案',
          markers: ['sym-warn'],
          children: [
            { id: 'tpl-proj-3a', title: '进度延期预案' },
            { id: 'tpl-proj-3b', title: '兼容性回滚策略' },
          ],
        },
      ],
    },
  },
  {
    id: 'tpl-swot',
    title: 'SWOT 战略分析',
    category: '分析',
    structure: 'matrix',
    rainbowBranch: true,
    root: {
      id: 'tpl-swot-root',
      title: 'SWOT 分析',
      isRoot: true,
      children: [
        { id: 'tpl-swot-s', title: 'S 优势', markers: ['sym-check'], children: [{ id: 'tpl-swot-s1', title: '核心壁垒' }, { id: 'tpl-swot-s2', title: '资源沉淀' }] },
        { id: 'tpl-swot-w', title: 'W 劣势', markers: ['sym-warn'], children: [{ id: 'tpl-swot-w1', title: '短板能力' }, { id: 'tpl-swot-w2', title: '瓶颈环节' }] },
        { id: 'tpl-swot-o', title: 'O 机会', markers: ['star'], children: [{ id: 'tpl-swot-o1', title: '增量市场' }, { id: 'tpl-swot-o2', title: '技术红利' }] },
        { id: 'tpl-swot-t', title: 'T 威胁', markers: ['flag-red'], children: [{ id: 'tpl-swot-t1', title: '竞品冲击' }, { id: 'tpl-swot-t2', title: '合规风险' }] },
      ],
    },
  },
  {
    id: 'tpl-fishbone',
    title: '鱼骨图根因分析',
    category: '分析',
    structure: 'fishbone-l',
    rainbowBranch: true,
    root: {
      id: 'tpl-fb-root',
      title: '核心问题现象',
      isRoot: true,
      children: [
        { id: 'tpl-fb-1', title: '人员', children: [{ id: 'tpl-fb-1a', title: '分工不清' }, { id: 'tpl-fb-1b', title: '经验盲区' }] },
        { id: 'tpl-fb-2', title: '流程', children: [{ id: 'tpl-fb-2a', title: '缺少门禁' }, { id: 'tpl-fb-2b', title: '交接失真' }] },
        { id: 'tpl-fb-3', title: '工具', children: [{ id: 'tpl-fb-3a', title: '缺少自动化' }] },
        { id: 'tpl-fb-4', title: '环境', children: [{ id: 'tpl-fb-4a', title: '依赖版本漂移' }] },
      ],
    },
  },
  {
    id: 'tpl-org',
    title: '团队组织架构',
    category: '组织',
    structure: 'org-down',
    rainbowBranch: false,
    root: {
      id: 'tpl-org-root',
      title: '研发中心',
      isRoot: true,
      children: [
        { id: 'tpl-org-1', title: '架构组', children: [{ id: 'tpl-org-1a', title: '核心引擎' }, { id: 'tpl-org-1b', title: '基础设施' }] },
        { id: 'tpl-org-2', title: '产品研发组', children: [{ id: 'tpl-org-2a', title: '前端交互' }, { id: 'tpl-org-2b', title: '服务端' }] },
        { id: 'tpl-org-3', title: '质量保障组', children: [{ id: 'tpl-org-3a', title: '自动化测试' }] },
      ],
    },
  },
  {
    id: 'tpl-timeline',
    title: '季度路线时间轴',
    category: '时间',
    structure: 'timeline-h',
    rainbowBranch: true,
    root: {
      id: 'tpl-tl-root',
      title: '年度演进路线',
      isRoot: true,
      children: [
        { id: 'tpl-tl-q1', title: 'Q1 基础底座', markers: ['q1'], children: [{ id: 'tpl-tl-q1a', title: '核心架构重构' }] },
        { id: 'tpl-tl-q2', title: 'Q2 能力拓展', markers: ['q2'], children: [{ id: 'tpl-tl-q2a', title: '插件生态上线' }] },
        { id: 'tpl-tl-q3', title: 'Q3 效能跃升', markers: ['q3'], children: [{ id: 'tpl-tl-q3a', title: '自动化闭环' }] },
        { id: 'tpl-tl-q4', title: 'Q4 规模推广', markers: ['q4'], children: [{ id: 'tpl-tl-q4a', title: '稳定版发布' }] },
      ],
    },
  },
  {
    id: 'tpl-okr',
    title: 'OKR 目标拆解',
    category: '项目',
    structure: 'treetable',
    rainbowBranch: true,
    root: {
      id: 'tpl-okr-root',
      title: '季度 OKR',
      isRoot: true,
      children: [
        {
          id: 'tpl-okr-o1',
          title: 'O1 打造极致体验',
          markers: ['p0'],
          children: [
            { id: 'tpl-okr-kr1', title: 'KR1 核心延迟 < 50ms', task: { status: 'doing', progress: 60, priority: 1 } },
            { id: 'tpl-okr-kr2', title: 'KR2 零线上回归故障', task: { status: 'todo', progress: 20, priority: 1 } },
          ],
        },
        {
          id: 'tpl-okr-o2',
          title: 'O2 提升交付效率',
          markers: ['p1'],
          children: [
            { id: 'tpl-okr-kr3', title: 'KR1 端到端覆盖率 100%', task: { status: 'doing', progress: 80, priority: 2 } },
          ],
        },
      ],
    },
  },
  {
    id: 'tpl-retro',
    title: '周会复盘清单',
    category: '通用',
    structure: 'brace-right',
    rainbowBranch: true,
    root: {
      id: 'tpl-retro-root',
      title: '本周复盘',
      isRoot: true,
      children: [
        { id: 'tpl-retro-1', title: '核心进展', markers: ['done'], children: [{ id: 'tpl-retro-1a', title: '已完成事项', todo: { checked: true } }] },
        { id: 'tpl-retro-2', title: '阻塞风险', markers: ['sym-warn'], children: [{ id: 'tpl-retro-2a', title: '待协调依赖', todo: { checked: false } }] },
        { id: 'tpl-retro-3', title: '下周计划', markers: ['arrow-right'], children: [{ id: 'tpl-retro-3a', title: '重点推进项', todo: { checked: false } }] },
      ],
    },
  },
];

/**
 * L1 Key Assist Shortcut Cheatsheet Catalog.
 */
export interface ShortcutGroupSpec {
  readonly title: string;
  readonly items: readonly { readonly keys: string; readonly desc: string }[];
}

export const MINDMAP_SHORTCUT_GROUPS: readonly ShortcutGroupSpec[] = [
  {
    title: '导航与多选穿梭',
    items: [
      { keys: '↑ / ↓ / ← / →', desc: '按分支拓扑与空间快速切换主题' },
      { keys: 'Shift + 方向键', desc: '沿方向连续扩展多选主题' },
      { keys: 'Ctrl + 方向键', desc: '编辑中提交并立即跳至相邻主题' },
      { keys: 'Tab (编辑中)', desc: '提交并直接新增下级子主题' },
      { keys: '直接输入文字 / F2', desc: '立即开改当前选中主题标题' },
      { keys: 'Alt + ↑ / ↓', desc: '上移 / 下移同级排序' },
    ],
  },
  {
    title: '主题创建与结构',
    items: [
      { keys: 'Tab', desc: '新增子主题' },
      { keys: 'Enter', desc: '下方新增同级主题' },
      { keys: 'Shift + Enter', desc: '上方新增同级主题（编辑态内换行）' },
      { keys: 'Ctrl + Shift + P', desc: '插入父主题' },
      { keys: 'Ctrl + Shift + F', desc: '插入自由主题' },
      { keys: 'Ctrl + D', desc: '复制节点分支' },
      { keys: 'Delete', desc: '删除选中对象' },
    ],
  },
  {
    title: '附加元素、视图与检索',
    items: [
      { keys: 'Ctrl + L / ] / B', desc: '联系线 / 概要 / 外框' },
      { keys: 'Alt + C', desc: '插入标注气泡' },
      { keys: 'F3 / F4 / F6', desc: '标签 / 笔记 / 公式' },
      { keys: 'Ctrl + T / Shift + T', desc: '待办复选 / 任务面板' },
      { keys: 'Ctrl + 1 ~ 7', desc: '快速设置优先级' },
      { keys: 'Space', desc: '长按拖动画布 / 短按折叠分支' },
      { keys: 'Ctrl + F / Ctrl + H', desc: '查找 / 查找与替换' },
      { keys: 'Ctrl + 0 / Ctrl + /', desc: '重置 100% 居中 / 快捷键速查' },
    ],
  },
];

/**
 * SSOT Multi-Sheet normalization helpers (backward-compatible with legacy single-sheet MindMapDocument).
 */
export function buildSheetFromDocumentFields(doc: MindMapDocument, sheetId = 'sheet-1'): MindMapSheet {
  return {
    id: sheetId,
    title: doc.root.title || doc.title || '画布 1',
    root: doc.root,
    relationships: doc.relationships ?? [],
    floatingTopics: doc.floatingTopics ?? [],
    zones: doc.zones ?? [],
    layout: doc.layout ?? 'right',
    branchStyle: doc.branchStyle ?? 'curve',
    globalBranchLineWidth: doc.globalBranchLineWidth,
    rainbowBranch: doc.rainbowBranch,
    rainbowPaletteId: doc.rainbowPaletteId,
    branchColor: doc.branchColor ?? '#4F87FF',
    canvasBg: doc.canvasBg ?? 'dots',
    canvasBgColor: doc.canvasBgColor,
    compactLayout: doc.compactLayout ?? false,
    taperedBranch: doc.taperedBranch,
    justifyAlignment: doc.justifyAlignment ?? false,
    autoColorFloating: doc.autoColorFloating ?? false,
    autoColorRelationships: doc.autoColorRelationships ?? false,
    globalFontFamily: doc.globalFontFamily ?? 'system',
    cjkFontFamily: doc.cjkFontFamily,
    globalFontScale: doc.globalFontScale,
    skeletonId: doc.skeletonId,
    themeId: doc.themeId,
    rootOffset: doc.rootOffset,
    showTopicCount: doc.showTopicCount ?? false,
    expandAllNotes: doc.expandAllNotes ?? false,
    dataMasking: doc.dataMasking ?? false,
  };
}

export function normalizeDocumentSheets(doc: MindMapDocument): MindMapDocument {
  if (Array.isArray(doc.sheets) && doc.sheets.length > 0) {
    const activeSheet =
      doc.sheets.find((s) => s.id === doc.activeSheetId) ?? doc.sheets[0];
    return syncActiveSheetToDocFields({
      ...doc,
      activeSheetId: activeSheet.id,
    }, activeSheet);
  }
  const primarySheet = buildSheetFromDocumentFields(doc, 'sheet-1');
  return {
    ...doc,
    sheets: [primarySheet],
    activeSheetId: primarySheet.id,
  };
}

export function getActiveSheet(doc: MindMapDocument): MindMapSheet {
  if (Array.isArray(doc.sheets) && doc.sheets.length > 0) {
    return doc.sheets.find((s) => s.id === doc.activeSheetId) ?? doc.sheets[0];
  }
  return buildSheetFromDocumentFields(doc, 'sheet-1');
}

export function syncActiveSheetToDocFields(
  doc: MindMapDocument,
  activeSheet: MindMapSheet
): MindMapDocument {
  const existingSheets =
    Array.isArray(doc.sheets) && doc.sheets.length > 0
      ? doc.sheets
      : [activeSheet];
  const nextSheets = existingSheets.map((s) =>
    s.id === activeSheet.id ? activeSheet : s
  );
  return {
    ...doc,
    sheets: nextSheets,
    activeSheetId: activeSheet.id,
    root: activeSheet.root,
    relationships: activeSheet.relationships ?? [],
    floatingTopics: activeSheet.floatingTopics ?? [],
    zones: activeSheet.zones ?? [],
    layout: activeSheet.layout ?? 'right',
    branchStyle: activeSheet.branchStyle ?? 'curve',
    globalBranchLineWidth: activeSheet.globalBranchLineWidth,
    rainbowBranch: activeSheet.rainbowBranch,
    rainbowPaletteId: activeSheet.rainbowPaletteId,
    branchColor: activeSheet.branchColor ?? '#4F87FF',
    canvasBg: activeSheet.canvasBg ?? 'dots',
    canvasBgColor: activeSheet.canvasBgColor,
    compactLayout: activeSheet.compactLayout ?? false,
    taperedBranch: activeSheet.taperedBranch,
    justifyAlignment: activeSheet.justifyAlignment ?? false,
    autoColorFloating: activeSheet.autoColorFloating ?? false,
    autoColorRelationships: activeSheet.autoColorRelationships ?? false,
    globalFontFamily: activeSheet.globalFontFamily ?? 'system',
    cjkFontFamily: activeSheet.cjkFontFamily,
    globalFontScale: activeSheet.globalFontScale,
    skeletonId: activeSheet.skeletonId,
    themeId: activeSheet.themeId,
    rootOffset: activeSheet.rootOffset,
    showTopicCount: activeSheet.showTopicCount ?? false,
    showMarkerLegend: activeSheet.showMarkerLegend ?? false,
    expandAllNotes: activeSheet.expandAllNotes ?? false,
    dataMasking: activeSheet.dataMasking ?? false,
  };
}

export function createDefaultMindMapSheet(
  title = '画布 1',
  root?: MindMapNode,
): MindMapSheet {
  const id = `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const seedRoot: MindMapNode = root
    ? JSON.parse(JSON.stringify(root))
    : {
        id: 'root-mindmap-topic',
        title,
        isRoot: true,
        children: [
          { id: `branch-${Date.now()}-1`, title: '分支主题 1' },
          { id: `branch-${Date.now()}-2`, title: '分支主题 2' },
        ],
      };
  seedRoot.isRoot = true;
  return {
    id,
    title,
    root: seedRoot,
    relationships: [],
    floatingTopics: [],
    zones: [],
    layout: 'right',
    branchStyle: 'curve',
    rainbowBranch: true,
    rainbowPaletteId: 'ocean',
    taperedBranch: true,
    branchColor: '#4F87FF',
    canvasBg: 'dots',
  };
}

export interface MindMapViewportPolicy {
  readonly defaultZoom: number;
  readonly focusTarget: 'central';
}

export const DEFAULT_MINDMAP_VIEWPORT_POLICY: MindMapViewportPolicy = {
  defaultZoom: 1,
  focusTarget: 'central',
} as const;

/**
 * L1 Declarative Crisp Viewport & Drag Transform Policy:
 * Keeps active canvas pan and rigid-group drag crisp via 2D integer-pixel alignment
 * without promoting frozen low-DPI `will-change: transform` GPU textures.
 */
export const DEFAULT_MINDMAP_TRANSFORM_POLICY: CrispTransformPolicy = {
  snapToIntegerPx: true,
  use2dTransform: true,
} as const;

export interface MindMapKeyboardNavPolicy {
  readonly viewportMarginPx: number;
  readonly allowCrossBranchCousinFallback: boolean;
  readonly allowFloatingSpatialFallback: boolean;
  readonly autoSelectRootWhenEmpty: boolean;
  readonly spatialCorridorRatio: number;
  readonly spatialCrossAxisSlackPx: number;
  readonly horizontalSpatialSlackPx: number;
  readonly cousinPerpSlackPx: number;
}

export const DEFAULT_MINDMAP_KEYBOARD_NAV_POLICY: MindMapKeyboardNavPolicy = {
  viewportMarginPx: 48,
  allowCrossBranchCousinFallback: true,
  allowFloatingSpatialFallback: true,
  autoSelectRootWhenEmpty: true,
  spatialCorridorRatio: 0.9,
  spatialCrossAxisSlackPx: 48,
  horizontalSpatialSlackPx: 24,
  cousinPerpSlackPx: 140,
} as const;
