"use client";

import { motion } from "framer-motion";
import { Crown } from "lucide-react";
import { useTranslations } from "next-intl";

import type { MatchData, Role } from "@/lib/deriveView";
import { winnerSide } from "@/lib/matchTexts";
import type { RoundRecord } from "@/lib/matchLogs";
import { isMove, MOVE_NAMES } from "@/lib/moves";
import { cn } from "@/lib/utils";

import { HandImage } from "./HandImage";

/** Both hands of the deciding round (the "Final round" title is the card's); the winner's hand framed in gold, the loser's dimmed. */
export function FinalHands({
  round,
  match,
  role,
  solo,
}: {
  round: RoundRecord;
  match: MatchData;
  role: Role;
  solo: boolean;
}) {
  const t = useTranslations("Match");
  const tMoves = useTranslations("Moves");
  const winner = winnerSide(match);
  const player = role === "A" || role === "B";

  // my hand on the left when I play B
  const sides = (role === "B" ? ["B", "A"] : ["A", "B"]) as ("A" | "B")[];
  const label = (side: "A" | "B") => {
    if (player) return side === role ? t("you") : solo ? t("blockchain") : t("opponent");
    return side === "A" ? t("playerA") : solo ? t("blockchain") : t("playerB");
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex items-end justify-center gap-6 sm:gap-10">
        {sides.map((side, i) => {
          const move = side === "A" ? round.a : round.b;
          const won = winner === side;
          const lost = winner !== null && !won;
          const name = isMove(move) ? tMoves(MOVE_NAMES[move]) : t("history.invalidMove");
          return (
            <motion.div
              key={side}
              initial={{ opacity: 0, y: 12, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: won ? 1.05 : 1 }}
              transition={{ type: "spring", stiffness: 200, damping: 16, delay: 0.1 + i * 0.12 }}
              className="flex w-28 flex-col items-center gap-1.5 sm:w-32"
            >
              <span className={cn("flex h-6 items-center", !won && "invisible")}>
                <Crown className="size-6 fill-amber-400 text-amber-500" aria-hidden />
              </span>
              <span
                className={cn(
                  "block w-full rounded-[1.15rem] p-1",
                  won
                    ? "bg-linear-to-br from-amber-200 via-amber-400 to-yellow-600 shadow-[0_0_28px_-4px] shadow-amber-400/70"
                    : "bg-transparent",
                  lost && "opacity-45 grayscale",
                )}
              >
                {isMove(move) ? (
                  <HandImage move={move} alt={name} flip={i === 1} className="w-full" sizes="128px" />
                ) : (
                  <span className="flex aspect-square w-full items-center justify-center rounded-2xl bg-muted text-3xl">
                    ?
                  </span>
                )}
              </span>
              <span className={cn("text-sm font-medium", won && "text-amber-600 dark:text-amber-400")}>
                {label(side)}
              </span>
              <span className="text-xs text-muted-foreground">
                {name}
                {won && <span className="sr-only"> · {t("screens.finished.winner")}</span>}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
