"use client";

import { authFetch } from "@/lib/appFetch";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

const labelCls = "mb-1.5 block text-sm font-semibold text-[var(--fg)]";

interface Policy { id: string; perRunCap: string; monthlyCap: string; status: string; expiresAt: string }

export function AutomationPolicyCard() {
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [perRun, setPerRun] = useState("");
  const [monthly, setMonthly] = useState("");
  const [expiry, setExpiry] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await authFetch("/api/scheduled-automation");
      if (!res.ok) { setPolicies([]); return; }
      const data = await res.json();
      setPolicies(Array.isArray(data.policies) ? data.policies : []);
    } catch { setPolicies([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const active = policies?.find((p) => p.status === "active");
  return (
    <div className="vf-card mt-4 p-5 sm:p-7">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Automation limits</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Automated execution is not switched on yet, so scheduled payments still ask you to sign
        when due. Saving limits here records the caps, expiry and revoke switch the rail must
        obey when it opens. Permission is never open-ended: expiry is at most 90 days, and you
        can revoke any time.
      </p>
      {active && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] px-4 py-3">
          <p className="font-mono text-sm text-[var(--fg)]">
            Per run {active.perRunCap} USDC · Monthly {active.monthlyCap} USDC · Until {new Date(active.expiresAt).toLocaleDateString()}
          </p>
          <button type="button" className="pressable inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-4 text-sm font-semibold text-[var(--danger)]"
            onClick={async () => {
              const res = await authFetch("/api/scheduled-automation", {
                method: "PATCH", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "revoke", id: active.id }),
              });
              if (res.ok) { toast.success("Automation policy revoked."); void load(); }
              else toast.error("Could not revoke. Try again.");
            }}>
            Revoke
          </button>
        </div>
      )}
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div><label className={labelCls} htmlFor="a-per">Per-run cap (USDC)</label>
          <input id="a-per" className="vf-input w-full" inputMode="decimal" value={perRun} onChange={(e) => setPerRun(e.target.value)} placeholder="100" /></div>
        <div><label className={labelCls} htmlFor="a-month">Monthly cap (USDC)</label>
          <input id="a-month" className="vf-input w-full" inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="1000" /></div>
        <div><label className={labelCls} htmlFor="a-exp">Expires</label>
          <input id="a-exp" type="date" className="vf-input w-full" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
      </div>
      <button type="button" disabled={busy} className="vf-btn-primary vf-btn-primary-auto pressable mt-5"
        onClick={async () => {
          setBusy(true);
          try {
            const res = await authFetch("/api/scheduled-automation", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                perRunCap: Number(perRun), monthlyCap: Number(monthly),
                expiresAt: expiry ? new Date(expiry).toISOString() : "",
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) toast.error(data.error || "Could not save limits.");
            else { toast.success("Limits saved. Automated execution is still off, you sign when due."); void load(); }
          } catch { toast.error("Could not save limits. Try again."); }
          setBusy(false);
        }}>
        {busy ? "Saving..." : active ? "Replace limits" : "Save limits"}
      </button>
    </div>
  );
}

export function AgentGuardChecker() {
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [verdict, setVerdict] = useState<{ allowed: boolean; reasons: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="vf-card mt-4 p-5 sm:p-7">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Check a proposed payment</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Dry-run only. The guard checks the proposal against your saved automation limits and
        answers allowed or blocked with reasons. Nothing is signed or sent here, ever.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div><label className={labelCls} htmlFor="ag-rec">Recipient wallet</label>
          <input id="ag-rec" className="vf-input w-full font-mono" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="0x..." /></div>
        <div><label className={labelCls} htmlFor="ag-amt">Amount (USDC)</label>
          <input id="ag-amt" className="vf-input w-full" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50" /></div>
      </div>
      <button type="button" disabled={busy} className="vf-btn-primary vf-btn-primary-auto pressable mt-5"
        onClick={async () => {
          setBusy(true);
          try {
            const res = await authFetch("/api/agent-rails", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ recipient: recipient.trim(), amount: Number(amount) }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) { toast.error(data.error || "Check failed."); setVerdict(null); }
            else setVerdict({ allowed: Boolean(data.allowed), reasons: Array.isArray(data.reasons) ? data.reasons : [] });
          } catch { toast.error("Check failed. Try again."); }
          setBusy(false);
        }}>
        {busy ? "Checking..." : "Run guard check"}
      </button>
      {verdict && (
        <div className="mt-5 rounded-2xl border border-[var(--line)] px-4 py-3">
          <p className="text-sm font-semibold text-[var(--fg)]">
            {verdict.allowed ? "Allowed by your limits. You still sign it yourself." : "Blocked by your limits."}
          </p>
          {verdict.reasons.map((r) => (
            <p key={r} className="mt-1 text-sm text-[var(--fg-muted)]">{r}</p>
          ))}
        </div>
      )}
    </div>
  );
}

export function SwapQuoteChecker() {
  const [pair, setPair] = useState("USDC-EURC");
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="vf-card mt-4 p-5 sm:p-7">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Quote check</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Swap runs through Circle App Kit once its key is in production and the Arc route passes
        verification. Until then this check returns the honest gate state, never an invented rate.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div><label className={labelCls} htmlFor="sw-pair">Pair</label>
          <select id="sw-pair" className="vf-input w-full" value={pair} onChange={(e) => setPair(e.target.value)}>
            <option value="USDC-EURC">USDC to EURC</option>
            <option value="EURC-USDC">EURC to USDC</option>
          </select></div>
        <div><label className={labelCls} htmlFor="sw-amt">Amount</label>
          <input id="sw-amt" className="vf-input w-full" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="100" /></div>
      </div>
      <button type="button" disabled={busy} className="vf-btn-primary vf-btn-primary-auto pressable mt-5"
        onClick={async () => {
          setBusy(true);
          try {
            const res = await authFetch("/api/swap/quote", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pair, amount: Number(amount) }),
            });
            const data = await res.json().catch(() => ({}));
            setResult(res.ok ? String(data.message || "No quote yet.") : String(data.error || "Check failed."));
          } catch { setResult("Check failed. Try again."); }
          setBusy(false);
        }}>
        {busy ? "Checking..." : "Check quote"}
      </button>
      {result && <p className="mt-5 text-sm leading-relaxed text-[var(--fg)]">{result}</p>}
    </div>
  );
}

export function EmbedSnippet() {
  const [slug, setSlug] = useState("");
  const [snippet, setSnippet] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="vf-card mt-4 p-5 sm:p-7">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Get your embed snippet</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
        Paste your Get Paid Link slug. The snippet embeds the same public pay page your client
        already sees, with the same quote, fee line and receipt. The embed cannot change the
        amount or the recipient.
      </p>
      <div className="mt-5">
        <label className={labelCls} htmlFor="em-slug">Pay link slug</label>
        <input id="em-slug" className="vf-input w-full font-mono" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="the part after /pay/" />
      </div>
      <button type="button" disabled={busy} className="vf-btn-primary vf-btn-primary-auto pressable mt-5"
        onClick={async () => {
          setBusy(true);
          try {
            const res = await fetch("/api/embed?slug=" + encodeURIComponent(slug.trim()));
            const data = await res.json().catch(() => ({}));
            if (!res.ok) { toast.error(data.error || "Link not found."); setSnippet(null); }
            else setSnippet(String(data.html || ""));
          } catch { toast.error("Check failed. Try again."); }
          setBusy(false);
        }}>
        {busy ? "Checking..." : "Get snippet"}
      </button>
      {snippet && (
        <div className="mt-5">
          <pre className="overflow-x-auto rounded-2xl border border-[var(--line)] px-4 py-3 font-mono text-xs text-[var(--fg-muted)]">{snippet}</pre>
          <button type="button" className="pressable mt-3 inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-4 text-sm font-semibold text-[var(--fg-muted)]"
            onClick={async () => { await navigator.clipboard.writeText(snippet); toast.success("Snippet copied."); }}>
            Copy snippet
          </button>
        </div>
      )}
    </div>
  );
}
