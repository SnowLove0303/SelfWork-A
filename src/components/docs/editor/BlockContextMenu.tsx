import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BlockType } from '../../../types/docs.ts';
import { DOC_TEMPLATES, DocTemplateDefinition } from '../../../services/docTemplates.ts';
import { DOCS_AI_QUICK_ACTIONS } from '../ai/docsAiCatalog.ts';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code as CodeIcon,
  Eraser,
  Copy,
  Scissors,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Type,
  CheckSquare,
  List,
  ListOrdered,
  Quote,
  MessageSquare,
  ChevronRight,
  Link,
  Sparkles,
} from 'lucide-react';

export interface BlockContextMenuProps {
  position: { x: number; y: number };
  hasSelection: boolean;
  selectedText: string;
  currentBlockType: BlockType;
  onApplyFormat: (format: 'bold' | 'italic' | 'strike' | 'underline' | 'code' | 'clear' | 'link' | 'highlight') => void;
  onApplyColor?: (color: string) => void;
  onApplyHighlight?: (highlight: string) => void;
  onApplyLink?: (url: string) => void;
  onTurnInto: (type: BlockType) => void;
  onSelectTemplate?: (template: DocTemplateDefinition) => void;
  onCopy: () => void;
  onCut: () => void;
  onAiAction?: (actionId?: string) => void;
  onClose: () => void;
}

export const BlockContextMenu: React.FC<BlockContextMenuProps> = ({
  position,
  hasSelection,
  onApplyFormat,
  onApplyLink,
  onApplyHighlight,
  onTurnInto,
  onSelectTemplate,
  onCopy,
  onCut,
  onAiAction,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [stylePos, setStylePos] = useState({ top: position.y, left: position.x });

  // 二级子弹窗状态（互斥：标题层级 / 文档模板）
  const [activeSubmenu, setActiveSubmenu] = useState<'heading' | 'template' | null>(null);
  const [submenuTick, setSubmenuTick] = useState(0);
  const [submenuPos, setSubmenuPos] = useState({ top: 0, left: 0 });
  const submenuAnchorRectRef = useRef<DOMRect | null>(null);
  const closeSubmenuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 高亮色板内联展开状态
  const [highlightPaletteOpen, setHighlightPaletteOpen] = useState(false);
  // 链接输入框内联展开状态
  const [linkInputOpen, setLinkInputOpen] = useState(false);
  const linkInputOpenRef = useRef(linkInputOpen);
  linkInputOpenRef.current = linkInputOpen;
  const [linkUrl, setLinkUrl] = useState('');
  const linkInputRef = useRef<HTMLInputElement>(null);

  const HIGHLIGHT_COLORS = [
    { color: '#FFD93D40', label: '黄' },
    { color: '#FF6B6B40', label: '红' },
    { color: '#6BCB7740', label: '绿' },
    { color: '#4F87FF40', label: '蓝' },
    { color: '#C77DFF40', label: '紫' },
    { color: '#FF9A3C40', label: '橙' },
  ];

  // 1. 视窗碰撞检测自适应防溢出算法 (主菜单实测尺寸)
  const posX = position.x;
  const posY = position.y;
  const hasTemplateEntry = Boolean(onSelectTemplate);
  useLayoutEffect(() => {
    const padding = 12;
    const menuWidth = menuRef.current?.offsetWidth || 260;
    const menuHeight = menuRef.current?.offsetHeight || 360;

    let left = posX;
    let top = posY;

    if (left + menuWidth > window.innerWidth - padding) {
      left = Math.max(padding, window.innerWidth - menuWidth - padding);
    }
    if (top + menuHeight > window.innerHeight - padding) {
      top = Math.max(padding, window.innerHeight - menuHeight - padding);
    }
    setStylePos({ top: Math.max(padding, top), left: Math.max(padding, left) });
  }, [posX, posY, hasSelection, hasTemplateEntry, highlightPaletteOpen, linkInputOpen]);

  // 2. 点击外部、外部右键、窗口缩放/滚动与 Esc 键自动关闭（捕获阶段拦截 Esc，防止透传至外层导图画布）
  useEffect(() => {
    const isInsideMenus = (target: EventTarget | null) => {
      const node = target as Node | null;
      if (!node) return false;
      return Boolean(
        (menuRef.current && menuRef.current.contains(node)) ||
        (submenuRef.current && submenuRef.current.contains(node))
      );
    };
    const handleOutsideEvent = (e: MouseEvent) => {
      if (!isInsideMenus(e.target)) {
        onCloseRef.current();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (linkInputOpenRef.current) {
          setLinkInputOpen(false);
          setLinkUrl('');
          return;
        }
        onCloseRef.current();
      }
    };
    const handleResize = () => onCloseRef.current();
    const handleScroll = (e: Event) => {
      if (isInsideMenus(e.target)) return;
      onCloseRef.current();
    };

    document.addEventListener('mousedown', handleOutsideEvent, true);
    document.addEventListener('contextmenu', handleOutsideEvent, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideEvent, true);
      document.removeEventListener('contextmenu', handleOutsideEvent, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, true);
      if (closeSubmenuTimerRef.current) clearTimeout(closeSubmenuTimerRef.current);
    };
  }, []);

  // 打开二级子菜单并缓存触发锚点，实际宽高由 useLayoutEffect 测量防溢出
  const handleOpenSubmenu = (kind: 'heading' | 'template', e: React.MouseEvent<HTMLButtonElement>) => {
    if (closeSubmenuTimerRef.current) {
      clearTimeout(closeSubmenuTimerRef.current);
      closeSubmenuTimerRef.current = null;
    }
    submenuAnchorRectRef.current = e.currentTarget.getBoundingClientRect();
    setActiveSubmenu(kind);
    setSubmenuTick((t) => t + 1);
  };

  useLayoutEffect(() => {
    if (!activeSubmenu) return;
    const rect = submenuAnchorRectRef.current;
    const el = submenuRef.current;
    if (!rect || !el) return;
    const padding = 12;
    const submenuWidth = el.offsetWidth;
    const submenuHeight = el.offsetHeight;

    let left = rect.right + 4;
    let top = rect.top - 4;
    if (left + submenuWidth > window.innerWidth - padding) {
      left = Math.max(padding, rect.left - submenuWidth - 4);
    }
    if (top + submenuHeight > window.innerHeight - padding) {
      top = Math.max(padding, window.innerHeight - submenuHeight - padding);
    }
    setSubmenuPos({ top: Math.max(padding, top), left: Math.max(padding, left) });
  }, [activeSubmenu, submenuTick]);

  const handleScheduleCloseSubmenu = () => {
    if (closeSubmenuTimerRef.current) clearTimeout(closeSubmenuTimerRef.current);
    closeSubmenuTimerRef.current = setTimeout(() => {
      setActiveSubmenu(null);
    }, 150);
  };

  const handleCancelCloseSubmenu = () => {
    if (closeSubmenuTimerRef.current) {
      clearTimeout(closeSubmenuTimerRef.current);
      closeSubmenuTimerRef.current = null;
    }
  };

  const handleSelectHeading = (type: 'h1' | 'h2' | 'h3') => {
    onTurnInto(type);
    setActiveSubmenu(null);
    onClose();
  };

  // 自动聚焦链接输入框
  useEffect(() => {
    if (linkInputOpen) {
      setTimeout(() => linkInputRef.current?.focus(), 20);
    }
  }, [linkInputOpen]);

  const handleLinkConfirm = () => {
    const url = linkUrl.trim();
    if (url && onApplyLink) {
      const finalUrl = url.startsWith('http') ? url : `https://${url}`;
      onApplyLink(finalUrl);
    }
    setLinkInputOpen(false);
    setLinkUrl('');
    onClose();
  };

  // 使用 React Portal 直接注入 document.body，彻底逃脱任何父容器的 backdrop-filter 与 overflow 裁剪
  return createPortal(
    <>
      <div
        ref={menuRef}
        data-testid="block-context-menu"
        data-synergy-scope="doc-context-menu"
        style={{
          position: 'fixed',
          top: `${stylePos.top}px`,
          left: `${stylePos.left}px`,
          zIndex: 999999,
        }}
        onContextMenu={(e) => e.preventDefault()}
        className="w-64 bg-canvas-code/95 backdrop-blur-2xl border border-white/20 rounded-2xl shadow-2xl p-2 text-slate-200 select-none animate-in fade-in zoom-in-95 duration-100 space-y-2 pointer-events-auto"
      >
        {/* 1. 行内排版工具行 */}
        <div>
          <div className="text-ui-2xs uppercase font-mono tracking-wider text-slate-500 mb-1 px-1">
            {hasSelection ? '选区排版格式' : '快捷排版'}
          </div>
          <div className="flex items-center gap-0.5 bg-white/[0.03] p-1 rounded-xl border border-white/5">
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onApplyFormat('bold')}
              className="flex-1 py-1 px-1 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="加粗 (Ctrl+B)"
            >
              <Bold size={13} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onApplyFormat('italic')}
              className="flex-1 py-1 px-1 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="斜体 (Ctrl+I)"
            >
              <Italic size={13} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onApplyFormat('underline')}
              className="flex-1 py-1 px-1 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="下划线 (Ctrl+U)"
            >
              <Underline size={13} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onApplyFormat('strike')}
              className="flex-1 py-1 px-1 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="删除线"
            >
              <Strikethrough size={13} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onApplyFormat('code')}
              className="flex-1 py-1 px-1 flex items-center justify-center rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
              title="行内代码"
            >
              <CodeIcon size={13} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setHighlightPaletteOpen(false);
                setLinkInputOpen((prev) => !prev);
              }}
              className={`flex-1 py-1 px-1 flex items-center justify-center rounded-lg transition-colors ${
                linkInputOpen
                  ? 'bg-sky-500/30 text-sky-200'
                  : 'hover:bg-sky-500/20 text-slate-300 hover:text-sky-300'
              }`}
              title="插入链接"
            >
              <Link size={13} />
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setLinkInputOpen(false);
                setHighlightPaletteOpen((prev) => !prev);
              }}
              className={`flex-1 py-1 px-1 flex items-center justify-center rounded-lg transition-colors relative ${
                highlightPaletteOpen
                  ? 'bg-yellow-500/30 text-yellow-200'
                  : 'hover:bg-yellow-500/20 text-yellow-300 hover:text-yellow-200'
              }`}
              title="文字高亮"
            >
              <span className="text-ui-sm font-bold leading-none">A</span>
              <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-2.5 h-0.5 rounded-full bg-yellow-400" />
            </button>
            <div className="w-px h-3.5 bg-white/10 mx-0.5" />
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onApplyFormat('clear')}
              className="flex-1 py-1 px-1 flex items-center justify-center rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 transition-colors"
              title="清除格式"
            >
              <Eraser size={13} />
            </button>
          </div>

          {linkInputOpen && (
            <div className="mt-1 flex items-center gap-1 bg-white/[0.05] p-1 rounded-lg border border-white/10 animate-in fade-in duration-100">
              <input
                ref={linkInputRef}
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLinkConfirm();
                  }
                }}
                placeholder="https://..."
                className="flex-1 bg-transparent border-0 px-1 py-0.5 text-xs text-white placeholder-slate-500 outline-none"
              />
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleLinkConfirm}
                className="px-2 py-0.5 rounded bg-sky-500/30 hover:bg-sky-500/50 text-sky-200 text-xs transition-colors shrink-0"
              >
                确认
              </button>
            </div>
          )}

          {highlightPaletteOpen && (
            <div className="mt-1 flex items-center justify-between gap-1 bg-white/[0.05] p-1.5 rounded-lg border border-white/10 animate-in fade-in duration-100">
              {HIGHLIGHT_COLORS.map(({ color, label }) => (
                <button
                  key={color}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onApplyHighlight?.(color);
                    setHighlightPaletteOpen(false);
                    onClose();
                  }}
                  title={label}
                  className="w-5 h-5 rounded-md border border-white/20 hover:scale-110 transition-transform"
                  style={{ backgroundColor: color }}
                />
              ))}
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onApplyHighlight?.('');
                  setHighlightPaletteOpen(false);
                  onClose();
                }}
                title="清除高亮"
                className="w-5 h-5 rounded-md border border-white/20 hover:scale-110 transition-transform bg-transparent flex items-center justify-center text-slate-400 text-ui-2xs"
              >
                ✕
              </button>
            </div>
          )}
        </div>

        {/* 1.5 AI 助手快捷入口（选区动作 / 文档动作） */}
        {onAiAction && (
          <div className="pt-1 border-t border-white/5">
            <div className="flex items-center justify-between gap-2 mb-1 px-1">
              <div className="text-ui-2xs uppercase font-mono tracking-wider text-slate-500">
                AI 助手
              </div>
              <button
                type="button"
                data-testid="block-ctx-ai-open"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onAiAction()}
                className="flex items-center gap-1 text-ui-2xs text-sky-300 hover:text-sky-200 transition-colors cursor-pointer"
              >
                <Sparkles size={11} />
                <span>打开</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {DOCS_AI_QUICK_ACTIONS.filter((action) =>
                hasSelection ? action.group === 'selection' : action.group === 'document'
              ).map((action) => (
                <button
                  key={action.id}
                  type="button"
                  data-testid={`block-ctx-ai-${action.id}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onAiAction(action.id)}
                  className="px-2 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/15 text-ui-xs text-sky-200 transition-colors cursor-pointer"
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 2. 块级转换 (Turn into...) 包含标题二级子弹窗聚合 */}
        <div className="pt-1 border-t border-white/5">
          <div className="text-ui-2xs uppercase font-mono tracking-wider text-slate-500 mb-1 px-1">
            转换为... (Turn into)
          </div>
          <div className="space-y-0.5 pr-0.5">
            {/* 普通正文 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onTurnInto('p')}
              onMouseEnter={() => setActiveSubmenu(null)}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <Type size={13} className="text-slate-400" />
              <span>普通正文</span>
            </button>

            {/* 标题聚合项 (二级子弹窗入口) */}
            <button
              onMouseEnter={(e) => handleOpenSubmenu('heading', e)}
              onMouseLeave={handleScheduleCloseSubmenu}
              onClick={(e) => handleOpenSubmenu('heading', e)}
              className={`w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                activeSubmenu === 'heading'
                  ? 'bg-sky-500/20 text-sky-200'
                  : 'hover:bg-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <Heading size={13} className="text-sky-400" />
                <span>标题 (Headings)</span>
              </div>
              <ChevronRight size={13} className="text-slate-500 group-hover:text-slate-300" />
            </button>

            {/* 待办清单 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onTurnInto('todo')}
              onMouseEnter={() => setActiveSubmenu(null)}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <CheckSquare size={13} className="text-purple-400" />
              <span>待办清单 (To-do)</span>
            </button>

            {/* 项目符号 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onTurnInto('bullet')}
              onMouseEnter={() => setActiveSubmenu(null)}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <List size={13} className="text-cyan-400" />
              <span>项目符号 (Bullet)</span>
            </button>

            {/* 有序列表 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onTurnInto('numbered')}
              onMouseEnter={() => setActiveSubmenu(null)}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <ListOrdered size={13} className="text-blue-400" />
              <span>有序列表 (Numbered)</span>
            </button>

            {/* 提示框 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onTurnInto('callout')}
              onMouseEnter={() => setActiveSubmenu(null)}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <MessageSquare size={13} className="text-violet-400" />
              <span>提示框 (Callout)</span>
            </button>

            {/* 引用区块 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onTurnInto('quote')}
              onMouseEnter={() => setActiveSubmenu(null)}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <Quote size={13} className="text-yellow-400" />
              <span>引用区块 (Quote)</span>
            </button>

            {/* 代码块 */}
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onTurnInto('code')}
              onMouseEnter={() => setActiveSubmenu(null)}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <CodeIcon size={13} className="text-rose-400" />
              <span>技术代码块 (Code)</span>
            </button>
          </div>
        </div>

        {/* 2.5 载入文档模板 (二级子弹窗入口) */}
        {onSelectTemplate && (
          <div className="pt-1 border-t border-white/5">
            <button
              type="button"
              data-testid="block-ctx-templates-trigger"
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={(e) => handleOpenSubmenu('template', e)}
              onMouseLeave={handleScheduleCloseSubmenu}
              onClick={(e) => handleOpenSubmenu('template', e)}
              className={`w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                activeSubmenu === 'template'
                  ? 'bg-sky-500/20 text-sky-200'
                  : 'hover:bg-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                <Sparkles size={13} className="text-sky-400" />
                <span>载入文档模板</span>
              </div>
              <ChevronRight size={13} className="text-slate-500" />
            </button>
          </div>
        )}

        {/* 3. 剪贴板动作 */}
        {hasSelection && (
          <div className="pt-1 border-t border-white/5 flex items-center gap-1 text-ui-xs text-slate-400">
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={onCopy}
              className="flex-1 py-1 px-2 rounded-lg hover:bg-white/10 flex items-center justify-center gap-1.5 hover:text-white transition-colors"
              title="复制选中文本"
            >
              <Copy size={12} />
              <span>复制</span>
            </button>
            <button
              onMouseDown={(e) => e.preventDefault()}
              onClick={onCut}
              className="flex-1 py-1 px-2 rounded-lg hover:bg-white/10 flex items-center justify-center gap-1.5 hover:text-white transition-colors"
              title="剪切选中文本"
            >
              <Scissors size={12} />
              <span>剪切</span>
            </button>
          </div>
        )}
      </div>

      {/* 4. 标题二级子弹窗 (Headings Submenu) */}
      {activeSubmenu === 'heading' && (
        <div
          ref={submenuRef}
          data-testid="block-ctx-headings-submenu"
          data-synergy-scope="doc-context-menu"
          style={{
            position: 'fixed',
            top: `${submenuPos.top}px`,
            left: `${submenuPos.left}px`,
            zIndex: 1000000,
          }}
          onMouseEnter={handleCancelCloseSubmenu}
          onMouseLeave={handleScheduleCloseSubmenu}
          onContextMenu={(e) => e.preventDefault()}
          className="w-48 max-h-[calc(100vh-24px)] overflow-y-auto bg-canvas-code/95 backdrop-blur-2xl border border-white/20 rounded-xl shadow-2xl p-1.5 text-slate-200 select-none animate-in fade-in zoom-in-95 duration-75 space-y-0.5 pointer-events-auto"
        >
          <div className="text-ui-2xs uppercase font-mono tracking-wider text-slate-500 px-2 py-0.5">
            选择标题层级
          </div>
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleSelectHeading('h1')}
            className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-white/10 text-slate-300 hover:text-white transition-colors group"
          >
            <div className="flex items-center gap-2">
              <Heading1 size={13} className="text-sky-400" />
              <span className="font-semibold text-white">一级标题</span>
            </div>
            <span className="text-ui-2xs text-slate-500 font-mono">H1</span>
          </button>
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleSelectHeading('h2')}
            className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-white/10 text-slate-300 hover:text-white transition-colors group"
          >
            <div className="flex items-center gap-2">
              <Heading2 size={13} className="text-emerald-400" />
              <span className="font-medium text-slate-200">二级小节</span>
            </div>
            <span className="text-ui-2xs text-slate-500 font-mono">H2</span>
          </button>
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleSelectHeading('h3')}
            className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between hover:bg-white/10 text-slate-300 hover:text-white transition-colors group"
          >
            <div className="flex items-center gap-2">
              <Heading3 size={13} className="text-amber-400" />
              <span className="text-slate-300">三级重点</span>
            </div>
            <span className="text-ui-2xs text-slate-500 font-mono">H3</span>
          </button>
        </div>
      )}

      {/* 5. 文档模板二级子弹窗 (Templates Submenu) */}
      {activeSubmenu === 'template' && onSelectTemplate && (
        <div
          ref={submenuRef}
          data-testid="block-ctx-templates-submenu"
          data-synergy-scope="doc-context-menu"
          role="menu"
          aria-label="载入文档模板"
          style={{
            position: 'fixed',
            top: `${submenuPos.top}px`,
            left: `${submenuPos.left}px`,
            zIndex: 1000000,
          }}
          onMouseEnter={handleCancelCloseSubmenu}
          onMouseLeave={handleScheduleCloseSubmenu}
          onContextMenu={(e) => e.preventDefault()}
          className="w-64 max-h-[calc(100vh-24px)] overflow-y-auto bg-canvas-code/95 backdrop-blur-2xl border border-white/20 rounded-xl shadow-2xl p-1.5 text-slate-200 select-none animate-in fade-in zoom-in-95 duration-75 space-y-0.5 pointer-events-auto"
        >
          <div className="text-ui-2xs uppercase font-mono tracking-wider text-slate-500 px-2 py-0.5">
            选择文档模板
          </div>
          {DOC_TEMPLATES.map((tmpl) => (
            <button
              key={tmpl.id}
              type="button"
              role="menuitem"
              data-doc-template-option={tmpl.id}
              title={tmpl.description}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSelectTemplate(tmpl);
                setActiveSubmenu(null);
                onClose();
              }}
              className="w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm leading-none shrink-0">{tmpl.icon}</span>
                <span className="truncate">{tmpl.name}</span>
              </div>
              <span className="text-ui-2xs px-1.5 py-0.5 rounded bg-white/5 text-slate-400 font-mono shrink-0">
                {tmpl.category}
              </span>
            </button>
          ))}
        </div>
      )}
    </>,
    document.body
  );
};
