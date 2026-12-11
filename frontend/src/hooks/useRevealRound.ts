"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { getAbiItem, type Address, type Hex, type PublicClient } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { simulateContract, writeContract } from "wagmi/actions";

import { rpsMatchAbi } from "@/abi/rpsMatch";
import { factoryContract, MatchState, matchContract } from "@/config/contracts";
import { wagmiConfig } from "@/config/wagmi";
import { matchLogsKey } from "@/hooks/useMatch";
import type { LogsData } from "@/hooks/useMatchLogs";
import { useTx } from "@/hooks/useTx";
import type { MatchData } from "@/lib/deriveView";
import { scanBackwardUntil } from "@/lib/matchCache";
import { summarizeLogs, type LogSummary } from "@/lib/matchLogs";
import {
  preparesInBackground,
  revealKey,
  revealPrep,
  visibleFailure,
  type PrepEntry,
  type PrepJob,
} from "@/lib/revealPrep";

const roundReadyEvent = getAbiItem({ abi: rpsMatchAbi, name: "RoundReady" });

/** Button status, only after a click: preparation steps still running, then the transaction. */
export type RevealStatus = "idle" | "loadingHandles" | "decrypting" | "waiting" | "sending";

/** RoundReady handles of one round, straight from the chain (filtered on the indexed round topic). */
async function fetchRoundHandles(client: PublicClient, address: Address, round: number, fromBlock: bigint) {
  const latest = await client.getBlockNumber();
  return scanBackwardUntil(
    fromBlock,
    latest,
    (f, t) => client.getLogs({ address, event: roundReadyEvent, args: { round }, fromBlock: f, toBlock: t }),
    (logs) => {
      const last = logs.at(-1);
      return last?.args.handleA && last.args.handleB
        ? ([last.args.handleA, last.args.handleB] as [Hex, Hex])
        : undefined;
    },
  );
}

const noEntry = () => undefined;

/**
 * Reveal (spec §7.2). For players and the creator, the public decryption of the round is prepared
 * in the background as soon as the round is AwaitingReveal; spectators start it with their click (lib/revealPrep: once per round, "not ready" retried for 5 min).
 * A click re-checks the state and sends resolveRound(round, abiEncodedClearValues, decryptionProof)
 * with the prepared proof, waiting for it first if needed. No wallet prompt without a click.
 */
export function useRevealRound(params: {
  match: MatchData | undefined;
  summary: LogSummary;
  fromBlock?: bigint;
  /** match logs loaded (or failed): the RoundReady handles are taken from them when present */
  logsReady: boolean;
  refetch: () => Promise<MatchData | undefined>;
}) {
  const tErr = useTranslations("Errors");
  const { address: me } = useAccount();
  const client = usePublicClient({ chainId: factoryContract.chainId });
  const sdk = useZamaSDK();
  const queryClient = useQueryClient();
  const { run } = useTx();
  const [clicked, setClicked] = useState(false);
  const [sending, setSending] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const { match, summary, fromBlock, logsReady, refetch } = params;
  const awaiting = match?.state === MatchState.AwaitingReveal;
  const key = match && awaiting ? revealKey(factoryContract.chainId, match.address, match.round) : null;

  const entry: PrepEntry | undefined = useSyncExternalStore(
    revealPrep.subscribe,
    () => (key ? revealPrep.get(key) : undefined),
    noEntry,
  );

  // latest inputs for the job, read when it runs (the job may start from an effect or a click)
  const jobInputs = useRef({ match, summary, fromBlock, client, sdk });
  useEffect(() => {
    jobInputs.current = { match, summary, fromBlock, client, sdk };
  });

  function job(round: number): PrepJob {
    return {
      loadHandles: async () => {
        const { match: m, summary: s, fromBlock: from, client: c } = jobInputs.current;
        const fromLogs = s.roundReady[round];
        if (fromLogs) return [fromLogs.handleA, fromLogs.handleB] as const;
        if (!m || !c) return undefined;
        // the state may be ahead of the logs: wait for the logs refresh it triggered (no new request
        // if one is running), then fall back to a direct RoundReady query
        const key = matchLogsKey(m.address);
        await queryClient.refetchQueries({ queryKey: key, exact: true }, { cancelRefetch: false });
        const fresh = queryClient.getQueryData<LogsData>(key);
        const ready = fresh ? summarizeLogs(fresh.logs).roundReady[round] : undefined;
        if (ready) return [ready.handleA, ready.handleB] as const;
        return fetchRoundHandles(c, m.address, round, from ?? 0n);
      },
      decrypt: (handles) => jobInputs.current.sdk.decryption.decryptPublicValues(handles),
    };
  }

  // background preparation, for players and the creator only (spectators: on click): once per
  // round; after a failure, only a click starts it again
  const round = match?.round;
  const background = !!match && preparesInBackground(match, me);
  useEffect(() => {
    if (!key || !background || round === undefined || !logsReady || !client) return;
    if (revealPrep.get(key)) return;
    void revealPrep.start(key, job(round), "background");
    // job() reads the latest inputs through a ref, so it is not a dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, background, round, logsReady, client]);

  async function reveal() {
    if (!match || !key) return;
    const r = match.round;
    setClicked(true);

    // 1. prepared proof: ready at once, or wait for the running preparation (or retry a failed one)
    const prepared = await revealPrep.start(key, job(r));
    if (!alive.current) return;
    if (!prepared) {
      toast.error(tErr(revealPrep.get(key)?.failure ?? "decryptionFailed"));
      setClicked(false);
      return;
    }

    // 2. re-read: someone may have revealed meanwhile
    setSending(true);
    const fresh = await refetch();
    if (!fresh || fresh.state !== MatchState.AwaitingReveal || fresh.round !== r) {
      toast.info(tErr("alreadyRevealed"));
      if (alive.current) {
        setSending(false);
        setClicked(false);
      }
      return;
    }

    // 3. resolveRound; a "stale" revert is the same friendly outcome
    await run(
      async () => {
        const { request } = await simulateContract(wagmiConfig, {
          ...matchContract(match.address),
          functionName: "resolveRound",
          args: [r, prepared.abiEncodedClearValues, prepared.decryptionProof],
          account: me,
        });
        return writeContract(wagmiConfig, request);
      },
      { pending: "revealPending", success: "revealSuccess", info: ["alreadyRevealed"] },
    );
    if (alive.current) {
      setSending(false);
      setClicked(false);
    }
    void refetch();
  }

  const prepStatus = entry?.status;
  const status: RevealStatus = !clicked
    ? "idle"
    : sending || prepStatus === "ready"
      ? "sending"
      : prepStatus === "failed" || prepStatus === undefined
        ? "loadingHandles"
        : prepStatus;

  return {
    reveal,
    status,
    /** the proof is prepared: a click only asks for the wallet signature */
    ready: prepStatus === "ready",
    /** background preparation is still waiting for the network */
    waiting: prepStatus === "waiting",
    waitedMs: entry?.waitedMs ?? 0,
    /** preparation failed (a click retries it); a background "moves not found" is not shown */
    failure: visibleFailure(entry),
    errorDetail: visibleFailure(entry) ? (entry?.errorDetail ?? null) : null,
  };
}
