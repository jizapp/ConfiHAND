import { getTranslations, setRequestLocale } from "next-intl/server";

import { WalletView } from "@/components/wallet/WalletView";
import type { Locale } from "@/i18n/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/wallet">) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Wallet" });
  return { title: `${t("title")} · ConfiHAND` };
}

export default async function WalletPage({ params }: PageProps<"/[locale]/wallet">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale); // validated by the [locale] layout
  return <WalletView />;
}
