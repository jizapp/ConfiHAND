import { createPublicClient, fallback, http, type Address, type PublicClient } from "viem";
import { mainnet } from "viem/chains";
import { normalize } from "viem/ens";

import { rpcLabel } from "@/lib/rpcList";
import { counted } from "@/lib/rpcStats";

import { env } from "./env";

// ENS names live on Ethereum mainnet. This read-only client is separate from wagmi on purpose:
// the wallet is never asked to switch to mainnet, and nothing is ever sent there.
let client: PublicClient | undefined;

function ensClient(): PublicClient {
  client ??= createPublicClient({
    chain: mainnet,
    // Infura first, public mainnet RPCs only if it refuses
    transport: fallback([
      counted(http(env.infuraMainnetUrl), "mainnet"),
      ...env.fallbackMainnetRpcUrls.map((url) => counted(http(url), rpcLabel(url))),
    ]),
  }) as PublicClient;
  return client;
}

/** Looks like an ENS name (has a dot, not an address). */
export function looksLikeEnsName(value: string): boolean {
  const v = value.trim();
  return v.includes(".") && !v.startsWith("0x") && v.length >= 3;
}

/** Resolves an ENS name to an address, or null if the name has no address. Throws on invalid names. */
export async function resolveEnsName(name: string): Promise<Address | null> {
  return ensClient().getEnsAddress({ name: normalize(name.trim()) });
}
