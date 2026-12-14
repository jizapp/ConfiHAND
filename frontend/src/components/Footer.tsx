import { useTranslations } from "next-intl";

import { AnalyticsSettingsLink } from "@/components/Analytics";

export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="border-t">
      <div className="mx-auto w-full max-w-5xl space-y-3 px-4 py-4 text-center text-sm text-muted-foreground">
        <p>{t("testnet")}</p>
        <p role="note" className="font-semibold text-foreground">
          {t("disclaimer")}
        </p>
        <AnalyticsSettingsLink />
      </div>
    </footer>
  );
}
