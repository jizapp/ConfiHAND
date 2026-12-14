"use client";

import { useEffect, useRef, useState } from "react";
import { watchContractEvent } from "viem/actions";
import type { Abi, Address, PublicClient } from "viem";
import { usePublicClient } from "wagmi";

import { rpsMatchAbi } from "@/abi/rpsMatch";
import { factoryContract } from "@/config/contracts";
import { resubscribeDelay } from "@/lib/refresh";

/** A subscription alive this long resets the backoff. */
const STABLE_MS = 60_000;

/**
 * One WebSocket subscription to every event of a contract (eth_subscribe "logs"): a match by
 * default, or any contract given with `abi` (the confidential token on the wallet page).
 * viem reconnects the socket by itself but does not renew subscriptions: when the socket drops,
 * the subscription reports an error and stays dead. Here it is renewed with a backoff, and
 * `onReconnect` runs once it is renewed, to re-read what may have been missed meanwhile.
 * `enabled: false` (hidden tab) closes it. `degraded` is true while the subscription keeps failing.
 */
export function useLiveEvents(params: {
  address: Address;
  /** ABI used to decode the events; default: RPSMatch */
  abi?: Abi;
  enabled: boolean;
  /** decoded logs pushed by the subscription */
  onLogs: (logs: readonly unknown[]) => void;
  onReconnect: () => void;
}) {
  const client = usePublicClient({ chainId: factoryContract.chainId }) as PublicClient | undefined;
  const [generation, setGeneration] = useState(0);
  /** true while the subscription is failing (until it has been stable for STABLE_MS) */
  const [degraded, setDegraded] = useState(false);
  const failures = useRef(0);
  const callbacks = useRef(params);
  useEffect(() => {
    callbacks.current = params;
  });

  const { address, enabled } = params;
  const abi = params.abi ?? rpsMatchAbi;
  useEffect(() => {
    if (!client || !enabled) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let dead = false;
    const stable = setTimeout(() => {
      failures.current = 0;
      setDegraded(false);
    }, STABLE_MS);
    if (generation > 0) callbacks.current.onReconnect();

    const unwatch = watchContractEvent(client, {
      address,
      abi,
      onLogs: (logs) => callbacks.current.onLogs(logs),
      onError: (error) => {
        if (dead) return;
        dead = true;
        failures.current += 1;
        setDegraded(true);
        console.warn("[ConfiHAND] event subscription lost, renewing", error);
        retry = setTimeout(() => setGeneration((g) => g + 1), resubscribeDelay(failures.current));
      },
    });

    return () => {
      dead = true;
      unwatch();
      clearTimeout(stable);
      if (retry) clearTimeout(retry);
    };
  }, [client, address, abi, enabled, generation]);

  return { degraded };
}
