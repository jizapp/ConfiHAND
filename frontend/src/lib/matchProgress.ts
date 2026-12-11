import { MatchState } from "@/config/enums";

import type { MatchData } from "./deriveView";

// A match only moves forward. RPC nodes behind a load balancer (and the public fallbacks) can be a
// block or two behind each other, so a re-read can return an older state than one already shown
// (e.g. AwaitingReveal after Finished). Reads are ranked by progress and an older one is ignored.

type Progress = Pick<MatchData, "state" | "round" | "movedA" | "movedB" | "acceptedA" | "acceptedB">;

const STEP: Record<number, number> = {
  [MatchState.Open]: 0,
  [MatchState.Active]: 1,
  [MatchState.AwaitingReveal]: 2,
};

/** Progress of a match, compared element by element. Every field here only ever grows on chain. */
export function progressRank(m: Progress): number[] {
  const over = m.state === MatchState.Finished || m.state === MatchState.Cancelled ? 1 : 0;
  return [
    over,
    over ? 0 : m.round,
    over ? 0 : (STEP[m.state] ?? 0),
    over ? 0 : Number(m.movedA) + Number(m.movedB),
    over ? 0 : Number(m.acceptedA) + Number(m.acceptedB),
  ];
}

/** < 0 when `a` is older than `b`, 0 when the same step, > 0 when newer. */
export function compareProgress(a: Progress, b: Progress): number {
  const ra = progressRank(a);
  const rb = progressRank(b);
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
  return 0;
}

/**
 * The read to show: `next` unless it is older than `kept`. Same step: `next` (pool, contributions,
 * owed amounts can change without a new step, e.g. after a claim).
 */
export function newestRead<T extends Progress>(kept: T | undefined, next: T): T {
  return kept && compareProgress(next, kept) < 0 ? kept : next;
}
