import type {
  LauncherItem,
  LauncherStorageData,
  LauncherSubGroup,
} from '../../types/launcher.ts';

export interface GroupedStandardSection {
  group: LauncherSubGroup;
  items: LauncherItem[];
}

export interface PartitionedStandardItems {
  groupedSections: GroupedStandardSection[];
  ungroupedItems: LauncherItem[];
}

export type CanvasSectionKind = 'bundles' | 'ungrouped' | 'group';

export function makeSectionCollapseKey(
  categoryId: string,
  sectionKind: CanvasSectionKind,
  groupId?: string
): string {
  if (sectionKind === 'group' && groupId) {
    return `section:${categoryId}:group:${groupId}`;
  }
  return `section:${categoryId}:${sectionKind}`;
}

export function makeComboCollapseKey(comboId: string): string {
  return `combo:${comboId}`;
}

export function getCategorySubGroups(
  groups: readonly LauncherSubGroup[] | undefined,
  categoryId: string
): LauncherSubGroup[] {
  if (!Array.isArray(groups) || groups.length === 0) return [];
  return groups
    .filter((g) => g.categoryId === categoryId)
    .slice()
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
}

/**
 * 通用二级子分组分区引擎（100% 内容无关）：
 * - 自动校验 groupId 是否属于当前分类的有效子分组；无效或跨类脏引用自动回流至未分组区。
 * - 搜索激活时自动隐藏 0 命中的空子分组，避免视觉噪音。
 */
export function partitionStandardItems(
  standardItems: readonly LauncherItem[],
  categoryGroups: readonly LauncherSubGroup[],
  hasSearchQuery: boolean
): PartitionedStandardItems {
  const bucketByGroupId = new Map<string, LauncherItem[]>();
  for (const group of categoryGroups) {
    bucketByGroupId.set(group.id, []);
  }

  const ungroupedItems: LauncherItem[] = [];
  for (const item of standardItems) {
    if (item.type === 'bundle') continue;
    const bucket = item.groupId ? bucketByGroupId.get(item.groupId) : undefined;
    if (bucket) {
      bucket.push(item);
    } else {
      ungroupedItems.push(item);
    }
  }

  const groupedSections: GroupedStandardSection[] = [];
  for (const group of categoryGroups) {
    const items = bucketByGroupId.get(group.id) || [];
    if (hasSearchQuery && items.length === 0) {
      continue;
    }
    groupedSections.push({ group, items });
  }

  return { groupedSections, ungroupedItems };
}

export function createSubGroupInStorage(
  storage: LauncherStorageData,
  categoryId: string,
  rawName: string,
  now: number,
  idSuffix?: string
): { nextStorage: LauncherStorageData; createdGroup: LauncherSubGroup | null } {
  const name = rawName.trim();
  if (!name) {
    return { nextStorage: storage, createdGroup: null };
  }
  const existingGroups = storage.groups || [];
  const categoryGroups = existingGroups.filter((g) => g.categoryId === categoryId);
  const nextOrder =
    categoryGroups.length > 0
      ? Math.max(...categoryGroups.map((g) => g.order)) + 1
      : 0;
  const suffix = idSuffix || Math.random().toString(36).slice(2, 6);
  const createdGroup: LauncherSubGroup = {
    id: `grp-${now}-${suffix}`,
    categoryId,
    name,
    order: nextOrder,
    createdAt: now,
  };
  return {
    nextStorage: {
      ...storage,
      groups: [...existingGroups, createdGroup],
    },
    createdGroup,
  };
}

export function renameSubGroupInStorage(
  storage: LauncherStorageData,
  groupId: string,
  rawName: string
): LauncherStorageData {
  const name = rawName.trim();
  if (!name || !storage.groups) return storage;
  return {
    ...storage,
    groups: storage.groups.map((g) => (g.id === groupId ? { ...g, name } : g)),
  };
}

/**
 * 安全解散子分组：仅删除分组元数据并将归属项回流未分组，绝不连带删除启动项。
 */
export function removeSubGroupSafely(
  storage: LauncherStorageData,
  groupId: string
): LauncherStorageData {
  const remainingGroups = (storage.groups || []).filter((g) => g.id !== groupId);
  const updatedItems = storage.items.map((item) =>
    item.groupId === groupId ? { ...item, groupId: undefined } : item
  );
  return {
    ...storage,
    groups: remainingGroups,
    items: updatedItems,
  };
}

/**
 * 批量或单项归组：仅作用于指定分类内的非组合项，且校验目标子分组归属同一分类。
 */
export function moveItemsToSubGroup(
  storage: LauncherStorageData,
  itemIds: readonly string[],
  categoryId: string,
  targetGroupId: string | undefined,
  now: number
): LauncherStorageData {
  if (itemIds.length === 0) return storage;
  const idSet = new Set(itemIds);
  const validGroupExists =
    !targetGroupId ||
    (storage.groups || []).some(
      (g) => g.id === targetGroupId && g.categoryId === categoryId
    );
  const resolvedGroupId = validGroupExists ? targetGroupId : undefined;

  return {
    ...storage,
    items: storage.items.map((item) => {
      if (!idSet.has(item.id)) return item;
      if (item.type === 'bundle' || item.categoryId !== categoryId) return item;
      return {
        ...item,
        groupId: resolvedGroupId,
        updatedAt: now,
      };
    }),
  };
}

/**
 * 删除分类时同步清理该分类下的子分组并重置回流项的 groupId，防止跨类悬空引用。
 */
export function deleteCategoryAndCleanGroups(
  storage: LauncherStorageData,
  categoryId: string,
  fallbackCategoryId: string
): LauncherStorageData {
  const remainingGroups = (storage.groups || []).filter(
    (g) => g.categoryId !== categoryId
  );
  const updatedItems = storage.items.map((item) =>
    item.categoryId === categoryId
      ? { ...item, categoryId: fallbackCategoryId, groupId: undefined }
      : item
  );
  return {
    ...storage,
    categories: storage.categories.filter((c) => c.id !== categoryId),
    groups: remainingGroups,
    items: updatedItems,
    activeCategoryId:
      storage.activeCategoryId === categoryId
        ? fallbackCategoryId
        : storage.activeCategoryId,
  };
}

/**
 * 搜索穿透判定：搜索激活且该区块有命中项时临时强制展开，不改写用户的持久化折叠记忆。
 */
export function resolveEffectiveCollapsed(
  persistedCollapsed: boolean,
  hasSearchQuery: boolean,
  matchedItemCount: number
): boolean {
  if (hasSearchQuery && matchedItemCount > 0) {
    return false;
  }
  return persistedCollapsed;
}
