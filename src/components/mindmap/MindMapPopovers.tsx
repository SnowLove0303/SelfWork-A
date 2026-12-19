import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { X, Plus, Link2, Unlink, Trash2, Eye, Edit3, FolderOpen, Layers } from 'lucide-react';
import type {
  MindMapAttachment,
  MindMapNode,
  MindMapSheet,
  MindMapTask,
} from '../../types/mindmap.ts';
import {
  BatchLabelOp,
  summarizeBatchLabels,
} from './multiSelectEngine.ts';
import { parseMemoBlocks, parseMemoInline } from '../../utils/memoMarkdown.ts';

export type MindMapPopoverKind =
  | { type: 'note'; nodeId: string }
  | { type: 'label'; nodeId: string }
  | { type: 'topicLink'; nodeId: string }
  | { type: 'webLink'; nodeId: string }
  | { type: 'equation'; nodeId: string }
  | { type: 'task'; nodeId: string }
  | { type: 'attachment'; nodeId: string };

interface MindMapPopoversProps {
  popover: MindMapPopoverKind | null;
  node: MindMapNode | null;
  targetNodes?: MindMapNode[];
  allNodes: Array<{ id: string; title: string; scopeLabel: string }>;
  allSheets?: MindMapSheet[];
  activeSheetId?: string;
  allLabels?: string[];
  onClose: () => void;
  onSaveNote: (nodeId: string, note: string) => void;
  onUpdateLabels: (nodeId: string, labels: string[]) => void;
  onBatchMutateLabels?: (nodeIds: string[], op: BatchLabelOp) => void;
  onUpdateTopicLink: (nodeId: string, targetId?: string) => void;
  onUpdateCrossSheetLink?: (
    nodeId: string,
    target?: { docId?: string; sheetId: string; nodeId: string }
  ) => void;
  onUpdateNodeLink?: (nodeId: string, link: string) => void;
  onUpdateLocalPath?: (nodeId: string, localPath: string) => void;
  onOpenLink?: (link: string) => void;
  onUpdateEquation: (nodeId: string, equation?: string) => void;
  onUpdateTask: (nodeId: string, task?: MindMapTask) => void;
  onUpdateAttachments: (nodeId: string, attachments: MindMapAttachment[]) => void;
}

const EQ_SNIPPETS: Array<{ label: string; tex: string }> = [
  { label: '分式', tex: '\\frac{a}{b}' },
  { label: '根号', tex: '\\sqrt{x}' },
  { label: '上标', tex: 'x^2' },
  { label: '下标', tex: 'x_i' },
  { label: '求和', tex: '\\sum_{i=1}^{n}' },
  { label: '积分', tex: '\\int_{a}^{b}' },
  { label: 'α', tex: '\\alpha' },
  { label: '≤', tex: '\\le' },
  { label: '≥', tex: '\\ge' },
  { label: '≠', tex: '\\neq' },
];

export const MindMapPopovers: React.FC<MindMapPopoversProps> = ({
  popover,
  node,
  targetNodes,
  allNodes,
  allSheets = [],
  activeSheetId,
  allLabels = [],
  onClose,
  onSaveNote,
  onUpdateLabels,
  onBatchMutateLabels,
  onUpdateTopicLink,
  onUpdateCrossSheetLink,
  onUpdateNodeLink,
  onUpdateLocalPath,
  onOpenLink,
  onUpdateEquation,
  onUpdateTask,
  onUpdateAttachments,
}) => {
  const [noteDraft, setNoteDraft] = useState('');
  const [notePreviewMode, setNotePreviewMode] = useState(false);
  const [labelInput, setLabelInput] = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [webLinkDraft, setWebLinkDraft] = useState('');
  const [localPathDraft, setLocalPathDraft] = useState('');
  const [eqDraft, setEqDraft] = useState('');
  const [taskDraft, setTaskDraft] = useState<MindMapTask>({
    status: 'todo',
    progress: 0,
  });
  const [attName, setAttName] = useState('');
  const [attPath, setAttPath] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!popover || !node) return;
    if (popover.type === 'note') {
      setNoteDraft(node.note ?? '');
      setNotePreviewMode(false);
      requestAnimationFrame(() => textareaRef.current?.focus());
    } else if (popover.type === 'label') {
      setLabelInput('');
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (popover.type === 'topicLink') {
      setTopicFilter('');
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (popover.type === 'webLink') {
      setWebLinkDraft(node.link ?? '');
      setLocalPathDraft(node.localPath ?? '');
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    } else if (popover.type === 'equation') {
      setEqDraft(node.equation ?? '');
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (popover.type === 'task') {
      setTaskDraft(
        node.task ?? {
          status: 'todo',
          priority: 2,
          progress: 0,
        }
      );
    } else if (popover.type === 'attachment') {
      setAttName('');
      setAttPath('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [popover, node]);

  useEffect(() => {
    if (!popover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [popover, onClose]);

  const katexState = useMemo(() => {
    if (popover?.type !== 'equation' || !eqDraft.trim()) {
      return { html: '', error: '' };
    }
    try {
      const html = katex.renderToString(eqDraft, {
        throwOnError: true,
        displayMode: false,
      });
      return { html, error: '' };
    } catch (err) {
      return {
        html: '',
        error: err instanceof Error ? err.message : '公式语法错误',
      };
    }
  }, [popover?.type, eqDraft]);

  if (!popover || !node) return null;

  const titles: Record<MindMapPopoverKind['type'], string> = {
    note: '笔记',
    label: '标签',
    topicLink: '主题内链',
    webLink: '网页 / 路径链接',
    equation: '公式',
    task: '任务',
    attachment: '附件',
  };

  const labelTargets =
    popover.type === 'label' &&
    targetNodes &&
    targetNodes.length >= 2 &&
    targetNodes.some((n) => n.id === node.id)
      ? targetNodes
      : [node];
  const isBatchLabel = popover.type === 'label' && labelTargets.length >= 2;
  const labelTargetIds = labelTargets.map((n) => n.id);
  const labelEntries = summarizeBatchLabels(labelTargets);
  const labelStateMap = new Map(labelEntries.map((e) => [e.label, e.state]));
  const nodeLabels = node.labels ?? [];

  const toggleLabel = (lbl: string) => {
    if (isBatchLabel && onBatchMutateLabels) {
      onBatchMutateLabels(labelTargetIds, { kind: 'toggle', label: lbl });
      return;
    }
    if (nodeLabels.includes(lbl)) {
      onUpdateLabels(
        node.id,
        nodeLabels.filter((x) => x !== lbl)
      );
    } else {
      onUpdateLabels(node.id, [...nodeLabels, lbl]);
    }
  };

  const removeLabel = (lbl: string) => {
    if (isBatchLabel && onBatchMutateLabels) {
      onBatchMutateLabels(labelTargetIds, { kind: 'remove', label: lbl });
      return;
    }
    onUpdateLabels(
      node.id,
      nodeLabels.filter((x) => x !== lbl)
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px] select-none"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-modal vk-surface-modal overflow-hidden"
      >
        <div className="h-10 px-4 border-b border-border-default flex items-center justify-between bg-canvas-sidebar">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-ui font-semibold text-fg-primary">{titles[popover.type]}</span>
            <span className="text-ui-xs text-fg-muted truncate tabular-nums">
              · {isBatchLabel ? `已选 ${labelTargets.length} 主题` : node.title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-item text-fg-muted hover:text-fg-primary hover:bg-mist-hover"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 1. 笔记 (Notes - 支持 Markdown 富文本预览与源码编辑切换) */}
        {popover.type === 'note' && (
          <div data-note-body="true" className="p-3.5 flex flex-col gap-3 min-h-0 overflow-y-auto" data-testid="mindmap-note-popover">
            <div className="flex items-center justify-between text-ui-xs">
              <span className="text-slate-400">支持 Markdown 标题 / 列表 / 待办 / 代码块</span>
              <button
                type="button"
                data-testid="mindmap-note-preview-toggle"
                onClick={() => setNotePreviewMode((v) => !v)}
                className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                {notePreviewMode ? <Edit3 className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                <span>{notePreviewMode ? '编辑源码' : 'Markdown 预览'}</span>
              </button>
            </div>
            {notePreviewMode ? (
              <div
                data-testid="mindmap-note-markdown-preview"
                className="min-h-40 max-h-[50vh] overflow-y-auto resize-y p-3 rounded-lg bg-black/35 border border-white/10 text-xs text-slate-200 space-y-1.5 select-text"
              >
                {noteDraft.trim() ? (
                  parseMemoBlocks(noteDraft).map((block, bIdx) => {
                    const renderInline = (txt: string) =>
                      parseMemoInline(txt).map((tok, tIdx) => {
                        if (tok.type === 'bold') return <strong key={tIdx} className="font-semibold text-white">{tok.text}</strong>;
                        if (tok.type === 'italic') return <em key={tIdx} className="italic text-slate-200">{tok.text}</em>;
                        if (tok.type === 'strike') return <del key={tIdx} className="line-through text-slate-400">{tok.text}</del>;
                        if (tok.type === 'highlight') return <mark key={tIdx} className="px-0.5 rounded bg-amber-400/25 text-amber-200">{tok.text}</mark>;
                        if (tok.type === 'code') return <code key={tIdx} className="px-1 py-0.5 rounded bg-white/10 font-mono text-ui-xs text-sky-300">{tok.text}</code>;
                        if (tok.type === 'link') {
                          return (
                            <button
                              key={tIdx}
                              type="button"
                              onClick={() => onOpenLink?.(tok.href)}
                              className="text-sky-400 underline hover:text-sky-300"
                            >
                              {tok.label}
                            </button>
                          );
                        }
                        return <React.Fragment key={tIdx}>{tok.text}</React.Fragment>;
                      });
                    if (block.type === 'heading') {
                      return (
                        <div key={bIdx} className={block.level === 1 ? 'text-sm font-bold text-white' : 'text-xs font-semibold text-amber-200'}>
                          {renderInline(block.text)}
                        </div>
                      );
                    }
                    if (block.type === 'code') {
                      return (
                        <pre key={bIdx} className="p-2 rounded bg-black/50 border border-white/10 font-mono text-ui-xs text-emerald-300 overflow-x-auto">
                          {block.code}
                        </pre>
                      );
                    }
                    if (block.type === 'quote') {
                      return (
                        <blockquote key={bIdx} className="pl-2.5 border-l-2 border-amber-400/60 text-slate-300 italic">
                          {renderInline(block.lines.join('\n'))}
                        </blockquote>
                      );
                    }
                    if (block.type === 'divider') {
                      return <hr key={bIdx} className="border-white/10 my-1" />;
                    }
                    if (block.type === 'checkbox') {
                      return (
                        <div key={bIdx} className="flex items-start gap-1.5">
                          <span className={block.checked ? 'text-emerald-400' : 'text-slate-500'}>
                            {block.checked ? '☑' : '☐'}
                          </span>
                          <span className={block.checked ? 'line-through text-slate-400' : ''}>
                            {renderInline(block.text)}
                          </span>
                        </div>
                      );
                    }
                    if (block.type === 'bullet' || block.type === 'numbered') {
                      return (
                        <div key={bIdx} className="pl-2 flex items-start gap-1.5">
                          <span className="text-slate-400 shrink-0">
                            {block.type === 'numbered' ? `${block.order}.` : '•'}
                          </span>
                          <span>{renderInline(block.text)}</span>
                        </div>
                      );
                    }
                    return <p key={bIdx}>{renderInline(block.lines.join('\n'))}</p>;
                  })
                ) : (
                  <span className="text-slate-500">暂无笔记内容</span>
                )}
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                rows={Math.min(18, Math.max(7, noteDraft.split('\n').length))}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    onSaveNote(node.id, noteDraft);
                    onClose();
                  }
                }}
                placeholder="输入 Markdown 节点笔记（Ctrl+Enter 保存）"
                className="w-full max-h-[50vh] overflow-y-auto p-2.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60 resize-y select-text"
              />
            )}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  onSaveNote(node.id, '');
                  onClose();
                }}
                className="px-2.5 py-1 rounded text-ui-xs text-rose-300 hover:bg-rose-500/15 transition-colors"
              >
                清空
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveNote(node.id, noteDraft);
                  onClose();
                }}
                className="px-3 py-1 rounded text-ui-xs font-medium bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30"
              >
                保存
              </button>
            </div>
          </div>
        )}

        {/* 2. 标签 (Labels - 无 # 前缀，支持单选与多选三态批量增删) */}
        {popover.type === 'label' && (
          <div className="p-3.5 flex flex-col gap-3" data-testid="mindmap-label-popover">
            <div className="flex flex-wrap items-center gap-1.5 min-h-7">
              {labelEntries.length > 0 ? (
                labelEntries.map((entry) => {
                  const isPartial = entry.state === 'partial';
                  return (
                    <span
                      key={entry.label}
                      data-popover-label={entry.label}
                      data-label-state={entry.state}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-ui-xs border ${
                        isPartial
                          ? 'bg-sky-500/10 text-sky-200/90 border-sky-400/40 border-dashed'
                          : 'bg-sky-500/15 text-sky-200 border-sky-500/35'
                      }`}
                    >
                      <span>{entry.label}</span>
                      {isBatchLabel && isPartial && (
                        <span className="text-ui-2xs font-mono tabular-nums opacity-75">
                          {entry.count}/{labelTargets.length}
                        </span>
                      )}
                      <button
                        type="button"
                        title="删除标签"
                        onClick={() => removeLabel(entry.label)}
                        className="hover:text-rose-300 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })
              ) : (
                <span className="text-ui-xs text-slate-500">暂无标签，输入名称或从下方点选添加</span>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parts = labelInput
                  .split(/[,，]/)
                  .map((s) => s.trim().replace(/^#+/, ''))
                  .filter(Boolean);
                if (parts.length === 0) return;
                if (isBatchLabel && onBatchMutateLabels) {
                  onBatchMutateLabels(labelTargetIds, { kind: 'add', labels: parts });
                } else {
                  const merged = [...nodeLabels];
                  for (const p of parts) {
                    if (!merged.includes(p)) merged.push(p);
                  }
                  onUpdateLabels(node.id, merged);
                }
                setLabelInput('');
              }}
              className="flex gap-1.5"
            >
              <input
                ref={inputRef}
                data-testid="label-popover-input"
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="输入标签名（逗号分隔）"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60 select-text"
              />
              <button
                type="submit"
                data-testid="label-popover-submit"
                className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>添加</span>
              </button>
            </form>
            {allLabels.length > 0 && (
              <div className="pt-2 border-t border-white/10 flex flex-col gap-1.5">
                <span className="text-ui-2xs text-slate-400">已有标签</span>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {allLabels.map((lbl) => {
                    const state = labelStateMap.get(lbl) ?? 'none';
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => toggleLabel(lbl)}
                        className={`px-2 py-0.5 rounded-full text-ui-xs border transition-colors cursor-pointer ${
                          state === 'all'
                            ? 'bg-sky-500/25 border-sky-400/70 text-sky-200'
                            : state === 'partial'
                              ? 'bg-sky-500/10 border-sky-400/40 border-dashed text-sky-200'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {labelEntries.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (isBatchLabel && onBatchMutateLabels) {
                      onBatchMutateLabels(labelTargetIds, { kind: 'clear' });
                    } else {
                      onUpdateLabels(node.id, []);
                    }
                  }}
                  className="px-2.5 py-1 rounded text-ui-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                >
                  {isBatchLabel ? '清空已选标签' : '清空当前标签'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3. 主题内链 (Topic Link) */}
        {popover.type === 'topicLink' && (
          <div className="p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center gap-1.5">
              <input
                ref={inputRef}
                type="text"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                placeholder="筛选目标节点"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60 select-text"
              />
              {node.topicLinkId && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTopicLink(node.id, undefined);
                    onClose();
                  }}
                  title="移除内链"
                  className="px-2 py-1.5 rounded-lg text-ui-xs text-rose-300 border border-rose-500/30 hover:bg-rose-500/15 flex items-center gap-1"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>解绑</span>
                </button>
              )}
            </div>
            <div className="max-h-56 overflow-y-auto flex flex-col gap-1 pr-1">
              {allNodes
                .filter(
                  (item) =>
                    item.id !== node.id &&
                    (!topicFilter.trim() ||
                      item.title.toLowerCase().includes(topicFilter.trim().toLowerCase()))
                )
                .map((item) => {
                  const active = node.topicLinkId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onUpdateTopicLink(node.id, item.id);
                        onClose();
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between border transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                          : 'bg-white/[0.03] border-white/5 text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <Link2 className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                        <span className="truncate">{item.title}</span>
                      </span>
                      <span className="text-ui-2xs font-mono text-slate-500 shrink-0 ml-2">
                        {item.scopeLabel}
                      </span>
                    </button>
                  );
                })}
            </div>
            {allSheets.length > 1 && onUpdateCrossSheetLink && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-ui-2xs text-slate-400 flex items-center gap-1">
                    <Layers className="w-3 h-3 text-amber-400" />
                    <span>跨画布直跳 (Cross-Sheet Link)</span>
                  </span>
                  {node.crossSheetLink && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCrossSheetLink(node.id, undefined);
                        onClose();
                      }}
                      className="text-ui-2xs text-rose-300 hover:underline"
                    >
                      解绑跨画布
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {allSheets
                    .filter((s) => s.id !== activeSheetId)
                    .map((s) => {
                      const active = node.crossSheetLink?.sheetId === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            onUpdateCrossSheetLink(node.id, {
                              sheetId: s.id,
                              nodeId: s.root.id,
                            });
                            onClose();
                          }}
                          className={`px-2 py-1 rounded-md text-ui-xs border transition-colors ${
                            active
                              ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          ↗ {s.title}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3.5 网页 / 本地文件目录链接 (Web & Native Local Link) */}
        {popover.type === 'webLink' && (
          <div className="p-3.5 flex flex-col gap-3" data-testid="mindmap-weblink-popover">
            <div className="space-y-1">
              <label className="text-ui-2xs text-slate-400">网页链接 (HTTPS / URL)</label>
              <input
                ref={inputRef}
                type="text"
                value={webLinkDraft}
                onChange={(e) => setWebLinkDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onUpdateNodeLink?.(node.id, webLinkDraft.trim());
                    onUpdateLocalPath?.(node.id, localPathDraft.trim());
                    onClose();
                  }
                }}
                placeholder="https://example.com"
                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60 select-text"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-ui-2xs text-slate-400 flex items-center gap-1">
                  <FolderOpen className="w-3 h-3 text-emerald-400" />
                  <span>本地文件 / 目录直链 (原生调用打开)</span>
                </label>
                <button
                  type="button"
                  onClick={async () => {
                    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
                    try {
                      const { invoke } = await import('@tauri-apps/api/core');
                      const picked = await invoke<string | null>('pick_launcher_file');
                      if (picked) setLocalPathDraft(picked);
                    } catch {
                      // user cancelled or unavailable
                    }
                  }}
                  className="text-ui-2xs text-emerald-300 hover:underline cursor-pointer"
                >
                  选择本地文件...
                </button>
              </div>
              <input
                type="text"
                value={localPathDraft}
                onChange={(e) => setLocalPathDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onUpdateNodeLink?.(node.id, webLinkDraft.trim());
                    onUpdateLocalPath?.(node.id, localPathDraft.trim());
                    onClose();
                  }
                }}
                placeholder="例如 D:\Projects\Spec.pdf 或目录路径"
                className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-400/60 select-text"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateNodeLink?.(node.id, '');
                    onUpdateLocalPath?.(node.id, '');
                    onClose();
                  }}
                  className="px-2.5 py-1 rounded text-ui-xs text-rose-300 hover:bg-rose-500/15"
                >
                  全部清除
                </button>
                {(localPathDraft.trim() || webLinkDraft.trim()) && (
                  <button
                    type="button"
                    onClick={() => onOpenLink?.(localPathDraft.trim() || webLinkDraft.trim())}
                    className="px-2.5 py-1 rounded text-ui-xs text-slate-300 border border-white/15 hover:bg-white/10"
                  >
                    打开测试
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  onUpdateNodeLink?.(node.id, webLinkDraft.trim());
                  onUpdateLocalPath?.(node.id, localPathDraft.trim());
                  onClose();
                }}
                className="px-3 py-1 rounded text-ui-xs font-medium bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30"
              >
                保存
              </button>
            </div>
          </div>
        )}

        {/* 4. LaTeX 公式 (Equation - 带快捷符号条与语法报错反馈) */}
        {popover.type === 'equation' && (
          <div className="p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap gap-1">
              {EQ_SNIPPETS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() =>
                    setEqDraft((prev) => (prev ? `${prev} ${s.tex}` : s.tex))
                  }
                  className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-sky-500/20 border border-white/10 text-ui-2xs text-slate-300"
                >
                  {s.label}
                </button>
              ))}
            </div>
            <input
              ref={inputRef}
              type="text"
              value={eqDraft}
              onChange={(e) => setEqDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onUpdateEquation(node.id, eqDraft.trim() || undefined);
                  onClose();
                }
              }}
              placeholder="例如: E = mc^2 或 \frac{a}{b}"
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400/60 select-text"
            />
            <div className="min-h-11 px-3 py-2 rounded-lg bg-black/30 border border-white/10 flex items-center justify-center text-slate-100 overflow-x-auto">
              {katexState.html ? (
                <div dangerouslySetInnerHTML={{ __html: katexState.html }} />
              ) : katexState.error ? (
                <span className="text-ui-xs text-rose-300 truncate">{katexState.error}</span>
              ) : (
                <span className="text-ui-xs text-slate-500">公式预览</span>
              )}
            </div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  onUpdateEquation(node.id, undefined);
                  onClose();
                }}
                className="px-2.5 py-1 rounded text-ui-xs text-rose-300 hover:bg-rose-500/15"
              >
                清除
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateEquation(node.id, eqDraft.trim() || undefined);
                  onClose();
                }}
                className="px-3 py-1 rounded text-ui-xs font-medium bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30"
              >
                应用
              </button>
            </div>
          </div>
        )}

        {/* 5. 任务详情 (Task) */}
        {popover.type === 'task' && (
          <div className="p-3.5 flex flex-col gap-3 text-xs">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'todo', label: '待办' },
                  { id: 'doing', label: '进行中' },
                  { id: 'done', label: '已完成' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    setTaskDraft((prev) => ({
                      ...prev,
                      status: st.id,
                      progress: st.id === 'done' ? 100 : prev.progress ?? 0,
                    }))
                  }
                  className={`py-1.5 rounded border text-ui-xs ${
                    taskDraft.status === st.id
                      ? 'bg-sky-500/20 border-sky-500/60 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-ui-xs text-slate-400 w-12 shrink-0">优先级</span>
              <div className="flex gap-1 flex-1">
                {([1, 2, 3, 4, 5, 6, 7] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setTaskDraft((prev) => ({
                        ...prev,
                        priority: prev.priority === p ? undefined : p,
                      }))
                    }
                    className={`flex-1 py-1 rounded text-ui-2xs font-mono border ${
                      taskDraft.priority === p
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-ui-xs text-slate-400 w-12 shrink-0">进度</span>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={taskDraft.progress ?? 0}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setTaskDraft((prev) => ({
                    ...prev,
                    progress: val,
                    status: val === 100 ? 'done' : val > 0 ? 'doing' : 'todo',
                  }));
                }}
                className="flex-1 accent-sky-500"
              />
              <span className="text-ui-xs font-mono text-slate-300 w-9 text-right">
                {taskDraft.progress ?? 0}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-ui-2xs text-slate-500">开始日期</span>
                <input
                  type="date"
                  value={taskDraft.startDate ?? ''}
                  onChange={(e) =>
                    setTaskDraft((prev) => ({ ...prev, startDate: e.target.value || undefined }))
                  }
                  className="px-2 py-1 rounded bg-black/40 border border-white/10 text-ui-xs text-slate-200"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-ui-2xs text-slate-500">截止日期</span>
                <input
                  type="date"
                  value={taskDraft.endDate ?? ''}
                  onChange={(e) =>
                    setTaskDraft((prev) => ({ ...prev, endDate: e.target.value || undefined }))
                  }
                  className="px-2 py-1 rounded bg-black/40 border border-white/10 text-ui-xs text-slate-200"
                />
              </label>
            </div>

            <input
              type="text"
              value={taskDraft.assignee ?? ''}
              onChange={(e) =>
                setTaskDraft((prev) => ({ ...prev, assignee: e.target.value || undefined }))
              }
              placeholder="负责人"
              className="px-2.5 py-1.5 rounded bg-black/40 border border-white/10 text-ui-xs text-slate-100 placeholder:text-slate-600 select-text"
            />

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  onUpdateTask(node.id, undefined);
                  onClose();
                }}
                className="px-2.5 py-1 rounded text-ui-xs text-rose-300 hover:bg-rose-500/15"
              >
                移除任务
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateTask(node.id, taskDraft);
                  onClose();
                }}
                className="px-3 py-1 rounded text-ui-xs font-medium bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30"
              >
                保存
              </button>
            </div>
          </div>
        )}

        {/* 6. 附件 (Attachments) */}
        {popover.type === 'attachment' && (
          <div className="p-3.5 flex flex-col gap-2.5 text-xs">
            <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
              {(node.attachments ?? []).map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded bg-white/[0.04] border border-white/10"
                >
                  <div className="min-w-0">
                    <div className="text-slate-200 truncate">{att.name}</div>
                    <div className="text-ui-2xs font-mono text-slate-500 truncate">
                      {att.pathOrUrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAttachments(
                        node.id,
                        (node.attachments ?? []).filter((x) => x.id !== att.id)
                      )
                    }
                    className="p-1 text-slate-500 hover:text-rose-300 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <input
              ref={inputRef}
              type="text"
              value={attPath}
              onChange={(e) => setAttPath(e.target.value)}
              placeholder="本地文件路径或 URL"
              className="px-2.5 py-1.5 rounded bg-black/40 border border-white/10 text-ui-xs font-mono text-slate-100 placeholder:text-slate-600 select-text"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={attName}
                onChange={(e) => setAttName(e.target.value)}
                placeholder="显示名称（可选）"
                className="flex-1 px-2.5 py-1.5 rounded bg-black/40 border border-white/10 text-ui-xs text-slate-100 placeholder:text-slate-600 select-text"
              />
              <button
                type="button"
                onClick={() => {
                  const p = attPath.trim();
                  if (!p) return;
                  const fallbackName = p.split(/[\\/]/).pop() || p;
                  onUpdateAttachments(node.id, [
                    ...(node.attachments ?? []),
                    {
                      id: `att-${Date.now()}`,
                      name: attName.trim() || fallbackName,
                      pathOrUrl: p,
                    },
                  ]);
                  setAttName('');
                  setAttPath('');
                }}
                className="px-3 py-1.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 hover:bg-sky-500/30 text-ui-xs"
              >
                添加
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
