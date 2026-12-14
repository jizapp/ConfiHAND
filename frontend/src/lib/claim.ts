// Prize split and ETH <-> confidential token conversion (same integer math as the contracts).

/** Wei per confidential token unit: RPSMatch.WRAP_RATE == CcWETH.rate() (18 - 6 decimals). */
export const WRAP_RATE = 10n ** 12n;

export type ClaimSplit = {
  pool: bigint;
  /** app fee, paid in ETH to the treasury with both claims */
  fee: bigint;
  /** winner's share: pool - fee */
  net: bigint;
  /** part of `net` below one token unit: sent as ETH by the confidential claim */
  dust: bigint;
  /** part of `net` wrapped by the confidential claim (multiple of `rate`) */
  wrapped: bigint;
};

/** RPSMatch._takePool + claimRewardsConfidential: fee = pool * feeBps / 10000, dust = net % rate. */
export function claimSplit(pool: bigint, feeBps: number, rate: bigint = WRAP_RATE): ClaimSplit {
  const fee = (pool * BigInt(feeBps)) / 10_000n;
  const net = pool - fee;
  const dust = net % rate;
  return { pool, fee, net, dust, wrapped: net - dust };
}

/** ETH (wei) to wrap: rounded down to whole token units. `value` is what CcWETH.wrap accepts. */
export function wrapAmount(wei: bigint, rate: bigint = WRAP_RATE): { units: bigint; value: bigint } {
  if (wei <= 0n) return { units: 0n, value: 0n };
  const units = wei / rate;
  return { units, value: units * rate };
}

/** Token units to wei (what an unwrap of `units` sends back). */
export function unitsToWei(units: bigint, rate: bigint = WRAP_RATE): bigint {
  return units * rate;
}

/** User-typed token amount ("0.25") -> base units with `decimals`. Empty = 0. null if invalid. */
export function parseTokenInput(value: string, decimals: number): bigint | null {
  const v = value.trim().replace(",", ".");
  if (v === "") return 0n;
  if (!/^\d*\.?\d*$/.test(v) || v === ".") return null;
  const [whole = "", frac = ""] = v.split(".");
  if (frac.length > decimals) return null;
  return (
    BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0")
  );
}
