import { useTranslations } from "next-intl";

export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="border-t">
      <div className="mx-auto w-full max-w-5xl px-4 py-4 text-center text-xs text-muted-foreground">{t("testnet")}</div>
    </footer>
  );
}
