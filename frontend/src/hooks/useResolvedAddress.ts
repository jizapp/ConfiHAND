"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getAddress, isAddress, type Address } from "viem";

import { looksLikeEnsName, resolveEnsName } from "@/config/ens";

export type ResolvedAddress =
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "resolving" }
  | { status: "notFound" }
  | { status: "ok"; address: Address; ensName?: string };

/** Turns "0x…" or an ENS name (mainnet, debounced) into an address. */
export function useResolvedAddress(input: string): ResolvedAddress {
  const value = input.trim();
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), 400);
    return () => clearTimeout(id);
  }, [value]);

  const isEns = looksLikeEnsName(debounced);
  const ens = useQuery({
    queryKey: ["ens", debounced.toLowerCase()],
    queryFn: () => resolveEnsName(debounced),
    enabled: isEns,
    staleTime: 5 * 60_000,
    retry: false,
  });

  if (!value) return { status: "empty" };
  if (isAddress(value, { strict: false })) return { status: "ok", address: getAddress(value) };
  if (!looksLikeEnsName(value)) return { status: "invalid" };
  if (value !== debounced || ens.isLoading) return { status: "resolving" };
  if (ens.isError) return { status: "invalid" };
  if (!ens.data) return { status: "notFound" };
  return { status: "ok", address: ens.data, ensName: value };
}
