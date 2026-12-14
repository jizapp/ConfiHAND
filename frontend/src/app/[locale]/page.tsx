import { ChevronDown, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";

import { FloatingHands } from "@/components/landing/FloatingHands";
import { HeroScrollSnap } from "@/components/landing/HeroScrollSnap";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { Logo } from "@/components/Logo";
import { BlockchainAvatar } from "@/components/match/BlockchainAvatar";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/** The two calls to action: bigger than a regular button, with an icon and a small lift on hover. */
const HERO_BUTTON =
  "h-12 gap-2.5 rounded-xl px-7 text-base font-semibold transition-transform hover:-translate-y-0.5 sm:h-14 sm:px-8 sm:text-lg [&_svg:not([class*='size-'])]:size-5";

export default function LandingPage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  setRequestLocale(locale as Locale); // validated by the [locale] layout
  const t = useTranslations("Landing");

  return (
    <section className="flex flex-1 flex-col items-center gap-6 pb-16 text-center">
      {/* hero: fills the first screen (viewport minus the 4rem header and its border, minus main's 2rem top
          padding); "How it works" starts below the fold */}
      <div
        id="hero"
        className="relative isolate flex min-h-[calc(100svh-6rem-1px)] w-full flex-col items-center justify-center gap-6 pb-14"
      >
        <FloatingHands />
        <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">
          {t.rich("slogan", {
            br: () => <br />,
            accent: (chunks) => <span className="text-amber-500 dark:text-amber-400">{chunks}</span>,
          })}
        </h1>
        {/* the slogan ends with "…onchain with", the logo completes it */}
        <Logo className="-mt-3 h-12 sm:h-16" sizes="(min-width: 640px) 350px, 260px" />
        {/* the name's origin: Confi(dential) HAND */}
        <p className="-mt-4 text-sm font-medium tracking-[0.25em] text-muted-foreground uppercase sm:text-base">
          {t.rich("tagline", {
            confi: (chunks) => <span className="font-bold text-foreground">{chunks}</span>,
            k: (chunks) => <span className="font-bold text-brand">{chunks}</span>,
          })}
        </p>
        <p className="mt-10 max-w-xl text-lg text-muted-foreground">{t("intro")}</p>
        <div className="flex flex-col gap-4 sm:flex-row">
          <Button asChild size="lg" className={cn(HERO_BUTTON, "shadow-lg shadow-primary/25")}>
            <Link href={{ pathname: "/create", query: { opponent: "friend" } }}>
              <Users aria-hidden />
              {t("playFriend")}
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className={cn(HERO_BUTTON, "border-2 border-brand/40")}>
            <Link href={{ pathname: "/create", query: { opponent: "blockchain" } }}>
              <BlockchainAvatar className="size-6 -translate-y-0.5 bg-transparent text-current sm:size-7 [&>svg]:size-full" />
              {t("playBlockchain")}
            </Link>
          </Button>
        </div>
        {/* scroll hint */}
        <ChevronDown
          className="absolute bottom-2 left-1/2 size-7 -translate-x-1/2 animate-bounce text-muted-foreground"
          aria-hidden
        />
      </div>
      <HowItWorks />
      {/* first scroll down from the hero glides to the rules */}
      <HeroScrollSnap heroId="hero" targetId="rules" />
    </section>
  );
}
