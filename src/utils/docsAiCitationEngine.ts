/**
 * L2 Pure Engine: extract and validate local document citations from Markdown links.
 * Scheme, limits and known references are injected; never throws on malformed input.
 */

export interface CitationProtocol {
  scheme: string;
  maxCitations: number;
}

export interface CitationValidationContext {
  knownPages?: ReadonlySet<string> | readonly string[];
  knownBlocks?: ReadonlySet<string> | readonly string[];
}

export interface ExtractedCitation {
  id: string;
  label: string;
  href: string;
  pageId: string;
  blockId?: string;
  valid: boolean;
  known?: boolean;
  reason?: string;
}

const MARKDOWN_LINK_PATTERN = /\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/g;
const SAFE_REF_SEGMENT = /^[A-Za-z0-9_.:-]+$/;
const UNSAFE_SCHEME_PREFIXES = ['javascript:', 'data:', 'vbscript:'];

function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function buildSet(
  source: ReadonlySet<string> | readonly string[] | undefined
): Set<string> | null {
  if (!source) return null;
  return source instanceof Set ? new Set(source) : new Set(source);
}

export function buildCitationHref(pageId: string, blockId?: string, scheme = 'swdoc'): string {
  const safeScheme = (scheme || 'swdoc').toLowerCase();
  return `${safeScheme}://${pageId}${blockId ? `#${blockId}` : ''}`;
}

export function parseDocCitationHref(
  href: string,
  scheme: string
): { pageId: string; blockId?: string } | null {
  if (typeof href !== 'string') return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  for (const bad of UNSAFE_SCHEME_PREFIXES) {
    if (lower.startsWith(bad)) return null;
  }
  const prefix = `${(scheme || '').toLowerCase()}://`;
  if (!prefix || !lower.startsWith(prefix)) return null;
  const rest = trimmed.slice(prefix.length);
  if (!rest) return null;
  const hashIdx = rest.indexOf('#');
  const rawPage = hashIdx >= 0 ? rest.slice(0, hashIdx) : rest;
  const rawBlock = hashIdx >= 0 ? rest.slice(hashIdx + 1) : '';
  const pageId = decodeSegment(rawPage);
  if (!pageId || !SAFE_REF_SEGMENT.test(pageId)) return null;
  if (hashIdx >= 0) {
    const blockId = decodeSegment(rawBlock);
    if (!blockId || !SAFE_REF_SEGMENT.test(blockId)) {
      return { pageId };
    }
    return { pageId, blockId };
  }
  return { pageId };
}

export function extractDocumentCitations(
  markdown: string,
  protocol: CitationProtocol,
  validation?: CitationValidationContext
): ExtractedCitation[] {
  if (typeof markdown !== 'string' || !markdown) return [];
  const scheme = (protocol?.scheme || '').toLowerCase();
  if (!scheme) return [];
  const maxCitations = Math.max(1, Math.floor(protocol.maxCitations || 1));
  const knownPages = buildSet(validation?.knownPages);
  const knownBlocks = buildSet(validation?.knownBlocks);
  const seen = new Set<string>();
  const out: ExtractedCitation[] = [];

  MARKDOWN_LINK_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MARKDOWN_LINK_PATTERN.exec(markdown)) !== null) {
    if (out.length >= maxCitations) break;
    const label = (match[1] || '').trim();
    const href = (match[2] || '').trim();
    const parsed = parseDocCitationHref(href, scheme);
    if (!parsed) continue;
    const dedupeKey = `${parsed.pageId}#${parsed.blockId || ''}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    let valid = true;
    let known: boolean | undefined;
    let reason: string | undefined;
    if (knownPages) {
      const pageKnown = knownPages.has(parsed.pageId);
      if (!pageKnown) {
        valid = false;
        known = false;
        reason = 'page_not_found';
      } else if (parsed.blockId && knownBlocks) {
        const blockKnown = knownBlocks.has(parsed.blockId);
        known = blockKnown;
        if (!blockKnown) {
          valid = false;
          reason = 'block_not_found';
        }
      } else {
        known = true;
      }
    }

    const baseId = `cit_${parsed.pageId}${parsed.blockId ? `_${parsed.blockId}` : ''}`;
    out.push({
      id: baseId,
      label: label || parsed.pageId,
      href: buildCitationHref(parsed.pageId, parsed.blockId, scheme),
      pageId: parsed.pageId,
      ...(parsed.blockId ? { blockId: parsed.blockId } : {}),
      valid,
      ...(known !== undefined ? { known } : {}),
      ...(reason ? { reason } : {}),
    });
  }
  return out;
}
