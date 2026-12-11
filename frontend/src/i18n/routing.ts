import { defineRouting } from "next-intl/routing";

// "/" = English (default, no prefix), "/fr/..." = French
export const routing = defineRouting({
  locales: ["en", "fr"],
  defaultLocale: "en",
  localePrefix: "as-needed",
});

export type Locale = (typeof routing.locales)[number];
