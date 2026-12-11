"use client";

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { getAbiItem, type Address } from "viem";
import { useAccount, usePublicClient, useReadContracts } from "wagmi";

import { rpsFactoryAbi } from "@/abi/rpsFactory";
import { factoryContract, factoryDeployBlock, matchContract } from "@/config/contracts";
import type { MatchSummary } from "@/lib/dashboard";
import {
  cacheKey,
  loadCache,
  mergeMatches,
  saveCache,
  scanInChunks,
  scanStart,
  type CachedMatch,
} from "@/lib/matchCache";
import { usePageVisible } from "@/hooks/usePageVisible";
import { SAFETY_REFETCH_MS } from "@/lib/refresh";

const matchCreatedEvent = getAbiItem({ abi: rpsFactoryAbi, name: "MatchCreated" });
const same = (a: Address | undefined, b: Address) => !!a && a.toLowerCase() === b.toLowerCase();

const queryKeyFor = (me: Address | undefined) => ["myMatches", factoryContract.chainId, factoryContract.address, me];

// Fields read per match, in this order (MatchSummary minus address and myContribution).
const FIELDS = [
  "creator",
  "playerA",
  "playerB",
  "acceptedA",
  "acceptedB",
  "mode",
  "winsNeeded",
  "winsA",
  "winsB",
  "round",
  "matchStartTime",
  "matchEndTime",
  "roundStart",
  "roundDeadline",
  "acceptDeadline",
  "movedA",
  "movedB",
  "state",
  "pool",
  "winner",
] as const;
const PER_MATCH = FIELDS.length + 1; // + contributions(me)

/**
 * "My matches" (spec §7.5): MatchCreated logs where I am creator, playerA or playerB, scanned in
 * chunks from the factory deploy block (cached in localStorage), then one multicall for their state.
 */
export function useMyMatches() {
  const { address: me } = useAccount();
  const publicClient = usePublicClient({ chainId: factoryContract.chainId });
  // hidden tab: no call (cached data kept); refetched as soon as it is shown
  const visible = usePageVisible();

  const discovery = useQuery({
    queryKey: queryKeyFor(me),
    enabled: !!me && !!publicClient && visible,
    refetchInterval: SAFETY_REFETCH_MS,
    queryFn: async (): Promise<CachedMatch[]> => {
      if (!me || !publicClient) return [];
      const key = cacheKey(factoryContract.chainId, factoryContract.address, me);
      const cache = loadCache(localStorage, key);
      const latest = await publicClient.getBlockNumber();
      const from = scanStart(cache, factoryDeployBlock);

      // one query for every MatchCreated of the factory, filtered here: 1 getLogs per range instead
      // of 3 (creator, playerA, playerB are separate indexed topics and cannot be OR-ed)
      const logs = await scanInChunks(from, latest, (fromBlock, toBlock) =>
        publicClient.getLogs({ address: factoryContract.address, event: matchCreatedEvent, fromBlock, toBlock }),
      );
      const found: CachedMatch[] = [];
      for (const log of logs) {
        const { matchAddr, creator, playerA, playerB, mode } = log.args;
        if (!matchAddr || !creator || !playerA || playerB === undefined || mode === undefined) continue;
        if (!same(creator, me) && !same(playerA, me) && !same(playerB, me)) continue;
        found.push({ address: matchAddr, creator, playerA, playerB, mode, blockNumber: String(log.blockNumber) });
      }

      const matches = mergeMatches(cache?.matches ?? [], found);
      saveCache(localStorage, key, { version: 1, lastBlock: String(latest), matches });
      return matches;
    },
  });

  const list = discovery.data ?? [];
  const states = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((m) => [
      ...FIELDS.map((functionName) => ({ ...matchContract(m.address), functionName })),
      { ...matchContract(m.address), functionName: "contributions" as const, args: [me!] as const },
    ]),
    query: { enabled: list.length > 0 && !!me && visible, refetchInterval: SAFETY_REFETCH_MS },
  });

  const summaries: MatchSummary[] = [];
  if (states.data) {
    list.forEach((m, i) => {
      const slice = states.data.slice(i * PER_MATCH, (i + 1) * PER_MATCH);
      if (slice.some((r) => r.status !== "success")) return; // skip a match that failed to read
      const v = slice.map((r) => r.result) as unknown[];
      summaries.push({
        address: m.address,
        creator: v[0] as Address,
        playerA: v[1] as Address,
        playerB: v[2] as Address,
        acceptedA: v[3] as boolean,
        acceptedB: v[4] as boolean,
        mode: Number(v[5]),
        winsNeeded: Number(v[6]),
        winsA: Number(v[7]),
        winsB: Number(v[8]),
        round: Number(v[9]),
        matchStartTime: Number(v[10]),
        matchEndTime: Number(v[11]),
        roundStart: Number(v[12]),
        roundDeadline: Number(v[13]),
        acceptDeadline: Number(v[14]),
        movedA: v[15] as boolean,
        movedB: v[16] as boolean,
        state: Number(v[17]),
        pool: v[18] as bigint,
        winner: v[19] as Address,
        myContribution: v[20] as bigint,
      });
    });
  }

  return {
    me,
    matches: summaries,
    /** number of matches found in the logs (some may still be loading their state) */
    discovered: list.length,
    isLoading: discovery.isLoading || (list.length > 0 && states.isLoading),
    isError: discovery.isError || states.isError,
    refetch: () => {
      void discovery.refetch();
      void states.refetch();
    },
  };
}

/** Adds a match created in this session to the cache right away (no wait for the next scan). */
export function rememberCreatedMatch(queryClient: QueryClient, me: Address, match: CachedMatch): void {
  const key = cacheKey(factoryContract.chainId, factoryContract.address, me);
  const cache = loadCache(localStorage, key);
  const matches = mergeMatches(cache?.matches ?? [], [match]);
  saveCache(localStorage, key, {
    version: 1,
    lastBlock: cache?.lastBlock ?? String(factoryDeployBlock - 1n),
    matches,
  });
  void queryClient.invalidateQueries({ queryKey: queryKeyFor(me) });
}

export function useRememberCreatedMatch() {
  const queryClient = useQueryClient();
  return (me: Address, match: CachedMatch) => rememberCreatedMatch(queryClient, me, match);
}
