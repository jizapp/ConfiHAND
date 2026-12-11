"use client";

import { useTranslations } from "next-intl";
import { zeroAddress, type Address } from "viem";

import { shortAddress } from "@/lib/format";

import { BlockchainAvatar } from "./BlockchainAvatar";

/** "You", "Blockchain" (address 0 in Solo) or a short address. */
export function PlayerName({ address, me }: { address: Address; me: Address | undefined }) {
  const t = useTranslations("Match");
  if (address === zeroAddress) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <BlockchainAvatar /> {t("blockchain")}
      </span>
    );
  }
  if (me && address.toLowerCase() === me.toLowerCase()) return <span className="font-medium">{t("you")}</span>;
  return (
    <span className="font-mono" title={address}>
      {shortAddress(address)}
    </span>
  );
}
