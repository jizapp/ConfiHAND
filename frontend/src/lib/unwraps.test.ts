import type { Address, Hex } from "viem";
import { beforeEach, describe, expect, it } from "vitest";

import { forgetUnwrapIds, loadUnwrapIds, pendingCandidates, rememberUnwrapId, unwrapStorageKey } from "./unwraps";

const id = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const ME = "0x00000000000000000000000000000000000000Aa" as Address;

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
}

describe("pendingCandidates (pending-withdrawal matching)", () => {
  it("keeps requested ids that are not finalized, oldest first", () => {
    expect(pendingCandidates({ requested: [id(1), id(2), id(3)], finalized: [id(2)], stored: [] })).toEqual([
      id(1),
      id(3),
    ]);
  });

  it("adds ids saved locally (not yet in the logs), without duplicates", () => {
    expect(pendingCandidates({ requested: [id(1)], finalized: [], stored: [id(1), id(4)] })).toEqual([id(1), id(4)]);
  });

  it("drops a saved id once it is finalized, matching ids case-insensitively", () => {
    const upper = id(10).toUpperCase().replace("0X", "0x") as Hex;
    expect(pendingCandidates({ requested: [], finalized: [upper], stored: [id(10)] })).toEqual([]);
  });

  it("returns nothing when everything is finalized", () => {
    expect(pendingCandidates({ requested: [id(1)], finalized: [id(1)], stored: [] })).toEqual([]);
  });
});

describe("unwrap id storage", () => {
  let storage: MemoryStorage;
  const key = unwrapStorageKey(11155111, ME);
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it("uses a per-chain, per-account key", () => {
    expect(key).toBe(`confihand:unwrap:11155111:${ME.toLowerCase()}`);
  });

  it("remembers, deduplicates and forgets ids", () => {
    rememberUnwrapId(storage, key, id(1));
    rememberUnwrapId(storage, key, id(1));
    rememberUnwrapId(storage, key, id(2));
    expect(loadUnwrapIds(storage, key)).toEqual([id(1), id(2)]);
    forgetUnwrapIds(storage, key, [id(1)]);
    expect(loadUnwrapIds(storage, key)).toEqual([id(2)]);
    forgetUnwrapIds(storage, key, [id(2)]);
    expect(storage.getItem(key)).toBeNull();
  });

  it("ignores corrupt storage", () => {
    storage.setItem(key, "not json");
    expect(loadUnwrapIds(storage, key)).toEqual([]);
    storage.setItem(key, JSON.stringify(["0x12", 5, id(3)]));
    expect(loadUnwrapIds(storage, key)).toEqual([id(3)]);
  });
});
