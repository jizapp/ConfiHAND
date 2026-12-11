"use client";

import { useEncrypt } from "@zama-fhe/react-sdk";
import { useState } from "react";
import { formatEther } from "viem";
import { useAccount, useBlock, useReadContracts } from "wagmi";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { factoryContract, factoryDeployBlock } from "@/config/contracts";

import { RpcStatsCard } from "./RpcStatsCard";

// Developer page: English only, no i18n on purpose.

const READS = [
  "isActive",
  "isPaused",
  "owner",
  "treasury",
  "template",
  "creationFee",
  "frictionFeeBps",
  "maxRounds",
  "MIN_TIMEOUT",
  "MAX_TIMEOUT",
  "MIN_ACCEPT_TIMEOUT",
  "MAX_ACCEPT_TIMEOUT",
  "MAX_CREATION_FEE",
  "MAX_FEE_BPS",
] as const;

type ReadName = (typeof READS)[number];

const EXPECTED_MIN_ACCEPT_TIMEOUT = 30; // latest contracts; 600 = old deployment

function formatSeconds(s: number): string {
  if (s % 86400 === 0) return `${s / 86400} d`;
  if (s % 3600 === 0) return `${s / 3600} h`;
  if (s % 60 === 0) return `${s / 60} min`;
  return `${s} s`;
}

function formatValue(name: ReadName, value: unknown): string {
  if (typeof value === "boolean") return value ? "true" : "false";
  if (name === "creationFee" || name === "MAX_CREATION_FEE") {
    return `${formatEther(value as bigint)} ETH (${String(value)} wei)`;
  }
  if (name === "frictionFeeBps" || name === "MAX_FEE_BPS") return `${String(value)} bps (${Number(value) / 100}%)`;
  if (name.endsWith("TIMEOUT")) return `${String(value)} s (${formatSeconds(Number(value))})`;
  return String(value);
}

export function DebugPanel() {
  const { data, isLoading, error, refetch, isFetching } = useReadContracts({
    allowFailure: true,
    contracts: READS.map((functionName) => ({ ...factoryContract, functionName })),
  });
  const { data: block } = useBlock(); // read once (and on focus): no block subscription

  const minAccept = data?.[READS.indexOf("MIN_ACCEPT_TIMEOUT")];
  const minAcceptValue = minAccept?.status === "success" ? Number(minAccept.result) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Debug</h1>
        <p className="text-sm text-muted-foreground">Developer page. Not linked in the navigation.</p>
      </div>

      <RpcStatsCard />

      <Card>
        <CardHeader>
          <CardTitle>Chain</CardTitle>
          <CardDescription>Sepolia, via Infura</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-1 font-mono text-sm">
          <Row label="factory" value={factoryContract.address} />
          <Row label="factory deploy block" value={factoryDeployBlock.toString()} />
          <Row label="latest block" value={block ? block.number.toString() : "…"} />
          <Row
            label="block timestamp"
            value={block ? `${block.timestamp} (${new Date(Number(block.timestamp) * 1000).toISOString()})` : "…"}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Factory values</CardTitle>
            <CardDescription>One multicall</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            Reload
          </Button>
        </CardHeader>
        <CardContent className="grid gap-1 font-mono text-sm">
          {minAcceptValue !== undefined && (
            <div className="mb-2">
              {minAcceptValue === EXPECTED_MIN_ACCEPT_TIMEOUT ? (
                <Badge>MIN_ACCEPT_TIMEOUT = 30: latest contracts</Badge>
              ) : (
                <Badge variant="destructive">
                  MIN_ACCEPT_TIMEOUT = {minAcceptValue}: old factory deployment (expected 30)
                </Badge>
              )}
            </div>
          )}
          {error && <p className="text-destructive">Read failed: {error.message}</p>}
          {READS.map((name, i) => {
            const r = data?.[i];
            if (isLoading || !r) return <Skeleton key={name} className="h-5 w-full" />;
            return (
              <Row
                key={name}
                label={name}
                value={
                  r.status === "success" ? formatValue(name, r.result) : `error: ${r.error.message.split("\n")[0]}`
                }
              />
            );
          })}
        </CardContent>
      </Card>

      <FheCheck />
    </div>
  );
}

// Encrypts a dummy euint8 locally (no transaction): proves WASM, worker and relayer are wired.
function FheCheck() {
  const { address } = useAccount();
  const encrypt = useEncrypt();
  const [ms, setMs] = useState<number | null>(null);

  async function run() {
    if (!address) return;
    setMs(null);
    const t0 = performance.now();
    await encrypt.mutateAsync({
      values: [{ type: "euint8", value: 1n }],
      contractAddress: factoryContract.address,
      userAddress: address,
    });
    setMs(Math.round(performance.now() - t0));
  }

  const result = encrypt.data;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Zama SDK</CardTitle>
          <CardDescription>Encrypt a test value (euint8 = 1). No transaction is sent.</CardDescription>
        </div>
        <Button size="sm" onClick={() => void run()} disabled={!address || encrypt.isPending}>
          {encrypt.isPending ? "Encrypting…" : "Test encryption"}
        </Button>
      </CardHeader>
      <CardContent className="grid gap-1 font-mono text-sm">
        {!address && <p className="text-muted-foreground">Connect a wallet first (the proof is bound to a user).</p>}
        {encrypt.isError && <p className="text-destructive">Error: {encrypt.error.message}</p>}
        {result && (
          <>
            <Row label="status" value={`ok in ${ms ?? "?"} ms (first run loads WASM + keys)`} />
            <Row label="handle" value={String(result.encryptedValues[0])} />
            <Row label="inputProof" value={`${(result.inputProof.length - 2) / 2} bytes`} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <span className="text-muted-foreground sm:w-48 sm:shrink-0">{label}</span>
      <span className="break-all">{value}</span>
    </div>
  );
}
