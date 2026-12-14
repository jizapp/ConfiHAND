"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useTranslations } from "next-intl";

import { Link } from "@/i18n/navigation";

import { LocaleSwitcher } from "./LocaleSwitcher";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

export function Header() {
  const t = useTranslations("Header");

  return (
    <header className="border-b">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-4 px-4">
        <Link href="/" aria-label={t("home")} className="shrink-0">
          <Logo className="h-8 sm:h-9" />
        </Link>
        <nav className="hidden items-center gap-4 text-sm sm:flex lg:gap-8 lg:text-lg">
          <Link href="/create" className="whitespace-nowrap text-muted-foreground hover:text-foreground">
            {t("newMatch")}
          </Link>
          <Link href="/dashboard" className="whitespace-nowrap text-muted-foreground hover:text-foreground">
            {t("myMatches")}
          </Link>
          <Link href="/wallet" className="whitespace-nowrap text-muted-foreground hover:text-foreground">
            {t("wallet")}
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LocaleSwitcher />
          <ThemeToggle />
          <ConnectButton
            chainStatus="icon"
            accountStatus={{ smallScreen: "avatar", largeScreen: "full" }}
            showBalance={false}
          />
        </div>
      </div>
      {/* mobile nav */}
      <nav className="flex gap-4 border-t px-4 py-2 text-sm sm:hidden">
        <Link href="/create" className="whitespace-nowrap text-muted-foreground hover:text-foreground">
          {t("newMatch")}
        </Link>
        <Link href="/dashboard" className="whitespace-nowrap text-muted-foreground hover:text-foreground">
          {t("myMatches")}
        </Link>
        <Link href="/wallet" className="whitespace-nowrap text-muted-foreground hover:text-foreground">
          {t("wallet")}
        </Link>
      </nav>
    </header>
  );
}
