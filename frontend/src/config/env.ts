import { getAddress, isAddress, type Address } from "viem";

import { parseRpcList } from "@/lib/rpcList";

// NEXT_PUBLIC_* values are inlined at build time: each one must be read with its literal name.
const raw = {
  chainId: process.env.NEXT_PUBLIC_CHAIN_ID,
  factoryAddress: process.env.NEXT_PUBLIC_FACTORY_ADDRESS,
  factoryDeployBlock: process.env.NEXT_PUBLIC_FACTORY_DEPLOY_BLOCK,
  ccwethAddress: process.env.NEXT_PUBLIC_CCWETH_ADDRESS,
  matchTemplates: process.env.NEXT_PUBLIC_MATCH_TEMPLATES,
  infuraKey: process.env.NEXT_PUBLIC_INFURA_KEY,
  walletConnectProjectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID,
  enableDebug: process.env.NEXT_PUBLIC_ENABLE_DEBUG,
  fallbackRpcUrls: process.env.NEXT_PUBLIC_FALLBACK_RPC_URLS,
  fallbackMainnetRpcUrls: process.env.NEXT_PUBLIC_FALLBACK_MAINNET_RPC_URLS,
  gaId: process.env.NEXT_PUBLIC_GA_ID,
};

const SEPOLIA_ID = 11155111;

function required(name: string, value: string | undefined): string {
  const v = value?.trim();
  if (!v) throw new Error(`Missing ${name}: copy .env.example to .env.local and fill it in.`);
  return v;
}

function parseChainId(value: string | undefined): typeof SEPOLIA_ID {
  const id = Number(required("NEXT_PUBLIC_CHAIN_ID", value));
  if (id !== SEPOLIA_ID) throw new Error(`NEXT_PUBLIC_CHAIN_ID=${id}: only Sepolia (${SEPOLIA_ID}) is supported.`);
  return SEPOLIA_ID;
}

function parseAddress(name: string, value: string | undefined): Address {
  const v = required(name, value);
  if (!isAddress(v, { strict: false })) throw new Error(`${name}=${v} is not an address.`);
  return getAddress(v);
}

/** Comma-separated addresses, at least one. Returned checksummed, without duplicates. */
function parseAddressList(name: string, value: string | undefined): Address[] {
  const list = required(name, value)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => parseAddress(name, v));
  if (list.length === 0) throw new Error(`${name} must list at least one address.`);
  return [...new Set(list)];
}

function parseBlock(name: string, value: string | undefined): bigint {
  const v = required(name, value);
  if (!/^\d+$/.test(v)) throw new Error(`${name}=${v} must be a block number.`);
  return BigInt(v);
}

/** Optional GA4 measurement id (G-XXXXXXXXXX). Empty = Google Analytics off. */
function parseGaId(value: string | undefined): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  if (!/^G-[A-Z0-9]+$/.test(v)) throw new Error(`NEXT_PUBLIC_GA_ID=${v} must look like G-XXXXXXXXXX.`);
  return v;
}

const infuraKey = required("NEXT_PUBLIC_INFURA_KEY", raw.infuraKey);

export const env = {
  chainId: parseChainId(raw.chainId),
  factoryAddress: parseAddress("NEXT_PUBLIC_FACTORY_ADDRESS", raw.factoryAddress),
  factoryDeployBlock: parseBlock("NEXT_PUBLIC_FACTORY_DEPLOY_BLOCK", raw.factoryDeployBlock),
  // confidential prize token of this deployment (ccWETH on Sepolia): name, symbol and decimals are read on-chain
  ccwethAddress: parseAddress("NEXT_PUBLIC_CCWETH_ADDRESS", raw.ccwethAddress),
  // every RPSMatch template ever used by the factory: clones of any of them are valid matches
  matchTemplates: parseAddressList("NEXT_PUBLIC_MATCH_TEMPLATES", raw.matchTemplates),
  infuraHttpUrl: `https://sepolia.infura.io/v3/${infuraKey}`,
  infuraWsUrl: `wss://sepolia.infura.io/ws/v3/${infuraKey}`,
  // Ethereum mainnet: ENS resolution only (read-only client in config/ens.ts, never in wagmi)
  infuraMainnetUrl: `https://mainnet.infura.io/v3/${infuraKey}`,
  // public RPCs from .env, tried in order only when Infura refuses (see lib/rpcList)
  fallbackRpcUrls: parseRpcList("NEXT_PUBLIC_FALLBACK_RPC_URLS", raw.fallbackRpcUrls),
  fallbackMainnetRpcUrls: parseRpcList("NEXT_PUBLIC_FALLBACK_MAINNET_RPC_URLS", raw.fallbackMainnetRpcUrls),
  walletConnectProjectId: required("NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID", raw.walletConnectProjectId),
  enableDebug: raw.enableDebug?.trim() === "true",
  // Google Analytics: loaded only after the visitor accepts (components/Analytics.tsx)
  gaId: parseGaId(raw.gaId),
} as const;
