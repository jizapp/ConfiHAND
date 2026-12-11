"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/deriveView";
import type { RoundRecord } from "@/lib/matchLogs";
import { roundOutcomeKey } from "@/lib/matchTexts";
import { isMove, MOVE_NAMES } from "@/lib/moves";

import { HandImage } from "./HandImage";

/** Reveal animation of a round just resolved: both hands come in, then the result. */
export function RoundResult({
  round,
  role,
  solo,
  onClose,
}: {
  round: RoundRecord | null;
  role: Role;
  solo: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("Match");
  const tMoves = useTranslations("Moves");

  // my hand on the left when I play B
  const mineFirst = role !== "B";
  const left = round ? (mineFirst ? round.a : round.b) : 0;
  const right = round ? (mineFirst ? round.b : round.a) : 0;

  const player = role === "A" || role === "B";
  const text = round ? t(`result.${roundOutcomeKey(round.result, role, solo)}`) : "";
  const labels = [player ? t("you") : t("playerA"), solo ? t("blockchain") : player ? t("opponent") : t("playerB")];

  return (
    <AnimatePresence>
      {round && (
        <motion.div
          key={round.round}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="relative overflow-hidden rounded-xl border bg-card p-4"
          role="status"
          aria-live="polite"
        >
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-2 right-2"
            aria-label={t("close")}
            onClick={onClose}
          >
            <X />
          </Button>
          <p className="mb-3 text-center text-sm text-muted-foreground">{t("history.round", { round: round.round })}</p>
          <div className="flex items-center justify-center gap-4 sm:gap-10">
            {[left, right].map((move, i) => (
              <motion.div
                key={i}
                initial={{ x: i === 0 ? -80 : 80, opacity: 0, rotate: i === 0 ? -20 : 20 }}
                animate={{ x: 0, opacity: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 180, damping: 14, delay: 0.15 + i * 0.15 }}
                className="flex w-28 flex-col items-center gap-1 sm:w-36"
              >
                {isMove(move) ? (
                  <HandImage move={move} alt={tMoves(MOVE_NAMES[move])} flip={i === 1} className="w-full" />
                ) : (
                  <span className="flex aspect-square w-full items-center justify-center rounded-2xl bg-muted text-3xl">
                    ?
                  </span>
                )}
                <span className="text-xs text-muted-foreground">{labels[i]}</span>
              </motion.div>
            ))}
          </div>
          {solo && isMove(round.b) && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="mt-3 text-center text-sm text-muted-foreground"
            >
              {t("result.blockchainPlayed", { move: tMoves(MOVE_NAMES[round.b]) })}
            </motion.p>
          )}
          <motion.p
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.7, type: "spring", stiffness: 200 }}
            className="mt-4 text-center text-2xl font-bold"
          >
            {text}
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
