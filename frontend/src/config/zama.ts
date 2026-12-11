import { createConfig } from "@zama-fhe/react-sdk/wagmi";
import type { ZamaConfig } from "@zama-fhe/sdk";
import { sepolia, type FheChain } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import type { EIP1193Provider } from "viem";
import type { Config } from "wagmi";
import { getPublicClient } from "wagmi/actions";

/**
 * EIP-1193 provider that forwards every request to the app's own Sepolia client, so the Zama SDK
 * reads the chain exactly like the rest of the app: Infura WebSocket -> Infura HTTPS -> public
 * fallbacks (config/wagmi.ts), and its calls are counted on /debug.
 * The SDK accepts a provider as `network`; its encrypt worker sends its RPC requests back to this
 * thread for it (Sepolia's FHE key verification is a contract, not another chain, so nothing else
 * needs a URL).
 */
function appRpcProvider(wagmiConfig: Config): EIP1193Provider {
  const client = getPublicClient(wagmiConfig, { chainId: sepolia.id });
  if (!client) throw new Error("No Sepolia client in the wagmi config.");
  const provider = {
    request: (args: { method: string; params?: unknown }) => client.request(args as never),
    // read-only provider: no wallet events
    on: () => provider,
    removeListener: () => provider,
  };
  return provider as unknown as EIP1193Provider;
}

// Built on demand from the client providers, never at module level (Zama Next.js SSR guide):
// the relayer, its WASM worker and IndexedDB storage exist only in the browser.
export function createZamaConfig(wagmiConfig: Config): ZamaConfig {
  // Sepolia preset (Zama testnet relayer, no API key), reading the chain through the app's RPC chain
  const fheSepolia = { ...sepolia, network: appRpcProvider(wagmiConfig) } as const satisfies FheChain;
  return createConfig({
    chains: [fheSepolia],
    wagmiConfig,
    relayers: { [fheSepolia.id]: web() },
  });
}
