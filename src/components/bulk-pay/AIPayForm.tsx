"use client";

import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { parseUnits } from "viem";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import Link from "next/link";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { useBulkPay } from "@/hooks/useBulkPay";
import { toast } from "sonner";
import { TOKENS, BULK_PAY_MAX_RECIPIENTS } from "@/constants/tokens";
import { isValidAddress, toChecksumAddress } from "@/utils/address";
import { parsePaymentInstruction } from "@/services/agentService";
import type { ParsedBulkPay } from "@/services/agentService";
import { BATCHPAY_CHUNK_SIZE } from "@/services/bulkPayService";
import { loadPaidRecipientAddresses } from "@/lib/paidHistory";
import { effectiveMemo, type ReviewLine } from "@/lib/bulkPayReview";
import { formatMoney } from "@/lib/money";
import BulkPaySuccess from "./BulkPaySuccess";
import RecipientRow from "./RecipientRow";
import ReviewFlags from "./ReviewFlags";
import ExactTotalCard from "./ExactTotalCard";
import type { Recipient } from "@/types/bulkPay";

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

const EXAMPLE_PROMPTS = [
  "Pay Alice 500 USDC at 0x742d35Cc6634C0532925a3b844Bc9e7595f2bD38 and Bob 300 USDC at 0x8ba1f109551bD432803012645Ac136ddd64DBA72",
  "Split 1000 USDC equally between 3 team members: Alex at 0x742d35Cc6634C0532925a3b844Bc9e7595f2bD38, Sarah at 0x8ba1f109551bD432803012645Ac136ddd64DBA72, Mike at 0xdD870fA1b7C4700F2BD7f44238821C26f7392148",
  "Pay 200 USDC to 0x742d35Cc6634C0532925a3b844Bc9e7595f2bD38 for March consulting and 150 USDC to 0x8ba1f109551bD432803012645Ac136ddd64DBA72 for design work",
];

/* --------------------------------------------------------------- */
/*  Extracted child: AI Agent Preview                               */
/* --------------------------------------------------------------- */

function AgentPreview({
  result,
  onApply,
  onDiscard,
  leaving = false,
}: {
  result: ParsedBulkPay;
  onApply: () => void;
  onDiscard: () => void;
  leaving?: boolean;
}) {
  return (
    <div
      className={
        "mt-4 rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--accent)_25%,transparent)] bg-[color-mix(in_srgb,var(--accent)_5%,transparent)] p-5 " +
        (leaving ? "animate-pop-out" : "animate-pop-in")
      }
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <div className="h-2 w-2 rounded-full bg-[var(--accent)]" />
          <span className="text-sm font-medium text-[var(--data)]">
            Parsed {result.recipients.length} recipient
            {result.recipients.length !== 1 ? "s" : ""} successfully
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDiscard}
            disabled={leaving}
            className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-black/[0.03] px-4 py-1.5 text-xs font-medium text-[var(--fg-muted)] pressable hover:border-[var(--line-strong)] hover:text-[var(--fg)]"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={onApply}
            disabled={leaving}
            className="inline-flex min-h-11 items-center rounded-full bg-[var(--accent)] px-5 py-1.5 text-xs font-semibold text-white pressable hover:opacity-90"
          >
            Apply All
          </button>
        </div>
      </div>
      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
        {result.recipients.map((r, i) => (
          <div
            key={"ai-preview-" + i}
            className="rounded-lg bg-black/[0.03] border border-[var(--line)] px-4 py-3"
          >
            <div className="flex items-center gap-3">
              <span className="text-[0.6875rem] text-[var(--fg-faint)] font-mono w-5 shrink-0">
                {i + 1}.
              </span>
              <span className="text-sm text-[var(--fg-muted)] flex-1 truncate font-medium">
                {r.name || "Unnamed"}
              </span>
              <span className="text-[0.6875rem] text-[var(--fg-faint)] font-mono truncate max-w-[120px]">
                {r.address
                  ? r.address.slice(0, 6) + "..." + r.address.slice(-4)
                  : "No address"}
              </span>
              <span className="text-sm text-[var(--accent)] font-semibold shrink-0">
                {r.amount ? "$" + r.amount : "---"}
              </span>
            </div>
            {r.memo ? (
              <p className="mt-1.5 pl-8 text-[0.6875rem] text-[var(--fg-faint)]">
                Memo:{" "}
                <span className="text-[var(--fg-muted)]">{r.memo}</span>
              </p>
            ) : null}
          </div>
        ))}
      </div>
      {result.batchMemo ? (
        <p className="mt-3 text-[0.6875rem] text-[var(--fg-faint)]">
          Batch memo:{" "}
          <span className="font-medium text-[var(--fg-muted)]">
            {result.batchMemo}
          </span>
        </p>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------- */
/*  Extracted child: Agent Loading Spinner                          */
/* --------------------------------------------------------------- */

function AgentSpinner() {
  return (
    <div className="flex items-center justify-center gap-3 py-6">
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
          strokeOpacity="0.15"
        />
        <path
          d="M10 2A8 8 0 0118 10"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-sm text-[var(--fg-muted)]">Parsing your instructions...</span>
    </div>
  );
}

/* --------------------------------------------------------------- */
/*  Main Component: AI (dedicated page)                            */
/* --------------------------------------------------------------- */

export default function AIPayForm() {
  const [selectedSymbol, setSelectedSymbol] = useState<"USDC" | "EURC">("USDC");

  const HARDCODED_TOKENS = {
    USDC: { ...TOKENS.USDC, address: "0x3600000000000000000000000000000000000000" as `0x${string}` },
    EURC: { ...TOKENS.EURC, address: "0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a" as `0x${string}`, decimals: 6 },
  };

  const token = HARDCODED_TOKENS[selectedSymbol];
  const [agentInput, setAgentInput] = useState("");
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentError, setAgentError] = useState("");
  const [agentResult, setAgentResult] = useState<ParsedBulkPay | null>(null);
  const [previewLeaving, setPreviewLeaving] = useState(false);
  const previewExitTimer = useRef<number | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [memo, setMemo] = useState("");
  const [nameAsMemo, setNameAsMemo] = useState(true);
  const [showReview, setShowReview] = useState(false);

  const { executeBulkPay, status, txHash, result, error, reset } = useBulkPay();
  const isSending =
    status === "preparing" ||
    status === "approving" ||
    status === "sending" ||
    status === "reconciling";
  const { isConnected } = useAccount();

  /* ---- Agent handlers ---- */
  // The preview leaves along the path it entered (drawer pattern):
  // Apply and Discard run their state changes immediately, but the
  // preview itself stays mounted through the pop-out and only then
  // unmounts. A fresh parse cancels a pending exit.
  const startPreviewExit = useCallback(() => {
    setPreviewLeaving(true);
    if (previewExitTimer.current !== null) {
      window.clearTimeout(previewExitTimer.current);
    }
    previewExitTimer.current = window.setTimeout(() => {
      previewExitTimer.current = null;
      setAgentResult(null);
      setPreviewLeaving(false);
    }, 200);
  }, []);

  useEffect(() => {
    return () => {
      if (previewExitTimer.current !== null) {
        window.clearTimeout(previewExitTimer.current);
      }
    };
  }, []);

  const handleParseAgent = useCallback(async () => {
    if (!agentInput.trim() || agentLoading) return;
    setAgentLoading(true);
    setAgentError("");
    if (previewExitTimer.current !== null) {
      window.clearTimeout(previewExitTimer.current);
      previewExitTimer.current = null;
    }
    setPreviewLeaving(false);
    setAgentResult(null);
    try {
      const result = await parsePaymentInstruction(agentInput.trim());
      if (result.error) {
        setAgentError(result.error);
      } else if (result.recipients.length === 0) {
        setAgentError("Could not parse any recipients from your description. Try being more specific with names, amounts, and addresses.");
      } else {
        setAgentResult(result);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to parse instructions. Please try again.";
      setAgentError(msg);
    } finally {
      setAgentLoading(false);
    }
  }, [agentInput, agentLoading]);

  const handleApplyAgent = useCallback(() => {
    if (!agentResult) return;

    const newRecipients = agentResult.recipients.map((r) => {
      const parsedAmt = r.amount ? parseFloat(r.amount) : null;
      const parsedMemo =
        typeof r.memo === "string" ? r.memo.trim().slice(0, 100) : "";
      return {
        id: crypto.randomUUID(),
        name: r.name || "",
        address: (r.address || "") as Recipient["address"],
        percentageInput: "",
        percentage: null,
        amountInput: r.amount || "",
        amount: isNaN(parsedAmt as number) ? null : (parsedAmt as number),
        // A parsed memo becomes the row's explicit memo, which wins over
        // the name-as-memo fallback at send time. When the parse gave no
        // memo the field stays undefined, so the fallback still applies.
        memo: parsedMemo ? parsedMemo : undefined,
      };
    });

    setRecipients(newRecipients);
    // A parsed batch memo fills the form's batch memo field. When the
    // parse has none, whatever the user already typed there stays as is.
    const parsedBatchMemo =
      typeof agentResult.batchMemo === "string"
        ? agentResult.batchMemo.trim().slice(0, 100)
        : "";
    if (parsedBatchMemo) {
      setMemo(parsedBatchMemo);
    }
    startPreviewExit();
    setAgentInput("");
    setShowReview(false);
  }, [agentResult, startPreviewExit]);

  const handleDiscardAgent = useCallback(() => {
    startPreviewExit();
  }, [startPreviewExit]);

  const handleExampleClick = useCallback((prompt: string) => {
    setAgentInput(prompt);
    setAgentError("");
    setAgentResult(null);
  }, []);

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

  /* ---- Derived totals (amount mode) ---- */
  const total = useMemo(
    () => recipients.reduce((sum, r) => sum + (r.amount || 0), 0),
    [recipients]
  );

  const validRecipients = useMemo(
    () =>
      recipients.filter(
        (r) => isValidAddress(r.address) && r.amount !== null && r.amount > 0
      ),
    [recipients]
  );

  const fee = Math.max(total * 0.002, 0.01);
  const atMaxRecipients = recipients.length >= BULK_PAY_MAX_RECIPIENTS;

  /* ---- Review-step data: flags, exact total, chunk count ---- */
  const validTotal = useMemo(
    () => validRecipients.reduce((sum, r) => sum + (r.amount || 0), 0),
    [validRecipients]
  );
  const reviewFee = Math.max(validTotal * 0.002, 0.01);
  const reviewLines: ReviewLine[] = useMemo(
    () =>
      validRecipients.map((r, i) => ({
        row: i + 1,
        name: r.name || "",
        address: typeof r.address === "string" ? r.address : "",
        amount: r.amount || 0,
      })),
    [validRecipients],
  );
  const knownAddresses = useMemo(
    () => (showReview ? loadPaidRecipientAddresses() : new Set<string>()),
    [showReview],
  );
  const reviewChunkCount = Math.max(
    1,
    Math.ceil(validRecipients.length / BATCHPAY_CHUNK_SIZE),
  );

  const handleMemoChange = useCallback((id: string, value: string) => {
    setRecipients((prev) =>
      prev.map((r) => (r.id === id ? { ...r, memo: value } : r))
    );
  }, []);

  const canSend = useMemo(() => {
    if (isSending) return false;
    if (validRecipients.length === 0) return false;
    if (total <= 0) return false;
    return true;
  }, [isSending, validRecipients, total]);

  /* ---- Confirm and send ---- */
  const handleConfirm = useCallback(async () => {
    if (!canSend) return;

    const totalNum = validRecipients.reduce((sum, r) => sum + (r.amount || 0), 0);

    let totalAmountRaw: bigint;
    try {
      totalAmountRaw = parseUnits(totalNum.toFixed(token.decimals), token.decimals);
    } catch {
      return;
    }

    const transfers = validRecipients.map((r) => {
      let amount: bigint;
      try {
        amount = parseUnits((r.amount || 0).toFixed(token.decimals), token.decimals);
      } catch {
        amount = 0n;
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
  }, [canSend, validRecipients, token, executeBulkPay, memo, nameAsMemo]);

  /* ================================================================ */
  /*  RENDER                                                          */
  /* ================================================================ */
  return (
    <div className="relative min-h-screen bg-[var(--bg)] pt-10 pb-16 px-4">
      {status === "success" ? (
        <BulkPaySuccess
          txHash={txHash || ""}
          onReset={reset}
          tokenSymbol={selectedSymbol}
          result={result}
        />
      ) : (
        <div className="mx-auto max-w-3xl px-2 sm:px-4">
          {/* ===================== PAGE HEADER ===================== */}
          <div className="rule-tick mb-7 pt-5 sm:mb-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <span className="mono-label mb-2 block">SYS.PAY / AI.PARSE</span>
                <h1 className="text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">
                  AI
                </h1>
                <p className="text-sm text-[var(--fg-muted)] mt-2 max-w-md">
                  Describe your payments in plain words. The AI drafts the
                  batch, you review every row, then sign once.
                </p>
              </div>

{/* Single quiet control row: token switch + CSV link */}
              <div className="flex items-center gap-4">
                <div
className="flex items-center rounded-lg border border-[var(--line)] bg-[var(--glass)] p-1"
                  role="group"
                  aria-label="Select token"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSymbol("USDC")}
                    aria-pressed={selectedSymbol === "USDC"}
                    className={
                      "flex min-h-11 items-center justify-center rounded-md px-3.5 py-1.5 text-xs font-semibold pressable " +
                      (selectedSymbol === "USDC"
                        ? "bg-[var(--fg)] text-[var(--bg)]"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]")
                    }
                  >
                    USDC
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSymbol("EURC")}
                    aria-pressed={selectedSymbol === "EURC"}
                    className={
                      "flex min-h-11 items-center justify-center rounded-md px-3.5 py-1.5 text-xs font-semibold pressable " +
                      (selectedSymbol === "EURC"
                        ? "bg-[var(--fg)] text-[var(--bg)]"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]")
                    }
                  >
                    EURC
                  </button>
                </div>
              </div>
            </div>
          </div>

{/* Pay page nav tabs */}
          <nav aria-label="Pay pages" className="mb-7 flex items-center gap-1 border-b border-[var(--line)]">
            <Link href="/bulk-pay" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]">
              Quick Pay
            </Link>
            <span aria-current="page" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-[var(--accent)] text-[var(--fg)] bg-black/[0.03]">
              AI
            </span>
            <Link href="/bulk-pay/upload" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]">
              CSV Upload
            </Link>
          </nav>

{/* Wallet requirement banner (shown until connected) */}
          {!isConnected ? (
            <div className="mb-7 flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-raised)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7a2 2 0 012-2h13a1 1 0 011 1v2M3 7v10a2 2 0 002 2h15a1 1 0 001-1v-8a1 1 0 00-1-1H5a2 2 0 01-2-2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/><circle cx="16.5" cy="14" r="1" fill="currentColor"/></svg></span>
                <p className="text-sm text-[var(--fg-muted)]">
                  <span className="font-semibold text-[var(--fg)]">Connect your wallet to send.</span>{" "}
                  MetaMask on Arc Mainnet is required before you can submit a batch.
                </p>
              </div>
              <div className="shrink-0">
                <ConnectButton />
              </div>
            </div>
          ) : null}

          {/* ===================== AI AGENT ===================== */}
          <div className="relative mb-7 border-y border-[var(--line)]">
            <div className="p-5 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3l1.9 5.6 5.6 1.9-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/></svg></span>
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--fg)]">
                      AI
                    </h2>
                    <p className="mono-label mt-0.5">
                      Describe payments in natural language
                    </p>
                  </div>
                </div>
              </div>

              <div>
{/* How it works */}
                  <div className="mb-4 grid gap-2 sm:grid-cols-3">
                    <div className="rounded-lg border border-[var(--line)] bg-black/[0.03] px-3.5 py-3">
                      <p className="font-mono text-[0.6875rem] font-semibold text-[var(--accent)]">01</p>
                      <p className="mt-1 text-xs font-semibold text-[var(--fg)]">Describe it</p>
                      <p className="mt-0.5 text-[0.6875rem] leading-relaxed text-[var(--fg-faint)]">Write who gets paid and how much, in plain words.</p>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-black/[0.03] px-3.5 py-3">
                      <p className="font-mono text-[0.6875rem] font-semibold text-[var(--accent)]">02</p>
                      <p className="mt-1 text-xs font-semibold text-[var(--fg)]">The agent drafts it</p>
                      <p className="mt-0.5 text-[0.6875rem] leading-relaxed text-[var(--fg-faint)]">It fills the batch below for you. Nothing is sent.</p>
                    </div>
                    <div className="rounded-lg border border-[var(--line)] bg-black/[0.03] px-3.5 py-3">
                      <p className="font-mono text-[0.6875rem] font-semibold text-[var(--accent)]">03</p>
                      <p className="mt-1 text-xs font-semibold text-[var(--fg)]">You review and sign</p>
                      <p className="mt-0.5 text-[0.6875rem] leading-relaxed text-[var(--fg-faint)]">Check every row, then sign once in your wallet.</p>
                    </div>
                  </div>
                  <textarea
                    value={agentInput}
                    onChange={(e) => {
                      setAgentInput(e.target.value);
                      setAgentError("");
                    }}
                    disabled={agentLoading}
                    enterKeyHint="done"
                    placeholder="Pay Alice 500 USDC at 0x... and Bob 300 USDC at 0x..."
                    rows={3}
                    className={"vf-input w-full min-h-24 px-4 py-3 leading-relaxed resize-none disabled:opacity-40 disabled:cursor-not-allowed" + (agentError ? " vf-input-error" : "")}
                  />

                  {/* Example chips */}
                  <div className="flex flex-wrap gap-2 mt-3">
                    {EXAMPLE_PROMPTS.map((prompt, i) => (
                      <button
                        key={"example-" + i}
                        type="button"
                        onClick={() => handleExampleClick(prompt)}
                        disabled={agentLoading}
                        className="inline-flex min-h-11 max-w-[260px] items-center truncate rounded-full border border-[var(--line)] bg-black/[0.03] px-3.5 py-1.5 text-[0.6875rem] text-[var(--fg-faint)] hover:border-[var(--line-strong)] hover:bg-black/[0.04] hover:text-[var(--fg)] pressable disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {prompt.slice(0, 50)}
                        {prompt.length > 50 ? "..." : ""}
                      </button>
                    ))}
                  </div>

                  <p className="mt-3 text-[0.6875rem] leading-relaxed text-[var(--fg-faint)]">
                    The AI drafts the batch from your text. Nothing is sent until you review and sign.
                  </p>

                  {/* Parse button */}
                  <button
                    type="button"
                    onClick={handleParseAgent}
                    disabled={agentLoading || !agentInput.trim()}
                    className={
                      "w-full mt-4 rounded-full px-6 py-3.5 text-sm font-semibold pressable " +
                      (agentLoading || !agentInput.trim()
                        ? "bg-black/[0.04] text-[var(--fg-faint)] cursor-not-allowed"
                        : "bg-[var(--fg)] text-[var(--bg)]")
                    }
                  >
                    {agentLoading ? (
                      <span className="flex items-center justify-center gap-2.5">
                        <svg
                          className="animate-spin"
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
                            strokeOpacity="0.2"
                          />
                          <path
                            d="M8 1.5A6.5 6.5 0 0114.5 8"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                          />
                        </svg>
                        Parsing...
                      </span>
                    ) : (
                      <span className="flex items-center justify-center gap-2">
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path
                            d="M9 2L11 6.5L16 7.5L12.5 11L13.5 16L9 13.5L4.5 16L5.5 11L2 7.5L7 6.5L9 2Z"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinejoin="round"
                          />
                        </svg>
                        Parse with AI
                      </span>
                    )}
                  </button>

                  {/* Loading state */}
                  {agentLoading ? <AgentSpinner /> : null}

                  {/* Error state */}
                  {agentError && !agentLoading ? (
                    <div className="mt-4 rounded-lg border border-[color-mix(in_srgb,var(--danger)_20%,transparent)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)] px-4 py-3">
                      <div className="flex items-start gap-2.5">
                        <svg
                          className="mt-0.5 shrink-0 text-[var(--danger)]"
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
                            d="M7 4V7.5"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                          />
                          <circle cx="7" cy="10" r="0.75" fill="currentColor" />
                        </svg>
                        <p className="text-xs text-[color-mix(in_srgb,var(--danger)_90%,transparent)] leading-relaxed">
                          {agentError}
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* Success preview */}
                  {agentResult && !agentLoading ? (
                    <AgentPreview
                      result={agentResult}
                      onApply={handleApplyAgent}
                      onDiscard={handleDiscardAgent}
                      leaving={previewLeaving}
                    />
                  ) : null}
              </div>
            </div>
          </div>

          {/* ===================== RECIPIENTS EDITOR ===================== */}
          {recipients.length > 0 ? (
            <div className="mb-7">
              <div className="flex items-center justify-between mb-4 px-1">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="9" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.5"/><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5M16 5.2a3.5 3.5 0 010 6M17.5 14.7c1.7.6 2.7 1.9 3 4.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></span>
                  <h3 className="mono-label">Recipients</h3>
                </div>
                <span className="text-xs text-[var(--fg-faint)]">
                  {recipients.length} in this batch
                </span>
              </div>

              <div className="space-y-3">
                {recipients.map((recipient, i) => (
                  <RecipientRow
                    key={recipient.id}
                    recipient={recipient}
                    index={i}
                    inputMode="amount"
                    totalAmount={total}
                    onNameChange={handleNameChange}
                    onAddressChange={handleAddressChange}
                    onPercentageChange={handlePercentageChange}
                    onAmountChange={handleAmountChange}
                    onRemove={removeRecipient}
                    isDisabled={isSending}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={addRecipient}
                disabled={atMaxRecipients || isSending}
                className={
                  "w-full mt-3 rounded-[var(--radius)] border border-dashed py-4 " +
                  "text-sm font-medium pressable " +
                  (atMaxRecipients || isSending
                    ? "border-[var(--line)] bg-black/[0.03] text-[var(--fg-faint)] cursor-not-allowed"
                    : "border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-black/[0.03] text-[var(--fg-muted)] hover:text-[var(--data)] hover:bg-[var(--accent-soft)] hover:border-[var(--accent)]")
                }
              >
                {atMaxRecipients ? "Recipient limit reached" : "Add recipient"}
              </button>

              {/* Memo */}
              <div className="mt-5">
                <div className="mb-4 flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3.5 12.5v-9h9L21 12l-8.5 8.5L3.5 12.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/><circle cx="8" cy="8" r="1.25" fill="currentColor"/></svg></span>
                  <label className="mono-label" htmlFor="ai-memo">
                    Memo (optional)
                  </label>
                </div>
                <input
                  id="ai-memo"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  maxLength={100}
                  placeholder="e.g. March payroll"
                  className="vf-input w-full px-4 py-3"
                />
                <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[var(--fg-muted)]">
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
                      memo in the review before signing.
                    </span>
                  </span>
                </label>
              </div>

              {/* Summary + actions */}
              <div className="mt-6 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--glass)] p-5">
                <div className="flex flex-wrap gap-x-10 gap-y-3">
                  <div>
                    <span className="mono-label block mb-1">Total</span>
                    <span className="text-sm font-semibold text-[var(--fg)]">
                      {"$" + formatMoney(total)}
                      <span className="text-[var(--fg-faint)] font-normal ml-1">
                        {selectedSymbol}
                      </span>
                    </span>
                  </div>
                  <div>
                    <span className="mono-label block mb-1">Protocol Fee</span>
                    <span className="text-sm font-semibold text-[var(--fg-muted)]">
                      {"$" + formatMoney(fee)}
                      <span className="text-[var(--fg-faint)] font-normal ml-1">
                        (0.2%)
                      </span>
                    </span>
                  </div>
                  <div>
                    <span className="mono-label block mb-1">Valid Recipients</span>
                    <span className="text-sm font-semibold text-[var(--fg)]">
                      {validRecipients.length}
                      <span className="text-[var(--fg-faint)] font-normal ml-1">
                        of {recipients.length}
                      </span>
                    </span>
                  </div>
                </div>

                {status === "error" && error ? (
                  <div role="alert" className="mt-4 rounded-lg border border-[color-mix(in_srgb,var(--danger)_20%,transparent)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)] px-4 py-3">
                    <p className="text-xs text-[color-mix(in_srgb,var(--danger)_90%,transparent)] leading-relaxed">{error}</p>
                  </div>
                ) : null}

                {!showReview ? (
                  <button
                    type="button"
                    onClick={() => setShowReview(true)}
                    disabled={!canSend}
                    className={
                      "w-full mt-5 px-6 py-3.5 text-sm font-semibold pressable " +
                      (!canSend
                        ? "bg-black/[0.04] text-[var(--fg-faint)] cursor-not-allowed"
                        : "bg-[var(--fg)] text-[var(--bg)]")
                    }
                  >
                    Review batch
                  </button>
                ) : (
                  <div className="mt-5 animate-pop-in border-t border-[var(--line)] pt-5">
                    <div className="mb-4 flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/><path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
                      <h3 className="mono-label">Review before you sign</h3>
                    </div>
                    {memo.trim() ? (
                      <p className="mb-3 text-xs text-[var(--fg-muted)]">
                        Batch memo:{" "}
                        <span className="font-medium text-[var(--fg)]">
                          {memo.trim()}
                        </span>{" "}
                        <span className="text-[var(--fg-faint)]">
                          (written onchain with the batch)
                        </span>
                      </p>
                    ) : null}
                    <ExactTotalCard
                      total={validTotal}
                      fee={reviewFee}
                      count={validRecipients.length}
                      symbol={selectedSymbol}
                      chunkCount={reviewChunkCount}
                    />
                    <ReviewFlags
                      lines={reviewLines}
                      knownAddresses={knownAddresses}
                    />
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {validRecipients.map((r, i) => (
                        <div
                          key={"ai-review-" + r.id}
                          className="rounded-lg bg-black/[0.03] border border-[var(--line)] px-4 py-3"
                        >
                          <div className="flex items-center gap-3">
                            <span className="text-[0.6875rem] text-[var(--fg-faint)] font-mono w-5 shrink-0">
                              {i + 1}.
                            </span>
                            <span className="text-sm text-[var(--fg-muted)] flex-1 truncate font-medium">
                              {r.name || "Unnamed"}
                            </span>
                            <span className="text-[0.6875rem] text-[var(--fg-faint)] font-mono truncate max-w-[120px]">
                              {typeof r.address === "string" && r.address.length > 10
                                ? r.address.slice(0, 6) + "..." + r.address.slice(-4)
                                : r.address}
                            </span>
                            <span className="text-sm text-[var(--accent)] font-semibold shrink-0">
                              {"$" + formatMoney(r.amount || 0)}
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
                            className="vf-input mt-2 w-full px-2.5 py-2 disabled:opacity-40"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-3 mt-5">
                      <button
                        type="button"
                        onClick={() => setShowReview(false)}
                        disabled={isSending}
                        className="rounded-full border border-[var(--line)] px-5 py-3 text-sm font-medium text-[var(--fg-muted)] pressable hover:border-[var(--line-strong)] hover:text-[var(--fg)] disabled:opacity-40"
                      >
                        Back to edit
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={isSending || !canSend}
                        aria-live="polite"
                        className={
                          "flex-1 rounded-full px-6 py-3 text-sm font-semibold pressable " +
                          (isSending || !canSend
                            ? "bg-black/[0.04] text-[var(--fg-faint)] cursor-not-allowed"
                            : "bg-[var(--accent)] text-white hover:opacity-90")
                        }
                      >
                        {status === "preparing"
                          ? "Preparing..."
                          : status === "approving"
                            ? "Approve the exact total..."
                            : status === "reconciling"
                              ? "Verifying payments onchain..."
                              : status === "sending"
                                ? "Sending..."
                                : "Confirm & Send"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
