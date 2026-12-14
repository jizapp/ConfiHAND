"use client";

import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { useAccount } from "wagmi";

import { ShareLink } from "@/components/ShareLink";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MatchState, Mode } from "@/config/enums";
import { useChainTime } from "@/hooks/useChainTime";
import { useKnownMatch } from "@/hooks/useKnownMatch";
import { useMatch } from "@/hooks/useMatch";
import { useMatchActions } from "@/hooks/useMatchActions";
import { useMatchLogs } from "@/hooks/useMatchLogs";
import { useRevealRound } from "@/hooks/useRevealRound";
import { useSubmitMove } from "@/hooks/useSubmitMove";
import { Link } from "@/i18n/navigation";
import { deriveView } from "@/lib/deriveView";
import {
  ROUND_RESULT_AUTO_HIDE_MS,
  ROUND_RESULT_MAX_WAIT_MS,
  STATE_CATCH_UP_MS,
  stateBehindHistory,
  waitingForRoundResult,
  winnerSide,
} from "@/lib/matchTexts";

import { MainPanel } from "./MainPanel";
import { MatchHeader } from "./MatchHeader";
import { RoundHistory } from "./RoundHistory";
import { RoundResult } from "./RoundResult";
import { SponsorPanel } from "./SponsorPanel";

export function MatchView({ address }: { address: Address }) {
  const t = useTranslations("Match");
  const known = useKnownMatch(address);

  // pending also covers a tab opened in the background (validation waits until it is shown)
  if (known.isPending) return <MatchSkeleton />;
  if (known.isError || known.data?.status !== "valid") {
    return (
      <Alert>
        <AlertTitle>{t("unknownTitle")}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-3">
          <span>{t("unknownBody")}</span>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">{t("backToMatches")}</Link>
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return <MatchContent address={address} creationBlock={known.data.creationBlock} />;
}

function MatchContent({ address, creationBlock }: { address: Address; creationBlock?: bigint }) {
  const t = useTranslations("Match");
  const { address: me } = useAccount();
  const { now } = useChainTime();
  const match = useMatch(address, true);
  const logs = useMatchLogs(address, {
    enabled: !!match.data,
    creationBlock,
    acceptDeadline: match.data?.acceptDeadline,
  });
  const actions = useMatchActions(address, match.refresh);
  const move = useSubmitMove(address, match.refresh);

  // reveal animation only for rounds resolved while the page is open
  const rounds = logs.summary.rounds;
  const lastRound = rounds.at(-1)?.round ?? 0;
  const [baseline, setBaseline] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  if (baseline === null && !logs.isLoading && match.data) setBaseline(lastRound);
  const fresh = baseline !== null && lastRound > baseline && dismissed !== lastRound ? rounds.at(-1)! : null;

  // every round-result banner closes after 3 s; the next screen (Pick your move, or the end of the
  // match after the deciding round) appears only then
  const autoHide = !!fresh;
  useEffect(() => {
    if (!autoHide) return;
    const timer = setTimeout(() => setDismissed(lastRound), ROUND_RESULT_AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [autoHide, lastRound]);

  // the next screen needs the state and the history to agree; hold it (20 s max) while
  // - "result": the state is ahead (next round or end shown) but the result events are not in yet;
  // - "state": the result events are in but the state read is older (RPC node behind): re-read it
  const hold: "result" | "state" | null =
    baseline === null || !match.data
      ? null
      : waitingForRoundResult(match.data, lastRound)
        ? "result"
        : stateBehindHistory(match.data, lastRound)
          ? "state"
          : null;
  const holdKey = hold ? `${hold}:${match.data!.round}:${lastRound}` : null;
  const [waitExpiredFor, setWaitExpiredFor] = useState<string | null>(null);
  const holding = holdKey !== null && waitExpiredFor !== holdKey;
  useEffect(() => {
    if (holdKey === null) return;
    const timer = setTimeout(() => setWaitExpiredFor(holdKey), ROUND_RESULT_MAX_WAIT_MS);
    return () => clearTimeout(timer);
  }, [holdKey]);
  const { refresh } = match;
  const catchingUp = holding && hold === "state";
  useEffect(() => {
    if (!catchingUp) return;
    const timer = setInterval(refresh, STATE_CATCH_UP_MS);
    return () => clearInterval(timer);
  }, [catchingUp, refresh]);

  const reveal = useRevealRound({
    match: match.data,
    summary: logs.summary,
    fromBlock: logs.fromBlock ?? creationBlock,
    logsReady: !logs.isLoading,
    refetch: match.refetch,
  });

  if (match.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{t("loadError")}</AlertDescription>
      </Alert>
    );
  }
  if (!match.data || now === undefined) return <MatchSkeleton />;

  const view = deriveView(match.data, me, now, { lastMover: logs.summary.lastMover[match.data.round] });
  const friction = match.data.mode === Mode.Friction;

  return (
    <div className="flex flex-col gap-6">
      <MatchHeader match={match.data} view={view} me={me} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <RoundResult round={fresh} role={view.role} solo={view.solo} onClose={() => setDismissed(lastRound)} />
          {/* the next screen waits for the result banner to close, and for state and history to agree */}
          {holding && !autoHide && (
            <Card>
              <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                {hold === "result" ? t("revealStatus.sending") : t("updating")}
              </CardContent>
            </Card>
          )}
          {!autoHide && !holding && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              <MainPanel
                match={match.data}
                view={view}
                me={me}
                actions={actions}
                move={move}
                reveal={reveal}
                lastRound={rounds.at(-1)}
                claim={logs.summary.claim}
              />
            </motion.div>
          )}
        </div>
        <aside className="flex flex-col gap-6">
          <RoundHistory
            rounds={rounds}
            role={view.role}
            solo={view.solo}
            matchWinner={view.screen === "finished" ? winnerSide(match.data) : null}
          />
          {friction && (
            <SponsorPanel
              match={match.data}
              sponsors={logs.summary.sponsors}
              canFund={view.actions.includes("fund")}
              me={me}
              onFund={actions.fund}
              pending={actions.isPending}
            />
          )}
          {/* the invitation is only useful until the match starts */}
          {match.data.state === MatchState.Open && <ShareLink path={`/match/${address}`} />}
        </aside>
      </div>
    </div>
  );
}

function MatchSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-36 w-full" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Skeleton className="h-80 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    </div>
  );
}
