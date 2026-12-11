import { describe, expect, it } from "vitest";

import { resubscribeDelay, SAFETY_REFETCH_MS, stateFingerprint } from "./refresh";
import { chainNowFromOffset, CLOCK_JUMP_MS, mergeClockOffset } from "./time";

describe("refresh rules", () => {
  it("safety interval is between 2 and 3 minutes", () => {
    expect(SAFETY_REFETCH_MS).toBeGreaterThanOrEqual(120_000);
    expect(SAFETY_REFETCH_MS).toBeLessThanOrEqual(180_000);
  });

  it("renews a dropped subscription with a capped backoff", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(resubscribeDelay)).toEqual([
      2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000, 60_000,
    ]);
    expect(resubscribeDelay(0)).toBe(2_000);
  });

  it("fingerprint changes with any field, bigints included", () => {
    const a = stateFingerprint([1, true, 10n, "0xabc"]);
    expect(a).toBe(stateFingerprint([1, true, 10n, "0xabc"]));
    expect(a).not.toBe(stateFingerprint([1, true, 11n, "0xabc"]));
    expect(a).not.toBe(stateFingerprint([1, false, 10n, "0xabc"]));
    expect(stateFingerprint(undefined)).toBeUndefined();
  });
});

describe("chain clock from block reads", () => {
  it("keeps the largest sample (each read lags the chain by 0-12 s)", () => {
    let best = mergeClockOffset(undefined, -9_000);
    best = mergeClockOffset(best, -2_000);
    best = mergeClockOffset(best, -7_000);
    expect(best).toBe(-2_000);
  });

  it("starts again after a local clock jump", () => {
    expect(mergeClockOffset(0, -CLOCK_JUMP_MS - 1)).toBe(-CLOCK_JUMP_MS - 1);
    expect(mergeClockOffset(0, CLOCK_JUMP_MS + 1)).toBe(CLOCK_JUMP_MS + 1);
    expect(mergeClockOffset(0, CLOCK_JUMP_MS)).toBe(CLOCK_JUMP_MS);
  });

  it("chain now = local time + offset, in whole seconds", () => {
    expect(chainNowFromOffset(1_700_000_000_500, -1_000)).toBe(1_699_999_999);
    expect(chainNowFromOffset(1_700_000_000_000, 2_999)).toBe(1_700_000_002);
  });
});

describe("degraded mode", () => {
  it("polls much faster than the safety net, but not more than every 10 s", async () => {
    const { DEGRADED_REFETCH_MS } = await import("./refresh");
    expect(DEGRADED_REFETCH_MS).toBeGreaterThanOrEqual(10_000);
    expect(DEGRADED_REFETCH_MS).toBeLessThan(SAFETY_REFETCH_MS / 5);
  });
});

describe("log follow-ups after a state change", () => {
  it("fetches again within the next 20 s, a few times at most", async () => {
    const { LOGS_FOLLOW_UP_MS } = await import("./refresh");
    expect(LOGS_FOLLOW_UP_MS.length).toBeLessThanOrEqual(3);
    expect(Math.max(...LOGS_FOLLOW_UP_MS)).toBeLessThanOrEqual(20_000);
    expect([...LOGS_FOLLOW_UP_MS]).toEqual([...LOGS_FOLLOW_UP_MS].sort((a, b) => a - b));
  });
});
