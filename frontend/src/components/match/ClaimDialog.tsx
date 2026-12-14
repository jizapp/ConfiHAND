"use client";

import { Coins, Loader2, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { TxButton } from "@/components/TxButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCcwethMetadata, useConfidentialClaimSupport } from "@/hooks/useCcweth";
import { useFormat } from "@/hooks/useFormat";
import type { useMatchActions } from "@/hooks/useMatchActions";
import { Link } from "@/i18n/navigation";
import { claimSplit, WRAP_RATE } from "@/lib/claim";
import type { MatchData } from "@/lib/deriveView";

type Props = {
  match: Pick<MatchData, "address" | "pool" | "feeBps">;
  actions: ReturnType<typeof useMatchActions>;
  primary: boolean;
};

/**
 * "Claim rewards" opens a choice: the prize in ETH (claimRewards) or as the confidential token
 * (claimRewardsConfidential, v2 matches only). Same fee and same winner share both ways.
 */
export function ClaimDialog({ match, actions, primary }: Props) {
  const t = useTranslations("Match");
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"eth" | "confidential" | null>(null);

  // read only once the dialog is open: one call per match, the result never changes
  const support = useConfidentialClaimSupport(match.address, open);
  const token = useCcwethMetadata();
  const split = claimSplit(match.pool, match.feeBps, token?.rate ?? WRAP_RATE);
  const tokenAmount = token ? fmt.token(split.wrapped / token.rate, token.decimals, token.symbol) : "";

  async function claim(kind: "eth" | "confidential") {
    setBusy(kind);
    const result = kind === "eth" ? await actions.send("claimRewards") : await actions.claimConfidential();
    setBusy(null);
    if (result.ok) setOpen(false);
  }

  return (
    <>
      <TxButton variant={primary ? "default" : "outline"} onClick={() => setOpen(true)}>
        {t("actions.claimRewardsAmount", { amount: fmt.eth(split.net) })}
      </TxButton>
      <Dialog open={open} onOpenChange={(o) => !actions.isPending && setOpen(o)}>
        <DialogContent closeLabel={t("claim.close")}>
          <DialogHeader>
            <DialogTitle>{t("claim.title")}</DialogTitle>
            <DialogDescription>{t("claim.description")}</DialogDescription>
          </DialogHeader>

          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-md border p-3 text-sm">
            <dt className="text-muted-foreground">{t("claim.pool")}</dt>
            <dd className="text-right tabular-nums">{fmt.eth(split.pool)}</dd>
            <dt className="text-muted-foreground">{t("claim.fee", { fee: fmt.percentFromBps(match.feeBps) })}</dt>
            <dd className="text-right tabular-nums">− {fmt.eth(split.fee)}</dd>
            <dt className="font-medium">{t("claim.share")}</dt>
            <dd className="text-right font-medium tabular-nums">{fmt.eth(split.net)}</dd>
          </dl>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="gap-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Coins className="size-4" />
                  {t("claim.eth.title")}
                </CardTitle>
                <CardDescription>{t("claim.eth.body", { amount: fmt.eth(split.net) })}</CardDescription>
              </CardHeader>
              <CardContent className="mt-auto">
                <TxButton
                  className="w-full"
                  variant="outline"
                  pending={busy === "eth"}
                  disabled={actions.isPending}
                  onClick={() => void claim("eth")}
                >
                  {t("claim.eth.button")}
                </TxButton>
              </CardContent>
            </Card>

            <Card className="gap-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="size-4" />
                  {token
                    ? t("claim.confidential.title", { symbol: token.symbol })
                    : t("claim.confidential.titleGeneric")}
                </CardTitle>
                {support === true && token && (
                  <CardDescription className="flex flex-col gap-2">
                    <span>{t("claim.confidential.body", { amount: tokenAmount, name: token.name })}</span>
                    <span>{t("claim.confidential.publicNote")}</span>
                    {split.dust > 0n && <span>{t("claim.confidential.dust", { amount: fmt.eth(split.dust) })}</span>}
                  </CardDescription>
                )}
                {support === false && (
                  <CardDescription className="flex flex-col gap-2">
                    <span>{t("claim.confidential.unavailable", { symbol: token?.symbol ?? "" })}</span>
                    <Button asChild variant="link" className="h-auto self-start p-0">
                      <Link href="/wallet">{t("claim.confidential.openWallet")}</Link>
                    </Button>
                  </CardDescription>
                )}
                {(support === undefined || (support && !token)) && (
                  <CardDescription className="flex items-center gap-2">
                    <Loader2 className="size-4 animate-spin" />
                    {t("claim.confidential.checking")}
                  </CardDescription>
                )}
              </CardHeader>
              {support === true && token && (
                <CardContent className="mt-auto">
                  <TxButton
                    className="w-full"
                    pending={busy === "confidential"}
                    disabled={actions.isPending}
                    onClick={() => void claim("confidential")}
                  >
                    {t("claim.confidential.button", { symbol: token.symbol })}
                  </TxButton>
                </CardContent>
              )}
            </Card>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
