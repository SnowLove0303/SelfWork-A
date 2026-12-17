/**
 * L2 Pure Engine: heading-aware retrieval chunks, deterministic term scoring and focused snippets.
 * All weights, limits and heading block types come from injected policy.
 */
import type { BlockType, DocBlock, DocPage } from '../types/docs.ts';
import { blockToPlainText, countPlainOccurrences } from './docInlineHtmlEngine.ts';

export const TOKEN_SPLIT_PATTERN = /[\s,，。、;；:：!?！？/|()（）[\]【】"“”'‘’]+/;

export function tokenizeSearchText(text: string): string[] {
  const trimmed = (text || '').trim().toLowerCase();
  if (!trimmed) return [];
  const parts = trimmed.split(TOKEN_SPLIT_PATTERN).map((t) => t.trim()).filter((t) => t.length > 0);
  return Array.from(new Set(parts));
}

export interface RetrievalScoreWeights {
  titleMatch: number;
  headingMatch: number;
  phraseMatch: number;
  tokenMatch: number;
  maxTokenBonus: number;
  occurrenceBonus: number;
  maxOccurrenceBonus: number;
}

export interface RetrievalPolicy {
  maxChunkChars: number;
  maxChunksPerPage: number;
  maxSources: number;
  maxSnippetChars: number;
  maxHeadingChars: number;
  headingTypes: readonly string[];
  /** Block types that should each form their own standalone chunk (e.g. tables/code). */
  chunkBreakTypes?: readonly string[];
  minScore: number;
  scoreWeights: RetrievalScoreWeights;
}

export interface RetrievalDocumentInput {
  page: DocPage;
  blocks?: readonly DocBlock[];
}

export interface RetrievalChunk {
  pageId: string;
  pageTitle: string;
  blockId: string;
  blockType: BlockType;
  headingPath: string[];
  text: string;
}

export interface RetrievalSource {
  pageId: string;
  pageTitle: string;
  blockId: string;
  blockType: BlockType;
  headingPath: string[];
  snippet: string;
  score: number;
  reasonCodes: string[];
}

const SNIPPET_LEAD_RATIO = 1 / 3;
const ELLIPSIS = '…';

interface OpenChunk {
  blockId: string;
  blockType: BlockType;
  headingPath: string[];
  parts: string[];
  length: number;
}

function pushChunk(out: RetrievalChunk[], chunk: OpenChunk | null, page: DocPage): void {
  if (!chunk) return;
  const text = chunk.parts.join('\n').trim();
  if (!text) return;
  out.push({
    pageId: page.id,
    pageTitle: page.title || '',
    blockId: chunk.blockId,
    blockType: chunk.blockType,
    headingPath: chunk.headingPath,
    text,
  });
}

export function buildChunksForDocument(
  doc: RetrievalDocumentInput,
  policy: RetrievalPolicy
): RetrievalChunk[] {
  const blocks = doc?.blocks;
  if (!doc?.page || !Array.isArray(blocks) || blocks.length === 0) return [];
  const maxChunkChars = Math.max(1, Math.floor(policy.maxChunkChars));
  const maxChunks = Math.max(1, Math.floor(policy.maxChunksPerPage));
  const maxHeadingChars = Math.max(1, Math.floor(policy.maxHeadingChars));
  const headingLevel = new Map<string, number>();
  policy.headingTypes.forEach((t, idx) => headingLevel.set(t, idx));
  const breakTypes = new Set(policy.chunkBreakTypes || []);

  const ordered = blocks
    .map((b, idx) => ({ b, idx }))
    .sort((x, y) => {
      const d = (x.b.sortOrder ?? 0) - (y.b.sortOrder ?? 0);
      return d !== 0 ? d : x.idx - y.idx;
    })
    .map((x) => x.b);

  const out: RetrievalChunk[] = [];
  const stack: Array<{ level: number; text: string }> = [];
  let current: OpenChunk | null = null;

  const flush = (): void => {
    if (out.length >= maxChunks) return;
    pushChunk(out, current, doc.page);
    current = null;
  };

  for (const block of ordered) {
    if (out.length >= maxChunks) break;
    const plain = blockToPlainText(block).replace(/\s+/g, ' ').trim();
    const level = headingLevel.get(block.blockType);
    if (typeof level === 'number') {
      while (stack.length > 0 && stack[stack.length - 1].level >= level) stack.pop();
      const headingText = plain.slice(0, maxHeadingChars);
      if (headingText) stack.push({ level, text: headingText });
      flush();
      continue;
    }
    if (!plain) continue;
    const clipped = plain.slice(0, maxChunkChars);
    if (breakTypes.has(block.blockType)) {
      flush();
      pushChunk(
        out,
        {
          blockId: block.id,
          blockType: block.blockType,
          headingPath: stack.map((s) => s.text),
          parts: [clipped],
          length: clipped.length,
        },
        doc.page
      );
      if (out.length >= maxChunks) break;
      continue;
    }
    if (current && current.length + clipped.length > maxChunkChars) {
      flush();
    }
    if (!current) {
      current = {
        blockId: block.id,
        blockType: block.blockType,
        headingPath: stack.map((s) => s.text),
        parts: [clipped],
        length: clipped.length,
      };
    } else {
      current.parts.push(clipped);
      current.length += clipped.length;
    }
  }
  flush();
  return out.slice(0, maxChunks);
}

export function focusSnippet(
  text: string,
  needles: readonly string[],
  maxChars: number
): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  const limit = Math.max(1, Math.floor(maxChars));
  if (clean.length <= limit) return clean;
  const lower = clean.toLowerCase();
  let hit = -1;
  for (const raw of needles) {
    const needle = (raw || '').trim().toLowerCase();
    if (!needle) continue;
    const idx = lower.indexOf(needle);
    if (idx >= 0 && (hit < 0 || idx < hit)) hit = idx;
  }
  if (hit < 0) {
    return `${clean.slice(0, Math.max(1, limit - 1))}${ELLIPSIS}`;
  }
  const lead = Math.floor(limit * SNIPPET_LEAD_RATIO);
  const from = Math.max(0, hit - lead);
  const prefix = from > 0 ? ELLIPSIS : '';
  const suffixNeeded = from + limit < clean.length;
  const bodyBudget = Math.max(1, limit - prefix.length - (suffixNeeded ? ELLIPSIS.length : 0));
  const body = clean.slice(from, from + bodyBudget).trim();
  const suffix = suffixNeeded ? ELLIPSIS : '';
  return `${prefix}${body}${suffix}`.slice(0, limit);
}

export function rankRetrievalSources(
  query: string,
  docs: readonly RetrievalDocumentInput[],
  policy: RetrievalPolicy
): RetrievalSource[] {
  const trimmedQuery = (query || '').trim();
  if (!trimmedQuery || !Array.isArray(docs) || docs.length === 0) return [];
  const lowerQuery = trimmedQuery.toLowerCase();
  const terms = tokenizeSearchText(trimmedQuery);
  if (terms.length === 0) return [];
  const weights = policy.scoreWeights;
  const maxSources = Math.max(1, Math.floor(policy.maxSources));
  const maxSnippetChars = Math.max(1, Math.floor(policy.maxSnippetChars));
  const scored: Array<RetrievalSource & { updatedAt: number }> = [];

  for (const doc of docs) {
    const page = doc?.page;
    if (!page || page.isDeleted) continue;
    const chunks = buildChunksForDocument(doc, policy);
    if (chunks.length === 0) continue;
    const titleLower = (page.title || '').toLowerCase();
    const titleHit =
      Boolean(titleLower) &&
      (titleLower.includes(lowerQuery) || terms.some((t) => titleLower.includes(t)));

    for (const chunk of chunks) {
      const reasons = new Set<string>();
      let score = 0;
      if (titleHit) {
        score += weights.titleMatch;
        reasons.add('title_match');
      }
      const headingLower = chunk.headingPath.join(' ').toLowerCase();
      if (
        headingLower &&
        (headingLower.includes(lowerQuery) || terms.some((t) => headingLower.includes(t)))
      ) {
        score += weights.headingMatch;
        reasons.add('heading_match');
      }
      const textLower = chunk.text.toLowerCase();
      let occurrenceHits = 0;
      if (textLower.includes(lowerQuery)) {
        score += weights.phraseMatch;
        reasons.add('phrase_match');
        occurrenceHits += countPlainOccurrences(textLower, lowerQuery, true);
      }
      let matchedTerms = 0;
      for (const term of terms) {
        const hits = countPlainOccurrences(textLower, term, true);
        if (hits > 0) {
          matchedTerms += 1;
          occurrenceHits += hits;
        }
      }
      if (matchedTerms > 0) {
        score += Math.min(weights.maxTokenBonus, matchedTerms * weights.tokenMatch);
        reasons.add('chunk_match');
      }
      if (occurrenceHits > 0) {
        score += Math.min(weights.maxOccurrenceBonus, occurrenceHits * weights.occurrenceBonus);
      }
      if (score <= 0 || score < policy.minScore) continue;
      scored.push({
        pageId: page.id,
        pageTitle: page.title || '',
        blockId: chunk.blockId,
        blockType: chunk.blockType,
        headingPath: chunk.headingPath,
        snippet: focusSnippet(chunk.text, [lowerQuery, ...terms], maxSnippetChars),
        score,
        reasonCodes: Array.from(reasons),
        updatedAt: page.updatedAt ?? 0,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
    if (a.pageId !== b.pageId) return a.pageId < b.pageId ? -1 : 1;
    return a.blockId < b.blockId ? -1 : a.blockId > b.blockId ? 1 : 0;
  });
  return scored.slice(0, maxSources).map(({ updatedAt: _updatedAt, ...source }) => source);
}
