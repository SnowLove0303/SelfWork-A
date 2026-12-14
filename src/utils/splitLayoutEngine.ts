/**
 * L2 Pure Engine: Proportional Multi-Pane Split Ratio Arithmetic.
 * Conserves sum(weights) === 1.0 strictly across arbitrary N-slot axes (horizontal columns or vertical rows).
 */

/**
 * Generates N equal normalized weights summing to 1.0.
 */
export function computeEqualWeights(count: number): number[] {
  const safeCount = Number.isFinite(count) ? Math.max(1, Math.trunc(count)) : 1;
  if (safeCount === 1) return [1];
  const even = 1 / safeCount;
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < safeCount - 1; i++) {
    out.push(even);
    acc += even;
  }
  out.push(Math.max(0, 1 - acc));
  return out;
}

function resolveEffectiveMin(safeCount: number, minFraction: number): number {
  const requested = Number.isFinite(minFraction) ? Math.max(0.01, minFraction) : 0.15;
  return Math.min(requested, 0.9 / safeCount);
}

/**
 * Normalizes any raw weight list to length `count`, enforcing `>= effectiveMin` and exact `sum === 1.0`.
 */
export function normalizeSplitWeights(
  weights: readonly number[] | null | undefined,
  count: number,
  minFraction = 0.15
): number[] {
  const safeCount = Number.isFinite(count) ? Math.max(1, Math.trunc(count)) : 1;
  if (safeCount === 1) return [1];
  if (!Array.isArray(weights) || weights.length !== safeCount) {
    return computeEqualWeights(safeCount);
  }

  const effMin = resolveEffectiveMin(safeCount, minFraction);
  const sanitized = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 1 / safeCount));
  const rawTotal = sanitized.reduce((s, w) => s + w, 0);
  if (!(rawTotal > 0)) {
    return computeEqualWeights(safeCount);
  }

  let scaled = sanitized.map((w) => w / rawTotal);
  // Iteratively lift sub-minimum entries while scaling down flexible entries to keep sum === 1.0
  for (let iter = 0; iter < safeCount; iter++) {
    const fixedIdx = new Set<number>();
    let fixedSum = 0;
    let flexSum = 0;
    for (let i = 0; i < safeCount; i++) {
      if (scaled[i] < effMin - 1e-9) {
        fixedIdx.add(i);
        fixedSum += effMin;
      } else {
        flexSum += scaled[i];
      }
    }
    if (fixedIdx.size === 0 || !(flexSum > 0)) break;
    const remBudget = Math.max(0, 1 - fixedSum);
    scaled = scaled.map((w, i) => (fixedIdx.has(i) ? effMin : (w / flexSum) * remBudget));
  }

  let acc = 0;
  const out = [...scaled];
  for (let i = 0; i < safeCount - 1; i++) {
    acc += out[i];
  }
  out[safeCount - 1] = Math.max(effMin, 1 - acc);
  return out;
}

/**
 * Adjusts adjacent pair `(boundaryIndex, boundaryIndex + 1)` by `deltaFraction` while preserving
 * `new[i] + new[i + 1] === prev[i] + prev[i + 1]`, leaving all non-adjacent slots untouched.
 */
export function dragSplitBoundary(
  weights: readonly number[],
  boundaryIndex: number,
  deltaFraction: number,
  minFraction = 0.15
): number[] {
  const safeCount = Array.isArray(weights) ? weights.length : 0;
  if (safeCount < 2) return [1];

  const norm = normalizeSplitWeights(weights, safeCount, minFraction);
  const idx = Math.trunc(boundaryIndex);
  if (!Number.isFinite(idx) || idx < 0 || idx >= safeCount - 1) return norm;
  if (!Number.isFinite(deltaFraction) || deltaFraction === 0) return norm;

  const effMin = resolveEffectiveMin(safeCount, minFraction);
  const pairSum = norm[idx] + norm[idx + 1];
  const minLeft = Math.min(effMin, pairSum * 0.5);
  const maxLeft = pairSum - minLeft;
  const nextLeft = Math.min(maxLeft, Math.max(minLeft, norm[idx] + deltaFraction));
  const nextRight = pairSum - nextLeft;

  const next = [...norm];
  next[idx] = nextLeft;
  next[idx + 1] = nextRight;
  return next;
}
