import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  Upload,
  FileText,
  Code2,
  Image as ImageIcon,
  FolderOpen,
} from 'lucide-react';
import { MindMapBranchStyle, MindMapNode } from '../../types/mindmap.ts';
import {
  calculateFullDocumentLayout,
} from './layout.ts';

interface MindMapIOModalProps {
  isOpen: boolean;
  mode: 'import' | 'export';
  root: MindMapNode;
  documentTitle?: string;
  layoutDirection?: 'right' | 'both';
  branchStyle?: MindMapBranchStyle;
  rainbowBranch?: boolean;
  branchColor?: string;
  onClose: () => void;
  onImportTree: (imported: MindMapNode) => void;
}

type IOFormatTab = 'markdown' | 'json' | 'svg';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildMindMapSvgString(
  root: MindMapNode,
  options: {
    layoutDirection: 'right' | 'both';
    branchStyle: MindMapBranchStyle;
    rainbowBranch: boolean;
    branchColor: string;
  }
): { svg: string; width: number; height: number } {
  const result = calculateFullDocumentLayout({
    root,
    layout: options.layoutDirection,
    branchStyle: options.branchStyle,
    rainbowBranch: options.rainbowBranch,
  });

  const padding = 48;
  const { minX, minY, width: bW, height: bH } = result.bounds;
  const svgW = Math.max(320, Math.ceil(bW + padding * 2));
  const svgH = Math.max(200, Math.ceil(bH + padding * 2));
  const offsetX = padding - minX;
  const offsetY = padding - minY;

  const boundariesSvg = (result.boundaries ?? [])
    .map((b) => {
      const stroke = b.boundary.borderColor || '#38BDF8';
      const fill = b.boundary.background || 'rgba(56,189,248,0.08)';
      const dash = b.boundary.dashed === false ? '' : 'stroke-dasharray="6 4"';
      return `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="12" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.6" ${dash} />`;
    })
    .join('\n    ');

  const connSvg = result.connections
    .map((c) => {
      const stroke = options.rainbowBranch
        ? (c.color ?? '#4F87FF')
        : (options.branchColor || '#4F87FF');
      return `<path d="${c.path}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="2" stroke-linecap="round" />`;
    })
    .join('\n    ');

  const summariesSvg = (result.summaries ?? [])
    .map(
      (s) =>
        `<path d="${s.bracketPath}" fill="none" stroke="${escapeXml(s.summary.borderColor || '#38BDF8')}" stroke-width="2" stroke-linecap="round" />`
    )
    .join('\n    ');

  const nodesSvg = result.layouts
    .map((l) => {
      const st = l.node.style ?? {};
      const isRoot = l.depth === 0;
      const isMain = l.depth === 1;
      const fill =
        st.background && st.background !== 'transparent'
          ? st.background
          : isRoot
          ? '#0E3A53'
          : isMain
          ? '#1E293B'
          : '#0F172A';
      const stroke =
        st.borderColor && st.borderColor !== 'transparent'
          ? st.borderColor
          : isRoot
          ? '#38BDF8'
          : '#475569';
      const textColor =
        st.color || (isRoot ? '#E0F2FE' : isMain ? '#F1F5F9' : '#CBD5E1');
      const fontSize = st.fontSize ?? (isRoot ? 14 : 12);
      const fontWeight = st.bold ?? l.depth <= 1 ? '700' : '400';
      const fontStyle = st.italic ? 'italic' : 'normal';
      const rx =
        st.shape === 'rect' ? 0 : st.shape === 'pill' ? l.height / 2 : 8;
      const cx = l.x + l.width / 2;
      const cy = l.y + l.height / 2;

      return `<g>
      <rect x="${l.x}" y="${l.y}" width="${l.width}" height="${l.height}" rx="${rx}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="1.4" />
      <text x="${cx}" y="${cy}" fill="${escapeXml(textColor)}" font-size="${fontSize}" font-weight="${fontWeight}" font-style="${fontStyle}" font-family="system-ui, -apple-system, sans-serif" text-anchor="middle" dominant-baseline="central">${escapeXml(l.node.title)}</text>
    </g>`;
    })
    .join('\n    ');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">
  <rect width="100%" height="100%" fill="#0B111E" />
  <g transform="translate(${offsetX}, ${offsetY})">
    ${boundariesSvg}
    ${connSvg}
    ${summariesSvg}
    ${nodesSvg}
  </g>
</svg>`;

  return { svg, width: svgW, height: svgH };
}

// 导出为层级 Markdown 大纲
export function treeToMarkdown(node: MindMapNode, depth = 0): string {
  const todoPrefix = node.todo ? (node.todo.checked ? '[x] ' : '[ ] ') : '';
  const tagsSuffix =
    node.labels && node.labels.length > 0
      ? ` (${node.labels.map((l) => `#${l}`).join(' ')})`
      : '';
  let line = '';
  if (depth === 0) {
    line = `# ${todoPrefix}${node.title}${tagsSuffix}\n`;
  } else if (depth === 1) {
    line = `## ${todoPrefix}${node.title}${tagsSuffix}\n`;
  } else {
    const indent = '  '.repeat(depth - 2);
    line = `${indent}- ${todoPrefix}${node.title}${tagsSuffix}\n`;
  }

  let res = line;
  if (node.note && node.note.trim()) {
    const noteIndent = depth >= 2 ? '  '.repeat(depth - 1) : '  ';
    res += `${noteIndent}> ${node.note.trim().replace(/\n/g, `\n${noteIndent}> `)}\n`;
  }
  if (node.children && node.children.length > 0) {
    for (const child of node.children) {
      res += treeToMarkdown(child, depth + 1);
    }
  }
  if (node.summaries && node.summaries.length > 0) {
    for (const sum of node.summaries) {
      res += treeToMarkdown(sum.topic, Math.max(2, depth + 1));
    }
  }
  return res;
}

// 从 Markdown 大纲解析重构 MindMapNode 树
export function markdownToTree(mdText: string): MindMapNode {
  const lines = mdText.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { id: `node-${Date.now()}`, title: '中心主题', isRoot: true };
  }

  const root: MindMapNode = {
    id: `root-${Date.now()}`,
    title: '中心主题',
    isRoot: true,
    children: [],
  };

  const stack: Array<{ node: MindMapNode; depth: number }> = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('# ')) {
      root.title = trimmed.slice(2).trim();
      stack.length = 0;
      stack.push({ node: root, depth: 0 });
      continue;
    }

    if (trimmed.startsWith('## ')) {
      const child: MindMapNode = {
        id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmed.slice(3).trim(),
        children: [],
      };
      if (!root.children) root.children = [];
      root.children.push(child);

      stack.length = 0;
      stack.push({ node: root, depth: 0 });
      stack.push({ node: child, depth: 1 });
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const title = trimmed.slice(2).trim();
      const leadingSpaces = rawLine.search(/\S|$/);
      const listDepth = Math.max(2, 2 + Math.floor(leadingSpaces / 2));

      const child: MindMapNode = {
        id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        children: [],
      };

      while (stack.length > 0 && stack[stack.length - 1].depth >= listDepth) {
        stack.pop();
      }

      const parentEntry =
        stack.length > 0 ? stack[stack.length - 1] : { node: root, depth: 0 };
      if (!parentEntry.node.children) parentEntry.node.children = [];
      parentEntry.node.children.push(child);
      stack.push({ node: child, depth: listDepth });
    }
  }

  return root;
}

export const MindMapIOModal: React.FC<MindMapIOModalProps> = ({
  isOpen,
  mode,
  root,
  documentTitle = 'mindmap',
  layoutDirection = 'right',
  branchStyle = 'curve',
  rainbowBranch = false,
  branchColor = '#4F87FF',
  onClose,
  onImportTree,
}) => {
  const [activeTab, setActiveTab] = useState<IOFormatTab>('markdown');
  const [textValue, setTextValue] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setCopied(false);

    if (mode === 'import' && activeTab === 'svg') {
      setActiveTab('markdown');
      return;
    }

    if (mode === 'export') {
      if (activeTab === 'markdown') {
        setTextValue(treeToMarkdown(root));
      } else if (activeTab === 'json') {
        setTextValue(JSON.stringify(root, null, 2));
      } else {
        setTextValue(
          buildMindMapSvgString(root, {
            layoutDirection,
            branchStyle,
            rainbowBranch,
            branchColor,
          }).svg
        );
      }
    } else {
      setTextValue('');
    }
  }, [isOpen, mode, activeTab, root, layoutDirection, branchStyle, rainbowBranch, branchColor]);

  if (!isOpen) return null;

  const safeFileName = (documentTitle || root.title || 'mindmap')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim() || 'mindmap';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = textValue;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const handleDownloadFile = () => {
    const ext = activeTab === 'markdown' ? 'md' : activeTab === 'json' ? 'json' : 'svg';
    const mime =
      activeTab === 'svg'
        ? 'image/svg+xml;charset=utf-8'
        : activeTab === 'json'
        ? 'application/json;charset=utf-8'
        : 'text/markdown;charset=utf-8';
    triggerBlobDownload(new Blob([textValue], { type: mime }), `${safeFileName}.${ext}`);
  };

  const handleDownloadPng = () => {
    setErrorMsg(null);
    const { svg, width, height } = buildMindMapSvgString(root, {
      layoutDirection,
      branchStyle,
      rainbowBranch,
      branchColor,
    });
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            triggerBlobDownload(pngBlob, `${safeFileName}.png`);
          }
          URL.revokeObjectURL(url);
        }, 'image/png');
      } else {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setErrorMsg('PNG 渲染失败');
    };
    img.src = url;
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (file.name.toLowerCase().endsWith('.json')) {
        setActiveTab('json');
      } else {
        setActiveTab('markdown');
      }
      setTextValue(content);
      setErrorMsg(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExecuteImport = () => {
    setErrorMsg(null);
    const trimmed = textValue.trim();
    if (!trimmed) {
      setErrorMsg('请输入需要导入的内容');
      return;
    }

    try {
      if (activeTab === 'json') {
        const parsed = JSON.parse(trimmed);
        if (!parsed || typeof parsed !== 'object' || !parsed.id || !parsed.title) {
          throw new Error('无效的 JSON 脑图树结构（必须包含 id 和 title 属性）');
        }
        onImportTree(parsed as MindMapNode);
        onClose();
      } else {
        const parsed = markdownToTree(trimmed);
        onImportTree(parsed);
        onClose();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : '导入数据格式解析失败，请检查输入';
      setErrorMsg(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in select-none">
      <div className="w-full max-w-xl rounded-xl border border-white/[0.12] bg-[#0D1422] shadow-[0_8px_32px_rgba(0,0,0,0.7)] flex flex-col overflow-hidden max-h-[85vh]">
        {/* 顶部标题栏 */}
        <div className="h-11 px-4 flex items-center justify-between border-b border-border-default shrink-0 bg-white/[0.02]">
          <div className="flex items-center gap-2">
            {mode === 'export' ? (
              <Download className="w-4 h-4 text-brand-primary" />
            ) : (
              <Upload className="w-4 h-4 text-emerald-400" />
            )}
            <h3 className="text-xs font-semibold text-fg-primary tracking-tight font-mono">
              {mode === 'export' ? '导出' : '导入'}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-fg-muted hover:text-fg-primary hover:bg-white/[0.06] transition-colors tactile-btn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 格式切换 Tabs */}
        <div className="px-4 pt-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-black/30 p-0.5 rounded-lg border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setActiveTab('markdown')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors tactile-btn ${
                activeTab === 'markdown'
                  ? 'bg-white/[0.12] text-fg-primary shadow-sm border border-white/[0.10]'
                  : 'text-fg-muted hover:text-fg-secondary'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Markdown</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('json')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors tactile-btn ${
                activeTab === 'json'
                  ? 'bg-white/[0.12] text-fg-primary shadow-sm border border-white/[0.10]'
                  : 'text-fg-muted hover:text-fg-secondary'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
            {mode === 'export' && (
              <button
                type="button"
                onClick={() => setActiveTab('svg')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium transition-colors tactile-btn ${
                  activeTab === 'svg'
                    ? 'bg-white/[0.12] text-fg-primary shadow-sm border border-white/[0.10]'
                    : 'text-fg-muted hover:text-fg-secondary'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>SVG</span>
              </button>
            )}
          </div>

          {mode === 'export' ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors tactile-btn ${
                  copied
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] text-fg-primary border border-white/[0.10]'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? '已复制' : '复制'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadFile}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-fg-primary border border-white/[0.10] transition-colors tactile-btn"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.{activeTab === 'markdown' ? 'md' : activeTab}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 transition-colors tactile-btn"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>PNG</span>
              </button>
            </div>
          ) : (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".md,.markdown,.txt,.json"
                onChange={handleFileImport}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-fg-primary border border-white/[0.10] transition-colors tactile-btn"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>读取文件</span>
              </button>
            </div>
          )}
        </div>

        {/* 文本输入/展示区 */}
        <div className="p-4 flex-1 flex flex-col min-h-0">
          {errorMsg && (
            <div className="mb-2 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-mono">
              {errorMsg}
            </div>
          )}

          <textarea
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            readOnly={mode === 'export'}
            placeholder={
              mode === 'import'
                ? activeTab === 'markdown'
                  ? '# 根主题\n## 分支 1\n  - 子分支 1.1\n## 分支 2'
                  : '{\n  "id": "root",\n  "title": "中心主题",\n  "children": []\n}'
                : ''
            }
            className="flex-1 w-full p-3 rounded-lg bg-black/40 border border-white/[0.08] text-xs font-mono text-fg-primary placeholder:text-fg-muted/40 focus:outline-none focus:border-brand-primary/50 focus:ring-1 focus:ring-brand-primary/30 resize-none select-text"
            rows={12}
          />
        </div>

        {/* 底部按钮栏 */}
        <div className="h-12 px-4 border-t border-border-default flex items-center justify-end gap-2 shrink-0 bg-white/[0.01]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded text-xs text-fg-muted hover:text-fg-primary hover:bg-white/[0.06] transition-colors tactile-btn"
          >
            {mode === 'export' ? '关闭' : '取消'}
          </button>

          {mode === 'import' && (
            <button
              type="button"
              onClick={handleExecuteImport}
              className="px-3.5 py-1.5 rounded text-xs font-medium bg-brand-primary/20 hover:bg-brand-primary/30 text-brand-primary border border-brand-primary/40 transition-colors tactile-btn"
            >
              导入并覆盖
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
