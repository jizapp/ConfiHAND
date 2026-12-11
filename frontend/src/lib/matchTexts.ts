import { zeroAddress, type Address } from "viem";

import { MatchState } from "@/config/enums";

import type { MatchData, Role, View } from "./deriveView";
import { outcomeFor } from "./moves";

// Which text to show for a round or a match result, by viewer and Solo / 2-player.
// The keys exist under Match.result (round result), Match.history (history rows) and
// Match.screens.finished (end of match), in EN and FR.

export type RoundOutcomeKey =
  | "invalid"
  | "draw"
  // 2-player, I play
  | "win"
  | "lose"
  // 2-player, I watch
  | "aWins"
  | "bWins"
  // Solo, I play
  | "beatBlockchain"
  | "blockchainWins"
  // Solo, I watch
  | "aBeatsBlockchain";

const isPlayer = (role: Role): role is "A" | "B" => role === "A" || role === "B";

/** Round outcome text key. `result` is RoundResolved.result, undefined when an invalid move ended the match. */
export function roundOutcomeKey(result: number | undefined, role: Role, solo: boolean): RoundOutcomeKey {
  if (result === undefined) return "invalid";
  if (result === 0) return "draw";
  if (solo) {
    if (result === 2) return "blockchainWins";
    return role === "A" ? "beatBlockchain" : "aBeatsBlockchain";
  }
  if (isPlayer(role)) return outcomeFor(result, role) === "win" ? "win" : "lose";
  return result === 1 ? "aWins" : "bWins";
}

export type FinishedTitleKey =
  | "youWin"
  | "youLose"
  /** rich: <winner></winner> */
  | "wins"
  | "youBeatBlockchain"
  | "blockchainWinsMatch"
  | "aBeatsBlockchain";

/** End-of-match title key. */
export function finishedTitleKey(
  view: Pick<View, "role" | "solo" | "winner">,
  me: Address | undefined,
): FinishedTitleKey {
  const blockchainWon = view.winner === "blockchain";
  if (view.solo) {
    if (blockchainWon) return "blockchainWinsMatch";
    return view.role === "A" ? "youBeatBlockchain" : "aBeatsBlockchain";
  }
  const iWon = !!me && typeof view.winner === "string" && view.winner.toLowerCase() === me.toLowerCase();
  if (iWon) return "youWin";
  if (isPlayer(view.role)) return "youLose";
  return "wins";
}

/** Side that won the match, or null (no winner). Solo: winner = 0 means the blockchain (side B). */
export function winnerSide(match: Pick<MatchData, "winner" | "playerA" | "playerB">): "A" | "B" | null {
  const w = match.winner.toLowerCase();
  if (w === match.playerA.toLowerCase()) return "A";
  if (w === match.playerB.toLowerCase()) return "B";
  return match.winner === zeroAddress && match.playerB === zeroAddress ? "B" : null;
}

/** Round-result banner: closes itself after this delay, then the next screen shows. */
export const ROUND_RESULT_AUTO_HIDE_MS = 3_000;

/** Longest wait for a round result that the state already shows (events late or lost). */
export const ROUND_RESULT_MAX_WAIT_MS = 20_000;

/**
 * The state is ahead of the history: the next screen waits for the round result
 * (MovesRevealed/RoundResolved), so "Pick your move" or the end screen never shows before it.
 * - playing at round N: rounds 1..N-1 were resolved (a round only advances through resolveRound);
 * - finished with both moves made: round N decided the match through resolveRound (a timeout win
 *   leaves exactly one move, and its last round is never revealed).
 */
export function waitingForRoundResult(
  match: Pick<MatchData, "round" | "state" | "movedA" | "movedB">,
  lastResolvedRound: number,
): boolean {
  if (match.state === MatchState.Active || match.state === MatchState.AwaitingReveal) {
    return match.round - 1 > lastResolvedRound;
  }
  if (match.state === MatchState.Finished) return match.movedA && match.movedB && match.round > lastResolvedRound;
  return false;
}

/** Re-read interval while the state is behind the history (see `stateBehindHistory`). */
export const STATE_CATCH_UP_MS = 2_000;

/**
 * The history is ahead of the state: round N is already resolved in the events, but the last state
 * read (from an RPC node a few seconds behind) still shows round N being played or waiting for its
 * reveal. Resolving round N always moves the match to round N+1 or ends it, so that screen is
 * outdated: the next screen waits for a newer read.
 */
export function stateBehindHistory(match: Pick<MatchData, "round" | "state">, lastResolvedRound: number): boolean {
  return (
    (match.state === MatchState.Active || match.state === MatchState.AwaitingReveal) && match.round <= lastResolvedRound
  );
}
