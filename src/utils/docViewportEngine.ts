/**
 * L2 Pure Engine: Document viewport zoom, page width mode, and editor surface mode resolution.
 * Zero DOM/localStorage/DB access and zero hardcoded business defaults (all bounds/lists injected via L1 policies).
 */
import type {
  DocEditorMode,
  DocEditorModePolicy,
  DocWidthMode,
  DocWidthPolicy,
  DocZoomPolicy,
} from '../components/docs/editor/docEditorPolicies.ts';

export interface BlockTypeCarrier {
  readonly blockType: string;
}

export interface ResolvedEditorMode {
  readonly effectiveMode: DocEditorMode;
  readonly forcedReason: 'custom_blocks' | null;
  readonly unsupportedTypes: readonly string[];
}

function roundToPrecision(value: number, precision: number): number {
  const digits = Number.isFinite(precision) ? Math.max(0, Math.min(6, Math.floor(precision))) : 2;
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

export function clampZoom(raw: unknown, policy: DocZoomPolicy): number {
  const min = Number.isFinite(policy.min) && policy.min > 0 ? policy.min : 0.1;
  const max = Number.isFinite(policy.max) && policy.max >= min ? policy.max : min;
  const fallback = Number.isFinite(policy.defaultZoom)
    ? Math.min(max, Math.max(min, policy.defaultZoom))
    : min;
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(num)) return roundToPrecision(fallback, policy.precision);
  const clamped = Math.min(max, Math.max(min, num));
  return roundToPrecision(clamped, policy.precision);
}

export function stepZoom(current: number, deltaSteps: number, policy: DocZoomPolicy): number {
  const base = clampZoom(current, policy);
  const step = Number.isFinite(policy.step) && policy.step > 0 ? policy.step : 0.1;
  const steps = Number.isFinite(deltaSteps) ? deltaSteps : 0;
  return clampZoom(base + steps * step, policy);
}

export function formatZoomPercent(zoom: number): string {
  const safe = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return `${Math.round(safe * 100)}%`;
}

export function resolveWidthMode(raw: unknown, policy: DocWidthPolicy): DocWidthMode {
  if (typeof raw === 'string' && policy.modes.includes(raw as DocWidthMode)) {
    return raw as DocWidthMode;
  }
  return policy.defaultMode;
}

export function toggleWidthMode(current: DocWidthMode, policy: DocWidthPolicy): DocWidthMode {
  if (policy.modes.length === 0) return current;
  const idx = policy.modes.indexOf(current);
  if (idx < 0) return policy.defaultMode;
  return policy.modes[(idx + 1) % policy.modes.length];
}

export function findUnsupportedCustomBlockTypes(
  blocks: readonly BlockTypeCarrier[] | null | undefined,
  customBlockTypes: readonly string[]
): string[] {
  if (!Array.isArray(blocks) || blocks.length === 0 || customBlockTypes.length === 0) {
    return [];
  }
  const customSet = new Set(customBlockTypes);
  const found = new Set<string>();
  for (const b of blocks) {
    if (b && typeof b.blockType === 'string' && customSet.has(b.blockType)) {
      found.add(b.blockType);
    }
  }
  return Array.from(found).sort();
}

export function resolveEditorMode(
  blocks: readonly BlockTypeCarrier[] | null | undefined,
  preferred: unknown,
  policy: DocEditorModePolicy
): ResolvedEditorMode {
  const unsupportedTypes = findUnsupportedCustomBlockTypes(blocks, policy.customBlockTypes);
  const resolvedPreferred: DocEditorMode =
    typeof preferred === 'string' && policy.modes.includes(preferred as DocEditorMode)
      ? (preferred as DocEditorMode)
      : policy.defaultMode;

  if (resolvedPreferred === 'markdown' && unsupportedTypes.length > 0 && policy.modes.includes('blocks')) {
    return {
      effectiveMode: 'blocks',
      forcedReason: 'custom_blocks',
      unsupportedTypes,
    };
  }

  return {
    effectiveMode: resolvedPreferred,
    forcedReason: null,
    unsupportedTypes,
  };
}
