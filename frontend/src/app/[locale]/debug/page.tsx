import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import { env } from "@/config/env";
import type { Locale } from "@/i18n/routing";

import { DebugPanel } from "./DebugPanel";

// Developer page, English only (no translation on purpose). Rendered only when
// NEXT_PUBLIC_ENABLE_DEBUG=true, and never linked from the navigation.
export const metadata: Metadata = { title: "ConfiHAND debug", robots: { index: false, follow: false } };

export default async function DebugPage({ params }: PageProps<"/[locale]/debug">) {
  if (!env.enableDebug) notFound();
  const { locale } = await params;
  setRequestLocale(locale as Locale); // validated by the [locale] layout
  return <DebugPanel />;
}
