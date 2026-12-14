"use client";

import { useQuery } from "@tanstack/react-query";
import { getAbiItem, zeroAddress, type Address, type PublicClient } from "viem";
import { useAccount, usePublicClient } from "wagmi";

import { rpsFactoryAbi } from "@/abi/rpsFactory";
import { rpsMatchAbi } from "@/abi/rpsMatch";
import { factoryContract, factoryDeployBlock, matchTemplates } from "@/config/contracts";
import { usePageVisible } from "@/hooks/usePageVisible";
import { cacheKey, loadCache, scanBackwardUntil } from "@/lib/matchCache";
import { creationWindow, isKnownTemplate, minimalProxyTarget } from "@/lib/matchValidation";

const matchCreatedEvent = getAbiItem({ abi: rpsFactoryAbi, name: "MatchCreated" });
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export type KnownMatch = { status: "valid"; creationBlock?: bigint } | { status: "unknown" };

// Creation block per match, found once and kept (it never changes).
const createdKey = (address: Address) => `confihand:created:${factoryContract.chainId}:${address.toLowerCase()}`;

export function rememberCreationBlock(address: Address, block: bigint): void {
  try {
    localStorage.setItem(createdKey(address), String(block));
  } catch {
    // storage disabled
  }
}

function cachedCreationBlock(address: Address, me: Address | undefined): bigint | undefined {
  try {
    const own = localStorage.getItem(createdKey(address));
    if (own && /^\d+$/.test(own)) return BigInt(own);
    if (me) {
      const mine = loadCache(localStorage, cacheKey(factoryContract.chainId, factoryContract.address, me));
      const hit = mine?.matches.find((m) => same(m.address, address));
      if (hit) return BigInt(hit.blockNumber);
    }
  } catch {
    // storage disabled
  }
  return undefined;
}

/**
 * Finds the MatchCreated log of `address` inside the window its acceptDeadline allows
 * (creation = acceptDeadline - acceptTimeout, acceptTimeout <= MAX_ACCEPT_TIMEOUT), scanning backwards.
 */
export async function findCreationBlock(
  client: PublicClient,
  address: Address,
  acceptDeadline: number,
): Promise<bigint | undefined> {
  const [latest, maxAcceptTimeout] = await Promise.all([
    client.getBlock({ blockTag: "latest" }),
    client.readContract({ ...factoryContract, functionName: "MAX_ACCEPT_TIMEOUT" }),
  ]);
  const { from, to } = creationWindow({
    latestBlock: latest.number,
    latestTimestamp: Number(latest.timestamp),
    acceptDeadline,
    maxAcceptTimeout: Number(maxAcceptTimeout),
    deployBlock: factoryDeployBlock,
  });
  const block = await scanBackwardUntil(
    from,
    to,
    (fromBlock, toBlock) =>
      client.getLogs({ address: factoryContract.address, event: matchCreatedEvent, fromBlock, toBlock }),
    (logs) => logs.find((l) => l.args.matchAddr && same(l.args.matchAddr, address))?.blockNumber,
  );
  if (block !== undefined) rememberCreationBlock(address, block);
  return block;
}

/**
 * A match is ours if (agreed for milestone 3):
 *  a. it is in my matches cache (it came from our factory's logs), or
 *  b. its code is an EIP-1167 clone, c. of one of our templates (NEXT_PUBLIC_MATCH_TEMPLATES, old and
 *     new, or the factory's current one),
 *  d. whose factory() is our factory and creator() is set (only the factory can initialize a clone).
 * A clone of a template missing from the list is checked against its MatchCreated log instead.
 */
async function checkMatch(client: PublicClient, address: Address, me: Address | undefined): Promise<KnownMatch> {
  // a. fast path
  if (me) {
    const mine = loadCache(localStorage, cacheKey(factoryContract.chainId, factoryContract.address, me));
    const hit = mine?.matches.find((m) => same(m.address, address));
    if (hit) return { status: "valid", creationBlock: BigInt(hit.blockNumber) };
  }

  // b. EIP-1167 minimal proxy
  const code = await client.getCode({ address });
  const target = minimalProxyTarget(code);
  if (!target) return { status: "unknown" };

  const results = await client.multicall({
    allowFailure: true,
    contracts: [
      { ...factoryContract, functionName: "template" },
      { address, abi: rpsMatchAbi, functionName: "factory" },
      { address, abi: rpsMatchAbi, functionName: "creator" },
      { address, abi: rpsMatchAbi, functionName: "acceptDeadline" },
    ],
  });
  const [template, factory, creator, acceptDeadline] = results.map((r) =>
    r.status === "success" ? r.result : undefined,
  );

  // d. initialized clone pointing at our factory
  if (typeof factory !== "string" || !same(factory, factoryContract.address)) return { status: "unknown" };
  if (typeof creator !== "string" || creator === zeroAddress) return { status: "unknown" };

  // c. one of our templates
  if (isKnownTemplate(target, matchTemplates, typeof template === "string" ? template : undefined)) {
    return { status: "valid", creationBlock: cachedCreationBlock(address, me) };
  }

  // template not listed: the MatchCreated log decides
  if (typeof acceptDeadline !== "bigint") return { status: "unknown" };
  const block = cachedCreationBlock(address, me) ?? (await findCreationBlock(client, address, Number(acceptDeadline)));
  return block !== undefined ? { status: "valid", creationBlock: block } : { status: "unknown" };
}

export function useKnownMatch(address: Address) {
  const { address: me } = useAccount();
  const client = usePublicClient({ chainId: factoryContract.chainId });
  const visible = usePageVisible(); // a tab opened in the background validates when shown
  return useQuery({
    queryKey: ["knownMatch", factoryContract.chainId, address.toLowerCase(), me],
    enabled: !!client && visible,
    staleTime: Infinity,
    queryFn: () => checkMatch(client as PublicClient, address, me),
  });
}
