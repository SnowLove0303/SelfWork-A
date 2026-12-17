/**
 * L4 Presentation: Safe rich Markdown renderer for Docs AI responses.
 * markdown-it (html disabled) + highlight.js + KaTeX placeholders + DOMPurify sanitization.
 * Internal `swdoc://` citations are converted to click-intercepted links (no navigation injection).
 */
import React, { useMemo } from 'react';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';
import katex from 'katex';
import type { DocsAiCitation } from '../../../types/docsAi.ts';
import { DOCS_AI_CITATION_PROTOCOL } from './docsAiPolicies.ts';
import { parseDocCitationHref } from '../../../utils/docsAiCitationEngine.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface MathPlaceholder {
  token: string;
  html: string;
}

function renderTex(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'html',
    });
  } catch (err) {
    console.warn('[DocsAiMarkdown] KaTeX render fallback:', err);
    return `<code class="docs-ai-math-fallback">${escapeHtml(tex)}</code>`;
  }
}

function replaceMathSegment(segment: string, mathList: MathPlaceholder[]): string {
  const pushMath = (tex: string, displayMode: boolean): string => {
    const token = `SWMATHPH${mathList.length}END`;
    mathList.push({ token, html: renderTex(tex.trim(), displayMode) });
    return token;
  };
  // Protect inline code spans inside this non-fenced segment first.
  const parts = segment.split(/(`+[^`]*`+)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      let out = part.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => pushMath(tex, true));
      out = out.replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g, (match, prefix: string, tex: string) => {
        if (!tex || /^\d[\d,.]*$/.test(tex)) return match;
        return `${prefix}${pushMath(tex, false)}`;
      });
      return out;
    })
    .join('');
}

function preprocessMath(markdown: string, mathList: MathPlaceholder[]): string {
  const fences = markdown.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~)/g);
  return fences
    .map((part, idx) => (idx % 2 === 1 ? part : replaceMathSegment(part, mathList)))
    .join('');
}

function createMarkdownRenderer() {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    typographer: true,
    breaks: true,
    highlight(str: string, lang: string): string {
      if (lang && hljs.getLanguage(lang)) {
        try {
          const highlighted = hljs.highlight(str, { language: lang, ignoreIllegals: true }).value;
          return `<pre class="hljs"><code class="language-${escapeHtml(lang)}">${highlighted}</code></pre>`;
        } catch (err) {
          console.warn('[DocsAiMarkdown] highlight fallback:', err);
        }
      }
      return `<pre class="hljs"><code>${escapeHtml(str)}</code></pre>`;
    },
  });

  md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
    const token = tokens[idx];
    const rawHref = token.attrGet('href');
    const href = rawHref == null ? '' : String(rawHref);
    const citationPrefix = `${DOCS_AI_CITATION_PROTOCOL.scheme.toLowerCase()}://`;
    if (href.toLowerCase().startsWith(citationPrefix)) {
      const parsed = parseDocCitationHref(href, DOCS_AI_CITATION_PROTOCOL.scheme);
      if (parsed) {
        token.attrSet('href', '#');
        token.attrSet('data-swdoc-page', parsed.pageId);
        if (parsed.blockId) token.attrSet('data-swdoc-block', parsed.blockId);
        token.attrSet('class', 'docs-ai-citation-link');
        token.attrSet('data-testid', 'ai-citation-link');
        return self.renderToken(tokens, idx, options);
      }
      token.attrSet('href', '#');
      token.attrSet('class', 'docs-ai-citation-invalid');
      token.attrSet('data-citation-invalid', '1');
      token.attrSet('data-testid', 'ai-citation-invalid');
      token.attrSet('title', '无效引用');
      return self.renderToken(tokens, idx, options);
    }
    if (/^https?:\/\//i.test(href)) {
      token.attrSet('target', '_blank');
      token.attrSet('rel', 'noopener noreferrer');
      return self.renderToken(tokens, idx, options);
    }
    // Disallow non-http(s) schemes in rendered responses.
    token.attrSet('href', '#');
    token.attrSet('class', 'docs-ai-citation-invalid');
    token.attrSet('data-citation-invalid', '1');
    token.attrSet('data-testid', 'ai-citation-invalid');
    return self.renderToken(tokens, idx, options);
  };

  return md;
}

let sharedRenderer: ReturnType<typeof createMarkdownRenderer> | null = null;

function getRenderer() {
  if (!sharedRenderer) sharedRenderer = createMarkdownRenderer();
  return sharedRenderer;
}

function sanitizeHtml(rawHtml: string): string {
  if (typeof window === 'undefined' || typeof DOMPurify?.sanitize !== 'function') {
    return rawHtml;
  }
  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'style', 'form', 'input', 'button', 'meta', 'link'],
    FORBID_ATTR: ['srcdoc'],
  });
}

export function renderDocsAiMarkdownSafe(markdown: string): string {
  const source = String(markdown || '');
  const mathList: MathPlaceholder[] = [];
  const preprocessed = preprocessMath(source, mathList);
  let html = getRenderer().render(preprocessed);
  for (const item of mathList) {
    html = html.split(item.token).join(item.html);
  }
  return sanitizeHtml(html);
}

export interface DocsAiMarkdownProps {
  content: string;
  onNavigateCitation?: (pageId: string, blockId?: string) => void;
  className?: string;
}

export const DocsAiMarkdown: React.FC<DocsAiMarkdownProps> = ({
  content,
  onNavigateCitation,
  className = '',
}) => {
  const html = useMemo(() => renderDocsAiMarkdownSafe(content), [content]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const invalidAnchor = target?.closest?.('a[data-citation-invalid="1"]') as HTMLAnchorElement | null;
    if (invalidAnchor) {
      e.preventDefault();
      return;
    }
    const anchor = target?.closest?.('a[data-swdoc-page]') as HTMLAnchorElement | null;
    if (!anchor) return;
    e.preventDefault();
    const pageId = anchor.getAttribute('data-swdoc-page') || '';
    if (!pageId) return;
    const blockId = anchor.getAttribute('data-swdoc-block') || undefined;
    onNavigateCitation?.(pageId, blockId);
  };

  return (
    <div
      data-testid="ai-markdown"
      onClick={handleClick}
      className={`docs-ai-markdown vk-compare-prose text-ui-sm text-fg-primary break-words leading-relaxed ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export interface DocsAiCitationListProps {
  citations?: readonly DocsAiCitation[];
  onNavigate: (pageId: string, blockId?: string) => void;
}

export const DocsAiCitationList: React.FC<DocsAiCitationListProps> = ({ citations, onNavigate }) => {
  if (!citations || citations.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1" data-testid="ai-citation-list">
      {citations.map((c, idx) => {
        const label = c.label || `${c.pageId}${c.blockId ? `#${c.blockId}` : ''}`;
        if (!c.valid) {
          return (
            <span
              key={c.id}
              data-testid="ai-citation-item"
              data-valid="false"
              title={c.reason || '无效引用'}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro border border-border-subtle bg-canvas-inset text-ui-2xs text-fg-muted line-through"
            >
              {idx + 1}. {label}
            </span>
          );
        }
        return (
          <button
            key={c.id}
            type="button"
            data-testid="ai-citation-item"
            data-valid="true"
            data-citation-page={c.pageId}
            data-citation-block={c.blockId || ''}
            onClick={() => onNavigate(c.pageId, c.blockId)}
            title={`跳转到 ${c.pageId}${c.blockId ? `#${c.blockId}` : ''}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-micro border border-brand-border bg-brand-subtle text-ui-2xs text-fg-primary hover:border-border-emphasis cursor-pointer"
          >
            [{idx + 1}] {label}
          </button>
        );
      })}
    </div>
  );
};
