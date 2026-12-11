import { zeroAddress, type Address } from "viem";

import { MatchState, Mode } from "@/config/enums";

import { MOVE_SAFETY_MARGIN } from "./time";

/** Full match state, read in one multicall. Times in unix seconds. */
export type MatchData = {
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
  moveTimeout: number;
  matchStartTime: number;
  matchEndTime: number;
  roundStart: number;
  roundDeadline: number;
  acceptDeadline: number;
  movedA: boolean;
  movedB: boolean;
  state: number;
  pool: bigint;
  sponsorCount: number;
  feeBps: number;
  winner: Address;
  rewardOwed: bigint;
  feeOwed: bigint;
  maxRounds: number;
  minContribution: bigint;
  maxSponsors: number;
  /** contributions(me), 0 when not connected */
  myContribution: bigint;
};

export type Screen =
  | "cancelled"
  | "finished"
  | "expired"
  | "acceptClosed"
  | "open"
  | "startCountdown"
  | "timeout"
  | "pickMove"
  | "waitingOpponent"
  | "roundInProgress"
  | "reveal";

export type Action =
  | "accept"
  | "cancelOpen"
  | "expireOpen"
  | "cancelExpired"
  | "claimTimeout"
  | "claimRewards"
  | "claimRefund"
  | "fund"
  | "submitMove"
  | "resolveRound";

export type Role = "A" | "B" | "organizer" | "spectator";

export type CountdownKind = "acceptCloses" | "startsIn" | "moveDeadline" | "endsIn";

export type View = {
  screen: Screen;
  role: Role;
  solo: boolean;
  /** allowed actions, in display order */
  actions: Action[];
  /** the main call to action, when there is one */
  primary?: Action;
  countdown?: { kind: CountdownKind; target: number };
  /** pickMove: the opponent already moved, so roundDeadline runs */
  opponentMoved?: boolean;
  /** pickMove: less than MOVE_SAFETY_MARGIN before roundDeadline, the move button is disabled */
  moveLocked?: boolean;
  /** claimRewards: what the winner receives (pool minus the fee) */
  rewardAmount?: bigint;
  /** finished: winner address, or "blockchain" (Solo, winner = 0) */
  winner?: Address | "blockchain";
  /** finished: the winner's transfer failed and the amount stays in the match */
  rewardTransferFailed?: boolean;
  /** timeout: who wins when claimTimeout is sent (the player who moved) */
  timeoutWinner?: Address;
  /** open: acceptance status of each player */
  accepted?: { A: boolean; B: boolean };
};

export type DeriveExtra = {
  /** last player who submitted a move this round (from MoveSubmitted logs), if known */
  lastMover?: Address;
};

const same = (a: Address | undefined, b: Address | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export function roleOf(m: Pick<MatchData, "playerA" | "playerB" | "creator">, me: Address | undefined): Role {
  if (same(m.playerA, me)) return "A";
  if (m.playerB !== zeroAddress && same(m.playerB, me)) return "B";
  if (same(m.creator, me)) return "organizer";
  return "spectator";
}

/** Winner's share: pool - pool * feeBps / 10000 (same integer math as claimRewards). */
export function rewardAmount(pool: bigint, feeBps: number): bigint {
  return pool - (pool * BigInt(feeBps)) / 10_000n;
}

/** Screen and allowed actions, evaluated in the order of spec §8. */
export function deriveView(m: MatchData, me: Address | undefined, now: number, extra: DeriveExtra = {}): View {
  const role = roleOf(m, me);
  const solo = m.playerB === zeroAddress;
  const isPlayer = role === "A" || role === "B";
  const friction = m.mode === Mode.Friction;
  const refundable = m.myContribution > 0n;
  const base = { role, solo };
  const withFund = (actions: Action[]): Action[] => (friction ? [...actions, "fund"] : actions);

  // 1. Cancelled
  if (m.state === MatchState.Cancelled) {
    const actions: Action[] = refundable ? ["claimRefund"] : [];
    return { ...base, screen: "cancelled", actions, primary: actions[0] };
  }

  // 2. Finished
  if (m.state === MatchState.Finished) {
    const blockchainWon = m.winner === zeroAddress;
    const actions: Action[] = [];
    let reward: bigint | undefined;
    if (!blockchainWon && same(m.winner, me) && m.pool > 0n) {
      actions.push("claimRewards");
      reward = rewardAmount(m.pool, m.feeBps);
    }
    if (blockchainWon && refundable) actions.push("claimRefund");
    return {
      ...base,
      screen: "finished",
      actions,
      primary: actions[0],
      rewardAmount: reward,
      winner: blockchainWon ? "blockchain" : m.winner,
      rewardTransferFailed: m.rewardOwed > 0n,
    };
  }

  // 3. Past matchEndTime (Open, Active or AwaitingReveal): only cancelExpired, by anyone
  if (now > m.matchEndTime) {
    return { ...base, screen: "expired", actions: ["cancelExpired"], primary: "cancelExpired" };
  }

  // 4. Open
  if (m.state === MatchState.Open) {
    if (now > m.acceptDeadline) {
      return { ...base, screen: "acceptClosed", actions: ["expireOpen"], primary: "expireOpen" };
    }
    const actions: Action[] = [];
    if ((role === "A" && !m.acceptedA) || (role === "B" && !m.acceptedB)) actions.push("accept");
    if (same(m.creator, me)) actions.push("cancelOpen");
    return {
      ...base,
      screen: "open",
      actions: withFund(actions),
      primary: actions[0] === "accept" ? "accept" : undefined,
      countdown: { kind: "acceptCloses", target: m.acceptDeadline },
      accepted: { A: m.acceptedA, B: m.acceptedB },
    };
  }

  // 5. Active
  if (m.state === MatchState.Active) {
    // only round 1 opens in the future (matchStartTime); later rounds open at the block that
    // resolved the previous one, already past on chain even if the local clock lags a few seconds
    if (m.round <= 1 && now < m.roundStart) {
      return {
        ...base,
        screen: "startCountdown",
        actions: withFund([]),
        countdown: { kind: "startsIn", target: m.roundStart },
      };
    }

    if (!solo && m.roundDeadline !== 0 && now > m.roundDeadline && m.movedA !== m.movedB) {
      return {
        ...base,
        screen: "timeout",
        actions: withFund(["claimTimeout"]),
        primary: "claimTimeout",
        timeoutWinner: m.movedA ? m.playerA : m.playerB,
        countdown: { kind: "endsIn", target: m.matchEndTime },
      };
    }

    const deadlineRuns = !solo && m.roundDeadline !== 0;
    const countdown = deadlineRuns
      ? { kind: "moveDeadline" as const, target: m.roundDeadline }
      : { kind: "endsIn" as const, target: m.matchEndTime };

    if (isPlayer) {
      const iMoved = role === "A" ? m.movedA : m.movedB;
      const opponentMoved = role === "A" ? m.movedB : m.movedA;
      if (!iMoved) {
        const moveLocked = deadlineRuns && now > m.roundDeadline - MOVE_SAFETY_MARGIN;
        return {
          ...base,
          screen: "pickMove",
          actions: withFund(["submitMove"]),
          primary: moveLocked ? undefined : "submitMove",
          countdown,
          opponentMoved,
          moveLocked,
        };
      }
      return { ...base, screen: "waitingOpponent", actions: withFund([]), countdown };
    }

    return { ...base, screen: "roundInProgress", actions: withFund([]), countdown };
  }

  // 6. AwaitingReveal: anyone can reveal; the player who made the last move gets it as the main action
  const lastMoverIsMe = solo ? role === "A" : same(extra.lastMover, me);
  return {
    ...base,
    screen: "reveal",
    actions: withFund(["resolveRound"]),
    primary: isPlayer && lastMoverIsMe ? "resolveRound" : undefined,
    countdown: { kind: "endsIn", target: m.matchEndTime },
  };
}
