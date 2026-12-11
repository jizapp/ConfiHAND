// Event-driven refresh rules (shared by the match page and the dashboard).
//
// Reads happen on: every match event (WebSocket subscription), focus, my own transactions, the
// renewal of a dropped subscription, and a slow safety interval while the tab is visible.
// Hidden tabs make no call: subscriptions are closed and TanStack Query pauses its intervals.

/** Safety net while visible: match state and dashboard. */
export const SAFETY_REFETCH_MS = 150_000;

/**
 * Match page while the event subscription is down (Infura WebSocket refused or dropped): re-read
 * every 15 s, through the fallback RPCs if needed, until the subscription has been stable for 60 s.
 */
export const DEGRADED_REFETCH_MS = 15_000;

/**
 * Extra log fetches after a state change (ms). Right after a transaction an RPC can answer state
 * reads for the newest block before its log search includes it; the final round of a match changes
 * the state only once, so without these the last round would wait for a reload.
 */
export const LOGS_FOLLOW_UP_MS = [5_000, 15_000] as const;

/** Delay before renewing a dropped subscription: 2 s, doubled on each failure, at most 60 s. */
export function resubscribeDelay(failures: number): number {
  return Math.min(2_000 * 2 ** Math.max(0, failures - 1), 60_000);
}

/** Stable text of a multicall result (bigints included), to detect a state change. */
export function stateFingerprint(value: unknown): string | undefined {
  return value === undefined
    ? undefined
    : JSON.stringify(value, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
}
