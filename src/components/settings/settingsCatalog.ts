/**
 * L1 Declarative Global Settings Navigation Registry (Zero React/DOM dependencies).
 * Adding or reordering settings sections requires editing only this catalog.
 */

export type SettingsSectionId = 'appearance' | 'ai' | 'mcp' | 'general';

export type SettingsNavIconKey = 'palette' | 'sparkles' | 'bot' | 'sliders';

export interface SettingsNavSection<TId extends string = SettingsSectionId> {
  readonly id: TId;
  readonly label: string;
  readonly shortDesc: string;
  readonly iconKey: SettingsNavIconKey;
}

export const OPEN_SETTINGS_EVENT = 'selfwork:open-settings';

export const SETTINGS_NAV_SECTIONS: readonly SettingsNavSection[] = [
  {
    id: 'appearance',
    label: '外观背景',
    shortDesc: '氛围动效、自定义壁纸与画布透光',
    iconKey: 'palette',
  },
  {
    id: 'ai',
    label: 'AI 助手',
    shortDesc: '文档 AI 模型、API Key 与低风险确认策略',
    iconKey: 'sparkles',
  },
  {
    id: 'mcp',
    label: 'MCP 接入',
    shortDesc: '本地热同步 API、Agent 权限与能力图谱',
    iconKey: 'bot',
  },
  {
    id: 'general',
    label: '常规与数据',
    shortDesc: '应用内核状态、版本与本地数据目录',
    iconKey: 'sliders',
  },
];

/**
 * Resolve a requested settings section ID against a declarative catalog,
 * safely falling back to the first section if unknown or blank.
 */
export function resolveSettingsSectionId<TId extends string>(
  requested: string | null | undefined,
  catalog: readonly { readonly id: TId }[],
): TId | null {
  if (!Array.isArray(catalog) || catalog.length === 0) return null;
  if (typeof requested === 'string' && requested.trim()) {
    const trimmed = requested.trim();
    const hit = catalog.find((item) => item.id === trimmed);
    if (hit) return hit.id;
  }
  return catalog[0].id;
}
