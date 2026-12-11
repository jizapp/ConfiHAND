import { zeroAddress, type Address, type Hex } from "viem";
import { describe, expect, it, vi } from "vitest";

import { MatchState } from "@/config/enums";

import {
  createRevealPrep,
  HANDLES_RETRY_INTERVAL_MS,
  HANDLES_RETRY_MAX_MS,
  preparesInBackground,
  revealKey,
  visibleFailure,
  type PrepJob,
  type Prepared,
} from "./revealPrep";
import { DECRYPT_RETRY_INTERVAL_MS, DECRYPT_RETRY_MAX_MS } from "./zamaErrors";

const HANDLES = ["0xaa", "0xbb"] as const satisfies readonly [Hex, Hex];
const PROOF = { abiEncodedClearValues: "0x01", decryptionProof: "0x02" } as const satisfies Prepared;
const notReady = () =>
  Object.assign(new Error("Relayer API error [not_ready_for_decryption]"), {
    relayerApiError: { label: "not_ready_for_decryption" },
  });

/** Fake clock: sleep() advances time instantly. */
function setup() {
  let clock = 0;
  const prep = createRevealPrep({
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    log: () => {},
  });
  return { prep, advance: (ms: number) => (clock += ms) };
}

const job = (decrypt: PrepJob["decrypt"], loadHandles: PrepJob["loadHandles"] = async () => HANDLES): PrepJob => ({
  loadHandles: vi.fn(loadHandles),
  decrypt: vi.fn(decrypt),
});

describe("revealPrep", () => {
  it("key is per chain, match (any case) and round", () => {
    expect(revealKey(1, "0xAbC0000000000000000000000000000000000000", 2)).toBe(
      "1:0xabc0000000000000000000000000000000000000:2",
    );
  });

  it("prepares once per round and shares the result", async () => {
    const { prep } = setup();
    const j = job(async () => ({ ...PROOF, clearValues: { "0xaa": 0n, "0xbb": 2n } }) as Prepared);
    const p1 = prep.start("k", j);
    const p2 = prep.start("k", j);
    expect(p2).toBe(p1);
    expect(await p1).toEqual(PROOF); // clear values are dropped
    expect(await prep.start("k", j)).toEqual(PROOF);
    expect(j.loadHandles).toHaveBeenCalledTimes(1);
    expect(j.decrypt).toHaveBeenCalledTimes(1);
    expect(j.decrypt).toHaveBeenCalledWith(["0xaa", "0xbb"]);
    expect(prep.get("k")?.status).toBe("ready");
  });

  it("retries not_ready every 10 s, then succeeds", async () => {
    const { prep } = setup();
    let calls = 0;
    const j = job(async () => {
      if (++calls < 3) throw notReady();
      return PROOF;
    });
    const statuses: string[] = [];
    prep.subscribe(() => statuses.push(prep.get("k")!.status));
    expect(await prep.start("k", j)).toEqual(PROOF);
    expect(j.decrypt).toHaveBeenCalledTimes(3);
    expect(statuses).toEqual(["loadingHandles", "decrypting", "waiting", "waiting", "ready"]);
  });

  it("gives up after 5 min of not_ready", async () => {
    const { prep } = setup();
    const j = job(async () => {
      throw notReady();
    });
    expect(await prep.start("k", j)).toBeNull();
    expect(prep.get("k")).toMatchObject({ status: "failed", failure: "decryptionTimeout" });
    expect(j.decrypt).toHaveBeenCalledTimes(DECRYPT_RETRY_MAX_MS / DECRYPT_RETRY_INTERVAL_MS + 1);
  });

  it("stops at once on any other error, with the exact detail", async () => {
    const { prep } = setup();
    const j = job(async () => {
      throw Object.assign(new Error("ACL denied"), { name: "NotEntitledError" });
    });
    expect(await prep.start("k", j)).toBeNull();
    expect(j.decrypt).toHaveBeenCalledTimes(1);
    expect(prep.get("k")).toMatchObject({
      status: "failed",
      failure: "decryptionFailed",
      errorDetail: "NotEntitledError: ACL denied",
    });
  });

  it("reports missing handles, then a new start retries after a failure", async () => {
    const { prep } = setup();
    expect(
      await prep.start(
        "k",
        job(
          async () => PROOF,
          async () => undefined,
        ),
      ),
    ).toBeNull();
    expect(prep.get("k")?.failure).toBe("handlesNotFound");
    const retry = job(async () => PROOF);
    expect(await prep.start("k", retry)).toEqual(PROOF);
    expect(retry.decrypt).toHaveBeenCalledTimes(1);
  });

  it("keeps rounds separate", async () => {
    const { prep } = setup();
    const j = job(async () => PROOF);
    await prep.start("k:1", j);
    await prep.start("k:2", j);
    expect(j.decrypt).toHaveBeenCalledTimes(2);
  });
});

describe("RoundReady lookup", () => {
  it("waits for the encrypted moves: retries every 5 s until the log shows up", async () => {
    const { prep } = setup();
    let calls = 0;
    const j = job(
      async () => PROOF,
      async () => (++calls < 4 ? undefined : HANDLES),
    );
    expect(await prep.start("k", j, "background")).toEqual(PROOF);
    expect(j.loadHandles).toHaveBeenCalledTimes(4);
    expect(prep.get("k")?.status).toBe("ready");
  });

  it("retries lookup errors too (RPC refused), then succeeds", async () => {
    const { prep } = setup();
    let calls = 0;
    const j = job(
      async () => PROOF,
      async () => {
        if (++calls === 1) throw new Error("HTTP 429");
        return HANDLES;
      },
    );
    expect(await prep.start("k", j)).toEqual(PROOF);
  });

  it("gives up after 60 s with handlesNotFound", async () => {
    const { prep } = setup();
    const j = job(
      async () => PROOF,
      async () => undefined,
    );
    expect(await prep.start("k", j, "background")).toBeNull();
    expect(j.loadHandles).toHaveBeenCalledTimes(HANDLES_RETRY_MAX_MS / HANDLES_RETRY_INTERVAL_MS + 1);
    expect(j.decrypt).not.toHaveBeenCalled();
    expect(prep.get("k")).toMatchObject({ status: "failed", failure: "handlesNotFound", origin: "background" });
  });

  it("a background 'not found' is not shown; after a click it is", () => {
    const failed = { status: "failed" as const, failure: "handlesNotFound" as const };
    expect(visibleFailure({ ...failed, origin: "background" })).toBeUndefined();
    expect(visibleFailure({ ...failed, origin: "click" })).toBe("handlesNotFound");
    expect(visibleFailure({ status: "failed", failure: "decryptionFailed", origin: "background" })).toBe(
      "decryptionFailed",
    );
    expect(visibleFailure({ status: "waiting", origin: "click" })).toBeUndefined();
    expect(visibleFailure(undefined)).toBeUndefined();
  });
});

describe("preparesInBackground", () => {
  const A = "0x1111111111111111111111111111111111111111" as Address;
  const B = "0x2222222222222222222222222222222222222222" as Address;
  const ORG = "0x3333333333333333333333333333333333333333" as Address;
  const OTHER = "0x4444444444444444444444444444444444444444" as Address;
  const awaiting = { state: MatchState.AwaitingReveal, playerA: A, playerB: B, creator: ORG };

  it("players and the creator prepare in the background", () => {
    expect(preparesInBackground(awaiting, A)).toBe(true);
    expect(preparesInBackground(awaiting, B)).toBe(true);
    expect(preparesInBackground(awaiting, ORG)).toBe(true);
    expect(preparesInBackground(awaiting, B.toUpperCase().replace("0X", "0x") as Address)).toBe(true);
  });

  it("spectators and disconnected visitors do not (they decrypt on click)", () => {
    expect(preparesInBackground(awaiting, OTHER)).toBe(false);
    expect(preparesInBackground(awaiting, undefined)).toBe(false);
  });

  it("Solo: player A and the organizer only, never the zero address", () => {
    const solo = { ...awaiting, playerB: zeroAddress };
    expect(preparesInBackground(solo, A)).toBe(true);
    expect(preparesInBackground(solo, ORG)).toBe(true);
    expect(preparesInBackground(solo, zeroAddress)).toBe(false);
  });

  it("only while the round is AwaitingReveal", () => {
    for (const state of [MatchState.Open, MatchState.Active, MatchState.Finished, MatchState.Cancelled]) {
      expect(preparesInBackground({ ...awaiting, state }, A)).toBe(false);
    }
  });
});
