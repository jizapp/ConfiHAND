"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useConfidentialBalance } from "@zama-fhe/react-sdk";
import { invalidateBalanceQueries } from "@zama-fhe/sdk/query";
import { Eye, EyeOff, Info, Loader2, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { formatUnits, type Address } from "viem";
import { useAccount, useBalance } from "wagmi";

import { ccWethAbi } from "@/abi/ccWETH";
import { TxButton } from "@/components/TxButton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ccwethContract } from "@/config/contracts";
import { useCcwethMetadata, type TokenMetadata } from "@/hooks/useCcweth";
import {
  pendingWithdrawalsKey,
  usePendingWithdrawals,
  useWithdraw,
  useWrapEth,
  type WithdrawStatus,
} from "@/hooks/useCcwethWallet";
import { useFormat } from "@/hooks/useFormat";
import { useLiveEvents } from "@/hooks/useLiveEvents";
import { usePageVisible } from "@/hooks/usePageVisible";
import { txUrl } from "@/hooks/useTx";
import { parseTokenInput, unitsToWei, wrapAmount } from "@/lib/claim";
import { parseEthInput, shortAddress } from "@/lib/format";

const same = (a: unknown, b: Address) => typeof a === "string" && a.toLowerCase() === b.toLowerCase();

/** Token events that change my balance or my pending withdrawals. */
function concernsMe(log: unknown, me: Address): boolean {
  const { eventName, args } = log as { eventName?: string; args?: Record<string, unknown> };
  if (!args) return false;
  switch (eventName) {
    case "ConfidentialTransfer":
      return same(args.from, me) || same(args.to, me);
    case "Wrapped":
      return same(args.to, me);
    case "UnwrapRequested":
    case "UnwrapFinalized":
      return same(args.receiver, me);
    default:
      return false;
  }
}

/** /wallet: the confidential prize token (ccWETH): reveal the balance, withdraw to ETH, convert ETH. */
export function WalletView() {
  const t = useTranslations("Wallet");
  const { address: me } = useAccount();
  const token = useCcwethMetadata();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <div className="text-muted-foreground">
          {token ? t("intro", { symbol: token.symbol, name: token.name }) : <Skeleton className="h-5 w-72" />}
        </div>
      </div>
      {!me ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{t("connectFirst")}</p>
            <TxButton>{t("connectFirst")}</TxButton>
          </CardContent>
        </Card>
      ) : !token ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <WalletContent me={me} token={token} />
      )}
      <PrivacyNote symbol={token?.symbol ?? ""} />
    </div>
  );
}

function WalletContent({ me, token }: { me: Address; token: TokenMetadata }) {
  const queryClient = useQueryClient();
  const visible = usePageVisible();
  const [revealed, setRevealed] = useState(false);

  const balance = useConfidentialBalance(
    { address: ccwethContract.address, account: me },
    { enabled: revealed && visible, refetchOnWindowFocus: false },
  );
  const eth = useBalance({ address: me, chainId: ccwethContract.chainId, query: { enabled: visible } });
  const pending = usePendingWithdrawals(me, visible);

  const { refetch: refetchEth } = eth;
  const refresh = useCallback(() => {
    invalidateBalanceQueries(queryClient, ccwethContract.address);
    void queryClient.invalidateQueries({ queryKey: pendingWithdrawalsKey(me) });
    void refetchEth();
  }, [queryClient, me, refetchEth]);

  // live: my token events (transfers, wraps, withdrawals) refresh the balance and the pending list
  useLiveEvents({
    address: ccwethContract.address,
    abi: ccWethAbi,
    enabled: visible,
    onLogs: (logs) => {
      if (logs.some((l) => concernsMe(l, me))) refresh();
    },
    onReconnect: refresh,
  });

  const withdraw = useWithdraw(refresh);
  const wrap = useWrapEth(refresh);
  const decrypted = revealed ? balance.data : undefined;

  return (
    <>
      <BalanceCard
        token={token}
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        onHide={() => setRevealed(false)}
        value={decrypted}
        loading={revealed && balance.isPending}
        failed={revealed && balance.isError}
        onRetry={() => void balance.refetch()}
      />
      {(pending.data?.length ?? 0) > 0 && (
        <PendingCard
          items={pending.data ?? []}
          busy={withdraw.status !== "idle"}
          onFinish={(id) => void withdraw.resume(id)}
        />
      )}
      <WithdrawCard token={token} balance={decrypted} withdraw={withdraw} />
      <ConvertCard token={token} ethBalance={eth.data?.value} wrap={wrap} />
    </>
  );
}

function BalanceCard(props: {
  token: TokenMetadata;
  revealed: boolean;
  onReveal: () => void;
  onHide: () => void;
  value: bigint | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations("Wallet");
  const tErr = useTranslations("Errors");
  const fmt = useFormat();
  const { token } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("balance.title")}</CardTitle>
        <CardDescription>{t("balance.description", { symbol: token.symbol })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-3xl font-bold tabular-nums">
            {props.value !== undefined
              ? fmt.token(props.value, token.decimals, token.symbol)
              : `•••••• ${token.symbol}`}
          </span>
          {props.loading && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
        </div>
        {props.value !== undefined && (
          <p className="text-sm text-muted-foreground">
            {t("balance.approxEth", { amount: fmt.eth(unitsToWei(props.value, token.rate)) })}
          </p>
        )}
        {props.failed && (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertDescription className="flex flex-col items-start gap-2">
              {tErr("balanceDecryptionFailed")}
              <Button size="sm" variant="outline" onClick={props.onRetry}>
                {t("balance.retry")}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {!props.revealed ? (
          <div className="flex flex-col items-start gap-2">
            <TxButton onClick={props.onReveal}>
              <Eye />
              {t("balance.reveal")}
            </TxButton>
            <p className="text-xs text-muted-foreground">{t("balance.signHint")}</p>
          </div>
        ) : (
          <Button variant="outline" className="self-start" onClick={props.onHide}>
            <EyeOff />
            {t("balance.hide")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function PendingCard(props: {
  items: { id: `0x${string}`; txHash?: `0x${string}` }[];
  busy: boolean;
  onFinish: (id: `0x${string}`) => void;
}) {
  const t = useTranslations("Wallet");
  return (
    <Card className="border-amber-500/50">
      <CardHeader>
        <CardTitle>{t("pending.title")}</CardTitle>
        <CardDescription>{t("pending.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {props.items.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
          >
            <span className="font-mono text-muted-foreground">
              {item.txHash ? (
                <a href={txUrl(item.txHash)} target="_blank" rel="noreferrer" className="underline">
                  {shortAddress(item.txHash)}
                </a>
              ) : (
                shortAddress(item.id)
              )}
            </span>
            <TxButton size="sm" pending={props.busy} onClick={() => props.onFinish(item.id)}>
              {t("pending.finish")}
            </TxButton>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function WithdrawStep({ status, waitedMs }: { status: WithdrawStatus; waitedMs: number }) {
  const t = useTranslations("Wallet");
  if (status === "idle") return null;
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      {status === "requesting"
        ? t("withdraw.step1")
        : status === "finalizing"
          ? t("withdraw.step2")
          : t("withdraw.waitingDecryption", { seconds: Math.round(waitedMs / 1000) })}
    </p>
  );
}

function WithdrawCard(props: {
  token: TokenMetadata;
  balance: bigint | undefined;
  withdraw: ReturnType<typeof useWithdraw>;
}) {
  const t = useTranslations("Wallet");
  const fmt = useFormat();
  const { token, balance, withdraw } = props;
  const [input, setInput] = useState("");
  const amount = parseTokenInput(input, token.decimals);
  const busy = withdraw.status !== "idle";

  let problem: string | null = null;
  if (input.trim() !== "") {
    if (amount === null) problem = t("withdraw.invalidAmount", { decimals: token.decimals });
    else if (amount === 0n) problem = t("withdraw.zeroAmount");
    else if (balance !== undefined && amount > balance) problem = t("withdraw.tooMuch");
  }
  const canPartial = balance !== undefined && amount !== null && amount > 0n && problem === null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("withdraw.title")}</CardTitle>
        <CardDescription>{t("withdraw.description", { symbol: token.symbol })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <TxButton
            className="self-start"
            pending={busy}
            disabled={balance === 0n}
            onClick={() => void withdraw.withdraw("all")}
          >
            {t("withdraw.all")}
          </TxButton>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="withdraw-amount">{t("withdraw.amountLabel", { symbol: token.symbol })}</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="withdraw-amount"
              inputMode="decimal"
              className="max-w-48"
              placeholder="0.0"
              value={input}
              disabled={busy}
              onChange={(e) => setInput(e.target.value)}
            />
            {balance !== undefined && balance > 0n && (
              <Button variant="ghost" disabled={busy} onClick={() => setInput(formatUnits(balance, token.decimals))}>
                {t("withdraw.max")}
              </Button>
            )}
            <TxButton
              variant="outline"
              pending={busy}
              disabled={!canPartial}
              onClick={() => amount && void withdraw.withdraw(amount).then((ok) => ok && setInput(""))}
            >
              {t("withdraw.amountButton")}
            </TxButton>
          </div>
          {problem && <p className="text-sm text-destructive">{problem}</p>}
          {balance === undefined && <p className="text-xs text-muted-foreground">{t("withdraw.revealFirst")}</p>}
          {amount !== null && amount > 0n && problem === null && (
            <p className="text-xs text-muted-foreground">
              {t("withdraw.youReceive", { amount: fmt.eth(unitsToWei(amount, token.rate)) })}
            </p>
          )}
        </div>
        <WithdrawStep status={withdraw.status} waitedMs={withdraw.waitedMs} />
        <p className="text-xs text-muted-foreground">{t("withdraw.twoSteps")}</p>
        {withdraw.errorDetail && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">{t("errorDetails")}</summary>
            <code className="mt-1 block break-all">{withdraw.errorDetail}</code>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function ConvertCard(props: {
  token: TokenMetadata;
  ethBalance: bigint | undefined;
  wrap: ReturnType<typeof useWrapEth>;
}) {
  const t = useTranslations("Wallet");
  const fmt = useFormat();
  const { token, ethBalance, wrap } = props;
  const [input, setInput] = useState("");
  const wei = parseEthInput(input);
  const { units, value } = wrapAmount(wei ?? 0n, token.rate);

  let problem: string | null = null;
  if (input.trim() !== "") {
    if (wei === null) problem = t("convert.invalidAmount");
    else if (units === 0n) problem = t("convert.tooSmall");
    else if (ethBalance !== undefined && value > ethBalance) problem = t("convert.tooMuch");
  }
  const ready = units > 0n && problem === null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("convert.title", { symbol: token.symbol })}</CardTitle>
        <CardDescription>{t("convert.description", { symbol: token.symbol })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Label htmlFor="convert-amount">{t("convert.amountLabel")}</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="convert-amount"
            inputMode="decimal"
            className="max-w-48"
            placeholder="0.0"
            value={input}
            disabled={wrap.isPending}
            onChange={(e) => setInput(e.target.value)}
          />
          <TxButton
            pending={wrap.isPending}
            disabled={!ready}
            onClick={() => void wrap.wrap(value).then((r) => r.ok && setInput(""))}
          >
            {t("convert.button")}
          </TxButton>
        </div>
        {problem && <p className="text-sm text-destructive">{problem}</p>}
        {ready && (
          <p className="text-xs text-muted-foreground">
            {t("convert.youReceive", {
              amount: fmt.token(units, token.decimals, token.symbol),
              eth: fmt.eth(value),
            })}
          </p>
        )}
        {ethBalance !== undefined && (
          <p className="text-xs text-muted-foreground">{t("convert.ethBalance", { amount: fmt.eth(ethBalance) })}</p>
        )}
      </CardContent>
    </Card>
  );
}

function PrivacyNote({ symbol }: { symbol: string }) {
  const t = useTranslations("Wallet");
  return (
    <Alert>
      <Info />
      <AlertDescription className="flex flex-col gap-1">
        <span>{t("privacy.private", { symbol })}</span>
        <span>{t("privacy.public", { symbol })}</span>
      </AlertDescription>
    </Alert>
  );
}
