"use client";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Role } from "@/lib/deriveView";
import type { RoundRecord } from "@/lib/matchLogs";
import { roundOutcomeKey } from "@/lib/matchTexts";
import { isMove, MOVE_NAMES } from "@/lib/moves";

import { HandImage } from "./HandImage";

/** Past rounds, newest first: both moves and the result (from MovesRevealed + RoundResolved). */
export function RoundHistory({ rounds, role, solo }: { rounds: RoundRecord[]; role: Role; solo: boolean }) {
  const t = useTranslations("Match");
  const tMoves = useTranslations("Moves");
  if (rounds.length === 0) return null;

  const resultText = (r: RoundRecord) => t(`history.${roundOutcomeKey(r.result, role, solo)}`);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("history.title")}</CardTitle>
      </CardHeader>
      <CardContent>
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
              <div className="flex items-center gap-2">
                <Hand value={r.a} label={isMove(r.a) ? tMoves(MOVE_NAMES[r.a]) : t("history.invalidMove")} />
                <span className="text-xs text-muted-foreground">{t("vs")}</span>
                <Hand value={r.b} label={isMove(r.b) ? tMoves(MOVE_NAMES[r.b]) : t("history.invalidMove")} flip />
                <span className="ml-auto text-right font-medium">{resultText(r)}</span>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

function Hand({ value, label, flip }: { value: number; label: string; flip?: boolean }) {
  return isMove(value) ? (
    <HandImage move={value} alt={label} flip={flip} className="w-9 rounded-lg" sizes="36px" />
  ) : (
    <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-xs">?</span>
  );
}
