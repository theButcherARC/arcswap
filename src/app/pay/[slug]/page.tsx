"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePrivy } from "@privy-io/react-auth";
import { useAccount, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { parseUnits } from "viem";

type PayLink = {
  slug: string; referenceCode: string; freelancerName: string; handle: string | null;
  recipientWallet: string; title: string; description: string; scope: string | null;
  terms: string | null; invoiceNumber: string | null; amount: string; fee: string;
  totalDue: string; paidAmount: string; remaining: string; status: string;
  dueAt: string | null; expiresAt: string | null;
  payments: { txHash: string; amount: string; paidAt: string; explorer: string }[];
  events: { kind: string; detail: string | null; createdAt: string }[];
};

const ERC20 = [{
  type: "function", name: "transfer", stateMutability: "nonpayable",
  inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }],
  outputs: [{ name: "", type: "bool" }],
}] as const;
const USDC = "0x3600000000000000000000000000000000000000" as const;

export default function PayPage({ params }: { params: { slug: string } }) {
  const [link, setLink] = useState<PayLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const { ready, authenticated, login } = usePrivy();
  const { isConnected } = useAccount();
  const { writeContract, data: hash, isPending } = useWriteContract();
  const { isSuccess } = useWaitForTransactionReceipt({ hash });

  const load = useCallback(async () => {
    const res = await fetch("/api/pay-links/public/" + params.slug);
    const data = await res.json().catch(() => null);
    if (!res.ok) { setError(data?.error ?? "Link not found"); return; }
    setLink(data.link);
    setPayAmount((prev) => prev || data.link.remaining);
  }, [params.slug]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!isSuccess || !hash) return;
    (async () => {
      setNote("Payment sent. Verifying on Arc...");
      const res = await fetch("/api/pay-links/public/" + params.slug + "/verify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txHash: hash }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) { setLink(data.link); setNote("Verified on Arc. This page is your receipt, reopen it any time."); }
      else setNote(data?.error ?? "Verification pending, reopen this link in a minute.");
    })();
  }, [isSuccess, hash, params.slug]);

  if (error) return <main className="mx-auto max-w-3xl px-4 pb-20 pt-16"><div className="vf-card p-6">{error}</div></main>;
  if (!link) return <main className="mx-auto max-w-3xl px-4 pb-20 pt-16"><div className="vf-card p-6">Loading payment link...</div></main>;

  const payable = ["active", "partially_paid"].includes(link.status);
  function pay() {
    setNote(null);
    const amt = Number(payAmount);
    if (!(amt > 0) || amt > Number(link!.remaining)) {
      setNote("Enter an amount up to the remaining " + link!.remaining + " USDC. Partial payment is allowed.");
      return;
    }
    if (!authenticated || !isConnected) {
      setNote("Sign in first. A VibeFlow wallet is created for you at sign-in, no seed phrase to save.");
      login();
      return;
    }
    writeContract(
      { address: USDC, abi: ERC20, functionName: "transfer",
        args: [link!.recipientWallet as `0x${string}`, parseUnits(payAmount, 6)] },
      { onError: (e) => setNote(e.message.includes("rejected") ? "Cancelled in the wallet." : "Payment failed. Check your USDC balance on Arc and try again.") },
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-20 pt-12 sm:px-6">
      <p className="mono-label">VibeFlow payment link</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">{link.title}</h1>
      <p className="mt-2 text-sm text-[var(--fg-muted)]">
        Pay <strong className="text-[var(--fg)]">{link.freelancerName}</strong>
        {link.handle ? <> · VibeID <strong className="text-[var(--fg)]">@{link.handle}</strong></> : null}
        {" "}· Reference {link.referenceCode}
        {link.invoiceNumber ? <> · Invoice {link.invoiceNumber}</> : null}
      </p>

      <section className="vf-card mt-8 p-6">
        <h2 className="font-semibold">What you are paying for</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">{link.description}</p>
        {link.scope && <><h3 className="mt-4 font-semibold">Scope and timeline</h3>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">{link.scope}</p></>}
        {link.terms && <><h3 className="mt-4 font-semibold">Payment terms</h3>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">{link.terms}</p></>}
        <dl className="mt-6 space-y-2 border-t border-[var(--line)] pt-4 font-mono text-sm">
          <div className="flex justify-between"><dt>Amount</dt><dd>{link.amount} USDC</dd></div>
          <div className="flex justify-between"><dt>VibeFlow fee</dt><dd>{link.fee} USDC</dd></div>
          <div className="flex justify-between font-semibold"><dt>Total due</dt><dd>{link.totalDue} USDC</dd></div>
          <div className="flex justify-between"><dt>Already paid</dt><dd>{link.paidAmount} USDC</dd></div>
          <div className="flex justify-between font-semibold"><dt>Remaining</dt><dd>{link.remaining} USDC</dd></div>
        </dl>
        <p className="mt-3 text-xs text-[var(--fg-muted)]">
          Status: {link.status.replace("_", " ")}
          {link.dueAt ? <> · Due {new Date(link.dueAt).toLocaleDateString()}</> : null}
          {link.expiresAt ? <> · Expires {new Date(link.expiresAt).toLocaleDateString()}</> : null}
          {" "}· The small Arc network fee is shown by your wallet before you confirm.
          This link flips to paid only when the payment is verified onchain.
        </p>

        {link.status === "paid" && (
          <p className="mt-5 rounded-[14px] bg-[var(--success-soft)] p-4 text-sm font-semibold text-[var(--success)]">
            Already paid. This page is the receipt, reopen it any time.
          </p>
        )}
        {link.status === "paused" && (
          <p className="mt-5 rounded-[14px] bg-[var(--warn-soft)] p-4 text-sm">
            This link is paused by the freelancer. If you already paid, your receipt below still works.
            Please contact the freelancer before sending anything.
          </p>
        )}
        {link.status === "expired" && (
          <p className="mt-5 rounded-[14px] bg-[var(--warn-soft)] p-4 text-sm">
            This link expired{link.expiresAt ? " on " + new Date(link.expiresAt).toLocaleDateString() : ""}.
            That does not mean a payment failed. Ask the freelancer to renew it, the amount and details carry over.
          </p>
        )}

        {payable && (
          <div className="mt-6">
            <label className="block text-sm font-semibold">Pay amount (USDC, partial allowed)
              <input value={payAmount} onChange={(e) => setPayAmount(e.target.value)}
                inputMode="decimal"
                className="mt-2 w-full rounded-[14px] border border-[var(--line)] bg-white px-4 py-3 text-base outline-none focus:ring-2 focus:ring-[var(--accent)]" />
            </label>
            <button onClick={pay} disabled={!ready || isPending}
              className="vf-btn-primary pressable mt-4 min-h-[54px] w-full">
              {isPending ? "Check your wallet..." : authenticated ? "Pay " + (payAmount || link.remaining) + " USDC" : "Sign in and pay"}
            </button>
            <p className="mt-3 text-sm leading-relaxed text-[var(--fg-muted)]">
              No crypto wallet yet? Sign in with Google or X and a VibeFlow wallet is
              created for you. You still need USDC in it before paying, add funds inside
              the app. Card payment is not live yet, we will not pretend otherwise.
              {" "}<Link className="font-semibold text-[var(--accent-strong)]" href="/add-funds">Add funds</Link>
            </p>
          </div>
        )}
        {note && <p className="mt-4 text-sm text-[var(--fg-muted)]" role="status">{note}</p>}
      </section>

      {!!link.payments.length && (
        <section className="vf-card mt-6 p-6" aria-label="Receipt">
          <h2 className="font-semibold">Receipt</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {link.payments.map((p) => (
              <li key={p.txHash} className="flex flex-wrap justify-between gap-2">
                <span className="font-mono">{p.amount} USDC · {new Date(p.paidAt).toLocaleString()}</span>
                <a className="font-semibold text-[var(--accent-strong)]" href={p.explorer} target="_blank" rel="noopener noreferrer">View tx</a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-[var(--fg-muted)]">Reference {link.referenceCode}. Keep this link as your proof of payment.</p>
        </section>
      )}

      {!!link.events.length && (
        <section className="mt-6 text-xs text-[var(--fg-muted)]" aria-label="Status history">
          <h2 className="text-sm font-semibold text-[var(--fg)]">Status history</h2>
          <ul className="mt-2 space-y-1">
            {link.events.slice(0, 8).map((e, i) => (
              <li key={i}>{new Date(e.createdAt).toLocaleString()}: {e.detail ?? e.kind}</li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
