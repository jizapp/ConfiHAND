"use client";

import { Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Address } from "viem";

import { Countdown } from "@/components/Countdown";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Mode } from "@/config/enums";
import { useFormat } from "@/hooks/useFormat";
import type { MatchData, View } from "@/lib/deriveView";
import { cn } from "@/lib/utils";

import { PlayerName } from "./PlayerName";

/** Header tags, a little larger than the default badge. */
const TAG = "h-7 gap-1.5 px-3 text-sm [&>svg]:size-4!";

export function MatchHeader({ match, view, me }: { match: MatchData; view: View; me: Address | undefined }) {
  const t = useTranslations("Match");
  const fmt = useFormat();
  const friction = match.mode === Mode.Friction;
  const started = match.round > 0;
  const lead = match.winsA === match.winsB ? null : match.winsA > match.winsB ? "A" : "B";

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        {/* tags: the match format first, then mode and state */}
        <div className="flex flex-wrap justify-end gap-1.5">
          <Badge variant="outline" className={cn(TAG, "border-amber-500/40 text-amber-700 dark:text-amber-400")}>
            <Trophy />
            {t("firstTo", { count: match.winsNeeded })}
          </Badge>
          {view.solo && (
            <Badge variant="secondary" className={TAG}>
              {t("solo")}
            </Badge>
          )}
          <Badge variant="outline" className={TAG}>
            {friction ? t("friction") : t("enjoy")}
          </Badge>
          <Badge className={TAG}>{t(`state.${view.screen}`)}</Badge>
        </div>

        {/* scoreboard: player A | score and round | player B */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
          <PlayerSide label={t("player1")} address={match.playerA} me={me} leading={lead === "A"} />
          <div className="flex flex-col items-center gap-1">
            <div className="flex items-baseline gap-2 text-4xl font-bold tabular-nums sm:text-5xl">
              <span className={cn(lead === "A" && "text-brand")}>{match.winsA}</span>
              <span className="text-2xl text-muted-foreground">–</span>
              <span className={cn(lead === "B" && "text-brand")}>{match.winsB}</span>
            </div>
            <div className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
              {started ? t("roundN", { round: match.round }) : t("vs")}
            </div>
          </div>
          <PlayerSide label={t("player2")} address={match.playerB} me={me} leading={lead === "B"} align="end" />
        </div>

        {(friction || view.countdown) && (
          <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
            {friction ? (
              <div>
                <div className="text-xs text-muted-foreground">{t("pool")}</div>
                <div className="font-medium tabular-nums">{fmt.eth(match.pool)}</div>
              </div>
            ) : (
              <span />
            )}
            {view.countdown && (
              <div className="text-right">
                <div className="text-xs text-muted-foreground">{t(`countdown.${view.countdown.kind}`)}</div>
                <Countdown target={view.countdown.target} className="text-2xl font-semibold" />
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PlayerSide({
  label,
  address,
  me,
  leading,
  align = "start",
}: {
  label: string;
  address: Address;
  me: Address | undefined;
  leading: boolean;
  align?: "start" | "end";
}) {
  const end = align === "end";
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", end ? "items-end text-right" : "items-start")}>
      <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className={cn("truncate text-base sm:text-lg", leading && "font-semibold")}>
        <PlayerName address={address} me={me} />
      </div>
    </div>
  );
}
