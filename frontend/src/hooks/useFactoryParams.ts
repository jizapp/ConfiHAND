"use client";

import { useReadContract, useReadContracts } from "wagmi";

import { rpsMatchAbi } from "@/abi/rpsMatch";
import { factoryContract } from "@/config/contracts";
import type { FactoryParams } from "@/lib/createMatch";

const FIELDS = [
  "isActive",
  "creationFee",
  "frictionFeeBps",
  "maxRounds",
  "MIN_TIMEOUT",
  "MAX_TIMEOUT",
  "MIN_ACCEPT_TIMEOUT",
  "MAX_ACCEPT_TIMEOUT",
  "template",
] as const;

/** Factory values for the create form (one multicall), plus MIN_CONTRIBUTION from the match template. */
export function useFactoryParams() {
  const factory = useReadContracts({
    allowFailure: false,
    contracts: FIELDS.map((functionName) => ({ ...factoryContract, functionName })),
  });

  const template = factory.data?.[8] as `0x${string}` | undefined;
  const minContribution = useReadContract({
    address: template,
    abi: rpsMatchAbi,
    functionName: "MIN_CONTRIBUTION",
    chainId: factoryContract.chainId,
    query: { enabled: !!template && template !== "0x0000000000000000000000000000000000000000", staleTime: Infinity },
  });

  const toParams = (data: typeof factory.data): FactoryParams | undefined => {
    if (!data || minContribution.data === undefined) return undefined;
    const [isActive, creationFee, frictionFeeBps, maxRounds, minTimeout, maxTimeout, minAccept, maxAccept] = data;
    return {
      isActive: isActive as boolean,
      creationFee: creationFee as bigint,
      frictionFeeBps: Number(frictionFeeBps),
      maxRounds: Number(maxRounds),
      minTimeout: Number(minTimeout),
      maxTimeout: Number(maxTimeout),
      minAcceptTimeout: Number(minAccept),
      maxAcceptTimeout: Number(maxAccept),
      minContribution: minContribution.data,
    };
  };

  return {
    params: toParams(factory.data),
    isLoading: factory.isLoading || minContribution.isLoading,
    isError: factory.isError || minContribution.isError,
    /** re-read the factory right before sending (fee or pause may have changed) */
    refetch: async (): Promise<FactoryParams | undefined> => toParams((await factory.refetch()).data),
  };
}
