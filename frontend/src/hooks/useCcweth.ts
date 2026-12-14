"use client";

import { zeroAddress, type Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";

import { rpsMatchAbi } from "@/abi/rpsMatch";
import { ccwethContract, factoryContract } from "@/config/contracts";
import { WRAP_RATE } from "@/lib/claim";

export type TokenMetadata = { name: string; symbol: string; decimals: number; rate: bigint };

/**
 * Name, symbol, decimals and rate of the confidential prize token, read once from the contract
 * (never hard-coded: ccWETH on Sepolia, another token on another deployment). Constant: no refetch.
 */
export function useCcwethMetadata(): TokenMetadata | undefined {
  const { data } = useReadContracts({
    allowFailure: false,
    contracts: [
      { ...ccwethContract, functionName: "name" },
      { ...ccwethContract, functionName: "symbol" },
      { ...ccwethContract, functionName: "decimals" },
      { ...ccwethContract, functionName: "rate" },
    ],
    query: { staleTime: Infinity, gcTime: Infinity, refetchOnWindowFocus: false },
  });
  if (!data) return undefined;
  const [name, symbol, decimals, rate] = data;
  return { name, symbol, decimals: Number(decimals), rate: rate ?? WRAP_RATE };
}

/**
 * Whether a match offers the confidential claim: its template (v2) has a non-zero prizeWrapper.
 * A v1 clone has no prizeWrapper(): the read fails, which means no. Immutable: read once.
 */
export function useConfidentialClaimSupport(address: Address, enabled: boolean): boolean | undefined {
  const { data, isError } = useReadContract({
    address,
    abi: rpsMatchAbi,
    functionName: "prizeWrapper",
    chainId: factoryContract.chainId,
    query: { enabled, staleTime: Infinity, gcTime: Infinity, retry: false, refetchOnWindowFocus: false },
  });
  if (isError) return false;
  if (data === undefined) return undefined;
  return data !== zeroAddress;
}
