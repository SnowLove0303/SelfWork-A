/**
 * L0 Protocol Sentinel: Radix Select forbids empty string `""` on `Select.Item`.
 * This pure bijective codec maps `""` <-> sentinel at the Select boundary so
 * callers can use natural empty option values (e.g. unassigned slot / default group).
 */
export const SELECT_EMPTY_SENTINEL = '__sw_empty__';

export function encodeSelectValue(value: string): string {
  return value === '' ? SELECT_EMPTY_SENTINEL : value;
}

export function decodeSelectValue(encoded: string): string {
  return encoded === SELECT_EMPTY_SENTINEL ? '' : encoded;
}
