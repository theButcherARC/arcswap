"use client";

import { authFetch } from "@/lib/appFetch";
import React, { useMemo, useState, useRef } from "react";
import { isValidAddress } from "@/utils/address";
import { formatMoney } from "@/lib/money";
import type { Recipient, InputMode } from "@/types/bulkPay";

interface RecipientRowProps {
  recipient: Recipient;
  index: number;
  inputMode: InputMode;
  /** Token symbol shown as an inside suffix on the amount input.
      Optional: callers that do not pass it keep the $ prefix. */
  tokenSymbol?: string;
  totalAmount: number;
  onNameChange: (id: string, value: string) => void;
  onAddressChange: (id: string, value: string) => void;
  onPercentageChange: (id: string, value: string) => void;
  onAmountChange: (id: string, value: string) => void;
  onRemove: (id: string) => void;
  isDisabled: boolean;
}

export default function RecipientRow({
  recipient,
  index,
  inputMode,
  tokenSymbol,
  totalAmount,
  onNameChange,
  onAddressChange,
  onPercentageChange,
  onAmountChange,
  onRemove,
  isDisabled,
}: RecipientRowProps) {
  const [handleState, setHandleState] = useState<
    'idle' | 'resolving' | 'resolved' | 'not_found' | 'error'
  >('idle');
  const [handleText, setHandleText] = useState('');
  const resolveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isHandleInput = (val: string) => val.trimStart().startsWith('@');

  async function resolveHandle(raw: string) {
    const trimmed = raw.trim();
    const identifier = trimmed.replace(/^@/, '');
    if (!identifier) return;
    setHandleState('resolving');
    try {
      const res = await authFetch('/api/social/resolve?username=' + encodeURIComponent(identifier));
      const json = await res.json();
      if (res.ok && json.address) {
        const label = '@' + json.username + ' \u2192 ' + json.address.slice(0, 6) + '...' + json.address.slice(-4);
        setHandleState('resolved');
        setHandleText(label);
        onAddressChange(recipient.id, json.address);
      } else {
        setHandleState('not_found');
        setHandleText('@' + identifier + ' is not registered');
      }
    } catch {
      setHandleState('error');
      setHandleText('Lookup failed');
    }
  }

  function handleAddressInput(value: string) {
    // Reset handle state when user edits
    if (handleState !== 'idle') {
      setHandleState('idle');
      setHandleText('');
    }
    onAddressChange(recipient.id, value);

    if (isHandleInput(value)) {
      if (resolveTimer.current) clearTimeout(resolveTimer.current);
      resolveTimer.current = setTimeout(() => resolveHandle(value), 600);
    }
  }

  const addressValid = useMemo(() => {
    if (!recipient.address || recipient.address.trim().length === 0) {
      return false;
    }
    return isValidAddress(recipient.address);
  }, [recipient.address]);

  const addressHasInput = recipient.address.trim().length > 0;

  const percentageHint = useMemo(() => {
    if (inputMode !== "amount") return null;
    if (recipient.amount === null || recipient.amount <= 0) return null;
    if (totalAmount <= 0) return null;
    const pct = (recipient.amount / totalAmount) * 100;
    return pct.toFixed(2) + "%";
  }, [inputMode, recipient.amount, totalAmount]);

  const dollarHint = useMemo(() => {
    if (inputMode !== "percentage") return null;
    if (recipient.percentage === null || recipient.percentage <= 0) return null;
    if (totalAmount <= 0) return null;
    const dollars = (totalAmount * recipient.percentage) / 100;
    return "$" + formatMoney(dollars);
  }, [inputMode, recipient.percentage, totalAmount]);

  const activeValue =
    inputMode === "amount" ? recipient.amountInput : recipient.percentageInput;

  const activePlaceholder = inputMode === "amount" ? "0.00" : "0.00";

  const handleActiveChange = (value: string) => {
    if (inputMode === "amount") {
      onAmountChange(recipient.id, value);
    } else {
      onPercentageChange(recipient.id, value);
    }
  };

  const inputClasses =
    "vf-input w-full text-[var(--fg)] placeholder:text-[var(--fg-faint)] px-4 py-3 text-base disabled:opacity-40 disabled:cursor-not-allowed";

  const addressClasses =
    "vf-input w-full px-4 py-3 text-base font-mono text-[var(--fg)] placeholder:text-[var(--fg-faint)] disabled:opacity-40 disabled:cursor-not-allowed " +
    (addressHasInput && !addressValid ? "vf-input-error" : "");

  const rowNumber = index + 1;

  return (
    <div className="vf-card-sub group animate-slide-in-top p-4">
      <div className="flex flex-wrap items-start gap-3">
        {/* Row number badge: a pale pill, so 4-digit row numbers (1000) fit. */}
        <div className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-[var(--glass-strong)] px-1.5 mt-2.5">
          <span className="text-xs font-bold text-[var(--fg-muted)]">
            {rowNumber}
          </span>
        </div>

        {/* Name input */}
        <div className="min-w-[120px] flex-1">
          <label htmlFor={"recipient-name-" + recipient.id} className="mb-1.5 block text-[13px] font-semibold text-[var(--fg)] lg:hidden">
            Name
          </label>
          <input
            id={"recipient-name-" + recipient.id}
            type="text"
            value={recipient.name}
            onChange={(e) => onNameChange(recipient.id, e.target.value)}
            disabled={isDisabled}
            placeholder="Recipient name"
            className={inputClasses}
          />
        </div>

        {/* Address input */}
        <div className="min-w-[180px] flex-[1.5]">
          <label htmlFor={"recipient-address-" + recipient.id} className="mb-1.5 block text-[13px] font-semibold text-[var(--fg)] lg:hidden">
            Address or @username
          </label>
          <div className="relative">
            <input
              id={"recipient-address-" + recipient.id}
              type="text"
              value={recipient.address}
              onChange={(e) => handleAddressInput(e.target.value)}
              disabled={isDisabled}
              placeholder="0x... or @username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              className={addressClasses + " pr-9"}
            />
            {addressValid && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-[var(--success)]">
                <svg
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
                    d="M5.5 8L7.5 10L10.5 6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            )}
            {addressHasInput && !addressValid && handleState === 'idle' && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-[var(--danger)]">
                  <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M6 6L10 10M10 6L6 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </div>
            )}
          </div>
          {/* Handle resolution feedback */}
          {handleState === 'resolving' && (
            <p className="mt-1.5 text-xs text-[var(--fg-faint)]">Resolving handle...</p>
          )}
          {handleState === 'resolved' && (
            <p className="mt-1.5 text-[0.6875rem] text-[var(--success)] font-mono">{handleText}</p>
          )}
          {handleState === 'not_found' && (
            <p className="mt-1.5 text-xs text-[var(--warn)]">
              {handleText},{' '}
              <button
                type="button"
                className="underline hover:text-[var(--warn)] transition-colors"
                onClick={() => {
                  setHandleState('idle');
                  onAddressChange(recipient.id, '');
                }}
              >
                paste address instead
              </button>
            </p>
          )}
          {handleState === 'error' && (
            <p className="mt-1.5 text-xs text-[var(--danger)]">{handleText}</p>
          )}
        </div>

        {/* Amount / Percentage input */}
        <div className="w-[150px] shrink-0">
          <label htmlFor={"recipient-amount-" + recipient.id} className="mb-1.5 block text-[13px] font-semibold text-[var(--fg)] lg:hidden">
            {inputMode === "amount" ? "Amount" : "Percentage"}
          </label>
          <div className="relative">
            {inputMode === "amount" && !tokenSymbol && (
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-[var(--fg-faint)] pointer-events-none font-medium">
                $
              </span>
            )}
            <input
              id={"recipient-amount-" + recipient.id}
              type="text"
              inputMode="decimal"
              value={activeValue}
              onChange={(e) => handleActiveChange(e.target.value)}
              disabled={isDisabled}
              placeholder={activePlaceholder}
              className={
                "vf-input w-full text-[var(--fg)] placeholder:text-[var(--fg-faint)] py-3 text-base text-right disabled:opacity-40 disabled:cursor-not-allowed " +
                (inputMode === "amount"
                  ? tokenSymbol
                    ? "pl-4 pr-[52px]"
                    : "pl-8 pr-4"
                  : "pl-4 pr-8")
              }
            />
            {inputMode === "amount" && tokenSymbol && (
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] text-[var(--fg-faint)] pointer-events-none font-semibold">
                {tokenSymbol}
              </span>
            )}
            {inputMode === "percentage" && (
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-[var(--fg-faint)] pointer-events-none font-medium">
                %
              </span>
            )}
          </div>
          {/* Cross-calculation hint */}
          {(percentageHint || dollarHint) && (
            <p className="mt-1.5 text-[0.6875rem] text-[var(--fg-faint)] text-right font-mono">
              {inputMode === "amount"
                ? "= " + percentageHint
                : "= " + dollarHint}
            </p>
          )}
        </div>

        {/* Remove button */}
        <button
          type="button"
          onClick={() => onRemove(recipient.id)}
          disabled={isDisabled}
          className="mt-3.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--bg-raised)] text-[var(--fg-faint)] pressable hover:border-[color-mix(in_srgb,var(--danger)_30%,transparent)] hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] hover:text-[var(--danger)] disabled:opacity-20 disabled:cursor-not-allowed disabled:hover:border-[var(--line)] disabled:hover:bg-[var(--bg-raised)] disabled:hover:text-[var(--fg-faint)]"
          aria-label={"Remove recipient " + rowNumber}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path d="M3 6h18" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
            <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
