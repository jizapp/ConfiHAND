"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Address, PublicClient } from "viem";
import { usePublicClient } from "wagmi";

import { rpsMatchAbi } from "@/abi/rpsMatch";
import { factoryContract } from "@/config/contracts";
import { findCreationBlock } from "@/hooks/useKnownMatch";
import { matchLogsKey } from "@/hooks/useMatch";
import { REORG_SAFETY_BLOCKS, scanInChunks } from "@/lib/matchCache";
import { mergeLogs, summarizeLogs, type MatchLog } from "@/lib/matchLogs";

const matchEvents = rpsMatchAbi.filter((item) => item.type === "event");

export type LogsData = { logs: MatchLog[]; lastBlock: bigint; fromBlock: bigint };

async function fetchMatchLogs(client: PublicClient, address: Address, fromBlock: bigint, toBlock: bigint) {
  return scanInChunks(fromBlock, toBlock, async (f, t) => {
    const logs = await client.getLogs({ address, events: matchEvents, fromBlock: f, toBlock: t });
    return logs as unknown as MatchLog[];
  });
}

/**
 * Every event of the match since its creation block (history, sponsors, RoundReady handles),
 * then only new blocks on each refresh. Refreshed when the match state changes (useMatch
 * invalidates this query) and on mount; never on focus or on a timer.
 */
export function useMatchLogs(
  address: Address,
  params: { enabled: boolean; creationBlock?: bigint; acceptDeadline?: number },
) {
  const client = usePublicClient({ chainId: factoryContract.chainId });
  const queryClient = useQueryClient();
  const key = matchLogsKey(address);

  const query = useQuery({
    queryKey: key,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    enabled: params.enabled && !!client && (params.creationBlock !== undefined || params.acceptDeadline !== undefined),
    queryFn: async (): Promise<LogsData> => {
      const c = client as PublicClient;
      const prev = queryClient.getQueryData<LogsData>(key);
      const latest = await c.getBlockNumber();

      let fromBlock: bigint;
      if (prev) {
        const from = prev.lastBlock + 1n - REORG_SAFETY_BLOCKS;
        fromBlock = from > prev.fromBlock ? from : prev.fromBlock;
      } else {
        // creation block from validation / cache, else from the MatchCreated log (bounded window)
        const created = params.creationBlock ?? (await findCreationBlock(c, address, params.acceptDeadline ?? 0));
        if (created === undefined) throw new Error("MatchCreated log not found");
        fromBlock = created;
      }

      const fresh = await fetchMatchLogs(c, address, fromBlock, latest);
      return {
        logs: mergeLogs(prev?.logs ?? [], fresh),
        lastBlock: latest,
        fromBlock: prev?.fromBlock ?? fromBlock,
      };
    },
  });

  return {
    logs: query.data?.logs ?? [],
    summary: summarizeLogs(query.data?.logs ?? []),
    fromBlock: query.data?.fromBlock,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}
