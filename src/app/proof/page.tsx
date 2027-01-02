import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Proof - VibeFlow",
  description: "VibeFlow mainnet contracts and live product proof on Arc. Only what is true today.",
};

const ROWS = [
  ["BatchPay v2", "0x85D9d1754f3Fff8d9757DEADcD701614199F7A2B", "Batch USDC payments on Arc mainnet, up to 1,000 recipients, 0.2% fee shown before signing."],
  ["VibeID Registry", "0xbA5aB20EAe268b6fe2B00260ff2F1c5eEE845De8", "Handles claimed on Arc mainnet. The claimed handle is the only VibeID, there is no payment code."],
] as const;

export default function ProofPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-20 pt-16 sm:px-6">
      <p className="mono-label">Proof</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">What is live, with proof</h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--fg-muted)]">
        Only what works in production today. Numbers that are not live are not shown.
        Check every contract yourself on the Arc explorer.
      </p>
      <section className="mt-8 space-y-4">
        {ROWS.map(([name, addr, body]) => (
          <article key={addr} className="vf-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{name}</h2>
              <span className="rounded-full bg-[var(--success-soft)] px-3 py-1 text-xs font-semibold text-[var(--success)]">Arc mainnet</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">{body}</p>
            <a className="mt-3 block break-all font-mono text-sm font-semibold text-[var(--accent-strong)]"
              href={"https://explorer.arc.io/address/" + addr} target="_blank" rel="noopener noreferrer">
              {addr}
            </a>
          </article>
        ))}
        <article className="vf-card p-6">
          <h2 className="text-lg font-semibold">Live in the app</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--fg-muted)]">
            <li>VibeWallet: wallet created at X or Google sign-in, backup password, backup login, passkey, optional two-factor.</li>
            <li>VibeID claim: your X username claimed onchain as your payment name.</li>
            <li><Link className="font-semibold text-[var(--accent-strong)]" href="/get-paid">Get Paid Link</Link>: named payment links with terms, partial payments, expiry, pause, and receipts verified onchain.</li>
            <li>Proof Pack: income statement download with reference codes and transaction proof, plus income record guidance for your bank and tax file.</li>
            <li>Bulk Pay and Scheduled Payments with exact-total approval, simulated before signing.</li>
          </ul>
          <p className="mt-4 text-sm text-[var(--fg-muted)]">
            Honest limits: card payment for clients is not live yet. Pools, escrow and
            fiat payout are planned, not live, and the roadmap says so.
          </p>
        </article>
      </section>
    </main>
  );
}
