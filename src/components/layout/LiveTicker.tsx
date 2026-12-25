"use client";

import { useEffect, useState } from "react";

type Transfer = {
  from: string;
  to: string;
  amount: number;
  blockNumber: number;
  txHash: string;
};

function short(addr: string): string {
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

function money(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 });
}

export function LiveTicker() {
  const [items, setItems] = useState<Transfer[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch("/api/vibrain");
        if (!r.ok) throw new Error("ticker fetch failed");
        const d = await r.json();
        if (!stop && Array.isArray(d?.transfers)) {
          setItems(d.transfers);
          setFailed(false);
        }
      } catch {
        // Keep the last transfers, but stop calling them live.
        if (!stop) setFailed(true);
      }
    };
    load();
    const id = setInterval(load, 30000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  const row = (keyPrefix: string) => (
    <div className="flex shrink-0 items-center" aria-hidden={keyPrefix === "b"}>
      {items.map((t, i) => (
        <a
          key={keyPrefix + i}
          href={"https://explorer.arc.io/tx/" + t.txHash}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 px-5 font-mono text-xs text-[var(--fg-faint)] transition-colors hover:text-[var(--fg)]"
          tabIndex={keyPrefix === "b" ? -1 : 0}
        >
          <span className="font-semibold text-[var(--fg-muted)]">${money(t.amount)}</span>
          <span>USDC</span>
          <span className="text-[var(--fg-faint)]">
            {short(t.from)} {"->"} {short(t.to)}
          </span>
          <span className="text-[var(--fg-faint)]">#{t.blockNumber.toLocaleString("en-US")}</span>
          <span className="ml-3 h-1 w-1 rounded-full bg-[var(--accent)]" />
        </a>
      ))}
    </div>
  );

  return (
    <div className="relative flex h-[38px] items-center overflow-hidden border-b border-[var(--line)] bg-[var(--glass)]">
      <style>{`
        @keyframes vf-ticker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .vf-ticker-track { animation: vf-ticker 90s linear infinite; }
        .vf-ticker-track:hover { animation-play-state: paused; }
        .vf-ticker-track:focus-within { animation-play-state: paused; }
        @media (prefers-reduced-motion: reduce) { .vf-ticker-track { animation: none; } }
      `}</style>

      <div className="absolute inset-y-0 left-0 z-10 flex items-center gap-2 bg-[var(--bg)] pl-4 pr-3 sm:pl-5">
        <span className="relative flex h-2 w-2">
          {!failed ? (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-60" />
          ) : null}
          <span
            className={
              "relative inline-flex h-2 w-2 rounded-full " +
              (failed ? "bg-[var(--fg-faint)]" : "bg-[var(--success)]")
            }
          />
        </span>
        <span className="mono-label whitespace-nowrap">
          {failed
            ? items.length > 0
              ? "Transfers, last received"
              : "Transfers unavailable"
            : "Live transfers"}
        </span>
      </div>

      {items.length === 0 ? (
        <span
          className={
            "font-mono text-xs text-[var(--fg-faint)] " +
            (failed ? "pl-60 sm:pl-64" : "pl-36 sm:pl-44")
          }
          role={failed ? "status" : undefined}
        >
          {failed
            ? "Live transfer data unavailable right now."
            : "Reading Arc mainnet..."}
        </span>
      ) : (
        <div className="vf-ticker-track flex whitespace-nowrap pl-32 sm:pl-40">
          {row("a")}
          {row("b")}
        </div>
      )}

      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-[var(--bg)] to-transparent" />
    </div>
  );
}
