"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePublicClient } from "wagmi";

import { factoryContract } from "@/config/contracts";
import { usePageVisible } from "@/hooks/usePageVisible";
import { chainNowFromOffset, mergeClockOffset } from "@/lib/time";

type ChainTime = {
  /** Chain time in unix seconds, or undefined until the first block is read. */
  now: number | undefined;
};

const ChainTimeContext = createContext<ChainTime>({ now: undefined });

/** Block reads right after load (ms): 3 samples 4 s apart put the clock within ~4 s of the chain. */
const INITIAL_READS_MS = [0, 4_000, 8_000];
/** Then one read every 3 minutes while the tab is visible, and when it becomes visible again. */
export const CLOCK_RESYNC_MS = 3 * 60_000;

// Chain clock for the whole app (spec §7.4), without a block subscription: a few block reads give
// the offset between the chain and the local clock (lib/time mergeClockOffset), and a 1 s local
// ticker advances it. Hidden tabs read nothing; the offset is kept and refreshed on return.
export function ChainTimeProvider({ children }: { children: ReactNode }) {
  const client = usePublicClient({ chainId: factoryContract.chainId });
  const visible = usePageVisible();
  const [offset, setOffset] = useState<number | undefined>(undefined);
  const [tick, setTick] = useState(() => Date.now());
  const samples = useRef(0);

  useEffect(() => {
    if (!client || !visible) return;
    let cancelled = false;
    const read = async () => {
      try {
        const block = await client.getBlock({ blockTag: "latest" });
        if (cancelled) return;
        const sample = Number(block.timestamp) * 1000 - Date.now();
        samples.current += 1;
        setOffset((best) => mergeClockOffset(best, sample));
      } catch {
        // next read will try again; countdowns keep running on the last offset
      }
    };
    // the first 3 samples (re-planned if the effect re-runs before they are taken), then one per run
    const delays = samples.current < INITIAL_READS_MS.length ? INITIAL_READS_MS.slice(samples.current) : [0];
    const timers = delays.map((ms) => setTimeout(() => void read(), ms));
    const id = setInterval(() => void read(), CLOCK_RESYNC_MS);
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      clearInterval(id);
    };
  }, [client, visible]);

  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [visible]);

  const now = offset !== undefined ? chainNowFromOffset(tick, offset) : undefined;

  return <ChainTimeContext.Provider value={{ now }}>{children}</ChainTimeContext.Provider>;
}

export function useChainTime(): ChainTime {
  return useContext(ChainTimeContext);
}
