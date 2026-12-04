import { useState, useCallback } from 'react';

type CollapsedRecord = Record<string, true>;

function readCollapsedRecord(storageKey: string): CollapsedRecord {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: CollapsedRecord = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (val === true) {
        clean[key] = true;
      }
    }
    return clean;
  } catch (err) {
    console.warn(`[useCollapsibleSet] Failed to read "${storageKey}":`, err);
    return {};
  }
}

function writeCollapsedRecord(storageKey: string, record: CollapsedRecord): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(record));
  } catch (err) {
    console.warn(`[useCollapsibleSet] Failed to persist "${storageKey}":`, err);
  }
}

/**
 * 通用可持久化折叠状态集合 Hook（跨组件/跨模块复用，零业务耦合）
 */
export function useCollapsibleSet(storageKey: string) {
  const [collapsedMap, setCollapsedMap] = useState<CollapsedRecord>(() =>
    readCollapsedRecord(storageKey)
  );

  const updateMap = useCallback(
    (updater: (prev: CollapsedRecord) => CollapsedRecord) => {
      setCollapsedMap((prev) => {
        const next = updater(prev);
        if (next !== prev) {
          writeCollapsedRecord(storageKey, next);
        }
        return next;
      });
    },
    [storageKey]
  );

  const isCollapsed = useCallback(
    (key: string): boolean => Boolean(collapsedMap[key]),
    [collapsedMap]
  );

  const setCollapsed = useCallback(
    (key: string, collapsed: boolean) => {
      updateMap((prev) => {
        const currentlyCollapsed = Boolean(prev[key]);
        if (currentlyCollapsed === collapsed) return prev;
        if (collapsed) {
          return { ...prev, [key]: true };
        }
        const next = { ...prev };
        delete next[key];
        return next;
      });
    },
    [updateMap]
  );

  const toggle = useCallback(
    (key: string) => {
      updateMap((prev) => {
        if (prev[key]) {
          const next = { ...prev };
          delete next[key];
          return next;
        }
        return { ...prev, [key]: true };
      });
    },
    [updateMap]
  );

  const expand = useCallback(
    (key: string) => setCollapsed(key, false),
    [setCollapsed]
  );

  const collapse = useCallback(
    (key: string) => setCollapsed(key, true),
    [setCollapsed]
  );

  const removeKey = useCallback(
    (key: string) => setCollapsed(key, false),
    [setCollapsed]
  );

  return {
    collapsedMap,
    isCollapsed,
    setCollapsed,
    toggle,
    expand,
    collapse,
    removeKey,
  };
}
