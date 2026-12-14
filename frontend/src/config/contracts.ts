import type { Address } from "viem";

import { ccWethAbi } from "@/abi/ccWETH";
import { rpsFactoryAbi } from "@/abi/rpsFactory";
import { rpsMatchAbi } from "@/abi/rpsMatch";

import { env } from "./env";

export const factoryContract = {
  address: env.factoryAddress,
  abi: rpsFactoryAbi,
  chainId: env.chainId,
} as const;

export const factoryDeployBlock = env.factoryDeployBlock;

/** Every RPSMatch template of our factory (old and current): a clone of any of them is ours. */
export const matchTemplates = env.matchTemplates;

/** Confidential prize token (ERC-7984): ccWETH on Sepolia. Wrap, unwrap, balance. */
export const ccwethContract = {
  address: env.ccwethAddress,
  abi: ccWethAbi,
  chainId: env.chainId,
} as const;

// One RPSMatch clone per match: same ABI, address known at runtime.
export function matchContract(address: Address) {
  return { address, abi: rpsMatchAbi, chainId: env.chainId } as const;
}

export { MatchState, Mode } from "./enums";
