"use client";

import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Plus, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useChainTime } from "@/hooks/useChainTime";
import { useMyMatches } from "@/hooks/useMyMatches";
import { Link } from "@/i18n/navigation";
import { classifyMatch, TABS, type Classification, type MatchSummary, type Tab } from "@/lib/dashboard";

import { MatchCard } from "./MatchCard";

export function Dashboard() {
  const t = useTranslations("Dashboard");
  const { openConnectModal } = useConnectModal();
  const { now } = useChainTime();
  const { me, matches, isLoading, isError, refetch, discovered } = useMyMatches();
  const [tab, setTab] = useState<Tab>("toPlay");

  if (!me) {
    return (
      <EmptyCard text={t("connectPrompt")}>
        <Button onClick={openConnectModal}>{t("connect")}</Button>
      </EmptyCard>
    );
  }

  const groups: Record<Tab, { match: MatchSummary; info: Classification }[]> = {
    invitations: [],
    toPlay: [],
    upcoming: [],
    finished: [],
    cancelled: [],
  };
  if (now !== undefined) {
    for (const match of matches) {
      const info = classifyMatch(match, me, now);
      groups[info.tab].push({ match, info });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <div className="flex items-center gap-2">
          {/* phones: icon only (the label stays for screen readers) */}
          <Button
            variant="ghost"
            size="lg"
            onClick={refetch}
            aria-label={t("refresh")}
            title={t("refresh")}
            className="h-11 gap-2 px-3 text-base sm:px-4 [&_svg]:size-5"
          >
            <RefreshCw />
            <span className="hidden sm:inline">{t("refresh")}</span>
          </Button>
          <Button
            asChild
            size="lg"
            className="h-11 gap-2 bg-brand px-5 text-base font-semibold text-brand-foreground shadow-sm hover:bg-brand/90 [&_svg]:size-5"
          >
            <Link href="/create">
              <Plus /> {t("newMatch")}
            </Link>
          </Button>
        </div>
      </div>

      {isError && (
        <Alert variant="destructive">
          <AlertDescription>{t("loadError")}</AlertDescription>
        </Alert>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <div className="-mx-4 overflow-x-auto px-4">
          <TabsList>
            {TABS.map((key) => (
              <TabsTrigger key={key} value={key}>
                {t(`tabs.${key}`)}
                {groups[key].length > 0 && <span className="ml-1 text-xs opacity-70">{groups[key].length}</span>}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {TABS.map((key) => (
          <TabsContent key={key} value={key} className="mt-2 flex flex-col gap-3">
            {isLoading || now === undefined ? (
              <>
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-28 w-full" />
              </>
            ) : groups[key].length === 0 ? (
              <EmptyCard text={discovered === 0 ? t("noMatches") : t(`empty.${key}`)}>
                {discovered === 0 && (
                  <Button asChild>
                    <Link href="/create">{t("createFirst")}</Link>
                  </Button>
                )}
              </EmptyCard>
            ) : (
              groups[key].map(({ match, info }) => <MatchCard key={match.address} match={match} me={me} info={info} />)
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function EmptyCard({ text, children }: { text: string; children?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
        <p className="text-muted-foreground">{text}</p>
        {children}
      </CardContent>
    </Card>
  );
}
