"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { zeroAddress, type Address } from "viem";
import { useAccount, useReadContracts } from "wagmi";

import { matchContract } from "@/config/contracts";
import { useLiveEvents } from "@/hooks/useLiveEvents";
import { usePageVisible } from "@/hooks/usePageVisible";
import type { MatchData } from "@/lib/deriveView";
import { mergeLogs, type MatchLog } from "@/lib/matchLogs";
import { newestRead } from "@/lib/matchProgress";
import { DEGRADED_REFETCH_MS, LOGS_FOLLOW_UP_MS, SAFETY_REFETCH_MS, stateFingerprint } from "@/lib/refresh";

import type { LogsData } from "./useMatchLogs";

// Read order of the multicall (then contributions(me)).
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
  "moveTimeout",
  "matchStartTime",
  "matchEndTime",
  "roundStart",
  "roundDeadline",
  "acceptDeadline",
  "movedA",
  "movedB",
  "state",
  "pool",
  "sponsorCount",
  "feeBps",
  "winner",
  "rewardOwed",
  "feeOwed",
  "maxRounds",
  "MIN_CONTRIBUTION",
  "MAX_SPONSORS",
] as const;

function toMatchData(address: Address, v: readonly unknown[]): MatchData {
  return {
    address,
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
    moveTimeout: Number(v[10]),
    matchStartTime: Number(v[11]),
    matchEndTime: Number(v[12]),
    roundStart: Number(v[13]),
    roundDeadline: Number(v[14]),
    acceptDeadline: Number(v[15]),
    movedA: v[16] as boolean,
    movedB: v[17] as boolean,
    state: Number(v[18]),
    pool: v[19] as bigint,
    sponsorCount: Number(v[20]),
    feeBps: Number(v[21]),
    winner: v[22] as Address,
    rewardOwed: v[23] as bigint,
    feeOwed: v[24] as bigint,
    maxRounds: Number(v[25]),
    minContribution: v[26] as bigint,
    maxSponsors: Number(v[27]),
    myContribution: v[28] as bigint,
  };
}

export const matchLogsKey = (address: Address) => ["matchLogs", address.toLowerCase()];

/**
 * Full match state in one multicall (spec §7.3). Event-driven: re-read on every match event
 * (WebSocket subscription), on focus, after my transactions (`refresh`), when the subscription is
 * renewed after a WebSocket drop, and every 2.5 min while visible (every 15 s while the
 * subscription is down). Hidden tabs make no call.
 * The match logs are fetched again only when the state changed (every event changes it).
 */
export function useMatch(address: Address, enabled: boolean) {
  const { address: me } = useAccount();
  const queryClient = useQueryClient();
  const visible = usePageVisible();
  const contract = matchContract(address);

  // live events; the refetch is passed through a ref because the read below depends on `degraded`
  const refreshRef = useRef<() => void>(() => {});
  const live = useLiveEvents({
    address,
    enabled: enabled && visible,
    onLogs: (logs) => {
      refreshRef.current();
      // the subscription already carries the decoded events: add them to the history at once
      // (removed = dropped by a reorg)
      const live = (logs as (MatchLog & { removed?: boolean })[]).filter((l) => !l.removed);
      queryClient.setQueryData<LogsData>(matchLogsKey(address), (prev) =>
        prev ? { ...prev, logs: mergeLogs(prev.logs, live) } : prev,
      );
    },
    onReconnect: () => refreshRef.current(),
  });

  const reads = useReadContracts({
    allowFailure: false,
    contracts: [
      ...FIELDS.map((functionName) => ({ ...contract, functionName })),
      { ...contract, functionName: "contributions" as const, args: [me ?? zeroAddress] as const },
    ],
    // disabled while hidden: no call, cached data kept, and a refetch as soon as the tab is shown
    query: {
      enabled: enabled && visible,
      refetchOnWindowFocus: true,
      // events stopped (subscription refused or dropped): poll faster until it is back
      refetchInterval: live.degraded ? DEGRADED_REFETCH_MS : SAFETY_REFETCH_MS,
    },
  });
  const { refetch } = reads;

  const refresh = useCallback(() => void refetch(), [refetch]);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  // a match only moves forward: a read older than the one shown (lagging RPC node) is ignored
  const read = useMemo(
    () => (reads.data ? toMatchData(address, reads.data as readonly unknown[]) : undefined),
    [reads.data, address],
  );
  const [stored, setKept] = useState<MatchData | undefined>(undefined);
  const kept = stored?.address === address ? stored : undefined; // never carried to another match
  if (read && read !== kept && newestRead(kept, read) === read) setKept(read);
  const data = kept && read && newestRead(kept, read) === kept ? kept : read;
  const keptRef = useRef(data);
  useEffect(() => {
    keptRef.current = data;
  }, [data]);

  // logs follow the state: any change (event, focus, reconnect, interval) fetches the new logs
  const fingerprint = stateFingerprint(data);
  const lastFingerprint = useRef(fingerprint);
  useEffect(() => {
    const previous = lastFingerprint.current;
    lastFingerprint.current = fingerprint;
    if (previous === undefined || fingerprint === undefined || previous === fingerprint) return;
    const refetchLogs = () => void queryClient.invalidateQueries({ queryKey: matchLogsKey(address) });
    refetchLogs();
    // and again a little later, in case the RPC's log search was not up to date yet
    const timers = LOGS_FOLLOW_UP_MS.map((ms) => setTimeout(refetchLogs, ms));
    return () => timers.forEach(clearTimeout);
  }, [fingerprint, queryClient, address]);

  /** re-read now and return the fresh state (used before resolveRound), never older than the shown one */
  const refetchNow = useCallback(async (): Promise<MatchData | undefined> => {
    const r = await refetch();
    const fresh = r.data ? toMatchData(address, r.data as readonly unknown[]) : undefined;
    return fresh ? newestRead(keptRef.current, fresh) : keptRef.current;
  }, [refetch, address]);

  return { data, isLoading: reads.isLoading, isError: reads.isError, refetch: refetchNow, refresh };
}
