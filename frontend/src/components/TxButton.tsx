"use client";

import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { useAccount, useSwitchChain } from "wagmi";

import { Button } from "@/components/ui/button";
import { appChain } from "@/config/wagmi";

type Props = ComponentProps<typeof Button> & { pending?: boolean };

/**
 * Button for any write: "Connect wallet" when disconnected, "Switch to Sepolia" on the wrong
 * network, a spinner while the transaction is pending, otherwise the given label.
 */
export function TxButton({ pending, disabled, children, onClick, ...props }: Props) {
  const t = useTranslations("Tx");
  const tNet = useTranslations("Network");
  const { isConnected, chainId } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { switchChain, isPending: switching } = useSwitchChain();

  if (!isConnected) {
    return (
      <Button {...props} type="button" onClick={openConnectModal}>
        {t("connect")}
      </Button>
    );
  }
  if (chainId !== appChain.id) {
    return (
      <Button {...props} type="button" disabled={switching} onClick={() => switchChain({ chainId: appChain.id })}>
        {switching ? tNet("switching") : tNet("switch")}
      </Button>
    );
  }
  return (
    <Button {...props} disabled={disabled || pending} onClick={onClick}>
      {pending && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}
