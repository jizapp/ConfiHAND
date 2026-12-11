import { zeroAddress, type Address } from "viem";

import { Mode } from "@/config/enums";

import { defaultEnd, defaultStart, earliestStart } from "./time";

/** Factory values the form depends on, all read from the chain (never hard-coded). */
export type FactoryParams = {
  isActive: boolean;
  creationFee: bigint;
  frictionFeeBps: number;
  maxRounds: number;
  minTimeout: number;
  maxTimeout: number;
  minAcceptTimeout: number;
  maxAcceptTimeout: number;
  /** RPSMatch.MIN_CONTRIBUTION, read from the template */
  minContribution: bigint;
};

export type Opponent = "friend" | "blockchain";

/** Raw form state (player addresses already resolved from address / ENS). */
export type CreateForm = {
  opponent: Opponent;
  /** "Organize for others": the creator enters both players and does not play */
  organize: boolean;
  me: Address | undefined;
  /** organize mode only; undefined = missing or not resolved */
  playerA: Address | undefined;
  /** friend mode only; undefined = missing or not resolved */
  playerB: Address | undefined;
  mode: (typeof Mode)[keyof typeof Mode];
  /** seed in wei (Friction only); null = not a valid amount */
  seedWei: bigint | null;
  winsNeeded: number;
  moveTimeout: number;
  acceptTimeout: number;
  /** user-chosen start / end (unix seconds), null = use the default */
  startOverride: number | null;
  endOverride: number | null;
};

/** The exact createMatch arguments and msg.value. */
export type CreateMatchArgs = {
  mode: number;
  playerA: Address | undefined;
  playerB: Address | undefined;
  winsNeeded: number;
  moveTimeout: number;
  acceptTimeout: number;
  start: number;
  end: number;
  solo: boolean;
  /** Solo played by the creator: acceptance window fixed and hidden */
  soloSelf: boolean;
  seed: bigint;
  value: bigint;
};

/** Largest winsNeeded the contract allows: 2*w - 1 <= maxRounds, and winsNeeded is a uint8. */
export function maxWinsNeeded(maxRounds: number): number {
  return Math.max(0, Math.min(255, Math.floor((maxRounds + 1) / 2)));
}

export function deriveArgs(form: CreateForm, factory: FactoryParams, now: number): CreateMatchArgs {
  const solo = form.opponent === "blockchain";
  const soloSelf = solo && !form.organize;
  const playerA = form.organize ? form.playerA : form.me;
  const playerB = solo ? zeroAddress : form.playerB;
  // Solo played by me: I accept at creation, so the window only delays the start. Fixed to the minimum.
  const acceptTimeout = soloSelf ? factory.minAcceptTimeout : form.acceptTimeout;
  // Solo has no move deadline: the contract ignores the value, send 0.
  const moveTimeout = solo ? 0 : form.moveTimeout;
  const start = form.startOverride ?? defaultStart(now, acceptTimeout);
  const end = form.endOverride ?? defaultEnd(start, solo);
  const seed = form.mode === Mode.Friction ? (form.seedWei ?? 0n) : 0n;

  return {
    mode: form.mode,
    playerA,
    playerB,
    winsNeeded: form.winsNeeded,
    moveTimeout,
    acceptTimeout,
    start,
    end,
    solo,
    soloSelf,
    seed,
    value: factory.creationFee + seed,
  };
}

export type FormField =
  "factory" | "playerA" | "playerB" | "seed" | "winsNeeded" | "moveTimeout" | "acceptTimeout" | "start" | "end";

/** i18n keys under "Create.errors" */
export type FormErrorKey =
  | "paused"
  | "notConnected"
  | "playerMissing"
  | "playerInvalid"
  | "samePlayer"
  | "seedInvalid"
  | "seedTooSmall"
  | "winsOutOfRange"
  | "durationOutOfRange"
  | "startTooEarly"
  | "endBeforeStart";

export type FormErrors = Partial<Record<FormField, FormErrorKey>>;

/** Every createMatch check (RPSFactory + RPSMatch.initialize), as form validation before sending. */
export function validateCreateForm(form: CreateForm, factory: FactoryParams, now: number): FormErrors {
  const errors: FormErrors = {};
  const args = deriveArgs(form, factory, now);

  if (!factory.isActive) errors.factory = "paused";

  // players
  if (!form.organize && !form.me) errors.playerA = "notConnected";
  else if (!args.playerA) errors.playerA = "playerMissing";
  else if (args.playerA === zeroAddress) errors.playerA = "playerInvalid";

  if (!args.solo) {
    if (!args.playerB) errors.playerB = "playerMissing";
    else if (args.playerB === zeroAddress) errors.playerB = "playerInvalid";
    else if (args.playerA && args.playerA.toLowerCase() === args.playerB.toLowerCase()) errors.playerB = "samePlayer";
  }

  // money: Friction seed is 0 or >= MIN_CONTRIBUTION (RPSMatch.initialize)
  if (form.mode === Mode.Friction) {
    if (form.seedWei === null) errors.seed = "seedInvalid";
    else if (form.seedWei < 0n) errors.seed = "seedInvalid";
    else if (form.seedWei > 0n && form.seedWei < factory.minContribution) errors.seed = "seedTooSmall";
  }

  // format
  if (!Number.isInteger(form.winsNeeded) || form.winsNeeded < 1 || form.winsNeeded > maxWinsNeeded(factory.maxRounds)) {
    errors.winsNeeded = "winsOutOfRange";
  }

  // durations
  if (!args.solo && (args.moveTimeout < factory.minTimeout || args.moveTimeout > factory.maxTimeout)) {
    errors.moveTimeout = "durationOutOfRange";
  }
  if (args.acceptTimeout < factory.minAcceptTimeout || args.acceptTimeout > factory.maxAcceptTimeout) {
    errors.acceptTimeout = "durationOutOfRange";
  }

  // times: start >= block.timestamp + acceptTimeout (with a margin), end > start
  if (args.start < earliestStart(now, args.acceptTimeout)) errors.start = "startTooEarly";
  if (args.end <= args.start) errors.end = "endBeforeStart";

  return errors;
}

export function hasErrors(errors: FormErrors): boolean {
  return Object.keys(errors).length > 0;
}
