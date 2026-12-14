"use client";

import { useFormatter } from "next-intl";
import { useCallback, useMemo } from "react";
import { formatEther, formatUnits } from "viem";

import { durationUnit } from "@/lib/time";

/** Locale-aware formatters (spec §10): ETH with 4 significant decimals, local dates, durations. */
export function useFormat() {
  const format = useFormatter();
  // The user's own time zone (next-intl's default comes from the server).
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

  const eth = useCallback(
    (wei: bigint) => {
      const value = Number(formatEther(wei));
      const digits =
        value !== 0 && Math.abs(value) < 1 ? { maximumSignificantDigits: 4 } : { maximumFractionDigits: 4 };
      return `${format.number(value, digits)} ETH`;
    },
    [format],
  );

  /** Token amount from base units: "0.0095 ccWETH" (up to the token's decimals, trailing zeros dropped). */
  const token = useCallback(
    (units: bigint, decimals: number, symbol: string) =>
      `${format.number(Number(formatUnits(units, decimals)), { maximumFractionDigits: decimals })} ${symbol}`,
    [format],
  );

  const dateTime = useCallback(
    (unixSeconds: number) =>
      format.dateTime(new Date(unixSeconds * 1000), { dateStyle: "medium", timeStyle: "short", timeZone }),
    [format, timeZone],
  );

  /** "15 min", "1 h", "24 h" (presets) */
  const duration = useCallback(
    (seconds: number) => {
      const { value, unit } = durationUnit(seconds);
      return format.number(value, { style: "unit", unit, unitDisplay: "short" });
    },
    [format],
  );

  const percentFromBps = useCallback(
    (bps: number) => format.number(bps / 10_000, { style: "percent", maximumFractionDigits: 2 }),
    [format],
  );

  return { eth, token, dateTime, duration, percentFromBps };
}
