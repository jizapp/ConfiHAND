import type { Transport } from "viem";

// RPC call counter (developer tool, shown on /debug).
//
// Every viem/wagmi transport is wrapped by `counted()`: each JSON-RPC request is counted by method
// and transport, as well as WebSocket subscriptions and the notifications they push. Not counted:
// the Zama SDK's own requests (it has its own RPC client) and the relayer.
//
// Each browser tab keeps its counts in localStorage under its own key (tab id in sessionStorage, so
// a reload keeps counting in the same entry); /debug adds up every tab.

export type RpcCounts = Record<string, number>;
export type TabStats = { tab: string; page: string; startedAt: number; updatedAt: number; counts: RpcCounts };

const PREFIX = "confihand:rpc:";
const FLUSH_MS = 1000;

let tabId: string | null = null;
let stats: TabStats | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function currentTab(): string {
  if (tabId) return tabId;
  try {
    tabId = sessionStorage.getItem("confihand:tab") ?? Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem("confihand:tab", tabId);
  } catch {
    tabId = Math.random().toString(36).slice(2, 10);
  }
  return tabId;
}

function load(): TabStats {
  if (stats) return stats;
  const tab = currentTab();
  try {
    const raw = storage()?.getItem(PREFIX + tab);
    if (raw) stats = JSON.parse(raw) as TabStats;
  } catch {
    // corrupted: start again
  }
  stats ??= { tab, page: "", startedAt: Date.now(), updatedAt: Date.now(), counts: {} };
  return stats;
}

function flush() {
  flushTimer = null;
  if (!stats) return;
  try {
    storage()?.setItem(PREFIX + stats.tab, JSON.stringify(stats));
  } catch {
    // storage full or disabled: counts stay in memory
  }
}

export function recordRpc(name: string) {
  if (typeof window === "undefined") return;
  const s = load();
  s.counts[name] = (s.counts[name] ?? 0) + 1;
  s.updatedAt = Date.now();
  s.page = window.location.pathname;
  flushTimer ??= setTimeout(flush, FLUSH_MS);
}

/** Counts of every tab, newest first. */
export function readAllRpcStats(): TabStats[] {
  const st = storage();
  if (!st) return [];
  if (stats) flush();
  const all: TabStats[] = [];
  for (let i = 0; i < st.length; i++) {
    const key = st.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      all.push(JSON.parse(st.getItem(key) ?? "") as TabStats);
    } catch {
      // ignore
    }
  }
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function totalCounts(tabs: TabStats[]): RpcCounts {
  const total: RpcCounts = {};
  for (const t of tabs) for (const [k, v] of Object.entries(t.counts)) total[k] = (total[k] ?? 0) + v;
  return total;
}

/** Clears the counts of every tab (open tabs start again from zero). */
export function resetRpcStats() {
  const st = storage();
  if (!st) return;
  const keys: string[] = [];
  for (let i = 0; i < st.length; i++) {
    const key = st.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  for (const k of keys) st.removeItem(k);
  stats = null;
  // other tabs drop their in-memory counts too
  st.setItem("confihand:rpc-reset", String(Date.now()));
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "confihand:rpc-reset") stats = null;
  });
  // for scripted measurements (headless browser)
  (window as unknown as { __confihandRpc?: unknown }).__confihandRpc = () => totalCounts(readAllRpcStats());
}

type Subscribe = (params: {
  params: unknown[];
  onData: (data: unknown) => void;
  onError?: (error: unknown) => void;
}) => Promise<unknown>;

/** Wraps a transport so that every request, subscription and notification is counted. */
export function counted<T extends Transport>(transport: T, label: string): T {
  const wrapped: Transport = (options) => {
    const t = transport(options);
    const value = t.value as { subscribe?: Subscribe } | undefined;
    const subscribe = value?.subscribe;
    return {
      ...t,
      request: (async (args: { method: string }, opts?: unknown) => {
        recordRpc(`${args.method} (${label})`);
        return (t.request as (a: unknown, o?: unknown) => Promise<unknown>)(args, opts);
      }) as typeof t.request,
      value: subscribe
        ? {
            ...value,
            subscribe: ((p) => {
              const kind = String(p.params[0]);
              recordRpc(`eth_subscribe:${kind} (${label})`);
              return subscribe({
                ...p,
                onData: (data) => {
                  recordRpc(`notification:${kind} (${label})`);
                  p.onData(data);
                },
              });
            }) as Subscribe,
          }
        : t.value,
    };
  };
  return wrapped as T;
}
