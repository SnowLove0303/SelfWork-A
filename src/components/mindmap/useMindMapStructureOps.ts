import { useCallback, useState } from 'react';
import type {
  MindMapDocument,
  MindMapHistorySnapshot,
  MindMapNode,
} from '../../types/mindmap.ts';
import { isRectInsideZone } from './canvasTools.ts';
import {
  applyBatchReparentOrReorder,
  applyDetachToFloatingTopic,
  applyInsertParentTopic,
  applyInsertTopicBefore,
  applyKeepTextOnly,
  applyPasteSubtrees,
  deepCloneWithNewIds,
  extractSubtreesForClipboard,
  filterTopLevelSelectionIds,
  findNodeInSnapshot,
  type NodeDropPosition,
  uid,
} from './treeOps.ts';

export interface NodeClipboardState {
  mode: 'copy' | 'cut';
  subtrees: MindMapNode[];
}

export interface UseMindMapStructureOpsParams {
  activeDocument: MindMapDocument | null;
  activeSnapshot: MindMapHistorySnapshot | null;
  selectedId: string | null;
  selectedIds: string[];
  viewportSize: { width: number; height: number };
  pan: { x: number; y: number };
  zoom: number;
  commitSnapshot: (
    mutator: (snap: MindMapHistorySnapshot) => MindMapHistorySnapshot | null,
    recordUndo?: boolean
  ) => void;
  mutateNode: (
    nodeId: string,
    updater: (node: MindMapNode, snap: MindMapHistorySnapshot) => void,
    recordUndo?: boolean
  ) => void;
  executeNodeDeletion: (nodeIds: string[]) => void;
  selectOnlyNodes: (ids: string[]) => void;
  openNewNodeEdit: (nodeId: string) => void;
  closeEditAndMenus: () => void;
}

/**
 * L3/L4 hook orchestrating MindMap structural mutations (add/move/reparent/detach/duplicate)
 * and cross-tree subtree clipboard operations on top of pure L2 `treeOps`.
 */
export function useMindMapStructureOps({
  activeDocument,
  activeSnapshot,
  selectedId,
  selectedIds,
  viewportSize,
  pan,
  zoom,
  commitSnapshot,
  mutateNode,
  executeNodeDeletion,
  selectOnlyNodes,
  openNewNodeEdit,
  closeEditAndMenus,
}: UseMindMapStructureOpsParams) {
  const [nodeClipboard, setNodeClipboard] = useState<NodeClipboardState | null>(null);

  const addChildToNode = useCallback(
    (targetId: string) => {
      if (!activeDocument) return;
      const newChildId = uid('node');
      const newChild: MindMapNode = { id: newChildId, title: '新子分支', children: [] };
      mutateNode(targetId, (node) => {
        if (!node.children) node.children = [];
        node.children.push(newChild);
        node.collapsed = false;
      });
      selectOnlyNodes([newChildId]);
      openNewNodeEdit(newChildId);
    },
    [activeDocument, mutateNode, selectOnlyNodes, openNewNodeEdit]
  );

  const addChild = useCallback(() => {
    if (!activeDocument) return;
    addChildToNode(selectedId || activeDocument.root.id);
  }, [activeDocument, selectedId, addChildToNode]);

  const addSibling = useCallback(() => {
    if (!activeDocument || !activeSnapshot) return;
    if (!selectedId) {
      addChild();
      return;
    }
    const hit = findNodeInSnapshot(activeSnapshot, selectedId);
    if (!hit || hit.isTreeRoot || hit.isSummaryTopic || !hit.parent) {
      addChild();
      return;
    }
    const newSiblingId = uid('node');
    const newSibling: MindMapNode = { id: newSiblingId, title: '新同级分支', children: [] };
    mutateNode(hit.parent.id, (parentNode) => {
      if (!parentNode.children) parentNode.children = [];
      const idx = parentNode.children.findIndex((c) => c.id === selectedId);
      parentNode.children.splice(idx + 1, 0, newSibling);
    });
    selectOnlyNodes([newSiblingId]);
    openNewNodeEdit(newSiblingId);
  }, [activeDocument, activeSnapshot, selectedId, addChild, mutateNode, selectOnlyNodes, openNewNodeEdit]);

  const moveNode = useCallback(
    (delta: -1 | 1) => {
      if (!activeSnapshot || !selectedId) return;
      const found = findNodeInSnapshot(activeSnapshot, selectedId);
      if (!found || !found.parent || !found.parent.children || found.isTreeRoot || found.isSummaryTopic) {
        return;
      }
      const parentId = found.parent.id;
      mutateNode(parentId, (parentNode) => {
        if (!parentNode.children) return;
        const i = parentNode.children.findIndex((c) => c.id === selectedId);
        const j = i + delta;
        if (i >= 0 && j >= 0 && j < parentNode.children.length) {
          [parentNode.children[i], parentNode.children[j]] = [
            parentNode.children[j],
            parentNode.children[i],
          ];
        }
      });
    },
    [activeSnapshot, selectedId, mutateNode]
  );

  const duplicateNode = useCallback(() => {
    if (!activeSnapshot || !selectedId) return;
    const found = findNodeInSnapshot(activeSnapshot, selectedId);
    if (!found || found.isTreeRoot || found.isSummaryTopic || !found.parent) return;
    const clonedNode = deepCloneWithNewIds(found.node);
    mutateNode(found.parent.id, (parentNode) => {
      if (!parentNode.children) parentNode.children = [];
      const idx = parentNode.children.findIndex((c) => c.id === selectedId);
      parentNode.children.splice(idx + 1, 0, clonedNode);
    });
    selectOnlyNodes([clonedNode.id]);
  }, [activeSnapshot, selectedId, mutateNode, selectOnlyNodes]);

  const createFloatingTopic = useCallback(
    (canvasX?: number, canvasY?: number) => {
      const newNodeId = uid('flt-node');
      const wrapId = uid('flt');
      let targetX =
        canvasX ??
        (viewportSize.width > 0
          ? Math.round((viewportSize.width / 2 - pan.x) / zoom)
          : 420);
      let targetY =
        canvasY ??
        (viewportSize.height > 0
          ? Math.round((viewportSize.height / 2 - pan.y) / zoom)
          : 260);

      // 无指定坐标连续插入时自动阶梯错开，并避开已折叠分区框，防止新建自由主题被重叠或吞没隐藏
      if (canvasX === undefined && canvasY === undefined && activeSnapshot) {
        const foldedZones = activeSnapshot.zones.filter((z) => z.folded);
        for (let step = 0; step < 16; step++) {
          const hitFolded = foldedZones.find((z) =>
            isRectInsideZone({ x: targetX, y: targetY, width: 120, height: 36 }, z)
          );
          if (hitFolded) {
            targetY = Math.round(hitFolded.y + hitFolded.height + 28);
            continue;
          }
          const occupied = activeSnapshot.floatingTopics.some(
            (f) => Math.abs(f.x - targetX) < 32 && Math.abs(f.y - targetY) < 26
          );
          if (!occupied) break;
          targetX += 38;
          targetY += 32;
        }
      }

      commitSnapshot((snap) => {
        snap.floatingTopics.push({
          id: wrapId,
          x: targetX,
          y: targetY,
          node: { id: newNodeId, title: '自由主题', children: [] },
        });
        return snap;
      });
      selectOnlyNodes([newNodeId]);
      openNewNodeEdit(newNodeId);
      return newNodeId;
    },
    [activeSnapshot, viewportSize, pan, zoom, commitSnapshot, selectOnlyNodes, openNewNodeEdit]
  );

  const insertTopicBefore = useCallback(() => {
    if (!selectedId || !activeSnapshot) return;
    const res = applyInsertTopicBefore(activeSnapshot, selectedId);
    if (!res.ok) return;
    commitSnapshot(() => res.value.snapshot);
    selectOnlyNodes([res.value.createdNodeId]);
    openNewNodeEdit(res.value.createdNodeId);
  }, [selectedId, activeSnapshot, commitSnapshot, selectOnlyNodes, openNewNodeEdit]);

  const insertParentTopic = useCallback(() => {
    if (selectedIds.length === 0 || !activeSnapshot) return;
    const res = applyInsertParentTopic(activeSnapshot, selectedIds);
    if (!res.ok) return;
    commitSnapshot(() => res.value.snapshot);
    selectOnlyNodes([res.value.createdNodeId]);
    openNewNodeEdit(res.value.createdNodeId);
  }, [selectedIds, activeSnapshot, commitSnapshot, selectOnlyNodes, openNewNodeEdit]);

  const keepTextOnly = useCallback(() => {
    if (selectedIds.length === 0 || !activeSnapshot) return;
    const res = applyKeepTextOnly(activeSnapshot, selectedIds);
    if (!res.ok) return;
    commitSnapshot(() => res.value);
  }, [selectedIds, activeSnapshot, commitSnapshot]);

  const dropNodes = useCallback(
    (draggedIds: string[], targetId: string, position: NodeDropPosition) => {
      if (!activeSnapshot || draggedIds.length === 0) return;
      const res = applyBatchReparentOrReorder(activeSnapshot, draggedIds, targetId, position);
      if (!res.ok) return;
      commitSnapshot(() => res.value);
      const movedTopIds = filterTopLevelSelectionIds(activeSnapshot, draggedIds);
      selectOnlyNodes(movedTopIds.length > 0 ? movedTopIds : draggedIds);
      closeEditAndMenus();
    },
    [activeSnapshot, commitSnapshot, selectOnlyNodes, closeEditAndMenus]
  );

  const dropNode = useCallback(
    (draggedId: string, targetId: string, position: NodeDropPosition) => {
      dropNodes([draggedId], targetId, position);
    },
    [dropNodes]
  );

  const detachToFloating = useCallback(
    (nodeId: string, canvasPos: { x: number; y: number }) => {
      if (!activeSnapshot) return;
      const res = applyDetachToFloatingTopic(activeSnapshot, nodeId, canvasPos);
      if (!res.ok) return;
      commitSnapshot(() => res.value.snapshot);
      selectOnlyNodes([nodeId]);
      closeEditAndMenus();
    },
    [activeSnapshot, commitSnapshot, selectOnlyNodes, closeEditAndMenus]
  );

  const copyNodes = useCallback(() => {
    if (!activeSnapshot || selectedIds.length === 0) return;
    const { subtrees } = extractSubtreesForClipboard(activeSnapshot, selectedIds);
    if (subtrees.length === 0) return;
    setNodeClipboard({ mode: 'copy', subtrees });
  }, [activeSnapshot, selectedIds]);

  const cutNodes = useCallback(() => {
    if (!activeSnapshot || selectedIds.length === 0) return;
    const { subtrees, movableSourceIds } = extractSubtreesForClipboard(activeSnapshot, selectedIds);
    if (subtrees.length === 0 || movableSourceIds.length === 0) return;
    setNodeClipboard({ mode: 'cut', subtrees });
    executeNodeDeletion(movableSourceIds);
  }, [activeSnapshot, selectedIds, executeNodeDeletion]);

  const pasteNodes = useCallback(
    (explicitTargetId?: string | null) => {
      if (!activeSnapshot || !nodeClipboard || nodeClipboard.subtrees.length === 0) return;
      const target = explicitTargetId !== undefined ? explicitTargetId : selectedId;
      const floatingOrigin =
        viewportSize.width > 0
          ? {
              x: Math.round((viewportSize.width / 2 - pan.x) / zoom),
              y: Math.round((viewportSize.height / 2 - pan.y) / zoom),
            }
          : { x: 260, y: 180 };
      const res = applyPasteSubtrees(activeSnapshot, target, nodeClipboard.subtrees, {
        preserveIdsIfUnused: nodeClipboard.mode === 'cut',
        floatingOrigin,
      });
      if (!res.ok) return;
      commitSnapshot(() => res.value.snapshot);
      if (res.value.insertedIds.length > 0) {
        selectOnlyNodes(res.value.insertedIds);
      }
      if (nodeClipboard.mode === 'cut') {
        setNodeClipboard((prev) => (prev ? { ...prev, mode: 'copy' } : null));
      }
      closeEditAndMenus();
    },
    [
      activeSnapshot,
      nodeClipboard,
      selectedId,
      viewportSize,
      pan,
      zoom,
      commitSnapshot,
      selectOnlyNodes,
      closeEditAndMenus,
    ]
  );

  return {
    nodeClipboard,
    addChildToNode,
    addChild,
    addSibling,
    moveNode,
    duplicateNode,
    createFloatingTopic,
    insertTopicBefore,
    insertParentTopic,
    keepTextOnly,
    dropNodes,
    dropNode,
    detachToFloating,
    copyNodes,
    cutNodes,
    pasteNodes,
  };
}
