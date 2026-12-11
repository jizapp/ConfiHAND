"use client";

import { useEncrypt } from "@zama-fhe/react-sdk";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { Address, Hex } from "viem";
import { useAccount } from "wagmi";
import { simulateContract, writeContract } from "wagmi/actions";

import { matchContract } from "@/config/contracts";
import { wagmiConfig } from "@/config/wagmi";
import { useTx } from "@/hooks/useTx";
import { forgetMove, moveStorageKey, saveMove, type Move } from "@/lib/moves";
import { describeError } from "@/lib/zamaErrors";

export type SubmitStatus = "idle" | "encrypting" | "sending";

/**
 * Encrypted move (spec §7.1): encrypt euint8 bound to this match and this player, then
 * simulate + send submitMove(handle, inputProof). The move is kept locally to show it while waiting.
 */
export function useSubmitMove(address: Address, onDone?: () => void) {
  const tErr = useTranslations("Errors");
  const { address: me } = useAccount();
  const encrypt = useEncrypt();
  const { run } = useTx();
  const [status, setStatus] = useState<SubmitStatus>("idle");
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const contract = matchContract(address);

  async function submit(move: Move, round: number) {
    if (!me) return;
    setErrorDetail(null);
    setStatus("encrypting");

    let handle: Hex;
    let inputProof: Hex;
    try {
      const encrypted = await encrypt.mutateAsync({
        values: [{ type: "euint8", value: BigInt(move) }],
        contractAddress: address,
        userAddress: me,
      });
      handle = encrypted.encryptedValues[0] as Hex;
      inputProof = encrypted.inputProof;
    } catch (error) {
      // Zama call failed: report the exact error (no workaround)
      console.error("[ConfiHAND] encrypt failed", error);
      setErrorDetail(describeError(error));
      toast.error(tErr("encryptionFailed"));
      setStatus("idle");
      return;
    }

    const key = moveStorageKey(contract.chainId, address, round, me);
    saveMove(localStorage, key, move);
    setStatus("sending");
    const result = await run(
      async () => {
        const { request } = await simulateContract(wagmiConfig, {
          ...contract,
          functionName: "submitMove",
          args: [handle, inputProof],
          account: me,
        });
        return writeContract(wagmiConfig, request);
      },
      { pending: "movePending", success: "moveSuccess" },
    );
    if (!result.ok) forgetMove(localStorage, key);
    setStatus("idle");
    onDone?.();
  }

  return { submit, status, errorDetail };
}
