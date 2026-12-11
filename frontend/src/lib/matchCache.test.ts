import { describe, expect, it } from "vitest";

import { loadCache, mergeMatches, saveCache, scanInChunks, scanStart, type CachedMatch } from "./matchCache";

const match = (address: string, blockNumber: string): CachedMatch => ({
  address: address as `0x${string}`,
  creator: "0x1111111111111111111111111111111111111111",
  playerA: "0x1111111111111111111111111111111111111111",
  playerB: "0x2222222222222222222222222222222222222222",
  mode: 0,
  blockNumber,
});

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe("matchCache", () => {
  it("merges without duplicates (case-insensitive), newest first", () => {
    const a = match("0xAAAA000000000000000000000000000000000001", "10");
    const b = match("0xaaaa000000000000000000000000000000000001", "10");
    const c = match("0xbbbb000000000000000000000000000000000002", "20");
    expect(mergeMatches([a], [b, c]).map((x) => x.blockNumber)).toEqual(["20", "10"]);
  });

  it("scans from the deploy block without cache, else from lastBlock - 11 (reorg margin)", () => {
    expect(scanStart(null, 100n)).toBe(100n);
    expect(scanStart({ version: 1, lastBlock: "1000", matches: [] }, 100n)).toBe(989n);
    expect(scanStart({ version: 1, lastBlock: "105", matches: [] }, 100n)).toBe(100n);
  });

  it("round-trips through storage and ignores corrupted entries", () => {
    const storage = memoryStorage();
    const cache = { version: 1 as const, lastBlock: "42", matches: [match("0x01", "1")] };
    saveCache(storage, "k", cache);
    expect(loadCache(storage, "k")).toEqual(cache);
    storage.setItem("bad", "{not json");
    expect(loadCache(storage, "bad")).toBeNull();
  });

  it("scans in chunks and halves the chunk when the provider refuses", async () => {
    const calls: [bigint, bigint][] = [];
    const out = await scanInChunks(
      0n,
      9_999n,
      async (from, to) => {
        calls.push([from, to]);
        if (to - from + 1n > 2_500n) throw new Error("range too large");
        return [from];
      },
      10_000n,
    );
    expect(out).toEqual([0n, 2_500n, 5_000n, 7_500n]);
    expect(calls.filter(([f, t]) => t - f + 1n <= 2_500n)).toHaveLength(4);
  });
});
