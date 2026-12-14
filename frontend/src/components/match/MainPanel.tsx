"use client";

import { CheckCircle2, Circle, Loader2, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import type { Address } from "viem";

import { TxButton } from "@/components/TxButton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { factoryContract } from "@/config/contracts";
import { useCcwethMetadata } from "@/hooks/useCcweth";
import { useFormat } from "@/hooks/useFormat";
import type { useMatchActions, SimpleAction } from "@/hooks/useMatchActions";
import type { useRevealRound } from "@/hooks/useRevealRound";
import type { useSubmitMove } from "@/hooks/useSubmitMove";
import type { MatchData, View } from "@/lib/deriveView";
import type { ClaimRecord, RoundRecord } from "@/lib/matchLogs";
import { finishedTitleKey } from "@/lib/matchTexts";
import { loadMove, MOVE_NAMES, moveStorageKey } from "@/lib/moves";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

import { ClaimDialog } from "./ClaimDialog";
import { FinalHands } from "./FinalHands";
import { MovePicker } from "./MovePicker";
import { PlayerName } from "./PlayerName";

type Props = {
  match: MatchData;
  view: View;
  me: Address | undefined;
  actions: ReturnType<typeof useMatchActions>;
  move: ReturnType<typeof useSubmitMove>;
  reveal: ReturnType<typeof useRevealRound>;
  /** last revealed round (history), for the final hands */
  lastRound?: RoundRecord;
  /** how the prize was claimed (RewardsClaimed, v2 matches) */
  claim?: ClaimRecord;
};

const ACTION_LABEL: Record<SimpleAction, string> = {
  accept: "actions.accept",
  cancelOpen: "actions.cancelOpen",
  expireOpen: "actions.expireOpen",
  cancelExpired: "actions.cancelExpired",
  claimTimeout: "actions.claimTimeout",
  claimRewards: "actions.claimRewards",
  claimRefund: "actions.claimRefund",
};

/** The screen chosen by deriveView, with its actions. */
export function MainPanel({ match, view, me, actions, move, reveal, lastRound, claim }: Props) {
  const t = useTranslations("Match");
  const tMoves = useTranslations("Moves");
  const tErr = useTranslations("Errors");
  const fmt = useFormat();
  const s = (key: string) => t(`screens.${view.screen}.${key}` as Parameters<typeof t>[0]);

  // own move of this round, saved locally when it was sent from this browser
  const myMove = useSyncExternalStore(
    () => () => {},
    () => (me ? loadMove(localStorage, moveStorageKey(factoryContract.chainId, match.address, match.round, me)) : null),
    () => null,
  );

  const name = (a: Address) => <PlayerName address={a} me={me} />;
  const simple = view.actions.filter((a): a is SimpleAction => a in ACTION_LABEL);

  let title: React.ReactNode = null;
  let body: React.ReactNode = null;

  switch (view.screen) {
    case "open":
      body = (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">{view.solo ? s("bodySolo") : s("body")}</p>
          <ul className="flex flex-col gap-1">
            {(["A", "B"] as const).map((side) =>
              side === "B" && view.solo ? null : (
                <li key={side} className="flex items-center gap-2">
                  {view.accepted?.[side] ? (
                    <CheckCircle2 className="size-4 text-green-600" />
                  ) : (
                    <Circle className="size-4 text-muted-foreground" />
                  )}
                  {name(side === "A" ? match.playerA : match.playerB)}
                  <span className="text-muted-foreground">{view.accepted?.[side] ? s("accepted") : s("pending")}</span>
                </li>
              ),
            )}
          </ul>
          <p className="text-muted-foreground">
            {t("screens.open.startAt", { time: fmt.dateTime(match.matchStartTime) })}
          </p>
        </div>
      );
      break;
    case "startCountdown":
      body = (
        <p className="text-sm text-muted-foreground">
          {t("screens.startCountdown.body", { time: fmt.dateTime(match.roundStart) })}
        </p>
      );
      break;
    case "pickMove":
      title = t("screens.pickMove.title", { round: match.round });
      body = (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {view.opponentMoved ? s("opponentMoved") : view.solo ? s("bodySolo") : s("body")}
          </p>
          {view.moveLocked && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertDescription>{s("locked")}</AlertDescription>
            </Alert>
          )}
          <MovePicker
            onSubmit={(m) => void move.submit(m, match.round)}
            disabled={view.moveLocked}
            pending={move.status !== "idle"}
            pendingLabel={move.status === "encrypting" ? s("encrypting") : s("sending")}
          />
          <ErrorDetail detail={move.errorDetail} />
        </div>
      );
      break;
    case "waitingOpponent":
      body = (
        <div className="flex flex-col gap-2 text-sm">
          <p className="font-medium">
            {myMove !== null
              ? t("screens.waitingOpponent.youPlayed", { move: tMoves(MOVE_NAMES[myMove]) })
              : s("submitted")}
          </p>
          <p className="text-muted-foreground">{view.solo ? s("bodySolo") : s("body")}</p>
        </div>
      );
      break;
    case "roundInProgress":
      body = (
        <ul className="flex flex-col gap-1 text-sm">
          {(["A", "B"] as const).map((side) => {
            const moved = side === "A" ? match.movedA : match.movedB;
            return (
              <li key={side} className="flex items-center gap-2">
                {moved ? (
                  <CheckCircle2 className="size-4 text-green-600" />
                ) : (
                  <Circle className="size-4 text-muted-foreground" />
                )}
                {name(side === "A" ? match.playerA : match.playerB)}
                <span className="text-muted-foreground">{moved ? s("moved") : s("notMoved")}</span>
              </li>
            );
          })}
        </ul>
      );
      title = t("screens.roundInProgress.title", { round: match.round });
      break;
    case "timeout": {
      const loser = view.timeoutWinner?.toLowerCase() === match.playerA.toLowerCase() ? match.playerB : match.playerA;
      body = (
        <p className="text-sm text-muted-foreground">
          {t.rich("screens.timeout.body", {
            loser: () => name(loser),
            winner: () => name(view.timeoutWinner ?? match.playerA),
          })}
        </p>
      );
      break;
    }
    case "reveal": {
      const bodyKey = view.primary ? (view.solo ? "bodyPrimarySolo" : "bodyPrimary") : "body";
      body = (
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-muted-foreground">{s(bodyKey)}</p>
          {myMove !== null && <p>{t("screens.reveal.youPlayed", { move: tMoves(MOVE_NAMES[myMove]) })}</p>}
          <TxButton
            size="lg"
            variant={view.primary ? "default" : "outline"}
            pending={reveal.status !== "idle"}
            onClick={() => void reveal.reveal()}
          >
            {reveal.status === "idle" ? s("button") : t(`revealStatus.${reveal.status}`)}
          </TxButton>
          {reveal.status === "waiting" && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t("screens.reveal.waiting", { seconds: Math.round(reveal.waitedMs / 1000) })}
            </p>
          )}
          {reveal.status === "idle" && reveal.failure && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertDescription>{tErr(reveal.failure)}</AlertDescription>
            </Alert>
          )}
          <ErrorDetail detail={reveal.errorDetail} />
        </div>
      );
      title = view.solo
        ? t("screens.reveal.titleSolo", { round: match.round })
        : t("screens.reveal.title", { round: match.round });
      break;
    }
    case "expired":
      body = <p className="text-sm text-muted-foreground">{s("body")}</p>;
      break;
    case "acceptClosed":
      body = <p className="text-sm text-muted-foreground">{view.solo ? s("bodySolo") : s("body")}</p>;
      break;
    case "finished": {
      const titleKey = finishedTitleKey(view, me);
      const outcome =
        titleKey === "wins"
          ? t.rich("screens.finished.wins", { winner: () => name(view.winner as Address) })
          : t(`screens.finished.${titleKey}`);
      // the deciding round, when it was revealed (not after a timeout: the last round stays hidden)
      const deciding = lastRound && lastRound.round === match.round ? lastRound : undefined;
      // with the deciding round: "Final round" on top, the result under it, then the hands
      title = deciding ? t("screens.finished.finalRound") : outcome;
      const iWon = titleKey === "youWin" || titleKey === "youBeatBlockchain";
      body = (
        <div className="flex flex-col gap-2 text-sm">
          {deciding && (
            <>
              <p className={cn("text-center text-2xl font-bold", iWon && "text-amber-600 dark:text-amber-400")}>
                {outcome}
              </p>
              <div className="mb-2">
                <FinalHands round={deciding} match={match} role={view.role} solo={view.solo} />
              </div>
            </>
          )}
          <p className="text-muted-foreground">{t("screens.finished.score", { a: match.winsA, b: match.winsB })}</p>
          {view.rewardAmount !== undefined && (
            <p>
              {t("screens.finished.reward", {
                amount: fmt.eth(view.rewardAmount),
                fee: fmt.percentFromBps(match.feeBps),
              })}
            </p>
          )}
          {claim && <ClaimedLine claim={claim} me={me} />}
          {view.rewardTransferFailed && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertDescription>
                {t("screens.finished.transferFailed", { amount: fmt.eth(match.rewardOwed) })}
              </AlertDescription>
            </Alert>
          )}
          {view.actions.includes("claimRefund") && (
            <p>{t("screens.finished.refund", { amount: fmt.eth(match.myContribution) })}</p>
          )}
        </div>
      );
      break;
    }
    case "cancelled":
      body = (
        <p className="text-sm text-muted-foreground">
          {view.actions.includes("claimRefund")
            ? t("screens.cancelled.refund", { amount: fmt.eth(match.myContribution) })
            : t("screens.cancelled.body")}
        </p>
      );
      break;
  }

  title ??= s("title");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {view.role === "spectator" && <CardDescription>{t("spectator")}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {body}
        {simple.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {simple.map((a) =>
              a === "cancelOpen" ? (
                <ConfirmTxButton
                  key={a}
                  label={t(ACTION_LABEL[a] as Parameters<typeof t>[0])}
                  confirmLabel={t("actions.confirmCancel")}
                  pending={actions.isPending}
                  onConfirm={() => void actions.send(a)}
                />
              ) : a === "claimRewards" ? (
                // the claim opens a choice: ETH or the confidential token
                <ClaimDialog key={a} match={match} actions={actions} primary={view.primary === a} />
              ) : (
                <TxButton
                  key={a}
                  variant={view.primary === a ? "default" : "outline"}
                  pending={actions.isPending}
                  onClick={() => void actions.send(a)}
                >
                  {t(ACTION_LABEL[a] as Parameters<typeof t>[0])}
                </TxButton>
              ),
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** "Prize claimed in ETH" / "Prize claimed as ccWETH" (v2 matches; v1 has no claim event). */
function ClaimedLine({ claim, me }: { claim: ClaimRecord; me: Address | undefined }) {
  const t = useTranslations("Match");
  const fmt = useFormat();
  const token = useCcwethMetadata();
  const mine = !!me && claim.winner.toLowerCase() === me.toLowerCase();
  if (!claim.confidential) return <p>{t("claim.claimedEth", { amount: fmt.eth(claim.amount) })}</p>;
  return (
    <p>
      {t("claim.claimedConfidential", { amount: fmt.eth(claim.amount), symbol: token?.symbol ?? "" })}{" "}
      {mine && (
        <Link href="/wallet" className="underline">
          {t("claim.seeWallet")}
        </Link>
      )}
    </p>
  );
}

/** Two-step button for a destructive action. */
function ConfirmTxButton({
  label,
  confirmLabel,
  pending,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <TxButton variant="destructive" pending={pending} onClick={onConfirm} onBlur={() => setArmed(false)}>
      {confirmLabel}
    </TxButton>
  ) : (
    <TxButton variant="outline" onClick={() => setArmed(true)}>
      {label}
    </TxButton>
  );
}

/** Exact technical error of a failed Zama call, for reports. */
function ErrorDetail({ detail }: { detail: string | null }) {
  const t = useTranslations("Match");
  if (!detail) return null;
  return (
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer">{t("errorDetails")}</summary>
      <code className="mt-1 block break-all">{detail}</code>
    </details>
  );
}
