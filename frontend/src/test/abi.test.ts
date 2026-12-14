import { describe, expect, it } from "vitest";

import { rpsFactoryAbi } from "@/abi/rpsFactory";
import { ccWethAbi } from "@/abi/ccWETH";
import { rpsMatchAbi } from "@/abi/rpsMatch";

const names = (abi: readonly { type: string; name?: string }[], type: string) =>
  abi.filter((e) => e.type === type).map((e) => e.name);

// Guards against a stale or wrong ABI: the frontend relies on these entries (spec §6).
describe("generated ABIs", () => {
  it("factory exposes the reads, writes and event the app uses", () => {
    const fns = names(rpsFactoryAbi, "function");
    for (const f of [
      "createMatch",
      "isActive",
      "isPaused",
      "creationFee",
      "frictionFeeBps",
      "maxRounds",
      "owner",
      "treasury",
      "template",
      "MIN_TIMEOUT",
      "MAX_TIMEOUT",
      "MIN_ACCEPT_TIMEOUT",
      "MAX_ACCEPT_TIMEOUT",
      "MAX_CREATION_FEE",
      "MAX_FEE_BPS",
      "setFees",
      "setTreasury",
      "setTemplate",
      "setPaused",
      "setMaxRounds",
      "transferOwnership",
    ])
      expect(fns).toContain(f);
    expect(names(rpsFactoryAbi, "event")).toContain("MatchCreated");
  });

  it("match exposes the game functions and events", () => {
    const fns = names(rpsMatchAbi, "function");
    for (const f of [
      "accept",
      "submitMove",
      "resolveRound",
      "claimTimeout",
      "cancelOpen",
      "expireOpen",
      "cancelExpired",
      "claimRewards",
      "claimRewardsConfidential",
      "prizeWrapper",
      "WRAP_RATE",
      "claimRefund",
      "fund",
      "sweepFee",
      "isSolo",
      "state",
      "round",
      "contributions",
    ])
      expect(fns).toContain(f);
    const events = names(rpsMatchAbi, "event");
    for (const e of [
      "Accepted",
      "Funded",
      "MoveSubmitted",
      "RoundReady",
      "MovesRevealed",
      "RoundResolved",
      "MatchFinished",
      "MatchCancelled",
      "RewardsClaimed",
    ])
      expect(events).toContain(e);
  });

  it("ccWETH exposes the token, wrap and 2-step unwrap the app uses", () => {
    const fns = names(ccWethAbi, "function");
    for (const f of [
      "name",
      "symbol",
      "decimals",
      "rate",
      "wrap",
      "unwrap",
      "finalizeUnwrap",
      "unwrapRequester",
      "confidentialBalanceOf",
    ])
      expect(fns).toContain(f);
    const events = names(ccWethAbi, "event");
    for (const e of ["Wrapped", "UnwrapRequested", "UnwrapFinalized", "ConfidentialTransfer"])
      expect(events).toContain(e);
    const errors = names(ccWethAbi, "error");
    for (const e of ["ZeroAmount", "NotMultipleOfRate", "InvalidUnwrapRequest", "EthTransferFailed"])
      expect(errors).toContain(e);
  });
});
