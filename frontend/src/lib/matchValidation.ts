import { getAddress, type Address, type Hex } from "viem";

// EIP-1167 minimal proxy runtime code: prefix + 20-byte implementation + suffix (45 bytes).
const PROXY_PREFIX = "363d3d373d3d3d363d73";
const PROXY_SUFFIX = "5af43d82803e903d91602b57fd5bf3";

/** Implementation address embedded in an EIP-1167 clone, or null if the code is anything else. */
export function minimalProxyTarget(code: Hex | undefined): Address | null {
  if (!code) return null;
  const hex = code.toLowerCase().replace(/^0x/, "");
  if (hex.length !== PROXY_PREFIX.length + 40 + PROXY_SUFFIX.length) return null;
  if (!hex.startsWith(PROXY_PREFIX) || !hex.endsWith(PROXY_SUFFIX)) return null;
  return getAddress(`0x${hex.slice(PROXY_PREFIX.length, PROXY_PREFIX.length + 40)}`);
}

/**
 * True when a clone's implementation is one of our templates: any template listed in
 * NEXT_PUBLIC_MATCH_TEMPLATES (old and new, after setTemplate), or the factory's current one.
 */
export function isKnownTemplate(
  implementation: Address,
  templates: readonly Address[],
  current: Address | undefined,
): boolean {
  const target = implementation.toLowerCase();
  return (
    templates.some((t) => t.toLowerCase() === target) || (current !== undefined && current.toLowerCase() === target)
  );
}

/** Seconds per slot on Sepolia (post-merge). A missed slot produces no block, never an extra one. */
export const SECONDS_PER_SLOT = 12;

/**
 * Lowest block that can have a timestamp >= `timestamp`: since there is at most one block per slot,
 * block(timestamp) >= latest - (latestTimestamp - timestamp) / 12. Never above the real block.
 */
export function blockLowerBound(latestBlock: bigint, latestTimestamp: number, timestamp: number): bigint {
  if (timestamp >= latestTimestamp) return latestBlock;
  const maxBlocksBetween = BigInt(Math.ceil((latestTimestamp - timestamp) / SECONDS_PER_SLOT));
  const bound = latestBlock - maxBlocksBetween;
  return bound > 0n ? bound : 0n;
}

/**
 * Block window that must contain a match's creation. creation time = acceptDeadline - acceptTimeout,
 * with MIN_ACCEPT_TIMEOUT <= acceptTimeout <= MAX_ACCEPT_TIMEOUT. `from` is a safe lower bound;
 * `to` is the latest block (an upper bound is not safe to estimate with missed slots).
 */
export function creationWindow(params: {
  latestBlock: bigint;
  latestTimestamp: number;
  acceptDeadline: number;
  maxAcceptTimeout: number;
  deployBlock: bigint;
}): { from: bigint; to: bigint } {
  const earliest = params.acceptDeadline - params.maxAcceptTimeout;
  const from = blockLowerBound(params.latestBlock, params.latestTimestamp, earliest);
  return { from: from > params.deployBlock ? from : params.deployBlock, to: params.latestBlock };
}
