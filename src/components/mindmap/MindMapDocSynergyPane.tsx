import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  CopyPlus,
  FilePlus2,
  FileText,
  Link2,
  Maximize2,
  Network,
  Search,
  Unlink2,
} from 'lucide-react';
import type { DocBlock, DocPage } from '../../types/docs.ts';
import type { MindMapNode } from '../../types/mindmap.ts';
import { BlockEditor } from '../docs/editor/BlockEditor.tsx';
import {
  buildDocBlocksFromChildOutline,
  buildParentChildOutlinePreview,
  type MindMapDocLinkRecord,
} from './mindmapDocSynergyEngine.ts';

export interface MindMapDocSynergyPaneProps {
  mode: 'split' | 'doc';
  mindmapDocTitle: string;
  sheetTitle: string;
  selectedNode: MindMapNode | null;
  nodeBreadcrumb: string[];
  activeLink: MindMapDocLinkRecord | null;
  boundPage: DocPage | null;
  allPages: DocPage[];
  flushRef: React.MutableRefObject<(() => Promise<void>) | null>;
  onSwitchMode: (mode: 'map' | 'split' | 'doc') => void;
  onSelectNode: (nodeId: string) => void;
  onSyncNodeAndPageTitle: (nodeId: string, newTitle: string) => void;
  onCreateBoundDoc: (initialBlocks?: DocBlock[]) => Promise<void>;
  onBindExistingDoc: (pageId: string) => Promise<void>;
  onUnbindDoc: () => Promise<void>;
  onBlocksChange: (pageId: string, blocks: DocBlock[]) => void;
  onUpdateBoundPageMeta: (patch: Partial<Pick<DocPage, 'icon' | 'cover'>>) => void;
}

export const MindMapDocSynergyPane: React.FC<MindMapDocSynergyPaneProps> = ({
  mode,
  mindmapDocTitle,
  sheetTitle,
  selectedNode,
  nodeBreadcrumb,
  activeLink,
  boundPage,
  allPages,
  flushRef,
  onSwitchMode,
  onSelectNode,
  onSyncNodeAndPageTitle,
  onCreateBoundDoc,
  onBindExistingDoc,
  onUnbindDoc,
  onBlocksChange,
  onUpdateBoundPageMeta,
}) => {
  const [starterText, setStarterText] = useState('');
  const [creating, setCreating] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkQuery, setLinkQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);

  // Reset local starter state whenever selected node changes
  useEffect(() => {
    setStarterText('');
    setCreating(false);
    setLinkPickerOpen(false);
    setLinkQuery('');
  }, [selectedNode?.id]);

  useEffect(() => {
    if (!linkPickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setLinkPickerOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLinkPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
    };
  }, [linkPickerOpen]);

  const childOutline = useMemo(
    () => (selectedNode ? buildParentChildOutlinePreview(selectedNode, 3) : []),
    [selectedNode]
  );

  const linkablePages = useMemo(() => {
    const needle = linkQuery.trim().toLowerCase();
    return allPages
      .filter((p) => !p.isDeleted && !p.isArchived && p.id !== boundPage?.id)
      .filter((p) => !needle || (p.title || '').toLowerCase().includes(needle))
      .slice(0, 30);
  }, [allPages, boundPage?.id, linkQuery]);

  const handleMaterializeFromText = async (text: string) => {
    if (!selectedNode || creating) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    setCreating(true);
    try {
      const now = Date.now();
      const initialBlock: DocBlock = {
        id: `blk_${now}_${Math.random().toString(36).slice(2, 6)}`,
        pageId: '__pending__',
        blockType: 'p',
        content: text,
        sortOrder: 1,
        createdAt: now,
        updatedAt: now,
      };
      await onCreateBoundDoc([initialBlock]);
      setStarterText('');
    } finally {
      setCreating(false);
    }
  };

  const handleCopyOutlineToDraft = async () => {
    if (!selectedNode || creating) return;
    setCreating(true);
    try {
      const blocks = buildDocBlocksFromChildOutline('__pending__', selectedNode);
      await onCreateBoundDoc(blocks);
    } finally {
      setCreating(false);
    }
  };

  if (!selectedNode) {
    return (
      <div
        data-testid="mindmap-doc-synergy-pane"
        data-synergy-scope="doc-pane"
        tabIndex={-1}
        className="flex-1 h-full flex flex-col items-center justify-center bg-canvas-default text-fg-muted p-6 select-none outline-none"
      >
        <FileText className="w-8 h-8 opacity-30 mb-2" />
        <p className="text-xs">请在思维导图中选择一个主题节点以查看或撰写关联文档</p>
      </div>
    );
  }

  return (
    <div
      data-testid="mindmap-doc-synergy-pane"
      data-synergy-scope="doc-pane"
      data-synergy-mode={mode}
      data-synergy-node-id={selectedNode.id}
      data-synergy-bound-page-id={boundPage?.id || ''}
      tabIndex={-1}
      className="flex-1 h-full min-w-0 flex flex-col bg-canvas-default border-l border-border-subtle overflow-hidden outline-none"
    >
      {/* Top Synergy Context Bar */}
      <div className="h-10 px-3 border-b border-border-subtle bg-canvas-elevated/60 flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-1.5 min-w-0 text-[11.5px] text-fg-muted">
          <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span
            className="truncate max-w-[260px]"
            title={`${mindmapDocTitle} / ${sheetTitle} / ${nodeBreadcrumb.join(' › ')}`}
          >
            {nodeBreadcrumb.length > 0 ? nodeBreadcrumb.join(' › ') : selectedNode.title}
          </span>
          {activeLink && activeLink.wordCount > 0 && (
            <span
              data-testid="synergy-word-count"
              className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-fg-secondary shrink-0 tabular-nums"
            >
              {activeLink.wordCount} 字
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Link existing document picker */}
          <div ref={pickerRef} className="relative">
            <button
              type="button"
              data-testid="synergy-link-existing-btn"
              onClick={() => setLinkPickerOpen((v) => !v)}
              title="关联已有玄枢文档"
              className="h-7 px-2 rounded-[6px] flex items-center gap-1 text-[11px] text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{boundPage ? '换绑' : '关联已有'}</span>
            </button>
            {linkPickerOpen && (
              <div
                data-testid="synergy-link-picker-popover"
                role="dialog"
                aria-label="选择要关联的已有文档"
                className="absolute right-0 top-full mt-1.5 z-50 w-64 rounded-[10px] vk-surface-popover border border-border-default shadow-2xl overflow-hidden"
              >
                <div className="p-2 border-b border-border-subtle flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-fg-muted shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={linkQuery}
                    onChange={(e) => setLinkQuery(e.target.value)}
                    placeholder="搜索已有文档..."
                    className="w-full bg-transparent text-xs text-fg-primary outline-none placeholder:text-fg-subtle"
                  />
                </div>
                <div className="max-h-56 overflow-y-auto p-1 space-y-0.5">
                  {linkablePages.length === 0 ? (
                    <div className="px-2.5 py-4 text-center text-[11px] text-fg-muted">
                      暂无可关联的文档
                    </div>
                  ) : (
                    linkablePages.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        data-link-candidate-page={p.id}
                        onClick={() => {
                          setLinkPickerOpen(false);
                          void onBindExistingDoc(p.id);
                        }}
                        className="w-full px-2 py-1.5 rounded-[6px] text-left flex items-center gap-2 text-[12px] text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
                      >
                        <span className="shrink-0 text-xs">{p.icon || '📄'}</span>
                        <span className="truncate flex-1">{p.title || '无标题文档'}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {boundPage && (
            <button
              type="button"
              data-testid="synergy-unbind-btn"
              onClick={() => void onUnbindDoc()}
              title="解除与当前节点的绑定（文档本身保留在文档库）"
              className="h-7 px-1.5 rounded-[6px] flex items-center gap-1 text-[11px] text-fg-muted hover:text-amber-300 hover:bg-mist-hover transition-colors"
            >
              <Unlink2 className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="w-px h-3.5 bg-border-default mx-0.5" />

          {mode === 'split' ? (
            <button
              type="button"
              data-testid="synergy-expand-doc-btn"
              onClick={() => onSwitchMode('doc')}
              title="切换为文档分页全屏写作"
              className="h-7 w-7 rounded-[6px] flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          ) : (
            <>
              <button
                type="button"
                data-testid="synergy-back-split-btn"
                onClick={() => onSwitchMode('split')}
                title="返回左图右文并排模式"
                className="h-7 px-2 rounded-[6px] flex items-center gap-1 text-[11px] text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>并排</span>
              </button>
              <button
                type="button"
                data-testid="synergy-back-map-btn"
                onClick={() => onSwitchMode('map')}
                title="返回纯思维导图视图"
                className="h-7 px-2 rounded-[6px] flex items-center gap-1 text-[11px] text-fg-secondary hover:text-fg-primary hover:bg-mist-hover transition-colors"
              >
                <Network className="w-3.5 h-3.5" />
                <span>导图</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content Area: Bound Native BlockEditor OR Lazy Starter */}
      {boundPage ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <BlockEditor
            key={boundPage.id}
            page={boundPage}
            compact={mode === 'split'}
            pages={allPages}
            flushRef={flushRef}
            onBlocksChange={onBlocksChange}
            onUpdatePageTitle={(nextTitle) => {
              onSyncNodeAndPageTitle(selectedNode.id, nextTitle);
            }}
            onUpdatePageIcon={(icon) => onUpdateBoundPageMeta({ icon })}
            onUpdatePageCover={(cover) => onUpdateBoundPageMeta({ cover })}
          />
        </div>
      ) : (
        <div
          data-testid="synergy-lazy-starter"
          className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-5"
        >
          {/* Synced editable title */}
          <div>
            <div className="text-[10.5px] text-fg-subtle mb-1">
              当前节点（尚未创建正文 · 惰性保护不产生空文档）
            </div>
            <input
              type="text"
              data-testid="synergy-starter-title-input"
              value={selectedNode.title}
              onChange={(e) => onSyncNodeAndPageTitle(selectedNode.id, e.target.value)}
              placeholder="节点标题"
              className="w-full bg-transparent text-xl font-bold text-fg-primary outline-none border-b border-transparent focus:border-brand-border/60 pb-1"
            />
          </div>

          {/* Instant write box: typing first content lazily creates DocPage + binds + opens BlockEditor */}
          <div className="rounded-xl border border-border-default bg-white/5 p-3.5 space-y-3">
            <textarea
              data-testid="synergy-starter-textarea"
              rows={4}
              value={starterText}
              onChange={(e) => setStarterText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && starterText.trim()) {
                  e.preventDefault();
                  void handleMaterializeFromText(starterText);
                }
              }}
              placeholder="直接在此输入正文，点击「创建并进入完整编辑」或按 Ctrl+Enter 即自动为此节点绑定原生块文档（支持表格、代码、公式、双链）..."
              className="w-full bg-transparent text-[13px] leading-relaxed text-fg-primary placeholder:text-fg-subtle outline-none resize-none"
            />
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border-subtle">
              <span className="text-[11px] text-fg-muted">
                不输入内容不会在文档库产生空页面
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="synergy-create-blank-doc-btn"
                  disabled={creating}
                  onClick={() => {
                    if (starterText.trim()) {
                      void handleMaterializeFromText(starterText);
                    } else {
                      setCreating(true);
                      void onCreateBoundDoc().finally(() => setCreating(false));
                    }
                  }}
                  className="h-7 px-3 rounded-lg text-[11.5px] font-medium bg-brand-subtle text-[#99c7f2] border border-brand-border/60 hover:bg-brand-primary/25 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>{starterText.trim() ? '创建并进入完整编辑' : '新建正文文档'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Read-only collapsible child branch outline preview for parent nodes (never auto-persisted) */}
          {childOutline.length > 0 && (
            <div
              data-testid="synergy-parent-outline-preview"
              className="rounded-xl border border-border-subtle bg-canvas-elevated/40 overflow-hidden"
            >
              <div className="px-3.5 py-2 border-b border-border-subtle flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setOutlineOpen((v) => !v)}
                  className="flex items-center gap-1.5 text-[11.5px] font-medium text-fg-secondary hover:text-fg-primary"
                >
                  {outlineOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <span>下级分支提纲速览（只读参考 · {childOutline.length} 项）</span>
                </button>
                <button
                  type="button"
                  data-testid="synergy-copy-outline-to-doc-btn"
                  disabled={creating}
                  onClick={() => void handleCopyOutlineToDraft()}
                  className="px-2 py-0.5 rounded-[5px] text-[11px] text-sky-300 hover:bg-mist-hover flex items-center gap-1 transition-colors disabled:opacity-50"
                >
                  <CopyPlus className="w-3 h-3" />
                  <span>复制提纲为正文草稿</span>
                </button>
              </div>
              {outlineOpen && (
                <div className="p-2.5 space-y-1 max-h-60 overflow-y-auto">
                  {childOutline.map((item) => (
                    <button
                      key={item.nodeId}
                      type="button"
                      onClick={() => onSelectNode(item.nodeId)}
                      style={{ paddingLeft: `${(item.depth - 1) * 14 + 8}px` }}
                      className="w-full py-1 pr-2 rounded-[5px] text-left text-[12px] text-fg-secondary hover:text-fg-primary hover:bg-mist-hover flex items-center gap-1.5 transition-colors"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400/70 shrink-0" />
                      <span className="truncate">{item.title || '未命名主题'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
