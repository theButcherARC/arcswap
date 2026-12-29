import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionHeader } from "@/components/ui/SectionHeader";
import Link from "next/link";
import { BountyDraftForm } from "@/components/v11/DraftForms";
import { ROUTES } from "@/constants/routes";

export const metadata: Metadata = {
  title: "Earn",
  robots: { index: false, follow: false },
};

const CARDS = [
  {
    tag: "IN BUILD",
    title: "Bounties",
    body: "Projects post real work with the budget locked in escrow on Arc mainnet, visible on the explorer before you start. Finish the work, get approved, and the payout lands instantly. No ghosted payments, because the money is already locked.",
  },
  {
    tag: "APPLY FIRST",
    title: "Creator gigs",
    body: "Creators apply first with their VibeID and past work. Only approved creators see campaigns, quote on them, and deliver. Every finished gig becomes proof of work on your VibeID. The apply gate is deliberate: it is how the Square stays free of slop.",
  },
];

const RULES = [
  "Escrow is mandatory, never optional, and always mainnet USDC",
  "Approval pays out instantly through the same batch system that runs payroll here",
  "Winners and payouts are public, with the explorer link attached",
  "Testnet money is never presented as real money, anywhere on this page",
];

const ESCROW_RULES = [
  ["States, in order", "Draft, funded, open, submitted, approved or disputed, paid or refunded. A bounty cannot skip funded: no escrow transaction, no listing."],
  ["Funding", "The poster funds the full reward in one transaction they sign themselves. The explorer link is the proof, shown on the bounty before anyone starts."],
  ["Deadline and refund", "If the deadline passes with no approved submission, the escrow refunds the poster by the contract rule, not by asking support."],
  ["Dispute window", "After submission the poster has a fixed review window stated on the bounty. Silence past the window cannot hold the worker hostage: the contract rule decides, and it is shown before work starts."],
  ["No platform key", "VibeFlow cannot move escrowed funds. Release and refund follow the contract rules locked at funding."],
  ["Where it stands", "The escrow contract is not live yet. Drafts below are private and lock nothing. This page will say live only when a funded bounty can be checked on the explorer."],
] as const;

export default function EarnPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="relative mx-auto w-full max-w-3xl">
        <PageHeader
          title="Earn"
          subtitle="Real work, paid in USDC on Arc. This is the plan, stated plainly, while the escrow rails are being built. Nothing here is listed yet, and no numbers on this page are invented."
          badge="Escrow not live yet, drafts open"
        />

        <div className="mb-10 grid gap-4 sm:grid-cols-2 sm:gap-6">
          {CARDS.map((c) => (
            <div key={c.title} className="vf-card p-5 sm:p-7">
              <SectionHeader
                icon={
                  c.title === "Bounties" ? (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
                      <circle cx="12" cy="12" r="5" stroke="currentColor" strokeWidth="1.5" />
                      <circle cx="12" cy="12" r="1" stroke="currentColor" strokeWidth="1.5" />
                    </svg>
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )
                }
                title={c.title}
                right={
                  <span className="inline-flex items-center rounded-full bg-[var(--glass-strong)] px-3 py-1.5">
                    <span className="mono-label !text-[var(--accent)]">{c.tag}</span>
                  </span>
                }
              />
              <p className="mt-4 text-sm leading-relaxed text-[var(--fg-muted)]">
                {c.body}
              </p>
            </div>
          ))}
        </div>

        <div className="vf-card p-5 sm:p-7">
          <SectionHeader
            icon={
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 6h11" />
                <path d="M9 12h11" />
                <path d="M9 18h11" />
                <path d="m3 6 1 1 2-2" />
                <path d="m3 12 1 1 2-2" />
                <path d="m3 18 1 1 2-2" />
              </svg>
            }
            title="How Earn will run"
          />
          <div className="mt-2 divide-y divide-[var(--line)]">
            {RULES.map((r, i) => (
              <div key={r} className="flex items-start gap-3 py-3.5">
                <span className="font-mono text-sm text-[var(--data)]">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <p className="text-sm leading-relaxed text-[var(--fg)]">{r}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="vf-card mt-4 p-5 sm:p-7">
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg)]">Escrow rules, contract-ready</h2>
          <div className="mt-2 divide-y divide-[var(--line)]">
            {ESCROW_RULES.map(([t, b]) => (
              <div key={t} className="py-3.5">
                <h3 className="text-sm font-semibold text-[var(--fg)]">{t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[var(--fg-muted)]">{b}</p>
              </div>
            ))}
          </div>
        </div>

        <BountyDraftForm />

        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={ROUTES.GIGS} className="pressable inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-5 text-sm font-semibold text-[var(--fg-muted)]">Creator gigs</Link>
          <Link href={ROUTES.GIVE} className="pressable inline-flex min-h-[44px] items-center rounded-full border border-[var(--line)] px-5 text-sm font-semibold text-[var(--fg-muted)]">VibeGive</Link>
        </div>

        <p className="mt-8 text-xs leading-relaxed text-[var(--fg-faint)]">
          Bounties open first, once the escrow contract is live and reviewed.
          Creator applications open after that. When either opens, it will be
          announced in the Square and on the landing page, not before.
        </p>
      </div>
    </main>
  );
}
