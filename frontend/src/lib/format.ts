import { parseEther, type Address } from "viem";

/** 0x1234…abcd */
export function shortAddress(address: Address): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** User-typed ETH amount -> wei. Empty = 0. Returns null if not a valid non-negative amount. */
export function parseEthInput(value: string): bigint | null {
  const v = value.trim().replace(",", ".");
  if (v === "") return 0n;
  if (!/^\d*\.?\d*$/.test(v) || v === ".") return null;
  try {
    return parseEther(v);
  } catch {
    return null;
  }
}
