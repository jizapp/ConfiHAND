"use client";

import { GoogleAnalytics } from "@next/third-parties/google";
import { Cookie } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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

/**
 * Centered modal popup. Refusing is as easy as accepting: same-size buttons, and closing it
 * (X or Escape) counts as a refusal. A click outside doesn't close it, so it can't be missed.
 */
function ConsentBanner() {
  const t = useTranslations("Analytics");
  return (
    <Dialog open onOpenChange={(open) => !open && writeConsent("denied")}>
      <DialogContent
        closeLabel={t("refuse")}
        className="sm:max-w-md"
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Cookie className="size-5 text-primary" aria-hidden />
            {t("title")}
          </DialogTitle>
          <DialogDescription className="pt-2 leading-relaxed">{t("message")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={() => writeConsent("denied")}>
            {t("refuse")}
          </Button>
          <Button onClick={() => writeConsent("granted")}>{t("accept")}</Button>
        </div>
      </DialogContent>
    </Dialog>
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
