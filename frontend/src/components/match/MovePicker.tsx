"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { TxButton } from "@/components/TxButton";
import { MOVE_NAMES, MOVES, type Move } from "@/lib/moves";
import { cn } from "@/lib/utils";

import { HandImage } from "./HandImage";

/** Three large cards (Rock, Paper, Scissors); the move is encrypted and sent on confirm. */
export function MovePicker({
  onSubmit,
  disabled,
  pending,
  pendingLabel,
}: {
  onSubmit: (move: Move) => void;
  disabled?: boolean;
  pending?: boolean;
  pendingLabel?: string;
}) {
  const t = useTranslations("Moves");
  const tm = useTranslations("Match");
  const [selected, setSelected] = useState<Move | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label={tm("pickMove")} className="grid grid-cols-3 gap-3">
        {MOVES.map((move) => (
          <button
            key={move}
            type="button"
            role="radio"
            aria-checked={selected === move}
            disabled={disabled || pending}
            onClick={() => setSelected(move)}
            className={cn(
              "flex flex-col items-center gap-2 rounded-2xl border-2 border-transparent p-1 transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50",
              selected === move ? "scale-[1.03] border-brand" : "hover:border-muted-foreground/30",
            )}
          >
            <HandImage move={move} alt="" className="w-full" sizes="(max-width: 640px) 30vw, 180px" />
            <span className="text-sm font-medium">{t(MOVE_NAMES[move])}</span>
          </button>
        ))}
      </div>
      <TxButton
        size="lg"
        disabled={selected === null || disabled}
        pending={pending}
        onClick={() => selected !== null && onSubmit(selected)}
      >
        {pending
          ? pendingLabel
          : selected === null
            ? tm("chooseMove")
            : tm("playMove", { move: t(MOVE_NAMES[selected]) })}
      </TxButton>
      <p className="text-center text-xs text-muted-foreground">{tm("encryptedNote")}</p>
    </div>
  );
}
