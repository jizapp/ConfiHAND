"use client";

import { motion } from "framer-motion";
import { Check, Gamepad2, Ticket } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Address } from "viem";

import { AddressInput } from "@/components/AddressInput";
import { BlockchainAvatar } from "@/components/match/BlockchainAvatar";
import { HandImage } from "@/components/match/HandImage";
import type { Opponent } from "@/lib/createMatch";
import { shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

type AddressField = {
  input: string;
  onChange: (value: string) => void;
  onResolved: (address: Address | undefined) => void;
  error?: string;
};

/**
 * "Players" step of the create form, styled as a game lobby: two blocks face to face.
 * - Player 1: "I play" (shows me) or "Organize for others" (address of player 1)
 * - Player 2: "Vs a friend" (address of player 2) or "Vs Blockchain" (Solo)
 */
export function PlayersPicker({
  opponent,
  onOpponent,
  organize,
  onOrganize,
  me,
  playerA,
  playerB,
  notConnected,
}: {
  opponent: Opponent;
  onOpponent: (o: Opponent) => void;
  organize: boolean;
  onOrganize: (organize: boolean) => void;
  me: Address | undefined;
  playerA: AddressField;
  playerB: AddressField;
  /** shown in my block when I play but no wallet is connected */
  notConnected?: string;
}) {
  const t = useTranslations("Create");
  const tMoves = useTranslations("Moves");
  const solo = opponent === "blockchain";

  return (
    <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
      {/* Player 1 */}
      <PlayerBlock label={t("player1")}>
        <div role="radiogroup" aria-label={t("player1")} className="grid grid-cols-2 gap-2">
          <Choice
            selected={!organize}
            onSelect={() => onOrganize(false)}
            label={t("iPlay")}
            art={<IconArt icon={<Gamepad2 />} />}
          />
          <Choice
            selected={organize}
            onSelect={() => onOrganize(true)}
            label={t("iOrganize")}
            art={<IconArt icon={<Ticket />} />}
          />
        </div>
        <Content>
          {organize ? (
            <AddressInput
              large
              id="playerA"
              label={t("player1Address")}
              value={playerA.input}
              {...fieldProps(playerA)}
            />
          ) : (
            <Me me={me} notConnected={notConnected} />
          )}
        </Content>
      </PlayerBlock>

      <div className="flex items-center justify-center text-2xl font-black text-brand italic" aria-hidden>
        VS
      </div>

      {/* Player 2 */}
      <PlayerBlock label={t("player2")}>
        <div role="radiogroup" aria-label={t("player2")} className="grid grid-cols-2 gap-2">
          <Choice
            selected={solo}
            onSelect={() => onOpponent("blockchain")}
            label={t("opponentBlockchain")}
            art={<BlockchainAvatar className="size-10 rounded-xl" />}
          />
          <Choice
            selected={!solo}
            onSelect={() => onOpponent("friend")}
            label={t("opponentFriend")}
            art={<HandImage move={2} alt={tMoves("scissors")} flip className="w-10 rounded-xl" sizes="40px" />}
          />
        </div>
        <Content>
          {solo ? (
            <div className="flex items-center gap-3">
              <BlockchainAvatar className="size-10 rounded-xl" />
              <span className="text-lg font-semibold">{t("blockchainName")}</span>
            </div>
          ) : (
            <AddressInput
              large
              id="playerB"
              label={organize ? t("player2Address") : t("friendAddress")}
              value={playerB.input}
              {...fieldProps(playerB)}
            />
          )}
        </Content>
        {solo && <p className="text-xs text-muted-foreground">{t("soloHelp")}</p>}
      </PlayerBlock>
    </div>
  );
}

function fieldProps(f: AddressField) {
  return { onChange: f.onChange, onResolved: f.onResolved, error: f.error };
}

function PlayerBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-muted/30 p-4">
      <div className="text-lg font-extrabold tracking-wide text-brand uppercase">{label}</div>
      {children}
    </div>
  );
}

/** Where the chosen player shows: me, an address field, or the blockchain. */
function Content({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-16 flex-col justify-center rounded-xl bg-background p-3">{children}</div>;
}

function Choice({
  selected,
  onSelect,
  label,
  art,
}: {
  selected: boolean;
  onSelect: () => void;
  label: string;
  art: React.ReactNode;
}) {
  return (
    <motion.button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      whileTap={{ scale: 0.96 }}
      animate={{ scale: selected ? 1 : 0.97 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
      className={cn(
        "relative flex flex-col items-center gap-2 rounded-xl border-2 px-2 py-3 text-center text-sm font-semibold transition-colors",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        selected
          ? "border-brand bg-brand/10 shadow-md shadow-brand/20"
          : "border-border bg-background opacity-70 hover:border-brand/50 hover:opacity-100",
      )}
    >
      {selected && (
        <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-brand text-brand-foreground">
          <Check className="size-3.5" />
        </span>
      )}
      <span aria-hidden>{art}</span>
      <span className="leading-tight">{label}</span>
    </motion.button>
  );
}

function IconArt({ icon }: { icon: React.ReactNode }) {
  return (
    <span className="flex size-10 items-center justify-center rounded-xl bg-brand text-brand-foreground [&_svg]:size-5">
      {icon}
    </span>
  );
}

function Me({ me, notConnected }: { me: Address | undefined; notConnected?: string }) {
  const t = useTranslations("Create");
  return (
    <div className="flex flex-col">
      <span className="text-lg font-semibold">{t("me")}</span>
      {me ? (
        <span className="font-mono text-base text-muted-foreground" title={me}>
          {shortAddress(me)}
        </span>
      ) : (
        notConnected && <span className="text-xs text-destructive">{notConnected}</span>
      )}
    </div>
  );
}
