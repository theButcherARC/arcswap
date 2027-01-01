"use client";

import { authFetch } from "@/lib/appFetch";
import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { parseUnits, createPublicClient, http } from "viem";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { usePasswordOnlySession } from "@/hooks/usePasswordOnlySession";
import { useBulkPay } from "@/hooks/useBulkPay";
import { toast } from "sonner";
import { usePrivy } from "@privy-io/react-auth";
import { toChecksumAddress } from "@/utils/address";
import { isValidAddress } from "@/utils/address";
import { parseTokenAmount } from "@/utils/format";
import { TOKENS, BULK_PAY_MAX_RECIPIENTS } from "@/constants/tokens";
import { DEFAULT_CHAIN } from "@/constants/chains";
import { BATCHPAY_CHUNK_SIZE } from "@/services/bulkPayService";
import { loadPaidRecipientAddresses } from "@/lib/paidHistory";
import { effectiveMemo, type ReviewLine } from "@/lib/bulkPayReview";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Segmented } from "@/components/ui/Segmented";
import BulkPaySuccess from "./BulkPaySuccess";
import RecipientRow from "./RecipientRow";
import ReviewFlags from "./ReviewFlags";
import ExactTotalCard from "./ExactTotalCard";
import type { Recipient, InputMode } from "@/types/bulkPay";

/* --------------------------------------------------------------- */
/*  Gas Estimate Hook                                               */
/* --------------------------------------------------------------- */

const arcPublicClient = createPublicClient({
  chain: DEFAULT_CHAIN,
  transport: http(DEFAULT_CHAIN.rpcUrls.default.http[0]),
});

// disperse() does a pull plus one transfer per recipient; heavier than
// the retired plain-transfer path, so the per-recipient estimate is up.
const GAS_PER_RECIPIENT = 85_000n;

function useGasEstimate(recipientCount: number) {
  const [gasUsd, setGasUsd] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const abortRef = useRef(false);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (recipientCount === 0) {
      setGasUsd(null);
      return;
    }
    abortRef.current = false;
    setLoading(true);

    arcPublicClient.getGasPrice().then((gasPrice) => {
      if (abortRef.current) return;
      // gasPrice is in wei (18 decimals). Arc native currency is USDC with 6 decimals,
      // but the chain represents 1 USDC as 1e18 at the EVM level.
      // Formula: (gasPrice * GAS_PER_RECIPIENT * count) / 1e18 = USDC value
      const totalWei = gasPrice * GAS_PER_RECIPIENT * BigInt(recipientCount);
      const usd = Number(totalWei) / 1e18;
      setGasUsd(usd);
      setLoading(false);
    }).catch(() => {
      if (abortRef.current) return;
      setGasUsd(null);
      setLoading(false);
    });

    return () => {
      abortRef.current = true;
    };
  }, [recipientCount, tick]);

  return { gasUsd, loading, refresh };
}

/* --------------------------------------------------------------- */
/*  Helpers                                                        */
/* --------------------------------------------------------------- */

function createRecipient(): Recipient {
  return {
    id: crypto.randomUUID(),
    name: "",
    address: "",
    percentageInput: "",
    percentage: null,
    amountInput: "",
    amount: null,
  };
}

/* --------------------------------------------------------------- */
/*  Main Component                                                  */
/* --------------------------------------------------------------- */

export default function BulkPayForm() {
  /* ---- State ---- */
  const [inputMode, setInputMode] = useState<InputMode>("percentage");
  const [totalAmountInput, setTotalAmountInput] = useState("");
  const [selectedSymbol, setSelectedSymbol] = useState<"USDC" | "EURC">("USDC");

  const HARDCODED_TOKENS = {
    USDC: { ...TOKENS.USDC, address: "0x3600000000000000000000000000000000000000" as `0x${string}` },
    EURC: { ...TOKENS.EURC, address: "0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a" as `0x${string}`, decimals: 6 },
  };

  const token = HARDCODED_TOKENS[selectedSymbol];
  const [recipients, setRecipients] = useState<Recipient[]>([createRecipient()]);

  const [memo, setMemo] = useState("");
  const [nameAsMemo, setNameAsMemo] = useState(true);
  const [showReview, setShowReview] = useState(false);
  const [showMemo, setShowMemo] = useState(false);
  const reviewRef = useRef<HTMLDivElement>(null);
  const { authenticated: signedIn } = usePrivy();
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleMsg, setScheduleMsg] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const [loadedScheduleId, setLoadedScheduleId] = useState<string | null>(null);

  const { executeBulkPay, status, txHash, result, error, reset } = useBulkPay();

  const isSending =
    status === "preparing" ||
    status === "approving" ||
    status === "sending" ||
    status === "reconciling";

  /* ---- Scroll the review step into view when it opens ---- */
  useEffect(() => {
    if (showReview) {
      reviewRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [showReview]);

  /* ---- Load a scheduled batch when opened from the dashboard ---- */
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("schedule");
    if (!id) return;
    (async () => {
      try {
        const res = await authFetch("/api/scheduled-batches");
        if (!res.ok) return;
        const data = await res.json();
        const item = (data.schedules || []).find(
          (s: { id: string }) => s.id === id,
        );
        if (!item || item.status !== "pending") return;
        const loaded = item.recipients as {
          name: string;
          address: string;
          amount: number;
        }[];
        if (!Array.isArray(loaded) || loaded.length === 0) return;
        setRecipients(
          loaded.map((r) => ({
            ...createRecipient(),
            name: r.name || "",
            address: r.address as Recipient["address"],
            amount: r.amount,
            amountInput: String(r.amount),
          })),
        );
        setInputMode("amount");
        setSelectedSymbol(item.tokenSymbol === "EURC" ? "EURC" : "USDC");
        if (item.memo) setMemo(item.memo);
        setLoadedScheduleId(item.id);
      } catch {
        // A schedule that fails to load just leaves the empty form
      }
    })();
  }, []);

  /* ---- Mark a loaded schedule as sent once its payment succeeds ---- */
  useEffect(() => {
    if (status !== "success" || !loadedScheduleId) return;
    authFetch("/api/scheduled-batches/" + loadedScheduleId, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "sent", txHash: txHash || undefined }),
    }).catch(() => {});
    setLoadedScheduleId(null);
  }, [status, loadedScheduleId, txHash]);

  /* ---- Total amount for hint calculations ---- */
  const totalAmountForHint = useMemo(() => {
    if (inputMode === "amount") {
      return recipients.reduce((sum, r) => sum + (r.amount || 0), 0);
    }
    return parseFloat(totalAmountInput) || 0;
  }, [recipients, inputMode, totalAmountInput]);

  /* ---- Summary calculations ---- */
  const summaryData = useMemo(() => {
    const count = recipients.length;
    let total: number;
    let allocatedValue: number;
    let allocatedLabel: string;
    let isFullyAllocated: boolean;
    let isOverAllocated: boolean;
    let validCount: number;

    if (inputMode === "amount") {
      total = recipients.reduce((sum, r) => sum + (r.amount || 0), 0);
      allocatedValue = total;
      allocatedLabel = "$" + formatMoney(total);
      isFullyAllocated = recipients.every(
        (r) => r.amount !== null && r.amount > 0
      );
      isOverAllocated = false;
      validCount = recipients.filter(
        (r) => isValidAddress(r.address) && r.amount !== null && r.amount > 0
      ).length;
    } else {
      total = parseFloat(totalAmountInput) || 0;
      const pctSum = recipients.reduce(
        (sum, r) => sum + (r.percentage || 0),
        0
      );
      allocatedValue = pctSum;
      allocatedLabel = pctSum.toFixed(1) + "%";
      isFullyAllocated = Math.abs(pctSum - 100) < 0.5 && total > 0;
      isOverAllocated = pctSum > 100.5;
      validCount = recipients.filter(
        (r) =>
          isValidAddress(r.address) &&
          r.percentage !== null &&
          r.percentage > 0
      ).length;
    }

    const fee = Math.max(total * 0.002, 0.01);

    return {
      total,
      count,
      validCount,
      fee,
      allocatedValue,
      allocatedLabel,
      isFullyAllocated,
      isOverAllocated,
    };
  }, [recipients, inputMode, totalAmountInput]);

  /* ---- Recipients that will actually be paid (valid rows only) ---- */
  const reviewRecipients = useMemo(() => {
    return recipients
      .filter((r) => {
        const addrOk = isValidAddress(r.address);
        if (inputMode === "amount") {
          return addrOk && r.amount !== null && r.amount > 0;
        }
        return addrOk && r.percentage !== null && r.percentage > 0;
      })
      .map((r) => ({
        ...r,
        displayAmount:
          inputMode === "amount"
            ? r.amount || 0
            : ((parseFloat(totalAmountInput) || 0) * (r.percentage || 0)) / 100,
      }));
  }, [recipients, inputMode, totalAmountInput]);

  /* ---- Review-step data: flags, exact total, chunk count ---- */
  const reviewLines: ReviewLine[] = useMemo(
    () =>
      reviewRecipients.map((r, i) => ({
        row: i + 1,
        name: r.name || "",
        address: typeof r.address === "string" ? r.address : "",
        amount: r.displayAmount,
      })),
    [reviewRecipients],
  );

  // Reload the paid history each time the review opens, so recipients
  // paid in an earlier batch today are not flagged as first-time.
  const knownAddresses = useMemo(
    () => (showReview ? loadPaidRecipientAddresses() : new Set<string>()),
    [showReview],
  );

  const reviewTotal = useMemo(
    () => reviewRecipients.reduce((sum, r) => sum + r.displayAmount, 0),
    [reviewRecipients],
  );
  const reviewFee = Math.max(reviewTotal * 0.002, 0.01);
  const reviewChunkCount = Math.max(
    1,
    Math.ceil(reviewRecipients.length / BATCHPAY_CHUNK_SIZE),
  );

  /* ---- Gas estimate ---- */
  const { gasUsd, loading: gasLoading, refresh: refreshGas } = useGasEstimate(summaryData.validCount);

  /* ---- Can send validation ---- */
  const canSend = useMemo(() => {
    if (isSending) return false;
    if (recipients.length === 0) return false;

    const hasValid = recipients.some((r) => {
      const addrOk = isValidAddress(r.address);
      if (inputMode === "amount") {
        return addrOk && r.amount !== null && r.amount > 0;
      }
      return addrOk && r.percentage !== null && r.percentage > 0;
    });
    if (!hasValid) return false;

    if (inputMode === "percentage") {
      const totalNum = parseFloat(totalAmountInput);
      if (!totalNum || totalNum <= 0) return false;
      const pctSum = recipients.reduce(
        (sum, r) => sum + (r.percentage || 0),
        0
      );
      if (Math.abs(pctSum - 100) > 1) return false;
    } else {
      const sumAmt = recipients.reduce((s, r) => s + (r.amount || 0), 0);
      if (sumAmt <= 0) return false;
    }

    return true;
  }, [recipients, inputMode, totalAmountInput, isSending]);

  /* ---- Recipient handlers ---- */
  const addRecipient = useCallback(() => {
    setRecipients((prev) => {
      if (prev.length >= BULK_PAY_MAX_RECIPIENTS) return prev;
      return [...prev, createRecipient()];
    });
  }, []);

  const removeRecipient = useCallback(
    (id: string) => {
      if (recipients.length <= 1) return;
      const index = recipients.findIndex((r) => r.id === id);
      if (index === -1) return;
      const removed = recipients[index];
      setRecipients(recipients.filter((r) => r.id !== id));
      // Undo window: the row is restorable until the toast closes.
      toast("Recipient removed", {
        id: `undo-remove-${removed.id}`,
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            setRecipients((current) => {
              if (current.some((r) => r.id === removed.id)) return current;
              const next = [...current];
              next.splice(Math.min(index, next.length), 0, removed);
              return next;
            });
          },
        },
      });
    },
    [recipients],
  );

  const handleNameChange = useCallback((id: string, value: string) => {
    setRecipients((prev) =>
      prev.map((r) => (r.id === id ? { ...r, name: value } : r))
    );
  }, []);

  const handleAddressChange = useCallback((id: string, value: string) => {
    setRecipients((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, address: value as Recipient["address"] } : r
      )
    );
  }, []);

  const handlePercentageChange = useCallback(
    (id: string, value: string) => {
      setRecipients((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const parsed = parseFloat(value);
          return {
            ...r,
            percentageInput: value,
            percentage: isNaN(parsed) || value.trim() === "" ? null : parsed,
          };
        })
      );
    },
    []
  );

  const handleMemoChange = useCallback((id: string, value: string) => {
    setRecipients((prev) =>
      prev.map((r) => (r.id === id ? { ...r, memo: value } : r))
    );
  }, []);

  const handleAmountChange = useCallback((id: string, value: string) => {
    setRecipients((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const parsed = parseFloat(value);
        return {
          ...r,
          amountInput: value,
          amount: isNaN(parsed) || value.trim() === "" ? null : parsed,
        };
      })
    );
  }, []);

  /* ---- Form submit ---- */
  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!canSend) return;

      /* ---- First submit only opens the review step ---- */
      if (!showReview) {
        setShowReview(true);
        return;
      }

      const validRecipients = recipients.filter((r) => {
        const addrOk = isValidAddress(r.address);
        if (inputMode === "amount") {
          return addrOk && r.amount !== null && r.amount > 0;
        }
        return addrOk && r.percentage !== null && r.percentage > 0;
      });

      if (validRecipients.length === 0) return;

      let totalAmountRaw: bigint;

      if (inputMode === "amount") {
        const totalNum = validRecipients.reduce(
          (sum, r) => sum + (r.amount || 0),
          0
        );
        try {
          totalAmountRaw = parseUnits(
            totalNum.toFixed(token.decimals),
            token.decimals
          );
        } catch {
          return;
        }
      } else {
        const parsed = parseTokenAmount(totalAmountInput, token.decimals);
        if (parsed === null) return;
        totalAmountRaw = parsed;
      }

      const transfers = validRecipients.map((r) => {
        let amount: bigint;

        if (inputMode === "amount") {
          try {
            amount = parseUnits(
              (r.amount || 0).toFixed(token.decimals),
              token.decimals
            );
          } catch {
            amount = 0n;
          }
        } else {
          const basisPoints = Math.round((r.percentage || 0) * 100);
          amount =
            (totalAmountRaw * BigInt(basisPoints)) / 10_000n;
        }

        let checksumAddr: string;
        try {
          checksumAddr = toChecksumAddress(r.address) || r.address;
        } catch {
          checksumAddr = r.address;
        }

        return {
          address: checksumAddr as Address,
          amount,
          name: r.name,
          memo: effectiveMemo(r.name, r.memo, nameAsMemo) || undefined,
        };
      });

      await executeBulkPay({
        totalAmount: totalAmountRaw,
        token,
        recipients: transfers,
        batchMemo: memo.trim() || undefined,
      });
    },
    [canSend, recipients, inputMode, totalAmountInput, token, executeBulkPay, showReview, nameAsMemo, memo]
  );

  /* ---- Save this batch as a scheduled payment ---- */
  const handleSaveSchedule = useCallback(async () => {
    setScheduleMsg("");
    setScheduleError("");
    if (!scheduleDate) {
      setScheduleError("Pick a date and time first.");
      return;
    }
    if (reviewRecipients.length === 0) {
      setScheduleError("Add at least one valid recipient first.");
      return;
    }
    setScheduleSaving(true);
    try {
      const res = await authFetch("/api/scheduled-batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tokenSymbol: selectedSymbol,
          recipients: reviewRecipients.map((r) => ({
            name: r.name || "",
            address: r.address,
            amount: Number(r.displayAmount.toFixed(2)),
          })),
          memo: memo.trim() || undefined,
          scheduledFor: new Date(scheduleDate).toISOString(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "Could not save the schedule.");
      }
      setScheduleMsg(
        "Saved. Find it on your dashboard under Scheduled payments.",
      );
    } catch (err) {
      setScheduleError(
        err instanceof Error ? err.message : "Could not save the schedule.",
      );
    }
    setScheduleSaving(false);
  }, [scheduleDate, reviewRecipients, selectedSymbol, memo]);

  const atMaxRecipients = recipients.length >= BULK_PAY_MAX_RECIPIENTS;
  const { isConnected } = useAccount();
  const passwordOnly = usePasswordOnlySession();

  /* ================================================================ */
  /*  RENDER - single return, ternary for success state               */
  /* ================================================================ */
  return (
    <div className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10">
      {status === "success" ? (
        <BulkPaySuccess
          txHash={txHash || ""}
          onReset={reset}
          tokenSymbol={selectedSymbol}
          result={result}
        />
      ) : (
        <div className="mx-auto max-w-3xl px-2 sm:px-4 lg:max-w-6xl">
          {/* ===================== SECTION 1: PAGE HEADER ===================== */}
          <PageHeader
            title="Quick Pay"
            subtitle={
              selectedSymbol === "USDC"
                ? "Send USDC to your entire team in one batch"
                : "Send EURC to your entire team in one batch"
            }
            badge="Quick Pay"
            badgeIcon={
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 2 11 13" />
                <path d="M22 2 15 22l-4-9-9-4Z" />
              </svg>
            }
          />

          {/* Pay page nav tabs */}
          <nav aria-label="Pay pages" className="mb-7 flex items-center gap-1 border-b border-[var(--line)]">
            <span aria-current="page" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-[var(--accent)] text-[var(--fg)] bg-black/[0.03]">
              Quick Pay
            </span>
            <Link href="/bulk-pay/ai" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]">
              AI
            </Link>
            <Link href="/bulk-pay/upload" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]">
              CSV Upload
            </Link>
          </nav>

          {/* Wallet requirement banner (shown until connected) */}
          {!isConnected ? (
            <div className="vf-card mb-7 flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
                  <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
                  <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
                </svg>
              </span>
              <p className="flex-1 text-sm text-[var(--fg-muted)]">
                <span className="font-semibold text-[var(--fg)]">Your VibeFlow wallet signs this batch.</span>{" "}
                {passwordOnly
                    ? "You signed in with your password, which opens your account only. Sign in with X or Google to sign payments."
                    : "It is getting ready, or its balance is empty. Add funds first if you need USDC."}
              </p>
              <Link href="/add-funds" className="vf-btn-ghost pressable shrink-0">
                Add funds
              </Link>
            </div>
          ) : null}

          <form onSubmit={handleSubmit}>
            <div className="lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-6">
            <div className="min-w-0">
            <div className="vf-card p-5 sm:p-7">
            {/* ===================== CARD HEADER: RECIPIENTS ===================== */}
            <SectionHeader
              icon={
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              }
              title="Recipients"
              subtitle="Paste each person's wallet address (it starts with 0x). If they have a VibeID, you can type their @handle instead and the address fills in for you."
              right={
                <button
                  type="button"
                  onClick={addRecipient}
                  disabled={atMaxRecipients || isSending}
                  className="vf-btn-ghost pressable disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add recipient
                </button>
              }
            />

            {/* Token switch + CSV link row */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <Segmented
                options={[
                  { value: "USDC", label: "USDC" },
                  { value: "EURC", label: "EURC" },
                ]}
                value={selectedSymbol}
                onChange={(v) => setSelectedSymbol(v as "USDC" | "EURC")}
                ariaLabel="Select token"
              />
              <Link href="/bulk-pay/upload" className="vf-btn-ghost pressable">
                Upload CSV
              </Link>
            </div>

            {/* ===================== DISTRIBUTION MODE ===================== */}
            <div className="mt-6 border-t border-[var(--line)] pt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-semibold text-[var(--fg)]">
                  Distribution mode
                </span>
                <Segmented
                  options={[
                    { value: "percentage", label: "Split" },
                    { value: "amount", label: "Amount" },
                  ]}
                  value={inputMode}
                  onChange={(v) => setInputMode(v as InputMode)}
                  ariaLabel="Distribution mode"
                  disabled={isSending}
                />
              </div>
              {/* Mode hint in plain words */}
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--fg-muted)]">
                {inputMode === "percentage"
                  ? "Split mode: enter one total below, then give each person a percentage of it. The percentages must add up to 100%."
                  : "Amount mode: type the exact amount each person should receive."}
              </p>
            </div>

            {/* ===================== SECTION 4: TOTAL AMOUNT (percentage mode) ===================== */}
            {inputMode === "percentage" ? (
              <div className="mt-6">
                <label htmlFor="qp-total-amount" className="vf-label">
                  Total amount to distribute
                </label>
                <div className="flex items-stretch gap-3">
                  <div className="relative flex-1">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg text-[var(--fg-faint)] font-medium pointer-events-none">
                      $                     </span>
                    <input
                      id="qp-total-amount"
                      type="text"
                      inputMode="decimal"
                      value={totalAmountInput}
                      onChange={(e) => setTotalAmountInput(e.target.value)}
                      disabled={isSending}
                      placeholder="0.00"
                      className="vf-input w-full text-[var(--fg)] placeholder:text-[var(--fg-faint)] pl-9 pr-4 py-4 text-xl font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div className="flex items-center rounded-[14px] border border-[var(--line)] bg-[var(--bg-raised)] px-4 shrink-0">
                    <span className="text-sm font-semibold text-[var(--fg-muted)]">
                      {selectedSymbol}
                    </span>
                  </div>
                </div>
                {/* Fee estimate */}
                {parseFloat(totalAmountInput) > 0 ? (
                  <div className="flex items-center gap-2 mt-3">
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 12 12"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <circle
                        cx="6"
                        cy="6"
                        r="5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        className="text-[var(--fg-faint)]"
                      />
                      <path
                        d="M6 3V6.5L8.5 8"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        className="text-[var(--fg-faint)]"
                      />
                    </svg>
                    <span className="text-xs text-[var(--fg-faint)]">
                      Protocol fee: {formatMoney(summaryData.fee)} USDC (0.2%)
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* ===================== SECTION 5: RECIPIENT ROWS ===================== */}
            <div className="mt-6 border-t border-[var(--line)] pt-6">
              {/* Column headers */}
              <div className="hidden items-center gap-3 pb-3 lg:flex">
                <div className="w-8 shrink-0" />
                <div className="min-w-[120px] flex-1">
                  <span className="text-[13px] font-semibold text-[var(--fg-muted)]">
                    Recipient
                  </span>
                </div>
                <div className="min-w-[180px] flex-[1.5]">
                  <span className="text-[13px] font-semibold text-[var(--fg-muted)]">
                    Address
                  </span>
                </div>
                <div className="w-[150px] shrink-0 text-right">
                  <span className="text-[13px] font-semibold text-[var(--fg-muted)]">
                    {inputMode === "amount" ? "Amount" : "Percentage"}
                  </span>
                </div>
                <div className="w-11 shrink-0" />
              </div>

              {/* Recipient rows */}
              <div className="space-y-3">
                {recipients.map((recipient, i) => (
                  <RecipientRow
                    key={recipient.id}
                    recipient={recipient}
                    index={i}
                    inputMode={inputMode}
                    tokenSymbol={selectedSymbol}
                    totalAmount={totalAmountForHint}
                    onNameChange={handleNameChange}
                    onAddressChange={handleAddressChange}
                    onPercentageChange={handlePercentageChange}
                    onAmountChange={handleAmountChange}
                    onRemove={removeRecipient}
                    isDisabled={isSending}
                  />
                ))}
              </div>

              {/* Payroll memo input - collapsed until asked for */}
              {!showMemo && memo.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setShowMemo(true)}
                  className="mt-5 text-xs text-[var(--fg-faint)] underline-offset-4 transition-colors hover:text-[var(--fg)] hover:underline"
                >
                  + Add a payroll label (optional)
                </button>
              ) : (
              <div className="mt-6">
                <label className="mb-1.5 block text-[13px] font-semibold text-[var(--fg)]">
                  Payroll label <span className="font-normal text-[var(--fg-faint)]">(optional)</span>
                </label>
                <input
                  type="text"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value.slice(0, 100))}
                  disabled={isSending}
                  placeholder="e.g. July Salary, Freelancer Batch, Marketing Team"
                  maxLength={100}
                  className={
                    "vf-input w-full rounded-lg px-3.5 py-2.5 " +
                    "text-base text-[var(--fg)] placeholder:text-[var(--fg-faint)] " +
                    (isSending ? "opacity-50 cursor-not-allowed" : "")
                  }
                />
                <p className="mt-1.5 text-[0.6875rem] text-[var(--fg-faint)]">
                  Stored onchain with your transaction
                  {memo.length > 0 && (
                    <span className="ml-2 text-[var(--fg-faint)]">{memo.length}/100</span>
                  )}
                </p>
              </div>
              )}

              {/* Name-as-memo toggle */}
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[var(--fg-muted)]">
                <input
                  type="checkbox"
                  checked={nameAsMemo}
                  onChange={(e) => setNameAsMemo(e.target.checked)}
                  disabled={isSending}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                <span>
                  Use each recipient&apos;s name as their payment memo.{" "}
                  <span className="text-[var(--fg-faint)]">
                    Memos are written onchain with the payment and are
                    public forever. You can edit or clear any line&apos;s
                    memo in the review step before signing.
                  </span>
                </span>
              </label>

              {/* Add recipient button */}
              <button
                type="button"
                onClick={addRecipient}
                disabled={atMaxRecipients || isSending}
                className="vf-btn-dashed pressable mt-3"
              >
                {atMaxRecipients ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <circle
                        cx="7"
                        cy="7"
                        r="6"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M7 4.5V9.5M4.5 7H9.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                    Maximum {BULK_PAY_MAX_RECIPIENTS} recipients
                  </span>
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 14 14"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M7 1V13M1 7H13"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                    Add Recipient
                  </span>
                )}
              </button>
              {inputMode === "percentage" ? (
                <div className="mt-4 flex items-center justify-between rounded-2xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3">
                  <span className="text-[13px] text-[var(--fg-muted)]">
                    Total allocated (must equal 100%)
                  </span>
                  <span
                    className={
                      "text-sm font-semibold " +
                      (summaryData.isFullyAllocated && !summaryData.isOverAllocated
                        ? "text-[var(--data)]"
                        : summaryData.isOverAllocated
                          ? "text-[var(--danger)]"
                          : "text-[var(--fg-muted)]")
                    }
                  >
                    {summaryData.allocatedLabel}
                  </span>
                </div>
              ) : null}
            </div>
            </div>

            {/* ===================== REVIEW STEP ===================== */}
            {showReview ? (
              <div
                ref={reviewRef}
                className="vf-card mt-6 animate-pop-in p-5 sm:p-7"
              >
                <SectionHeader
                  className="mb-5"
                  icon={
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1 1 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                      <path d="m9 12 2 2 4-4" />
                    </svg>
                  }
                  title="Review this batch"
                  subtitle="Check every recipient and amount. Nothing has been sent yet."
                />

                <ExactTotalCard
                  total={reviewTotal}
                  fee={reviewFee}
                  count={reviewRecipients.length}
                  symbol={selectedSymbol}
                  currencySymbol={selectedSymbol === "EURC" ? "€" : "$"}
                  chunkCount={reviewChunkCount}
                />

                <ReviewFlags
                  lines={reviewLines}
                  knownAddresses={knownAddresses}
                  currencySymbol={selectedSymbol === "EURC" ? "€" : "$"}
                />

                <div className="overflow-hidden rounded-2xl border border-[var(--line)]">
                  <div className="max-h-96 divide-y divide-[var(--line)] overflow-y-auto">
                  {reviewRecipients.map((r) => (
                    <div key={r.id} className="px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm text-[var(--fg)] truncate" title={r.name || "Recipient"}>
                            {r.name || "Recipient"}
                          </p>
                          <p className="text-[0.6875rem] text-[var(--fg-faint)] font-mono">
                            {r.address
                              ? r.address.slice(0, 6) +
                                "..." +
                                r.address.slice(-4)
                              : "No address"}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-[var(--fg)] whitespace-nowrap">
                          {(selectedSymbol === "EURC" ? "€" : "$") +
                            formatMoney(r.displayAmount)}
                          <span className="text-[var(--fg-faint)] font-normal ml-1">
                            {selectedSymbol}
                          </span>
                        </span>
                      </div>
                      <input
                        type="text"
                        value={effectiveMemo(r.name, r.memo, nameAsMemo)}
                        onChange={(e) => handleMemoChange(r.id, e.target.value)}
                        disabled={isSending}
                        maxLength={100}
                        placeholder="Memo (optional, public onchain)"
                        aria-label={`Memo for ${r.name || "recipient"}`}
                        className="vf-input mt-1.5 w-full rounded-md px-2.5 py-2 text-base text-[var(--fg-muted)] placeholder:text-[var(--fg-faint)] disabled:opacity-40 sm:text-xs"
                      />
                    </div>
                  ))}
                  </div>
                </div>

                {summaryData.count > summaryData.validCount ? (
                  <p className="mt-3 text-xs text-[color-mix(in_srgb,var(--warn)_80%,transparent)] leading-relaxed">
                    {summaryData.count - summaryData.validCount} of your rows
                    are not in this list. A row is only paid when it has a valid
                    address and an amount above $0. Go back and fix a row if
                    someone is missing.
                  </p>
                ) : null}

                <div className="mt-4 space-y-1.5 text-xs text-[var(--fg-faint)] leading-relaxed">
                  <p>
                    Before each transaction opens in your wallet, it is
                    simulated onchain. If any payment would fail, nothing in
                    that transaction is sent and the error names the address
                    that caused it.
                  </p>
                  <p>
                    Each transaction is all or nothing: if one transfer in
                    it fails, that transaction reverts and no one in it gets
                    a partial payment.
                  </p>
                  <p>
                    After sending, every line is checked against the
                    chain&apos;s transfer records and you get a payslip
                    receipt showing each payment with its transaction link.
                  </p>
                  <p>
                    One check only you can do: a mistyped address that is still
                    a valid address cannot be detected. Make sure each address
                    belongs to the right person.
                  </p>
                </div>

                {/* Schedule for later */}
                <div className="mt-5 border-t border-[var(--line)] pt-4">
                  <SectionHeader
                    className="mb-4"
                    icon={
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v5l3 2" />
                      </svg>
                    }
                    title="Or save it for later"
                  />
                  {signedIn ? (
                    <>
                      <p className="text-xs text-[var(--fg-faint)] leading-relaxed">
                        Scheduling saves this batch to your dashboard.
                        VibeFlow cannot send it on its own, because only your
                        wallet can sign. When the date arrives, open it from
                        your dashboard, review and sign in one click.
                      </p>
                      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                        <input
                          type="datetime-local"
                          value={scheduleDate}
                          onChange={(e) => setScheduleDate(e.target.value)}
                          className="vf-input min-h-11 rounded-lg px-3.5 py-2.5 text-base text-[var(--fg)] [color-scheme:light]"
                        />
                        <button
                          type="button"
                          onClick={handleSaveSchedule}
                          disabled={scheduleSaving || !scheduleDate}
                          className="vf-btn-ghost pressable disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {scheduleSaving
                            ? "Saving..."
                            : "Save scheduled payment"}
                        </button>
                      </div>
                      {scheduleMsg ? (
                        <p className="mt-2 text-xs text-[var(--data)]">
                          {scheduleMsg}
                        </p>
                      ) : null}
                      {scheduleError ? (
                        <p className="mt-2 text-xs text-[color-mix(in_srgb,var(--danger)_80%,transparent)]">
                          {scheduleError}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-xs text-[var(--fg-faint)] leading-relaxed">
                      Sign in with your account to save this batch as a
                      scheduled payment and find it later on your dashboard.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowReview(false)}
                  className="mt-4 text-xs text-[var(--fg-faint)] underline underline-offset-4 hover:text-[var(--fg)] transition-colors"
                >
                  Back to edit
                </button>
              </div>
            ) : null}

            </div>
            {/* ===================== SECTION 6 + 7: SUMMARY + SEND ===================== */}
            <div className="mt-10 min-w-0 lg:sticky lg:top-24 lg:mt-0">
              {/* Summary + send card */}
              <div className="vf-card p-5 sm:p-7">
                <div className="flex flex-col gap-5">
                <SectionHeader
                  icon={
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
                      <path d="M8 7h8" />
                      <path d="M8 11h8" />
                      <path d="M8 15h5" />
                    </svg>
                  }
                  title="Summary"
                  subtitle="Live totals for this batch"
                />
                <div className="divide-y divide-[var(--line)]">
                  {/* Recipients */}
                  <div className="flex items-center justify-between py-3">
                    <span className="text-sm text-[var(--fg-muted)]">Recipients</span>
                    <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                      {summaryData.validCount}
                      <span className="ml-1 font-normal text-[var(--fg-faint)]">
                        of {summaryData.count}
                      </span>
                    </span>
                  </div>

                  {/* Subtotal */}
                  <div className="flex items-center justify-between py-3">
                    <span className="text-sm text-[var(--fg-muted)]">Subtotal</span>
                    <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                      {(selectedSymbol === "EURC" ? "€" : "$") +
                        formatMoney(
                          inputMode === "amount"
                            ? summaryData.total
                            : parseFloat(totalAmountInput) || 0,
                        )}
                      <span className="ml-1 font-normal text-[var(--fg-faint)]">
                        {selectedSymbol}
                      </span>
                    </span>
                  </div>

                  {/* Network fee (existing gas estimate) */}
                  <div className="flex items-center justify-between py-3">
                    <span className="text-sm text-[var(--fg-muted)]">Network fee</span>
                    <span className="flex items-center gap-1.5">
                      <span
                        key={gasUsd?.toFixed(4)}
                        className="animate-value-flash font-mono text-sm font-semibold text-[var(--fg)]"
                      >
                        {gasLoading
                          ? "..."
                          : gasUsd !== null
                            ? "~$" + gasUsd.toFixed(4)
                            : "-"}
                      </span>
                      <button
                        type="button"
                        onClick={refreshGas}
                        title="Refresh gas estimate"
                        aria-label="Refresh gas estimate"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-black/[0.04] pressable"
                      >
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 12 12"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                          className={gasLoading ? "animate-spin text-[var(--accent)]" : "text-[var(--fg-faint)]"}
                        >
                          <path d="M10.5 6A4.5 4.5 0 1 1 6 1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                          <path d="M6 1.5L8 3.5M6 1.5L8 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    </span>
                  </div>

                  {/* Protocol fee */}
                  <div className="flex items-center justify-between py-3">
                    <span className="text-sm text-[var(--fg-muted)]">Fee (0.2%)</span>
                    <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                      {(selectedSymbol === "EURC" ? "€" : "$") +
                        formatMoney(summaryData.fee)}
                    </span>
                  </div>

                </div>

                {/* Total: subtotal + protocol fee */}
                <div className="flex items-center justify-between border-t border-[var(--line)] pt-4">
                  <span className="text-[15px] font-bold text-[var(--fg)]">Total</span>
                  <span className="font-mono text-lg font-bold text-[var(--fg)]">
                    {(selectedSymbol === "EURC" ? "€" : "$") +
                      formatMoney(
                        (inputMode === "amount"
                          ? summaryData.total
                          : parseFloat(totalAmountInput) || 0) +
                          summaryData.fee,
                      )}
                    <span className="ml-1 text-sm font-normal text-[var(--fg-faint)]">
                      {selectedSymbol}
                    </span>
                  </span>
                </div>

                <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-5">

              {/* Error display */}
              {status === "error" && error ? (
                <div role="alert" className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_20%,transparent)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)] px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <svg
                      className="mt-0.5 shrink-0 text-[var(--danger)]"
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <circle
                        cx="8"
                        cy="8"
                        r="6.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M8 5V8.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                      <circle cx="8" cy="11" r="0.75" fill="currentColor" />
                    </svg>
                    <div>
                      <p className="text-sm font-medium text-[var(--danger)]">
                        Transaction Failed
                      </p>
                      <p className="text-xs text-[color-mix(in_srgb,var(--danger)_70%,transparent)] mt-0.5 leading-relaxed">
                        {error}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Send button */}
              <button
                type="submit"
                disabled={!canSend}
                aria-live="polite"
                className="vf-btn-primary pressable"
              >
                {isSending ? (
                  <span className="flex items-center justify-center gap-3">
                    <svg
                      className="animate-spin"
                      width="20"
                      height="20"
                      viewBox="0 0 20 20"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <circle
                        cx="10"
                        cy="10"
                        r="8"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeOpacity="0.2"
                      />
                      <path
                        d="M10 2A8 8 0 0118 10"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                    {status === "preparing"
                      ? "Simulating batch..."
                      : status === "approving"
                        ? "Approve the exact total in MetaMask..."
                        : status === "reconciling"
                          ? "Verifying every payment onchain..."
                          : "Confirm in MetaMask..."}
                  </span>
                ) : (
                  <span className="flex flex-col items-center justify-center leading-tight">
                    <span className="flex items-center gap-2.5">
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 18 18"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M3 9H15"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                        <path
                          d="M10 4L15 9L10 14"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      {showReview
                        ? "Confirm and sign, send to " + summaryData.validCount + " wallet" + (summaryData.validCount !== 1 ? "s" : "")
                        : "Send " +
                          summaryData.validCount +
                          " payment" +
                          (summaryData.validCount !== 1 ? "s" : "")}
                    </span>
                    <span className="text-xs font-normal opacity-60 mt-0.5">
                      {(selectedSymbol === "EURC" ? "€" : "$") +
                        formatMoney(
                          inputMode === "amount"
                            ? summaryData.total
                            : parseFloat(totalAmountInput) || 0,
                        )}{" "}
                      {selectedSymbol}
                    </span>
                  </span>
                )}
              </button>

              <button
                type="button"
                disabled={summaryData.validCount === 0}
                onClick={() => {
                  const rows = [["address", "amount", "token", "status"]];
                  const seen = new Set<string>();
                  recipients.forEach((r) => {
                    const addr = (r.address || "").trim();
                    const dup = addr !== "" && seen.has(addr.toLowerCase());
                    if (addr) seen.add(addr.toLowerCase());
                    rows.push([addr, String(r.amount ?? ""), selectedSymbol, !addr ? "invalid" : dup ? "duplicate" : "ready"]);
                  });
                  const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" });
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(blob);
                  a.download = "vibeflow-batch-preview.csv";
                  a.click();
                  URL.revokeObjectURL(a.href);
                }}
                className="pressable inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--line)] px-5 text-sm font-semibold text-[var(--fg-muted)] disabled:opacity-50"
              >
                Download CSV preview
              </button>
              {summaryData.total >= 500 ? (
                <p className="rounded-lg border border-[var(--line)] px-4 py-3 text-xs leading-relaxed text-[var(--fg-muted)]">
                  Large payout: have a second person check the recipient list before you sign. A built-in second approval and cancel window are planned, not live yet, so this check is yours today.
                </p>
              ) : null}
              <p className="text-center text-xs text-[var(--fg-faint)]">
                Powered by Arc
              </p>
                </div>
                </div>
              </div>
            </div>
            </div>
          </form>

          {/* How it works - quiet footer strip */}
          <div className="mt-14 border-t border-[var(--line)] pt-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                ["01", "Add recipients", "Name, wallet address (0x, 42 characters) and amount for each person."],
                ["02", "Review the batch", "Check the full list, the total and the fee before anything is sent."],
                ["03", "Sign the batch", "You approve the exact total once, then sign. Batches over 250 recipients go in chunks of 250."],
              ].map(([step, title, body]) => (
                <div key={step} className="flex gap-3">
                  <span className="mono-label !text-[var(--accent)]">{step}</span>
                  <div>
                    <p className="text-sm font-medium text-[var(--fg)]">{title}</p>
                    <p className="mt-0.5 text-[0.6875rem] leading-relaxed text-[var(--fg-faint)]">{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
