"use client";

import { Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Address } from "viem";

import { Countdown } from "@/components/Countdown";
import { BlockchainAvatar } from "@/components/match/BlockchainAvatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Mode } from "@/config/contracts";
import { useFormat } from "@/hooks/useFormat";
import { Link } from "@/i18n/navigation";
import { isSolo, myResult, mySide, type Classification, type MatchSummary } from "@/lib/dashboard";
import { shortAddress } from "@/lib/format";

export function MatchCard({ match, me, info }: { match: MatchSummary; me: Address | undefined; info: Classification }) {
  const t = useTranslations("Dashboard");
  const fmt = useFormat();
  const side = mySide(match, me);
  const solo = isSolo(match);
  const result = myResult(match, me);

  const blockchain = (
    <span className="inline-flex items-center gap-1.5">
      <BlockchainAvatar /> {t("blockchain")}
    </span>
  );
  const name = (a: Address) => <span className="font-mono">{shortAddress(a)}</span>;
  const opponent = side === "A" ? (solo ? blockchain : name(match.playerB)) : side === "B" ? name(match.playerA) : null;

  // score from my side when I play, A–B otherwise
  const [mine, theirs] = side === "B" ? [match.winsB, match.winsA] : [match.winsA, match.winsB];

  return (
    <Link href={`/match/${match.address}`} className="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring">
      <Card className="transition-colors hover:bg-muted/50">
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm">
              {opponent ? (
                <>
                  <span className="text-muted-foreground">{t("vs")} </span>
                  {opponent}
                </>
              ) : (
                <span className="flex flex-wrap items-center gap-1">
                  {name(match.playerA)} <span className="text-muted-foreground">{t("vs")}</span>{" "}
                  {solo ? blockchain : name(match.playerB)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {result === "won" && (
                <Badge className="gap-1 bg-linear-to-br from-amber-300 to-yellow-500 text-amber-950">
                  <Trophy className="size-3" />
                  {t("result.won")}
                </Badge>
              )}
              {result === "lost" && <Badge variant="secondary">{t("result.lost")}</Badge>}
              {info.badges.map((b) => (
                <Badge key={b} variant={b === "expired" ? "secondary" : "default"}>
                  {t(`badges.${b}`)}
                </Badge>
              ))}
              <Badge variant="outline">{match.mode === Mode.Friction ? t("friction") : t("enjoy")}</Badge>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 text-sm">
            <div className="flex gap-4">
              <Stat label={t("score")} value={`${mine} – ${theirs}`} />
              <Stat label={t("round")} value={match.round > 0 ? String(match.round) : "–"} />
              <Stat label={t("firstTo")} value={String(match.winsNeeded)} />
              {match.mode === Mode.Friction && <Stat label={t("pool")} value={fmt.eth(match.pool)} />}
            </div>
            {info.countdown && (
              <div className="text-right">
                <div className="text-xs text-muted-foreground">{t(`countdown.${info.countdown.kind}`)}</div>
                <Countdown target={info.countdown.target} className="font-medium" />
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium tabular-nums">{value}</div>
    </div>
  );
}
