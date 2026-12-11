import { getTranslations, setRequestLocale } from "next-intl/server";

import { Dashboard } from "@/components/dashboard/Dashboard";
import type { Locale } from "@/i18n/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/dashboard">) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Dashboard" });
  return { title: `${t("title")} · ConfiHAND` };
}

export default async function DashboardPage({ params }: PageProps<"/[locale]/dashboard">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale); // validated by the [locale] layout
  return <Dashboard />;
}
