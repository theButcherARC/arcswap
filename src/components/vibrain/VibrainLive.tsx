"use client";

import { authFetch } from "@/lib/appFetch";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/Spinner";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Segmented } from "@/components/ui/Segmented";

type Block = { number: number; timestamp: number; txCount: number };
type Transfer = {
  from: string;
  to: string;
  fromLabel: string | null;
  toLabel: string | null;
  amount: number;
  blockNumber: number;
  txHash: string;
};
type HistoryPoint = { hoursAgo: number; supply: number | null };
type VibrainData = {
  latestBlock: number;
  blockTimeSec: number;
  windowBlocks: number;
  blocks: Block[];
  transfers: Transfer[];
  stats: { transferCount: number; totalMoved: number; largest: number };
  issued: {
    total: number;
    sharePct: number | null;
    hour: { delta: number; pct: number } | null;
    day: { delta: number; pct: number } | null;
    week: { delta: number; pct: number } | null;
    month: { delta: number; pct: number } | null;
  } | null;
  fetchedAt: string;
};

const LARGE_USDC = 25000;
const REFRESH_MS = 12000;

function fmtInt(n: number): string {
  return n.toLocaleString("en-US");
}
function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
function fmtBig(n: number): string {
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
  return "$" + fmtUsd(n);
}
function fmtDelta(n: number): string {
  const sign = n >= 0 ? "+" : "-";
  const a = Math.abs(n);
  if (a >= 1e6) return sign + "$" + (a / 1e6).toFixed(1) + "M";
  if (a >= 1e3) return sign + "$" + (a / 1e3).toFixed(1) + "K";
  return sign + "$" + a.toFixed(0);
}
function shortAddr(a: string): string {
  return a.slice(0, 6) + "..." + a.slice(-4);
}
function ago(sec: number): string {
  if (sec < 60) return Math.max(1, Math.round(sec)) + "s ago";
  if (sec < 3600) return Math.round(sec / 60) + "m ago";
  return Math.round(sec / 3600) + "h ago";
}

function TokenCoinIssued() {
  return (
    <span className="hidden items-center gap-2 rounded-full border border-[var(--line)] px-3.5 py-2 sm:flex">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--success)]" />
      </span>
      <span className="mono-label">TOTAL SUPPLY · LIVE</span>
    </span>
  );
}

function Sparkline({ points }: { points: HistoryPoint[] }) {
  const vals = points
    .map((p) => p.supply)
    .filter((s): s is number => s !== null);
  if (vals.length < 2) return null;
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = max - min || 1;
  const coords = points
    .map((p, i) => {
      if (p.supply === null) return null;
      const x = (i / (points.length - 1)) * 100;
      const y = 26 - ((p.supply - min) / range) * 22;
      return x.toFixed(1) + "," + y.toFixed(1);
    })
    .filter(Boolean)
    .join(" ");
  const first = vals[0];
  const last = vals[vals.length - 1];
  const pct = first > 0 ? ((last - first) / first) * 100 : 0;
  return (
    <div className="mt-6">
      <div className="flex items-baseline justify-between">
        <p className="text-xs font-semibold text-[var(--fg-muted)]">Issued, last 24 hours (hourly)</p>
        <p className="font-mono text-xs font-semibold text-[var(--success)]">
          {(pct >= 0 ? "+" : "") + pct.toFixed(2) + "%"}
        </p>
      </div>
      <svg
        viewBox="0 0 100 28"
        preserveAspectRatio="none"
        className="mt-2 h-14 w-full"
        role="img"
        aria-label="USDC issued on Arc over the last 24 hours"
      >
        <polyline
          points={coords}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="1.4"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="flex justify-between font-mono text-[0.625rem] text-[var(--fg-faint)]">
        <span>{fmtBig(min)}</span>
        <span>{fmtBig(max)}</span>
      </div>
    </div>
  );
}

function sideText(label: string | null, addr: string): string {
  return label ? label : shortAddr(addr);
}

type GlobalFreezes = {
  asOf: string;
  source: string;
  sourceUrl: string;
  freezes: number;
  unfreezes: number;
  wallets: number;
  chains: number;
  frozenUsd: number;
  monthFreezes: number;
  monthLabel: string;
  biggest: { amount: number; chain: string; date: string; note: string };
};
type ChainFreezes = {
  id: string;
  name: string;
  explorer: string;
  frozenCount: number;
  lockedUsdc: number;
  totalFreezes: number;
  totalUnfreezes: number;
  throughBlock: number;
  events: {
    block: number;
    kind: "freeze" | "unfreeze";
    address: string;
    tx: string;
    ts: number | null;
  }[];
};
type LastFreeze = {
  chain: string;
  chainName: string;
  explorer: string;
  address: string;
  tx: string;
  ts: number | null;
  balance: number;
};
type FreezeData = {
  global: GlobalFreezes;
  chains: { arc?: ChainFreezes; ethereum?: ChainFreezes };
  lastFreeze: LastFreeze | null;
};
type CheckResult = {
  address: string;
  chain: string;
  frozen: boolean;
  balance: number;
};

function fmtDateTime(ts: number): string {
  return new Date(ts * 1000).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ChainEvents({ c }: { c: ChainFreezes }) {
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="text-base font-semibold text-[var(--fg)]">
          {c.name}
        </h3>
        <p className="flex items-center gap-x-2.5 font-mono text-xs text-[var(--fg-faint)]">
          <span>{fmtInt(c.frozenCount)} frozen</span>
          <span aria-hidden="true" className="inline-block h-3 w-px bg-[var(--line-strong)]" />
          <span>${fmtBig(c.lockedUsdc)} locked</span>
        </p>
      </div>
      <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
        {c.events.map((e, i) => (
          <div
            key={e.tx + i}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
          >
            <span
              className={
                "rounded-full px-2 py-0.5 text-[0.625rem] font-semibold text-white " +
                (e.kind === "freeze" ? "bg-[var(--danger)]" : "bg-[var(--success)]")
              }
            >
              {e.kind === "freeze" ? "FREEZE" : "UNFREEZE"}
            </span>
            <a
              href={c.explorer + "/address/" + e.address}
              target="_blank"
              rel="noopener noreferrer"
              className="link-sweep font-mono text-xs text-[var(--data)]"
            >
              {shortAddr(e.address)}
            </a>
            <span className="text-xs text-[var(--fg-faint)]">
              {e.ts ? fmtDateTime(e.ts) : "block " + fmtInt(e.block)}
            </span>
            <a
              href={c.explorer + "/tx/" + e.tx}
              target="_blank"
              rel="noopener noreferrer"
              className="link-sweep text-xs font-semibold text-[var(--data)]"
            >
              view tx
            </a>
          </div>
        ))}
        {c.events.length === 0 && (
          <p className="py-3 text-sm text-[var(--fg-faint)]">
            No events yet.
          </p>
        )}
      </div>
    </div>
  );
}

function FreezePanel() {
  const [fz, setFz] = useState<FreezeData | null>(null);
  const [addr, setAddr] = useState("");
  const [chain, setChain] = useState<"arc" | "ethereum">("arc");
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [checkErr, setCheckErr] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await authFetch("/api/vibrain/freezes", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (alive && json && json.global) setFz(json);
      } catch {
        // panel simply stays absent on failure
      }
    }
    load();
    const id = setInterval(load, 300000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  async function runCheck() {
    const a = addr.trim();
    setCheck(null);
    setCheckErr(null);
    if (!/^0x[0-9a-fA-F]{40}$/.test(a)) {
      setCheckErr(
        "That does not look like an address. Paste a full 0x address.",
      );
      return;
    }
    setChecking(true);
    try {
      const res = await authFetch(
        "/api/vibrain/freezes?chain=" +
          chain +
          "&check=" +
          encodeURIComponent(a),
        { cache: "no-store" },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "check failed");
      setCheck(json);
    } catch {
      setCheckErr("The check failed. Try again in a moment.");
    } finally {
      setChecking(false);
    }
  }

  if (!fz) return null;
  const liveChains = [fz.chains.arc, fz.chains.ethereum].filter(
    Boolean,
  ) as ChainFreezes[];
  const frozenNow = liveChains.reduce((s, c) => s + c.frozenCount, 0);
  const lockedNow = liveChains.reduce((s, c) => s + c.lockedUsdc, 0);
  const lf = fz.lastFreeze;

  return (
    <section className="vf-card mb-12 p-5 sm:p-6">
      <SectionHeader
        icon={
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10Z" />
          </svg>
        }
        title="Every USDC freeze, counted"
        right={
          <span className="inline-flex items-center gap-2 rounded-full bg-[var(--glass-strong)] px-3 py-1.5 font-mono text-[0.6875rem] font-semibold text-[var(--fg-muted)]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--success)] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--success)]" />
            </span>
            LIVE, ARC + ETHEREUM
          </span>
        }
      />
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
        Circle can freeze USDC at any address, for law enforcement or
        sanctions. The contract records every freeze and unfreeze on chain.
        Vibrain reads the Arc and Ethereum contracts live, so a new freeze
        appears here minutes after it lands, without waiting for any
        announcement.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--line)] lg:grid-cols-4">
        <div className="bg-[var(--bg)] p-4">
          <p className="font-mono text-2xl font-semibold text-[var(--fg)]">
            {fmtInt(fz.global.freezes)}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            total USDC freezes, all {fz.global.chains} chains (record to{" "}
            {fz.global.asOf})
          </p>
        </div>
        <div className="bg-[var(--bg)] p-4">
          <p className="font-mono text-2xl font-semibold text-[var(--fg)]">
            {fmtInt(frozenNow)}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            addresses frozen right now on Arc + Ethereum, read live
          </p>
        </div>
        <div className="bg-[var(--bg)] p-4">
          <p className="font-mono text-2xl font-semibold text-[var(--fg)]">
            ${fmtBig(lockedNow)}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            USDC locked at those addresses right now
          </p>
        </div>
        <div className="bg-[var(--bg)] p-4">
          <p className="font-mono text-2xl font-semibold text-[var(--fg)]">
            {fmtInt(fz.global.unfreezes)}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            unfreezes, all chains (record to {fz.global.asOf})
          </p>
        </div>
      </div>

      {lf && (
        <div className="mt-6 rounded-2xl border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_4%,transparent)] p-5">
          <p className="text-xs font-bold text-[var(--danger)]">Last freeze, live</p>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <a
              href={lf.explorer + "/address/" + lf.address}
              target="_blank"
              rel="noopener noreferrer"
              className="link-sweep font-mono text-lg font-semibold text-[var(--fg)]"
            >
              {shortAddr(lf.address)}
            </a>
            <span className="rounded-full bg-[var(--glass-strong)] px-2.5 py-1 text-[0.6875rem] font-semibold text-[var(--fg-muted)]">
              {lf.chainName}
            </span>
            <span className="text-sm text-[var(--fg-muted)]">
              {lf.ts ? fmtDateTime(lf.ts) : ""}
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            ${fmtUsd(lf.balance)} USDC is locked at this address.{" "}
            <a
              href={lf.explorer + "/tx/" + lf.tx}
              target="_blank"
              rel="noopener noreferrer"
              className="link-sweep font-semibold text-[var(--data)]"
            >
              View the freeze transaction
            </a>
          </p>
        </div>
      )}

      <div className="mt-8 max-w-xl">
        <label className="vf-label" htmlFor="vibrain-check-address">Check an address</label>
        <div className="mb-2">
          <Segmented
            options={[
              { value: "arc", label: "Arc" },
              { value: "ethereum", label: "Ethereum" },
            ]}
            value={chain}
            onChange={(v) => setChain(v as "arc" | "ethereum")}
            ariaLabel="Chain"
          />
        </div>
        <div className="flex gap-2">
          <input
            id="vibrain-check-address"
            value={addr}
            onChange={(e) => setAddr(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runCheck()}
            placeholder="0x..."
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            className="vf-input min-h-[44px] min-w-0 flex-1 px-4 font-mono outline-none sm:text-sm"
          />
          <button
            onClick={runCheck}
            disabled={checking}
            className="vf-btn-primary vf-btn-primary-auto shrink-0 pressable"
          >
            {checking ? "Checking..." : "Check"}
          </button>
        </div>
        {checkErr && <p className="mt-2 text-sm text-[var(--danger)]">{checkErr}</p>}
        {check && (
          <div className="vf-card-sub mt-3 animate-pop-in p-4">
            <p
              className={
                "text-sm font-semibold " +
                (check.frozen ? "text-[var(--danger)]" : "text-[var(--success)]")
              }
            >
              {check.frozen
                ? "FROZEN on " +
                  (check.chain === "arc" ? "Arc" : "Ethereum") +
                  ". This address is on Circle's blacklist. Its USDC cannot move."
                : "Not frozen on " +
                  (check.chain === "arc" ? "Arc" : "Ethereum") +
                  ". This address is not on the blacklist right now."}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2.5 font-mono text-xs text-[var(--fg-muted)]">
              <span>{check.address}</span>
              <span aria-hidden="true" className="inline-block h-3 w-px bg-[var(--line-strong)]" />
              <span>balance ${fmtUsd(check.balance)} USDC</span>
              <span aria-hidden="true" className="inline-block h-3 w-px bg-[var(--line-strong)]" />
              <span>read live from the contract</span>
            </p>
          </div>
        )}
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        {fz.chains.arc && <ChainEvents c={fz.chains.arc} />}
        {fz.chains.ethereum && <ChainEvents c={fz.chains.ethereum} />}
      </div>

      <div className="mt-8 border-t border-[var(--line)] pt-6">
        <p className="mb-3 text-sm font-bold text-[var(--fg)]">The full record</p>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--fg-muted)]">
          Across every chain, about ${fmtBig(fz.global.frozenUsd)} of USDC
          has been frozen over the years, on {fmtInt(fz.global.wallets)}{" "}
          wallets. {fz.global.monthLabel}: {fmtInt(fz.global.monthFreezes)}{" "}
          freezes. The biggest single freeze: $
          {fmtInt(fz.global.biggest.amount)} on {fz.global.biggest.chain},{" "}
          {fz.global.biggest.date}, {fz.global.biggest.note}.
        </p>
        <p className="mt-2 text-xs text-[var(--fg-faint)]">
          All-chains record:{" "}
          <a
            href={fz.global.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--data)] underline"
          >
            {fz.global.source}
          </a>
          , as of {fz.global.asOf}. Arc and Ethereum figures are read live
          by Vibrain from the USDC contracts on every load.
        </p>
      </div>
    </section>
  );
}

export function VibrainLive() {
  const [data, setData] = useState<VibrainData | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [failed, setFailed] = useState(false);
  const [updatedAgo, setUpdatedAgo] = useState(0);
  const fetchedAtRef = useRef<number>(0);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await authFetch("/api/vibrain", { cache: "no-store" });
        if (!res.ok) throw new Error("bad status");
        const json = (await res.json()) as VibrainData;
        if (!alive) return;
        setData(json);
        setFailed(false);
        fetchedAtRef.current = Date.now();
        setUpdatedAgo(0);
      } catch {
        if (alive) setFailed(true);
      }
    }
    load();
    const id = setInterval(load, REFRESH_MS);
    async function loadHistory() {
      try {
        const res = await authFetch("/api/vibrain/history", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (alive && Array.isArray(json.points)) setHistory(json.points);
      } catch {
        // sparkline simply stays absent on failure
      }
    }
    loadHistory();
    const hid = setInterval(loadHistory, 300000);
    const tick = setInterval(
      () =>
        setUpdatedAgo(
          fetchedAtRef.current
            ? Math.round((Date.now() - fetchedAtRef.current) / 1000)
            : 0,
        ),
      1000,
    );
    return () => {
      alive = false;
      clearInterval(id);
      clearInterval(tick);
      clearInterval(hid);
    };
  }, []);

  const nowSec = Math.floor(Date.now() / 1000);

  return (
    <div>
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-3 sm:mb-8">
        <div className="min-w-0">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-[var(--fg)]">
            Vibrain
          </h1>
          <p className="mt-1.5 max-w-md text-[15px] leading-relaxed text-[var(--fg-muted)]">
            Live activity on Arc mainnet. Every number on this page is read
            straight from the chain.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--glass-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--fg-muted)]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent)] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
            </span>
            <span className="mono-label !text-[var(--accent)]">LIVE</span>
          </span>
          <p className="mono-label">
            {data
              ? "UPDATED " + updatedAgo + "S AGO"
              : failed
                ? "RECONNECTING"
                : "CONNECTING"}
          </p>
        </div>
      </div>

      {!data && !failed && (
        <div className="vf-card flex flex-col items-center gap-3 p-10 text-center">
          <Spinner />
          <p className="text-sm text-[var(--fg-muted)]">
            Reading the chain...
          </p>
        </div>
      )}
      {!data && failed && (
        <div className="vf-card p-10 text-center">
          <p className="text-sm text-[var(--fg-muted)]">
            Live data is not answering right now. This page retries on its
            own, nothing is cached or made up here.
          </p>
        </div>
      )}

      {data && (
        <>
          {/* USDC issued on Arc: live total supply (usdc.cool-style panel) */}
          {data.issued && (
            <div className="vf-card mb-10 p-5 sm:p-6">
              <SectionHeader
                className="mb-5"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v10" />
                    <path d="M15 9.5c-.6-1-1.7-1.5-3-1.5-1.9 0-3.2 1-3.2 2.3 0 3 6.4 1.7 6.4 4.4 0 1.3-1.4 2.3-3.2 2.3-1.4 0-2.6-.6-3.2-1.6" />
                  </svg>
                }
                title="USDC issued on Arc"
                right={<TokenCoinIssued />}
              />
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div>
                  <p className="font-mono text-5xl font-bold tracking-tight text-[var(--fg)] sm:text-6xl">
                    {fmtBig(data.issued.total)}
                  </p>
                  <p className="mt-2 font-mono text-sm text-[var(--fg-muted)]">
                    {"$" + fmtInt(Math.floor(data.issued.total))} exactly
                  </p>
                  <p className="mt-3 max-w-md text-sm text-[var(--fg-muted)]">
                    Total supply of native USDC on Arc, read live from the
                    USDC contract. Growth compares against the supply at the
                    block closest to that time.
                    {data.issued.sharePct !== null &&
                      " That is about " +
                        data.issued.sharePct.toFixed(2) +
                        "% of all USDC in circulation (global total: DefiLlama)."}
                  </p>
                  <a
                    href={
                      "https://twitter.com/intent/tweet?text=" +
                      encodeURIComponent(
                        "USDC issued on Arc: $" +
                          fmtInt(Math.floor(data.issued.total)) +
                          " and counting. Vibrain reads it live, straight from the USDC contract: ",
                      ) +
                      encodeURIComponent("https://arcswap-lac.vercel.app/vibrain")
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vf-btn-ghost mt-4 min-h-[44px] pressable"
                  >
                    Share on X
                  </a>
                </div>
              </div>
              <div className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--line)] sm:grid-cols-4">
                {(
                  [
                    ["Past hour", data.issued.hour],
                    ["Past 24 hours", data.issued.day],
                    ["Past week", data.issued.week],
                    ["Past month", data.issued.month],
                  ] as const
                )
                  .filter(([, w]) => w !== null)
                  .map(([label, w]) => (
                    <div key={label} className="bg-[var(--bg)] px-4 py-3.5">
                      <p className="mb-1 text-xs font-medium text-[var(--fg-muted)]">{label}</p>
                      <p className="font-mono text-base font-semibold text-[var(--success)]">
                        {(w!.pct >= 0 ? "+" : "") + w!.pct.toFixed(2) + "%"}
                      </p>
                      <p className="font-mono text-xs text-[var(--fg-muted)]">
                        {fmtDelta(w!.delta)}
                      </p>
                    </div>
                  ))}
              </div>
              <Sparkline points={history} />
            </div>
          )}

          <FreezePanel />

          {/* Stats strip */}
          <div className="vf-card mb-10 grid grid-cols-2 overflow-hidden lg:grid-cols-4">
            {[
              { label: "Latest block", value: fmtInt(data.latestBlock) },
              { label: "Block time", value: data.blockTimeSec.toFixed(2) + "s" },
              {
                label: "USDC moved, last ~10 min",
                value: "$" + fmtUsd(data.stats.totalMoved),
              },
              {
                label: "USDC transfers, last ~10 min",
                value: fmtInt(data.stats.transferCount),
              },
            ].map((s, i) => (
              <div
                key={s.label}
                className={
                  "px-5 py-4 " +
                  (i > 0 ? "border-l border-[var(--line)] " : "") +
                  (i >= 2 ? "max-lg:border-t max-lg:border-[var(--line)] " : "") +
                  (i === 2 ? "max-lg:border-l-0" : "")
                }
              >
                <p className="mb-1.5 text-xs font-medium text-[var(--fg-muted)]">{s.label}</p>
                <p className="font-mono text-xl font-semibold text-[var(--fg)]">
                  {s.value}
                </p>
              </div>
            ))}
          </div>

          {/* Notable moves: the window's biggest transfers as one-line stories */}
          {data.transfers.length > 0 && (
            <section className="vf-card mb-10 p-5 sm:p-6">
              <SectionHeader
                className="mb-2"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12h4l3 8 4-16 3 8h4" />
                  </svg>
                }
                title="Notable moves, last ~10 min"
              />
              <div className="divide-y divide-[var(--line)]">
                {[...data.transfers]
                  .sort((a, b) => b.amount - a.amount)
                  .slice(0, 3)
                  .map((t, i) => (
                    <a
                      key={"nm" + i}
                      href={"https://explorer.arc.io/tx/" + t.txHash}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3"
                    >
                      <span className="font-mono text-base font-semibold text-[var(--fg)]">
                        ${fmtUsd(t.amount)}
                      </span>
                      <span className="text-sm text-[var(--fg-muted)] group-hover:text-[var(--fg)]">
                        {sideText(t.fromLabel, t.from)} {" -> "}{" "}
                        {sideText(t.toLabel, t.to)}
                      </span>
                      <span className="text-xs text-[var(--fg-faint)]">
                        {ago(
                          (data.latestBlock - t.blockNumber) *
                            data.blockTimeSec,
                        )}
                      </span>
                    </a>
                  ))}
              </div>
            </section>
          )}

          <div className="grid min-w-0 gap-10 lg:grid-cols-5">
            {/* Latest blocks */}
            <section className="vf-card min-w-0 max-w-full p-5 sm:p-6 lg:col-span-2">
              <SectionHeader
                className="mb-2"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 8 12 3 3 8v8l9 5 9-5Z" />
                    <path d="m3 8 9 5 9-5" />
                    <path d="M12 13v8" />
                  </svg>
                }
                title="Latest blocks"
              />
              <div className="divide-y divide-[var(--line)]">
                {data.blocks.map((b) => (
                  <div
                    key={b.number}
                    className="flex items-center justify-between py-3"
                  >
                    <span className="font-mono text-sm text-[var(--fg)]">
                      #{fmtInt(b.number)}
                    </span>
                    <span className="text-xs text-[var(--fg-faint)]">
                      {b.txCount} tx . {ago(nowSec - b.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* USDC transfers */}
            <section className="vf-card min-w-0 max-w-full p-5 sm:p-6 lg:col-span-3">
              <SectionHeader
                className="mb-2"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M17 3l4 4-4 4" />
                    <path d="M21 7H9" />
                    <path d="m7 21-4-4 4-4" />
                    <path d="M3 17h12" />
                  </svg>
                }
                title="Recent USDC transfers"
              />
              <div className="divide-y divide-[var(--line)]">
                {data.transfers.map((t, i) => (
                  <a
                    key={t.txHash + "-" + i}
                    href={"https://explorer.arc.io/tx/" + t.txHash}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center justify-between gap-3 py-3"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-mono text-xs text-[var(--fg-muted)] group-hover:text-[var(--fg)]">
                        {sideText(t.fromLabel, t.from)} {" -> "}{" "}
                        {sideText(t.toLabel, t.to)}
                      </span>
                      <span className="mt-0.5 block text-[0.6875rem] text-[var(--fg-faint)]">
                        block #{fmtInt(t.blockNumber)} .{" "}
                        {ago((data.latestBlock - t.blockNumber) * data.blockTimeSec)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {t.fromLabel === "New USDC (mint)" && (
                        <span className="rounded-full bg-[var(--success)] px-2 py-0.5 text-[0.625rem] font-semibold text-white">
                          ISSUED
                        </span>
                      )}
                      {t.toLabel === "USDC (burn)" && (
                        <span className="rounded-full bg-[var(--danger)] px-2 py-0.5 text-[0.625rem] font-semibold text-white">
                          BURN
                        </span>
                      )}
                      {(t.fromLabel?.startsWith("VibeFlow") ||
                        t.toLabel?.startsWith("VibeFlow")) && (
                        <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[0.625rem] font-semibold text-white">
                          VIBEFLOW
                        </span>
                      )}
                      {t.amount >= LARGE_USDC && (
                        <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[0.625rem] font-semibold text-white">
                          LARGE
                        </span>
                      )}
                      <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                        {fmtUsd(t.amount)}{" "}
                        <span className="text-[var(--data)]">USDC</span>
                      </span>
                    </span>
                  </a>
                ))}
              </div>
              <p className="mt-4 text-xs text-[var(--fg-faint)]">
                Largest in window: ${fmtUsd(data.stats.largest)} USDC. Source:
                Arc mainnet RPC, refreshed every 12 seconds. Window: last{" "}
                {fmtInt(data.windowBlocks)} blocks.
              </p>
              <p className="mt-6 border-t border-[var(--line)] pt-4 text-xs leading-relaxed text-[var(--fg-faint)]">
                How to check this yourself: every figure on this page is read
                live from the Arc mainnet RPC when you load it. Issued is the
                totalSupply of the{" "}
                <a
                  href="https://explorer.arc.io/token/0x3600000000000000000000000000000000000000"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--data)] underline"
                >
                  native USDC contract
                </a>
                ; growth windows compare against the supply at the block
                closest to that time; the 24 hour line uses hourly archive
                reads. Nothing on this page is stored, cached or edited by
                hand.
              </p>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
