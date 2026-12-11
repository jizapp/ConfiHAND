"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAccount, useSwitchChain } from "wagmi";

import { Button } from "@/components/ui/button";
import { appChain } from "@/config/wagmi";

// Shown only when a wallet is connected on another chain than Sepolia
export function WrongNetworkBanner() {
  const t = useTranslations("Network");
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  if (!isConnected || chainId === appChain.id) return null;

  return (
    <div role="alert" className="border-b border-destructive/30 bg-destructive/10">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 px-4 py-2 text-sm">
        <TriangleAlert className="size-4 shrink-0 text-destructive" />
        <span className="flex-1">{t("wrong")}</span>
        <Button
          size="sm"
          variant="destructive"
          disabled={isPending}
          onClick={() => switchChain({ chainId: appChain.id })}
        >
          {isPending ? t("switching") : t("switch")}
        </Button>
      </div>
    </div>
  );
}
