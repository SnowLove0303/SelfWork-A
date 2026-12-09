/**
 * L1 Curated Vector SVG Sticker Catalog (Zero React/DOM dependencies, crisp at any zoom & SVG export).
 */

export interface MindMapStickerSpec {
  readonly id: string;
  readonly label: string;
  readonly category: '状态' | '商务' | '技术' | '创意';
  readonly accent: string;
  /** Pure inner SVG markup inside viewBox="0 0 28 28" for both React & High-Fidelity SVG export */
  readonly svgInner: string;
}

export const MINDMAP_STICKERS: readonly MindMapStickerSpec[] = [
  // 状态
  {
    id: 'stk-rocket',
    label: '启动发射',
    category: '状态',
    accent: '#38BDF8',
    svgInner:
      '<circle cx="14" cy="14" r="12" fill="#0EA5E9" fill-opacity="0.18" stroke="#38BDF8" stroke-width="1.5"/>' +
      '<path d="M14 6 C17 9 18 13 18 16 L14 14.5 L10 16 C10 13 11 9 14 6 Z" fill="#38BDF8"/>' +
      '<circle cx="14" cy="11.5" r="1.5" fill="#0F172A"/>' +
      '<path d="M11.5 17.5 L14 22 L16.5 17.5 Z" fill="#F59E0B"/>',
  },
  {
    id: 'stk-target',
    label: '核心目标',
    category: '状态',
    accent: '#F43F5E',
    svgInner:
      '<circle cx="14" cy="14" r="11" fill="#F43F5E" fill-opacity="0.16" stroke="#F43F5E" stroke-width="1.6"/>' +
      '<circle cx="14" cy="14" r="6.8" fill="none" stroke="#FB7185" stroke-width="1.6"/>' +
      '<circle cx="14" cy="14" r="2.8" fill="#F43F5E"/>',
  },
  {
    id: 'stk-check',
    label: '里程碑达成',
    category: '状态',
    accent: '#10B981',
    svgInner:
      '<circle cx="14" cy="14" r="11.5" fill="#10B981" fill-opacity="0.2" stroke="#10B981" stroke-width="1.6"/>' +
      '<path d="M9 14.3 L12.6 17.8 L19.2 10.5" fill="none" stroke="#34D399" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'stk-warning',
    label: '风险警示',
    category: '状态',
    accent: '#F59E0B',
    svgInner:
      '<path d="M14 4.5 L24 21.5 H4 Z" fill="#F59E0B" fill-opacity="0.22" stroke="#F59E0B" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<line x1="14" y1="10.5" x2="14" y2="15.5" stroke="#FBBF24" stroke-width="2" stroke-linecap="round"/>' +
      '<circle cx="14" cy="18.6" r="1.2" fill="#FBBF24"/>',
  },
  // 商务
  {
    id: 'stk-trophy',
    label: '关键成果',
    category: '商务',
    accent: '#FBBF24',
    svgInner:
      '<circle cx="14" cy="14" r="12" fill="#F59E0B" fill-opacity="0.16" stroke="#FBBF24" stroke-width="1.4"/>' +
      '<path d="M9.5 8 H18.5 V12.5 C18.5 15.2 16.5 17 14 17 C11.5 17 9.5 15.2 9.5 12.5 Z" fill="#FBBF24"/>' +
      '<path d="M12 17 V20 H16 V17 M10.5 20 H17.5" stroke="#FDE68A" stroke-width="1.6" stroke-linecap="round"/>',
  },
  {
    id: 'stk-chart',
    label: '增长数据',
    category: '商务',
    accent: '#22C55E',
    svgInner:
      '<rect x="3" y="3" width="22" height="22" rx="6" fill="#22C55E" fill-opacity="0.16" stroke="#22C55E" stroke-width="1.4"/>' +
      '<rect x="7.5" y="15" width="3" height="5.5" rx="1" fill="#4ADE80"/>' +
      '<rect x="12.5" y="11.5" width="3" height="9" rx="1" fill="#22C55E"/>' +
      '<rect x="17.5" y="7.5" width="3" height="13" rx="1" fill="#86EFAC"/>',
  },
  {
    id: 'stk-team',
    label: '协同团队',
    category: '商务',
    accent: '#818CF8',
    svgInner:
      '<circle cx="14" cy="14" r="12" fill="#6366F1" fill-opacity="0.18" stroke="#818CF8" stroke-width="1.4"/>' +
      '<circle cx="14" cy="10.5" r="3" fill="#A5B4FC"/>' +
      '<path d="M8.5 19.5 C8.5 16.5 11 15 14 15 C17 15 19.5 16.5 19.5 19.5" fill="none" stroke="#C7D2FE" stroke-width="2" stroke-linecap="round"/>',
  },
  {
    id: 'stk-calendar',
    label: '关键排期',
    category: '商务',
    accent: '#EC4899',
    svgInner:
      '<rect x="4" y="6" width="20" height="18" rx="4" fill="#EC4899" fill-opacity="0.18" stroke="#F472B6" stroke-width="1.5"/>' +
      '<path d="M4 11 H24 M9 4 V8 M19 4 V8" stroke="#F472B6" stroke-width="1.6" stroke-linecap="round"/>' +
      '<circle cx="10.5" cy="16" r="1.5" fill="#FBCFE8"/><circle cx="17.5" cy="16" r="1.5" fill="#FBCFE8"/>',
  },
  // 技术
  {
    id: 'stk-cpu',
    label: '核心引擎',
    category: '技术',
    accent: '#06B6D4',
    svgInner:
      '<rect x="7" y="7" width="14" height="14" rx="3" fill="#06B6D4" fill-opacity="0.22" stroke="#22D3EE" stroke-width="1.6"/>' +
      '<rect x="11" y="11" width="6" height="6" rx="1" fill="#22D3EE"/>' +
      '<path d="M11 4 V7 M17 4 V7 M11 21 V24 M17 21 V24 M4 11 H7 M4 17 H7 M21 11 H24 M21 17 H24" stroke="#67E8F9" stroke-width="1.5" stroke-linecap="round"/>',
  },
  {
    id: 'stk-shield',
    label: '安全护盾',
    category: '技术',
    accent: '#14B8A6',
    svgInner:
      '<path d="M14 4 L22.5 7.5 V13.5 C22.5 18.8 18.8 22.3 14 24 C9.2 22.3 5.5 18.8 5.5 13.5 V7.5 Z" fill="#14B8A6" fill-opacity="0.22" stroke="#2DD4BF" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M10.5 14 L13 16.5 L17.8 11.2" fill="none" stroke="#99F6E4" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  {
    id: 'stk-bug',
    label: '缺陷排查',
    category: '技术',
    accent: '#FB7185',
    svgInner:
      '<circle cx="14" cy="14" r="11.5" fill="#F43F5E" fill-opacity="0.16" stroke="#FB7185" stroke-width="1.4"/>' +
      '<ellipse cx="14" cy="15" rx="4.5" ry="5.5" fill="#FB7185"/>' +
      '<circle cx="14" cy="9" r="2.2" fill="#FDA4AF"/>' +
      '<path d="M7 13 H10 M18 13 H21 M7 17 H10 M18 17 H21" stroke="#FDA4AF" stroke-width="1.4" stroke-linecap="round"/>',
  },
  {
    id: 'stk-database',
    label: '数据存储',
    category: '技术',
    accent: '#60A5FA',
    svgInner:
      '<ellipse cx="14" cy="8.5" rx="8" ry="3" fill="#3B82F6" fill-opacity="0.32" stroke="#60A5FA" stroke-width="1.5"/>' +
      '<path d="M6 8.5 V19.5 C6 21.2 9.6 22.5 14 22.5 C18.4 22.5 22 21.2 22 19.5 V8.5" fill="#3B82F6" fill-opacity="0.16" stroke="#60A5FA" stroke-width="1.5"/>' +
      '<path d="M6 14 C6 15.7 9.6 17 14 17 C18.4 17 22 15.7 22 14" fill="none" stroke="#93C5FD" stroke-width="1.3"/>',
  },
  // 创意
  {
    id: 'stk-bulb',
    label: '灵感洞察',
    category: '创意',
    accent: '#FACC15',
    svgInner:
      '<circle cx="14" cy="14" r="12" fill="#EAB308" fill-opacity="0.16" stroke="#FACC15" stroke-width="1.4"/>' +
      '<path d="M14 6.5 C10.7 6.5 8.5 8.8 8.5 11.7 C8.5 13.7 9.7 15.2 11 16.3 V18.5 H17 V16.3 C18.3 15.2 19.5 13.7 19.5 11.7 C19.5 8.8 17.3 6.5 14 6.5 Z" fill="#FACC15"/>' +
      '<line x1="11.5" y1="20.8" x2="16.5" y2="20.8" stroke="#FEF08A" stroke-width="1.8" stroke-linecap="round"/>',
  },
  {
    id: 'stk-spark',
    label: 'AI 赋能',
    category: '创意',
    accent: '#C084FC',
    svgInner:
      '<circle cx="14" cy="14" r="12" fill="#A855F7" fill-opacity="0.18" stroke="#C084FC" stroke-width="1.4"/>' +
      '<path d="M14 5.5 L16 11.5 L22 13.5 L16 15.5 L14 21.5 L12 15.5 L6 13.5 L12 11.5 Z" fill="#D8B4FE"/>',
  },
  {
    id: 'stk-compass',
    label: '战略方向',
    category: '创意',
    accent: '#34D399',
    svgInner:
      '<circle cx="14" cy="14" r="11" fill="#10B981" fill-opacity="0.16" stroke="#34D399" stroke-width="1.5"/>' +
      '<polygon points="18.5,9.5 15.5,15.5 9.5,18.5 12.5,12.5" fill="#34D399"/>' +
      '<circle cx="14" cy="14" r="1.4" fill="#0F172A"/>',
  },
  {
    id: 'stk-flame',
    label: '高优热点',
    category: '创意',
    accent: '#FB923C',
    svgInner:
      '<circle cx="14" cy="14" r="12" fill="#F97316" fill-opacity="0.18" stroke="#FB923C" stroke-width="1.4"/>' +
      '<path d="M14.5 6 C17.5 9 19 12.2 19 15 C19 18.2 16.8 20.5 14 20.5 C11.2 20.5 9 18.2 9 15 C9 13 10 11 11.5 9.5 C11.5 11.3 12.5 12.2 13.5 12.2 C13.5 9.8 14 7.8 14.5 6 Z" fill="#FB923C"/>',
  },
];

export const STICKER_BY_ID = new Map<string, MindMapStickerSpec>(
  MINDMAP_STICKERS.map((s) => [s.id, s]),
);

export const STICKER_CATEGORIES: readonly MindMapStickerSpec['category'][] = [
  '状态',
  '商务',
  '技术',
  '创意',
];

export function renderStickerSvgMarkup(stickerId: string, x: number, y: number, size = 22): string {
  const spec = STICKER_BY_ID.get(stickerId);
  if (!spec) return '';
  const scale = size / 28;
  return `<g data-svg-sticker="${stickerId}" transform="translate(${x}, ${y}) scale(${scale.toFixed(4)})">${spec.svgInner}</g>`;
}
