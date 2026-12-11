import type { Address, Hex } from "viem";

import { MatchState } from "@/config/enums";

import { roleOf, type MatchData } from "./deriveView";

import { DECRYPT_RETRY_INTERVAL_MS, DECRYPT_RETRY_MAX_MS, describeError, isNotReadyForDecryption } from "./zamaErrors";

// Background preparation of a reveal (public decryption of the round's two handles).
//
// As soon as a round is AwaitingReveal, the page of a participant (player or creator) starts the public decryption so that clicking
// "Reveal the round" only leaves the wallet signature. Rules:
// - one preparation per round (chain, match, round): later calls share the same promise. A new
//   request is only made after a failure, when the user clicks again;
// - the round's RoundReady log (the encrypted moves) can lag the state by a few seconds (log index
//   behind the latest block, or a fallback RPC a few blocks behind): looked up every 5 s for 60 s;
// - "not_ready_for_decryption" is retried every 10 s for up to 5 min; any other error stops;
// - only the proof material is kept (abiEncodedClearValues, decryptionProof). The clear moves are
//   never exposed: the result screen stays driven by the MovesRevealed / RoundResolved events.

export type Prepared = { abiEncodedClearValues: Hex; decryptionProof: Hex };
export type PrepFailure = "handlesNotFound" | "decryptionFailed" | "decryptionTimeout";
export type PrepStatus = "loadingHandles" | "decrypting" | "waiting" | "ready" | "failed";

/** Who started the preparation: a background start never shows "moves not found" (a click retries). */
export type PrepOrigin = "background" | "click";

/** RoundReady lookup: retried while the log is not visible yet. */
export const HANDLES_RETRY_INTERVAL_MS = 5_000;
export const HANDLES_RETRY_MAX_MS = 60_000;

export type PrepEntry = {
  status: PrepStatus;
  origin: PrepOrigin;
  /** time spent waiting for "not ready" retries */
  waitedMs: number;
  failure?: PrepFailure;
  /** exact technical error, for reports */
  errorDetail?: string;
  /** resolves with the proof material, or null on failure */
  promise: Promise<Prepared | null>;
};

export type PrepJob = {
  loadHandles: () => Promise<readonly [Hex, Hex] | undefined>;
  decrypt: (handles: [Hex, Hex]) => Promise<Prepared>;
};

/**
 * Background preparation only for participants (player A, player B or the creator).
 * Spectators decrypt only when they click "Reveal the round".
 */
/** Failure to show under the button: everything except a background "moves not found". */
export function visibleFailure(entry: Pick<PrepEntry, "status" | "failure" | "origin"> | undefined) {
  if (entry?.status !== "failed") return undefined;
  if (entry.failure === "handlesNotFound" && entry.origin === "background") return undefined;
  return entry.failure;
}

export function preparesInBackground(
  m: Pick<MatchData, "state" | "playerA" | "playerB" | "creator">,
  me: Address | undefined,
): boolean {
  return m.state === MatchState.AwaitingReveal && roleOf(m, me) !== "spectator";
}

export function revealKey(chainId: number, match: Address, round: number): string {
  return `${chainId}:${match.toLowerCase()}:${round}`;
}

export function createRevealPrep(
  deps: {
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
    log?: (message: string, error: unknown) => void;
  } = {},
) {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((message: string, error: unknown) => console.error(message, error));

  const entries = new Map<string, PrepEntry>();
  const listeners = new Set<() => void>();

  // entries are replaced, never mutated, so they can be used as useSyncExternalStore snapshots
  function update(key: string, patch: Partial<PrepEntry>) {
    const current = entries.get(key);
    if (!current) return;
    entries.set(key, { ...current, ...patch });
    for (const listener of listeners) listener();
  }

  async function execute(key: string, job: PrepJob): Promise<Prepared | null> {
    const fail = (failure: PrepFailure, error?: unknown) => {
      if (error !== undefined) log(`[ConfiHAND] ${failure}`, error);
      update(key, {
        status: "failed",
        failure,
        errorDetail: error !== undefined ? describeError(error) : undefined,
      });
      return null;
    };

    let handles: readonly [Hex, Hex] | undefined;
    const lookupStarted = now();
    for (;;) {
      let lookupError: unknown;
      try {
        handles = await job.loadHandles();
      } catch (error) {
        lookupError = error;
      }
      if (handles) break;
      if (now() - lookupStarted >= HANDLES_RETRY_MAX_MS) return fail("handlesNotFound", lookupError);
      await sleep(HANDLES_RETRY_INTERVAL_MS);
    }

    update(key, { status: "decrypting" });
    const started = now();
    for (;;) {
      try {
        // order A then B: the contract decodes (uint8 a, uint8 b)
        const { abiEncodedClearValues, decryptionProof } = await job.decrypt([handles[0], handles[1]]);
        const prepared = { abiEncodedClearValues, decryptionProof };
        update(key, { status: "ready" });
        return prepared;
      } catch (error) {
        const waited = now() - started;
        if (!isNotReadyForDecryption(error)) return fail("decryptionFailed", error);
        if (waited >= DECRYPT_RETRY_MAX_MS) return fail("decryptionTimeout", error);
        update(key, { status: "waiting", waitedMs: waited });
        await sleep(DECRYPT_RETRY_INTERVAL_MS);
      }
    }
  }

  return {
    /** Starts the preparation of a round, or returns the one already running or done. */
    start(key: string, job: PrepJob, origin: PrepOrigin = "click"): Promise<Prepared | null> {
      const current = entries.get(key);
      if (current && current.status !== "failed") return current.promise;
      let resolve!: (value: Prepared | null) => void;
      const promise = new Promise<Prepared | null>((r) => (resolve = r));
      entries.set(key, { status: "loadingHandles", origin, waitedMs: 0, promise });
      for (const listener of listeners) listener();
      void execute(key, job).then(resolve);
      return promise;
    },
    get(key: string): PrepEntry | undefined {
      return entries.get(key);
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Shared by every match page of the tab, so navigating away and back does not decrypt again. */
export const revealPrep = createRevealPrep();
