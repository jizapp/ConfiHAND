import { LockKeyhole } from "lucide-react";
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";

import { HowItWorks } from "@/components/landing/HowItWorks";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

export default function LandingPage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale); // validated by the [locale] layout
  const t = useTranslations("Landing");

  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-6 py-16 text-center">
      <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">
        {t.rich("slogan", {
          br: () => <br />,
          accent: (chunks) => <span className="text-amber-500 dark:text-amber-400">{chunks}</span>,
        })}
      </h1>
      {/* the slogan ends with "…onchain with", the logo completes it */}
      <Logo className="-mt-3 h-12 sm:h-16" sizes="(min-width: 640px) 350px, 260px" />
      {/* the name's origin: Confi(dential) HAND */}
      <p className="-mt-1 inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/5 px-4 py-1.5 text-base font-medium text-muted-foreground shadow-sm sm:text-lg">
        <LockKeyhole className="size-4 shrink-0 text-brand sm:size-5" aria-hidden />
        <span>
          {t.rich("tagline", {
            confi: (chunks) => <span className="font-bold text-foreground">{chunks}</span>,
            k: (chunks) => <span className="font-bold text-brand">{chunks}</span>,
          })}
        </span>
      </p>
      <p className="max-w-xl text-lg text-muted-foreground">{t("intro")}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button asChild size="lg">
          <Link href={{ pathname: "/create", query: { opponent: "friend" } }}>{t("playFriend")}</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href={{ pathname: "/create", query: { opponent: "blockchain" } }}>{t("playBlockchain")}</Link>
        </Button>
      </div>
      <HowItWorks />
    </section>
  );
}
