"use client";

import { useTranslations } from "next-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Mode } from "@/config/contracts";
import { useFormat } from "@/hooks/useFormat";
import type { CreateMatchArgs, FactoryParams } from "@/lib/createMatch";

/** Live summary of what will be sent (spec §9). */
export function CreateSummary({ args, factory }: { args: CreateMatchArgs; factory: FactoryParams }) {
  const t = useTranslations("Create.summary");
  const fmt = useFormat();
  const friction = args.mode === Mode.Friction;

  return (
    <Card className="h-fit lg:sticky lg:top-6">
      <CardHeader>
        <CardTitle className="text-base">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm">
        <Row label={t("opponent")} value={args.solo ? t("blockchain") : t("friend")} />
        <Row label={t("mode")} value={friction ? t("friction") : t("enjoy")} />
        <Row label={t("winsNeeded")} value={t("firstTo", { wins: args.winsNeeded })} />
        {!args.solo && <Row label={t("moveTimeout")} value={fmt.duration(args.moveTimeout)} />}
        <Row label={t("acceptTimeout")} value={fmt.duration(args.acceptTimeout)} />
        <Row label={t("start")} value={fmt.dateTime(args.start)} />
        <Row label={t("end")} value={fmt.dateTime(args.end)} />
        <Separator className="my-1" />
        <Row label={t("creationFee")} value={fmt.eth(factory.creationFee)} />
        {friction && <Row label={t("seed")} value={fmt.eth(args.seed)} />}
        {friction && <Row label={t("sponsorshipFee")} value={fmt.percentFromBps(factory.frictionFeeBps)} />}
        <Separator className="my-1" />
        <Row label={t("total")} value={fmt.eth(args.value)} strong />
        <p className="text-xs text-muted-foreground">{t("startNote")}</p>
      </CardContent>
    </Card>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "text-right font-semibold" : "text-right"}>{value}</span>
    </div>
  );
}
