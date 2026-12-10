import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  FileText,
  Link2,
  Maximize2,
  Search,
  Unlink2,
} from 'lucide-react';
import type { DocBlock, DocPage } from '../../types/docs.ts';
import type { MindMapNode } from '../../types/mindmap.ts';
import { BlockEditor } from '../docs/editor/BlockEditor.tsx';

export interface MindMapDocSynergyPaneProps {
  mode: 'split' | 'doc';
  selectedNode: MindMapNode | null;
  activePage: DocPage | null;
  isVirtualDraft: boolean;
  isBound: boolean;
  allPages: DocPage[];
  flushRef: React.MutableRefObject<(() => Promise<void>) | null>;
  onSwitchMode: (mode: 'map' | 'split' | 'doc') => void;
  onSyncNodeAndPageTitle: (nodeId: string, newTitle: string) => void;
  onBeforePersistBlocks: (pageId: string, blocks: DocBlock[]) => Promise<boolean>;
  onBindExistingDoc: (pageId: string) => Promise<void>;
  onUnbindDoc: () => Promise<void>;
  onBlocksChange: (pageId: string, blocks: DocBlock[]) => void;
  onUpdateBoundPageMeta: (patch: Partial<Pick<DocPage, 'icon' | 'cover'>>) => void;
}

/**
 * Razor-thin native BlockEditor host for MindMap-Document Synergy (zero intermediate
 * starter UI and zero duplicate stacked header bar — injects compact bind/mode controls
 * directly into BlockEditor's existing 49px header bar).
 */
export const MindMapDocSynergyPane: React.FC<MindMapDocSynergyPaneProps> = ({
  mode,
  selectedNode,
  activePage,
  isVirtualDraft,
  isBound,
  allPages,
  flushRef,
  onSwitchMode,
  onSyncNodeAndPageTitle,
  onBeforePersistBlocks,
  onBindExistingDoc,
  onUnbindDoc,
  onBlocksChange,
  onUpdateBoundPageMeta,
}) => {
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkQuery, setLinkQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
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

  const linkablePages = useMemo(() => {
    const needle = linkQuery.trim().toLowerCase();
    return allPages
      .filter((p) => !p.isDeleted && !p.isArchived && p.id !== activePage?.id)
      .filter((p) => !needle || (p.title || '').toLowerCase().includes(needle))
      .slice(0, 30);
  }, [allPages, activePage?.id, linkQuery]);

  if (!selectedNode || !activePage) {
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

  const headerActions = (
    <div className="flex items-center bg-canvas-elevated border border-border-default rounded-[6px] p-0.5 select-none">
      <div ref={pickerRef} className="relative">
        <button
          type="button"
          data-testid="synergy-link-existing-btn"
          onClick={() => setLinkPickerOpen((v) => !v)}
          title={isBound ? '换绑已有文档' : '关联已有文档'}
          className={`p-1 rounded transition-colors ${
            linkPickerOpen
              ? 'text-sky-400 bg-sky-500/10'
              : 'text-slate-400 hover:text-sky-300 hover:bg-white/10'
          }`}
        >
          <Link2 size={13} />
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

      {isBound && (
        <button
          type="button"
          data-testid="synergy-unbind-btn"
          onClick={() => void onUnbindDoc()}
          title="解除绑定（原文档保留在文档库）"
          className="p-1 text-slate-400 hover:text-amber-300 hover:bg-white/10 rounded transition-colors"
        >
          <Unlink2 size={13} />
        </button>
      )}

      {mode === 'split' ? (
        <button
          type="button"
          data-testid="synergy-expand-doc-btn"
          onClick={() => onSwitchMode('doc')}
          title="切换至全宽文档分页（左侧导图目录树）"
          className="p-1 text-slate-400 hover:text-slate-200 hover:bg-white/10 rounded transition-colors"
        >
          <Maximize2 size={13} />
        </button>
      ) : (
        <button
          type="button"
          data-testid="synergy-back-split-btn"
          onClick={() => onSwitchMode('split')}
          title="返回左图右文并排模式"
          className="p-1 text-slate-400 hover:text-slate-200 hover:bg-white/10 rounded transition-colors"
        >
          <Columns2 size={13} />
        </button>
      )}
    </div>
  );

  return (
    <div
      data-testid="mindmap-doc-synergy-pane"
      data-synergy-scope="doc-pane"
      data-synergy-mode={mode}
      data-synergy-node-id={selectedNode.id}
      data-synergy-bound-page-id={isBound ? activePage.id : ''}
      data-synergy-virtual-draft={isVirtualDraft ? 'true' : 'false'}
      tabIndex={-1}
      className="flex-1 h-full min-w-0 flex flex-col bg-canvas-default border-l border-border-subtle overflow-hidden outline-none"
    >
      <BlockEditor
        key={activePage.id}
        page={activePage}
        compact={mode === 'split'}
        isVirtualDraft={isVirtualDraft}
        onBeforePersistBlocks={onBeforePersistBlocks}
        headerActions={headerActions}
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
  );
};
