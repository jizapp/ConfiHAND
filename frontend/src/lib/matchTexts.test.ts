import type { Address } from "viem";
import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

import { MatchState } from "@/config/enums";

import {
  finishedTitleKey,
  stateBehindHistory,
  waitingForRoundResult,
  roundOutcomeKey,
  winnerSide,
  type FinishedTitleKey,
  type RoundOutcomeKey,
} from "./matchTexts";

const A = "0x1111111111111111111111111111111111111111" as Address;
const B = "0x2222222222222222222222222222222222222222" as Address;

describe("roundOutcomeKey", () => {
  it("Solo, I play", () => {
    expect(roundOutcomeKey(1, "A", true)).toBe("beatBlockchain");
    expect(roundOutcomeKey(2, "A", true)).toBe("blockchainWins");
    expect(roundOutcomeKey(0, "A", true)).toBe("draw");
    expect(roundOutcomeKey(undefined, "A", true)).toBe("invalid");
  });
  it("Solo, I watch or organize", () => {
    expect(roundOutcomeKey(1, "spectator", true)).toBe("aBeatsBlockchain");
    expect(roundOutcomeKey(1, "organizer", true)).toBe("aBeatsBlockchain");
    expect(roundOutcomeKey(2, "organizer", true)).toBe("blockchainWins");
  });
  it("2-player", () => {
    expect(roundOutcomeKey(1, "A", false)).toBe("win");
    expect(roundOutcomeKey(1, "B", false)).toBe("lose");
    expect(roundOutcomeKey(2, "B", false)).toBe("win");
    expect(roundOutcomeKey(2, "spectator", false)).toBe("bWins");
    expect(roundOutcomeKey(1, "spectator", false)).toBe("aWins");
  });
});

describe("finishedTitleKey", () => {
  it("Solo", () => {
    expect(finishedTitleKey({ role: "A", solo: true, winner: A }, A)).toBe("youBeatBlockchain");
    expect(finishedTitleKey({ role: "A", solo: true, winner: "blockchain" }, A)).toBe("blockchainWinsMatch");
    expect(finishedTitleKey({ role: "spectator", solo: true, winner: A }, B)).toBe("aBeatsBlockchain");
    expect(finishedTitleKey({ role: "organizer", solo: true, winner: "blockchain" }, B)).toBe("blockchainWinsMatch");
  });
  it("2-player", () => {
    expect(finishedTitleKey({ role: "B", solo: false, winner: B }, B)).toBe("youWin");
    expect(finishedTitleKey({ role: "A", solo: false, winner: B }, A)).toBe("youLose");
    expect(finishedTitleKey({ role: "spectator", solo: false, winner: B }, undefined)).toBe("wins");
  });
});

describe("every key has an EN and FR text", () => {
  const rounds: RoundOutcomeKey[] = [
    "invalid",
    "draw",
    "win",
    "lose",
    "aWins",
    "bWins",
    "beatBlockchain",
    "blockchainWins",
    "aBeatsBlockchain",
  ];
  const finished: FinishedTitleKey[] = [
    "youWin",
    "youLose",
    "wins",
    "youBeatBlockchain",
    "blockchainWinsMatch",
    "aBeatsBlockchain",
  ];
  it.each([
    ["en", en],
    ["fr", fr],
  ])("%s", (_, messages) => {
    const m = messages.Match as unknown as {
      result: Record<string, string>;
      history: Record<string, string>;
      screens: { finished: Record<string, string> };
    };
    for (const k of rounds) {
      expect(m.result[k], `result.${k}`).toBeTruthy();
      expect(m.history[k], `history.${k}`).toBeTruthy();
    }
    for (const k of finished) expect(m.screens.finished[k], `finished.${k}`).toBeTruthy();
    expect(m.result.blockchainPlayed).toContain("{move}");
  });
});

describe("winnerSide (gold hand)", () => {
  const ZERO = "0x0000000000000000000000000000000000000000" as Address;
  it("finds the winning side, case-insensitively", () => {
    expect(winnerSide({ winner: A, playerA: A, playerB: B })).toBe("A");
    expect(winnerSide({ winner: B.toUpperCase().replace("0X", "0x") as Address, playerA: A, playerB: B })).toBe("B");
  });
  it("Solo: the blockchain (winner 0) is side B", () => {
    expect(winnerSide({ winner: ZERO, playerA: A, playerB: ZERO })).toBe("B");
    expect(winnerSide({ winner: A, playerA: A, playerB: ZERO })).toBe("A");
  });
  it("no winner in 2-player", () => {
    expect(winnerSide({ winner: ZERO, playerA: A, playerB: B })).toBeNull();
  });
});

describe("waitingForRoundResult (no next screen before the result)", () => {
  const m = { movedA: false, movedB: false };
  it("state at round 3 but history only up to round 1: wait", () => {
    expect(waitingForRoundResult({ ...m, round: 3, state: MatchState.Active }, 1)).toBe(true);
    expect(waitingForRoundResult({ ...m, round: 2, state: MatchState.AwaitingReveal }, 0)).toBe(true);
  });
  it("history up to date: no wait", () => {
    expect(waitingForRoundResult({ ...m, round: 3, state: MatchState.Active }, 2)).toBe(false);
    expect(waitingForRoundResult({ ...m, round: 1, state: MatchState.Active }, 0)).toBe(false);
  });
  it("finished through the last reveal (both moved): the end screen waits for that round", () => {
    const fin = { round: 3, state: MatchState.Finished, movedA: true, movedB: true };
    expect(waitingForRoundResult(fin, 2)).toBe(true);
    expect(waitingForRoundResult(fin, 3)).toBe(false);
  });
  it("finished by timeout (one move): no round to wait for", () => {
    expect(waitingForRoundResult({ round: 3, state: MatchState.Finished, movedA: true, movedB: false }, 2)).toBe(false);
  });
  it("not while open or cancelled", () => {
    expect(waitingForRoundResult({ ...m, round: 0, state: MatchState.Open }, 0)).toBe(false);
    expect(waitingForRoundResult({ round: 3, state: MatchState.Cancelled, movedA: true, movedB: true }, 1)).toBe(false);
  });
});

describe("stateBehindHistory (outdated state after a round result)", () => {
  it("round N resolved but the state still shows round N: outdated", () => {
    expect(stateBehindHistory({ round: 2, state: MatchState.AwaitingReveal }, 2)).toBe(true);
    expect(stateBehindHistory({ round: 2, state: MatchState.Active }, 2)).toBe(true);
  });
  it("the next round or the end of the match: up to date", () => {
    expect(stateBehindHistory({ round: 3, state: MatchState.Active }, 2)).toBe(false);
    expect(stateBehindHistory({ round: 3, state: MatchState.AwaitingReveal }, 2)).toBe(false);
    expect(stateBehindHistory({ round: 2, state: MatchState.Finished }, 2)).toBe(false);
  });
  it("first round, nothing resolved yet: up to date", () => {
    expect(stateBehindHistory({ round: 1, state: MatchState.Active }, 0)).toBe(false);
    expect(stateBehindHistory({ round: 0, state: MatchState.Open }, 0)).toBe(false);
  });
});
