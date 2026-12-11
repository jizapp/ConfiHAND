"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { readAllRpcStats, resetRpcStats, totalCounts, type TabStats } from "@/lib/rpcStats";

// Developer page: English only, no i18n on purpose.

function minutes(ms: number) {
  return (ms / 60_000).toFixed(1);
}

export function RpcStatsCard() {
  const [tabs, setTabs] = useState<TabStats[]>([]);
  const [now, setNow] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setTabs(readAllRpcStats());
      setNow(Date.now());
    };
    const first = setTimeout(refresh, 0);
    const id = setInterval(refresh, 2000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const total = totalCounts(tabs);
  const rows = Object.entries(total).sort((a, b) => b[1] - a[1]);
  const sum = rows.reduce((n, [, v]) => n + v, 0);
  const startedAt = tabs.length ? Math.min(...tabs.map((t) => t.startedAt)) : now;
  const elapsed = Math.max(now - startedAt, 1);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>RPC calls</CardTitle>
          <CardDescription>
            All tabs of this browser since the last reset. Counts app and ENS calls to Infura (requests, WebSocket
            subscriptions, notifications). Does not count the Zama SDK&apos;s own RPC calls or the relayer.
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            resetRpcStats();
            setTabs([]);
            setNow(Date.now());
          }}
        >
          Reset
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 font-mono text-sm">
        <p>
          {sum} calls in {minutes(elapsed)} min ({((sum / elapsed) * 60_000).toFixed(1)} / min)
        </p>
        {rows.length > 0 && (
          <table className="w-full">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="font-normal">method (transport)</th>
                <th className="text-right font-normal">calls</th>
                <th className="text-right font-normal">/ min</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, n]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td className="text-right tabular-nums">{n}</td>
                  <td className="text-right tabular-nums">{((n / elapsed) * 60_000).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tabs.length > 0 && (
          <div className="text-xs text-muted-foreground">
            {tabs.map((t) => (
              <div key={t.tab}>
                tab {t.tab}: {Object.values(t.counts).reduce((a, b) => a + b, 0)} calls, last on {t.page || "?"},{" "}
                {minutes(now - t.updatedAt)} min ago
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
