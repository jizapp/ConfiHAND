// Mirrors the Solidity enums (smartcontracts/src). No env access: safe in pure modules and tests.
export const Mode = { Enjoy: 0, Friction: 1 } as const;
export const MatchState = { Open: 0, Active: 1, AwaitingReveal: 2, Finished: 3, Cancelled: 4 } as const;
