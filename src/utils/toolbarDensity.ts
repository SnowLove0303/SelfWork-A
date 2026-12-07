/**
 * L2 Pure Layout Primitive: Container-Aware Toolbar Density & Elastic Slot Solver.
 *
 * Strictly content-agnostic and side-effect-free:
 * - Contains zero business literals, module names, or hardcoded UI breakpoints.
 * - Callers inject declarative L1 density policy tables (`tiers`) so policy changes
 *   never require modifying this engine primitive.
 */

export interface ToolbarDensityTier<TMode extends string = string> {
  /** Density identifier returned when `containerWidth >= minWidth`. */
  readonly mode: TMode;
  /** Minimum container width in CSS pixels required to activate this tier. */
  readonly minWidth: number;
}

/**
 * Resolves the highest-capacity density mode supported by `containerWidth`
 * according to a declarative L1 `tiers` specification.
 *
 * Invariants:
 * - Order-independent: always picks the matching tier with the largest `minWidth`.
 * - Monotonic: if `w1 >= w2`, the selected tier's `minWidth` at `w1` is `>=` that at `w2`.
 * - Safe on unmeasured initial frames (`containerWidth <= 0` or non-finite):
 *   returns `defaultWhenUnmeasured` (or the widest tier, or `fallbackMode`).
 */
export function resolveToolbarDensity<TMode extends string>(
  containerWidth: number,
  tiers: readonly ToolbarDensityTier<TMode>[],
  fallbackMode: TMode,
  defaultWhenUnmeasured?: TMode
): TMode {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    if (defaultWhenUnmeasured !== undefined) {
      return defaultWhenUnmeasured;
    }
    let widest: ToolbarDensityTier<TMode> | null = null;
    for (const tier of tiers) {
      if (Number.isFinite(tier.minWidth) && (!widest || tier.minWidth > widest.minWidth)) {
        widest = tier;
      }
    }
    return widest ? widest.mode : fallbackMode;
  }

  let matched: ToolbarDensityTier<TMode> | null = null;
  for (const tier of tiers) {
    if (!Number.isFinite(tier.minWidth)) continue;
    if (containerWidth >= tier.minWidth) {
      if (!matched || tier.minWidth > matched.minWidth) {
        matched = tier;
      }
    }
  }

  return matched ? matched.mode : fallbackMode;
}

/**
 * Computes a clamped pixel width for an elastic toolbar slot (e.g., search input)
 * from the container's measured width minus space reserved by fixed siblings and gutters.
 *
 * Invariants:
 * - Always returns an integer within `[lo, hi]` where `lo = min(minWidth, maxWidth)`,
 *   `hi = max(minWidth, maxWidth)`.
 * - Returns `hi` safely when `containerWidth` is unmeasured (`<= 0` or non-finite).
 */
export function computeElasticSlotWidth(
  containerWidth: number,
  reservedWidth: number,
  minWidth: number,
  maxWidth: number
): number {
  const safeMin = Number.isFinite(minWidth) ? Math.max(0, minWidth) : 0;
  const safeMax = Number.isFinite(maxWidth) ? Math.max(safeMin, maxWidth) : safeMin;
  const safeReserved = Number.isFinite(reservedWidth) ? Math.max(0, reservedWidth) : 0;

  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return Math.round(safeMax);
  }

  const available = containerWidth - safeReserved;
  return Math.round(Math.min(safeMax, Math.max(safeMin, available)));
}
