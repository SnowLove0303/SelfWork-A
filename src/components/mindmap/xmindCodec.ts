/**
 * L2 Bidirectional MindMap I/O Codec:
 * - Native `.xmind` ZIP (multi-sheet content.json + metadata.json + manifest.json + resources/*)
 * - OPML 2.0 XML
 * - Rich Markdown (H1..H6 + nested lists + todos + notes + labels + links)
 * - Full-Document JSON (all sheets + overlays)
 * - High-Fidelity SVG Renderer (all 16 shapes, markers, numbering, tasks, images, overlays, crop/mask)
 */

import type {
  MindMapArrowShape,
  MindMapBoundary,
  MindMapBranchStyle,
  MindMapCallout,
  MindMapColorThemePreset,
  MindMapDocument,
  MindMapFloatingNode,
  MindMapNode,
  MindMapNodeLineStyle,
  MindMapNodeShape,
  MindMapNodeStyle,
  MindMapNumberingPattern,
  MindMapRelationship,
  MindMapSheet,
  MindMapStructureType,
  MindMapSummary,
  MindMapTextAlign,
  MindMapTextTransform,
  MindMapZone,
} from '../../types/mindmap.ts';
import {
  MARKER_BY_ID,
  MARKER_BY_XMIND_ID,
  MINDMAP_STRUCTURE_SPECS,
  normalizeDocumentSheets,
  VALID_STRUCTURE_SET,
} from './catalogs.ts';
import { routeRelationshipGeometry } from './relationshipRouter.ts';
import {
  buildBoundaryOutlinePath,
  buildCalloutOutlinePath,
  buildCloudBoundaryPath,
  calculateFullDocumentLayout,
  type MindMapLayoutResult,
} from './layout.ts';
import {
  clampTopicFixedWidth,
  composeFontStack,
  resolveArrowMarkerGeometry,
  resolveBranchStrokeWidth,
  resolveEffectiveNodeStyle,
  resolveEffectiveThemeProfile,
  resolveStrokeDashArray,
} from './styleEngine.ts';
import {
  ARROW_SHAPE_SPECS,
  DEFAULT_NUMBERING_GAP,
  LINE_PATTERN_SPECS,
  MAX_STROKE_WIDTH,
  NUMBERING_PATTERN_SPECS,
  SURFACE_DEFAULT_CANVAS_BG,
} from './themeCatalog.ts';
import {
  clampNumberingGap,
  computeNodeNumberingEntryMap,
  resolveNumberingFontSize,
  type NodeNumberingEntry,
} from './focusAndFilter.ts';
import { decodeZip, encodeZip, type ZipEntryInput } from './zipCodec.ts';
import { renderStickerSvgMarkup, STICKER_BY_ID } from './stickerCatalog.ts';

const VALID_NUMBERING_PATTERNS = new Set<string>(NUMBERING_PATTERN_SPECS.map((s) => s.id));

export type CodecResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface ImportedMindMapPayload {
  title: string;
  sheets: MindMapSheet[];
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

const STRUCTURE_TO_XMIND = new Map<MindMapStructureType, string>(
  MINDMAP_STRUCTURE_SPECS.map((s) => [s.id, s.xmindClass])
);

function mapXmindClassToStructure(cls?: string): MindMapStructureType {
  if (!cls) return 'both';
  const exact = MINDMAP_STRUCTURE_SPECS.find((s) => s.xmindClass === cls);
  if (exact) return exact.id;
  if (cls.includes('logic') && cls.includes('left')) return 'left';
  if (cls.includes('logic')) return 'right';
  if (cls.includes('brace') && cls.includes('left')) return 'brace-left';
  if (cls.includes('brace')) return 'brace-right';
  if (cls.includes('org-chart') && cls.includes('up')) return 'org-up';
  if (cls.includes('org-chart')) return 'org-down';
  if (cls.includes('tree') && cls.includes('left')) return 'tree-left';
  if (cls.includes('tree')) return 'tree-right';
  if (cls.includes('timeline') && cls.includes('vertical')) return 'timeline-v';
  if (cls.includes('timeline')) return 'timeline-h';
  if (cls.includes('fishbone') && cls.includes('right')) return 'fishbone-r';
  if (cls.includes('fishbone')) return 'fishbone-l';
  if (cls.includes('treetable')) return 'treetable';
  if (cls.includes('spreadsheet') || cls.includes('grid')) return 'matrix';
  return 'both';
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function parseDataUrl(dataUrl: string): { mime: string; ext: string; bytes: Uint8Array } | null {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext =
    mime.includes('png')
      ? 'png'
      : mime.includes('jpeg') || mime.includes('jpg')
      ? 'jpg'
      : mime.includes('webp')
      ? 'webp'
      : mime.includes('svg')
      ? 'svg'
      : 'bin';
  try {
    return { mime, ext, bytes: base64ToBytes(match[2]) };
  } catch {
    return null;
  }
}

function mimeFromExt(pathName: string): string {
  const lower = pathName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

// ==================== Native .xmind Codec ====================

interface XmindTopicJson {
  id: string;
  class?: string;
  title: string;
  structureClass?: string;
  branch?: 'folded';
  position?: { x: number; y: number };
  notes?: { plain?: { content: string } };
  labels?: string[];
  markers?: Array<{ markerId: string }>;
  href?: string;
  image?: { src: string; width?: number; height?: number };
  children?: {
    attached?: XmindTopicJson[];
    detached?: XmindTopicJson[];
    callout?: XmindTopicJson[];
    summary?: XmindTopicJson[];
  };
  summaries?: Array<{ id: string; range: string; topicId: string }>;
  boundaries?: Array<{ id: string; range: string; title?: string }>;
  extensions?: Array<{ provider: string; content: unknown }>;
  style?: { properties?: Record<string, string> };
}

interface XmindRelationshipJson {
  id: string;
  end1Id: string;
  end2Id: string;
  title?: string;
}

interface XmindSheetJson {
  id: string;
  class: 'sheet';
  title: string;
  rootTopic: XmindTopicJson;
  relationships?: XmindRelationshipJson[];
}

function parseXmindRange(range: string): { start: number; end: number; isMaster: boolean } {
  const trimmed = (range || '').trim();
  if (trimmed === '(master)' || trimmed === 'master') {
    return { start: 0, end: 0, isMaster: true };
  }
  const m = /\((\d+)\s*,\s*(\d+)\)/.exec(trimmed);
  if (m) {
    const start = Number(m[1]);
    const end = Math.max(start, Number(m[2]));
    return { start, end, isMaster: false };
  }
  return { start: 0, end: 0, isMaster: false };
}

const SHAPE_TO_XMIND_CLASS: Record<MindMapNodeShape, string> = {
  rounded: 'org.xmind.topicShape.roundedRect',
  rect: 'org.xmind.topicShape.rect',
  pill: 'org.xmind.topicShape.capsule',
  underline: 'org.xmind.topicShape.underline',
  none: 'org.xmind.topicShape.noBorder',
  parallelogram: 'org.xmind.topicShape.parallelogram',
  diamond: 'org.xmind.topicShape.diamond',
  hexagon: 'org.xmind.topicShape.hexagon',
  ellipse: 'org.xmind.topicShape.ellipse',
  cloud: 'org.xmind.topicShape.cloud',
  card: 'org.xmind.topicShape.card',
  database: 'org.xmind.topicShape.database',
  bracket: 'org.xmind.topicShape.bracket',
  flag: 'org.xmind.topicShape.flag',
  'arrow-right': 'org.xmind.topicShape.arrowRight',
  trapezoid: 'org.xmind.topicShape.trapezoid',
  'double-rect': 'org.xmind.topicShape.doubleRect',
  octagon: 'org.xmind.topicShape.octagon',
  bookmark: 'org.xmind.topicShape.bookmark',
  speech: 'org.xmind.topicShape.speech',
  'folded-note': 'org.xmind.topicShape.foldedNote',
  'accent-left': 'org.xmind.topicShape.accentLeft',
  'top-bracket': 'org.xmind.topicShape.topBracket',
  'circle-badge': 'org.xmind.topicShape.circleBadge',
  star: 'org.xmind.topicShape.star',
  heart: 'org.xmind.topicShape.heart',
  shield: 'org.xmind.topicShape.shield',
  document: 'org.xmind.topicShape.document',
  'multi-doc': 'org.xmind.topicShape.multiDoc',
  waterdrop: 'org.xmind.topicShape.waterdrop',
  quote: 'org.xmind.topicShape.quote',
  'curly-box': 'org.xmind.topicShape.curlyBox',
};

const XMIND_CLASS_TO_SHAPE = new Map<string, MindMapNodeShape>(
  (Object.entries(SHAPE_TO_XMIND_CLASS) as Array<[MindMapNodeShape, string]>).map(([k, v]) => [v, k])
);

const BRANCH_STYLE_TO_XMIND_CLASS: Record<MindMapBranchStyle, string> = {
  curve: 'org.xmind.branchConnection.curve',
  elbow: 'org.xmind.branchConnection.elbow',
  'rounded-elbow': 'org.xmind.branchConnection.roundedElbow',
  straight: 'org.xmind.branchConnection.straight',
  'step-chamfer': 'org.xmind.branchConnection.stepChamfer',
  'organic-wave': 'org.xmind.branchConnection.organicWave',
  arc: 'org.xmind.branchConnection.arc',
};

const XMIND_CLASS_TO_BRANCH_STYLE = new Map<string, MindMapBranchStyle>([
  ['org.xmind.branchConnection.curve', 'curve'],
  ['org.xmind.branchConnection.bight', 'curve'],
  ['org.xmind.branchConnection.elbow', 'elbow'],
  ['org.xmind.branchConnection.roundedElbow', 'rounded-elbow'],
  ['org.xmind.branchConnection.straight', 'straight'],
  ['org.xmind.branchConnection.stepChamfer', 'step-chamfer'],
  ['org.xmind.branchConnection.organicWave', 'organic-wave'],
  ['org.xmind.branchConnection.arc', 'arc'],
  ['org.xmind.branchConnection.arrowedCurve', 'curve'],
]);

const LINE_STYLE_TO_XMIND = new Map<MindMapNodeLineStyle, string>(
  LINE_PATTERN_SPECS.map((p) => [p.id, p.xmindName])
);
const XMIND_TO_LINE_STYLE = new Map<string, MindMapNodeLineStyle>([
  ['solid', 'solid'],
  ['dash', 'dashed'],
  ['dashed', 'dashed'],
  ['dot', 'dotted'],
  ['dotted', 'dotted'],
  ['dash-dot', 'dash-dot'],
  ['dash-dot-dot', 'dash-dot-dot'],
  ['double', 'double'],
]);

const ARROW_TO_XMIND = new Map<MindMapArrowShape, string>(
  ARROW_SHAPE_SPECS.map((a) => [a.id, a.xmindClass])
);
const XMIND_TO_ARROW = new Map<string, MindMapArrowShape>(
  ARROW_SHAPE_SPECS.map((a) => [a.xmindClass, a.id])
);

function serializeNodeStyleToXmindProperties(style?: MindMapNodeStyle): Record<string, string> {
  if (!style) return {};
  const props: Record<string, string> = {};
  if (style.background) {
    props['svg:fill'] = style.background === 'transparent' ? 'none' : style.background;
  }
  if (style.borderColor) {
    props['border-line-color'] = style.borderColor === 'transparent' ? 'none' : style.borderColor;
  }
  if (typeof style.borderWidth === 'number' && Number.isFinite(style.borderWidth)) {
    props['border-line-width'] = `${style.borderWidth}pt`;
  }
  if (style.lineStyle) {
    props['border-line-pattern'] = LINE_STYLE_TO_XMIND.get(style.lineStyle) ?? 'solid';
  }
  if (style.color) {
    props['fo:color'] = style.color;
  }
  if (typeof style.fontSize === 'number' && Number.isFinite(style.fontSize)) {
    props['fo:font-size'] = `${style.fontSize}pt`;
  }
  if (typeof style.bold === 'boolean') {
    props['fo:font-weight'] = style.bold ? 'bold' : 'normal';
  }
  if (typeof style.italic === 'boolean') {
    props['fo:font-style'] = style.italic ? 'italic' : 'normal';
  }
  if (style.textAlign) {
    props['fo:text-align'] = style.textAlign;
  }
  if (style.textTransform && style.textTransform !== 'none') {
    props['fo:text-transform'] = style.textTransform;
  }
  const decorations: string[] = [];
  if (style.underline) decorations.push('underline');
  if (style.strikethrough) decorations.push('line-through');
  if (decorations.length > 0) {
    props['fo:text-decoration'] = decorations.join(' ');
  } else if (style.underline === false || style.strikethrough === false) {
    props['fo:text-decoration'] = 'none';
  }
  if (style.shape && SHAPE_TO_XMIND_CLASS[style.shape]) {
    props['shape-class'] = SHAPE_TO_XMIND_CLASS[style.shape];
  }
  if (typeof style.fixedWidth === 'number' && Number.isFinite(style.fixedWidth)) {
    props['svg:width'] = `${Math.round(style.fixedWidth)}`;
  }
  if (style.branchColor) {
    props['line-color'] = style.branchColor;
  }
  if (typeof style.branchLineWidth === 'number' && Number.isFinite(style.branchLineWidth)) {
    props['line-width'] = `${style.branchLineWidth}pt`;
  }
  if (style.branchLineStyle && BRANCH_STYLE_TO_XMIND_CLASS[style.branchLineStyle]) {
    props['line-class'] = BRANCH_STYLE_TO_XMIND_CLASS[style.branchLineStyle];
  }
  if (style.branchLinePattern) {
    props['line-pattern'] = LINE_STYLE_TO_XMIND.get(style.branchLinePattern) ?? 'solid';
  }
  if (style.branchArrowEnd) {
    props['arrow-end-class'] = ARROW_TO_XMIND.get(style.branchArrowEnd) ?? 'org.xmind.arrowShape.none';
  }
  return props;
}

function parseNumericUnit(val?: string): number | undefined {
  if (!val) return undefined;
  const n = parseFloat(val);
  return Number.isFinite(n) ? n : undefined;
}

function deserializeXmindStyleProperties(props?: Record<string, string>): MindMapNodeStyle {
  if (!props || typeof props !== 'object') return {};
  const style: MindMapNodeStyle = {};

  if (typeof props['svg:fill'] === 'string' && props['svg:fill'].trim()) {
    const v = props['svg:fill'].trim();
    style.background = v.toLowerCase() === 'none' ? 'transparent' : v;
  }
  if (typeof props['border-line-color'] === 'string' && props['border-line-color'].trim()) {
    const v = props['border-line-color'].trim();
    style.borderColor = v.toLowerCase() === 'none' ? 'transparent' : v;
  }
  const bw = parseNumericUnit(props['border-line-width']);
  if (bw !== undefined) {
    style.borderWidth = Math.max(0, Math.min(MAX_STROKE_WIDTH, Math.round(bw)));
  }
  if (typeof props['border-line-pattern'] === 'string') {
    const mapped = XMIND_TO_LINE_STYLE.get(props['border-line-pattern'].trim().toLowerCase());
    if (mapped) style.lineStyle = mapped;
  }
  if (typeof props['fo:color'] === 'string' && props['fo:color'].trim()) {
    style.color = props['fo:color'].trim();
  }
  const fs = parseNumericUnit(props['fo:font-size']);
  if (fs !== undefined) {
    style.fontSize = Math.max(8, Math.min(72, Math.round(fs)));
  }
  if (typeof props['fo:font-weight'] === 'string') {
    const fw = props['fo:font-weight'].trim().toLowerCase();
    const fwNum = Number(fw);
    if (fw === 'bold' || (Number.isFinite(fwNum) && fwNum >= 600)) {
      style.bold = true;
    } else if (fw === 'normal' || (Number.isFinite(fwNum) && fwNum > 0 && fwNum < 600)) {
      style.bold = false;
    }
  }
  if (typeof props['fo:font-style'] === 'string') {
    const fsty = props['fo:font-style'].trim().toLowerCase();
    if (fsty === 'italic' || fsty === 'oblique') {
      style.italic = true;
    } else if (fsty === 'normal') {
      style.italic = false;
    }
  }
  if (typeof props['fo:text-align'] === 'string') {
    const ta = props['fo:text-align'].trim().toLowerCase();
    if (ta === 'left' || ta === 'center' || ta === 'right') {
      style.textAlign = ta as MindMapTextAlign;
    }
  }
  if (typeof props['fo:text-transform'] === 'string') {
    const tt = props['fo:text-transform'].trim().toLowerCase();
    if (tt === 'uppercase' || tt === 'lowercase' || tt === 'capitalize' || tt === 'none') {
      style.textTransform = tt as MindMapTextTransform;
    }
  }
  if (typeof props['fo:text-decoration'] === 'string') {
    const tokens = props['fo:text-decoration'].trim().toLowerCase().split(/\s+/);
    if (tokens.includes('underline')) style.underline = true;
    if (tokens.includes('line-through')) style.strikethrough = true;
  }
  if (typeof props['shape-class'] === 'string') {
    const mappedShape = XMIND_CLASS_TO_SHAPE.get(props['shape-class'].trim());
    if (mappedShape) style.shape = mappedShape;
  }
  const fwPx = parseNumericUnit(props['svg:width']);
  const clampedFw = clampTopicFixedWidth(fwPx);
  if (clampedFw !== undefined) {
    style.fixedWidth = clampedFw;
  }
  if (typeof props['line-color'] === 'string' && props['line-color'].trim()) {
    style.branchColor = props['line-color'].trim();
  }
  const lw = parseNumericUnit(props['line-width']);
  if (lw !== undefined) {
    style.branchLineWidth = Math.max(1, Math.min(MAX_STROKE_WIDTH, Math.round(lw)));
  }
  if (typeof props['line-class'] === 'string') {
    const mappedBranch = XMIND_CLASS_TO_BRANCH_STYLE.get(props['line-class'].trim());
    if (mappedBranch) style.branchLineStyle = mappedBranch;
  }
  if (typeof props['line-pattern'] === 'string') {
    const mappedPat = XMIND_TO_LINE_STYLE.get(props['line-pattern'].trim().toLowerCase());
    if (mappedPat) style.branchLinePattern = mappedPat;
  }
  if (typeof props['arrow-end-class'] === 'string') {
    const mappedArr = XMIND_TO_ARROW.get(props['arrow-end-class'].trim());
    if (mappedArr) style.branchArrowEnd = mappedArr;
  }
  return style;
}

function serializeNodeToXmind(
  node: MindMapNode,
  resources: Map<string, Uint8Array>,
  fallbackStructure?: MindMapStructureType,
  detachedList?: XmindTopicJson[]
): XmindTopicJson {
  const out: XmindTopicJson = {
    id: node.id,
    class: 'topic',
    title: node.title || '',
  };

  const struct = node.structure ?? fallbackStructure;
  if (struct) {
    out.structureClass = STRUCTURE_TO_XMIND.get(struct) ?? 'org.xmind.ui.map.clockwise';
  }
  if (node.collapsed) out.branch = 'folded';
  if (node.note && node.note.trim()) {
    out.notes = { plain: { content: node.note } };
  }
  if (node.labels && node.labels.length > 0) {
    out.labels = [...node.labels];
  }
  if (node.markers && node.markers.length > 0) {
    out.markers = node.markers.map((id) => ({
      markerId: MARKER_BY_ID.get(id)?.xmindId ?? id,
    }));
  }
  if (node.link && node.link.trim()) {
    out.href = node.link.trim();
  } else if (node.topicLinkId) {
    out.href = `xmind:#${node.topicLinkId}`;
  }

  if (node.image?.dataUrl) {
    const parsed = parseDataUrl(node.image.dataUrl);
    if (parsed) {
      const resPath = `resources/${node.id}.${parsed.ext}`;
      resources.set(resPath, parsed.bytes);
      out.image = {
        src: `xap:${resPath}`,
        width: Math.round(node.image.width),
        height: Math.round(node.image.height),
      };
    }
  }

  const extensions: Array<{ provider: string; content: unknown }> = [];
  if (node.numbering && node.numbering.pattern !== 'none') {
    extensions.push({ provider: 'org.xmind.ui.numbering', content: node.numbering });
  }
  if (node.task) {
    extensions.push({ provider: 'org.xmind.ui.task', content: node.task });
  }
  if (node.todo) {
    extensions.push({ provider: 'selfwork.todo', content: node.todo });
  }
  if (node.equation && node.equation.trim()) {
    extensions.push({ provider: 'org.xmind.ui.mathJax', content: [{ name: 'content', content: node.equation }] });
  }
  if (node.style && Object.keys(node.style).length > 0) {
    const xmindProps = serializeNodeStyleToXmindProperties(node.style);
    if (Object.keys(xmindProps).length > 0) {
      out.style = { properties: xmindProps };
    }
    extensions.push({ provider: 'selfwork.style', content: node.style });
  }
  if (node.attachments && node.attachments.length > 0) {
    extensions.push({ provider: 'selfwork.attachments', content: node.attachments });
  }
  if (
    node.image &&
    (node.image.rotation ||
      node.image.name ||
      node.image.borderStyle ||
      node.image.borderWidth !== undefined ||
      node.image.borderColor ||
      node.image.shadow ||
      node.image.opacity !== undefined)
  ) {
    extensions.push({
      provider: 'selfwork.imageMeta',
      content: {
        rotation: node.image.rotation,
        name: node.image.name,
        borderStyle: node.image.borderStyle,
        borderWidth: node.image.borderWidth,
        borderColor: node.image.borderColor,
        shadow: node.image.shadow,
        opacity: node.image.opacity,
      },
    });
  }
  if (node.boundaries && node.boundaries.length > 0) {
    extensions.push({
      provider: 'selfwork.boundaries',
      content: node.boundaries.map((b) => ({
        id: b.id,
        shape: b.shape,
        lineStyle: b.lineStyle,
        dashed: b.dashed,
        lineWidth: b.lineWidth,
        borderColor: b.borderColor,
        background: b.background,
        titleColor: b.titleColor,
        titleFontSize: b.titleFontSize,
      })),
    });
  }
  if (node.sticker || node.localPath || node.crossSheetLink) {
    extensions.push({
      provider: 'selfwork.nodeMeta',
      content: {
        ...(node.sticker ? { sticker: node.sticker } : {}),
        ...(node.localPath ? { localPath: node.localPath } : {}),
        ...(node.crossSheetLink ? { crossSheetLink: node.crossSheetLink } : {}),
      },
    });
  }
  if (extensions.length > 0) out.extensions = extensions;

  const attached = (node.children ?? []).map((c) => serializeNodeToXmind(c, resources));
  const calloutTopics: XmindTopicJson[] = (node.callouts ?? []).map((cal) => ({
    id: cal.id,
    class: 'topic',
    title: cal.title,
    position:
      cal.offsetX !== undefined || cal.offsetY !== undefined
        ? { x: cal.offsetX ?? 0, y: cal.offsetY ?? 0 }
        : undefined,
    extensions: [{ provider: 'selfwork.callout', content: cal }],
  }));
  const summaryTopics: XmindTopicJson[] = (node.summaries ?? []).map((sum) =>
    serializeNodeToXmind(sum.topic, resources)
  );

  if (
    attached.length > 0 ||
    calloutTopics.length > 0 ||
    summaryTopics.length > 0 ||
    (detachedList && detachedList.length > 0)
  ) {
    out.children = {};
    if (attached.length > 0) out.children.attached = attached;
    if (detachedList && detachedList.length > 0) out.children.detached = detachedList;
    if (calloutTopics.length > 0) out.children.callout = calloutTopics;
    if (summaryTopics.length > 0) out.children.summary = summaryTopics;
  }

  if (node.summaries && node.summaries.length > 0) {
    out.summaries = node.summaries.map((sum) => ({
      id: sum.id,
      range: `(${sum.rangeStart},${sum.rangeEnd})`,
      topicId: sum.topic.id,
    }));
  }

  if (node.boundaries && node.boundaries.length > 0) {
    out.boundaries = node.boundaries.map((b) => ({
      id: b.id,
      range: b.rangeType === 'parent' ? '(master)' : `(${b.rangeStart},${b.rangeEnd})`,
      title: b.title,
    }));
  }

  return out;
}

function deserializeXmindTopic(
  raw: XmindTopicJson,
  resources: Map<string, Uint8Array>,
  isRoot = false
): { node: MindMapNode; detached: MindMapFloatingNode[] } {
  const node: MindMapNode = {
    id: raw.id || `xm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: typeof raw.title === 'string' ? raw.title : '',
    ...(isRoot ? { isRoot: true } : {}),
  };

  if (!isRoot && raw.structureClass) {
    node.structure = mapXmindClassToStructure(raw.structureClass);
  }
  if (raw.branch === 'folded') node.collapsed = true;
  if (raw.notes?.plain?.content) node.note = raw.notes.plain.content;
  if (Array.isArray(raw.labels) && raw.labels.length > 0) {
    node.labels = raw.labels.filter((l): l is string => typeof l === 'string' && l.length > 0);
  }
  if (Array.isArray(raw.markers) && raw.markers.length > 0) {
    node.markers = raw.markers
      .map((m) => {
        const hit = MARKER_BY_XMIND_ID.get(m.markerId);
        return hit ? hit.id : MARKER_BY_ID.has(m.markerId) ? m.markerId : null;
      })
      .filter((id): id is string => Boolean(id));
  }
  if (typeof raw.href === 'string' && raw.href.trim()) {
    if (raw.href.startsWith('xmind:#')) {
      node.topicLinkId = raw.href.slice('xmind:#'.length);
    } else {
      node.link = raw.href;
    }
  }

  let imageRotation: number | undefined;
  let imageName: string | undefined;
  let imageBorderStyle: MindMapNodeLineStyle | undefined;
  let imageBorderWidth: number | undefined;
  let imageBorderColor: string | undefined;
  let imageShadow: boolean | undefined;
  let imageOpacity: number | undefined;
  const standardStyle = deserializeXmindStyleProperties(raw.style?.properties);
  let extStyle: MindMapNodeStyle | undefined;

  if (Array.isArray(raw.extensions)) {
    for (const ext of raw.extensions) {
      if (ext.provider === 'org.xmind.ui.numbering' && ext.content && typeof ext.content === 'object') {
        const cfg = ext.content as Record<string, unknown>;
        const pattern = cfg.pattern;
        if (typeof pattern === 'string' && VALID_NUMBERING_PATTERNS.has(pattern)) {
          node.numbering = {
            pattern: pattern as MindMapNumberingPattern,
            tiered: Boolean(cfg.tiered),
            startsHere: Boolean(cfg.startsHere),
            prefix: typeof cfg.prefix === 'string' ? cfg.prefix : undefined,
            suffix: typeof cfg.suffix === 'string' ? cfg.suffix : undefined,
            ...(typeof cfg.gap === 'number' && Number.isFinite(cfg.gap)
              ? { gap: clampNumberingGap(cfg.gap) }
              : {}),
          };
        }
      } else if (ext.provider === 'org.xmind.ui.task' && ext.content && typeof ext.content === 'object') {
        const t = ext.content as Record<string, unknown>;
        const status =
          t.status === 'done' || t.status === 'doing' || t.status === 'todo'
            ? t.status
            : 'todo';
        node.task = {
          status,
          priority: typeof t.priority === 'number' ? (Math.min(7, Math.max(1, t.priority)) as 1 | 2 | 3 | 4 | 5 | 6 | 7) : undefined,
          progress: typeof t.progress === 'number' ? t.progress : undefined,
          startDate: typeof t.startDate === 'string' ? t.startDate : undefined,
          endDate: typeof t.endDate === 'string' ? t.endDate : undefined,
          assignee: typeof t.assignee === 'string' ? t.assignee : undefined,
        };
      } else if (ext.provider === 'selfwork.todo' && ext.content && typeof ext.content === 'object') {
        node.todo = { checked: Boolean((ext.content as Record<string, unknown>).checked) };
      } else if (ext.provider === 'org.xmind.ui.mathJax') {
        if (Array.isArray(ext.content)) {
          const item = ext.content.find((c: unknown) => typeof c === 'object' && c !== null && 'content' in c) as
            | { content?: string }
            | undefined;
          if (item?.content) node.equation = String(item.content);
        } else if (typeof ext.content === 'string') {
          node.equation = ext.content;
        }
      } else if (ext.provider === 'selfwork.style' && ext.content && typeof ext.content === 'object') {
        extStyle = ext.content as MindMapNodeStyle;
      } else if (ext.provider === 'selfwork.attachments' && Array.isArray(ext.content)) {
        node.attachments = ext.content as MindMapNode['attachments'];
      } else if (ext.provider === 'selfwork.nodeMeta' && ext.content && typeof ext.content === 'object') {
        const meta = ext.content as Record<string, unknown>;
        if (typeof meta.sticker === 'string' && meta.sticker.trim()) {
          node.sticker = meta.sticker.trim();
        }
        if (typeof meta.localPath === 'string' && meta.localPath.trim()) {
          node.localPath = meta.localPath.trim();
        }
        if (meta.crossSheetLink && typeof meta.crossSheetLink === 'object') {
          const csl = meta.crossSheetLink as Record<string, unknown>;
          if (typeof csl.sheetId === 'string' && typeof csl.nodeId === 'string') {
            node.crossSheetLink = {
              ...(typeof csl.docId === 'string' ? { docId: csl.docId } : {}),
              sheetId: csl.sheetId,
              nodeId: csl.nodeId,
            };
          }
        }
      } else if (ext.provider === 'selfwork.imageMeta' && ext.content && typeof ext.content === 'object') {
        const im = ext.content as Record<string, unknown>;
        if (typeof im.rotation === 'number') imageRotation = im.rotation;
        if (typeof im.name === 'string') imageName = im.name;
        if (
          im.borderStyle === 'solid' ||
          im.borderStyle === 'dashed' ||
          im.borderStyle === 'dotted' ||
          im.borderStyle === 'dash-dot' ||
          im.borderStyle === 'dash-dot-dot' ||
          im.borderStyle === 'double'
        ) {
          imageBorderStyle = im.borderStyle;
        }
        if (typeof im.borderWidth === 'number') {
          imageBorderWidth = Math.max(0, Math.min(MAX_STROKE_WIDTH, Math.round(im.borderWidth)));
        }
        if (typeof im.borderColor === 'string') imageBorderColor = im.borderColor;
        if (typeof im.shadow === 'boolean') imageShadow = im.shadow;
        if (typeof im.opacity === 'number') {
          imageOpacity = Math.max(0.1, Math.min(1, im.opacity));
        }
      }
    }
  }

  const mergedStyle: MindMapNodeStyle = {
    ...standardStyle,
    ...(extStyle ?? {}),
  };
  if (Object.keys(mergedStyle).length > 0) {
    node.style = mergedStyle;
  }

  if (raw.image?.src) {
    const key = raw.image.src.replace(/^xap:/, '').replace(/^\/+/, '');
    const resBytes = resources.get(key);
    if (resBytes) {
      const mime = mimeFromExt(key);
      node.image = {
        dataUrl: `data:${mime};base64,${bytesToBase64(resBytes)}`,
        width: raw.image.width ?? 140,
        height: raw.image.height ?? 90,
        rotation: imageRotation,
        name: imageName ?? key.split('/').pop(),
        borderStyle: imageBorderStyle,
        borderWidth: imageBorderWidth,
        borderColor: imageBorderColor,
        shadow: imageShadow,
        opacity: imageOpacity,
      };
    }
  }

  if (Array.isArray(raw.children?.attached) && raw.children.attached.length > 0) {
    node.children = raw.children.attached.map((c) => deserializeXmindTopic(c, resources, false).node);
  }

  if (Array.isArray(raw.children?.callout) && raw.children.callout.length > 0) {
    node.callouts = raw.children.callout.map((calTopic): MindMapCallout => {
      const extCallout = calTopic.extensions?.find((e) => e.provider === 'selfwork.callout')?.content;
      if (extCallout && typeof extCallout === 'object') {
        return { ...(extCallout as MindMapCallout), id: calTopic.id, title: calTopic.title };
      }
      return {
        id: calTopic.id || `cal-${Math.random().toString(36).slice(2, 7)}`,
        title: calTopic.title || '标注',
        offsetX: calTopic.position?.x,
        offsetY: calTopic.position?.y,
      };
    });
  }

  if (Array.isArray(raw.summaries) && raw.summaries.length > 0) {
    const sumTopicMap = new Map<string, MindMapNode>();
    for (const st of raw.children?.summary ?? []) {
      const parsed = deserializeXmindTopic(st, resources, false).node;
      sumTopicMap.set(parsed.id, parsed);
    }
    const builtSummaries: MindMapSummary[] = [];
    for (const s of raw.summaries) {
      const parsedRange = parseXmindRange(s.range);
      const topic = sumTopicMap.get(s.topicId) ?? {
        id: s.topicId || `sum-t-${Math.random().toString(36).slice(2, 6)}`,
        title: '概要',
      };
      builtSummaries.push({
        id: s.id || `sum-${Math.random().toString(36).slice(2, 6)}`,
        rangeStart: parsedRange.start,
        rangeEnd: parsedRange.end,
        topic,
      });
    }
    if (builtSummaries.length > 0) node.summaries = builtSummaries;
  }

  if (Array.isArray(raw.boundaries) && raw.boundaries.length > 0) {
    const extBoundaryList = raw.extensions?.find((e) => e.provider === 'selfwork.boundaries')?.content;
    const extBoundaryMap = new Map<string, Partial<MindMapBoundary>>();
    if (Array.isArray(extBoundaryList)) {
      for (const item of extBoundaryList) {
        if (item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string') {
          extBoundaryMap.set((item as { id: string }).id, item as Partial<MindMapBoundary>);
        }
      }
    }
    node.boundaries = raw.boundaries.map((b): MindMapBoundary => {
      const r = parseXmindRange(b.range);
      const extB = b.id ? extBoundaryMap.get(b.id) : undefined;
      return {
        ...(extB ?? {}),
        id: b.id || `bnd-${Math.random().toString(36).slice(2, 6)}`,
        rangeStart: r.start,
        rangeEnd: r.end,
        rangeType: r.isMaster ? 'parent' : 'children',
        title: b.title,
      };
    });
  }

  const detached: MindMapFloatingNode[] = [];
  if (isRoot && Array.isArray(raw.children?.detached)) {
    raw.children.detached.forEach((dt, idx) => {
      const parsed = deserializeXmindTopic(dt, resources, false).node;
      detached.push({
        id: `flt-${parsed.id}`,
        x: dt.position?.x ?? 520 + idx * 40,
        y: dt.position?.y ?? 240 + idx * 90,
        node: parsed,
      });
    });
  }

  return { node, detached };
}

interface SelfWorkXmindMeta {
  version: number;
  title: string;
  sheets: Record<
    string,
    {
      layout?: MindMapStructureType;
      branchStyle?: MindMapBranchStyle;
      globalBranchLineWidth?: number;
      rainbowBranch?: boolean;
      rainbowPaletteId?: string;
      branchColor?: string;
      canvasBg?: MindMapSheet['canvasBg'];
      canvasBgColor?: string;
      compactLayout?: boolean;
      taperedBranch?: boolean;
      justifyAlignment?: boolean;
      autoColorFloating?: boolean;
      autoColorRelationships?: boolean;
      globalFontFamily?: MindMapSheet['globalFontFamily'];
      cjkFontFamily?: MindMapSheet['cjkFontFamily'];
      skeletonId?: string;
      themeId?: string;
      zones?: MindMapZone[];
      relationships?: MindMapRelationship[];
      showTopicCount?: boolean;
      expandAllNotes?: boolean;
      dataMasking?: boolean;
    }
  >;
}

export async function exportDocumentToXmindBytes(doc: MindMapDocument): Promise<Uint8Array> {
  const normalized = normalizeDocumentSheets(doc);
  const sheets = normalized.sheets ?? [];
  const resources = new Map<string, Uint8Array>();
  const xmindSheets: XmindSheetJson[] = [];
  const swMeta: SelfWorkXmindMeta = { version: 1, title: normalized.title, sheets: {} };

  for (const sheet of sheets) {
    const detachedTopics: XmindTopicJson[] = (sheet.floatingTopics ?? []).map((ft) => {
      const t = serializeNodeToXmind(ft.node, resources);
      t.position = { x: Math.round(ft.x), y: Math.round(ft.y) };
      return t;
    });

    const rootTopic = serializeNodeToXmind(
      sheet.root,
      resources,
      sheet.layout ?? 'both',
      detachedTopics
    );

    const relationships: XmindRelationshipJson[] = (sheet.relationships ?? []).map((r) => ({
      id: r.id,
      end1Id: r.sourceId,
      end2Id: r.targetId,
      ...(r.label ? { title: r.label } : {}),
    }));

    xmindSheets.push({
      id: sheet.id,
      class: 'sheet',
      title: sheet.title || sheet.root.title || '画布',
      rootTopic,
      ...(relationships.length > 0 ? { relationships } : {}),
    });

    swMeta.sheets[sheet.id] = {
      layout: sheet.layout,
      branchStyle: sheet.branchStyle,
      globalBranchLineWidth: sheet.globalBranchLineWidth,
      rainbowBranch: sheet.rainbowBranch,
      rainbowPaletteId: sheet.rainbowPaletteId,
      branchColor: sheet.branchColor,
      canvasBg: sheet.canvasBg,
      canvasBgColor: sheet.canvasBgColor,
      compactLayout: sheet.compactLayout,
      taperedBranch: sheet.taperedBranch,
      justifyAlignment: sheet.justifyAlignment,
      autoColorFloating: sheet.autoColorFloating,
      autoColorRelationships: sheet.autoColorRelationships,
      globalFontFamily: sheet.globalFontFamily,
      cjkFontFamily: sheet.cjkFontFamily,
      skeletonId: sheet.skeletonId,
      themeId: sheet.themeId,
      zones: sheet.zones,
      relationships: sheet.relationships,
      showTopicCount: sheet.showTopicCount,
      expandAllNotes: sheet.expandAllNotes,
      dataMasking: sheet.dataMasking,
    };
  }

  const manifestEntries: Record<string, Record<string, unknown>> = {
    'content.json': {},
    'metadata.json': {},
    'selfwork-meta.json': {},
  };
  for (const key of resources.keys()) {
    manifestEntries[key] = {};
  }

  const metadata = {
    creator: { name: 'SelfWork MindMap', version: '2.0.0' },
    activeSheetId: normalized.activeSheetId ?? sheets[0]?.id,
  };

  const zipEntries: ZipEntryInput[] = [
    { name: 'content.json', data: textEncoder.encode(JSON.stringify(xmindSheets, null, 2)) },
    { name: 'metadata.json', data: textEncoder.encode(JSON.stringify(metadata, null, 2)) },
    { name: 'manifest.json', data: textEncoder.encode(JSON.stringify({ 'file-entries': manifestEntries }, null, 2)) },
    { name: 'selfwork-meta.json', data: textEncoder.encode(JSON.stringify(swMeta, null, 2)) },
  ];

  for (const [resPath, resData] of resources.entries()) {
    zipEntries.push({ name: resPath, data: resData });
  }

  return encodeZip(zipEntries);
}

export async function importXmindBytesToDocument(
  bytes: Uint8Array,
  fallbackTitle = '导入的 Xmind 导图'
): Promise<CodecResult<ImportedMindMapPayload>> {
  const decoded = await decodeZip(bytes);
  if (!decoded.ok) {
    return { ok: false, error: decoded.error };
  }

  const contentBytes = decoded.entries.get('content.json');
  if (!contentBytes) {
    if (decoded.entries.has('content.xml')) {
      return { ok: false, error: 'LEGACY_XMIND_8_XML_UNSUPPORTED' };
    }
    return { ok: false, error: 'MISSING_XMIND_CONTENT_JSON' };
  }

  let parsedSheets: unknown;
  try {
    parsedSheets = JSON.parse(textDecoder.decode(contentBytes));
  } catch {
    return { ok: false, error: 'INVALID_XMIND_CONTENT_JSON' };
  }

  if (!Array.isArray(parsedSheets) || parsedSheets.length === 0) {
    return { ok: false, error: 'EMPTY_XMIND_WORKBOOK' };
  }

  let swMeta: SelfWorkXmindMeta | null = null;
  const swMetaBytes = decoded.entries.get('selfwork-meta.json');
  if (swMetaBytes) {
    try {
      swMeta = JSON.parse(textDecoder.decode(swMetaBytes)) as SelfWorkXmindMeta;
    } catch {
      swMeta = null;
    }
  }

  const sheets: MindMapSheet[] = [];
  for (let i = 0; i < parsedSheets.length; i++) {
    const rawSheet = parsedSheets[i] as Partial<XmindSheetJson>;
    if (!rawSheet || !rawSheet.rootTopic || typeof rawSheet.rootTopic !== 'object') {
      continue;
    }
    const sheetId = rawSheet.id || `sheet-${i + 1}`;
    const { node: root, detached } = deserializeXmindTopic(
      rawSheet.rootTopic,
      decoded.entries,
      true
    );
    const meta = swMeta?.sheets?.[sheetId];

    const baseRels: MindMapRelationship[] = (rawSheet.relationships ?? [])
      .filter((r) => Boolean(r.end1Id && r.end2Id))
      .map((r) => ({
        id: r.id || `rel-${Math.random().toString(36).slice(2, 7)}`,
        sourceId: r.end1Id,
        targetId: r.end2Id,
        label: r.title,
        style: 'curve',
        arrowEnd: 'arrow',
      }));

    sheets.push({
      id: sheetId,
      title: rawSheet.title || root.title || `画布 ${i + 1}`,
      root,
      floatingTopics: detached,
      relationships: meta?.relationships ?? baseRels,
      zones: meta?.zones ?? [],
      layout: meta?.layout ?? mapXmindClassToStructure(rawSheet.rootTopic.structureClass),
      branchStyle: meta?.branchStyle ?? 'curve',
      globalBranchLineWidth: meta?.globalBranchLineWidth,
      rainbowBranch: meta?.rainbowBranch ?? true,
      rainbowPaletteId: meta?.rainbowPaletteId,
      branchColor: meta?.branchColor ?? '#4F87FF',
      canvasBg: meta?.canvasBg ?? 'dots',
      canvasBgColor: meta?.canvasBgColor,
      compactLayout: meta?.compactLayout ?? false,
      taperedBranch: meta?.taperedBranch ?? false,
      justifyAlignment: meta?.justifyAlignment ?? false,
      autoColorFloating: meta?.autoColorFloating ?? false,
      autoColorRelationships: meta?.autoColorRelationships ?? false,
      globalFontFamily: meta?.globalFontFamily ?? 'system',
      cjkFontFamily: meta?.cjkFontFamily,
      skeletonId: meta?.skeletonId,
      themeId: meta?.themeId,
      showTopicCount: meta?.showTopicCount ?? false,
      expandAllNotes: meta?.expandAllNotes ?? false,
      dataMasking: meta?.dataMasking ?? false,
    });
  }

  if (sheets.length === 0) {
    return { ok: false, error: 'NO_VALID_XMIND_SHEETS' };
  }

  return {
    ok: true,
    value: {
      title: swMeta?.title || sheets[0].root.title || fallbackTitle,
      sheets,
    },
  };
}

// ==================== OPML 2.0 Codec ====================

export function escapeXml(str: string): string {
  // Strip XML 1.0 illegal control characters (0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F, 0xFFFE, 0xFFFF)
  return str
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str: string): string {
  return str
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

export function sheetToOpml(sheet: MindMapSheet): string {
  const renderOutline = (node: MindMapNode, indent: string): string => {
    const attrs: string[] = [`text="${escapeXml(node.title)}"`];
    if (node.note && node.note.trim()) attrs.push(`_note="${escapeXml(node.note)}"`);
    if (node.link && node.link.trim()) attrs.push(`url="${escapeXml(node.link)}"`);
    if (node.todo) attrs.push(`_status="${node.todo.checked ? 'checked' : 'unchecked'}"`);
    const children = node.children ?? [];
    if (children.length === 0) {
      return `${indent}<outline ${attrs.join(' ')} />`;
    }
    const inner = children.map((c) => renderOutline(c, `${indent}  `)).join('\n');
    return `${indent}<outline ${attrs.join(' ')}>\n${inner}\n${indent}</outline>`;
  };

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXml(sheet.title || sheet.root.title)}</title>`,
    '  </head>',
    '  <body>',
    renderOutline(sheet.root, '    '),
    '  </body>',
    '</opml>',
  ].join('\n');
}

function parseXmlAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(attrText)) !== null) {
    attrs[m[1]] = unescapeXml(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

export function opmlToSheet(xmlText: string): CodecResult<MindMapSheet> {
  const trimmed = xmlText.replace(/^\uFEFF/, '').trim();
  if (!trimmed || !/<opml[\s>]/i.test(trimmed)) {
    return { ok: false, error: 'INVALID_OPML_DOCUMENT' };
  }

  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(trimmed);
  if (!bodyMatch) {
    return { ok: false, error: 'MISSING_OPML_BODY' };
  }

  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(trimmed);
  const docTitle = titleMatch ? unescapeXml(titleMatch[1].trim()) : 'OPML 导入导图';

  const bodyContent = bodyMatch[1];
  const tagRegex = /<\/outline\s*>|<outline\b([^>]*?)(\/?)>/gi;
  const topNodes: MindMapNode[] = [];
  const stack: MindMapNode[] = [];
  let seq = 1;
  let m: RegExpExecArray | null;

  while ((m = tagRegex.exec(bodyContent)) !== null) {
    const full = m[0];
    if (full.startsWith('</')) {
      if (stack.length === 0) return { ok: false, error: 'UNBALANCED_OPML_OUTLINE' };
      stack.pop();
      continue;
    }
    const attrs = parseXmlAttributes(m[1] || '');
    const selfClosing = m[2] === '/';
    const node: MindMapNode = {
      id: `opml-${Date.now()}-${seq++}`,
      title: attrs.text || attrs.title || '未命名节点',
      ...(attrs._note ? { note: attrs._note } : {}),
      ...(attrs.url || attrs.htmlUrl ? { link: attrs.url || attrs.htmlUrl } : {}),
      ...(attrs._status === 'checked' || attrs._status === 'unchecked'
        ? { todo: { checked: attrs._status === 'checked' } }
        : {}),
    };
    if (stack.length > 0) {
      const parent = stack[stack.length - 1];
      if (!parent.children) parent.children = [];
      parent.children.push(node);
    } else {
      topNodes.push(node);
    }
    if (!selfClosing) {
      stack.push(node);
    }
  }

  if (stack.length !== 0 || topNodes.length === 0) {
    return { ok: false, error: 'MALFORMED_OR_EMPTY_OPML' };
  }

  const root: MindMapNode =
    topNodes.length === 1
      ? { ...topNodes[0], isRoot: true }
      : { id: `opml-root-${Date.now()}`, title: docTitle, isRoot: true, children: topNodes };

  return {
    ok: true,
    value: {
      id: `sheet-opml-${Date.now()}`,
      title: root.title || docTitle,
      root,
      relationships: [],
      floatingTopics: [],
      zones: [],
      layout: 'right',
      branchStyle: 'curve',
    },
  };
}

// ==================== Complete Markdown Codec ====================

export function treeToMarkdown(node: MindMapNode, depth = 0): string {
  const todoPrefix = node.todo ? (node.todo.checked ? '[x] ' : '[ ] ') : '';
  const tagsSuffix =
    node.labels && node.labels.length > 0
      ? ` (${node.labels.map((l) => `#${l}`).join(' ')})`
      : '';
  const titleBody =
    node.link && node.link.trim()
      ? `[${node.title}](${node.link.trim()})`
      : node.title;

  let line = '';
  if (depth === 0) {
    line = `# ${todoPrefix}${titleBody}${tagsSuffix}\n`;
  } else if (depth === 1) {
    line = `## ${todoPrefix}${titleBody}${tagsSuffix}\n`;
  } else {
    const indent = '  '.repeat(depth - 2);
    line = `${indent}- ${todoPrefix}${titleBody}${tagsSuffix}\n`;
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

function parseMarkdownDecoratedTitle(raw: string): Pick<MindMapNode, 'title' | 'todo' | 'labels' | 'link'> {
  let rest = raw.trim();
  let todo: MindMapNode['todo'];
  const todoMatch = /^\[([ xX])\]\s+/.exec(rest);
  if (todoMatch) {
    todo = { checked: todoMatch[1].toLowerCase() === 'x' };
    rest = rest.slice(todoMatch[0].length);
  }

  let labels: string[] | undefined;
  const tagGroup = /\s+\(((?:#[^\s#)]+\s*)+)\)$/.exec(rest);
  if (tagGroup) {
    labels = tagGroup[1]
      .split(/\s+/)
      .map((s) => s.replace(/^#/, '').trim())
      .filter(Boolean);
    rest = rest.slice(0, tagGroup.index).trim();
  }

  let link: string | undefined;
  const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(rest);
  if (linkMatch) {
    rest = linkMatch[1];
    link = linkMatch[2];
  }

  return {
    title: rest || '未命名节点',
    ...(todo ? { todo } : {}),
    ...(labels && labels.length > 0 ? { labels } : {}),
    ...(link ? { link } : {}),
  };
}

export function markdownToTree(mdText: string): MindMapNode {
  const lines = mdText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { id: `node-${Date.now()}`, title: '中心主题', isRoot: true };
  }

  let seq = 1;
  const root: MindMapNode = {
    id: `root-${Date.now()}`,
    title: '中心主题',
    isRoot: true,
    children: [],
  };
  const stack: Array<{ node: MindMapNode; depth: number }> = [{ node: root, depth: 0 }];
  let lastCreated: MindMapNode = root;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('> ')) {
      const noteLine = trimmed.slice(2);
      lastCreated.note = lastCreated.note ? `${lastCreated.note}\n${noteLine}` : noteLine;
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length - 1;
      const meta = parseMarkdownDecoratedTitle(headingMatch[2]);
      if (level === 0) {
        Object.assign(root, meta);
        stack.length = 0;
        stack.push({ node: root, depth: 0 });
        lastCreated = root;
        continue;
      }
      const node: MindMapNode = {
        id: `md-${Date.now()}-${seq++}`,
        ...meta,
        children: [],
      };
      while (stack.length > 0 && stack[stack.length - 1].depth >= level) {
        stack.pop();
      }
      const parent = stack[stack.length - 1]?.node ?? root;
      if (!parent.children) parent.children = [];
      parent.children.push(node);
      stack.push({ node, depth: level });
      lastCreated = node;
      continue;
    }

    const listMatch = /^(?:[-*]|\d+\.)\s+(.+)$/.exec(trimmed);
    if (listMatch) {
      const leadingWs = /^[\t ]*/.exec(rawLine)?.[0] ?? '';
      const leadingSpaces = leadingWs.replace(/\t/g, '  ').length;
      const listDepth = Math.max(2, 2 + Math.floor(leadingSpaces / 2));
      const meta = parseMarkdownDecoratedTitle(listMatch[1]);
      const node: MindMapNode = {
        id: `md-${Date.now()}-${seq++}`,
        ...meta,
        children: [],
      };
      while (stack.length > 0 && stack[stack.length - 1].depth >= listDepth) {
        stack.pop();
      }
      const parent = stack[stack.length - 1]?.node ?? root;
      if (!parent.children) parent.children = [];
      parent.children.push(node);
      stack.push({ node, depth: listDepth });
      lastCreated = node;
    }
  }

  return root;
}

// ==================== Full-Document JSON Codec ====================

export function exportDocumentToJson(doc: MindMapDocument): string {
  const normalized = normalizeDocumentSheets(doc);
  return JSON.stringify(
    {
      format: 'selfwork-mindmap-v2',
      title: normalized.title,
      activeSheetId: normalized.activeSheetId,
      sheets: normalized.sheets,
    },
    null,
    2
  );
}

export function importDocumentFromJson(jsonText: string): CodecResult<ImportedMindMapPayload> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, error: 'INVALID_JSON_SYNTAX' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'INVALID_JSON_PAYLOAD' };
  }
  const obj = parsed as Record<string, unknown>;

  if (Array.isArray(obj.sheets) && obj.sheets.length > 0) {
    const validSheets = obj.sheets.filter(
      (s): s is MindMapSheet =>
        Boolean(s && typeof s === 'object' && 'root' in s && typeof (s as MindMapSheet).root?.title === 'string')
    );
    if (validSheets.length === 0) {
      return { ok: false, error: 'EMPTY_SHEETS_IN_JSON' };
    }
    return {
      ok: true,
      value: {
        title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : validSheets[0].root.title,
        sheets: validSheets.map((s, idx) => ({
          ...s,
          id: s.id || `sheet-${idx + 1}`,
          layout: s.layout && VALID_STRUCTURE_SET.has(s.layout) ? s.layout : 'right',
        })),
      },
    };
  }

  if (typeof obj.title === 'string') {
    const node = parsed as MindMapNode;
    return {
      ok: true,
      value: {
        title: node.title || 'JSON 导入导图',
        sheets: [
          {
            id: `sheet-json-${Date.now()}`,
            title: node.title || '画布 1',
            root: { ...node, id: node.id || `root-${Date.now()}`, isRoot: true },
            relationships: [],
            floatingTopics: [],
            zones: [],
            layout: 'right',
            branchStyle: 'curve',
          },
        ],
      },
    };
  }

  return { ok: false, error: 'UNRECOGNIZED_MINDMAP_JSON' };
}

// ==================== High-Fidelity SVG Renderer ====================

function buildShapeSvg(
  shape: MindMapNodeShape,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  strokeWidth: number,
  dashAttr: string,
  isCutout = false
): string {
  const f = escapeXml(fill);
  const s = escapeXml(stroke);
  switch (shape) {
    case 'underline':
      return `<line x1="${x}" y1="${y + h}" x2="${x + w}" y2="${y + h}" stroke="${s}" stroke-width="${isCutout ? strokeWidth : Math.max(2, strokeWidth)}" ${dashAttr} />`;
    case 'none':
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="none" />`;
    case 'pill':
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'rect':
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'ellipse':
      return `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'diamond':
      return `<polygon points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'parallelogram':
      return `<polygon points="${x + 12},${y} ${x + w},${y} ${x + w - 12},${y + h} ${x},${y + h}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'hexagon':
      return `<polygon points="${x + 12},${y} ${x + w - 12},${y} ${x + w},${y + h / 2} ${x + w - 12},${y + h} ${x + 12},${y + h} ${x},${y + h / 2}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'trapezoid':
      return `<polygon points="${x + 10},${y} ${x + w - 10},${y} ${x + w},${y + h} ${x},${y + h}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'arrow-right':
      return `<polygon points="${x},${y} ${x + w - 12},${y} ${x + w},${y + h / 2} ${x + w - 12},${y + h} ${x},${y + h}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'flag':
      return `<polygon points="${x},${y} ${x + w},${y} ${x + w - 10},${y + h / 2} ${x + w},${y + h} ${x},${y + h}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'cloud':
      return `<g transform="translate(${x}, ${y})"><path d="${buildCloudBoundaryPath(w, h)}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /></g>`;
    case 'card':
      return isCutout
        ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`
        : `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /><rect x="${x}" y="${y}" width="${w}" height="4" rx="2" fill="${s}" /></g>`;
    case 'database':
      return `<g><rect x="${x}" y="${y + 4}" width="${w}" height="${Math.max(8, h - 8)}" rx="6" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" /><ellipse cx="${x + w / 2}" cy="${y + 5}" rx="${w / 2}" ry="5" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" /></g>`;
    case 'bracket':
      return `<path d="M ${x + 10} ${y} L ${x} ${y} L ${x} ${y + h} L ${x + 10} ${y + h} M ${x + w - 10} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x + w - 10} ${y + h}" fill="none" stroke="${s}" stroke-width="${isCutout ? strokeWidth : Math.max(1.8, strokeWidth)}" />`;
    case 'top-bracket':
      return `<path d="M ${x} ${y + 10} L ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + 10} M ${x} ${y + h - 10} L ${x} ${y + h} L ${x + w} ${y + h} L ${x + w} ${y + h - 10}" fill="none" stroke="${s}" stroke-width="${isCutout ? strokeWidth : Math.max(1.8, strokeWidth)}" />`;
    case 'double-rect':
      return isCutout
        ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`
        : `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /><rect x="${x + 4}" y="${y + 4}" width="${Math.max(4, w - 8)}" height="${Math.max(4, h - 8)}" rx="3" fill="none" stroke="${s}" stroke-width="${Math.max(1, strokeWidth * 0.65)}" /></g>`;
    case 'octagon': {
      const c = Math.min(10, w * 0.2, h * 0.28);
      return `<polygon points="${x + c},${y} ${x + w - c},${y} ${x + w},${y + c} ${x + w},${y + h - c} ${x + w - c},${y + h} ${x + c},${y + h} ${x},${y + h - c} ${x},${y + c}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    }
    case 'bookmark':
      return `<polygon points="${x},${y} ${x + w},${y} ${x + w},${y + h} ${x + w / 2},${y + h - 7} ${x},${y + h}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'speech': {
      const r = Math.min(8, h / 3);
      return `<path d="M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r - 4} Q ${x + w} ${y + h - 4} ${x + w - r} ${y + h - 4} H ${x + 22} L ${x + 12} ${y + h + 3} L ${x + 14} ${y + h - 4} H ${x + r} Q ${x} ${y + h - 4} ${x} ${y + h - r - 4} V ${y + r} Q ${x} ${y} ${x + r} ${y} Z" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    }
    case 'folded-note': {
      const fSize = Math.min(10, w * 0.2, h * 0.32);
      return isCutout
        ? `<polygon points="${x},${y} ${x + w - fSize},${y} ${x + w},${y + fSize} ${x + w},${y + h} ${x},${y + h}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`
        : `<g><polygon points="${x},${y} ${x + w - fSize},${y} ${x + w},${y + fSize} ${x + w},${y + h} ${x},${y + h}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /><polyline points="${x + w - fSize},${y} ${x + w - fSize},${y + fSize} ${x + w},${y + fSize}" fill="none" stroke="${s}" stroke-width="${Math.max(1, strokeWidth * 0.8)}" /></g>`;
    }
    case 'accent-left':
      return isCutout
        ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`
        : `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /><rect x="${x}" y="${y}" width="5" height="${h}" rx="2" fill="${s}" /></g>`;
    case 'circle-badge':
      return isCutout
        ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`
        : `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /><circle cx="${x + 10}" cy="${y + h / 2}" r="3.2" fill="${s}" /></g>`;
    case 'star': {
      const mx = x + w / 2;
      const my = y + h / 2;
      return `<polygon points="${mx},${y} ${x + w * 0.68},${y + h * 0.22} ${x + w},${y + h * 0.25} ${x + w * 0.84},${my} ${x + w},${y + h * 0.78} ${x + w * 0.68},${y + h * 0.82} ${mx},${y + h} ${x + w * 0.32},${y + h * 0.82} ${x},${y + h * 0.78} ${x + w * 0.16},${my} ${x},${y + h * 0.25} ${x + w * 0.32},${y + h * 0.22}" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    }
    case 'heart':
      return `<path d="M ${x + w / 2} ${y + h * 0.94} C ${x + w * 0.18} ${y + h * 0.78} ${x} ${y + h * 0.56} ${x} ${y + h * 0.32} C ${x} ${y + h * 0.1} ${x + w * 0.18} ${y} ${x + w * 0.34} ${y} C ${x + w * 0.44} ${y} ${x + w * 0.48} ${y + h * 0.1} ${x + w / 2} ${y + h * 0.18} C ${x + w * 0.52} ${y + h * 0.1} ${x + w * 0.56} ${y} ${x + w * 0.66} ${y} C ${x + w * 0.82} ${y} ${x + w} ${y + h * 0.1} ${x + w} ${y + h * 0.32} C ${x + w} ${y + h * 0.56} ${x + w * 0.82} ${y + h * 0.78} ${x + w / 2} ${y + h * 0.94} Z" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'shield':
      return `<path d="M ${x + w / 2} ${y} L ${x + w} ${y + h * 0.18} V ${y + h * 0.58} C ${x + w} ${y + h * 0.82} ${x + w * 0.74} ${y + h * 0.94} ${x + w / 2} ${y + h} C ${x + w * 0.26} ${y + h * 0.94} ${x} ${y + h * 0.82} ${x} ${y + h * 0.58} V ${y + h * 0.18} Z" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'document':
      return `<path d="M ${x} ${y + 4} Q ${x} ${y} ${x + 4} ${y} H ${x + w - 4} Q ${x + w} ${y} ${x + w} ${y + 4} V ${y + h - 6} Q ${x + w * 0.75} ${y + h + 3} ${x + w * 0.5} ${y + h - 5} T ${x} ${y + h - 4} Z" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'multi-doc':
      return isCutout
        ? `<path d="M ${x} ${y + 4} Q ${x} ${y} ${x + 4} ${y} H ${x + w - 6} Q ${x + w - 2} ${y} ${x + w - 2} ${y + 4} V ${y + h - 5} Q ${x + w * 0.72} ${y + h + 2} ${x + w * 0.48} ${y + h - 4} T ${x} ${y + h - 3} Z" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`
        : `<g><rect x="${x + 4}" y="${y - 3}" width="${Math.max(8, w - 4)}" height="${Math.max(8, h - 3)}" rx="4" fill="${f}" fill-opacity="0.55" stroke="${s}" stroke-width="${Math.max(1, strokeWidth * 0.8)}" /><path d="M ${x} ${y + 4} Q ${x} ${y} ${x + 4} ${y} H ${x + w - 6} Q ${x + w - 2} ${y} ${x + w - 2} ${y + 4} V ${y + h - 5} Q ${x + w * 0.72} ${y + h + 2} ${x + w * 0.48} ${y + h - 4} T ${x} ${y + h - 3} Z" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /></g>`;
    case 'waterdrop':
      return `<path d="M ${x} ${y + h / 2} C ${x + w * 0.16} ${y + h * 0.06} ${x + w * 0.42} ${y} ${x + w * 0.66} ${y} C ${x + w * 0.88} ${y} ${x + w} ${y + h * 0.22} ${x + w} ${y + h / 2} C ${x + w} ${y + h * 0.78} ${x + w * 0.88} ${y + h} ${x + w * 0.66} ${y + h} C ${x + w * 0.42} ${y + h} ${x + w * 0.16} ${y + h * 0.94} ${x} ${y + h / 2} Z" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
    case 'quote':
      return isCutout
        ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`
        : `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} /><path d="M ${x + 8} ${y + h * 0.34} Q ${x + 8} ${y + h * 0.22} ${x + 12} ${y + h * 0.22} M ${x + 13} ${y + h * 0.34} Q ${x + 13} ${y + h * 0.22} ${x + 17} ${y + h * 0.22}" fill="none" stroke="${s}" stroke-width="1.8" stroke-linecap="round" /></g>`;
    case 'curly-box': {
      const bw = Math.min(10, w * 0.16);
      const my = y + h / 2;
      return `<path d="M ${x + bw} ${y} Q ${x + bw * 0.45} ${y} ${x + bw * 0.45} ${y + h * 0.25} Q ${x + bw * 0.45} ${my} ${x} ${my} Q ${x + bw * 0.45} ${my} ${x + bw * 0.45} ${y + h * 0.75} Q ${x + bw * 0.45} ${y + h} ${x + bw} ${y + h} M ${x + w - bw} ${y} Q ${x + w - bw * 0.45} ${y} ${x + w - bw * 0.45} ${y + h * 0.25} Q ${x + w - bw * 0.45} ${my} ${x + w} ${my} Q ${x + w - bw * 0.45} ${my} ${x + w - bw * 0.45} ${y + h * 0.75} Q ${x + w - bw * 0.45} ${y + h} ${x + w - bw} ${y + h}" fill="none" stroke="${s}" stroke-width="${isCutout ? strokeWidth : Math.max(1.8, strokeWidth)}" stroke-linecap="round" />`;
    }
    default:
      return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${f}" stroke="${s}" stroke-width="${strokeWidth}" ${dashAttr} />`;
  }
}

export interface HighFidelitySvgOptions {
  sheet: MindMapSheet;
  numberingMap?: ReadonlyMap<string, string>;
  numberingEntryMap?: ReadonlyMap<string, NodeNumberingEntry>;
  dataMasking?: boolean;
  cropRect?: { x: number; y: number; width: number; height: number };
  layoutResult?: MindMapLayoutResult;
  customThemes?: MindMapColorThemePreset[];
}

export function buildHighFidelitySvg(
  options: HighFidelitySvgOptions
): { svg: string; width: number; height: number } {
  const { sheet, numberingMap, numberingEntryMap, dataMasking = false, cropRect, customThemes } = options;
  const computedNumberingEntries =
    numberingEntryMap ?? computeNodeNumberingEntryMap(sheet.root, sheet.floatingTopics);
  const themeProfile = resolveEffectiveThemeProfile({
    skeletonId: sheet.skeletonId,
    themeId: sheet.themeId,
    customThemes,
    branchColor: sheet.branchColor,
    canvasBgColor: sheet.canvasBgColor,
  });
  const result =
    options.layoutResult ??
    calculateFullDocumentLayout({
      root: sheet.root,
      floatingTopics: sheet.floatingTopics,
      layout: sheet.layout ?? 'right',
      branchStyle: sheet.branchStyle ?? 'curve',
      globalBranchLineWidth: sheet.globalBranchLineWidth,
      rainbowBranch: sheet.rainbowBranch ?? false,
      rainbowPaletteId: sheet.rainbowPaletteId,
      rootOffset: sheet.rootOffset,
      compactLayout: sheet.compactLayout,
      taperedBranch: sheet.taperedBranch,
      justifyAlignment: sheet.justifyAlignment,
      themeProfile,
    });

  const padding = 48;
  const bounds = { ...result.bounds };
  for (const z of sheet.zones ?? []) {
    bounds.minX = Math.min(bounds.minX, z.x);
    bounds.minY = Math.min(bounds.minY, z.y);
    bounds.maxX = Math.max(bounds.maxX, z.x + z.width);
    bounds.maxY = Math.max(bounds.maxY, z.y + (z.folded ? 34 : z.height));
  }

  const layoutById = new Map(result.layouts.map((l) => [l.node.id, l]));
  const allNodeRects = Array.from(layoutById.entries()).map(([id, l]) => ({
    id,
    rect: { x: l.x, y: l.y, width: l.width, height: l.height },
  }));
  const routedRelationships = (sheet.relationships ?? [])
    .map((rel, idx) => {
      const src = layoutById.get(rel.sourceId);
      const dst = layoutById.get(rel.targetId);
      if (!src || !dst) return null;
      const obstacles = allNodeRects
        .filter((item) => item.id !== rel.sourceId && item.id !== rel.targetId)
        .map((item) => item.rect);
      const routed = routeRelationshipGeometry({
        srcRect: { x: src.x, y: src.y, width: src.width, height: src.height },
        dstRect: { x: dst.x, y: dst.y, width: dst.width, height: dst.height },
        obstacles,
        rel,
        defaultStyle: themeProfile.roles.relationship.style,
      });
      if (!cropRect) {
        bounds.minX = Math.min(bounds.minX, routed.bounds.minX);
        bounds.minY = Math.min(bounds.minY, routed.bounds.minY);
        bounds.maxX = Math.max(bounds.maxX, routed.bounds.maxX);
        bounds.maxY = Math.max(bounds.maxY, routed.bounds.maxY);
      }
      return { rel, idx, routed };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  bounds.width = Math.max(200, bounds.maxX - bounds.minX);
  bounds.height = Math.max(200, bounds.maxY - bounds.minY);

  const viewMinX = cropRect ? cropRect.x : bounds.minX - padding;
  const viewMinY = cropRect ? cropRect.y : bounds.minY - padding;
  const svgW = Math.max(240, Math.ceil(cropRect ? cropRect.width : bounds.width + padding * 2));
  const svgH = Math.max(160, Math.ceil(cropRect ? cropRect.height : bounds.height + padding * 2));

  const bgColor = sheet.canvasBgColor || SURFACE_DEFAULT_CANVAS_BG[themeProfile.surfaceMode];
  const extraDefs: string[] = [];
  const appendSvgMarker = (id: string, shape: MindMapArrowShape | undefined, color: string): string => {
    const geom = resolveArrowMarkerGeometry(shape);
    if (!geom) return '';
    const fillAttr = geom.hollow ? escapeXml(bgColor) : escapeXml(color);
    const strokeAttr = geom.hollow ? ` stroke="${escapeXml(color)}" stroke-width="1.5"` : '';
    const shapeEl =
      geom.kind === 'circle'
        ? `<circle cx="${geom.cx}" cy="${geom.cy}" r="${geom.r}" fill="${fillAttr}"${strokeAttr} />`
        : geom.kind === 'rect'
        ? `<rect x="${geom.x}" y="${geom.y}" width="${geom.w}" height="${geom.h}" fill="${fillAttr}"${strokeAttr} />`
        : `<path d="${geom.d}" fill="${fillAttr}"${strokeAttr} />`;
    extraDefs.push(
      `<marker id="${id}" viewBox="${geom.viewBox}" refX="${geom.refX}" refY="${geom.refY}" markerWidth="${geom.markerWidth}" markerHeight="${geom.markerHeight}" orient="auto-start-reverse">${shapeEl}</marker>`
    );
    return id;
  };

  const doubleOuterW = (isDbl: boolean, w: number) =>
    isDbl && w > 0 ? Math.max(3.2, Number((w + 1.8).toFixed(2))) : w;
  const doubleCutW = (w: number) => Math.max(1.1, Number((w * 0.45).toFixed(2)));

  const zonesSvg = [...(sheet.zones ?? [])]
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((z) => {
      const zh = z.folded ? 34 : z.height;
      const stroke = z.color || '#38BDF8';
      const zWidth = z.lineWidth ?? 1.5;
      const zPat = z.lineStyle ?? (z.dashed === false ? 'solid' : 'dashed');
      const zIsDouble = zPat === 'double' && zWidth > 0;
      const zDashVal = resolveStrokeDashArray(zPat, zWidth);
      const dash = zDashVal ? `stroke-dasharray="${zDashVal}"` : '';
      const cutout = zIsDouble
        ? `<rect x="${z.x}" y="${z.y}" width="${z.width}" height="${zh}" rx="12" fill="none" stroke="${escapeXml(bgColor)}" stroke-width="${doubleCutW(zWidth)}" />`
        : '';
      const titleSvg = z.title
        ? `<text x="${z.x + 12}" y="${z.y + 18}" fill="${escapeXml(stroke)}" font-size="11" font-weight="600" font-family="system-ui, sans-serif">${escapeXml(z.title)}</text>`
        : '';
      return `<g><rect x="${z.x}" y="${z.y}" width="${z.width}" height="${zh}" rx="12" fill="${escapeXml(stroke)}" fill-opacity="${z.fillOpacity ?? 0.08}" stroke="${escapeXml(stroke)}" stroke-width="${doubleOuterW(zIsDouble, zWidth)}" ${dash} />${cutout}${titleSvg}</g>`;
    })
    .join('\n    ');

  const boundariesSvg = result.boundaries
    .map((b) => {
      const bTheme = themeProfile.roles.boundary;
      const stroke = b.boundary.borderColor || bTheme.borderColor;
      const fill = b.boundary.background || bTheme.background;
      const bw = b.boundary.lineWidth ?? bTheme.lineWidth;
      const bPat =
        b.boundary.lineStyle ??
        (b.boundary.dashed === false ? 'solid' : b.boundary.dashed === true ? 'dashed' : bTheme.lineStyle);
      const bDashVal = resolveStrokeDashArray(bPat, bw);
      const dash = bDashVal ? `stroke-dasharray="${bDashVal}"` : '';
      const bShape = b.boundary.shape ?? bTheme.shape;
      const bGeom = buildBoundaryOutlinePath(bShape, b.width, b.height);
      const bFillAttr = bGeom.closed && fill !== 'transparent' ? escapeXml(fill) : 'none';
      const bIsDouble = bPat === 'double' && !bGeom.inner && bw > 0;
      const cutoutSvg = bIsDouble
        ? `<path d="${bGeom.outer}" fill="none" stroke="${escapeXml(bgColor)}" stroke-width="${doubleCutW(bw)}" stroke-linejoin="round" />`
        : '';
      const innerSvg = bGeom.inner
        ? `<path d="${bGeom.inner}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${Math.max(1, bw * 0.65)}" ${dash} />`
        : '';
      const shapeSvg = `<g transform="translate(${b.x}, ${b.y})"><path d="${bGeom.outer}" fill="${bFillAttr}" stroke="${escapeXml(stroke)}" stroke-width="${doubleOuterW(bIsDouble, bw)}" ${dash} />${cutoutSvg}${innerSvg}</g>`;
      const titleSvg = b.boundary.title
        ? `<text x="${b.x + 12}" y="${b.y + 14}" fill="${escapeXml(b.boundary.titleColor || stroke)}" font-size="${b.boundary.titleFontSize ?? 11}" font-weight="600" font-family="system-ui, sans-serif">${escapeXml(b.boundary.title)}</text>`
        : '';
      return `<g>${shapeSvg}${titleSvg}</g>`;
    })
    .join('\n    ');

  const connSvg = result.connections
    .map((c, idx) => {
      const stroke = c.color ?? sheet.branchColor ?? '#4F87FF';
      const sw = resolveBranchStrokeWidth({
        localWidth: c.lineWidth,
        globalWidth: sheet.globalBranchLineWidth,
        tapered: c.tapered,
        depth: c.to.depth,
        isDepthOne: c.isDepthOne,
      });
      const isDouble = c.lineStyle === 'double' && sw > 0;
      const dashVal = resolveStrokeDashArray(c.lineStyle, sw);
      const dash = dashVal ? `stroke-dasharray="${dashVal}"` : '';
      const endMarker = appendSvgMarker(`mm-branch-end-${idx}`, c.arrowEnd, stroke);
      const endAttr = endMarker ? ` marker-end="url(#${endMarker})"` : '';
      const outerPath = `<path d="${c.path}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${doubleOuterW(isDouble, sw)}" stroke-linecap="round" ${dash}${endAttr} />`;
      return isDouble
        ? `<g>${outerPath}<path d="${c.path}" fill="none" stroke="${escapeXml(bgColor)}" stroke-width="${doubleCutW(sw)}" stroke-linecap="round" /></g>`
        : outerPath;
    })
    .join('\n    ');

  const summariesSvg = result.summaries
    .map((s) => {
      const isDouble = s.summary.lineStyle === 'double' && s.lineWidth > 0;
      const sDash = resolveStrokeDashArray(s.summary.lineStyle, s.lineWidth);
      const dashAttr = sDash ? ` stroke-dasharray="${sDash}"` : '';
      const outer = `<path d="${s.bracketPath}" fill="none" stroke="${escapeXml(s.summary.borderColor || '#38BDF8')}" stroke-width="${doubleOuterW(isDouble, s.lineWidth)}" stroke-linecap="round"${dashAttr} />`;
      return isDouble
        ? `<g>${outer}<path d="${s.bracketPath}" fill="none" stroke="${escapeXml(bgColor)}" stroke-width="${doubleCutW(s.lineWidth)}" stroke-linecap="round" /></g>`
        : outer;
    })
    .join('\n    ');

  const relationshipsSvg = routedRelationships
    .map(({ rel, idx, routed }) => {
      const rTheme = themeProfile.roles.relationship;
      const path = routed.pathD;
      const mx = routed.labelX;
      const my = routed.labelY;
      const color = rel.color || rTheme.color;
      const lw = rel.lineWidth ?? rTheme.lineWidth;
      const rPat =
        rel.lineStyle ??
        (rel.dashed === false ? 'solid' : rel.dashed === true ? 'dashed' : rTheme.lineStyle);
      const rIsDouble = rPat === 'double' && lw > 0;
      const dashVal = resolveStrokeDashArray(rPat, lw);
      const dash = dashVal ? `stroke-dasharray="${dashVal}"` : '';
      const startShape = rel.arrowStart ?? rTheme.arrowStart;
      const endShape = rel.arrowEnd ?? rTheme.arrowEnd;
      const startMarkerId = appendSvgMarker(`mm-rel-start-${idx}`, startShape, color);
      const endMarkerId = appendSvgMarker(`mm-rel-end-${idx}`, endShape, color);
      const labelSvg = rel.label
        ? `<text x="${mx}" y="${my - 4}" fill="${escapeXml(color)}" font-size="${rel.fontSize ?? 11}" text-anchor="middle" font-family="system-ui, sans-serif">${escapeXml(rel.label)}</text>`
        : '';
      const startAttr = startMarkerId ? ` marker-start="url(#${startMarkerId})"` : '';
      const endAttr = endMarkerId ? ` marker-end="url(#${endMarkerId})"` : '';
      const cutout = rIsDouble
        ? `<path d="${path}" fill="none" stroke="${escapeXml(bgColor)}" stroke-width="${doubleCutW(lw)}" />`
        : '';
      return `<g><path d="${path}" fill="none" stroke="${escapeXml(color)}" stroke-width="${doubleOuterW(rIsDouble, lw)}" ${dash}${startAttr}${endAttr} />${cutout}${labelSvg}</g>`;
    })
    .join('\n    ');

  const calloutsSvg = result.callouts
    .map((c) => {
      const cTheme = themeProfile.roles.callout;
      const bg = c.callout.background || cTheme.background;
      const border = c.callout.borderColor || cTheme.borderColor;
      const color = c.callout.color || cTheme.color;
      const cw = c.callout.lineWidth ?? cTheme.lineWidth;
      const cPat = c.callout.lineStyle ?? (c.callout.dashed ? 'dashed' : cTheme.lineStyle);
      const cIsDouble = cPat === 'double' && cw > 0 && border !== 'transparent';
      const cDashVal = resolveStrokeDashArray(cPat, cw);
      const dashAttr = cDashVal ? ` stroke-dasharray="${cDashVal}"` : '';
      const safeBg = bg === 'transparent' ? 'none' : bg;
      const safeStroke = cw <= 0 || border === 'transparent' ? 'none' : border;
      const cShape = c.callout.shape ?? cTheme.shape;
      const cPath = buildCalloutOutlinePath(cShape, c.width, c.height);
      const cutout = cIsDouble
        ? `<path d="${cPath}" fill="none" stroke="${escapeXml(bgColor)}" stroke-width="${doubleCutW(cw)}" stroke-linejoin="round" />`
        : '';
      return `<g><path d="${c.tailPath}" fill="${escapeXml(safeBg)}" stroke="${escapeXml(safeStroke)}" stroke-width="${cw <= 0 ? 0 : Math.min(2.5, Math.max(1, cw))}" /><g transform="translate(${c.x}, ${c.y})"><path d="${cPath}" fill="${escapeXml(safeBg)}" stroke="${escapeXml(safeStroke)}" stroke-width="${doubleOuterW(cIsDouble, Math.max(0, cw))}" stroke-linejoin="round"${dashAttr} />${cutout}</g><text x="${c.x + c.width / 2}" y="${c.y + c.height / 2}" fill="${escapeXml(color)}" font-size="${c.callout.fontSize ?? 11}" text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif">${escapeXml(c.callout.title)}</text></g>`;
    })
    .join('\n    ');

  const nodesSvg = result.layouts
    .map((l, nodeIdx) => {
      const isRoot = l.depth === 0 && !l.isFloatingRoot;
      const resolved = resolveEffectiveNodeStyle(l.node, {
        depth: l.depth,
        isRoot,
        isFloatingRoot: l.isFloatingRoot,
        isSummaryTopic: l.isSummaryTopic,
        globalFontFamily: sheet.globalFontFamily ?? 'system',
        cjkFontFamily: sheet.cjkFontFamily,
        branchColor: sheet.branchColor,
        themeProfile,
      });
      const fill = resolved.background === 'transparent' ? 'none' : resolved.background;
      const bw = resolved.borderWidth;
      const stroke = bw <= 0 || resolved.borderColor === 'transparent' ? 'none' : resolved.borderColor;
      const textColor = resolved.color;
      const fontSize = resolved.fontSize;
      const fontWeight = resolved.bold ? '700' : '400';
      const fontStyle = resolved.italic ? 'italic' : 'normal';
      const rawFontCss = composeFontStack(resolved.fontFamily, sheet.cjkFontFamily);
      const fontFamilyCss =
        !rawFontCss || rawFontCss === 'inherit'
          ? 'system-ui, -apple-system, "Microsoft YaHei", sans-serif'
          : rawFontCss;
      const textDecoList: string[] = [];
      if (resolved.underline) textDecoList.push('underline');
      if (resolved.strikethrough) textDecoList.push('line-through');
      const textDecoAttr =
        textDecoList.length > 0 ? ` text-decoration="${textDecoList.join(' ')}"` : '';
      const dashVal = resolveStrokeDashArray(resolved.lineStyle, bw);
      const dash = dashVal ? `stroke-dasharray="${dashVal}"` : '';
      const shape = resolved.shape;
      const nodeIsDouble = resolved.lineStyle === 'double' && bw > 0 && stroke !== 'none';
      let shapeEl = buildShapeSvg(
        shape,
        l.x,
        l.y,
        l.width,
        l.height,
        fill,
        stroke,
        doubleOuterW(nodeIsDouble, bw),
        dash
      );
      if (
        resolved.fillPattern &&
        resolved.fillPattern !== 'solid' &&
        shape !== 'underline' &&
        shape !== 'none' &&
        shape !== 'bracket' &&
        shape !== 'top-bracket'
      ) {
        const patId = `mm-pat-${nodeIdx}`;
        const patStroke = stroke !== 'none' ? stroke : '#94A3B8';
        if (resolved.fillPattern === 'gradient') {
          extraDefs.push(
            `<linearGradient id="${patId}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${escapeXml(patStroke)}" stop-opacity="0.34" /><stop offset="100%" stop-color="${escapeXml(patStroke)}" stop-opacity="0.04" /></linearGradient>`
          );
        } else if (resolved.fillPattern === 'cross-grid') {
          extraDefs.push(
            `<pattern id="${patId}" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M 8 0 L 0 0 0 8" fill="none" stroke="${escapeXml(patStroke)}" stroke-width="0.9" stroke-opacity="0.45" /></pattern>`
          );
        } else if (resolved.fillPattern === 'dots') {
          extraDefs.push(
            `<pattern id="${patId}" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.2" fill="${escapeXml(patStroke)}" fill-opacity="0.52" /></pattern>`
          );
        } else if (resolved.fillPattern === 'horizontal') {
          extraDefs.push(
            `<pattern id="${patId}" width="8" height="6" patternUnits="userSpaceOnUse"><line x1="0" y1="3" x2="8" y2="3" stroke="${escapeXml(patStroke)}" stroke-width="1" stroke-opacity="0.48" /></pattern>`
          );
        } else {
          const patStep = resolved.fillPattern === 'hand-drawn' ? 7 : 8;
          const extraLine =
            resolved.fillPattern === 'hand-drawn'
              ? `<path d="M0,${patStep} L${patStep},0" stroke="${escapeXml(patStroke)}" stroke-width="0.9" stroke-opacity="0.35" />`
              : '';
          extraDefs.push(
            `<pattern id="${patId}" width="${patStep}" height="${patStep}" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="${patStep}" stroke="${escapeXml(patStroke)}" stroke-width="1.2" stroke-opacity="0.48" />${extraLine}</pattern>`
          );
        }
        const overlayShape = buildShapeSvg(
          shape,
          l.x,
          l.y,
          l.width,
          l.height,
          `url(#${patId})`,
          'none',
          0,
          '',
          true
        );
        shapeEl = `${shapeEl}${overlayShape}`;
      }
      if (nodeIsDouble) {
        shapeEl = `${shapeEl}${buildShapeSvg(
          shape,
          l.x,
          l.y,
          l.width,
          l.height,
          'none',
          bgColor,
          doubleCutW(bw),
          '',
          true
        )}`;
      }
      const shapeFilters: string[] = [];
      if (resolved.handDrawn) shapeFilters.push('url(#mm-hand-drawn)');
      if (resolved.shadow) shapeFilters.push('url(#mm-node-shadow)');
      const shapeFilterAttr =
        shapeFilters.length > 0 ? ` filter="${shapeFilters.join(' ')}"` : '';
      const wrappedShapeEl = shapeFilterAttr ? `<g${shapeFilterAttr}>${shapeEl}</g>` : shapeEl;

      const numEntry = computedNumberingEntries.get(l.node.id);
      const numLabel = numberingEntryMap
        ? numEntry?.label
        : numberingMap
        ? numberingMap.get(l.node.id)
        : numEntry?.label;
      const numGap = numEntry?.gap ?? DEFAULT_NUMBERING_GAP;
      const rawTitle = dataMasking || l.node.masked ? '••••••' : l.node.title;
      const transformedTitle =
        resolved.textTransform === 'uppercase'
          ? rawTitle.toUpperCase()
          : resolved.textTransform === 'lowercase'
          ? rawTitle.toLowerCase()
          : resolved.textTransform === 'capitalize'
          ? rawTitle.replace(/\b([a-z])/g, (m) => m.toUpperCase())
          : rawTitle;
      const markerPrefix = (l.node.markers ?? [])
        .map((id) => MARKER_BY_ID.get(id)?.symbol || MARKER_BY_ID.get(id)?.label)
        .filter(Boolean)
        .join(' ');
      const todoPrefix = l.node.todo ? (l.node.todo.checked ? '☑ ' : '☐ ') : '';
      const bodyWithMarkers = `${markerPrefix ? `${markerPrefix} ` : ''}${transformedTitle}`;
      const lines = bodyWithMarkers.split('\n');
      const align = resolved.textAlign;
      const hasValidSticker = Boolean(l.node.sticker && STICKER_BY_ID.has(l.node.sticker));
      const textX =
        align === 'left'
          ? l.x + (hasValidSticker ? 34 : 12)
          : align === 'right'
          ? l.x + l.width - 12
          : l.x + l.width / 2 + (hasValidSticker ? 10 : 0);
      const textAnchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle';
      const cx = l.x + l.width / 2;
      const hasImage = Boolean(l.node.image?.dataUrl);
      const imgH = l.node.image ? Math.min(130, Math.max(36, l.node.image.height)) : 0;
      const textBaseY = hasImage ? l.y + 18 : l.y + l.height / 2 - ((lines.length - 1) * (fontSize + 3)) / 2;
      const numColor = themeProfile.surfaceMode === 'light' ? '#0369A1' : '#7DD3FC';
      const numFontSize = resolveNumberingFontSize(fontSize, numLabel);

      const textSvg = lines
        .map((line, idx) => {
          const yPos = textBaseY + idx * (fontSize + 3);
          if (idx === 0 && (todoPrefix || numLabel)) {
            const innerContent = `${todoPrefix ? `<tspan>${escapeXml(todoPrefix)}</tspan>` : ''}${
              numLabel
                ? `<tspan data-svg-numbering="${escapeXml(numLabel)}" fill="${escapeXml(numColor)}" font-size="${numFontSize}" font-weight="600">${escapeXml(numLabel)}</tspan>`
                : ''
            }${
              line
                ? `<tspan${numLabel ? ` dx="${numGap}"` : ''}${textDecoAttr}>${escapeXml(line)}</tspan>`
                : ''
            }`;
            return `<text x="${textX}" y="${yPos}" fill="${escapeXml(textColor)}" font-size="${fontSize}" font-weight="${fontWeight}" font-style="${fontStyle}" font-family="${escapeXml(fontFamilyCss)}" text-anchor="${textAnchor}" dominant-baseline="central">${innerContent}</text>`;
          }
          return `<text x="${textX}" y="${yPos}" fill="${escapeXml(textColor)}" font-size="${fontSize}" font-weight="${fontWeight}" font-style="${fontStyle}" font-family="${escapeXml(fontFamilyCss)}" text-anchor="${textAnchor}" dominant-baseline="central"${textDecoAttr}>${escapeXml(line)}</text>`;
        })
        .join('');

      const imageSvg = l.node.image?.dataUrl
        ? (() => {
            const img = l.node.image!;
            const iw = Math.min(200, img.width);
            const ix = l.x + (l.width - iw) / 2;
            const iy = l.y + 30;
            const rotAttr = img.rotation
              ? ` transform="rotate(${img.rotation} ${ix + iw / 2} ${iy + imgH / 2})"`
              : '';
            const opAttr =
              img.opacity !== undefined && img.opacity < 1
                ? ` opacity="${Math.max(0.1, Math.min(1, img.opacity))}"`
                : '';
            const shadowAttr = img.shadow ? ' filter="url(#mm-node-shadow)"' : '';
            const ibw = img.borderWidth ?? 0;
            const imgIsDouble = img.borderStyle === 'double' && ibw > 0;
            const ibDash = ibw > 0 ? resolveStrokeDashArray(img.borderStyle, ibw) : undefined;
            const borderRect =
              ibw > 0
                ? `<rect x="${ix}" y="${iy}" width="${iw}" height="${imgH}" rx="4" fill="none" stroke="${escapeXml(img.borderColor || stroke)}" stroke-width="${doubleOuterW(imgIsDouble, ibw)}"${ibDash ? ` stroke-dasharray="${ibDash}"` : ''} />${imgIsDouble ? `<rect x="${ix}" y="${iy}" width="${iw}" height="${imgH}" rx="4" fill="none" stroke="${escapeXml(bgColor)}" stroke-width="${doubleCutW(ibw)}" />` : ''}`
                : '';
            return `<g${rotAttr}${opAttr}${shadowAttr}><image href="${escapeXml(img.dataUrl)}" x="${ix}" y="${iy}" width="${iw}" height="${imgH}" preserveAspectRatio="xMidYMid meet" />${borderRect}</g>`;
          })()
        : '';

      const eqSvg = l.node.equation
        ? `<text x="${cx}" y="${l.y + l.height - 10}" fill="#93C5FD" font-size="10" font-family="monospace" text-anchor="middle">${escapeXml(l.node.equation)}</text>`
        : '';

      const stickerSvg = l.node.sticker
        ? renderStickerSvgMarkup(l.node.sticker, l.x + 6, l.y + Math.max(3, (l.height - 20) / 2), 20)
        : '';

      return `<g data-node-id="${escapeXml(l.node.id)}">${wrappedShapeEl}${stickerSvg}${textSvg}${imageSvg}${eqSvg}</g>`;
    })
    .join('\n    ');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="${viewMinX} ${viewMinY} ${svgW} ${svgH}">
  <defs>
    <filter id="mm-hand-drawn" x="-6%" y="-6%" width="112%" height="112%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="noise" />
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
    </filter>
    <filter id="mm-node-shadow" x="-12%" y="-12%" width="128%" height="136%">
      <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#000000" flood-opacity="0.55" />
    </filter>
    ${extraDefs.join('\n    ')}
  </defs>
  <rect x="${viewMinX}" y="${viewMinY}" width="${svgW}" height="${svgH}" fill="${escapeXml(bgColor)}" />
  <g>
    ${zonesSvg}
    ${boundariesSvg}
    ${connSvg}
    ${summariesSvg}
    ${relationshipsSvg}
    ${calloutsSvg}
    ${nodesSvg}
  </g>
</svg>`;

  return { svg, width: svgW, height: svgH };
}
