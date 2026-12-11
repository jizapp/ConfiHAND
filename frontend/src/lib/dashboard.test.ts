import { zeroAddress, type Address } from "viem";
import { describe, expect, it } from "vitest";

import { MatchState, Mode } from "@/config/enums";

import { classifyMatch, myResult, mySide, type MatchSummary } from "./dashboard";

const ME = "0x1111111111111111111111111111111111111111" as Address;
const FRIEND = "0x2222222222222222222222222222222222222222" as Address;
const NOW = 1_800_000_000;

const m = (patch: Partial<MatchSummary> = {}): MatchSummary => ({
  address: "0x9999999999999999999999999999999999999999",
  creator: ME,
  playerA: ME,
  playerB: FRIEND,
  acceptedA: true,
  acceptedB: false,
  mode: Mode.Enjoy,
  winsNeeded: 3,
  winsA: 0,
  winsB: 0,
  round: 0,
  matchStartTime: NOW + 1000,
  matchEndTime: NOW + 90_000,
  roundStart: 0,
  roundDeadline: 0,
  acceptDeadline: NOW + 900,
  movedA: false,
  movedB: false,
  state: MatchState.Open,
  pool: 0n,
  winner: zeroAddress,
  myContribution: 0n,
  ...patch,
});

const classify = (patch: Partial<MatchSummary>, me: Address = ME, now = NOW) => classifyMatch(m(patch), me, now);

describe("mySide", () => {
  it("finds my side, never B in Solo", () => {
    expect(mySide(m(), ME)).toBe("A");
    expect(mySide(m(), FRIEND)).toBe("B");
    expect(mySide(m({ playerA: FRIEND, playerB: zeroAddress }), ME)).toBeNull();
  });
});

describe("classifyMatch", () => {
  it("Open, I must accept -> invitations", () => {
    const c = classify({}, FRIEND);
    expect(c.tab).toBe("invitations");
    expect(c.countdown).toEqual({ kind: "acceptCloses", target: NOW + 900 });
  });

  it("Open, I already accepted or only organize -> upcoming", () => {
    expect(classify({}).tab).toBe("upcoming");
    expect(classify({ playerA: FRIEND, playerB: "0x4444444444444444444444444444444444444444" }).tab).toBe("upcoming");
  });

  it("Open past the acceptance deadline -> cancelled + expired", () => {
    expect(classify({}, ME, NOW + 901)).toEqual({ tab: "cancelled", badges: ["expired"] });
  });

  it("Active before round 1 -> upcoming with a start countdown", () => {
    const c = classify({ state: MatchState.Active, round: 1, roundStart: NOW + 500 });
    expect(c.tab).toBe("upcoming");
    expect(c.countdown).toEqual({ kind: "startsIn", target: NOW + 500 });
  });

  it("Active, I have not moved -> to play + your turn", () => {
    const c = classify({ state: MatchState.Active, round: 1, roundStart: NOW - 10 });
    expect(c).toEqual({
      tab: "toPlay",
      badges: ["yourTurn"],
      countdown: { kind: "endsIn", target: NOW + 90_000 },
    });
  });

  it("Active, opponent moved first -> move deadline countdown", () => {
    const c = classify({
      state: MatchState.Active,
      round: 1,
      roundStart: NOW - 10,
      movedB: true,
      roundDeadline: NOW + 300,
    });
    expect(c.badges).toEqual(["yourTurn"]);
    expect(c.countdown).toEqual({ kind: "moveDeadline", target: NOW + 300 });
  });

  it("Active, I moved -> to play, no badge", () => {
    expect(classify({ state: MatchState.Active, round: 1, roundStart: NOW - 10, movedA: true }).badges).toEqual([]);
  });

  it("Active, move deadline passed -> no 'your turn'", () => {
    const c = classify({
      state: MatchState.Active,
      round: 1,
      roundStart: NOW - 999,
      movedB: true,
      roundDeadline: NOW - 1,
    });
    expect(c.badges).toEqual([]);
  });

  it("AwaitingReveal -> to play + reveal", () => {
    expect(classify({ state: MatchState.AwaitingReveal, round: 2, roundStart: NOW - 10 }).badges).toEqual(["reveal"]);
  });

  it("past matchEndTime (not finished) -> cancelled + expired", () => {
    expect(classify({ state: MatchState.Active, roundStart: NOW - 10 }, ME, NOW + 90_001)).toEqual({
      tab: "cancelled",
      badges: ["expired"],
    });
  });

  it("Finished: claim for the winner with a pool, or for sponsors when the blockchain won", () => {
    expect(classify({ state: MatchState.Finished, winner: ME, pool: 10n }).badges).toEqual(["claim"]);
    expect(classify({ state: MatchState.Finished, winner: ME, pool: 0n }).badges).toEqual([]);
    expect(classify({ state: MatchState.Finished, winner: FRIEND, pool: 10n }).badges).toEqual([]);
    expect(
      classify({ state: MatchState.Finished, playerB: zeroAddress, winner: zeroAddress, myContribution: 5n }).badges,
    ).toEqual(["claim"]);
  });

  it("Cancelled: claim when I have a contribution to get back", () => {
    expect(classify({ state: MatchState.Cancelled }).badges).toEqual([]);
    expect(classify({ state: MatchState.Cancelled, myContribution: 5n })).toEqual({
      tab: "cancelled",
      badges: ["claim"],
    });
  });
});

describe("classifyMatch: Solo", () => {
  const ORG = "0x3333333333333333333333333333333333333333" as Address;
  const solo = (patch: Partial<MatchSummary> = {}) => ({ playerB: zeroAddress, acceptedB: false, ...patch });

  it("organized for me: invitation until I accept; the organizer sees it as upcoming", () => {
    const open = solo({ creator: ORG, acceptedA: false });
    expect(classify(open, ME).tab).toBe("invitations");
    expect(classify(open, ORG).tab).toBe("upcoming");
    expect(classify({ ...open, acceptedA: true }, ME).tab).toBe("upcoming");
  });

  it("played by me: upcoming before the start, then to play with Your turn and no move deadline", () => {
    const active = solo({ state: MatchState.Active, round: 1 });
    expect(classify({ ...active, roundStart: NOW + 20 }).tab).toBe("upcoming");
    expect(classify({ ...active, roundStart: NOW - 10, roundDeadline: NOW - 5 })).toEqual({
      tab: "toPlay",
      badges: ["yourTurn"],
      countdown: { kind: "endsIn", target: NOW + 90_000 },
    });
  });

  it("after my move: Reveal", () => {
    expect(classify(solo({ state: MatchState.AwaitingReveal, round: 1, roundStart: NOW - 10 })).badges).toEqual([
      "reveal",
    ]);
  });

  it("finished: claim when I won a pool, or when the blockchain won and I funded", () => {
    const fin = solo({ state: MatchState.Finished, pool: 10n });
    expect(classify({ ...fin, winner: ME }).badges).toEqual(["claim"]);
    expect(classify({ ...fin, winner: zeroAddress, myContribution: 10n }).badges).toEqual(["claim"]);
    expect(classify({ ...fin, winner: zeroAddress }).badges).toEqual([]);
  });

  it("never treats me as player B", () => {
    expect(mySide(m(solo()), zeroAddress)).toBeNull();
  });
});

describe("classifyMatch: next round right after a reveal", () => {
  it("round 2 is to play, not upcoming, even if the local clock lags", () => {
    expect(classify({ state: MatchState.Active, round: 2, roundStart: NOW + 5 }).tab).toBe("toPlay");
    expect(classify({ state: MatchState.Active, round: 1, roundStart: NOW + 5 }).tab).toBe("upcoming");
  });
});

describe("myResult (finished matches list)", () => {
  const fin = (patch: Partial<MatchSummary>) => m({ state: MatchState.Finished, ...patch });
  it("player A or B: won / lost", () => {
    expect(myResult(fin({ winner: ME }), ME)).toBe("won");
    expect(myResult(fin({ winner: FRIEND }), ME)).toBe("lost");
    expect(myResult(fin({ playerA: FRIEND, playerB: ME, winner: ME }), ME)).toBe("won");
    expect(myResult(fin({ playerA: FRIEND, playerB: ME, winner: FRIEND }), ME)).toBe("lost");
  });
  it("Solo: the blockchain (winner 0) beats me", () => {
    expect(myResult(fin({ playerB: zeroAddress, winner: zeroAddress }), ME)).toBe("lost");
    expect(myResult(fin({ playerB: zeroAddress, winner: ME }), ME)).toBe("won");
  });
  it("organizer, spectator, not connected or not finished: nothing", () => {
    const other = "0x3333333333333333333333333333333333333333" as Address;
    expect(myResult(fin({ playerA: FRIEND, playerB: other, winner: FRIEND }), ME)).toBeNull();
    expect(myResult(fin({ winner: ME }), undefined)).toBeNull();
    expect(myResult(m({ state: MatchState.Active, winner: ME }), ME)).toBeNull();
  });
});
