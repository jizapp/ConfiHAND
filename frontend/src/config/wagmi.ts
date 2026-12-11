import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import { coinbaseWallet, metaMaskWallet, rabbyWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { createConfig, fallback, http, webSocket } from "wagmi";
import { sepolia } from "wagmi/chains";

import { rpcLabel } from "@/lib/rpcList";
import { counted } from "@/lib/rpcStats";

import { env } from "./env";

export const appChain = sepolia;

const connectors = connectorsForWallets(
  [
    {
      groupName: "Wallets",
      wallets: [metaMaskWallet, rabbyWallet, coinbaseWallet, walletConnectWallet],
    },
  ],
  { appName: "ConfiHAND", projectId: env.walletConnectProjectId },
);

// Sepolia only. Infura WebSocket first (live event subscriptions), then Infura HTTPS, then the public
// RPCs (only when Infura refuses: quota, rate limit, network error). A revert or a user rejection
// is never retried elsewhere (viem fallback). Subscriptions use the Infura WebSocket only.
// Transports are lazy: nothing connects during server rendering. Calls are counted for /debug.
export const wagmiConfig = createConfig({
  chains: [sepolia],
  connectors,
  transports: {
    [sepolia.id]: fallback([
      counted(webSocket(env.infuraWsUrl), "ws"),
      counted(http(env.infuraHttpUrl), "http"),
      ...env.fallbackRpcUrls.map((url) => counted(http(url), rpcLabel(url))),
    ]),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
