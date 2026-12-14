"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFinalizeUnwrap, useUnwrap, useUnwrapAll } from "@zama-fhe/react-sdk";
import { invalidateBalanceQueries } from "@zama-fhe/sdk/query";
import { useTranslations } from "next-intl";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { getAbiItem, zeroAddress, type Address, type Hex, type PublicClient } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { simulateContract, writeContract } from "wagmi/actions";

import { ccWethAbi } from "@/abi/ccWETH";
import { ccwethContract, factoryDeployBlock } from "@/config/contracts";
import { wagmiConfig } from "@/config/wagmi";
import { useTx } from "@/hooks/useTx";
import { errorToKey, type ErrorKey } from "@/lib/errors";
import { scanInChunks } from "@/lib/matchCache";
import { forgetUnwrapIds, loadUnwrapIds, pendingCandidates, rememberUnwrapId, unwrapStorageKey } from "@/lib/unwraps";
import {
  DECRYPT_RETRY_INTERVAL_MS,
  DECRYPT_RETRY_MAX_MS,
  describeError,
  isNotReadyForDecryption,
} from "@/lib/zamaErrors";

const unwrapRequestedEvent = getAbiItem({ abi: ccWethAbi, name: "UnwrapRequested" });
const unwrapFinalizedEvent = getAbiItem({ abi: ccWethAbi, name: "UnwrapFinalized" });

export type PendingWithdrawal = { id: Hex; txHash?: Hex };

export const pendingWithdrawalsKey = (me: Address | undefined) => [
  "ccwethPending",
  ccwethContract.chainId,
  ccwethContract.address.toLowerCase(),
  me?.toLowerCase(),
];

/**
 * Withdrawals requested (step 1) but not finalized (step 2), for `me` as receiver: ids from the
 * UnwrapRequested logs and from localStorage, minus UnwrapFinalized, then checked on-chain
 * (unwrapRequester(id) != 0). Read once per visit, then after my transactions and on token events.
 * The scan starts at the factory's deploy block: the token was deployed with or after it.
 */
export function usePendingWithdrawals(me: Address | undefined, enabled: boolean) {
  const client = usePublicClient({ chainId: ccwethContract.chainId });
  return useQuery({
    queryKey: pendingWithdrawalsKey(me),
    enabled: enabled && !!me && !!client,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<PendingWithdrawal[]> => {
      const c = client as PublicClient;
      const owner = me as Address;
      const latest = await c.getBlockNumber();
      const [requested, finalized] = await Promise.all([
        scanInChunks(factoryDeployBlock, latest, (fromBlock, toBlock) =>
          c.getLogs({
            address: ccwethContract.address,
            event: unwrapRequestedEvent,
            args: { receiver: owner },
            fromBlock,
            toBlock,
          }),
        ),
        scanInChunks(factoryDeployBlock, latest, (fromBlock, toBlock) =>
          c.getLogs({
            address: ccwethContract.address,
            event: unwrapFinalizedEvent,
            args: { receiver: owner },
            fromBlock,
            toBlock,
          }),
        ),
      ]);
      const storageKey = unwrapStorageKey(ccwethContract.chainId, owner);
      const txOf = new Map<string, Hex>();
      for (const log of requested) {
        if (log.args.unwrapRequestId) txOf.set(log.args.unwrapRequestId.toLowerCase(), log.transactionHash);
      }
      const candidates = pendingCandidates({
        requested: requested.flatMap((l) => (l.args.unwrapRequestId ? [l.args.unwrapRequestId] : [])),
        finalized: finalized.flatMap((l) => (l.args.unwrapRequestId ? [l.args.unwrapRequestId] : [])),
        stored: loadUnwrapIds(localStorage, storageKey),
      });
      if (candidates.length === 0) return [];

      // the chain decides: a finalized (or unknown) request has no requester any more
      const requesters = await c.multicall({
        allowFailure: true,
        contracts: candidates.map((id) => ({
          ...ccwethContract,
          functionName: "unwrapRequester" as const,
          args: [id] as const,
        })),
      });
      const open: PendingWithdrawal[] = [];
      const settled: Hex[] = [];
      candidates.forEach((id, i) => {
        const r = requesters[i];
        if (r?.status !== "success") return; // unknown: keep it stored, show it next time
        if (r.result === zeroAddress) settled.push(id);
        else open.push({ id, txHash: txOf.get(id) });
      });
      forgetUnwrapIds(localStorage, storageKey, settled);
      return open;
    },
  });
}

export type WithdrawStatus = "idle" | "requesting" | "finalizing" | "waitingDecryption";

const isNamed = (error: unknown, name: string): boolean => {
  let current: unknown = error;
  for (let i = 0; current && i < 20; i++) {
    if ((current as { name?: string }).name === name) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Withdraw to ETH in 2 wallet transactions (Zama SDK unwrap hooks):
 *  1. request: unwrap(me, me, encrypted amount) or unwrap(me, me, balance handle) = "withdraw all";
 *     the burnt amount becomes publicly decryptable, its handle is the request id (saved locally);
 *  2. finalize: public decryption of the amount (retried while the network is not ready), then
 *     finalizeUnwrap(id, amount, proof) sends the ETH. Already finalized = done.
 */
export function useWithdraw(onChange: () => void) {
  const t = useTranslations("Wallet");
  const tErr = useTranslations("Errors");
  const { address: me } = useAccount();
  const unwrap = useUnwrap(ccwethContract.address);
  const unwrapAll = useUnwrapAll(ccwethContract.address);
  const finalize = useFinalizeUnwrap(ccwethContract.address);
  const [status, setStatus] = useState<WithdrawStatus>("idle");
  const [waitedMs, setWaitedMs] = useState(0);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const busy = useRef(false);

  const fail = useCallback(
    (error: unknown, fallback: ErrorKey) => {
      console.error("[ConfiHAND] withdraw failed", error);
      let key = errorToKey(error);
      if (key === "unknown") key = fallback;
      if (key === "userRejected") toast.message(tErr(key));
      else {
        toast.error(tErr(key));
        setErrorDetail(describeError(error));
      }
    },
    [tErr],
  );

  /** Step 2 for a request id (also "Finish withdrawal" for a pending one). true = ETH sent. */
  const finish = useCallback(
    async (id: Hex): Promise<boolean> => {
      setStatus("finalizing");
      const started = Date.now();
      try {
        for (;;) {
          try {
            await finalize.mutateAsync({ unwrapRequestId: id });
            break;
          } catch (error) {
            if (isNotReadyForDecryption(error) && Date.now() - started < DECRYPT_RETRY_MAX_MS) {
              setStatus("waitingDecryption");
              setWaitedMs(Date.now() - started);
              await sleep(DECRYPT_RETRY_INTERVAL_MS);
              setWaitedMs(Date.now() - started);
              setStatus("finalizing");
              continue;
            }
            throw error;
          }
        }
        toast.success(t("toast.withdrawDone"));
        if (me) forgetUnwrapIds(localStorage, unwrapStorageKey(ccwethContract.chainId, me), [id]);
        return true;
      } catch (error) {
        if (isNamed(error, "UnshieldAlreadyFinalizedError")) {
          // someone else finalized it: the ETH was sent
          toast.success(t("toast.withdrawDone"));
          if (me) forgetUnwrapIds(localStorage, unwrapStorageKey(ccwethContract.chainId, me), [id]);
          return true;
        }
        fail(
          error,
          isNotReadyForDecryption(error)
            ? "decryptionTimeout"
            : isNamed(error, "DecryptionFailedError")
              ? "withdrawDecryptionFailed"
              : "unknown",
        );
        return false;
      } finally {
        setStatus("idle");
        setWaitedMs(0);
        onChange();
      }
    },
    [finalize, fail, me, onChange, t],
  );

  /** Full withdrawal: `amount` in token base units, or "all" (the whole balance, no encryption). */
  const withdraw = useCallback(
    async (amount: bigint | "all"): Promise<boolean> => {
      if (!me || busy.current) return false;
      busy.current = true;
      setErrorDetail(null);
      setStatus("requesting");
      let id: Hex;
      try {
        const result = amount === "all" ? await unwrapAll.mutateAsync() : await unwrap.mutateAsync({ amount });
        id = result.unwrapRequestId as Hex;
        rememberUnwrapId(localStorage, unwrapStorageKey(ccwethContract.chainId, me), id);
        toast.success(t("toast.requested"));
      } catch (error) {
        setStatus("idle");
        busy.current = false;
        // unwrapAll on a zero balance throws DecryptionFailedError("... balance is zero") before any tx
        fail(
          error,
          amount === "all" && isNamed(error, "DecryptionFailedError")
            ? "nothingToWithdraw"
            : isNamed(error, "EncryptionFailedError")
              ? "amountEncryptionFailed"
              : "unknown",
        );
        onChange();
        return false;
      }
      onChange(); // the request is now pending: shown even if step 2 is interrupted
      try {
        return await finish(id);
      } finally {
        busy.current = false;
      }
    },
    [me, unwrap, unwrapAll, finish, fail, onChange, t],
  );

  const resume = useCallback(
    async (id: Hex) => {
      if (busy.current) return false;
      busy.current = true;
      setErrorDetail(null);
      try {
        return await finish(id);
      } finally {
        busy.current = false;
      }
    },
    [finish],
  );

  return { withdraw, resume, status, waitedMs, errorDetail };
}

/** Convert ETH to the confidential token: CcWETH.wrap(me) with value = units * rate (simulate first). */
export function useWrapEth(onDone: () => void) {
  const { address: me } = useAccount();
  const { run, isPending } = useTx();
  const queryClient = useQueryClient();

  async function wrap(value: bigint) {
    if (!me) return { ok: false } as const;
    const result = await run(
      async () => {
        const { request } = await simulateContract(wagmiConfig, {
          ...ccwethContract,
          functionName: "wrap",
          args: [me],
          value,
          account: me,
        });
        return writeContract(wagmiConfig, request);
      },
      { pending: "wrapPending", success: "wrapSuccess" },
    );
    if (result.ok) invalidateBalanceQueries(queryClient, ccwethContract.address);
    onDone();
    return result;
  }

  return { wrap, isPending };
}
