"use client";

import { GoogleAnalytics } from "@next/third-parties/google";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { env } from "@/config/env";
import {
  type AnalyticsConsent,
  disableAnalytics,
  readConsent,
  subscribeConsent,
  writeConsent,
} from "@/lib/analyticsConsent";

const SERVER = "server" as const; // before hydration: render nothing, so the banner never flashes

function useConsent(): AnalyticsConsent | null | typeof SERVER {
  return useSyncExternalStore(
    subscribeConsent,
    () => readConsent(localStorage),
    () => SERVER,
  );
}

/**
 * Google Analytics 4 with opt-in consent. Renders nothing when NEXT_PUBLIC_GA_ID is empty.
 * gtag.js is requested only after "Accept"; page changes are tracked by GA4's enhanced measurement.
 */
export function Analytics() {
  const gaId = env.gaId;
  const consent = useConsent();

  // consent withdrawn on an open page: stop sending and delete the GA cookies
  useEffect(() => {
    if (gaId && consent === "denied") disableAnalytics(gaId);
    if (gaId && consent === "granted") {
      delete (window as unknown as Record<string, unknown>)[`ga-disable-${gaId}`];
    }
  }, [gaId, consent]);

  if (!gaId || consent === SERVER) return null;
  if (consent === "granted") return <GoogleAnalytics gaId={gaId} />;
  if (consent === "denied") return null;
  return <ConsentBanner />;
}

function ConsentBanner() {
  const t = useTranslations("Analytics");
  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={t("title")}
      className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 shadow-lg backdrop-blur"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-3 text-sm sm:flex-row sm:items-center">
        <p className="flex-1 text-muted-foreground">{t("message")}</p>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" onClick={() => writeConsent("denied")}>
            {t("refuse")}
          </Button>
          <Button size="sm" onClick={() => writeConsent("granted")}>
            {t("accept")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Footer link that shows the banner again, so the choice can be changed at any time. */
export function AnalyticsSettingsLink() {
  const t = useTranslations("Analytics");
  if (!env.gaId) return null;
  return (
    <button
      type="button"
      className="underline underline-offset-4 hover:text-foreground"
      onClick={() => writeConsent(null)}
    >
      {t("settings")}
    </button>
  );
}
