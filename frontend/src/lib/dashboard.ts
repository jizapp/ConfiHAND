import { zeroAddress, type Address } from "viem";

import { MatchState } from "@/config/enums";

/** What the dashboard reads for each match (one multicall). Times in unix seconds. */
export type MatchSummary = {
  address: Address;
  creator: Address;
  playerA: Address;
  playerB: Address;
  acceptedA: boolean;
  acceptedB: boolean;
  mode: number;
  winsNeeded: number;
  winsA: number;
  winsB: number;
  round: number;
  matchStartTime: number;
  matchEndTime: number;
  roundStart: number;
  roundDeadline: number;
  acceptDeadline: number;
  movedA: boolean;
  movedB: boolean;
  state: number;
  pool: bigint;
  winner: Address;
  /** contributions(me) */
  myContribution: bigint;
};

export const TABS = ["invitations", "toPlay", "upcoming", "finished", "cancelled"] as const;
export type Tab = (typeof TABS)[number];

export type Badge = "yourTurn" | "reveal" | "claim" | "expired";

export type CountdownKind = "acceptCloses" | "startsIn" | "moveDeadline" | "endsIn";

export type Classification = {
  tab: Tab;
  badges: Badge[];
  countdown?: { kind: CountdownKind; target: number };
};

const same = (a: Address | undefined, b: Address | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export function isSolo(m: Pick<MatchSummary, "playerB">): boolean {
  return m.playerB === zeroAddress;
}

/** "A", "B" or null (organizer / spectator). */
export function mySide(m: Pick<MatchSummary, "playerA" | "playerB">, me: Address | undefined): "A" | "B" | null {
  if (same(m.playerA, me)) return "A";
  if (!isSolo(m) && same(m.playerB, me)) return "B";
  return null;
}

/**
 * My result in a finished match: "won" / "lost" when I play, null otherwise (organizer, spectator,
 * or not finished). A finished match always has a winner (no winner after maxRounds = cancelled);
 * in Solo, winner 0 is the blockchain.
 */
export function myResult(
  m: Pick<MatchSummary, "state" | "playerA" | "playerB" | "winner">,
  me: Address | undefined,
): "won" | "lost" | null {
  if (m.state !== MatchState.Finished) return null;
  const side = mySide(m, me);
  if (!side) return null;
  return same(m.winner, side === "A" ? m.playerA : m.playerB) ? "won" : "lost";
}

/**
 * Puts each match in exactly one tab (rules approved for milestone 2):
 * - Invitations: Open, I am a player and have not accepted
 * - Upcoming: Open and I accepted (or I only organize), or Active before round 1 opens
 * - To play: Active after the start, or AwaitingReveal
 * - Finished: Finished
 * - Cancelled: Cancelled, plus stuck matches (past matchEndTime, or Open past acceptDeadline) with "Expired"
 */
export function classifyMatch(m: MatchSummary, me: Address | undefined, now: number): Classification {
  const side = mySide(m, me);
  const refundable = m.myContribution > 0n;

  if (m.state === MatchState.Cancelled) {
    return { tab: "cancelled", badges: refundable ? ["claim"] : [] };
  }

  if (m.state === MatchState.Finished) {
    const iWon = m.winner !== zeroAddress && same(m.winner, me) && m.pool > 0n;
    const blockchainWonRefund = m.winner === zeroAddress && refundable;
    return { tab: "finished", badges: iWon || blockchainWonRefund ? ["claim"] : [] };
  }

  // Open, Active or AwaitingReveal past the end time: only cancelExpired() remains
  if (now > m.matchEndTime) return { tab: "cancelled", badges: ["expired"] };

  if (m.state === MatchState.Open) {
    if (now > m.acceptDeadline) return { tab: "cancelled", badges: ["expired"] };
    const countdown = { kind: "acceptCloses" as const, target: m.acceptDeadline };
    const mustAccept = (side === "A" && !m.acceptedA) || (side === "B" && !m.acceptedB);
    return { tab: mustAccept ? "invitations" : "upcoming", badges: [], countdown };
  }

  if (m.state === MatchState.Active) {
    // only round 1 opens in the future; later rounds open at the block that resolved the previous one
    if (m.round <= 1 && now < m.roundStart) {
      return { tab: "upcoming", badges: [], countdown: { kind: "startsIn", target: m.roundStart } };
    }
    const timedOut = !isSolo(m) && m.roundDeadline !== 0 && now > m.roundDeadline;
    const iMoved = side === "A" ? m.movedA : side === "B" ? m.movedB : true;
    const badges: Badge[] = side && !iMoved && !timedOut ? ["yourTurn"] : [];
    const countdown =
      !isSolo(m) && m.roundDeadline !== 0 && !timedOut
        ? { kind: "moveDeadline" as const, target: m.roundDeadline }
        : { kind: "endsIn" as const, target: m.matchEndTime };
    return { tab: "toPlay", badges, countdown };
  }

  // AwaitingReveal: anyone can send resolveRound
  return { tab: "toPlay", badges: ["reveal"], countdown: { kind: "endsIn", target: m.matchEndTime } };
}
