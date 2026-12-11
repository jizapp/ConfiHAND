import type { Address } from "viem";

// Moves as the contract encodes them: 0 Rock, 1 Paper, 2 Scissors (any other value loses the match).
export const MOVES = [0, 1, 2] as const;
export type Move = (typeof MOVES)[number];

export const MOVE_NAMES = { 0: "rock", 1: "paper", 2: "scissors" } as const satisfies Record<Move, string>;
export const MOVE_IMAGES: Record<Move, string> = {
  0: "/images/hands/Rock-hand.png",
  1: "/images/hands/Paper-hand.png",
  2: "/images/hands/Scissors-hand.png",
};

export function isMove(value: number): value is Move {
  return value === 0 || value === 1 || value === 2;
}

/** Round result as the contract computes it: (a + 3 - b) % 3 -> 0 draw, 1 A wins, 2 B wins. */
export function roundResult(a: Move, b: Move): 0 | 1 | 2 {
  return ((a + 3 - b) % 3) as 0 | 1 | 2;
}

/** Result from one side's point of view. */
export function outcomeFor(result: number, side: "A" | "B"): "win" | "lose" | "draw" {
  if (result === 0) return "draw";
  return (result === 1) === (side === "A") ? "win" : "lose";
}

// Own move kept locally so the UI can show "You played Paper" while waiting (spec §7.1).
export function moveStorageKey(chainId: number, match: Address, round: number, player: Address): string {
  return `confihand:move:${chainId}:${match.toLowerCase()}:${round}:${player.toLowerCase()}`;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export function saveMove(storage: Storage, key: string, move: Move): void {
  try {
    storage.setItem(key, String(move));
  } catch {
    // storage disabled: the UI falls back to "Move submitted"
  }
}

export function loadMove(storage: Storage, key: string): Move | null {
  try {
    const v = Number(storage.getItem(key));
    return storage.getItem(key) !== null && isMove(v) ? v : null;
  } catch {
    return null;
  }
}

export function forgetMove(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // ignore
  }
}
