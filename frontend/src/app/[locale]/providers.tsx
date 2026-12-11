"use client";

import "@rainbow-me/rainbowkit/styles.css";

import { RainbowKitProvider, darkTheme, lightTheme, type Locale as RkLocale } from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { useLocale } from "next-intl";
import { ThemeProvider, useTheme } from "next-themes";
import { useState, type ReactNode } from "react";
import { WagmiProvider } from "wagmi";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { appChain, wagmiConfig } from "@/config/wagmi";
import { createZamaConfig } from "@/config/zama";
import { ChainTimeProvider } from "@/hooks/useChainTime";
import type { Locale } from "@/i18n/routing";

const rainbowLocales: Record<Locale, RkLocale> = { en: "en-US", fr: "fr-FR" };

// Order (spec §5): WagmiProvider > QueryClientProvider > RainbowKitProvider > ZamaProvider.
// ThemeProvider sits outside so RainbowKit can follow the light/dark theme.
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <Web3Providers>{children}</Web3Providers>
    </ThemeProvider>
  );
}

function Web3Providers({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const { resolvedTheme } = useTheme();
  const [queryClient] = useState(() => new QueryClient());
  // One Zama config per mount, built in a client component (Zama Next.js SSR guide).
  // The SDK starts lazily: WASM and worker load on the first encrypt / decrypt.
  const [zamaConfig] = useState(() => createZamaConfig(wagmiConfig));

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider
          initialChain={appChain}
          locale={rainbowLocales[locale]}
          theme={resolvedTheme === "dark" ? darkTheme() : lightTheme()}
        >
          <ZamaProvider config={zamaConfig}>
            <ChainTimeProvider>
              <TooltipProvider>
                {children}
                <Toaster richColors closeButton />
              </TooltipProvider>
            </ChainTimeProvider>
          </ZamaProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
