import type { Address } from "viem";

import { rpsFactoryAbi } from "@/abi/rpsFactory";
import { rpsMatchAbi } from "@/abi/rpsMatch";

import { env } from "./env";

export const factoryContract = {
  address: env.factoryAddress,
  abi: rpsFactoryAbi,
  chainId: env.chainId,
} as const;

export const factoryDeployBlock = env.factoryDeployBlock;

// One RPSMatch clone per match: same ABI, address known at runtime.
export function matchContract(address: Address) {
  return { address, abi: rpsMatchAbi, chainId: env.chainId } as const;
}

export { MatchState, Mode } from "./enums";
