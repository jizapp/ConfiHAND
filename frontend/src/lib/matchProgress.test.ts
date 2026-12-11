import { describe, expect, it } from "vitest";

import { MatchState } from "@/config/enums";

import { compareProgress, newestRead } from "./matchProgress";

type P = Parameters<typeof compareProgress>[0] & { pool?: bigint };

const base: P = { state: MatchState.Active, round: 1, movedA: false, movedB: false, acceptedA: true, acceptedB: true };

describe("match progress (stale reads ignored)", () => {
  it("orders the steps of a round and of the match", () => {
    const steps = [
      { ...base, state: MatchState.Open, round: 0, acceptedA: true, acceptedB: false },
      { ...base, state: MatchState.Open, round: 0 },
      base,
      { ...base, movedA: true },
      { ...base, state: MatchState.AwaitingReveal, movedA: true, movedB: true },
      { ...base, round: 2 },
      { ...base, state: MatchState.Finished, round: 2, movedA: true, movedB: true },
    ];
    for (let i = 1; i < steps.length; i++) expect(compareProgress(steps[i - 1], steps[i])).toBeLessThan(0);
  });

  it("an AwaitingReveal read after Finished is ignored (the reported bug)", () => {
    const finished: P = { ...base, state: MatchState.Finished, round: 3, movedA: true, movedB: true, pool: 0n };
    const stale: P = { ...base, state: MatchState.AwaitingReveal, round: 3, movedA: true, movedB: true, pool: 10n };
    expect(newestRead(finished, stale)).toBe(finished);
  });

  it("a new round wins over the moves of the previous one", () => {
    const awaiting: P = { ...base, state: MatchState.AwaitingReveal, movedA: true, movedB: true };
    const next: P = { ...base, round: 2 };
    expect(newestRead(awaiting, next)).toBe(next);
    expect(newestRead(next, awaiting)).toBe(next);
  });

  it("same step: the new read is taken (claims, refunds, pool)", () => {
    const before: P = { ...base, state: MatchState.Finished, pool: 10n };
    const after: P = { ...base, state: MatchState.Finished, pool: 0n };
    expect(newestRead(before, after)).toBe(after);
  });

  it("first read is always taken", () => {
    expect(newestRead(undefined, base)).toBe(base);
  });
});
