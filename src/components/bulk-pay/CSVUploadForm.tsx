"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { isAddress, parseUnits } from "viem";
import Link from "next/link";
import { useAccount } from "wagmi";
import BulkPaySuccess from "@/components/bulk-pay/BulkPaySuccess";
import ReviewFlags from "@/components/bulk-pay/ReviewFlags";
import ExactTotalCard from "@/components/bulk-pay/ExactTotalCard";
import { useBulkPay } from "@/hooks/useBulkPay";
import { TOKENS, BULK_PAY_MAX_RECIPIENTS } from "@/constants/tokens";
import { BATCHPAY_CHUNK_SIZE } from "@/services/bulkPayService";
import { loadPaidRecipientAddresses } from "@/lib/paidHistory";
import { capMemo, type ReviewLine } from "@/lib/bulkPayReview";
import { formatMoney } from "@/lib/money";
import { useArcNetwork } from "@/hooks/useArcNetwork";
import { useTokenBalance } from "@/hooks/useTokenBalance";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Segmented } from "@/components/ui/Segmented";
import { usePasswordOnlySession } from "@/hooks/usePasswordOnlySession";

// ─── Types ─────────────────────────────────────────────────────────────────

interface ParsedRow {
  name: string;
  address: string;
  amount: string;
  rawAmount: number;
}

interface ParseError {
  row: number;
  message: string;
}

type TokenSymbol = "USDC" | "EURC";

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Upload size guard: parsing happens on the main thread. */
const MAX_CSV_FILE_BYTES = 2 * 1024 * 1024;

function validateRow(
  raw: string[],
  rowIndex: number,
): { ok: true; row: ParsedRow } | { ok: false; error: ParseError } {
  if (raw.length < 2) {
    return { ok: false, error: { row: rowIndex, message: "Fewer than 2 columns - expected name, address, amount" } };
  }

  // Support both 2-column (address, amount) and 3-column (name, address, amount)
  let name: string;
  let address: string;
  let amountStr: string;

  if (raw.length === 2) {
    name = "Recipient";
    address = (raw[0] ?? "").trim();
    amountStr = (raw[1] ?? "").trim();
  } else {
    name = (raw[0] ?? "").trim() || "Recipient";
    address = (raw[1] ?? "").trim();
    amountStr = (raw[2] ?? "").trim();
  }

  if (!isAddress(address)) {
    return { ok: false, error: { row: rowIndex, message: `Row ${rowIndex}: "${address}" is not a valid address` } };
  }

  const amount = parseFloat(amountStr);
  if (isNaN(amount) || amount <= 0) {
    return { ok: false, error: { row: rowIndex, message: `Row ${rowIndex}: amount "${amountStr}" must be a number > 0` } };
  }

  return { ok: true, row: { name, address, rawAmount: amount, amount: amountStr } };
}


// Shared row collection for both upload paths: validates each row, then
// drops later rows that repeat an address already used (case-insensitive),
// so a copy-paste slip can never pay the same person twice in one batch.
// Valid rows are capped at the published batch limit; anything beyond it
// is reported once instead of being silently loaded.
function collectRows(data: string[][]): {
  validRows: ParsedRow[];
  errors: ParseError[];
} {
  const validRows: ParsedRow[] = [];
  const errors: ParseError[] = [];
  const seen = new Map<string, number>();
  let capReported = false;
  data.forEach((raw, i) => {
    const result = validateRow(raw, i + 1);
    if (!result.ok) {
      errors.push(result.error);
      return;
    }
    const key = result.row.address.toLowerCase();
    const firstRow = seen.get(key);
    if (firstRow !== undefined) {
      errors.push({
        row: i + 1,
        message: `Row ${i + 1}: duplicate address "${result.row.address}" (first used in row ${firstRow})`,
      });
      return;
    }
    seen.set(key, i + 1);
    if (validRows.length >= BULK_PAY_MAX_RECIPIENTS) {
      if (!capReported) {
        capReported = true;
        errors.push({
          row: i + 1,
          message: `Only the first ${BULK_PAY_MAX_RECIPIENTS.toLocaleString()} recipients were loaded. Split the file and send the rest in a second batch.`,
        });
      }
      return;
    }
    validRows.push(result.row);
  });
  return { validRows, errors };
}

// ─── Main Component ─────────────────────────────────────────────────────────

export default function CSVUploadForm() {
  const { address } = useAccount();
  const passwordOnly = usePasswordOnlySession();
  const { isCorrectNetwork, switchToArc: switchToArcNetwork } = useArcNetwork();
  const { status, txHash, result, error: txError, executeBulkPay, reset } = useBulkPay();

  const [selectedSymbol, setSelectedSymbol] = useState<TokenSymbol>("USDC");
  const [memo, setMemo] = useState("");
  const [nameAsMemo, setNameAsMemo] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [parseErrors, setParseErrors] = useState<ParseError[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [pasteContent, setPasteContent] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const token = TOKENS[selectedSymbol]!;
  const usdcBalance = useTokenBalance(TOKENS.USDC);
  const eurcBalance = useTokenBalance(TOKENS.EURC);
  const balance = selectedSymbol === "USDC" ? usdcBalance.formatted : eurcBalance.formatted;

  const totalAmount = rows.reduce((s, r) => s + r.rawAmount, 0);
  const PREVIEW_LIMIT = 10;
  const previewRows = showAll ? rows : rows.slice(0, PREVIEW_LIMIT);

  /* ---- Review-step data: flags, exact total, chunk count ---- */
  const reviewFee = Math.max(totalAmount * 0.002, 0.01);
  const reviewLines: ReviewLine[] = useMemo(
    () =>
      rows.map((r, i) => ({
        row: i + 1,
        name: r.name || "",
        address: r.address,
        amount: r.rawAmount,
      })),
    [rows],
  );
  const knownAddresses = useMemo(
    () => (rows.length > 0 ? loadPaidRecipientAddresses() : new Set<string>()),
    [rows],
  );
  const reviewChunkCount = Math.max(
    1,
    Math.ceil(rows.length / BATCHPAY_CHUNK_SIZE),
  );

  // ── CSV parser ────────────────────────────────────────────────────────────

  const processFile = useCallback((file: File) => {
    if (!file.name.endsWith(".csv") && file.type !== "text/csv") {
      setParseErrors([{ row: 0, message: "Only .csv files are accepted." }]);
      return;
    }
    // PapaParse runs on the main thread; a huge file would freeze the tab.
    if (file.size > MAX_CSV_FILE_BYTES) {
      setParseErrors([
        { row: 0, message: "That file is too large. Keep the CSV under 2 MB." },
      ]);
      return;
    }
    setFileName(file.name);
    setRows([]);
    setParseErrors([]);
    setShowAll(false);

    Papa.parse<string[]>(file, {
      skipEmptyLines: true,
      complete(results) {
        const { validRows, errors } = collectRows(results.data);

        setRows(validRows);
        setParseErrors(
          validRows.length === 0 && errors.length === 0
            ? [{ row: 0, message: "No rows found in this file." }]
            : errors,
        );
      },
    });
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    // reset input so same file can be re-uploaded
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  };

  const parseCSVText = (text: string) => {
    setRows([]);
    setParseErrors([]);
    setShowAll(false);
    setPasteContent(text);

    Papa.parse<string[]>(text, {
      skipEmptyLines: true,
      complete(results) {
        const { validRows, errors } = collectRows(results.data);

        setRows(validRows);
        setParseErrors(
          validRows.length === 0 && errors.length === 0
            ? [{ row: 0, message: "No rows found in the pasted CSV." }]
            : errors,
        );
      },
    });
  };

  const handlePaste = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    setPasteContent(text);
    if (text.trim()) {
      parseCSVText(text);
    } else {
      setRows([]);
      setParseErrors([]);
    }
  };

  // ── Send ──────────────────────────────────────────────────────────────────

  const handleSend = async () => {
    if (!rows.length) return;

    const decimals = token.decimals;
    const recipients = rows.map((r) => ({
      address: r.address as `0x${string}`,
      amount: parseUnits(r.amount, decimals),
      name: r.name,
      // The placeholder name from 2-column files is not a real name;
      // never write it onchain as a memo. Real names are capped at the
      // 100-char memo limit here, like every other send path.
      memo:
        nameAsMemo && r.name && r.name !== "Recipient"
          ? capMemo(r.name) || undefined
          : undefined,
    }));

    const totalAmountBig = recipients.reduce((s, r) => s + r.amount, 0n);

    await executeBulkPay({
      token,
      totalAmount: totalAmountBig,
      recipients,
      batchMemo: memo.trim() || undefined,
    });
  };

  // ── Success screen ────────────────────────────────────────────────────────

  if (status === "success") {
    return (
      <BulkPaySuccess
        txHash={txHash || ""}
        onReset={() => {
          reset();
          setRows([]);
          setFileName(null);
          setParseErrors([]);
          setMemo("");
          setShowAll(false);
        }}
        tokenSymbol={selectedSymbol}
        result={result}
      />
    );
  }

  const isSending =
    status === "preparing" ||
    status === "approving" ||
    status === "sending" ||
    status === "reconciling";
  const canSend = !!address && isCorrectNetwork && rows.length > 0 && !isSending;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)] px-4 sm:px-6 lg:px-8 pt-10 pb-12">
      <div className="mx-auto w-full max-w-[1100px]">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <PageHeader
          title="CSV Upload"
          subtitle="Upload a CSV to pay up to 1,000 recipients in one batch"
          badge="CSV Upload"
          badgeIcon={<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 16V5m0 0L8 9m4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 16.5V19a1.5 1.5 0 001.5 1.5h13A1.5 1.5 0 0020 19v-2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>}
          className={address ? "mb-3" : ""}
        />
        {address && (
          <div className="mb-6 flex justify-end sm:mb-8">
            <div className="flex min-h-11 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg-raised)] px-3.5 py-2">
              <span className="text-xs font-medium text-[var(--fg-faint)]">Balance</span>
              <span className="text-xs font-semibold text-[var(--fg-muted)]">
                {balance} {selectedSymbol}
              </span>
            </div>
          </div>
        )}

        {/* Pay page nav tabs */}
        <nav aria-label="Pay pages" className="mb-6 flex items-center gap-1 border-b border-[var(--line)]">
          <Link href="/bulk-pay" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]">
            Quick Pay
          </Link>
          <Link href="/bulk-pay/ai" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]">
            AI
          </Link>
          <span aria-current="page" className="inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 border-[var(--accent)] text-[var(--fg)] bg-black/[0.03]">
            CSV Upload
          </span>
        </nav>

        
        {/* ── Main card ──────────────────────────────────────────────────── */}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)]">
          <div className="vf-card p-5 sm:p-7">

          {/* ── Input mode tabs ────────────────────────────────────────── */}
          <SectionHeader
              icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 16V5m0 0L8 9m4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 16.5V19a1.5 1.5 0 001.5 1.5h13A1.5 1.5 0 0020 19v-2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>}
              title="Upload your CSV"
              className="mb-5"
            />
            <div className="flex items-center gap-1 border-b border-[var(--line)]">
            <button
              type="button"
              onClick={() => setInputMode("upload")}
              className={
                "inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 " +
                (inputMode === "upload"
                  ? "border-[var(--accent)] text-[var(--fg)] bg-black/[0.03]"
                  : "border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]")
              }
            >
              Upload File
            </button>
            <button
              type="button"
              onClick={() => setInputMode("paste")}
              className={
                "inline-flex min-h-11 items-center rounded-t-2xl px-5 py-3 text-xs font-semibold pressable border-b-2 " +
                (inputMode === "paste"
                  ? "border-[var(--accent)] text-[var(--fg)] bg-black/[0.03]"
                  : "border-transparent text-[var(--fg-faint)] hover:text-[var(--fg)]")
              }
            >
              Paste CSV
            </button>
          </div>

          {/* ── Drop zone / Paste mode ─────────────────────────────────── */}
          <div key={inputMode} className="tab-panel border-b border-[var(--line)] py-6">
            {inputMode === "upload" ? (
              <>
                {/* Upload file mode */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={[
                    "group flex min-h-[190px] w-full cursor-pointer flex-col items-center justify-center gap-4 rounded-[18px] border-2 border-dashed px-6 py-10 transition-colors duration-300",
                    isDragging
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                      : fileName
                        ? "border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[var(--bg)] hover:border-[color-mix(in_srgb,var(--accent)_60%,transparent)]"
                        : "border-[var(--line)] bg-[var(--bg)] hover:border-[color-mix(in_srgb,var(--accent)_35%,transparent)] hover:bg-[var(--accent-soft)]",
                  ].join(" ")}
                >
                  {/* Icon */}
                  <div className={[
                    "flex h-14 w-14 items-center justify-center rounded-full transition-colors duration-300",
                    fileName ? "bg-[var(--accent-soft)] text-[var(--success)]" : "bg-[var(--glass-strong)] text-[var(--fg-muted)] group-hover:bg-[var(--accent-soft)]",
                  ].join(" ")}>
                    {fileName ? (
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                        <path d="M9 12.75L11.25 15 15 9.75" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.4"/>
                      </svg>
                    ) : (
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                        <path d="M12 16V8M12 8L9 11M12 8L15 11" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
                        <path d="M3 16.5V18.75C3 19.9926 4.00736 21 5.25 21H18.75C19.9926 21 21 19.9926 21 18.75V16.5" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.75" strokeLinecap="round"/>
                      </svg>
                    )}
                  </div>

                  {/* Label */}
                  {fileName ? (
                    <div className="min-w-0 max-w-full text-center">
                      <p className="truncate text-sm font-semibold text-[var(--data)]" title={fileName}>{fileName}</p>
                      <p className="text-xs text-[var(--fg-faint)] mt-1">
                        {rows.length} valid recipient{rows.length !== 1 ? "s" : ""} loaded
                        {parseErrors.length > 0 && `, ${parseErrors.length} row${parseErrors.length !== 1 ? "s" : ""} skipped`}
                        {" · "}
                        <span className="text-[var(--accent)] hover:underline">Change file</span>
                      </p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="text-sm font-semibold text-[var(--fg-muted)] group-hover:text-[var(--fg)] transition-colors">
                        Upload CSV, add up to 1,000 recipients
                      </p>
                      <p className="text-xs text-[var(--fg-faint)] mt-1">
                        Drag & drop or click to browse (.csv files only)
                      </p>
                      <p className="text-[0.6875rem] text-[var(--fg-faint)] mt-3 font-mono">
                        Alice, 0x1234...abcd, 100.50
                      </p>
                    </div>
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-label="Upload CSV file"
                />

                {/* Format hint */}
                <p className="mt-4 text-[0.6875rem] text-[var(--fg-faint)] text-center leading-relaxed">
                  Columns: <span className="font-mono text-[var(--fg-faint)]">name, address, amount</span>
                  , or just{" "}
                  <span className="font-mono text-[var(--fg-faint)]">address, amount</span>
                  . No header row required
                </p>
              </>
            ) : (
              <>
                {/* Paste mode */}
                <div className="space-y-3">
                  <label className="vf-label" htmlFor="csv-content">CSV Content</label>
                  <textarea
                    id="csv-content"
                    value={pasteContent}
                    onChange={handlePaste}
                    placeholder="Paste CSV content here - name, address, amount per line"
                    className={"vf-input h-48 w-full rounded-2xl px-4 py-3 font-mono resize-none" + (parseErrors.length > 0 ? " vf-input-error" : "")}
                  />
                  <p className="text-[0.6875rem] text-[var(--fg-faint)] leading-relaxed">
                    Format: <span className="font-mono text-[var(--fg-faint)]">name, address, amount</span> or <span className="font-mono text-[var(--fg-faint)]">address, amount</span> - one row per line, no header required
                  </p>
                </div>
              </>
            )}
          </div>

          {/* ── Token + max rows note ─────────────────────────────── */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] py-4">
            <Segmented
              options={[
                { value: "USDC", label: "USDC" },
                { value: "EURC", label: "EURC" },
              ]}
              value={selectedSymbol}
              onChange={(v) => setSelectedSymbol(v as TokenSymbol)}
              ariaLabel="Select token"
            />
            <span className="text-xs text-[var(--fg-faint)]">Up to 1,000 recipients in one batch</span>
          </div>

          {/* ── Parse errors ───────────────────────────────────────────── */}
          {parseErrors.length > 0 && (
            <div role="alert" className="mt-4 rounded-2xl bg-[color-mix(in_srgb,var(--warn)_3%,transparent)] px-4 py-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center border border-[color-mix(in_srgb,var(--warn)_30%,transparent)] bg-[var(--warn-soft)] text-[var(--warn)]">
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M5 3V5.5M5 7H5.005" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-[var(--warn)] mb-1.5">
                    {parseErrors.length} row{parseErrors.length !== 1 ? "s" : ""} skipped, continuing with valid recipients
                  </p>
                  <ul className="space-y-0.5">
                    {parseErrors.slice(0, 5).map((e, i) => (
                      <li key={i} className="text-[0.6875rem] text-[var(--fg-faint)] font-mono truncate">{e.message}</li>
                    ))}
                    {parseErrors.length > 5 && (
                      <li className="text-[0.6875rem] text-[var(--fg-faint)]">…and {parseErrors.length - 5} more</li>
                    )}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* ── Preview table ──────────────────────────────────────────── */}
          {rows.length > 0 && (
            <div className="animate-pop-in border-b border-[var(--line)] py-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="9" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.5"/><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5M16 5.2a3.5 3.5 0 010 6M17.5 14.7c1.7.6 2.7 1.9 3 4.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></span>
                  <h2 className="text-sm font-semibold text-[var(--fg)]">
                    Recipients
                  </h2>
                  <span className="inline-flex items-center border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[0.6875rem] font-semibold text-[var(--accent)]">
                    {rows.length} loaded
                  </span>
                </div>
                <span className="text-xs text-[var(--fg-faint)]">
                  Total: <span className="text-[var(--fg-muted)] font-medium">
                    {selectedSymbol === "USDC" ? "$" : "€"}{formatMoney(totalAmount)} {selectedSymbol}
                  </span>
                </span>
              </div>

              <div className="vf-card-sub overflow-hidden">
                {/* Table header */}
                <div className="grid grid-cols-[1fr_2fr_auto] gap-0 border-b border-[var(--line)] bg-[var(--bg)]">
                  <div className="px-4 py-2.5 text-[0.625rem] font-semibold text-[var(--fg-faint)] uppercase tracking-wider">Name</div>
                  <div className="px-4 py-2.5 text-[0.625rem] font-semibold text-[var(--fg-faint)] uppercase tracking-wider">Address</div>
                  <div className="px-4 py-2.5 text-[0.625rem] font-semibold text-[var(--fg-faint)] uppercase tracking-wider text-right">Amount</div>
                </div>

                {/* Rows */}
                <div className={showAll ? "max-h-[480px] overflow-y-auto" : ""}>
                  {previewRows.map((row, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-[1fr_2fr_auto] gap-0 border-b border-[var(--line)] last:border-0 hover:bg-[var(--bg)] transition-colors duration-150"
                    >
                      <div className="px-4 py-3 text-xs text-[var(--fg-muted)] truncate">{row.name}</div>
                      <div className="px-4 py-3 text-xs text-[var(--fg-muted)] font-mono truncate">
                        {row.address.slice(0, 6)}…{row.address.slice(-4)}
                      </div>
                      <div className="px-4 py-3 text-xs font-semibold text-[var(--data)] text-right whitespace-nowrap">
                        {selectedSymbol === "USDC" ? "$" : "€"}{formatMoney(Number(row.amount))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Show more / less */}
                {rows.length > PREVIEW_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAll((v) => !v)}
                    className="w-full py-3 text-xs text-[var(--fg-faint)] hover:text-[var(--fg)] hover:bg-[var(--bg)] transition-colors duration-200 border-t border-[var(--line)]"
                  >
                    {showAll
                      ? "Show less"
                      : `…and ${rows.length - PREVIEW_LIMIT} more row${rows.length - PREVIEW_LIMIT !== 1 ? "s" : ""} - click to expand`}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ── Memo field ─────────────────────────────────────────────── */}
          <div className="border-b border-[var(--line)] py-6">
            <label className="vf-label">
                Payroll Label <span className="normal-case font-normal text-[var(--fg-faint)]">(optional)</span>
              </label>
            <input
              type="text"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              maxLength={120}
              placeholder="e.g. July Salary, Q3 Bonus, Contractor Batch"
              className="vf-input w-full px-4 py-3"
            />
            {memo.length > 0 && (
              <p className="mt-1.5 text-[0.6875rem] text-[var(--fg-faint)] text-right">{memo.length}/120 · stored onchain</p>
            )}
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[var(--fg-muted)]">
              <input
                type="checkbox"
                checked={nameAsMemo}
                onChange={(e) => setNameAsMemo(e.target.checked)}
                disabled={isSending}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]"
              />
              <span>
                Use each row&apos;s name as that payment&apos;s memo.{" "}
                <span className="text-[var(--fg-faint)]">
                  Memos are written onchain with the payment and are public
                  forever.
                </span>
              </span>
            </label>
          </div>

          {/* ── Footer: error + wallet state + send ────────────────────── */}
          <div className="pt-6">
            {/* Tx error */}
            {txError && (
              <div role="alert" className="mb-4 rounded-lg border border-[color-mix(in_srgb,var(--danger)_20%,transparent)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)] px-4 py-3 text-xs text-[var(--danger)]">
                {txError}
              </div>
            )}

            {/* Not connected */}
            {!address && (
              <div className="mb-4 flex flex-col gap-3 rounded-lg border border-[var(--line)] bg-[var(--bg-raised)] px-4 py-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 7a2 2 0 012-2h13a1 1 0 011 1v2M3 7v10a2 2 0 002 2h15a1 1 0 001-1v-8a1 1 0 00-1-1H5a2 2 0 01-2-2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/><circle cx="16.5" cy="14" r="1" fill="currentColor"/></svg></span>
                  <p className="text-xs text-[var(--fg-muted)]">
                    {passwordOnly
                      ? "You signed in with your password, which opens your account only. Sign in with X or Google to sign payments."
                      : "Your VibeFlow wallet signs this batch. Add funds first if its balance is empty."}
                  </p>
                </div>
              </div>
            )}

            {/* Wrong network */}
            {address && !isCorrectNetwork && (
              <button
                type="button"
                onClick={switchToArcNetwork}
                className="w-full mb-4 min-h-11 rounded-lg border border-[color-mix(in_srgb,var(--warn)_25%,transparent)] bg-[color-mix(in_srgb,var(--warn)_6%,transparent)] px-4 py-3 text-xs font-semibold text-[var(--warn)] hover:bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] pressable"
              >
                Switch to Arc
              </button>
            )}

            {/* Summary rows */}
            {rows.length > 0 && (
              <div className="mb-4 border-t border-[var(--line)]">
                <div className="flex items-center justify-between border-b border-[var(--line)] py-3">
                  <span className="text-sm text-[var(--fg-muted)]">Recipients</span>
                  <span className="font-mono text-sm font-semibold text-[var(--fg)]">{rows.length}</span>
                </div>
                <div className="flex items-center justify-between border-b border-[var(--line)] py-3">
                  <span className="text-sm text-[var(--fg-muted)]">Total</span>
                  <span className="font-mono text-sm font-semibold text-[var(--fg)]">
                    {selectedSymbol === "USDC" ? "$" : "€"}{formatMoney(totalAmount)} {selectedSymbol}
                  </span>
                </div>
                {parseErrors.length > 0 && (
                  <p className="py-3 text-xs text-[color-mix(in_srgb,var(--warn)_70%,transparent)]">
                    {parseErrors.length} row{parseErrors.length !== 1 ? "s" : ""} skipped
                  </p>
                )}
              </div>
            )}

            {/* Review: exact total + flags, above the send action */}
            {rows.length > 0 && (
              <div className="mb-4">
                <ExactTotalCard
                  total={totalAmount}
                  fee={reviewFee}
                  count={rows.length}
                  symbol={selectedSymbol}
                  currencySymbol={selectedSymbol === "USDC" ? "$" : "€"}
                  chunkCount={reviewChunkCount}
                />
                <ReviewFlags
                  lines={reviewLines}
                  knownAddresses={knownAddresses}
                  currencySymbol={selectedSymbol === "USDC" ? "$" : "€"}
                />
              </div>
            )}

            {/* Send button */}
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              aria-live="polite"
              className="vf-btn-primary pressable"
            >
              {isSending ? (
                <>
                  <svg className="animate-spin h-4 w-4 text-[var(--fg-muted)]" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
                  </svg>
                  <span>
                    {status === "preparing"
                      ? "Preparing…"
                      : status === "approving"
                        ? "Approve the exact total…"
                        : status === "reconciling"
                          ? "Verifying payments onchain…"
                          : "Sending…"}
                  </span>
                </>
              ) : (
                <>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M2 8h10.5M9 4.5L13.5 8 9 11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  <span>
                    {rows.length > 0
                      ? `Send ${rows.length} Payment${rows.length !== 1 ? "s" : ""}`
                      : "Upload a CSV to continue"}
                  </span>
                </>
              )}
            </button>

            <p className="mt-3 text-center text-[0.6875rem] text-[var(--fg-faint)]">
              Sent through the VibeFlow BatchPay contract on Arc. Batches
              over 250 recipients go in chunks of 250; every transaction is
              atomic, and every line is verified onchain afterwards.
            </p>
          </div>
          </div>

          {/* ── Right column ─────────────────────────────────────── */}
          <div className="flex flex-col gap-6">
            <div className="vf-card p-5 sm:p-7">
              <SectionHeader
                icon={<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5"/><path d="M12 11v5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/><circle cx="12" cy="8" r="1" fill="currentColor"/></svg>}
                title="How it works"
              />
              <div className="mt-2">
                <div className="flex gap-3.5 border-b border-[var(--line)] py-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--glass-strong)] text-sm font-bold text-[var(--fg)]">1</span>
                  <div>
                    <p className="text-sm font-bold text-[var(--fg)]">Download the template</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--fg-muted)]">Columns: name, address, amount, or just address, amount.</p>
                  </div>
                </div>
                <div className="flex gap-3.5 border-b border-[var(--line)] py-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--glass-strong)] text-sm font-bold text-[var(--fg)]">2</span>
                  <div>
                    <p className="text-sm font-bold text-[var(--fg)]">Fill in wallet addresses and amounts</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--fg-muted)]">No header row required</p>
                  </div>
                </div>
                <div className="flex gap-3.5 py-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--glass-strong)] text-sm font-bold text-[var(--fg)]">3</span>
                  <div>
                    <p className="text-sm font-bold text-[var(--fg)]">Upload, review and sign</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--fg-muted)]">You review and sign, nothing is sent before that.</p>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Automation banner: the AI agent path ─────────────────────── */}
        <Link
          href="/bulk-pay"
          className="vf-card group flex items-center justify-between gap-4 p-5"
        >
          <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
            <span className="font-semibold text-[var(--fg)]">Prefer automation?</span>{" "}
            Skip the spreadsheet. Describe the payments in one sentence and the AI drafts the batch for you. You review and sign, nothing is sent before that.
          </p>
          <span className="shrink-0 text-sm font-semibold text-[var(--accent)]">
            Try the agent
          </span>
        </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
