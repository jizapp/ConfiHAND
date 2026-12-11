// Public RPC fallbacks, used only when Infura refuses a request (429, quota, network error).
// Checked on Sepolia: no key, browser CORS, eth_getLogs over 10,000 blocks.
// Not used: Ankr (now requires an API key), 1RPC (eth_getLogs limited to 50 blocks), dRPC (Sepolia
// not on its free plan), rpc.sepolia.org (down).
export const DEFAULT_SEPOLIA_FALLBACKS = [
  "https://ethereum-sepolia-rpc.publicnode.com",
  "https://sepolia.gateway.tenderly.co",
] as const;
export const DEFAULT_MAINNET_FALLBACKS = ["https://ethereum-rpc.publicnode.com"] as const;

/**
 * Comma-separated list of https URLs. Unset or empty -> the defaults; "off" -> none.
 * Anything that is not an https URL is rejected, so a typo cannot silently send traffic elsewhere.
 */
export function parseRpcList(name: string, value: string | undefined, defaults: readonly string[]): string[] {
  const v = value?.trim();
  if (!v) return [...defaults];
  if (v.toLowerCase() === "off") return [];
  return v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((url) => {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        throw new Error(`${name}: "${url}" is not a URL.`);
      }
      if (parsed.protocol !== "https:") throw new Error(`${name}: "${url}" must use https.`);
      return url;
    });
}

/** Short label for the RPC counter: the host name. */
export function rpcLabel(url: string): string {
  return new URL(url).host;
}
