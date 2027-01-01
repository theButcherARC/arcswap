import type { Metadata } from "next";
import Link from "next/link";
import { ROUTES } from "@/constants/routes";
import RoadJourney from "@/components/roadmap/RoadJourney";

export const metadata: Metadata = {
  title: "Roadmap - VibeFlow",
  description:
    "What VibeFlow is building, in the order we are building it: mainnet contracts, VibeWallet, pay-in pages, escrow, automation, and more on Arc.",
};

const LIVE = [
  ["Bulk Pay", "Up to 1,000 recipients in one batch, exact-total approval, simulated before signing."],
  ["CSV Upload", "A spreadsheet becomes a batch payment, checked row by row."],
  ["AI", "Describe a payment in plain words. The AI drafts it, you review and sign."],
  ["Scheduled Payments", "Save a batch with a date, review and sign when it is due. Non-custodial."],
  ["VibeID", "Sign up with X and your handle becomes your identity and payment address."],
  ["Vibrain", "Arc mainnet, live: blocks, USDC transfers, the largest moves, and the USDC freeze watch."],
  ["VibeSquare", "The community feed where money is attached: tips and pay requests in USDC."],
  ["Dashboard", "Every batch, schedule and settlement, with explorer proof."],
  ["Get Paid Link", "Named payment links for freelancers: terms up front, partial payments, expiry, pause, receipts verified onchain, Saboot Pack income proof."],
  ["VibeKart", "Digital products and AI agent skills for USDC: approved sellers, manual review, 5 percent fee shown up front, download after onchain verification. First products in review."],
  ["VibeWallet", "Your wallet inside the app, created at sign-in. Backup password, backup login and passkey keep you in control."],
] as const;

export default function RoadmapPage() {
  return (
    <main className="relative min-h-screen bg-[var(--bg)] px-5 pb-24 pt-28 text-[var(--fg)] sm:px-8">
      <div className="relative mx-auto w-full max-w-6xl">
        <div className="mb-12 flex items-center justify-between border-b border-[var(--line)] pb-3">
          <span className="text-xs font-semibold text-[var(--fg-muted)]">SYS.ROADMAP / VIBEFLOW</span>
          <span className="hidden text-xs font-semibold text-[var(--fg-muted)] sm:inline">UPDATED DEC 2026</span>
        </div>

        <div className="text-center">
          <h1 className="text-5xl leading-[0.98] tracking-[-0.03em] sm:text-6xl">
            <span className="font-bold">The road</span>{" "}
            <span className="font-light">ahead.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-[var(--fg-muted)] sm:text-base">
            What is live today, and what comes next, in order. The heart of it: getting paid from abroad and paying teams in USDC on Arc.
          </p>
        </div>

        {/* LIVE NOW */}
        <section className="mt-20" aria-label="Live now">
          <div className="mb-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12h4l3 8 4-16 3 8h4" />
                </svg>
              </span>
              <h2 className="text-3xl font-bold tracking-[-0.02em] sm:text-4xl">Live now</h2>
            </div>
            <span className="hidden shrink-0 rounded-full bg-[var(--glass-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--fg-muted)] md:inline">SYS.LIVE / 11</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {LIVE.map(([title, body]) => (
              <div key={title} className="vf-card p-6">
                <div className="mb-6">
                  <span className="inline-flex items-center gap-2 rounded-full bg-[var(--success-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--success)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                    Live
                  </span>
                </div>
                <h3 className="mb-2 text-lg font-semibold tracking-tight">{title}</h3>
                <p className="text-sm leading-relaxed text-[var(--fg-muted)]">{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* THE ROAD */}
        <section className="mt-24" aria-label="The plan">
          <div className="mb-12 text-center">
            <h2 className="text-3xl font-bold tracking-[-0.02em] sm:text-4xl">The plan, in order</h2>
            <p className="mt-4 text-xs font-semibold text-[var(--fg-faint)]">17 stops, in order</p>
            <p className="mt-3 text-sm text-[var(--fg-faint)]">Scroll. The road builds itself.</p>
          </div>

          <RoadJourney />

          <p className="mx-auto mt-16 max-w-2xl text-center text-sm leading-relaxed text-[var(--fg-faint)]">
            This order is the plan, not a promise of dates. When an item ships, it moves up to Live now. Contracts are built in Arc Studio first, and every payment feature is simulated before a wallet ever opens.
          </p>

          <div className="mt-10 text-center">
            <Link
              href={ROUTES.BULK_PAY}
              className="vf-btn-primary vf-btn-primary-auto pressable"
            >
              Start with Bulk Pay
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
