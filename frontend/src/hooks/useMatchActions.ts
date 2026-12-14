"use client";

import type { Address } from "viem";
import { useAccount } from "wagmi";
import { simulateContract, writeContract } from "wagmi/actions";

import { matchContract } from "@/config/contracts";
import { wagmiConfig } from "@/config/wagmi";
import { useTx } from "@/hooks/useTx";

export type SimpleAction =
  "accept" | "cancelOpen" | "expireOpen" | "cancelExpired" | "claimTimeout" | "claimRewards" | "claimRefund";

const SUCCESS = {
  accept: "acceptSuccess",
  cancelOpen: "cancelSuccess",
  expireOpen: "cancelSuccess",
  cancelExpired: "cancelSuccess",
  claimTimeout: "timeoutSuccess",
  claimRewards: "claimSuccess",
  claimRefund: "refundSuccess",
} as const;

/** The match writes without arguments, plus fund(), all through useTx (simulate first). */
export function useMatchActions(address: Address, onDone?: () => void) {
  const { address: me } = useAccount();
  const { run, isPending } = useTx();
  const contract = matchContract(address);

  async function send(action: SimpleAction) {
    const result = await run(
      async () => {
        const { request } = await simulateContract(wagmiConfig, { ...contract, functionName: action, account: me });
        return writeContract(wagmiConfig, request);
      },
      { success: SUCCESS[action] },
    );
    onDone?.();
    return result;
  }

  async function fund(valueWei: bigint) {
    const result = await run(
      async () => {
        const { request } = await simulateContract(wagmiConfig, {
          ...contract,
          functionName: "fund",
          value: valueWei,
          account: me,
        });
        return writeContract(wagmiConfig, request);
      },
      { success: "fundSuccess" },
    );
    onDone?.();
    return result;
  }

  /** Prize as the confidential token (RPSMatch v2): the winner's share is wrapped, the fee paid in ETH. */
  async function claimConfidential() {
    const result = await run(
      async () => {
        const { request } = await simulateContract(wagmiConfig, {
          ...contract,
          functionName: "claimRewardsConfidential",
          account: me,
        });
        return writeContract(wagmiConfig, request);
      },
      { success: "claimConfidentialSuccess" },
    );
    onDone?.();
    return result;
  }

  return { send, fund, claimConfidential, isPending };
}
