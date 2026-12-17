/**
 * L2 Pure Engine: deterministic document library ranking with explainable reason codes.
 * Operates on structural pages/blocks only; thresholds injected via policy.
 */
import type { DocBlock, DocPage } from '../types/docs.ts';
import { blockToPlainText, countPlainOccurrences, htmlToPlainText } from './docInlineHtmlEngine.ts';
import {
  rankRetrievalSources,
  tokenizeSearchText,
  type RetrievalDocumentInput,
  type RetrievalPolicy,
  type RetrievalSource,
} from './docRetrievalEngine.ts';

export interface SearchableDoc {
  page: DocPage;
  partitionName?: string;
  blocks?: DocBlock[];
}

export interface DocSearchCriteria {
  query?: string;
  titleHint?: string;
  contentHint?: string;
  tags?: string[];
  recentWithinDays?: number;
  currentPageId?: string;
  now: number;
  excludeIds?: string[];
}

export interface DocSearchPolicy {
  limit: number;
  minScore: number;
  ambiguousGapRatio: number;
  retrieval?: RetrievalPolicy;
}

export interface DocCandidate {
  pageId: string;
  title: string;
  partitionId?: string;
  partitionName?: string;
  score: number;
  reasonCodes: string[];
  snippet: string;
  updatedAt: number;
  matchedFields: string[];
}

export interface DocSearchResult {
  candidates: DocCandidate[];
  topScore: number;
  ambiguous: boolean;
  notFound: boolean;
  browseMode: boolean;
  sources?: RetrievalSource[];
}

function tokenize(text: string): string[] {
  return tokenizeSearchText(text);
}

function getPageTags(page: DocPage): string[] {
  const raw = page.properties?.tags ?? page.properties?.tag;
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  if (typeof raw === 'string') {
    return raw
      .split(/[,，\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function findFirstHit(text: string, needles: string[]): number {
  const lower = text.toLowerCase();
  let best = -1;
  for (const needle of needles) {
    if (!needle) continue;
    const idx = lower.indexOf(needle);
    if (idx >= 0 && (best < 0 || idx < best)) best = idx;
  }
  return best;
}

export function buildDocumentSnippet(blocks: DocBlock[] | undefined, query: string | undefined): string {
  if (!blocks || blocks.length === 0) return '';
  const text = blocks
    .map(blockToPlainText)
    .filter((t) => t.trim().length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  const terms = tokenize(query || '');
  const hit = terms.length > 0 ? findFirstHit(text, terms) : -1;
  if (hit < 0) {
    return text.length > 96 ? `${text.slice(0, 96)}…` : text;
  }
  const from = Math.max(0, hit - 28);
  const to = Math.min(text.length, hit + 72);
  return `${from > 0 ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`;
}

export function rankDocumentCandidates(
  criteria: DocSearchCriteria,
  docs: readonly SearchableDoc[],
  policy: DocSearchPolicy
): DocSearchResult {
  const limit = Math.max(1, Math.floor(policy.limit));
  const exclude = new Set(criteria.excludeIds || []);
  const titleHint = (criteria.titleHint || '').trim();
  const contentHint = (criteria.contentHint || '').trim();
  const query = (criteria.query || '').trim();
  const tags = (criteria.tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  const queryTokens = tokenize(query);
  const titleHintTokens = tokenize(titleHint);
  const contentHintTokens = tokenize(contentHint);
  const allSearchTerms = Array.from(new Set([...queryTokens, ...titleHintTokens, ...contentHintTokens]));
  const hasTargetedInput = Boolean(titleHint || contentHint || query || tags.length > 0);

  const scored: DocCandidate[] = [];

  for (const doc of docs) {
    const page = doc.page;
    if (!page || page.isDeleted || exclude.has(page.id)) continue;
    const title = page.title || '';
    const lowerTitle = title.toLowerCase();
    const reasons = new Set<string>();
    const matchedFields = new Set<string>();
    let score = 0;

    if (!hasTargetedInput) {
      score = 5;
      if (
        criteria.recentWithinDays &&
        criteria.recentWithinDays > 0 &&
        criteria.now - page.updatedAt <= criteria.recentWithinDays * 86400000
      ) {
        score += 10;
        reasons.add('recent');
        matchedFields.add('updatedAt');
      }
      if (criteria.currentPageId && page.id === criteria.currentPageId) {
        score += 8;
        reasons.add('current_page');
        matchedFields.add('current');
      }
      scored.push({
        pageId: page.id,
        title,
        partitionId: page.partitionId ?? undefined,
        partitionName: doc.partitionName,
        score,
        reasonCodes: Array.from(reasons),
        snippet: buildDocumentSnippet(doc.blocks, query),
        updatedAt: page.updatedAt,
        matchedFields: Array.from(matchedFields),
      });
      continue;
    }

    // Title matching
    if (titleHint) {
      const lowerHint = titleHint.toLowerCase();
      if (lowerTitle === lowerHint) {
        score += 120;
        reasons.add('title_exact');
        matchedFields.add('title');
      } else if (lowerTitle.includes(lowerHint)) {
        score += 80;
        reasons.add('title_contains');
        matchedFields.add('title');
      } else if (titleHintTokens.length > 0) {
        const hitCount = titleHintTokens.filter((t) => lowerTitle.includes(t)).length;
        if (hitCount > 0) {
          score += Math.min(54, hitCount * 18);
          reasons.add('title_tokens');
          matchedFields.add('title');
        }
      }
    }
    if (query) {
      const lowerQuery = query.toLowerCase();
      if (lowerTitle === lowerQuery) {
        score += 90;
        reasons.add('title_exact');
        matchedFields.add('title');
      } else if (lowerTitle.includes(lowerQuery)) {
        score += 60;
        reasons.add('title_contains');
        matchedFields.add('title');
      } else if (queryTokens.length > 0) {
        const hitCount = queryTokens.filter((t) => lowerTitle.includes(t)).length;
        if (hitCount > 0) {
          score += Math.min(54, hitCount * 18);
          reasons.add(hitCount === queryTokens.length ? 'title_contains' : 'title_tokens');
          matchedFields.add('title');
        }
      }
    }

    // Heading match
    const headings = (doc.blocks || [])
      .filter((b) => b.blockType === 'h1' || b.blockType === 'h2' || b.blockType === 'h3')
      .map((b) => htmlToPlainText(b.content || '').toLowerCase());
    if (headings.length > 0 && allSearchTerms.length > 0) {
      const headingHit = headings.some((h) => allSearchTerms.some((term) => h.includes(term)));
      if (headingHit) {
        score += 35;
        reasons.add('heading_match');
        matchedFields.add('heading');
      }
    }

    // Body match
    if (doc.blocks && doc.blocks.length > 0 && allSearchTerms.length > 0) {
      const bodyText = doc.blocks
        .map(blockToPlainText)
        .join(' ')
        .toLowerCase();
      let bodyHits = 0;
      for (const term of allSearchTerms) {
        bodyHits += countPlainOccurrences(bodyText, term, true);
      }
      if (contentHintTokens.length > 0) {
        const direct = countPlainOccurrences(bodyText, contentHint.toLowerCase(), true);
        if (direct > 0) {
          score += 30 + Math.min(15, direct * 5);
          reasons.add('body_match');
          matchedFields.add('body');
        }
      }
      if (queryTokens.length > 0) {
        const queryBodyHits = queryTokens.reduce((sum, t) => sum + countPlainOccurrences(bodyText, t, true), 0);
        if (queryBodyHits > 0) {
          score += 30 + Math.min(20, queryBodyHits * 5);
          reasons.add('body_match');
          matchedFields.add('body');
        }
      } else if (bodyHits > 0 && contentHintTokens.length === 0) {
        score += Math.min(24, 6 + bodyHits * 4);
        reasons.add('body_match');
        matchedFields.add('body');
      }
    }

    // Tags
    if (tags.length > 0) {
      const pageTags = getPageTags(page);
      if (pageTags.some((t) => tags.includes(t) || queryTokens.includes(t))) {
        score += 40;
        reasons.add('tag_match');
        matchedFields.add('tag');
      }
    } else if (queryTokens.length > 0) {
      const pageTags = getPageTags(page);
      if (pageTags.some((t) => queryTokens.some((q) => t === q || t.includes(q)))) {
        score += 25;
        reasons.add('tag_match');
        matchedFields.add('tag');
      }
    }

    // Recency / current mild boosts
    if (
      criteria.recentWithinDays &&
      criteria.recentWithinDays > 0 &&
      criteria.now - page.updatedAt <= criteria.recentWithinDays * 86400000
    ) {
      score += 8;
      reasons.add('recent');
      matchedFields.add('updatedAt');
    }
    if (criteria.currentPageId && page.id === criteria.currentPageId) {
      score += 4;
      reasons.add('current_page');
      matchedFields.add('current');
    }

    if (score <= 0) continue;
    scored.push({
      pageId: page.id,
      title,
      partitionId: page.partitionId ?? undefined,
      partitionName: doc.partitionName,
      score,
      reasonCodes: Array.from(reasons),
      snippet: buildDocumentSnippet(doc.blocks, contentHint || query || titleHint),
      updatedAt: page.updatedAt,
      matchedFields: Array.from(matchedFields),
    });
  }

  const minScore = hasTargetedInput ? policy.minScore : 0;
  const filtered = scored
    .filter((c) => c.score >= minScore)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      return a.pageId < b.pageId ? -1 : a.pageId > b.pageId ? 1 : 0;
    })
    .slice(0, limit);

  const topScore = filtered.length > 0 ? filtered[0].score : 0;
  const ambiguous =
    hasTargetedInput &&
    filtered.length >= 2 &&
    filtered[1].score >= topScore * (1 - policy.ambiguousGapRatio);

  let sources: RetrievalSource[] | undefined;
  if (policy.retrieval && allSearchTerms.length > 0) {
    const retrievalDocs: RetrievalDocumentInput[] = docs.map((d) => ({
      page: d.page,
      blocks: d.blocks,
    }));
    sources = rankRetrievalSources(
      contentHint || query || titleHint || allSearchTerms.join(' '),
      retrievalDocs,
      policy.retrieval
    );
  }

  return {
    candidates: filtered,
    topScore,
    ambiguous,
    notFound: filtered.length === 0,
    browseMode: !hasTargetedInput,
    ...(sources ? { sources } : {}),
  };
}
