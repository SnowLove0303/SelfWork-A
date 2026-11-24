import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ArrowLeft, ChevronUp, ChevronDown, X, Search } from 'lucide-react';
import {
  MindMapBranchStyle,
  MindMapCanvasBg,
  MindMapNode,
  MindMapNodeStyle,
  MindMapStorageData,
  MindMapDocument,
  DEFAULT_PARTITION_ID,
  RECYCLE_BIN_PARTITION_ID,
  INITIAL_MINDMAP,
} from '../types/mindmap.ts';
import {
  loadMindMapStorage,
  saveMindMapStorage,
  createDefaultMindMapStorage,
  MINDMAP_STORAGE_KEY_V2,
} from '../services/db.ts';
import { MindMapCanvas, NodeDropPosition } from './mindmap/MindMapCanvas.tsx';
import { MindMapPartitionView } from './mindmap/MindMapPartitionView.tsx';
import { MindMapToolbar } from './mindmap/MindMapToolbar.tsx';
import { MindMapStylePanel } from './mindmap/MindMapStylePanel.tsx';
import { MindMapIOModal } from './mindmap/MindMapIOModal.tsx';
import { MindMapContextMenu } from './mindmap/MindMapContextMenu.tsx';
import { MindMapLayoutResult } from './mindmap/layout.ts';

// 递归查找指定节点及其父节点
function findNodeAndParent(
  current: MindMapNode,
  targetId: string,
  parent?: MindMapNode
): { node: MindMapNode; parent?: MindMapNode } | null {
  if (current.id === targetId) {
    return { node: current, parent };
  }
  if (current.children) {
    for (const child of current.children) {
      const found = findNodeAndParent(child, targetId, current);
      if (found) return found;
    }
  }
  return null;
}

// 深层克隆，生成新 id
function deepCloneWithNewIds(node: MindMapNode): MindMapNode {
  return {
    ...node,
    id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    children: node.children?.map(deepCloneWithNewIds),
  };
}

// 递归设置所有节点的 collapsed 属性
function setAllCollapsed(node: MindMapNode, collapsed: boolean): MindMapNode {
  return {
    ...node,
    collapsed: node.isRoot ? false : collapsed,
    children: node.children?.map((c) => setAllCollapsed(c, collapsed)),
  };
}

// DFS 前序收集匹配关键词的节点 ID
function collectMatchingNodeIds(node: MindMapNode, query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const res: string[] = [];
  const walk = (cur: MindMapNode) => {
    if (cur.title.toLowerCase().includes(q)) {
      res.push(cur.id);
    }
    cur.children?.forEach(walk);
  };
  walk(node);
  return res;
}

// 查找从根到目标节点的祖先链 ID（不含目标节点本身）
function findAncestorIds(
  current: MindMapNode,
  targetId: string,
  trail: string[] = []
): string[] | null {
  if (current.id === targetId) return trail;
  if (current.children) {
    for (const child of current.children) {
      const hit = findAncestorIds(child, targetId, [...trail, current.id]);
      if (hit) return hit;
    }
  }
  return null;
}

// 树结构拖拽重构：防自我/子孙环路与非法根插入，返回新树或 null
function reparentOrReorderNode(
  root: MindMapNode,
  draggedId: string,
  targetId: string,
  position: NodeDropPosition
): MindMapNode | null {
  if (draggedId === root.id || draggedId === targetId) return null;
  if (position !== 'inside' && targetId === root.id) return null;

  const draggedHit = findNodeAndParent(root, draggedId);
  if (!draggedHit || !draggedHit.parent) return null;

  // 防环校验：目标不可位于被拖节点的子树下
  const targetAncestors = findAncestorIds(draggedHit.node, targetId);
  if (targetAncestors !== null) return null;

  const cloneRoot = JSON.parse(JSON.stringify(root)) as MindMapNode;
  const srcHit = findNodeAndParent(cloneRoot, draggedId);
  if (!srcHit || !srcHit.parent || !srcHit.parent.children) return null;

  const [detached] = srcHit.parent.children.splice(
    srcHit.parent.children.findIndex((c) => c.id === draggedId),
    1
  );
  if (!detached) return null;

  if (position === 'inside') {
    const targetHit = findNodeAndParent(cloneRoot, targetId);
    if (!targetHit) return null;
    if (!targetHit.node.children) targetHit.node.children = [];
    targetHit.node.children.push(detached);
    targetHit.node.collapsed = false;
    return cloneRoot;
  }

  const targetHit = findNodeAndParent(cloneRoot, targetId);
  if (!targetHit || !targetHit.parent || !targetHit.parent.children) return null;
  const siblings = targetHit.parent.children;
  const targetIdx = siblings.findIndex((c) => c.id === targetId);
  if (targetIdx < 0) return null;
  siblings.splice(position === 'before' ? targetIdx : targetIdx + 1, 0, detached);
  return cloneRoot;
}

const MAX_UNDO = 50;

export const MindMapView: React.FC = () => {
  // 1. 初始化多分区多导图存储（优先本地快速缓存秒开）
  const [storage, setStorage] = useState<MindMapStorageData>(() => {
    try {
      const cached = localStorage.getItem(MINDMAP_STORAGE_KEY_V2);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (
          parsed &&
          Array.isArray(parsed.partitions) &&
          Array.isArray(parsed.documents) &&
          parsed.partitions.length > 0
        ) {
          return parsed as MindMapStorageData;
        }
      }
    } catch {
      // ignore
    }
    return createDefaultMindMapStorage();
  });

  // 页面层级模式: 'partitions' (一级分区大盘) | 'canvas' (二级导图画布)
  const [currentView, setCurrentView] = useState<'partitions' | 'canvas'>('partitions');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);

  // 画布节点交互状态
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 80, y: 120 });
  const [zoom, setZoom] = useState<number>(1);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [ioModalState, setIoModalState] = useState<{
    isOpen: boolean;
    mode: 'import' | 'export';
  }>({ isOpen: false, mode: 'export' });
  const [contextMenu, setContextMenu] = useState<{
    nodeId: string;
    x: number;
    y: number;
  } | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingFocusNodeIdRef = useRef<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  // 撤销/重做栈
  const undoStackRef = useRef<MindMapNode[]>([]);
  const redoStackRef = useRef<MindMapNode[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // 当前 Layout 结果（用于键盘导航与包围盒居中）
  const layoutResultRef = useRef<MindMapLayoutResult | null>(null);

  // 从 SQLite 权威异步水合恢复
  useEffect(() => {
    let isMounted = true;
    loadMindMapStorage().then((loaded) => {
      if (isMounted) {
        setStorage(loaded);
        setIsHydrated(true);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // 自动防抖持久化 (300ms)
  useEffect(() => {
    if (!isHydrated) return;
    const timer = setTimeout(() => {
      saveMindMapStorage(storage);
    }, 300);
    return () => clearTimeout(timer);
  }, [storage, isHydrated]);

  // 当前正在编辑的文档对象
  const activeDocument = useMemo(() => {
    if (!activeDocId) return null;
    return storage.documents.find((d) => d.id === activeDocId) || null;
  }, [storage.documents, activeDocId]);

  // 文档级画布与排版配置（单一权威数据源，切换导图自动恢复并持久化）
  const layoutDirection: 'right' | 'both' = activeDocument?.layout ?? 'right';
  const branchStyle: MindMapBranchStyle = activeDocument?.branchStyle ?? 'curve';
  const rainbowBranch: boolean = activeDocument?.rainbowBranch ?? false;
  const branchColor: string = activeDocument?.branchColor ?? '#4F87FF';
  const canvasBg: MindMapCanvasBg = activeDocument?.canvasBg ?? 'dots';

  const updateActiveDocConfig = useCallback(
    (
      patch: Partial<
        Pick<
          MindMapDocument,
          'layout' | 'branchStyle' | 'rainbowBranch' | 'branchColor' | 'canvasBg'
        >
      >
    ) => {
      if (!activeDocId) return;
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === activeDocId ? { ...d, ...patch, updatedAt: Date.now() } : d
        ),
      }));
    },
    [activeDocId]
  );

  const handleLayoutDirectionChange = useCallback(
    (dir: 'right' | 'both') => updateActiveDocConfig({ layout: dir }),
    [updateActiveDocConfig]
  );
  const handleBranchStyleChange = useCallback(
    (style: MindMapBranchStyle) => updateActiveDocConfig({ branchStyle: style }),
    [updateActiveDocConfig]
  );
  const handleRainbowBranchChange = useCallback(
    (val: boolean) => updateActiveDocConfig({ rainbowBranch: val }),
    [updateActiveDocConfig]
  );
  const handleBranchColorChange = useCallback(
    (color: string) => updateActiveDocConfig({ branchColor: color }),
    [updateActiveDocConfig]
  );
  const handleCanvasBgChange = useCallback(
    (bg: MindMapCanvasBg) => updateActiveDocConfig({ canvasBg: bg }),
    [updateActiveDocConfig]
  );

  // 当前正在编辑的文档所属分区
  const activePartition = useMemo(() => {
    if (!activeDocument) return null;
    return (
      storage.partitions.find((p) => p.id === activeDocument.partitionId) ||
      storage.partitions[0]
    );
  }, [storage.partitions, activeDocument]);

  // 当前选中节点对象（给样式面板用）
  const selectedNode = useMemo(() => {
    if (!selectedId || !activeDocument) return null;
    const found = findNodeAndParent(activeDocument.root, selectedId);
    return found?.node ?? null;
  }, [selectedId, activeDocument]);

  // ==================== 撤销/重做管理 ====================

  const syncUndoRedoState = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  // 在进行任何修改前调用，将当前 root 压入撤销栈
  const pushUndo = useCallback(
    (currentRoot: MindMapNode) => {
      undoStackRef.current = [
        ...undoStackRef.current.slice(-MAX_UNDO + 1),
        JSON.parse(JSON.stringify(currentRoot)),
      ];
      redoStackRef.current = [];
      syncUndoRedoState();
    },
    [syncUndoRedoState]
  );

  const handleUndo = useCallback(() => {
    if (!activeDocument || undoStackRef.current.length === 0) return;
    const prevRoot = undoStackRef.current.pop()!;
    redoStackRef.current.push(JSON.parse(JSON.stringify(activeDocument.root)));
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === activeDocument.id ? { ...d, root: prevRoot, updatedAt: Date.now() } : d
      ),
    }));
    syncUndoRedoState();
  }, [activeDocument, syncUndoRedoState]);

  const handleRedo = useCallback(() => {
    if (!activeDocument || redoStackRef.current.length === 0) return;
    const nextRoot = redoStackRef.current.pop()!;
    undoStackRef.current.push(JSON.parse(JSON.stringify(activeDocument.root)));
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === activeDocument.id ? { ...d, root: nextRoot, updatedAt: Date.now() } : d
      ),
    }));
    syncUndoRedoState();
  }, [activeDocument, syncUndoRedoState]);

  // ==================== 分区操作处理 ====================

  const handleSelectPartition = useCallback((partitionId: string) => {
    setStorage((prev) => ({
      ...prev,
      activePartitionId: partitionId,
    }));
  }, []);

  const handleCreatePartition = useCallback((name: string) => {
    const newPartitionId = `part-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setStorage((prev) => ({
      ...prev,
      partitions: [
        ...prev.partitions,
        {
          id: newPartitionId,
          name,
          createdAt: Date.now(),
        },
      ],
      activePartitionId: newPartitionId,
    }));
  }, []);

  const handleRenamePartition = useCallback((id: string, newName: string) => {
    setStorage((prev) => ({
      ...prev,
      partitions: prev.partitions.map((p) =>
        p.id === id ? { ...p, name: newName } : p
      ),
    }));
  }, []);

  const handleDeletePartition = useCallback((id: string) => {
    setStorage((prev) => {
      // 默认分区不可删除
      if (id === DEFAULT_PARTITION_ID) return prev;
      const targetDefault =
        prev.partitions.find((p) => p.id === DEFAULT_PARTITION_ID)?.id ||
        prev.partitions[0].id;
      // 将被删除分区的文档迁移到默认分区
      const updatedDocs = prev.documents.map((doc) =>
        doc.partitionId === id ? { ...doc, partitionId: targetDefault } : doc
      );
      const remainingPartitions = prev.partitions.filter((p) => p.id !== id);
      return {
        ...prev,
        partitions: remainingPartitions,
        documents: updatedDocs,
        activePartitionId:
          prev.activePartitionId === id ? targetDefault : prev.activePartitionId,
      };
    });
  }, []);

  // ==================== 导图文档管理操作 ====================

  const handleCreateDocument = useCallback((partitionId: string) => {
    const now = Date.now();
    const newDocId = `doc-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const targetPartitionId =
      partitionId && partitionId !== RECYCLE_BIN_PARTITION_ID
        ? partitionId
        : storage.activePartitionId !== RECYCLE_BIN_PARTITION_ID
        ? storage.activePartitionId
        : DEFAULT_PARTITION_ID;

    const newDoc: MindMapDocument = {
      id: newDocId,
      partitionId: targetPartitionId,
      title: '未命名导图',
      root: JSON.parse(JSON.stringify(INITIAL_MINDMAP)),
      createdAt: now,
      updatedAt: now,
    };

    setStorage((prev) => ({
      ...prev,
      documents: [newDoc, ...prev.documents],
      activeDocumentId: newDocId,
      activePartitionId: targetPartitionId,
    }));

    setActiveDocId(newDocId);
    setSelectedId(newDoc.root.id);
    setEditingId(null);
    setZoom(1);
    setPan({ x: 80, y: 120 });
    setCurrentView('canvas');
    // 新导图清空撤销栈
    undoStackRef.current = [];
    redoStackRef.current = [];
    syncUndoRedoState();
  }, [storage.activePartitionId, syncUndoRedoState]);

  const handleOpenDocument = useCallback((docId: string) => {
    const doc = storage.documents.find((d) => d.id === docId);
    if (!doc) return;
    setActiveDocId(docId);
    setSelectedId(doc.root.id);
    setEditingId(null);
    setZoom(1);
    setPan({ x: 80, y: 120 });
    setCurrentView('canvas');
    // 切换导图时清空撤销栈
    undoStackRef.current = [];
    redoStackRef.current = [];
    syncUndoRedoState();
  }, [storage.documents, syncUndoRedoState]);

  const handleRenameDocument = useCallback((id: string, newTitle: string) => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === id ? { ...d, title: newTitle, updatedAt: Date.now() } : d
      ),
    }));
  }, []);

  // 软删除导图至回收站
  const handleSoftDeleteDocument = useCallback((id: string) => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === id ? { ...d, isDeleted: true, deletedAt: Date.now() } : d
      ),
      activeDocumentId: prev.activeDocumentId === id ? null : prev.activeDocumentId,
    }));
    if (activeDocId === id) {
      setActiveDocId(null);
      setCurrentView('partitions');
    }
  }, [activeDocId]);

  // 从回收站恢复导图至原分区
  const handleRestoreDocument = useCallback((id: string) => {
    setStorage((prev) => {
      const defaultPartId =
        prev.partitions.find((p) => p.id === DEFAULT_PARTITION_ID)?.id ||
        prev.partitions[0]?.id ||
        DEFAULT_PARTITION_ID;

      return {
        ...prev,
        documents: prev.documents.map((d) => {
          if (d.id !== id) return d;
          const partitionExists = prev.partitions.some((p) => p.id === d.partitionId);
          return {
            ...d,
            isDeleted: false,
            deletedAt: undefined,
            partitionId: partitionExists ? d.partitionId : defaultPartId,
            updatedAt: Date.now(),
          };
        }),
      };
    });
  }, []);

  // 彻底物理销毁单篇导图
  const handlePermanentDeleteDocument = useCallback((id: string) => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.filter((d) => d.id !== id),
      activeDocumentId: prev.activeDocumentId === id ? null : prev.activeDocumentId,
    }));
  }, []);

  // 一键清空回收站
  const handleEmptyRecycleBin = useCallback(() => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.filter((d) => !d.isDeleted),
    }));
  }, []);

  const handleMoveDocumentPartition = useCallback((docId: string, targetPartitionId: string) => {
    setStorage((prev) => ({
      ...prev,
      documents: prev.documents.map((d) =>
        d.id === docId ? { ...d, partitionId: targetPartitionId, updatedAt: Date.now() } : d
      ),
    }));
  }, []);

  // 返回一级分区大盘
  const handleBackToPartitions = useCallback(() => {
    if (activeDocId) {
      setStorage((prev) => {
        const updated = {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === activeDocId ? { ...d, updatedAt: Date.now() } : d
          ),
        };
        saveMindMapStorage(updated);
        return updated;
      });
    }
    setCurrentView('partitions');
    setActiveDocId(null);
  }, [activeDocId]);

  // ==================== 二级画布节点树编辑操作 ====================

  const handleAddChild = useCallback(() => {
    if (!activeDocument) return;
    const targetId = selectedId || activeDocument.root.id;
    pushUndo(activeDocument.root);
    const newChildId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newChild: MindMapNode = {
      id: newChildId,
      title: '新子分支',
      children: [],
    };

    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const target = findNodeAndParent(cloneRoot, targetId);
      if (target) {
        if (!target.node.children) target.node.children = [];
        target.node.children.push(newChild);
        // 自动展开目标节点
        target.node.collapsed = false;
      }
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id
            ? { ...d, root: cloneRoot, updatedAt: Date.now() }
            : d
        ),
      };
    });

    setSelectedId(newChildId);
    setEditingId(newChildId);
  }, [activeDocument, selectedId, pushUndo]);

  const handleAddSibling = useCallback(() => {
    if (!activeDocument) return;
    const isRoot = selectedId === activeDocument.root.id;
    if (!selectedId || isRoot) {
      handleAddChild();
      return;
    }

    pushUndo(activeDocument.root);
    const newSiblingId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newSibling: MindMapNode = {
      id: newSiblingId,
      title: '新同级分支',
      children: [],
    };

    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const target = findNodeAndParent(cloneRoot, selectedId);
      if (target && target.parent && target.parent.children) {
        const idx = target.parent.children.findIndex((c) => c.id === selectedId);
        target.parent.children.splice(idx + 1, 0, newSibling);
      }
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id
            ? { ...d, root: cloneRoot, updatedAt: Date.now() }
            : d
        ),
      };
    });

    setSelectedId(newSiblingId);
    setEditingId(newSiblingId);
  }, [activeDocument, selectedId, handleAddChild, pushUndo]);

  const handleDeleteSelected = useCallback(() => {
    if (!activeDocument) return;
    const isRoot = selectedId === activeDocument.root.id;
    if (!selectedId || isRoot) return;

    pushUndo(activeDocument.root);
    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const target = findNodeAndParent(cloneRoot, selectedId);
      if (target && target.parent && target.parent.children) {
        target.parent.children = target.parent.children.filter(
          (c) => c.id !== selectedId
        );
        setSelectedId(target.parent.id);
      }
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id
            ? { ...d, root: cloneRoot, updatedAt: Date.now() }
            : d
        ),
      };
    });
    setEditingId(null);
  }, [activeDocument, selectedId, pushUndo]);

  const handleUpdateTitle = useCallback((id: string, newTitle: string) => {
    if (!activeDocument) return;
    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const target = findNodeAndParent(cloneRoot, id);
      if (target) {
        target.node.title = newTitle;
      }
      const updatedTitle =
        id === cloneRoot.id && currentDoc.title === '未命名导图'
          ? newTitle
          : currentDoc.title;

      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id
            ? { ...d, root: cloneRoot, title: updatedTitle, updatedAt: Date.now() }
            : d
        ),
      };
    });
    setEditingId(null);
  }, [activeDocument]);

  // ==================== 折叠/展开操作 ====================

  const handleToggleCollapse = useCallback((nodeId: string) => {
    if (!activeDocument) return;
    const found = findNodeAndParent(activeDocument.root, nodeId);
    if (!found || found.node.isRoot) return;

    pushUndo(activeDocument.root);
    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const target = findNodeAndParent(cloneRoot, nodeId);
      if (target) {
        target.node.collapsed = !target.node.collapsed;
      }
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
        ),
      };
    });
  }, [activeDocument, pushUndo]);

  const handleCollapseAll = useCallback(() => {
    if (!activeDocument) return;
    pushUndo(activeDocument.root);
    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const newRoot = setAllCollapsed(currentDoc.root, true);
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id ? { ...d, root: newRoot, updatedAt: Date.now() } : d
        ),
      };
    });
  }, [activeDocument, pushUndo]);

  const handleExpandAll = useCallback(() => {
    if (!activeDocument) return;
    pushUndo(activeDocument.root);
    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const newRoot = setAllCollapsed(currentDoc.root, false);
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id ? { ...d, root: newRoot, updatedAt: Date.now() } : d
        ),
      };
    });
  }, [activeDocument, pushUndo]);

  // ==================== 排序操作（Alt+上下） ====================

  const handleMoveNodeUp = useCallback(() => {
    if (!activeDocument || !selectedId) return;
    const found = findNodeAndParent(activeDocument.root, selectedId);
    if (!found || !found.parent || !found.parent.children) return;
    const siblings = found.parent.children;
    const idx = siblings.findIndex((c) => c.id === selectedId);
    if (idx <= 0) return;

    pushUndo(activeDocument.root);
    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const parentFound = findNodeAndParent(cloneRoot, found.parent!.id);
      const parentNode = parentFound?.node ?? cloneRoot;
      if (!parentNode.children) return prev;
      const i = parentNode.children.findIndex((c) => c.id === selectedId);
      if (i > 0) {
        [parentNode.children[i - 1], parentNode.children[i]] = [
          parentNode.children[i],
          parentNode.children[i - 1],
        ];
      }
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
        ),
      };
    });
  }, [activeDocument, selectedId, pushUndo]);

  const handleMoveNodeDown = useCallback(() => {
    if (!activeDocument || !selectedId) return;
    const found = findNodeAndParent(activeDocument.root, selectedId);
    if (!found || !found.parent || !found.parent.children) return;
    const siblings = found.parent.children;
    const idx = siblings.findIndex((c) => c.id === selectedId);
    if (idx >= siblings.length - 1) return;

    pushUndo(activeDocument.root);
    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const parentFound = findNodeAndParent(cloneRoot, found.parent!.id);
      const parentNode = parentFound?.node ?? cloneRoot;
      if (!parentNode.children) return prev;
      const i = parentNode.children.findIndex((c) => c.id === selectedId);
      if (i < parentNode.children.length - 1) {
        [parentNode.children[i], parentNode.children[i + 1]] = [
          parentNode.children[i + 1],
          parentNode.children[i],
        ];
      }
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
        ),
      };
    });
  }, [activeDocument, selectedId, pushUndo]);

  // ==================== 复制节点（Ctrl+D） ====================

  const handleDuplicateNode = useCallback(() => {
    if (!activeDocument || !selectedId) return;
    const isRoot = selectedId === activeDocument.root.id;
    if (isRoot) return;

    const found = findNodeAndParent(activeDocument.root, selectedId);
    if (!found || !found.parent || !found.parent.children) return;

    pushUndo(activeDocument.root);
    const clonedNode = deepCloneWithNewIds(found.node);

    setStorage((prev) => {
      const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
      if (!currentDoc) return prev;
      const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
      const parentFound = findNodeAndParent(cloneRoot, found.parent!.id);
      const parentNode = parentFound?.node ?? cloneRoot;
      if (!parentNode.children) return prev;
      const idx = parentNode.children.findIndex((c) => c.id === selectedId);
      parentNode.children.splice(idx + 1, 0, clonedNode);
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
        ),
      };
    });

    setSelectedId(clonedNode.id);
  }, [activeDocument, selectedId, pushUndo]);

  // ==================== 节点样式更新 ====================

  const handleUpdateNodeStyle = useCallback(
    (nodeId: string, patch: Partial<MindMapNodeStyle>) => {
      if (!activeDocument) return;
      setStorage((prev) => {
        const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
        if (!currentDoc) return prev;
        const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
        const target = findNodeAndParent(cloneRoot, nodeId);
        if (target) {
          target.node.style = { ...(target.node.style ?? {}), ...patch };
        }
        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
          ),
        };
      });
    },
    [activeDocument]
  );

  const handleResetNodeStyle = useCallback(
    (nodeId: string) => {
      if (!activeDocument) return;
      pushUndo(activeDocument.root);
      setStorage((prev) => {
        const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
        if (!currentDoc) return prev;
        const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
        const target = findNodeAndParent(cloneRoot, nodeId);
        if (target) {
          target.node.style = {};
        }
        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
          ),
        };
      });
    },
    [activeDocument, pushUndo]
  );

  const handleToggleMarker = useCallback(
    (nodeId: string, markerId: string) => {
      if (!activeDocument) return;
      pushUndo(activeDocument.root);
      setStorage((prev) => {
        const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
        if (!currentDoc) return prev;
        const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
        const target = findNodeAndParent(cloneRoot, nodeId);
        if (target) {
          const cur = target.node.markers ?? [];
          target.node.markers = cur.includes(markerId)
            ? cur.filter((m) => m !== markerId)
            : [...cur, markerId];
        }
        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
          ),
        };
      });
    },
    [activeDocument, pushUndo]
  );

  const handleUpdateNodeLink = useCallback(
    (nodeId: string, link: string) => {
      if (!activeDocument) return;
      setStorage((prev) => {
        const currentDoc = prev.documents.find((d) => d.id === activeDocument.id);
        if (!currentDoc) return prev;
        const cloneRoot = JSON.parse(JSON.stringify(currentDoc.root)) as MindMapNode;
        const target = findNodeAndParent(cloneRoot, nodeId);
        if (target) {
          const clean = link.trim();
          target.node.link = clean.length > 0 ? link : undefined;
        }
        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === currentDoc.id ? { ...d, root: cloneRoot, updatedAt: Date.now() } : d
          ),
        };
      });
    },
    [activeDocument]
  );

  const handleImportTree = useCallback(
    (imported: MindMapNode) => {
      if (!activeDocument) return;
      pushUndo(activeDocument.root);
      const normalizedRoot: MindMapNode = { ...imported, isRoot: true };
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === activeDocument.id
            ? {
                ...d,
                root: normalizedRoot,
                title: normalizedRoot.title || d.title,
                updatedAt: Date.now(),
              }
            : d
        ),
      }));
      setSelectedId(normalizedRoot.id);
      setEditingId(null);
    },
    [activeDocument, pushUndo]
  );

  const handleOpenLink = useCallback((rawLink: string) => {
    const clean = rawLink.trim();
    if (!clean) return;
    import('@tauri-apps/plugin-shell')
      .then((mod) => mod.open(clean))
      .catch(() => {
        if (/^https?:\/\//i.test(clean)) {
          window.open(clean, '_blank', 'noopener,noreferrer');
        } else {
          navigator.clipboard?.writeText(clean).catch(() => {});
        }
      });
  }, []);

  const handleZoomChange = useCallback((newZoom: number, newPan?: { x: number; y: number }) => {
    setZoom(Number(Math.min(2.0, Math.max(0.35, newZoom)).toFixed(2)));
    if (newPan) {
      setPan(newPan);
    }
  }, []);

  const handleZoomStep = useCallback(
    (delta: number) => {
      const nextZoom = Number(Math.min(2.0, Math.max(0.35, zoom + delta)).toFixed(2));
      if (nextZoom === zoom) return;
      if (viewportSize.width > 0 && viewportSize.height > 0) {
        const cx = viewportSize.width / 2;
        const cy = viewportSize.height / 2;
        const ratio = nextZoom / zoom;
        setPan({
          x: cx - (cx - pan.x) * ratio,
          y: cy - (cy - pan.y) * ratio,
        });
      }
      setZoom(nextZoom);
    },
    [zoom, pan, viewportSize]
  );

  const handleZoomReset = useCallback(() => {
    if (zoom === 1) return;
    if (viewportSize.width > 0 && viewportSize.height > 0) {
      const cx = viewportSize.width / 2;
      const cy = viewportSize.height / 2;
      const ratio = 1 / zoom;
      setPan({
        x: cx - (cx - pan.x) * ratio,
        y: cy - (cy - pan.y) * ratio,
      });
    }
    setZoom(1);
  }, [zoom, pan, viewportSize]);

  const handleDropNode = useCallback(
    (draggedId: string, targetId: string, position: NodeDropPosition) => {
      if (!activeDocument) return;
      const nextRoot = reparentOrReorderNode(
        activeDocument.root,
        draggedId,
        targetId,
        position
      );
      if (!nextRoot) return;
      pushUndo(activeDocument.root);
      setStorage((prev) => ({
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === activeDocument.id
            ? { ...d, root: nextRoot, updatedAt: Date.now() }
            : d
        ),
      }));
      setSelectedId(draggedId);
      setEditingId(null);
    },
    [activeDocument, pushUndo]
  );

  const handleRecenter = useCallback(() => {
    const b = layoutResultRef.current?.bounds;
    if (!b || viewportSize.width <= 0 || viewportSize.height <= 0) {
      setPan({ x: 80, y: 120 });
      return;
    }
    const cx = b.minX + b.width / 2;
    const cy = b.minY + b.height / 2;
    setPan({
      x: Math.round(viewportSize.width / 2 - cx * zoom),
      y: Math.round(viewportSize.height / 2 - cy * zoom),
    });
  }, [viewportSize, zoom]);

  // ==================== 键盘导航辅助（利用 layoutResultRef） ====================

  const navigateToNeighbor = useCallback(
    (direction: 'up' | 'down' | 'left' | 'right') => {
      if (!selectedId || !layoutResultRef.current) return;
      const layouts = layoutResultRef.current.layouts;
      const currentLayout = layouts.find((l) => l.node.id === selectedId);
      if (!currentLayout) return;

      let bestId: string | null = null;
      let bestDist = Infinity;

      const cx = currentLayout.x + currentLayout.width / 2;
      const cy = currentLayout.y + currentLayout.height / 2;

      for (const l of layouts) {
        if (l.node.id === selectedId) continue;
        const lx = l.x + l.width / 2;
        const ly = l.y + l.height / 2;
        const dx = lx - cx;
        const dy = ly - cy;

        let isInDir = false;
        if (direction === 'right' && dx > 20 && Math.abs(dy) < Math.abs(dx) * 1.5) isInDir = true;
        if (direction === 'left' && dx < -20 && Math.abs(dy) < Math.abs(dx) * 1.5) isInDir = true;
        if (direction === 'down' && dy > 10 && Math.abs(dx) < Math.abs(dy) * 2) isInDir = true;
        if (direction === 'up' && dy < -10 && Math.abs(dx) < Math.abs(dy) * 2) isInDir = true;

        if (isInDir) {
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < bestDist) {
            bestDist = dist;
            bestId = l.node.id;
          }
        }
      }

      if (bestId) {
        setSelectedId(bestId);
        setEditingId(null);
      }
    },
    [selectedId]
  );

  // ==================== 搜索定位与右键菜单辅助 ====================

  const searchMatchIds = useMemo(() => {
    if (!activeDocument || !isSearchOpen) return [];
    return collectMatchingNodeIds(activeDocument.root, searchQuery);
  }, [activeDocument, isSearchOpen, searchQuery]);

  const activeSearchId =
    searchMatchIds.length > 0
      ? searchMatchIds[searchMatchIdx % searchMatchIds.length]
      : null;

  const focusNodeInViewport = useCallback(
    (targetId: string) => {
      if (!activeDocument) return;
      const ancestors = findAncestorIds(activeDocument.root, targetId);
      let expandedAny = false;
      if (ancestors && ancestors.length > 0) {
        const cloneRoot = JSON.parse(JSON.stringify(activeDocument.root)) as MindMapNode;
        for (const aid of ancestors) {
          const hit = findNodeAndParent(cloneRoot, aid);
          if (hit && hit.node.collapsed) {
            hit.node.collapsed = false;
            expandedAny = true;
          }
        }
        if (expandedAny) {
          pendingFocusNodeIdRef.current = targetId;
          setStorage((prev) => ({
            ...prev,
            documents: prev.documents.map((d) =>
              d.id === activeDocument.id ? { ...d, root: cloneRoot } : d
            ),
          }));
          setSelectedId(targetId);
          return;
        }
      }

      setSelectedId(targetId);
      const layout = layoutResultRef.current?.layouts.find((l) => l.node.id === targetId);
      if (layout && viewportSize.width > 0 && viewportSize.height > 0) {
        const cx = layout.x + layout.width / 2;
        const cy = layout.y + layout.height / 2;
        setPan({
          x: Math.round(viewportSize.width / 2 - cx * zoom),
          y: Math.round(viewportSize.height / 2 - cy * zoom),
        });
      }
    },
    [activeDocument, viewportSize, zoom]
  );

  const handleStepSearch = useCallback(
    (step: number) => {
      if (searchMatchIds.length === 0) return;
      const nextIdx =
        (searchMatchIdx + step + searchMatchIds.length) % searchMatchIds.length;
      setSearchMatchIdx(nextIdx);
      focusNodeInViewport(searchMatchIds[nextIdx]);
    },
    [searchMatchIds, searchMatchIdx, focusNodeInViewport]
  );

  useEffect(() => {
    setSearchMatchIdx(0);
    if (searchMatchIds.length > 0) {
      focusNodeInViewport(searchMatchIds[0]);
    }
    // 仅在关键词变化产生首批匹配时自动聚焦
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, isSearchOpen]);

  const handleLayoutResultChange = useCallback(
    (result: MindMapLayoutResult) => {
      layoutResultRef.current = result;
      const pendingId = pendingFocusNodeIdRef.current;
      if (pendingId) {
        const layout = result.layouts.find((l) => l.node.id === pendingId);
        if (layout && viewportSize.width > 0 && viewportSize.height > 0) {
          pendingFocusNodeIdRef.current = null;
          const cx = layout.x + layout.width / 2;
          const cy = layout.y + layout.height / 2;
          setPan({
            x: Math.round(viewportSize.width / 2 - cx * zoom),
            y: Math.round(viewportSize.height / 2 - cy * zoom),
          });
        }
      }
    },
    [viewportSize, zoom]
  );

  const contextMenuMeta = useMemo(() => {
    if (!contextMenu || !activeDocument) return null;
    const found = findNodeAndParent(activeDocument.root, contextMenu.nodeId);
    if (!found) return null;
    const siblings = found.parent?.children ?? [];
    const idx = siblings.findIndex((c) => c.id === found.node.id);
    return {
      node: found.node,
      canMoveUp: idx > 0,
      canMoveDown: idx >= 0 && idx < siblings.length - 1,
    };
  }, [contextMenu, activeDocument]);

  // ==================== 全局键盘交互调度器 ====================

  useEffect(() => {
    if (currentView !== 'canvas') return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ctrl+F 打开搜索浮层
      if (e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        setIsSearchOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
        return;
      }

      const activeEl = document.activeElement;
      const isInInput =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable);

      // 在输入模式下只处理 Escape
      if (isInInput) {
        if (e.key === 'Escape') {
          if (editingId) {
            setEditingId(null);
          } else if (isSearchOpen) {
            setIsSearchOpen(false);
          }
        }
        return;
      }

      // Ctrl+Z 撤销
      if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      // Ctrl+Y / Ctrl+Shift+Z 重做
      if (
        (e.key === 'y' && (e.ctrlKey || e.metaKey)) ||
        (e.key === 'z' && (e.ctrlKey || e.metaKey) && e.shiftKey)
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }
      // Ctrl+D 复制
      if (e.key === 'd' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleDuplicateNode();
        return;
      }

      // Alt+Up/Down 排序
      if (e.key === 'ArrowUp' && e.altKey) {
        e.preventDefault();
        handleMoveNodeUp();
        return;
      }
      if (e.key === 'ArrowDown' && e.altKey) {
        e.preventDefault();
        handleMoveNodeDown();
        return;
      }

      // 箭头键导航
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateToNeighbor('right');
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateToNeighbor('left');
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        navigateToNeighbor('down');
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        navigateToNeighbor('up');
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        handleAddChild();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleAddSibling();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key === ' ') {
        // Space 键折叠/展开
        e.preventDefault();
        if (selectedId) {
          handleToggleCollapse(selectedId);
        }
      } else if (e.key === 'F2') {
        e.preventDefault();
        if (selectedId) {
          setEditingId(selectedId);
        }
      } else if (e.key === 'Escape') {
        if (editingId) {
          setEditingId(null);
        }
      } else if (e.key === '/') {
        // / 折叠全部
        e.preventDefault();
        handleCollapseAll();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    currentView,
    selectedId,
    editingId,
    handleAddChild,
    handleAddSibling,
    handleDeleteSelected,
    handleUndo,
    handleRedo,
    handleDuplicateNode,
    handleMoveNodeUp,
    handleMoveNodeDown,
    navigateToNeighbor,
    handleToggleCollapse,
    handleCollapseAll,
  ]);

  // ==================== 视图分流渲染 ====================

  if (currentView === 'partitions' || !activeDocument) {
    return (
      <div key="view-partitions" className="animate-view-fade flex-1 flex flex-col h-full w-full overflow-hidden min-w-0">
        <MindMapPartitionView
          partitions={storage.partitions}
          documents={storage.documents}
          activePartitionId={storage.activePartitionId}
          onSelectPartition={handleSelectPartition}
          onCreatePartition={handleCreatePartition}
          onRenamePartition={handleRenamePartition}
          onDeletePartition={handleDeletePartition}
          onCreateDocument={handleCreateDocument}
          onOpenDocument={handleOpenDocument}
          onRenameDocument={handleRenameDocument}
          onDeleteDocument={handleSoftDeleteDocument}
          onMoveDocumentPartition={handleMoveDocumentPartition}
          onRestoreDocument={handleRestoreDocument}
          onPermanentDeleteDocument={handlePermanentDeleteDocument}
          onEmptyRecycleBin={handleEmptyRecycleBin}
        />
      </div>
    );
  }

  return (
    <div key="view-canvas" className="animate-canvas-fade flex-1 flex flex-col h-full w-full overflow-hidden relative select-none min-w-0">
      {/* 工具栏 */}
      <MindMapToolbar
        selectedId={selectedId}
        isRootSelected={selectedId === activeDocument.root.id}
        onAddChild={handleAddChild}
        onAddSibling={handleAddSibling}
        onDeleteSelected={handleDeleteSelected}
        onRecenter={handleRecenter}
        onOpenIOModal={(mode) => setIoModalState({ isOpen: true, mode })}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        onCollapseAll={handleCollapseAll}
        onExpandAll={handleExpandAll}
        layoutDirection={layoutDirection}
        onLayoutChange={handleLayoutDirectionChange}
        zoom={zoom}
        onZoomIn={() => handleZoomStep(0.15)}
        onZoomOut={() => handleZoomStep(-0.15)}
        onZoomReset={handleZoomReset}
        isSearchOpen={isSearchOpen}
        onToggleSearch={() => {
          setIsSearchOpen((prev) => {
            const next = !prev;
            if (next) {
              requestAnimationFrame(() => {
                searchInputRef.current?.focus();
                searchInputRef.current?.select();
              });
            }
            return next;
          });
        }}
      />

      {/* 主内容区域：画布 + 右侧样式面板 */}
      <div className="flex-1 flex flex-row overflow-hidden min-w-0 relative">
        {/* 核心脑图画布 */}
        <div className="flex-1 relative overflow-hidden min-w-0 h-full">
          {/* 左上角极简悬浮返回导航栏与面包屑 */}
          <div className="absolute top-3.5 left-3.5 z-40 flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/45 backdrop-blur-md border border-white/[0.08] shadow-lg text-xs">
            <button
              type="button"
              onClick={handleBackToPartitions}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-cyan-300 hover:bg-white/10 transition-colors"
              title="返回分区管理大盘"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回分区</span>
            </button>
            <span className="text-white/20">|</span>
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-fg-muted">
              <span className="truncate max-w-[120px]">
                {activePartition?.name || '默认分区'}
              </span>
              <span className="text-white/20">/</span>
              <span className="text-fg-primary font-semibold truncate max-w-[160px]">
                {activeDocument.title}
              </span>
            </div>
          </div>

          <MindMapCanvas
            root={activeDocument.root}
            selectedId={selectedId}
            editingId={editingId}
            onSelectNode={(id) => {
              setSelectedId(id);
              setEditingId(null);
              setContextMenu(null);
            }}
            onStartEdit={(id) => {
              setSelectedId(id);
              setEditingId(id);
              setContextMenu(null);
            }}
            onUpdateTitle={handleUpdateTitle}
            pan={pan}
            onPanChange={setPan}
            zoom={zoom}
            onZoomChange={handleZoomChange}
            layoutDirection={layoutDirection}
            branchStyle={branchStyle}
            canvasBg={canvasBg}
            rainbowBranch={rainbowBranch}
            branchColor={branchColor}
            onToggleCollapse={handleToggleCollapse}
            onLayoutResultChange={handleLayoutResultChange}
            onNodeContextMenu={(nodeId, cx, cy) => {
              setSelectedId(nodeId);
              setEditingId(null);
              setContextMenu({ nodeId, x: cx, y: cy });
            }}
            onOpenLink={handleOpenLink}
            searchMatchIds={searchMatchIds}
            activeSearchId={activeSearchId}
            onViewportSizeChange={setViewportSize}
            onDropNode={handleDropNode}
          />

          {/* 节点搜索定位浮层 (Ctrl+F) */}
          {isSearchOpen && (
            <div className="absolute top-3.5 right-3.5 z-40 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/95 backdrop-blur-md border border-white/15 shadow-xl">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleStepSearch(e.shiftKey ? -1 : 1);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setIsSearchOpen(false);
                  }
                }}
                placeholder="搜索节点"
                className="w-36 bg-transparent border-none text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none select-text"
              />
              <span className="text-[10px] font-mono text-slate-400 min-w-[34px] text-center">
                {searchMatchIds.length > 0
                  ? `${(searchMatchIdx % searchMatchIds.length) + 1}/${searchMatchIds.length}`
                  : '0/0'}
              </span>
              <button
                type="button"
                disabled={searchMatchIds.length === 0}
                onClick={() => handleStepSearch(-1)}
                title="上一个"
                className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-white/10 disabled:opacity-30"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={searchMatchIds.length === 0}
                onClick={() => handleStepSearch(1)}
                title="下一个"
                className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-white/10 disabled:opacity-30"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsSearchOpen(false)}
                title="关闭 (Esc)"
                className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 右侧样式与画布面板 */}
        {selectedId && (
          <MindMapStylePanel
            selectedNode={selectedNode}
            layoutDirection={layoutDirection}
            branchStyle={branchStyle}
            canvasBg={canvasBg}
            rainbowBranch={rainbowBranch}
            branchColor={branchColor}
            onUpdateNodeStyle={handleUpdateNodeStyle}
            onToggleMarker={handleToggleMarker}
            onUpdateNodeLink={handleUpdateNodeLink}
            onLayoutDirectionChange={handleLayoutDirectionChange}
            onBranchStyleChange={handleBranchStyleChange}
            onCanvasBgChange={handleCanvasBgChange}
            onRainbowBranchChange={handleRainbowBranchChange}
            onBranchColorChange={handleBranchColorChange}
            onResetNodeStyle={handleResetNodeStyle}
          />
        )}
      </div>

      {/* 导入/导出模态框 */}
      <MindMapIOModal
        isOpen={ioModalState.isOpen}
        mode={ioModalState.mode}
        root={activeDocument.root}
        documentTitle={activeDocument.title}
        layoutDirection={layoutDirection}
        branchStyle={branchStyle}
        rainbowBranch={rainbowBranch}
        branchColor={branchColor}
        onClose={() => setIoModalState((prev) => ({ ...prev, isOpen: false }))}
        onImportTree={handleImportTree}
      />

      {/* 节点右键上下文菜单 */}
      {contextMenu && contextMenuMeta && (
        <MindMapContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          node={contextMenuMeta.node}
          canMoveUp={contextMenuMeta.canMoveUp}
          canMoveDown={contextMenuMeta.canMoveDown}
          onAddChild={handleAddChild}
          onAddSibling={handleAddSibling}
          onDuplicate={handleDuplicateNode}
          onRename={() => setEditingId(contextMenu.nodeId)}
          onMoveUp={handleMoveNodeUp}
          onMoveDown={handleMoveNodeDown}
          onToggleCollapse={() => handleToggleCollapse(contextMenu.nodeId)}
          onResetStyle={() => handleResetNodeStyle(contextMenu.nodeId)}
          onDelete={handleDeleteSelected}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  );
};
