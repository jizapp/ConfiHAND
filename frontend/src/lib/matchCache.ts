import type { Address } from "viem";

// localStorage cache of MatchCreated logs per user (spec §7.5), so each visit scans only new blocks.

export type CachedMatch = {
  address: Address;
  creator: Address;
  playerA: Address;
  playerB: Address;
  mode: number;
  /** block of the MatchCreated log, as a decimal string (bigint is not JSON) */
  blockNumber: string;
};

export type MatchCache = {
  version: 1;
  /** last block fully scanned, decimal string */
  lastBlock: string;
  matches: CachedMatch[];
};

/** Blocks re-scanned on every refresh, in case of a reorg at the tip. */
export const REORG_SAFETY_BLOCKS = 12n;
/**
 * getLogs range per request. Infura caps eth_getLogs at 10,000 blocks (checked on Sepolia), so the
 * spec's example of 50,000 would always fail first. Halved automatically if a provider refuses.
 */
export const LOG_CHUNK = 10_000n;
const MIN_CHUNK = 500n;

export function cacheKey(chainId: number, factory: Address, me: Address): string {
  return `confihand:matches:${chainId}:${factory.toLowerCase()}:${me.toLowerCase()}`;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

export function loadCache(storage: Storage, key: string): MatchCache | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MatchCache;
    if (parsed?.version !== 1 || !Array.isArray(parsed.matches) || !/^\d+$/.test(parsed.lastBlock)) return null;
    return parsed;
  } catch {
    return null; // corrupted entry: rescan from the deploy block
  }
}

export function saveCache(storage: Storage, key: string, cache: MatchCache): void {
  try {
    storage.setItem(key, JSON.stringify(cache));
  } catch {
    // storage full or disabled: the next visit simply rescans
  }
}

/** Merges two lists, one entry per match address, newest first. */
export function mergeMatches(a: CachedMatch[], b: CachedMatch[]): CachedMatch[] {
  const byAddress = new Map<string, CachedMatch>();
  for (const m of [...a, ...b]) byAddress.set(m.address.toLowerCase(), m);
  return [...byAddress.values()].sort((x, y) => (BigInt(y.blockNumber) > BigInt(x.blockNumber) ? 1 : -1));
}

/** First block to scan: from the cache (minus a reorg margin) or from the factory deploy block. */
export function scanStart(cache: MatchCache | null, deployBlock: bigint): bigint {
  if (!cache) return deployBlock;
  const from = BigInt(cache.lastBlock) + 1n - REORG_SAFETY_BLOCKS;
  return from > deployBlock ? from : deployBlock;
}

/**
 * Calls fetchRange over [from, to] in chunks. If a call fails (provider range / result limits),
 * the chunk is halved and retried, down to MIN_CHUNK; below that the error is thrown.
 */
export async function scanInChunks<T>(
  from: bigint,
  to: bigint,
  fetchRange: (from: bigint, to: bigint) => Promise<T[]>,
  chunk: bigint = LOG_CHUNK,
): Promise<T[]> {
  const out: T[] = [];
  let start = from;
  let size = chunk;
  while (start <= to) {
    const end = start + size - 1n < to ? start + size - 1n : to;
    try {
      out.push(...(await fetchRange(start, end)));
      start = end + 1n;
    } catch (error) {
      if (size <= MIN_CHUNK) throw error;
      size = size / 2n;
    }
  }
  return out;
}

/**
 * Scans [from, to] backwards in chunks and stops at the first chunk where `find` returns a value.
 * Used to locate one log near the end of a window (e.g. a match's MatchCreated) in one request.
 */
export async function scanBackwardUntil<L, R>(
  from: bigint,
  to: bigint,
  fetchRange: (from: bigint, to: bigint) => Promise<L[]>,
  find: (logs: L[]) => R | undefined,
  chunk: bigint = LOG_CHUNK,
): Promise<R | undefined> {
  let end = to;
  while (end >= from) {
    const start = end - chunk + 1n > from ? end - chunk + 1n : from;
    const hit = find(await fetchRange(start, end));
    if (hit !== undefined) return hit;
    if (start === from) return undefined;
    end = start - 1n;
  }
  return undefined;
}
