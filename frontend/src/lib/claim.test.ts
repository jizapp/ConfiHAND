import { describe, expect, it } from "vitest";

import { claimSplit, parseTokenInput, unitsToWei, WRAP_RATE, wrapAmount } from "./claim";

describe("claimSplit (RPSMatch claim math)", () => {
  it("splits a 0.01 ETH pool with a 5% fee: 0.0095 ETH share, no dust", () => {
    const s = claimSplit(10n ** 16n, 500);
    expect(s.fee).toBe(5n * 10n ** 14n);
    expect(s.net).toBe(95n * 10n ** 14n);
    expect(s.dust).toBe(0n);
    expect(s.wrapped).toBe(s.net);
    expect(s.wrapped / WRAP_RATE).toBe(9500n); // 0.0095 ccWETH
  });

  it("rounds the fee down like Solidity and keeps the dust below one unit as ETH", () => {
    const pool = 10n ** 18n + 123n;
    const s = claimSplit(pool, 500);
    expect(s.fee).toBe(5n * 10n ** 16n + 6n); // (1e18 + 123) * 500 / 10000, rounded down
    expect(s.net).toBe(pool - s.fee);
    expect(s.dust).toBe(117n);
    expect(s.wrapped % WRAP_RATE).toBe(0n);
    expect(s.wrapped + s.dust).toBe(s.net);
  });

  it("handles a zero fee", () => {
    const s = claimSplit(2n * 10n ** 15n, 0);
    expect(s.fee).toBe(0n);
    expect(s.net).toBe(2n * 10n ** 15n);
  });
});

describe("wrapAmount / unitsToWei", () => {
  it("rounds ETH down to whole token units", () => {
    expect(wrapAmount(10n ** 18n + 999n)).toEqual({ units: 1_000_000n, value: 10n ** 18n });
    expect(wrapAmount(WRAP_RATE - 1n)).toEqual({ units: 0n, value: 0n });
    expect(wrapAmount(0n)).toEqual({ units: 0n, value: 0n });
  });

  it("converts units back to wei", () => {
    expect(unitsToWei(9500n)).toBe(95n * 10n ** 14n);
  });
});

describe("parseTokenInput", () => {
  it.each([
    ["", 0n],
    ["1", 1_000_000n],
    ["0.0095", 9500n],
    ["0,5", 500_000n],
    [".25", 250_000n],
    ["1.123456", 1_123_456n],
  ])("%s -> %s", (input, expected) => {
    expect(parseTokenInput(input, 6)).toBe(expected);
  });

  it.each(["1.1234567", "abc", ".", "-1", "1e3"])("rejects %s", (input) => {
    expect(parseTokenInput(input, 6)).toBeNull();
  });
});
