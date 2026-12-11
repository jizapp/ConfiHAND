import { getTranslations, setRequestLocale } from "next-intl/server";

import { CreateMatchForm } from "@/components/create/CreateMatchForm";
import type { Locale } from "@/i18n/routing";

export async function generateMetadata({ params }: PageProps<"/[locale]/create">) {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Create" });
  return { title: `${t("title")} · ConfiHAND` };
}

export default async function CreatePage({ params, searchParams }: PageProps<"/[locale]/create">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale); // validated by the [locale] layout
  const { opponent } = await searchParams;
  const t = await getTranslations("Create");

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      {/* Player 2 defaults to the blockchain (Solo); ?opponent=friend opens on a friend */}
      <CreateMatchForm initialOpponent={opponent === "friend" ? "friend" : "blockchain"} />
    </div>
  );
}
