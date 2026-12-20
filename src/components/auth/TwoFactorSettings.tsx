"use client";

import { useState } from "react";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { authFetch } from "@/lib/appFetch";

/**
 * Authenticator two-factor settings (VibeWallet Phase C3).
 *
 * Optional, never forced. Once on, sensitive account actions
 * ask for the 6-digit code: changing the backup password,
 * exporting the wallet key, turning two-factor off, and making
 * new backup codes. Backup codes show once, here, and each one
 * works once.
 */

const lockIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    <path d="M12 15v2" />
  </svg>
);

function Note({ tone, children }: { tone: "error" | "ok" | "warn"; children: string }) {
  const classes =
    tone === "error"
      ? "bg-[var(--danger-soft)] text-[var(--danger)]"
      : tone === "warn"
        ? "bg-[var(--warn-soft)] text-[var(--warn)]"
        : "bg-[var(--accent-soft)] text-[var(--fg)]";
  return (
    <p className={"mt-4 rounded-2xl px-4 py-3 text-sm leading-relaxed " + classes}>
      {children}
    </p>
  );
}

export function TwoFactorSettings({
  enabled,
  backupCodesRemaining,
  onChanged,
}: {
  enabled: boolean;
  backupCodesRemaining: number;
  onChanged: () => Promise<void> | void;
}) {
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisable, setShowDisable] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const call = async (method: string, body?: unknown) => {
    const res = await authFetch("/api/account/two-factor", {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      secret?: string;
      otpauthUri?: string;
      backupCodes?: string[];
    } | null;
    if (!res.ok) throw new Error(data?.error ?? "Something went wrong. Try again.");
    return data;
  };

  const startSetup = async () => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const data = await call("POST");
      setSetupSecret(data?.secret ?? null);
      if (data?.otpauthUri) {
        const QRCode = (await import("qrcode")).default;
        setQrDataUrl(await QRCode.toDataURL(data.otpauthUri, { width: 220, margin: 1 }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start setup right now.");
    } finally {
      setBusy(false);
    }
  };

  const finishSetup = async () => {
    setError(null);
    setBusy(true);
    try {
      const data = await call("PUT", { code });
      setBackupCodes(data?.backupCodes ?? []);
      setSetupSecret(null);
      setQrDataUrl(null);
      setCode("");
      setNote("Two-factor is on. Sensitive actions will now ask for your code.");
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That code could not be checked right now.");
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async () => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const data = await call("PATCH", { code });
      setBackupCodes(data?.backupCodes ?? []);
      setCode("");
      setNote("New backup codes made. Your old codes no longer work.");
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not make new backup codes right now.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await call("DELETE", { password: disablePassword, code });
      setDisablePassword("");
      setCode("");
      setShowDisable(false);
      setBackupCodes(null);
      setNote("Two-factor is off. You can turn it back on any time.");
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not turn off two-factor right now.");
    } finally {
      setBusy(false);
    }
  };

  const codeField = (id: string, label: string) => (
    <div>
      <label htmlFor={id} className="vf-label">
        {label}
      </label>
      <input
        id={id}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="6-digit code"
        className="vf-input w-full px-4 py-3.5"
      />
    </div>
  );

  return (
    <section className="vf-card p-5 sm:p-7">
      <SectionHeader
        icon={lockIcon}
        title="Two-factor authentication"
        subtitle="Optional extra lock. A code from an authenticator app, on top of your password, for sensitive actions."
      />

      {!enabled && !setupSecret ? (
        <>
          <p className="mt-4 text-sm leading-relaxed text-[var(--fg-muted)]">
            Two-factor is off. Turn it on and changing your backup
            password, exporting your wallet key, and other sensitive
            actions will ask for a 6-digit code from an authenticator
            app such as Google Authenticator, Microsoft Authenticator,
            or Authy. Even if someone learns your password, they
            cannot make those changes without your phone.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void startSetup()}
            className="vf-btn-primary pressable mt-5 min-h-[48px] disabled:cursor-not-allowed"
          >
            {busy ? "Starting..." : "Turn on two-factor"}
          </button>
        </>
      ) : null}

      {!enabled && setupSecret ? (
        <div className="mt-5 flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
            Scan this code with your authenticator app, then enter the
            6-digit code it shows. Two-factor turns on only after that
            first code checks out.
          </p>
          {qrDataUrl ? (
            // QR of the otpauth URI, generated in the browser.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt="Two-factor setup QR code"
              width={220}
              height={220}
              className="rounded-2xl border border-[var(--line)] bg-[var(--bg-raised)] p-2"
            />
          ) : null}
          <p className="text-sm text-[var(--fg-muted)]">
            Cannot scan? Type this key into the app instead:{" "}
            <span className="break-all font-mono font-semibold text-[var(--fg)]">
              {setupSecret}
            </span>
          </p>
          {codeField("two-factor-setup-code", "Code from your authenticator app")}
          <button
            type="button"
            disabled={busy || code.trim().length !== 6}
            onClick={() => void finishSetup()}
            className="vf-btn-primary pressable min-h-[48px] disabled:cursor-not-allowed"
          >
            {busy ? "Checking..." : "Verify and turn on"}
          </button>
        </div>
      ) : null}

      {enabled ? (
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-[var(--fg-muted)]">
            <span className="font-semibold text-[var(--fg)]">
              Two-factor is on.
            </span>{" "}
            Sensitive actions ask for your authenticator code. You have{" "}
            {backupCodesRemaining} backup{" "}
            {backupCodesRemaining === 1 ? "code" : "codes"} left.
          </p>
          {codeField("two-factor-code", "Authenticator code")}
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              disabled={busy || !code.trim()}
              onClick={() => void regenerate()}
              className="vf-btn-ghost pressable min-h-[48px] flex-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Working..." : "Make new backup codes"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowDisable((v) => !v)}
              className="vf-btn-ghost pressable min-h-[48px] flex-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Turn off two-factor
            </button>
          </div>
          {showDisable ? (
            <div className="flex flex-col gap-4 rounded-2xl bg-[var(--warn-soft)] p-4">
              <p className="text-sm leading-relaxed text-[var(--warn)]">
                Turning two-factor off removes the extra lock from
                sensitive actions. Enter your backup password and a
                current code to confirm.
              </p>
              <div>
                <label htmlFor="two-factor-disable-password" className="vf-label">
                  Backup password
                </label>
                <input
                  id="two-factor-disable-password"
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  autoComplete="current-password"
                  className="vf-input w-full px-4 py-3.5"
                />
              </div>
              <button
                type="button"
                disabled={busy || !disablePassword || !code.trim()}
                onClick={() => void disable()}
                className="vf-btn-primary pressable min-h-[48px] disabled:cursor-not-allowed"
              >
                {busy ? "Working..." : "Confirm and turn off"}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {backupCodes ? (
        <div className="mt-5 rounded-2xl border border-[var(--line)] p-4">
          <p className="text-sm font-semibold text-[var(--fg)]">
            Your backup codes
          </p>
          <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">
            Save these somewhere only you can reach. Each code works
            once, in place of the authenticator code, if you lose your
            phone. They are shown this one time and never again.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm font-semibold text-[var(--fg)]">
            {backupCodes.map((backupCode) => (
              <li
                key={backupCode}
                className="rounded-xl bg-[var(--glass-strong)] px-3 py-2 text-center"
              >
                {backupCode}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setBackupCodes(null)}
            className="vf-btn-ghost pressable mt-4 min-h-[44px]"
          >
            I saved my backup codes
          </button>
        </div>
      ) : null}

      {error ? <Note tone="error">{error}</Note> : null}
      {note ? <Note tone="ok">{note}</Note> : null}
    </section>
  );
}
