import { BaseError, ContractFunctionRevertedError } from "viem";

// Every error a user can see. Each key has a message in messages/*.json under "Errors".
export const ERROR_KEYS = [
  "factoryNotActive",
  "wrongAmount",
  "checkPlayers",
  "durationOutOfRange",
  "startTooEarly",
  "endBeforeStart",
  "winsOutOfRange",
  "contributionTooSmall",
  "tooManySponsors",
  "fundingClosed",
  "notOpen",
  "acceptanceClosed",
  "alreadyAccepted",
  "notPlayer",
  "movesNotOpen",
  "alreadyMoved",
  "tooLate",
  "matchExpired",
  "alreadyRevealed",
  "noTimeout",
  "cannotCancel",
  "notAvailableYet",
  "noRewards",
  "noRefund",
  "nothingToSweep",
  "transferFailed",
  "notOwner",
  "invalidAdminValue",
  "invalidProof",
  "userRejected",
  "insufficientFunds",
  "wrongNetwork",
  "notConnected",
  // Zama SDK (encryption / public decryption): not revert strings
  "encryptionFailed",
  "decryptionFailed",
  "decryptionTimeout",
  "handlesNotFound",
  "unknown",
] as const;

export type ErrorKey = (typeof ERROR_KEYS)[number];

// Revert strings from smartcontracts/src (spec §7.6 table, plus the strings the table does not list).
const REVERT_REASONS: Record<string, ErrorKey> = {
  // RPSFactory.createMatch
  "factory not active": "factoryNotActive",
  "pay the creation fee": "wrongAmount",
  "no prize pool in this mode": "wrongAmount",
  "invalid player": "checkPlayers",
  "same player twice": "checkPlayers",
  "timeout out of range": "durationOutOfRange",
  "accept timeout out of range": "durationOutOfRange",
  "start must be after acceptance window": "startTooEarly",
  "end must be after start": "endBeforeStart",
  "winsNeeded too high": "winsOutOfRange",
  "winsNeeded must be at least 1": "winsOutOfRange",
  "fee transfer failed": "transferFailed",
  // RPSMatch: funding
  "contribution too small": "contributionTooSmall",
  "too many sponsors": "tooManySponsors",
  closed: "fundingClosed",
  // RPSMatch: acceptance
  "not open": "notOpen",
  "acceptance window closed": "acceptanceClosed",
  "already accepted": "alreadyAccepted",
  "not a player": "notPlayer",
  // RPSMatch: moves and rounds
  "not accepting moves": "movesNotOpen",
  "round not started": "movesNotOpen",
  "already moved": "alreadyMoved",
  "too late": "tooLate",
  "match expired": "matchExpired",
  stale: "alreadyRevealed",
  // RPSMatch: timeouts and cancel paths
  "no timeout": "noTimeout",
  "need exactly one move": "noTimeout",
  "no timeout in Solo": "noTimeout",
  "not creator": "cannotCancel",
  "already started": "cannotCancel",
  "not expired": "notAvailableYet",
  "not past end time": "notAvailableYet",
  "already over": "notAvailableYet",
  // RPSMatch: money out
  "not winner": "noRewards",
  "no rewards": "noRewards",
  "not cancelled": "noRefund",
  "nothing to refund": "noRefund",
  "refund failed": "transferFailed",
  "nothing owed": "nothingToSweep",
  "treasury rejected": "nothingToSweep",
  // RPSFactory admin
  "not owner": "notOwner",
  "zero address": "invalidAdminValue",
  "creation fee too high": "invalidAdminValue",
  "sponsorship fee too high": "invalidAdminValue",
  "maxRounds must be at least 1": "invalidAdminValue",
};

// Custom errors raised by the Zama libraries inside RPSMatch (proof checks).
const CUSTOM_ERRORS: Record<string, ErrorKey> = {
  InvalidKMSSignatures: "invalidProof",
  SenderNotAllowedToUseHandle: "invalidProof",
};

// Error names from viem / wagmi (checked on every error in the cause chain).
const NAMED_ERRORS: Record<string, ErrorKey> = {
  UserRejectedRequestError: "userRejected",
  InsufficientFundsError: "insufficientFunds",
  ChainMismatchError: "wrongNetwork",
  ConnectorChainMismatchError: "wrongNetwork",
  ConnectorNotConnectedError: "notConnected",
  ConnectorAccountNotFoundError: "notConnected",
};

export function revertReasonToKey(reason: string): ErrorKey | undefined {
  return REVERT_REASONS[reason.trim()];
}

// Some wallets only give the reason inside the message text.
const REASON_PATTERNS = [/reverted with the following reason:\s*\n?\s*(.+)/, /execution reverted:?\s*"?([^"\n]+)"?/];

function reasonFromText(text: string): ErrorKey | undefined {
  for (const pattern of REASON_PATTERNS) {
    const match = text.match(pattern);
    const key = match?.[1] ? revertReasonToKey(match[1]) : undefined;
    if (key) return key;
  }
  return undefined;
}

function causes(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error;
  while (current && chain.length < 20) {
    chain.push(current);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}

/** Maps any error (viem, wagmi, wallet) to a friendly i18n key. Never returns raw text. */
export function errorToKey(error: unknown): ErrorKey {
  const chain = causes(error);

  for (const e of chain) {
    const name = (e as { name?: string }).name;
    if (name && NAMED_ERRORS[name]) return NAMED_ERRORS[name];
    if ((e as { code?: number }).code === 4001) return "userRejected";
  }

  if (error instanceof BaseError) {
    const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError) {
      if (reverted.reason) {
        const key = revertReasonToKey(reverted.reason);
        if (key) return key;
      }
      const errorName = reverted.data?.errorName;
      if (errorName && CUSTOM_ERRORS[errorName]) return CUSTOM_ERRORS[errorName];
    }
  }

  for (const e of chain) {
    for (const field of ["shortMessage", "details", "message"] as const) {
      const text = (e as Record<string, unknown>)[field];
      if (typeof text === "string") {
        const key = reasonFromText(text);
        if (key) return key;
      }
    }
  }

  return "unknown";
}
