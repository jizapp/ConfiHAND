// Public RPC fallbacks, used only when Infura refuses a request (429, quota, network error).
// The URLs come from .env (NEXT_PUBLIC_FALLBACK_RPC_URLS / NEXT_PUBLIC_FALLBACK_MAINNET_RPC_URLS).
// Checked on Sepolia: PublicNode and Tenderly (no key, browser CORS, eth_getLogs over 10,000 blocks).
// Not suitable: Ankr (now requires an API key), 1RPC (eth_getLogs limited to 50 blocks), dRPC (Sepolia
// not on its free plan), rpc.sepolia.org (down).

/**
 * Comma-separated list of https URLs; "off" -> none. Required: unset or empty is an error.
 * Anything that is not an https URL is rejected, so a typo cannot silently send traffic elsewhere.
 */
export function parseRpcList(name: string, value: string | undefined): string[] {
  const v = value?.trim();
  if (!v) throw new Error(`Missing ${name}: copy .env.example to .env.local and fill it in ("off" for none).`);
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
