"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Address } from "viem";

import { TxButton } from "@/components/TxButton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormat } from "@/hooks/useFormat";
import type { MatchData } from "@/lib/deriveView";
import { parseEthInput } from "@/lib/format";
import type { Sponsor } from "@/lib/matchLogs";

import { PlayerName } from "./PlayerName";

/** Friction prize pool: total, sponsors (from Funded logs) and the Fund form (minimum from the contract). */
export function SponsorPanel({
  match,
  sponsors,
  canFund,
  me,
  onFund,
  pending,
}: {
  match: MatchData;
  sponsors: Sponsor[];
  canFund: boolean;
  me: Address | undefined;
  onFund: (wei: bigint) => Promise<unknown>;
  pending: boolean;
}) {
  const t = useTranslations("Match.sponsors");
  const fmt = useFormat();
  const [input, setInput] = useState("");
  const amount = parseEthInput(input);
  const full = match.sponsorCount >= match.maxSponsors && match.myContribution === 0n;
  const tooSmall = amount !== null && amount > 0n && amount < match.minContribution;
  const invalid = input !== "" && (amount === null || amount === 0n);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
        <CardDescription>{t("help", { fee: fmt.percentFromBps(match.feeBps) })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between">
          <span className="text-muted-foreground">{t("pool")}</span>
          <span className="text-xl font-semibold">{fmt.eth(match.pool)}</span>
        </div>
        <div className="text-sm text-muted-foreground">
          {t("count", { count: match.sponsorCount, max: match.maxSponsors })}
        </div>
        {sponsors.length > 0 && (
          <ul className="flex flex-col gap-1 text-sm">
            {sponsors.map((s) => (
              <li key={s.address} className="flex justify-between gap-2">
                <PlayerName address={s.address} me={me} />
                <span className="tabular-nums">{fmt.eth(s.amount)}</span>
              </li>
            ))}
          </ul>
        )}

        {canFund && (
          <form
            className="flex flex-col gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (amount && !tooSmall) {
                await onFund(amount);
                setInput("");
              }
            }}
          >
            <Label htmlFor="fund">{t("amount")}</Label>
            <Input
              id="fund"
              inputMode="decimal"
              placeholder={fmt.eth(match.minContribution).replace(/\s*ETH$/, "")}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-invalid={tooSmall || invalid}
              disabled={full}
            />
            <p className="text-xs text-muted-foreground">{t("min", { min: fmt.eth(match.minContribution) })}</p>
            {tooSmall && (
              <p className="text-xs text-destructive">{t("tooSmall", { min: fmt.eth(match.minContribution) })}</p>
            )}
            {full && <p className="text-xs text-destructive">{t("full", { max: match.maxSponsors })}</p>}
            <TxButton type="submit" pending={pending} disabled={!amount || tooSmall || full}>
              {t("fund")}
            </TxButton>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
