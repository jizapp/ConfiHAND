"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { Hash, TransactionReceipt } from "viem";
import { useAccount } from "wagmi";
import { waitForTransactionReceipt } from "wagmi/actions";

import type en from "../../messages/en.json";

import { appChain, wagmiConfig } from "@/config/wagmi";
import { errorToKey, type ErrorKey } from "@/lib/errors";

export function txUrl(hash: Hash): string {
  return `${appChain.blockExplorers.default.url}/tx/${hash}`;
}

type TxKey = keyof (typeof en)["Tx"];

type TxMessages = {
  /** i18n key (namespace "Tx") shown while waiting for the receipt */
  pending?: TxKey;
  /** i18n key (namespace "Tx") shown on success */
  success?: TxKey;
  /** errors that are an expected outcome: shown as an info toast, not as an error */
  info?: ErrorKey[];
};

export type TxResult = { ok: true; receipt: TransactionReceipt } | { ok: false; error: ErrorKey };

/**
 * Every write goes through here (spec §7.6): simulate -> write -> pending toast with an Etherscan link
 * -> receipt -> success or a friendly error.
 *
 * `send` must simulate first, then write (both typed by the caller's ABI):
 *   run(async () => {
 *     const { request } = await simulateContract(wagmiConfig, { ...contract, functionName, args });
 *     return writeContract(wagmiConfig, request);
 *   })
 */
export function useTx() {
  const t = useTranslations("Tx");
  const tErr = useTranslations("Errors");
  const { isConnected, chainId } = useAccount();
  const [isPending, setPending] = useState(false);

  const run = useCallback(
    async (send: () => Promise<Hash>, messages: TxMessages = {}): Promise<TxResult> => {
      const fail = (error: ErrorKey): TxResult => {
        if (error === "userRejected") toast.message(tErr(error));
        else if (messages.info?.includes(error)) toast.info(tErr(error));
        else toast.error(tErr(error));
        return { ok: false, error };
      };

      if (!isConnected) return fail("notConnected");
      if (chainId !== appChain.id) return fail("wrongNetwork");

      setPending(true);
      let toastId: string | number | undefined;
      try {
        // 1 + 2. simulate (catches reverts before the wallet opens), then write (the wallet asks to sign)
        const hash = await send();
        toastId = toast.loading(t(messages.pending ?? "pending"), {
          description: (
            <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="underline">
              {t("viewOnEtherscan")}
            </a>
          ),
        });
        // 3. receipt
        const receipt = await waitForTransactionReceipt(wagmiConfig, { hash, chainId: appChain.id });
        if (receipt.status !== "success") {
          toast.error(tErr("unknown"), { id: toastId, description: undefined });
          return { ok: false, error: "unknown" };
        }
        toast.success(t(messages.success ?? "success"), { id: toastId });
        return { ok: true, receipt };
      } catch (error) {
        if (process.env.NODE_ENV !== "production") console.error(error);
        const key = errorToKey(error);
        if (toastId !== undefined) toast.dismiss(toastId);
        return fail(key);
      } finally {
        setPending(false);
      }
    },
    [isConnected, chainId, t, tErr],
  );

  return { run, isPending };
}
