import { zeroAddress, type Address, type Hex } from "viem";

/** Decoded match event, as viem's getLogs returns it (only the fields used here). */
export type MatchLog =
  | { eventName: "Accepted"; args: { player?: Address }; blockNumber: bigint; logIndex: number; transactionHash: Hex }
  | {
      eventName: "Funded";
      args: { sponsor?: Address; amount?: bigint };
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | {
      eventName: "MoveSubmitted";
      args: { round?: number; player?: Address };
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | {
      eventName: "RoundReady";
      args: { round?: number; handleA?: Hex; handleB?: Hex };
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | {
      eventName: "MovesRevealed";
      args: { round?: number; a?: number; b?: number };
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | {
      eventName: "RoundResolved";
      args: { round?: number; result?: number; winsA?: number; winsB?: number };
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | {
      eventName: "MatchFinished";
      args: { winner?: Address };
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | {
      eventName: "MatchCancelled";
      args: Record<string, never>;
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | {
      // RPSMatch v2 only (v1 matches have no claim event)
      eventName: "RewardsClaimed";
      args: { winner?: Address; amount?: bigint; fee?: bigint; confidential?: boolean };
      blockNumber: bigint;
      logIndex: number;
      transactionHash: Hex;
    }
  | { eventName: string; args: unknown; blockNumber: bigint; logIndex: number; transactionHash: Hex };

export type RoundRecord = {
  round: number;
  /** revealed moves (MovesRevealed); a value above 2 is an invalid move */
  a: number;
  b: number;
  /** RoundResolved: 0 draw, 1 A, 2 B; undefined when an invalid move ended the match instead */
  result?: number;
  winsA?: number;
  winsB?: number;
};

export type Sponsor = { address: Address; amount: bigint };

/** How the prize was claimed (RewardsClaimed, v2 matches): `amount` = winner's share after the fee. */
export type ClaimRecord = { winner: Address; amount: bigint; fee: bigint; confidential: boolean };

export type LogSummary = {
  /** handles to decrypt, by round (RoundReady) */
  roundReady: Record<number, { handleA: Hex; handleB: Hex }>;
  /** revealed rounds, oldest first */
  rounds: RoundRecord[];
  /** total funded per sponsor, largest first */
  sponsors: Sponsor[];
  /** last human player who moved in each round (MoveSubmitted with player != 0) */
  lastMover: Record<number, Address>;
  /** the prize claim, once claimed (v2 matches only) */
  claim?: ClaimRecord;
};

export function logId(log: Pick<MatchLog, "transactionHash" | "logIndex">): string {
  return `${log.transactionHash}:${log.logIndex}`;
}

/** Merges two log lists without duplicates, in chain order. */
export function mergeLogs<T extends Pick<MatchLog, "transactionHash" | "logIndex" | "blockNumber">>(
  a: T[],
  b: T[],
): T[] {
  const byId = new Map<string, T>();
  for (const log of [...a, ...b]) byId.set(logId(log), log);
  return [...byId.values()].sort((x, y) =>
    x.blockNumber === y.blockNumber ? x.logIndex - y.logIndex : x.blockNumber < y.blockNumber ? -1 : 1,
  );
}

export function summarizeLogs(logs: MatchLog[]): LogSummary {
  const roundReady: LogSummary["roundReady"] = {};
  const revealed = new Map<number, RoundRecord>();
  const sponsors = new Map<string, Sponsor>();
  const lastMover: Record<number, Address> = {};
  let claim: ClaimRecord | undefined;

  for (const log of logs) {
    switch (log.eventName) {
      case "RoundReady": {
        const { round, handleA, handleB } = log.args as { round?: number; handleA?: Hex; handleB?: Hex };
        if (round !== undefined && handleA && handleB) roundReady[round] = { handleA, handleB };
        break;
      }
      case "MoveSubmitted": {
        const { round, player } = log.args as { round?: number; player?: Address };
        if (round !== undefined && player && player !== zeroAddress) lastMover[round] = player;
        break;
      }
      case "MovesRevealed": {
        const { round, a, b } = log.args as { round?: number; a?: number; b?: number };
        if (round !== undefined && a !== undefined && b !== undefined) {
          revealed.set(round, { ...revealed.get(round), round, a, b });
        }
        break;
      }
      case "RoundResolved": {
        const { round, result, winsA, winsB } = log.args as {
          round?: number;
          result?: number;
          winsA?: number;
          winsB?: number;
        };
        const prev = round !== undefined ? revealed.get(round) : undefined;
        if (round !== undefined && prev) revealed.set(round, { ...prev, result, winsA, winsB });
        break;
      }
      case "RewardsClaimed": {
        const { winner, amount, fee, confidential } = log.args as {
          winner?: Address;
          amount?: bigint;
          fee?: bigint;
          confidential?: boolean;
        };
        if (winner && amount !== undefined && fee !== undefined && confidential !== undefined) {
          claim = { winner, amount, fee, confidential };
        }
        break;
      }
      case "Funded": {
        const { sponsor, amount } = log.args as { sponsor?: Address; amount?: bigint };
        if (sponsor && amount !== undefined) {
          const key = sponsor.toLowerCase();
          const prev = sponsors.get(key);
          sponsors.set(key, { address: sponsor, amount: (prev?.amount ?? 0n) + amount });
        }
        break;
      }
    }
  }

  return {
    roundReady,
    rounds: [...revealed.values()].sort((x, y) => x.round - y.round),
    sponsors: [...sponsors.values()].sort((x, y) => (y.amount > x.amount ? 1 : y.amount < x.amount ? -1 : 0)),
    lastMover,
    claim,
  };
}
