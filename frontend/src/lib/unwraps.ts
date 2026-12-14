import type { Address, Hex } from "viem";

// Withdrawals (unwrap) are 2 transactions: 1. unwrap = burn + public decryption request
// (UnwrapRequested), 2. finalizeUnwrap = ETH sent (UnwrapFinalized). A user who leaves between the
// two keeps a pending request: its id (the burnt-amount handle) is kept in localStorage and found
// again in the UnwrapRequested logs, so "Finish withdrawal" can be offered later.

export function unwrapStorageKey(chainId: number, me: Address): string {
  return `confihand:unwrap:${chainId}:${me.toLowerCase()}`;
}

const isId = (v: unknown): v is Hex => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);

export function loadUnwrapIds(storage: Storage, key: string): Hex[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isId).map((id) => id.toLowerCase() as Hex) : [];
  } catch {
    return [];
  }
}

function saveUnwrapIds(storage: Storage, key: string, ids: Hex[]): void {
  try {
    if (ids.length === 0) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(ids));
  } catch {
    // storage disabled or full: the logs still find the request
  }
}

export function rememberUnwrapId(storage: Storage, key: string, id: Hex): void {
  const ids = loadUnwrapIds(storage, key);
  if (!ids.includes(id.toLowerCase() as Hex)) saveUnwrapIds(storage, key, [...ids, id.toLowerCase() as Hex]);
}

export function forgetUnwrapIds(storage: Storage, key: string, done: readonly Hex[]): void {
  const gone = new Set(done.map((id) => id.toLowerCase()));
  saveUnwrapIds(
    storage,
    key,
    loadUnwrapIds(storage, key).filter((id) => !gone.has(id)),
  );
}

/**
 * Request ids that may still be pending: requested (UnwrapRequested logs with receiver = me, or
 * saved locally) and not finalized (UnwrapFinalized logs). Oldest request first, saved-only ids last.
 * The chain has the final word (CcWETH.unwrapRequester(id) != 0).
 */
export function pendingCandidates(params: {
  requested: readonly Hex[];
  finalized: readonly Hex[];
  stored: readonly Hex[];
}): Hex[] {
  const done = new Set(params.finalized.map((id) => id.toLowerCase()));
  const out: Hex[] = [];
  for (const id of [...params.requested, ...params.stored]) {
    const lower = id.toLowerCase() as Hex;
    if (!done.has(lower) && !out.includes(lower)) out.push(lower);
  }
  return out;
}
