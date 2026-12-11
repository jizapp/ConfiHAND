"use client";

import { Check, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import type { Address } from "viem";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResolvedAddress } from "@/hooks/useResolvedAddress";
import { shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** called with the resolved address, or undefined while missing / invalid / resolving */
  onResolved: (address: Address | undefined) => void;
  /** error from the form validation (already translated) */
  error?: string;
  /** bigger, framed field (create form player blocks) */
  large?: boolean;
};

/** Address or ENS name (resolved on Ethereum mainnet). */
export function AddressInput({ id, label, value, onChange, onResolved, error, large }: Props) {
  const t = useTranslations("AddressInput");
  const resolved = useResolvedAddress(value);
  const address = resolved.status === "ok" ? resolved.address : undefined;

  useEffect(() => {
    onResolved(address);
  }, [address, onResolved]);

  let hint: React.ReactNode = null;
  if (resolved.status === "resolving") {
    hint = (
      <span className="flex items-center gap-1 text-muted-foreground">
        <Loader2 className="size-3 animate-spin" /> {t("resolving")}
      </span>
    );
  } else if (resolved.status === "ok" && resolved.ensName) {
    hint = (
      <span className="flex items-center gap-1 text-muted-foreground">
        <Check className="size-3 text-green-600" /> {shortAddress(resolved.address)}
      </span>
    );
  } else if (resolved.status === "invalid") {
    hint = <span className="text-destructive">{t("invalid")}</span>;
  } else if (resolved.status === "notFound") {
    hint = <span className="text-destructive">{t("notFound")}</span>;
  } else if (error) {
    hint = <span className="text-destructive">{error}</span>;
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className={cn(large && "text-sm font-semibold")}>
        {label}
      </Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("placeholder")}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          large &&
            "h-11 border-2 border-brand/40 bg-background px-3 font-mono text-base shadow-sm focus-visible:border-brand focus-visible:ring-brand/30",
        )}
        aria-invalid={resolved.status === "invalid" || resolved.status === "notFound" || !!error}
      />
      <div className="min-h-4 text-xs">{hint}</div>
    </div>
  );
}
