import { getAddress, zeroAddress, type Address, type Hex } from "viem";
import { describe, expect, it } from "vitest";

import { scanBackwardUntil } from "./matchCache";
import { mergeLogs, summarizeLogs, type MatchLog } from "./matchLogs";
import { blockLowerBound, creationWindow, isKnownTemplate, minimalProxyTarget } from "./matchValidation";
import { forgetMove, loadMove, moveStorageKey, outcomeFor, roundResult, saveMove } from "./moves";
import { describeError, isNotReadyForDecryption } from "./zamaErrors";

const A = "0x1111111111111111111111111111111111111111" as Address;
const B = "0x2222222222222222222222222222222222222222" as Address;
const S = "0x5555555555555555555555555555555555555555" as Address;
const TEMPLATE = getAddress("0xabcdef0123456789abcdef0123456789abcdef01");

describe("minimalProxyTarget", () => {
  const code = `0x363d3d373d3d3d363d73${TEMPLATE.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3` as Hex;
  it("extracts the checksummed implementation", () => {
    expect(minimalProxyTarget(code)).toBe(TEMPLATE);
    expect(minimalProxyTarget(code.toUpperCase().replace("0X", "0x") as Hex)).toBe(TEMPLATE);
  });
  it("rejects anything else", () => {
    expect(minimalProxyTarget(undefined)).toBeNull();
    expect(minimalProxyTarget("0x")).toBeNull();
    expect(minimalProxyTarget(`${code}00` as Hex)).toBeNull();
    expect(minimalProxyTarget(code.replace("363d3d37", "363d3d38") as Hex)).toBeNull();
    expect(minimalProxyTarget(code.replace("5af43d82", "5af43d83") as Hex)).toBeNull();
  });
});

describe("creation window", () => {
  it("lower bound assumes one block per 12 s slot, rounded up", () => {
    expect(blockLowerBound(1000n, 12_000, 11_988)).toBe(999n);
    expect(blockLowerBound(1000n, 12_000, 11_987)).toBe(998n);
    expect(blockLowerBound(1000n, 12_000, 12_500)).toBe(1000n);
    expect(blockLowerBound(10n, 12_000, 0)).toBe(0n);
  });
  it("covers acceptDeadline - MAX_ACCEPT_TIMEOUT, never before the deploy block", () => {
    const base = { latestBlock: 100_000n, latestTimestamp: 2_000_000, maxAcceptTimeout: 7 * 86_400 };
    // earliest = 2_000_000 - 7d -> 50_400 blocks back
    expect(creationWindow({ ...base, acceptDeadline: 2_000_000, deployBlock: 0n })).toEqual({
      from: 49_600n,
      to: 100_000n,
    });
    expect(creationWindow({ ...base, acceptDeadline: 2_000_000, deployBlock: 60_000n }).from).toBe(60_000n);
  });
});

describe("scanBackwardUntil", () => {
  it("scans newest chunks first and stops at the first hit", async () => {
    const calls: [bigint, bigint][] = [];
    const hit = await scanBackwardUntil(
      0n,
      25n,
      async (f, t) => {
        calls.push([f, t]);
        return f <= 7n && 7n <= t ? [7n] : [];
      },
      (logs) => logs[0],
      10n,
    );
    expect(hit).toBe(7n);
    expect(calls).toEqual([
      [16n, 25n],
      [6n, 15n],
    ]);
  });
  it("returns undefined after reaching from", async () => {
    const calls: [bigint, bigint][] = [];
    const hit = await scanBackwardUntil(
      5n,
      25n,
      async (f, t) => {
        calls.push([f, t]);
        return [];
      },
      () => undefined,
      10n,
    );
    expect(hit).toBeUndefined();
    expect(calls).toEqual([
      [16n, 25n],
      [6n, 15n],
      [5n, 5n],
    ]);
  });
});

const log = (eventName: string, args: unknown, block: bigint, index = 0): MatchLog => ({
  eventName,
  args,
  blockNumber: block,
  logIndex: index,
  transactionHash: `0x${block.toString(16).padStart(64, "0")}` as Hex,
});

describe("matchLogs", () => {
  it("mergeLogs dedupes and sorts in chain order", () => {
    const l1 = log("Accepted", { player: A }, 1n);
    const l2 = log("Accepted", { player: B }, 2n, 0);
    const l3 = log("Funded", { sponsor: S, amount: 1n }, 2n, 1);
    expect(mergeLogs([l3, l1], [l2, l1])).toEqual([l1, l2, l3]);
  });

  it("summarizes handles, moves, rounds and sponsors", () => {
    const s = summarizeLogs([
      log("Funded", { sponsor: S, amount: 100n }, 1n),
      log("Funded", { sponsor: A, amount: 300n }, 2n),
      log("Funded", { sponsor: S.toLowerCase(), amount: 250n }, 3n),
      log("MoveSubmitted", { round: 1, player: A }, 4n),
      log("MoveSubmitted", { round: 1, player: B }, 5n),
      log("RoundReady", { round: 1, handleA: "0xaa", handleB: "0xbb" }, 5n, 1),
      log("MovesRevealed", { round: 1, a: 0, b: 2 }, 6n),
      log("RoundResolved", { round: 1, result: 1, winsA: 1, winsB: 0 }, 6n, 1),
      log("MoveSubmitted", { round: 2, player: A }, 7n),
      log("MoveSubmitted", { round: 2, player: zeroAddress }, 7n, 1),
      log("MovesRevealed", { round: 2, a: 7, b: 1 }, 8n),
    ]);
    expect(s.roundReady).toEqual({ 1: { handleA: "0xaa", handleB: "0xbb" } });
    expect(s.lastMover).toEqual({ 1: B, 2: A });
    expect(s.rounds).toEqual([
      { round: 1, a: 0, b: 2, result: 1, winsA: 1, winsB: 0 },
      { round: 2, a: 7, b: 1 },
    ]);
    expect(s.sponsors).toEqual([
      { address: S, amount: 350n },
      { address: A, amount: 300n },
    ]);
  });

  it("ignores RoundResolved without a reveal and unknown events", () => {
    const s = summarizeLogs([log("RoundResolved", { round: 3, result: 0 }, 1n), log("Other", {}, 2n)]);
    expect(s.rounds).toEqual([]);
  });
});

describe("moves", () => {
  it("roundResult matches the contract", () => {
    expect(roundResult(0, 0)).toBe(0);
    expect(roundResult(1, 0)).toBe(1); // paper beats rock
    expect(roundResult(0, 2)).toBe(1); // rock beats scissors
    expect(roundResult(2, 1)).toBe(1); // scissors beats paper
    expect(roundResult(0, 1)).toBe(2);
    expect(roundResult(2, 0)).toBe(2);
  });
  it("outcomeFor", () => {
    expect(outcomeFor(0, "A")).toBe("draw");
    expect(outcomeFor(1, "A")).toBe("win");
    expect(outcomeFor(1, "B")).toBe("lose");
    expect(outcomeFor(2, "B")).toBe("win");
  });
  it("stores the move per chain, match, round and player", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    };
    const key = moveStorageKey(11155111, TEMPLATE, 2, A);
    expect(key).toBe(`confihand:move:11155111:${TEMPLATE.toLowerCase()}:2:${A}`);
    expect(loadMove(storage, key)).toBeNull();
    saveMove(storage, key, 0);
    expect(loadMove(storage, key)).toBe(0);
    map.set(key, "9");
    expect(loadMove(storage, key)).toBeNull();
    forgetMove(storage, key);
    expect(map.has(key)).toBe(false);
  });
  it("survives a storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => saveMove(broken, "k", 1)).not.toThrow();
    expect(loadMove(broken, "k")).toBeNull();
    expect(() => forgetMove(broken, "k")).not.toThrow();
  });
});

describe("zamaErrors", () => {
  it("detects not_ready_for_decryption in the cause chain (label)", () => {
    const relayer = Object.assign(new Error("Relayer API error"), {
      relayerApiError: { label: "not_ready_for_decryption", message: "..." },
    });
    const wrapped = new Error("No ciphertext", { cause: relayer });
    expect(isNotReadyForDecryption(wrapped)).toBe(true);
  });
  it("detects it from the message", () => {
    expect(
      isNotReadyForDecryption(new Error("Public decrypt: Relayer API error [not_ready_for_decryption]: wait")),
    ).toBe(true);
  });
  it("other errors are not retried", () => {
    const relayer = Object.assign(new Error("x"), { relayerApiError: { label: "rate_limited" } });
    expect(isNotReadyForDecryption(new Error("y", { cause: relayer }))).toBe(false);
    expect(isNotReadyForDecryption(undefined)).toBe(false);
    expect(isNotReadyForDecryption("not_ready_for_decryption")).toBe(false);
  });
  it("describeError", () => {
    const e = Object.assign(new Error("first line\nsecond"), { name: "NoCiphertextError", code: "NO_CIPHERTEXT" });
    expect(describeError(e)).toBe("NoCiphertextError [NO_CIPHERTEXT]: first line");
    expect(describeError("boom")).toBe("boom");
  });
});

describe("live events merged into the history", () => {
  it("a final round pushed by the subscription appears, without duplicates when the fetch catches up", () => {
    const fetched = [
      log("MovesRevealed", { round: 1, a: 0, b: 2 }, 10n),
      log("RoundResolved", { round: 1, result: 1, winsA: 1, winsB: 0 }, 10n, 1),
    ];
    const live = [
      log("MovesRevealed", { round: 2, a: 1, b: 0 }, 20n),
      log("RoundResolved", { round: 2, result: 1, winsA: 2, winsB: 0 }, 20n, 1),
      log("MatchFinished", { winner: A }, 20n, 2),
    ];
    const merged = mergeLogs(fetched, live);
    expect(summarizeLogs(merged).rounds.map((r) => r.round)).toEqual([1, 2]);
    expect(mergeLogs(merged, [...fetched, ...live])).toHaveLength(5);
  });
});

describe("isKnownTemplate", () => {
  const OLD = "0x370EF5766001af691335F565e88161263CB459BD" as Address;
  const NEW = "0xB087241a51ABB5aa60dAbF5Fb9E8B9f9485C60E8" as Address;
  const OTHER = "0x9999999999999999999999999999999999999999" as Address;

  it("accepts every listed template, case-insensitively", () => {
    expect(isKnownTemplate(OLD, [OLD, NEW], NEW)).toBe(true);
    expect(isKnownTemplate(NEW.toLowerCase() as Address, [OLD, NEW], undefined)).toBe(true);
  });

  it("accepts the factory's current template even if not listed", () => {
    expect(isKnownTemplate(OTHER, [OLD], OTHER)).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isKnownTemplate(OTHER, [OLD, NEW], NEW)).toBe(false);
    expect(isKnownTemplate(OTHER, [OLD], undefined)).toBe(false);
  });
});

describe("summarizeLogs: prize claim (RewardsClaimed, v2)", () => {
  const log = (confidential: boolean): MatchLog => ({
    eventName: "RewardsClaimed",
    args: { winner: A, amount: 95n * 10n ** 14n, fee: 5n * 10n ** 14n, confidential },
    blockNumber: 10n,
    logIndex: 0,
    transactionHash: `0x${"ab".repeat(32)}`,
  });

  it("records how the prize was claimed", () => {
    expect(summarizeLogs([log(true)]).claim).toEqual({
      winner: A,
      amount: 95n * 10n ** 14n,
      fee: 5n * 10n ** 14n,
      confidential: true,
    });
    expect(summarizeLogs([log(false)]).claim?.confidential).toBe(false);
  });

  it("has no claim for a v1 match (no event)", () => {
    expect(summarizeLogs([]).claim).toBeUndefined();
  });
});
