"use client";

import Link from "next/link";
import { ROUTES } from "@/constants/routes";
import { useAccount } from "wagmi";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { SectionHeader } from "@/components/ui/SectionHeader";
import useSWR from "swr";
import { useEffect, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

interface Recipient {
  name: string;
  address: string;
  amount: number;
}

interface BulkPay {
  hash: string;
  timestampMs: number;
  date: string;
  total: number;
  recipients: Recipient[];
}

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function truncateAddress(addr: string): string {
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

function truncateHash(hash: string): string {
  return hash.slice(0, 8) + "..." + hash.slice(-6);
}

function formatUsdc(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

  const ARCSCAN_V2 = "https://explorer.arc.io/api/v2";

interface V2Transfer {
  transaction_hash: string;
  timestamp: string;
  from: { hash: string };
  to: { hash: string };
  total: { value: string; decimals: string };
  token: { symbol: string };
}

/**
 * Parse a token amount from ArcScan v2.
 * The API's `total` field can return the value in one of two ways:
 *   1. As a raw integer string with decimals="6"  → divide by 10^decimals
 *   2. As an already-divided decimal string with decimals="0" or missing
 *      → use as-is
 * We detect which form by checking whether the parsed value is unrealistically
 * large (> 1,000,000) for a typical USDC transfer, meaning it is still in
 * base units, OR by using the `decimals` field from the response directly.
 */
function parseTokenAmount(value: string, decimalsStr: string): number {
  const raw = parseFloat(value ?? "0");
  if (isNaN(raw)) return 0;
  const dec = parseInt(decimalsStr ?? "0", 10);
  if (dec > 0) {
    // Value is in base units (e.g. 1000000 for 1 USDC) - divide
    return raw / Math.pow(10, dec);
  }
  // Value is already in human-readable form (e.g. "1.00")
  return raw;
}

async function fetchBulkPays(wallet: string): Promise<BulkPay[]> {
  if (!wallet) return [];

  const lower = wallet.toLowerCase();

  // Fetch ALL pages from ArcScan so volume is never under-counted
  const transfers: V2Transfer[] = [];
  let nextPageParams: string | null = null;
  let pagesFetched = 0;
  const MAX_PAGES = 20; // safety cap

  while (pagesFetched < MAX_PAGES) {
    const baseUrl: string =
      ARCSCAN_V2 +
      "/addresses/" +
      wallet +
      "/token-transfers?filter=from";
    const url: string = nextPageParams
      ? baseUrl + "&" + nextPageParams
      : baseUrl;

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("ArcScan v2 API error: " + res.status);

    const json = await res.json();
    const items: V2Transfer[] = Array.isArray(json?.items) ? json.items : [];
    transfers.push(...items);
    pagesFetched++;

    // ArcScan paginates via next_page_params - stop if no more pages
    const next = json?.next_page_params;
    if (!next || Object.keys(next).length === 0) break;
    // Serialize next_page_params as query string
    nextPageParams = new URLSearchParams(
      Object.entries(next).map(([k, v]) => [k, String(v)])
    ).toString();
  }

  // Group USDC outgoing transfers by transaction hash
  const groups = new Map<string, V2Transfer[]>();
  for (const tx of transfers) {
    if (!tx?.transaction_hash || !tx?.timestamp) continue;

    // Only USDC
    const symbol = (tx?.token?.symbol ?? "").toUpperCase();
    if (symbol && symbol !== "USDC") continue;

    const fromLower = tx?.from?.hash?.toLowerCase() ?? "";
    const toLower = tx?.to?.hash?.toLowerCase() ?? "";

    // Double-check outgoing, skip self-transfers
    if (fromLower !== lower) continue;
    if (toLower === lower) continue;

    const txHash = tx.transaction_hash.toLowerCase();
    const existing = groups.get(txHash);
    if (existing) {
      existing.push(tx);
    } else {
      groups.set(txHash, [tx]);
    }
  }

  const bulkPays: BulkPay[] = [];
  groups.forEach((txTransfers, hash) => {
    const timestampMs = new Date(txTransfers[0].timestamp).getTime();
    const recipients: Recipient[] = txTransfers.map((t, idx) => ({
      name: "Recipient " + (idx + 1),
      address: t.to.hash,
      amount: parseTokenAmount(t.total?.value ?? "0", t.total?.decimals ?? "0"),
    }));
    const total = recipients.reduce((sum, r) => sum + r.amount, 0);

    bulkPays.push({
      hash,
      timestampMs,
      date: new Date(timestampMs).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      total,
      recipients,
    });
  });

  // Sort newest first
  bulkPays.sort((a, b) => b.timestampMs - a.timestampMs);
  return bulkPays;
}

function buildVolumeData(
  bulkPays: BulkPay[]
): { day: string; volume: number }[] {
  const now = Date.now();
  const days: { day: string; start: number; end: number; volume: number }[] =
    [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now - i * 24 * 60 * 60 * 1000);
    const start = new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate()
    ).getTime();
    days.push({
      day: DAY_LABELS[d.getDay()],
      start,
      end: start + 24 * 60 * 60 * 1000,
      volume: 0,
    });
  }
  for (const bp of bulkPays) {
    for (const bucket of days) {
      if (bp.timestampMs >= bucket.start && bp.timestampMs < bucket.end) {
        bucket.volume += bp.total;
        break;
      }
    }
  }
  return days.map((b) => ({
    day: b.day,
    volume: Math.round(b.volume * 100) / 100,
  }));
}

export default function DashboardPage() {
  const { address, isConnected } = useAccount();
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncUpdated, setSyncUpdated] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const swrKey = isConnected && address ? address.toLowerCase() : null;

  const { data: bulkPays, error, isLoading, mutate } = useSWR(swrKey, fetchBulkPays, {
    revalidateOnFocus: false,
  });

  // Auto-refresh every 30 seconds
  useEffect(() => {
    if (!isConnected || !address) return;
    const interval = setInterval(() => { mutate(); }, 30000);
    return () => clearInterval(interval);
  }, [isConnected, address, mutate]);

  // Manual sync - directly calls API then updates SWR cache
  async function handleSync() {
    setSyncLoading(true);
    setSyncError(null);
    try {
      const freshData = await fetchBulkPays(swrKey ?? "");
      mutate(freshData, false);
      setSyncUpdated(true);
      setTimeout(() => setSyncUpdated(false), 3000);
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      setSyncError(errorMsg);
      setTimeout(() => setSyncError(null), 4000);
    }
    setSyncLoading(false);
  }

  const payments = bulkPays ?? [];
  const lastBulkPay = payments[0] ?? null;
  const volumeData = buildVolumeData(payments);

  const totalVolume = payments.reduce((sum, bp) => sum + bp.total, 0);
  const totalRecipients = payments.reduce((sum, bp) => sum + bp.recipients.length, 0);

  const stats: {
    label: string;
    raw: number;
    format: (n: number) => string;
    sub: string;
    icon: ReactNode;
  }[] = [
    {
      label: "Last Payment",
      raw: lastBulkPay ? lastBulkPay.total : 0,
      format: (n) => "$" + formatUsdc(n),
      sub: "USDC",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M18 12a2 2 0 0 0 0 4h4v-4h-4z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      label: "Last Recipients",
      raw: lastBulkPay ? lastBulkPay.recipients.length : 0,
      format: (n) => String(Math.round(n)),
      sub: "addresses",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="9" cy="7" r="4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      label: "Total Volume",
      raw: totalVolume,
      format: (n) => "$" + formatUsdc(n),
      sub: "USDC",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3 3v18h18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 15v3M12 10v8M17 6v12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      label: "Total Recipients",
      raw: totalRecipients,
      format: (n) => String(Math.round(n)),
      sub: "all payments",
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="9" cy="7" r="4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
  ];

  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-28 sm:px-6 lg:px-8">
      <div className="relative mx-auto flex w-full max-w-5xl flex-col gap-6">
        {/* Header */}
        <header className="animate-settle-in flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-balance text-[30px] font-bold leading-tight tracking-tight text-[var(--fg)]">
              Dashboard
            </h1>
            <div className="flex items-center gap-2">
              <button
                onClick={handleSync}
                disabled={syncLoading || isLoading || !isConnected}
                title={!isConnected ? "Sign in to sync" : "Refresh dashboard data"}
                className="vf-btn-ghost pressable hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Refresh dashboard data"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className={syncLoading ? "animate-spin" : ""}
                  aria-hidden="true"
                >
                  <path
                    d="M23 4v6h-6M1 20v-6h6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M3.51 9a9 9 0 0 1 14.85-3.36M20.49 15a9 9 0 0 1-14.85 3.36"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>Sync</span>
              </button>
              {syncError && (
                <div role="alert" className="text-xs text-[var(--danger)] max-w-xs truncate">
                  Error: {syncError}
                </div>
              )}
              {syncUpdated && !syncError && (
                <div aria-live="polite" className="text-xs text-[var(--data)]">
                  Updated just now
                </div>
              )}
            </div>
          </div>
          <p className="text-[15px] leading-relaxed text-[var(--fg-muted)]">
            Payment history and analytics
          </p>
        </header>

        {error && (
          <section
            aria-label="Data fetch error"
            className="animate-settle-in glass-panel border-[color-mix(in_srgb,var(--danger)_30%,transparent)] px-5 sm:px-6 py-4"
          >
            <div className="flex items-start gap-3">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="flex-shrink-0 text-[var(--danger)] mt-0.5" aria-hidden="true">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2"/>
                <path d="M12 8v4M12 16h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
              <div className="flex-1">
                <p className="text-sm font-medium text-[var(--danger)]">Failed to load dashboard data</p>
                <p className="mt-1 text-xs text-[color-mix(in_srgb,var(--danger)_70%,transparent)]">{error instanceof Error ? error.message : "An error occurred while fetching your transaction history"}</p>
              </div>
            </div>
          </section>
        )}

        {!isConnected ? (
          <section
            aria-label="Sign in required"
            className="animate-settle-in delay-100 glass-panel px-6 sm:px-8 py-16 sm:py-20 text-center"
          >
            <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <svg className="animate-pulse" width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M18 12a2 2 0 0 0 0 4h4v-4h-4z" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <h2 className="text-lg sm:text-xl font-semibold text-[var(--fg)]">
              Sign in to see your dashboard
            </h2>
            <p className="mt-2 text-sm text-[var(--fg-muted)] max-w-sm mx-auto">
              Your payment history and transaction analytics live with your VibeFlow wallet.
            </p>
            <div className="mt-6 flex justify-center">
              <Link href="/welcome" className="vf-btn-primary pressable">
                Sign in
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* Stats: hidden when empty so zero cards do not fill space */}
            {(isLoading || payments.length > 0) && (
            <section aria-label="Key statistics" className="animate-settle-in delay-100">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {stats.map((stat) => (
                  <div
                    key={stat.label}
                    className="vf-card p-5"
                  >
                    <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      {stat.icon}
                    </span>
                    <h3 className="mt-4 text-sm font-semibold text-[var(--fg-muted)]">{stat.label}</h3>
                    {isLoading ? (
                      <div className="skeleton mt-2 h-8 w-24" aria-hidden="true" />
                    ) : (
                      <p className="mt-1 font-mono text-[28px] font-bold leading-tight tracking-tight text-[var(--fg)]">
                        <AnimatedNumber value={stat.raw} format={stat.format} />
                      </p>
                    )}
                    <p className="mt-1 text-xs text-[var(--fg-muted)]">{stat.sub}</p>
                  </div>
                ))}
              </div>
            </section>

            )}

            {/* Volume chart: only when there is volume to show */}
            {(isLoading || payments.length > 0) && (
            <section
              aria-label="Volume over the last 7 days"
              className="animate-settle-in delay-200 glass-panel p-5 sm:p-7"
            >
              <SectionHeader
                className="mb-6"
                icon={
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M3 3v18h18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M7 15v3M12 10v8M17 6v12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                }
                title="Volume - Last 7 Days"
                right={
                  <span className="inline-flex items-center rounded-full bg-[var(--glass-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--fg-muted)]">
                    USDC
                  </span>
                }
              />
              <p className="sr-only">Total volume in the last 7 days: {formatUsdc(volumeData.reduce((sum, d) => sum + d.volume, 0))} USDC.</p>
              <div className="h-64 w-full sm:h-72" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={volumeData}
                    margin={{ top: 4, right: 4, bottom: 0, left: -12 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(11,13,22,0.08)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="day"
                      stroke="rgba(11,13,22,0.45)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="rgba(11,13,22,0.45)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(39,117,202,0.08)" }}
                      contentStyle={{
                        backgroundColor: "var(--bg-raised)",
                        border: "1px solid color-mix(in srgb, var(--fg) 10%, transparent)",
                        borderRadius: "12px",
                        color: "var(--fg)",
                        fontSize: "13px",
                      }}
                      labelStyle={{ color: "var(--fg-muted)" }}
                    />
                    <Bar
                      dataKey="volume"
                      name="Volume"
                      fill="var(--accent)"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={48}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            )}

            {/* Last bulk payment breakdown */}
            <section
              aria-label="Last bulk payment"
              className="animate-settle-in delay-300 glass-panel"
            >
              <div className="border-b border-[var(--line)] px-5 py-5 sm:px-6">
                <SectionHeader
                  icon={
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M5 4h14M5 9h14M5 14h9M5 19h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  }
                  title="Last Bulk Payment"
                  right={
                    lastBulkPay ? (
                      <a
                        href={"https://explorer.arc.io/tx/" + lastBulkPay.hash}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link-sweep font-mono text-xs text-[var(--data)] transition-colors"
                      >
                        {truncateHash(lastBulkPay.hash)}
                      </a>
                    ) : undefined
                  }
                />
                {lastBulkPay ? (
                  <p className="mt-2 flex flex-wrap items-center gap-x-2.5 text-sm text-[var(--fg-muted)]">
                    <span>{lastBulkPay.date}</span>
                    <span aria-hidden="true" className="inline-block h-3 w-px bg-[var(--line-strong)]" />
                    <span>{lastBulkPay.recipients.length} recipients</span>
                    <span aria-hidden="true" className="inline-block h-3 w-px bg-[var(--line-strong)]" />
                    <span className="font-mono">{formatUsdc(lastBulkPay.total)} USDC</span>
                  </p>
                ) : null}
              </div>

              {isLoading ? (
                <div className="flex flex-col gap-3 px-6 py-8" aria-label="Loading payment history">
                  <div className="skeleton h-10 w-full" />
                  <div className="skeleton h-10 w-full" />
                  <div className="skeleton h-10 w-2/3" />
                </div>
              ) : error ? (
                <div className="px-6 py-12 text-center text-sm text-[var(--danger)]">
                  Failed to load data from ArcScan. Please try again later.
                </div>
              ) : !lastBulkPay ? (
                <div className="px-6 sm:px-8 py-16 text-center">
                  <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                      <path d="M5 4h14M5 9h14M5 14h9M5 19h9" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round"/>
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-[var(--fg)]">
                    No bulk payments yet
                  </p>
                  <p className="mt-1 text-sm text-[var(--fg-muted)]">
                    Pay a team in one signature, or create a link and get paid from abroad.
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <Link href={ROUTES.BULK_PAY} className="vf-btn-primary pressable">Pay your team</Link>
                    <Link href={ROUTES.GET_PAID} className="vf-btn-ghost pressable">Create a Get Paid Link</Link>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--line)]">
                        <th
                          scope="col"
                          className="px-5 py-3 text-xs font-semibold text-[var(--fg-muted)] sm:px-6"
                        >
                          Name
                        </th>
                        <th
                          scope="col"
                          className="px-5 py-3 text-xs font-semibold text-[var(--fg-muted)] sm:px-6"
                        >
                          Address
                        </th>
                        <th
                          scope="col"
                          className="px-5 py-3 text-right text-xs font-semibold text-[var(--fg-muted)] sm:px-6"
                        >
                          Amount
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {lastBulkPay.recipients.map((r, index) => (
                        <tr
                          key={r.address + "-" + index}
                          className="border-b border-[var(--line)] transition-colors last:border-0 hover:bg-black/[0.04]"
                        >
                          <td className="whitespace-nowrap px-5 py-4 text-[var(--fg)] sm:px-6">
                            {r.name}
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 sm:px-6">
                            <a
                              href={
                                "https://explorer.arc.io/address/" +
                                r.address
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link-sweep font-mono text-xs text-[var(--accent)] transition-colors hover:text-[var(--data)]"
                            >
                              {truncateAddress(r.address)}
                            </a>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-right font-mono font-medium text-[var(--fg)] sm:px-6">
                            {formatUsdc(r.amount)} USDC
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-[var(--line)]">
                        <td
                          className="px-5 py-4 text-sm font-semibold text-[var(--fg-muted)] sm:px-6"
                          colSpan={2}
                        >
                          Total
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-right font-mono text-base font-semibold text-[var(--fg)] sm:px-6">
                          {formatUsdc(lastBulkPay.total)} USDC
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
