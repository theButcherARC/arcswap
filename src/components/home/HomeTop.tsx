"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useAccount, useReadContracts } from "wagmi";
import { formatUnits } from "viem";
import { TOKENS } from "@/constants/tokens";
import { ROUTES } from "@/constants/routes";

/**
 * Flat balance coin disc, drawn locally with no external image and
 * no shadow or sheen overlay. USDC and cirBTC use the local coin art
 * already in public/coins; EURC is a drawn disc with the euro sign.
 */
function BalanceCoin({ symbol, size = 40 }: { symbol: string; size?: number }) {
  if (symbol === "EURC") {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-mono font-bold text-white"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.52) }}
        aria-hidden="true"
      >
        {"€"}
      </span>
    );
  }
  const src = symbol === "cirBTC" ? "/coins/btc.svg" : "/coins/usdc.svg";
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" width={size} height={size} className="rounded-full" loading="lazy" />
    </span>
  );
}

const QUICK_ACTION_ICONS: Record<string, ReactNode> = {
  batch: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22l-4-9-9-4Z" />
    </svg>
  ),
  ai: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z" />
    </svg>
  ),
  schedule: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  ),
  live: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12h4l3 8 4-16 3 8h4" />
    </svg>
  ),
};

const ERC20_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

function fmtBal(
  v: bigint | undefined,
  decimals: number,
  maxFrac = 2,
): string {
  if (v === undefined) return "...";
  const n = Number(formatUnits(v, decimals));
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  });
}

export function HomeTop() {
  const { address, isConnected } = useAccount();

  const { data } = useReadContracts({
    contracts: address
      ? [
          {
            address: TOKENS.USDC.address as `0x${string}`,
            abi: ERC20_ABI,
            functionName: "balanceOf",
            args: [address],
          },
          {
            address: TOKENS.EURC.address as `0x${string}`,
            abi: ERC20_ABI,
            functionName: "balanceOf",
            args: [address],
          },
          {
            address: TOKENS.cirBTC.address as `0x${string}`,
            abi: ERC20_ABI,
            functionName: "balanceOf",
            args: [address],
          },
        ]
      : [],
    query: { enabled: !!address, refetchInterval: 20000 },
  });

  const balances = [
    {
      symbol: "USDC",
      label: "USDC balance",
      value: fmtBal(data?.[0]?.result as bigint | undefined, TOKENS.USDC.decimals),
    },
    {
      symbol: "EURC",
      label: "EURC balance",
      value: fmtBal(data?.[1]?.result as bigint | undefined, TOKENS.EURC.decimals),
    },
    {
      symbol: "cirBTC",
      label: "cirBTC balance",
      value: fmtBal(
        data?.[2]?.result as bigint | undefined,
        TOKENS.cirBTC.decimals,
        6,
      ),
    },
  ];

  return (
    <div className="mb-10">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">
            Home
          </h1>
          <p className="mt-2 text-sm text-[var(--fg-muted)]">
            Your money and your people, in one place.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--glass-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--fg-muted)]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V21h14V9.5" />
          </svg>
          Home
        </span>
      </div>

      {/* Balance cards: one coin per token */}
      <div className="vf-card mb-6 grid grid-cols-1 overflow-hidden sm:grid-cols-3">
        {balances.map((b, i) => (
          <div
            key={b.symbol}
            className={`flex items-center gap-3.5 px-5 py-4 ${
              i > 0
                ? "border-t border-[var(--line)] sm:border-l sm:border-t-0"
                : ""
            }`}
          >
            <BalanceCoin symbol={b.symbol} size={40} />
            <div className="min-w-0">
              <p className="mb-1 text-xs font-medium text-[var(--fg-muted)]">{b.label}</p>
              {isConnected ? (
                <p className="truncate font-mono text-xl font-semibold text-[var(--fg)]">
                  {b.value}
                </p>
              ) : (
                <p className="text-sm text-[var(--fg-muted)]">Sign in to see your balance</p>
              )}
            </div>
          </div>
        ))}
      </div>

      <Link
        href={ROUTES.ADD_FUNDS}
        className="vf-btn-primary pressable mb-6"
      >
        Add funds to your VibeFlow wallet
      </Link>

      {/* Quick actions: pale tiles inside one white card */}
      <div className="vf-card p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { label: "Send a batch", desc: "Bulk pay in one signature", href: ROUTES.BULK_PAY, icon: "batch" },
            { label: "Describe it to the agent", desc: "The AI drafts, you review and sign", href: ROUTES.BULK_PAY_AI, icon: "ai" },
            { label: "Schedule a payment", desc: "Save a batch for later", href: ROUTES.SCHEDULED, icon: "schedule" },
            { label: "Watch Arc live", desc: "Live activity on Arc", href: ROUTES.VIBRAIN, icon: "live" },
          ].map((a) => (
            <Link
              key={a.label}
              href={a.href}
              className="flex min-h-[44px] flex-col items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-4 pressable hover:border-[var(--accent)]"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                {QUICK_ACTION_ICONS[a.icon]}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-[var(--fg)]">
                  {a.label}
                </span>
                <span className="mt-0.5 block text-[13px] leading-snug text-[var(--fg-muted)]">
                  {a.desc}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
