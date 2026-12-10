import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DocBlock, DocPage } from '../../types/docs.ts';
import type {
  MindMapDocument,
  MindMapHistorySnapshot,
  MindMapNode,
  MindMapSheet,
} from '../../types/mindmap.ts';
import {
  loadDocBlocks,
  loadDocPages,
  saveDocPage,
} from '../../services/docsDb.ts';
import { softDeleteDocPage } from '../../services/docTrash.ts';
import {
  deleteMindMapDocLink,
  loadMindMapDocLinks,
  saveMindMapDocLink,
  updateMindMapDocLinkStatus,
} from '../../services/mindmapDocLinks.ts';
import {
  buildDeterministicNodeDocPageId,
  clampSplitMapRatio,
  DEFAULT_SPLIT_MAP_RATIO,
  findBoundDocsAffectedByNodeDeletion,
  reconcileLinksWithSnapshot,
  summarizeDocBlocksContent,
  type AffectedBoundDocItem,
  type MindMapDocLinkRecord,
} from './mindmapDocSynergyEngine.ts';
import { findNodeInSnapshot } from './treeOps.ts';

export const MINDMAP_DOC_PARTITION_ID = 'part_mindmap_docs';
const SPLIT_RATIO_STORAGE_PREFIX = 'sw_mindmap_doc_split_ratio_v1_';
const FALLBACK_UNTITLED_NODE = '未命名主题';
const FALLBACK_RICH_ARTIFACT_PREVIEW = '[富媒体/结构化内容]';

function readStoredSplitRatio(docId: string | null): number {
  if (!docId) return DEFAULT_SPLIT_MAP_RATIO;
  try {
    const raw = localStorage.getItem(`${SPLIT_RATIO_STORAGE_PREFIX}${docId}`);
    if (!raw) return DEFAULT_SPLIT_MAP_RATIO;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return clampSplitMapRatio(parsed);
    }
  } catch (err) {
    console.warn('[useMindMapDocSynergy] failed to read split ratio:', err);
  }
  return DEFAULT_SPLIT_MAP_RATIO;
}

function writeStoredSplitRatio(docId: string | null, ratio: number): void {
  if (!docId) return;
  try {
    localStorage.setItem(
      `${SPLIT_RATIO_STORAGE_PREFIX}${docId}`,
      clampSplitMapRatio(ratio).toFixed(4)
    );
  } catch (err) {
    console.warn('[useMindMapDocSynergy] failed to persist split ratio:', err);
  }
}

export interface NodeDocBadgeInfo {
  wordCount: number;
  preview: string;
}

export interface PendingDeleteConfirmState {
  nodeIds: string[];
  affected: AffectedBoundDocItem[];
}

export interface UseMindMapDocSynergyParams {
  activeDocument: MindMapDocument | null;
  activeSheet: MindMapSheet | null;
  activeSnapshot: MindMapHistorySnapshot | null;
  selectedNode: MindMapNode | null;
  onUpdateMindMapNodeTitle: (nodeId: string, newTitle: string) => void;
  onExecuteNodeDeletion: (nodeIds: string[]) => void;
}

export function useMindMapDocSynergy({
  activeDocument,
  activeSheet,
  activeSnapshot,
  selectedNode,
  onUpdateMindMapNodeTitle,
  onExecuteNodeDeletion,
}: UseMindMapDocSynergyParams) {
  const [docLinks, setDocLinks] = useState<MindMapDocLinkRecord[]>([]);
  const [linksLoadedSeq, setLinksLoadedSeq] = useState(0);
  const [allDocPages, setAllDocPages] = useState<DocPage[]>([]);
  const [splitMapRatio, setSplitMapRatioState] = useState<number>(() =>
    readStoredSplitRatio(activeDocument?.id ?? null)
  );
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteConfirmState | null>(null);

  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const summaryPersistTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const pendingSummaryWritesRef = useRef<Map<string, MindMapDocLinkRecord[]>>(new Map());
  const titleSyncOriginRef = useRef<'mindmap' | 'doc' | null>(null);
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());
  const virtualDraftMetaByPageIdRef = useRef<
    Map<
      string,
      {
        mindmapDocId: string;
        mindmapTitle: string;
        sheetId: string;
        nodeId: string;
        nodeTitle: string;
      }
    >
  >(new Map());

  const docLinksRef = useRef<MindMapDocLinkRecord[]>(docLinks);
  docLinksRef.current = docLinks;
  const allDocPagesRef = useRef<DocPage[]>(allDocPages);
  allDocPagesRef.current = allDocPages;

  const activeDocId = activeDocument?.id ?? null;
  const activeSheetId = activeSheet?.id ?? null;
  const activeDocIdRef = useRef<string | null>(activeDocId);
  activeDocIdRef.current = activeDocId;

  const enqueuePersistTask = useCallback((task: () => Promise<void>) => {
    const next = persistQueueRef.current
      .then(task)
      .catch((err) => {
        console.warn('[useMindMapDocSynergy] queued persistence task failed:', err);
      });
    persistQueueRef.current = next;
    return next;
  }, []);

  const flushPendingLinkSummaries = useCallback(() => {
    const timers = summaryPersistTimersRef.current;
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();

    if (pendingSummaryWritesRef.current.size === 0) {
      return persistQueueRef.current;
    }

    const batch: MindMapDocLinkRecord[] = [];
    pendingSummaryWritesRef.current.forEach((records) => {
      for (const rec of records) batch.push(rec);
    });
    pendingSummaryWritesRef.current.clear();

    return enqueuePersistTask(async () => {
      for (const link of batch) {
        await saveMindMapDocLink(link);
      }
    });
  }, [enqueuePersistTask]);

  // Load links & doc pages whenever active MindMap document changes (flushing prior queued summaries first)
  useEffect(() => {
    void flushPendingLinkSummaries();
    setSplitMapRatioState(readStoredSplitRatio(activeDocId));
    setPendingDelete(null);
    if (!activeDocId) {
      setDocLinks([]);
      return;
    }
    let alive = true;
    void Promise.all([loadMindMapDocLinks(activeDocId), loadDocPages()])
      .then(([links, pages]) => {
        if (!alive) return;
        docLinksRef.current = links;
        allDocPagesRef.current = pages;
        setDocLinks(links);
        setAllDocPages(pages);
        setLinksLoadedSeq((seq) => seq + 1);
      })
      .catch((err) => {
        console.warn('[useMindMapDocSynergy] failed to load links/pages:', err);
      });
    return () => {
      alive = false;
    };
  }, [activeDocId, flushPendingLinkSummaries]);

  // Flush (never silently drop) pending link summaries on unmount
  useEffect(() => {
    return () => {
      void flushPendingLinkSummaries();
    };
  }, [flushPendingLinkSummaries]);

  const pagesById = useMemo(() => {
    const map = new Map<string, DocPage>();
    for (const p of allDocPages) {
      map.set(p.id, p);
    }
    return map;
  }, [allDocPages]);

  const activeSheetLinks = useMemo(() => {
    if (!activeSheetId) return [];
    return docLinks.filter((l) => l.sheetId === activeSheetId);
  }, [docLinks, activeSheetId]);

  const activeSheetLinksByNodeId = useMemo(() => {
    const map = new Map<string, MindMapDocLinkRecord>();
    for (const link of activeSheetLinks) {
      if (link.status !== 'active') continue;
      const page = pagesById.get(link.docPageId);
      if (page && page.isDeleted) continue;
      map.set(link.nodeId, link);
    }
    return map;
  }, [activeSheetLinks, pagesById]);

  const nodeDocBadges = useMemo(() => {
    const map = new Map<string, NodeDocBadgeInfo>();
    activeSheetLinksByNodeId.forEach((link, nodeId) => {
      map.set(nodeId, {
        wordCount: link.wordCount,
        preview: link.preview,
      });
    });
    return map;
  }, [activeSheetLinksByNodeId]);

  const selectedNodeLink = useMemo(() => {
    if (!selectedNode) return null;
    return activeSheetLinksByNodeId.get(selectedNode.id) ?? null;
  }, [selectedNode, activeSheetLinksByNodeId]);

  const selectedBoundPage = useMemo(() => {
    if (!selectedNodeLink) return null;
    const page = pagesById.get(selectedNodeLink.docPageId) ?? null;
    if (page && page.isDeleted) return null;
    return page;
  }, [selectedNodeLink, pagesById]);

  // Direct native BlockEditor page: bound persisted DocPage OR collision-free deterministic virtual draft
  // Skipping any ID already present in `pagesById` (including detached/trashed docs) guarantees unbind/trash
  // rotates cleanly to a fresh BlockEditor key and never overwrites a detached document!
  const activeEditorPage = useMemo<DocPage | null>(() => {
    if (!selectedNode || !activeDocument || !activeSheet) return null;
    if (selectedBoundPage) return selectedBoundPage;
    let generation = 0;
    let deterministicId = buildDeterministicNodeDocPageId(
      activeDocument.id,
      activeSheet.id,
      selectedNode.id,
      generation
    );
    while (pagesById.has(deterministicId) && generation < 1000) {
      generation += 1;
      deterministicId = buildDeterministicNodeDocPageId(
        activeDocument.id,
        activeSheet.id,
        selectedNode.id,
        generation
      );
    }
    virtualDraftMetaByPageIdRef.current.set(deterministicId, {
      mindmapDocId: activeDocument.id,
      mindmapTitle: activeDocument.title,
      sheetId: activeSheet.id,
      nodeId: selectedNode.id,
      nodeTitle: selectedNode.title || FALLBACK_UNTITLED_NODE,
    });
    return {
      id: deterministicId,
      title: selectedNode.title || FALLBACK_UNTITLED_NODE,
      icon: '📄',
      partitionId: MINDMAP_DOC_PARTITION_ID,
      isFavorite: false,
      isArchived: false,
      properties: {
        mindmapSource: {
          mindmapDocId: activeDocument.id,
          mindmapTitle: activeDocument.title,
          sheetId: activeSheet.id,
          nodeId: selectedNode.id,
        },
      },
      createdAt: activeDocument.createdAt,
      updatedAt: activeDocument.updatedAt,
    };
  }, [selectedNode, activeDocument, activeSheet, selectedBoundPage, pagesById]);

  const isActivePageVirtualDraft = Boolean(activeEditorPage && !selectedBoundPage);

  // Reconcile orphaned <-> active link statuses on initial link load AND snapshot mutations (e.g., Ctrl+Z undo)
  useEffect(() => {
    if (!activeSnapshot || !activeSheetId) return;
    if (docLinksRef.current.length === 0) return;

    const { changed } = reconcileLinksWithSnapshot(
      docLinksRef.current,
      activeSheetId,
      activeSnapshot
    );
    const effectiveChanged = changed.filter((link) => {
      if (link.status === 'active') {
        const page = allDocPagesRef.current.find((p) => p.id === link.docPageId);
        return Boolean(page && !page.isDeleted);
      }
      return true;
    });

    if (effectiveChanged.length === 0) return;

    const changedById = new Map(effectiveChanged.map((l) => [l.id, l]));
    const nextLinks = docLinksRef.current.map((l) => changedById.get(l.id) ?? l);
    docLinksRef.current = nextLinks;
    setDocLinks(nextLinks);

    void enqueuePersistTask(async () => {
      for (const link of effectiveChanged) {
        await updateMindMapDocLinkStatus(link.id, link.status);
      }
    });
  }, [activeSnapshot, activeSheetId, linksLoadedSeq, enqueuePersistTask]);

  const flushActiveDoc = useCallback(async () => {
    if (flushRef.current) {
      await flushRef.current();
    }
    await flushPendingLinkSummaries();
  }, [flushPendingLinkSummaries]);

  const setSplitMapRatio = useCallback(
    (nextRatio: number) => {
      const clamped = clampSplitMapRatio(nextRatio);
      setSplitMapRatioState(clamped);
      writeStoredSplitRatio(activeDocId, clamped);
    },
    [activeDocId]
  );

  const resetSplitMapRatio = useCallback(() => {
    setSplitMapRatioState(DEFAULT_SPLIT_MAP_RATIO);
    writeStoredSplitRatio(activeDocId, DEFAULT_SPLIT_MAP_RATIO);
  }, [activeDocId]);

  /**
   * Storage-layer transparent materialization: promotes an in-memory virtual draft
   * into a persisted DocPage + mindmap_doc_links record using the immutable metadata
   * captured for `pageId` (never reads mutable selection refs during unmount/clear-selection!).
   */
  const materializeDraftPage = useCallback(
    async (
      pageId: string,
      summary: { wordCount: number; preview: string },
      metaPatch?: Partial<Pick<DocPage, 'icon' | 'cover'>>
    ): Promise<boolean> => {
      const existingPage = allDocPagesRef.current.find((p) => p.id === pageId && !p.isDeleted);
      const existingActiveLink = docLinksRef.current.find(
        (l) => l.docPageId === pageId && l.status === 'active'
      );
      if (existingPage && existingActiveLink) return true;

      const meta = virtualDraftMetaByPageIdRef.current.get(pageId);
      if (!meta) return false;

      const now = Date.now();
      const newPage: DocPage = {
        id: pageId,
        title: meta.nodeTitle || FALLBACK_UNTITLED_NODE,
        icon: metaPatch?.icon ?? '📄',
        cover: metaPatch?.cover,
        partitionId: MINDMAP_DOC_PARTITION_ID,
        isFavorite: false,
        isArchived: false,
        properties: {
          mindmapSource: {
            mindmapDocId: meta.mindmapDocId,
            mindmapTitle: meta.mindmapTitle,
            sheetId: meta.sheetId,
            nodeId: meta.nodeId,
          },
        },
        createdAt: now,
        updatedAt: now,
      };

      const linkRecord: MindMapDocLinkRecord = {
        id: `mmlink_${now}_${Math.random().toString(36).slice(2, 6)}`,
        mindmapDocId: meta.mindmapDocId,
        sheetId: meta.sheetId,
        nodeId: meta.nodeId,
        docPageId: pageId,
        status: 'active',
        wordCount: summary.wordCount,
        preview: summary.preview,
        createdAt: now,
        updatedAt: now,
      };

      // Synchronously update in-memory refs + React state so immediate Delete/switch sees the link
      const nextPages = [newPage, ...allDocPagesRef.current.filter((p) => p.id !== pageId)];
      allDocPagesRef.current = nextPages;
      setAllDocPages(nextPages);

      const nextLinks = [
        ...docLinksRef.current.filter(
          (l) =>
            !(
              l.mindmapDocId === linkRecord.mindmapDocId &&
              l.sheetId === linkRecord.sheetId &&
              l.nodeId === linkRecord.nodeId
            )
        ),
        linkRecord,
      ];
      docLinksRef.current = nextLinks;
      setDocLinks(nextLinks);

      await enqueuePersistTask(async () => {
        await saveDocPage(newPage);
        await saveMindMapDocLink(linkRecord);
      });
      return true;
    },
    [enqueuePersistTask]
  );

  const beforePersistBlocks = useCallback(
    async (pageId: string, blocks: DocBlock[]): Promise<boolean> => {
      const existingPage = allDocPagesRef.current.find((p) => p.id === pageId && !p.isDeleted);
      const existingActiveLink = docLinksRef.current.find(
        (l) => l.docPageId === pageId && l.status === 'active'
      );
      if (existingPage && existingActiveLink) return true;

      const summary = summarizeDocBlocksContent(blocks);
      if (!summary.hasMeaningfulContent) {
        // Pure browse / blank edit on an unbound node -> suppress persisting empty junk pages!
        return false;
      }

      const preview =
        summary.preview || (summary.hasRichArtifact ? FALLBACK_RICH_ARTIFACT_PREVIEW : '');
      return await materializeDraftPage(pageId, {
        wordCount: summary.wordCount,
        preview,
      });
    },
    [materializeDraftPage]
  );

  const bindExistingDoc = useCallback(
    async (pageId: string) => {
      if (!activeDocument || !activeSheet || !selectedNode) return;
      const capturedDocId = activeDocument.id;
      const capturedSheetId = activeSheet.id;
      const capturedNodeId = selectedNode.id;

      await flushActiveDoc();
      if (activeDocIdRef.current !== capturedDocId) return;

      const targetPage = allDocPagesRef.current.find((p) => p.id === pageId);
      if (!targetPage || targetPage.isDeleted) return;

      const blocks = await loadDocBlocks(pageId);
      if (activeDocIdRef.current !== capturedDocId) return;

      const summary = summarizeDocBlocksContent(blocks);
      const preview =
        summary.preview || (summary.hasRichArtifact ? FALLBACK_RICH_ARTIFACT_PREVIEW : '');
      const now = Date.now();
      const linkRecord: MindMapDocLinkRecord = {
        id: `mmlink_${now}_${Math.random().toString(36).slice(2, 6)}`,
        mindmapDocId: capturedDocId,
        sheetId: capturedSheetId,
        nodeId: capturedNodeId,
        docPageId: pageId,
        status: 'active',
        wordCount: summary.wordCount,
        preview,
        createdAt: now,
        updatedAt: now,
      };

      await enqueuePersistTask(async () => {
        await saveMindMapDocLink(linkRecord);
      });

      if (activeDocIdRef.current !== capturedDocId) return;

      const nextLinks = [
        ...docLinksRef.current.filter(
          (l) =>
            !(
              l.mindmapDocId === linkRecord.mindmapDocId &&
              l.sheetId === linkRecord.sheetId &&
              l.nodeId === linkRecord.nodeId
            )
        ),
        linkRecord,
      ];
      docLinksRef.current = nextLinks;
      setDocLinks(nextLinks);
    },
    [activeDocument, activeSheet, selectedNode, flushActiveDoc, enqueuePersistTask]
  );

  const unbindDoc = useCallback(async () => {
    if (!selectedNodeLink) return;
    const linkId = selectedNodeLink.id;
    await flushActiveDoc();
    await enqueuePersistTask(async () => {
      await deleteMindMapDocLink(linkId);
    });
    const nextLinks = docLinksRef.current.filter((l) => l.id !== linkId);
    docLinksRef.current = nextLinks;
    setDocLinks(nextLinks);
  }, [selectedNodeLink, flushActiveDoc, enqueuePersistTask]);

  const handleBlocksChange = useCallback(
    (pageId: string, blocks: DocBlock[]) => {
      const summary = summarizeDocBlocksContent(blocks);
      const preview =
        summary.preview || (summary.hasRichArtifact ? FALLBACK_RICH_ARTIFACT_PREVIEW : '');
      const matchingLinks = docLinksRef.current.filter(
        (l) => l.docPageId === pageId && l.status === 'active'
      );
      if (matchingLinks.length === 0) return;

      const now = Date.now();
      const updatedRecords: MindMapDocLinkRecord[] = matchingLinks.map((link) => ({
        ...link,
        wordCount: summary.wordCount,
        preview,
        updatedAt: now,
      }));
      const updatedById = new Map(updatedRecords.map((r) => [r.id, r]));

      // Synchronously update in-memory state so badges and delete guard are always exact
      const nextLinks = docLinksRef.current.map((l) => updatedById.get(l.id) ?? l);
      docLinksRef.current = nextLinks;
      setDocLinks(nextLinks);

      // Queue latest records so flushPendingLinkSummaries() on exit/switch/unmount never drops them
      pendingSummaryWritesRef.current.set(pageId, updatedRecords);

      const existingTimer = summaryPersistTimersRef.current.get(pageId);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(() => {
        summaryPersistTimersRef.current.delete(pageId);
        const queued = pendingSummaryWritesRef.current.get(pageId);
        if (!queued || queued.length === 0) return;
        pendingSummaryWritesRef.current.delete(pageId);
        void enqueuePersistTask(async () => {
          for (const rec of queued) {
            await saveMindMapDocLink(rec);
          }
        });
      }, 240);
      summaryPersistTimersRef.current.set(pageId, timer);
    },
    [enqueuePersistTask]
  );

  const syncTitleFromMindMap = useCallback(
    (nodeId: string, newTitle: string) => {
      if (titleSyncOriginRef.current === 'doc') return;
      if (!activeSheetId) return;
      const link = docLinksRef.current.find(
        (l) => l.sheetId === activeSheetId && l.nodeId === nodeId && l.status === 'active'
      );
      if (!link) return;
      const targetPage = allDocPagesRef.current.find((p) => p.id === link.docPageId);
      if (!targetPage || targetPage.isDeleted || targetPage.title === newTitle) return;

      const updated: DocPage = { ...targetPage, title: newTitle, updatedAt: Date.now() };
      const nextPages = allDocPagesRef.current.map((p) => (p.id === updated.id ? updated : p));
      allDocPagesRef.current = nextPages;
      setAllDocPages(nextPages);
      void enqueuePersistTask(async () => {
        await saveDocPage(updated);
      });
    },
    [activeSheetId, enqueuePersistTask]
  );

  const syncTitleFromDocPane = useCallback(
    (nodeId: string, newTitle: string) => {
      titleSyncOriginRef.current = 'doc';
      try {
        if (activeSheetId) {
          const link = docLinksRef.current.find(
            (l) => l.sheetId === activeSheetId && l.nodeId === nodeId && l.status === 'active'
          );
          if (link) {
            const targetPage = allDocPagesRef.current.find((p) => p.id === link.docPageId);
            if (targetPage && !targetPage.isDeleted && targetPage.title !== newTitle) {
              const updated: DocPage = { ...targetPage, title: newTitle, updatedAt: Date.now() };
              const nextPages = allDocPagesRef.current.map((p) =>
                p.id === updated.id ? updated : p
              );
              allDocPagesRef.current = nextPages;
              setAllDocPages(nextPages);
              void enqueuePersistTask(async () => {
                await saveDocPage(updated);
              });
            }
          }
        }
        if (activeSnapshot) {
          const hit = findNodeInSnapshot(activeSnapshot, nodeId);
          if (hit && hit.node.title !== newTitle) {
            onUpdateMindMapNodeTitle(nodeId, newTitle);
          }
        }
      } finally {
        titleSyncOriginRef.current = null;
      }
    },
    [activeSheetId, activeSnapshot, onUpdateMindMapNodeTitle, enqueuePersistTask]
  );

  const updateBoundPageMeta = useCallback(
    (patch: Partial<Pick<DocPage, 'icon' | 'cover'>>) => {
      if (!activeEditorPage) return;
      if (!selectedBoundPage) {
        void materializeDraftPage(activeEditorPage.id, { wordCount: 0, preview: '' }, patch);
        return;
      }
      const updated: DocPage = {
        ...selectedBoundPage,
        ...patch,
        updatedAt: Date.now(),
      };
      const nextPages = allDocPagesRef.current.map((p) => (p.id === updated.id ? updated : p));
      allDocPagesRef.current = nextPages;
      setAllDocPages(nextPages);
      void enqueuePersistTask(async () => {
        await saveDocPage(updated);
      });
    },
    [activeEditorPage, selectedBoundPage, materializeDraftPage, enqueuePersistTask]
  );

  const requestGuardedNodeDeletion = useCallback(
    (nodeIds: string[]) => {
      if (!activeSnapshot || nodeIds.length === 0) return;
      const snapshotAtRequest = activeSnapshot;
      const sheetIdAtRequest = activeSheetId;

      void (async () => {
        // Flush pending editor edits first so freshly typed virtual drafts materialize before deletion check
        await flushActiveDoc();

        const liveLinksMap = new Map<string, MindMapDocLinkRecord>();
        for (const link of docLinksRef.current) {
          if (link.sheetId !== sheetIdAtRequest || link.status !== 'active') continue;
          const page = allDocPagesRef.current.find((p) => p.id === link.docPageId);
          if (page && page.isDeleted) continue;
          liveLinksMap.set(link.nodeId, link);
        }

        const rawAffected = findBoundDocsAffectedByNodeDeletion(
          nodeIds,
          snapshotAtRequest,
          liveLinksMap
        );
        if (rawAffected.length === 0) {
          onExecuteNodeDeletion(nodeIds);
          return;
        }
        const normalizedAffected = rawAffected.map((item) => ({
          ...item,
          nodeTitle: item.nodeTitle || FALLBACK_UNTITLED_NODE,
        }));
        setPendingDelete({ nodeIds, affected: normalizedAffected });
      })().catch((err) => {
        console.warn('[useMindMapDocSynergy] guarded deletion check failed:', err);
      });
    },
    [activeSnapshot, activeSheetId, flushActiveDoc, onExecuteNodeDeletion]
  );

  const cancelPendingDelete = useCallback(() => {
    setPendingDelete(null);
  }, []);

  const confirmDeleteKeepDocs = useCallback(() => {
    if (!pendingDelete) return;
    const { nodeIds, affected } = pendingDelete;
    setPendingDelete(null);

    const affectedNodeIds = new Set(affected.map((a) => a.nodeId));
    const targetLinks = docLinksRef.current.filter(
      (l) => l.sheetId === activeSheetId && affectedNodeIds.has(l.nodeId) && l.status === 'active'
    );
    const affectedLinkIds = new Set(targetLinks.map((l) => l.id));

    onExecuteNodeDeletion(nodeIds);

    const now = Date.now();
    const nextLinks: MindMapDocLinkRecord[] = docLinksRef.current.map((l) =>
      affectedLinkIds.has(l.id) ? { ...l, status: 'orphaned', updatedAt: now } : l
    );
    docLinksRef.current = nextLinks;
    setDocLinks(nextLinks);

    void enqueuePersistTask(async () => {
      for (const link of targetLinks) {
        await updateMindMapDocLinkStatus(link.id, 'orphaned');
      }
    });
  }, [pendingDelete, activeSheetId, onExecuteNodeDeletion, enqueuePersistTask]);

  const confirmDeleteTrashDocs = useCallback(() => {
    if (!pendingDelete) return;
    const { nodeIds, affected } = pendingDelete;
    setPendingDelete(null);

    const affectedNodeIds = new Set(affected.map((a) => a.nodeId));
    const targetLinks = docLinksRef.current.filter(
      (l) => l.sheetId === activeSheetId && affectedNodeIds.has(l.nodeId)
    );
    const affectedLinkIds = new Set(targetLinks.map((l) => l.id));
    const affectedPageIds = new Set(affected.map((a) => a.docPageId));

    onExecuteNodeDeletion(nodeIds);

    const now = Date.now();
    const nextLinks = docLinksRef.current.filter((l) => !affectedLinkIds.has(l.id));
    docLinksRef.current = nextLinks;
    setDocLinks(nextLinks);

    const nextPages = allDocPagesRef.current.map((p) =>
      affectedPageIds.has(p.id)
        ? { ...p, isDeleted: true, deletedAt: now, updatedAt: now }
        : p
    );
    allDocPagesRef.current = nextPages;
    setAllDocPages(nextPages);

    void enqueuePersistTask(async () => {
      for (const item of affected) {
        await softDeleteDocPage(item.docPageId);
      }
      for (const link of targetLinks) {
        await deleteMindMapDocLink(link.id);
      }
    });
  }, [pendingDelete, activeSheetId, onExecuteNodeDeletion, enqueuePersistTask]);

  return {
    docLinks,
    allDocPages,
    nodeDocBadges,
    selectedNodeLink,
    selectedBoundPage,
    activeEditorPage,
    isActivePageVirtualDraft,
    flushRef,
    flushActiveDoc,
    splitMapRatio,
    setSplitMapRatio,
    resetSplitMapRatio,
    beforePersistBlocks,
    bindExistingDoc,
    unbindDoc,
    handleBlocksChange,
    syncTitleFromMindMap,
    syncTitleFromDocPane,
    updateBoundPageMeta,
    pendingDelete,
    requestGuardedNodeDeletion,
    cancelPendingDelete,
    confirmDeleteKeepDocs,
    confirmDeleteTrashDocs,
  };
}
