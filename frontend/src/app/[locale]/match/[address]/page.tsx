import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getAddress, isAddress } from "viem";

import { MatchView } from "@/components/match/MatchView";
import type { Locale } from "@/i18n/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/match/[address]">) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Match" });
  return { title: `${t("title")} · ConfiHAND` };
}

export default async function MatchPage({ params }: PageProps<"/[locale]/match/[address]">) {
  const { locale, address } = await params;
  setRequestLocale(locale as Locale); // validated by the [locale] layout
  if (!isAddress(address, { strict: false })) notFound();
  return <MatchView address={getAddress(address)} />;
}
