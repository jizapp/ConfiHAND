"use client";

import { useTranslations } from "next-intl";

import { useChainTime } from "@/hooks/useChainTime";
import { formatClock, splitDuration } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Live countdown to a chain timestamp (unix seconds), driven by chain time. */
export function Countdown({ target, className }: { target: number; className?: string }) {
  const t = useTranslations("Time");
  const { now } = useChainTime();

  if (now === undefined) return <span className={cn("tabular-nums", className)}>…</span>;
  const remaining = target - now;
  if (remaining <= 0) return <span className={className}>{t("elapsed")}</span>;

  const parts = splitDuration(remaining);
  const clock = formatClock(parts);
  return (
    <span className={cn("tabular-nums", className)}>
      {parts.days > 0 ? t("daysAndClock", { days: parts.days, clock }) : clock}
    </span>
  );
}
