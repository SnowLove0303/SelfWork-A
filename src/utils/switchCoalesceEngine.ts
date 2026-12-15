/**
 * L2 Universal Per-Channel Request Generation & Trailing-Edge Coalesce Engine.
 * Zero business literals: works identically for document viewers, native host slots, search inputs, or any keyed async channel.
 */

export interface SwitchCoalescePolicy {
  readonly settleDelayMs: number;
  readonly burstWindowMs?: number;
  readonly leadingWhenIdle?: boolean;
}

export interface ChannelRequestTicket {
  readonly channelId: string;
  readonly seq: number;
  readonly signal: AbortSignal;
}

interface ChannelSlotState {
  seq: number;
  lastIssuedMs: number;
  timerId: ReturnType<typeof setTimeout> | null;
  controller: AbortController | null;
}

export interface ChannelCoalescer {
  issue: (
    channelId: string,
    onRun: (ticket: ChannelRequestTicket) => void,
    policy: SwitchCoalescePolicy
  ) => ChannelRequestTicket;
  cancel: (channelId: string) => number;
  isCurrent: (channelId: string, seq: number) => boolean;
  getSeq: (channelId: string) => number;
  dispose: () => void;
}

function sanitizeDelay(ms: number | undefined, fallback = 0): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return fallback;
  return ms;
}

/**
 * Creates a deterministic, re-entrant-safe per-channel coalescer with AbortController supersession.
 */
export function createChannelCoalescer(nowFn: () => number = () => Date.now()): ChannelCoalescer {
  const channels = new Map<string, ChannelSlotState>();
  let disposed = false;

  const getOrCreateSlot = (channelId: string): ChannelSlotState => {
    let slot = channels.get(channelId);
    if (!slot) {
      slot = {
        seq: 0,
        lastIssuedMs: Number.NEGATIVE_INFINITY,
        timerId: null,
        controller: null,
      };
      channels.set(channelId, slot);
    }
    return slot;
  };

  const abortAndClearSlot = (slot: ChannelSlotState): void => {
    if (slot.timerId !== null) {
      clearTimeout(slot.timerId);
      slot.timerId = null;
    }
    if (slot.controller && !slot.controller.signal.aborted) {
      slot.controller.abort();
    }
    slot.controller = null;
  };

  const isCurrent = (channelId: string, seq: number): boolean => {
    if (disposed) return false;
    const slot = channels.get(channelId);
    return Boolean(slot && slot.seq === seq);
  };

  const getSeq = (channelId: string): number => {
    return channels.get(channelId)?.seq ?? 0;
  };

  const cancel = (channelId: string): number => {
    const slot = getOrCreateSlot(channelId);
    slot.seq += 1;
    abortAndClearSlot(slot);
    return slot.seq;
  };

  const issue = (
    channelId: string,
    onRun: (ticket: ChannelRequestTicket) => void,
    policy: SwitchCoalescePolicy
  ): ChannelRequestTicket => {
    const slot = getOrCreateSlot(channelId);
    slot.seq += 1;
    const seq = slot.seq;
    abortAndClearSlot(slot);

    const controller = new AbortController();
    slot.controller = controller;
    if (disposed) {
      controller.abort();
    }

    const ticket: ChannelRequestTicket = {
      channelId,
      seq,
      signal: controller.signal,
    };
    if (disposed) {
      return ticket;
    }

    const now = nowFn();
    const settleDelayMs = sanitizeDelay(policy.settleDelayMs, 0);
    const burstWindowMs = Math.max(settleDelayMs, sanitizeDelay(policy.burstWindowMs, settleDelayMs));
    const isIdleLead = Boolean(policy.leadingWhenIdle) && now - slot.lastIssuedMs > burstWindowMs;
    slot.lastIssuedMs = now;

    if (settleDelayMs === 0 || isIdleLead) {
      onRun(ticket);
      return ticket;
    }

    slot.timerId = setTimeout(() => {
      slot.timerId = null;
      if (!disposed && slot.seq === seq && !controller.signal.aborted) {
        onRun(ticket);
      }
    }, settleDelayMs);

    return ticket;
  };

  const dispose = (): void => {
    disposed = true;
    for (const slot of channels.values()) {
      slot.seq += 1;
      abortAndClearSlot(slot);
    }
    channels.clear();
  };

  return {
    issue,
    cancel,
    isCurrent,
    getSeq,
    dispose,
  };
}

export interface KeyedCircuitBreaker {
  trip: (key: string, cooldownMs: number) => void;
  isOpen: (key: string) => boolean;
  reset: (key?: string) => void;
  listTrippedKeys: () => string[];
}

/**
 * Pure keyed cooldown circuit breaker for isolating unresponsive external providers/resources.
 */
export function createKeyedCircuitBreaker(nowFn: () => number = () => Date.now()): KeyedCircuitBreaker {
  const trippedUntil = new Map<string, number>();

  const pruneIfExpired = (key: string, now: number): boolean => {
    const until = trippedUntil.get(key);
    if (until === undefined) return false;
    if (now >= until) {
      trippedUntil.delete(key);
      return false;
    }
    return true;
  };

  const trip = (key: string, cooldownMs: number): void => {
    const cleanKey = String(key || '').trim();
    if (!cleanKey || typeof cooldownMs !== 'number' || !Number.isFinite(cooldownMs) || cooldownMs <= 0) {
      return;
    }
    const nextUntil = nowFn() + cooldownMs;
    const prev = trippedUntil.get(cleanKey) ?? Number.NEGATIVE_INFINITY;
    trippedUntil.set(cleanKey, Math.max(prev, nextUntil));
  };

  const isOpen = (key: string): boolean => {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return false;
    return pruneIfExpired(cleanKey, nowFn());
  };

  const reset = (key?: string): void => {
    if (key === undefined) {
      trippedUntil.clear();
      return;
    }
    const cleanKey = String(key || '').trim();
    if (cleanKey) trippedUntil.delete(cleanKey);
  };

  const listTrippedKeys = (): string[] => {
    const now = nowFn();
    const active: string[] = [];
    for (const key of Array.from(trippedUntil.keys())) {
      if (pruneIfExpired(key, now)) active.push(key);
    }
    return active;
  };

  return {
    trip,
    isOpen,
    reset,
    listTrippedKeys,
  };
}
