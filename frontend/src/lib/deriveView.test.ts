import { zeroAddress, type Address } from "viem";
import { describe, expect, it } from "vitest";

import { MatchState, Mode } from "@/config/enums";

import { deriveView, rewardAmount, roleOf, type MatchData } from "./deriveView";

const A = "0x1111111111111111111111111111111111111111" as Address;
const B = "0x2222222222222222222222222222222222222222" as Address;
const ORG = "0x3333333333333333333333333333333333333333" as Address;
const OTHER = "0x4444444444444444444444444444444444444444" as Address;
const NOW = 1_800_000_000;

const m = (patch: Partial<MatchData> = {}): MatchData => ({
  address: "0x9999999999999999999999999999999999999999",
  creator: A,
  playerA: A,
  playerB: B,
  acceptedA: true,
  acceptedB: false,
  mode: Mode.Enjoy,
  winsNeeded: 2,
  winsA: 0,
  winsB: 0,
  round: 0,
  moveTimeout: 60,
  matchStartTime: NOW + 1000,
  matchEndTime: NOW + 90_000,
  roundStart: 0,
  roundDeadline: 0,
  acceptDeadline: NOW + 900,
  movedA: false,
  movedB: false,
  state: MatchState.Open,
  pool: 0n,
  sponsorCount: 0,
  feeBps: 500,
  winner: zeroAddress,
  rewardOwed: 0n,
  feeOwed: 0n,
  maxRounds: 10,
  minContribution: 1000n,
  maxSponsors: 20,
  myContribution: 0n,
  ...patch,
});

const active = (patch: Partial<MatchData> = {}) =>
  m({ state: MatchState.Active, acceptedB: true, round: 1, roundStart: NOW - 10, matchStartTime: NOW - 10, ...patch });

describe("roleOf / rewardAmount", () => {
  it("finds the role, case-insensitively", () => {
    expect(roleOf(m(), A.toUpperCase().replace("0X", "0x") as Address)).toBe("A");
    expect(roleOf(m(), B)).toBe("B");
    expect(roleOf(m({ creator: ORG }), ORG)).toBe("organizer");
    expect(roleOf(m(), OTHER)).toBe("spectator");
    expect(roleOf(m(), undefined)).toBe("spectator");
  });
  it("never maps the zero address to B in Solo", () => {
    expect(roleOf(m({ playerB: zeroAddress }), zeroAddress)).toBe("spectator");
  });
  it("computes the winner's share with the contract's integer math", () => {
    expect(rewardAmount(10_000n, 500)).toBe(9_500n);
    expect(rewardAmount(999n, 500)).toBe(950n); // fee floors to 49
    expect(rewardAmount(1000n, 0)).toBe(1000n);
  });
});

describe("deriveView: Open", () => {
  it("player B can accept, with the acceptance countdown", () => {
    const v = deriveView(m(), B, NOW);
    expect(v.screen).toBe("open");
    expect(v.actions).toEqual(["accept"]);
    expect(v.primary).toBe("accept");
    expect(v.countdown).toEqual({ kind: "acceptCloses", target: NOW + 900 });
    expect(v.accepted).toEqual({ A: true, B: false });
  });
  it("creator A already accepted: only cancelOpen, no primary", () => {
    const v = deriveView(m(), A, NOW);
    expect(v.actions).toEqual(["cancelOpen"]);
    expect(v.primary).toBeUndefined();
  });
  it("creator A not accepted yet: accept then cancelOpen", () => {
    expect(deriveView(m({ acceptedA: false }), A, NOW).actions).toEqual(["accept", "cancelOpen"]);
  });
  it("organizer (not a player) can cancel; spectator has nothing", () => {
    expect(deriveView(m({ creator: ORG }), ORG, NOW).actions).toEqual(["cancelOpen"]);
    expect(deriveView(m(), OTHER, NOW).actions).toEqual([]);
    expect(deriveView(m(), undefined, NOW).role).toBe("spectator");
  });
  it("Friction adds fund for everyone", () => {
    expect(deriveView(m({ mode: Mode.Friction }), OTHER, NOW).actions).toEqual(["fund"]);
    expect(deriveView(m({ mode: Mode.Friction }), B, NOW).actions).toEqual(["accept", "fund"]);
  });
  it("accept closed: expireOpen for anyone", () => {
    const v = deriveView(m(), OTHER, NOW + 901);
    expect(v.screen).toBe("acceptClosed");
    expect(v.actions).toEqual(["expireOpen"]);
    expect(v.primary).toBe("expireOpen");
  });
  it("accept deadline itself is still open", () => {
    expect(deriveView(m(), B, NOW + 900).screen).toBe("open");
  });
});

describe("deriveView: Active", () => {
  it("before the start: countdown, no action", () => {
    const v = deriveView(active({ roundStart: NOW + 30 }), A, NOW);
    expect(v.screen).toBe("startCountdown");
    expect(v.actions).toEqual([]);
    expect(v.countdown).toEqual({ kind: "startsIn", target: NOW + 30 });
  });

  it("my turn, nobody moved: pickMove, countdown to match end", () => {
    const v = deriveView(active(), A, NOW);
    expect(v.screen).toBe("pickMove");
    expect(v.primary).toBe("submitMove");
    expect(v.opponentMoved).toBe(false);
    expect(v.moveLocked).toBe(false);
    expect(v.countdown).toEqual({ kind: "endsIn", target: NOW + 90_000 });
  });

  it("my turn, opponent moved: move deadline runs", () => {
    const v = deriveView(active({ movedA: true, roundDeadline: NOW + 40 }), B, NOW);
    expect(v.screen).toBe("pickMove");
    expect(v.opponentMoved).toBe(true);
    expect(v.countdown).toEqual({ kind: "moveDeadline", target: NOW + 40 });
    expect(v.moveLocked).toBe(false);
  });

  it("locks the move less than 15 s before the deadline", () => {
    const v = deriveView(active({ movedA: true, roundDeadline: NOW + 10 }), B, NOW);
    expect(v.moveLocked).toBe(true);
    expect(v.primary).toBeUndefined();
    expect(v.actions).toEqual(["submitMove"]);
  });

  it("I moved: waiting for the opponent", () => {
    const v = deriveView(active({ movedA: true, roundDeadline: NOW + 40 }), A, NOW);
    expect(v.screen).toBe("waitingOpponent");
    expect(v.actions).toEqual([]);
    expect(v.countdown?.kind).toBe("moveDeadline");
  });

  it("timeout: claimTimeout for anyone, the player who moved wins", () => {
    const v = deriveView(active({ movedB: true, roundDeadline: NOW - 1 }), OTHER, NOW);
    expect(v.screen).toBe("timeout");
    expect(v.actions).toEqual(["claimTimeout"]);
    expect(v.primary).toBe("claimTimeout");
    expect(v.timeoutWinner).toBe(B);
  });

  it("no timeout exactly at the deadline", () => {
    expect(deriveView(active({ movedA: true, roundDeadline: NOW }), B, NOW).screen).toBe("pickMove");
  });

  it("spectator during a round", () => {
    const v = deriveView(active({ mode: Mode.Friction }), OTHER, NOW);
    expect(v.screen).toBe("roundInProgress");
    expect(v.actions).toEqual(["fund"]);
  });

  it("Solo: no move deadline and no timeout", () => {
    const v = deriveView(active({ playerB: zeroAddress, movedB: true, roundDeadline: NOW - 100 }), A, NOW);
    expect(v.solo).toBe(true);
    expect(v.screen).toBe("pickMove");
    expect(v.countdown?.kind).toBe("endsIn");
    expect(v.moveLocked).toBe(false);
  });
});

describe("deriveView: AwaitingReveal", () => {
  const awaiting = (patch: Partial<MatchData> = {}) =>
    active({ state: MatchState.AwaitingReveal, movedA: true, movedB: true, ...patch });

  it("the last mover gets resolveRound as the main action", () => {
    const v = deriveView(awaiting(), B, NOW, { lastMover: B });
    expect(v.screen).toBe("reveal");
    expect(v.actions).toEqual(["resolveRound"]);
    expect(v.primary).toBe("resolveRound");
  });
  it("the other player and spectators can reveal, without primary", () => {
    expect(deriveView(awaiting(), A, NOW, { lastMover: B }).primary).toBeUndefined();
    expect(deriveView(awaiting(), OTHER, NOW, { lastMover: B }).actions).toEqual(["resolveRound"]);
    expect(deriveView(awaiting(), B, NOW).primary).toBeUndefined(); // logs not loaded yet
  });
  it("Solo: player A is the last mover", () => {
    expect(deriveView(awaiting({ playerB: zeroAddress }), A, NOW).primary).toBe("resolveRound");
  });
});

describe("deriveView: expired", () => {
  it.each([MatchState.Open, MatchState.Active, MatchState.AwaitingReveal])("state %i past matchEndTime", (state) => {
    const v = deriveView(m({ state }), OTHER, NOW + 90_001);
    expect(v.screen).toBe("expired");
    expect(v.actions).toEqual(["cancelExpired"]);
    expect(v.primary).toBe("cancelExpired");
  });
});

describe("deriveView: Finished", () => {
  const fin = (patch: Partial<MatchData> = {}) => m({ state: MatchState.Finished, winner: A, winsA: 2, ...patch });

  it("winner with a pool: claimRewards, pool minus fee", () => {
    const v = deriveView(fin({ mode: Mode.Friction, pool: 10_000n }), A, NOW);
    expect(v.screen).toBe("finished");
    expect(v.actions).toEqual(["claimRewards"]);
    expect(v.primary).toBe("claimRewards");
    expect(v.rewardAmount).toBe(9_500n);
    expect(v.winner).toBe(A);
    expect(v.rewardTransferFailed).toBe(false);
  });
  it("winner without rewards, loser, spectator: nothing to claim, no fund", () => {
    expect(deriveView(fin({ mode: Mode.Friction }), A, NOW).actions).toEqual([]);
    expect(deriveView(fin({ pool: 10_000n }), B, NOW).actions).toEqual([]);
    expect(deriveView(fin({ pool: 10_000n }), OTHER, NOW).actions).toEqual([]);
  });
  it("reports a failed reward transfer", () => {
    expect(deriveView(fin({ pool: 10_000n, rewardOwed: 9_500n }), B, NOW).rewardTransferFailed).toBe(true);
  });
  it("blockchain won (Solo): sponsors get refunds", () => {
    const solo = fin({ playerB: zeroAddress, winner: zeroAddress, pool: 5_000n });
    const sponsor = deriveView({ ...solo, myContribution: 5_000n }, OTHER, NOW);
    expect(sponsor.winner).toBe("blockchain");
    expect(sponsor.actions).toEqual(["claimRefund"]);
    expect(deriveView(solo, OTHER, NOW).actions).toEqual([]);
  });
  it("wins over the expiry check", () => {
    expect(deriveView(fin(), A, NOW + 999_999).screen).toBe("finished");
  });
});

describe("deriveView: Cancelled", () => {
  it("with a contribution: claimRefund", () => {
    const v = deriveView(m({ state: MatchState.Cancelled, myContribution: 1n }), OTHER, NOW);
    expect(v.screen).toBe("cancelled");
    expect(v.actions).toEqual(["claimRefund"]);
    expect(v.primary).toBe("claimRefund");
  });
  it("without a contribution: nothing, even in Friction", () => {
    const v = deriveView(m({ state: MatchState.Cancelled, mode: Mode.Friction }), A, NOW + 999_999);
    expect(v.screen).toBe("cancelled");
    expect(v.actions).toEqual([]);
    expect(v.primary).toBeUndefined();
  });
});

describe("deriveView: Solo", () => {
  // creator = player A: auto-accepted at creation, usually Active right away
  const solo = (patch: Partial<MatchData> = {}) => m({ playerB: zeroAddress, acceptedB: false, ...patch });
  const soloActive = (patch: Partial<MatchData> = {}) =>
    solo({ state: MatchState.Active, round: 1, roundStart: NOW - 10, matchStartTime: NOW - 10, ...patch });

  it("organized for someone else: only player A accepts, no B in the list of actions", () => {
    const open = solo({ creator: ORG, acceptedA: false });
    const a = deriveView(open, A, NOW);
    expect(a).toMatchObject({ screen: "open", role: "A", solo: true, actions: ["accept"], primary: "accept" });
    expect(deriveView(open, ORG, NOW).actions).toEqual(["cancelOpen"]);
    expect(deriveView(open, OTHER, NOW).actions).toEqual([]);
    expect(deriveView(open, zeroAddress, NOW).role).toBe("spectator");
  });

  it("acceptance closed when player A did not accept", () => {
    const v = deriveView(solo({ creator: ORG, acceptedA: false }), ORG, NOW + 901);
    expect(v).toMatchObject({ screen: "acceptClosed", actions: ["expireOpen"] });
  });

  it("before the start", () => {
    expect(deriveView(soloActive({ roundStart: NOW + 20 }), A, NOW).screen).toBe("startCountdown");
  });

  it("pick a move: no move deadline, no lock, countdown to the match end", () => {
    const v = deriveView(soloActive({ roundDeadline: NOW + 5 }), A, NOW);
    expect(v).toMatchObject({ screen: "pickMove", primary: "submitMove", moveLocked: false, opponentMoved: false });
    expect(v.countdown).toEqual({ kind: "endsIn", target: NOW + 90_000 });
  });

  it("never a timeout or claimTimeout", () => {
    for (const patch of [
      { movedA: true, roundDeadline: NOW - 100 },
      { movedB: true, roundDeadline: NOW - 100 },
    ]) {
      for (const me of [A, ORG, OTHER]) {
        const v = deriveView(soloActive(patch), me, NOW);
        expect(v.screen).not.toBe("timeout");
        expect(v.actions).not.toContain("claimTimeout");
      }
    }
  });

  it("spectator during a round", () => {
    expect(deriveView(soloActive(), OTHER, NOW).screen).toBe("roundInProgress");
  });

  it("after my move: reveal is the main action at once, without logs", () => {
    const awaiting = soloActive({ state: MatchState.AwaitingReveal, movedA: true, movedB: true });
    expect(deriveView(awaiting, A, NOW)).toMatchObject({
      screen: "reveal",
      actions: ["resolveRound"],
      primary: "resolveRound",
    });
    expect(deriveView(awaiting, A, NOW, { lastMover: OTHER }).primary).toBe("resolveRound");
    expect(deriveView(awaiting, OTHER, NOW).primary).toBeUndefined();
    expect(deriveView(awaiting, ORG, NOW).actions).toEqual(["resolveRound"]);
  });

  it("Friction: fund stays available while playing", () => {
    expect(deriveView(soloActive({ mode: Mode.Friction }), A, NOW).actions).toEqual(["submitMove", "fund"]);
  });

  it("blockchain wins: refund for sponsors (including a self-funding player), no rewards", () => {
    const fin = solo({ state: MatchState.Finished, mode: Mode.Friction, winner: zeroAddress, pool: 2_000n, winsB: 2 });
    const self = deriveView({ ...fin, myContribution: 1_000n }, A, NOW);
    expect(self).toMatchObject({
      screen: "finished",
      winner: "blockchain",
      actions: ["claimRefund"],
      primary: "claimRefund",
    });
    expect(self.rewardAmount).toBeUndefined();
    expect(deriveView({ ...fin, myContribution: 1_000n }, OTHER, NOW).actions).toEqual(["claimRefund"]);
    expect(deriveView(fin, A, NOW).actions).toEqual([]);
    expect(deriveView(fin, zeroAddress, NOW).actions).toEqual([]); // address 0 is never "the winner"
  });

  it("player wins in Friction: claim rewards (pool minus fee), no refund even if self-funded", () => {
    const fin = solo({ state: MatchState.Finished, mode: Mode.Friction, winner: A, pool: 2_000n, winsA: 2 });
    const v = deriveView({ ...fin, myContribution: 2_000n }, A, NOW);
    expect(v).toMatchObject({ winner: A, actions: ["claimRewards"], rewardAmount: 1_900n });
    expect(deriveView({ ...fin, myContribution: 500n }, OTHER, NOW).actions).toEqual([]);
  });

  it("player wins in Enjoy: nothing to claim", () => {
    expect(deriveView(solo({ state: MatchState.Finished, winner: A }), A, NOW).actions).toEqual([]);
  });

  it("expired and cancelled", () => {
    expect(deriveView(soloActive(), A, NOW + 90_001).screen).toBe("expired");
    expect(deriveView(solo({ state: MatchState.Cancelled, myContribution: 1n }), A, NOW).actions).toEqual([
      "claimRefund",
    ]);
  });
});

describe("deriveView: next round right after a reveal", () => {
  it("round 2 opened at the reveal block: never 'starts soon', even if the local clock lags", () => {
    const v = deriveView(active({ round: 2, winsA: 1, roundStart: NOW + 5 }), A, NOW);
    expect(v.screen).toBe("pickMove");
    expect(v.primary).toBe("submitMove");
  });
  it("round 1 before matchStartTime still shows the start countdown", () => {
    expect(deriveView(active({ round: 1, roundStart: NOW + 5 }), A, NOW).screen).toBe("startCountdown");
  });
});
