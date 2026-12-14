"use client";

import { Crown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Role } from "@/lib/deriveView";
import type { RoundRecord } from "@/lib/matchLogs";
import { roundOutcomeKey } from "@/lib/matchTexts";
import { isMove, MOVE_NAMES } from "@/lib/moves";
import { cn } from "@/lib/utils";

import { HandImage } from "./HandImage";

/**
 * Past rounds, newest first: both moves and the result (from MovesRevealed + RoundResolved).
 * Once the match is finished, the match winner's hand in the last round gets a gold frame and a crown.
 */
export function RoundHistory({
  rounds,
  role,
  solo,
  matchWinner = null,
}: {
  rounds: RoundRecord[];
  role: Role;
  solo: boolean;
  /** finished match only: the winning side */
  matchWinner?: "A" | "B" | null;
}) {
  const t = useTranslations("Match");
  const tMoves = useTranslations("Moves");
  if (rounds.length === 0) return null;

  const lastRound = rounds.at(-1)?.round;
  // the deciding round: gold + crown for the match winner instead of the round's green/gray
  const outcomeOf = (r: RoundRecord, side: "A" | "B"): HandOutcome => {
    if (matchWinner && r.round === lastRound) return matchWinner === side ? "champion" : "lose";
    return handOutcome(r.result, side === "A" ? 1 : 2);
  };

  // column labels: "You" for the connected player, the blockchain as B in Solo
  const sideLabel = (side: "A" | "B") => {
    if (role === side) return t("you");
    if (side === "B" && solo) return t("blockchain");
    return t(side === "A" ? "history.player1" : "history.player2");
  };

  // the connected player's round result: green when they won it, red when they lost it (spectators: neutral)
  const resultColor = (r: RoundRecord) => {
    if ((role !== "A" && role !== "B") || (r.result !== 1 && r.result !== 2)) return undefined;
    return handOutcome(r.result, role === "A" ? 1 : 2) === "win"
      ? "text-green-600 dark:text-green-400"
      : "text-red-600 dark:text-red-400";
  };

  const resultText = (r: RoundRecord) => t(`history.${roundOutcomeKey(r.result, role, solo)}`);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("history.title")}</CardTitle>
      </CardHeader>
      <CardContent>
        {/* who is on which side, aligned with the hand columns below (outside the scroll, so it stays visible) */}
        <div className={cn(ROW_GRID, "items-center border-b pb-2")}>
          <SideLabel text={sideLabel("A")} me={role === "A"} />
          <span className="text-xs text-muted-foreground">{t("vs")}</span>
          <SideLabel text={sideLabel("B")} me={role === "B"} />
        </div>
        {/* side column: two lines per round; long matches scroll inside the card */}
        <ol className="-mr-2 flex max-h-112 flex-col divide-y overflow-y-auto pr-2">
          {[...rounds].reverse().map((r) => (
            <li key={r.round} className="flex flex-col gap-1.5 py-2.5 text-sm">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{t("history.round", { round: r.round })}</span>
                {r.winsA !== undefined && (
                  <span className="tabular-nums">
                    {r.winsA}–{r.winsB}
                  </span>
                )}
              </div>
              <div className={cn(ROW_GRID, "items-center")}>
                <Hand
                  value={r.a}
                  label={isMove(r.a) ? tMoves(MOVE_NAMES[r.a]) : t("history.invalidMove")}
                  outcome={outcomeOf(r, "A")}
                />
                <span className="text-xs text-muted-foreground">{t("vs")}</span>
                <Hand
                  value={r.b}
                  label={isMove(r.b) ? tMoves(MOVE_NAMES[r.b]) : t("history.invalidMove")}
                  outcome={outcomeOf(r, "B")}
                  flip
                />
                <span className={cn("text-right font-medium", resultColor(r))}>{resultText(r)}</span>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

/** Side name as plain bold text: the connected player's side in the brand purple, the other in full contrast. */
function SideLabel({ text, me }: { text: string; me: boolean }) {
  return (
    <span
      className={cn(
        "max-w-full justify-self-center truncate text-sm font-semibold",
        me ? "text-brand" : "text-foreground",
      )}
    >
      {text}
    </span>
  );
}

/** Shared by the label row and each round: hand A, "vs", hand B, result (pl leaves room for the left ring). */
const ROW_GRID = "grid grid-cols-[4.5rem_auto_4.5rem_1fr] gap-x-1.5 pl-1.5";

type HandOutcome = "champion" | "win" | "lose" | undefined;

/** Win/lose for one side (1 = A, 2 = B); undefined on a draw or when an invalid move ended the match. */
function handOutcome(result: number | undefined, side: 1 | 2): HandOutcome {
  if (result !== 1 && result !== 2) return undefined;
  return result === side ? "win" : "lose";
}

/**
 * Winner's hand: a thick green ring, offset from the tile so it reads against the card, not the purple.
 * Match winner (last round of a finished match): the same ring in gold, with a glow and a crown.
 * Loser's hand: gray tile instead of the brand purple. Rings take no layout space, so sizes stay equal.
 */
const OUTCOME_STYLE = {
  champion: "ring-[3px] ring-amber-400 ring-offset-2 ring-offset-card shadow-[0_0_14px_2px] shadow-amber-400/70",
  win: "ring-[3px] ring-green-500 ring-offset-2 ring-offset-card",
  lose: "bg-gray-400",
  none: "",
} as const;

function Hand({ value, label, flip, outcome }: { value: number; label: string; flip?: boolean; outcome: HandOutcome }) {
  const style = OUTCOME_STYLE[outcome ?? "none"];
  return (
    <span className="relative shrink-0 justify-self-center">
      {isMove(value) ? (
        <HandImage move={value} alt={label} flip={flip} className={cn("w-9 rounded-lg", style)} sizes="36px" />
      ) : (
        <span className={cn("flex size-9 items-center justify-center rounded-lg bg-muted text-xs", style)}>?</span>
      )}
      {outcome === "champion" && (
        <Crown
          className="absolute -top-3 -right-2.5 size-5 rotate-20 fill-amber-400 text-amber-600 drop-shadow"
          aria-hidden
        />
      )}
    </span>
  );
}
